package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Importazione guidata da CSV, provata in scatola nera dal brief e dall'ADR 0038: modello, anteprima a secco, validazioni
 * per riga, duplicati, braccialetti, certificati, tesseramenti, gruppi, permessi e privacy. Tutte le persone sono inventate
 * e hanno un cognome unico, così il test non dipende da altri e non li disturba.
 */
class ImportazioneScatolaNeraTest extends ProvaApi {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Random CASO = new Random();
    private static final String URL = "/api/importazione";
    private static final int[] DISPARI = {1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23};

    private static String stagioneProva;
    private static int annoProva;

    // ---------------------------------------------------------------------------------------------------- aiuti

    private static String lettere(int n) {
        var s = new StringBuilder();
        for (int i = 0; i < n; i++) s.append((char) ('A' + CASO.nextInt(26)));
        return s.toString();
    }

    /** Un cognome inventato e unico (solo lettere), per ritrovare la persona con la ricerca. */
    private static String cognome() {
        return "Zq" + lettere(9).toLowerCase();
    }

    /** Un codice fiscale ben formato (con la lettera di controllo giusta) e unico. */
    private static String cf() {
        String base = lettere(6) + (10 + CASO.nextInt(80)) + "ABCDEHLMPRST".charAt(CASO.nextInt(12)) + (10 + CASO.nextInt(18)) + lettere(1)
            + String.format("%03d", CASO.nextInt(1000));
        int somma = 0;
        for (int i = 0; i < 15; i++) {
            char c = base.charAt(i);
            int v = Character.isDigit(c) ? c - '0' : c - 'A';
            somma += (i % 2 == 0) ? DISPARI[v] : v;
        }
        return base + (char) ('A' + somma % 26);
    }

    /** Un codice braccialetto unico: l'esadecimale a 8 cifre e il suo decimale a 10 cifre. */
    private static String[] codice() {
        long n = 0x10000000L + (long) (CASO.nextDouble() * 0x60000000L);
        return new String[] {String.format("%08X", n), String.format("%010d", n)};
    }

    private static Map<String, String> r(String... kv) {
        var m = new LinkedHashMap<String, String>();
        for (int i = 0; i < kv.length; i += 2) m.put(kv[i], kv[i + 1]);
        return m;
    }

    @SafeVarargs
    private static List<Map<String, String>> righe(Map<String, String>... rr) {
        return List.of(rr);
    }

    /** Il corpo della richiesta: le colonne hanno già il nome del campo canonico (la mappatura è l'identità). */
    private static String corpo(List<Map<String, String>> righe, String duplicati, String stagioneId) throws Exception {
        var mappatura = new LinkedHashMap<String, String>();
        var elenco = new ArrayList<Map<String, Object>>();
        int n = 2;
        for (var valori : righe) {
            for (var k : valori.keySet()) mappatura.put(k, k);
            elenco.add(Map.of("numeroRiga", n++, "valori", valori));
        }
        return corpoConMappatura(elenco, mappatura, duplicati, stagioneId);
    }

    private static String corpoConMappatura(List<Map<String, Object>> righe, Map<String, String> mappatura, String duplicati, String stagioneId) throws Exception {
        var m = new LinkedHashMap<String, Object>();
        m.put("righe", righe);
        m.put("mappatura", mappatura);
        m.put("duplicati", duplicati);
        if (stagioneId != null) m.put("stagioneId", stagioneId);
        return JSON.writeValueAsString(m);
    }

    private Map<String, Object> esegui(ClientApi c, List<Map<String, String>> righe, String duplicati, String stagioneId) throws Exception {
        var res = c.post(URL + "/esegui", corpo(righe, duplicati, stagioneId));
        assertThat(res.statusCode()).as(res.body()).isEqualTo(200);
        return json(res);
    }

    private Map<String, Object> esegui(ClientApi c, List<Map<String, String>> righe) throws Exception {
        return esegui(c, righe, "SALTA", null);
    }

    private Map<String, Object> anteprima(ClientApi c, List<Map<String, String>> righe, String duplicati, String stagioneId) throws Exception {
        var res = c.post(URL + "/anteprima", corpo(righe, duplicati, stagioneId));
        assertThat(res.statusCode()).as(res.body()).isEqualTo(200);
        return json(res);
    }

    private static List<Map<String, Object>> righeEsito(Map<String, Object> esito) {
        return elenco(esito.get("righe"));
    }

    private static String stato(Map<String, Object> esito, int indice) {
        return (String) righeEsito(esito).get(indice).get("stato");
    }

    private static int num(Map<String, Object> esito, String chiave) {
        return ((Number) esito.get(chiave)).intValue();
    }

    private static List<Object> cerca(ClientApi segr, String cognome) throws Exception {
        var res = segr.get("/api/persone?q=" + cognome);
        assertThat(res.statusCode()).as(res.body()).isEqualTo(200);
        return lista(res);
    }

    /** L'id dell'unica persona con quel cognome (fallisce se non c'è o se sono più d'una). */
    private static String idDi(ClientApi segr, String cognome) throws Exception {
        var trovati = cerca(segr, cognome);
        assertThat(trovati).as("persone con cognome " + cognome).hasSize(1);
        return (String) mappa(trovati.getFirst()).get("id");
    }

    private static Map<String, Object> scheda(ClientApi segr, String id) throws Exception {
        var res = segr.get("/api/clienti/" + id);
        assertThat(res.statusCode()).as(res.body()).isEqualTo(200);
        return json(res);
    }

    private static String creaPersona(ClientApi segr, String nome, String cognome, String nascita, String cf) throws Exception {
        String id = creaId(segr, "/api/clienti", "{\"nome\":\"" + nome + "\",\"cognome\":\"" + cognome + "\",\"dataNascita\":\"" + nascita + "\"}");
        if (cf != null) {
            var res = segr.put("/api/clienti/" + id + "/anagrafica", "{\"nome\":\"" + nome + "\",\"cognome\":\"" + cognome + "\",\"dataNascita\":\"" + nascita
                + "\",\"sesso\":\"M\",\"luogoNascita\":\"Pescara\",\"codiceFiscale\":\"" + cf + "\",\"indirizzo\":\"Via Vecchia 1\",\"cap\":\"65100\","
                + "\"citta\":\"Pescara\",\"provincia\":\"PE\",\"nazione\":\"Italia\"}");
            assertThat(res.statusCode()).as(res.body()).isEqualTo(200);
        }
        return id;
    }

    /** Una stagione di prova lontana (come fanno gli altri test), creata una volta sola. */
    private static synchronized String stagione(ClientApi admin) throws Exception {
        if (stagioneProva != null) return stagioneProva;
        for (int i = 0; i < 60; i++) {
            int anno = 2040 + CASO.nextInt(2000);
            LocalDate dal = LocalDate.of(anno, 9, 1);
            var res = admin.post("/api/stagioni", "{\"nome\":\"Prova csv " + anno + "-" + lettere(4) + "\",\"dal\":\"" + dal + "\",\"al\":\"" + dal.plusDays(363) + "\",\"quota\":35}");
            if (res.statusCode() == 201) { annoProva = anno; return stagioneProva = (String) json(res).get("id"); }
            assertThat(res.statusCode()).as(res.body()).isEqualTo(409);
        }
        throw new AssertionError("Nessun anno libero per una stagione di prova");
    }

    private static String creaGruppo(ClientApi admin, String nome) throws Exception {
        return creaId(admin, "/api/gruppi", "{\"nome\":\"" + nome + "\"}");
    }

    // ---------------------------------------------------------------------------------------------------- modello e permessi

    @Test
    void ilModelloEUnCsvPerExcelItaliano() throws Exception {
        var admin = come("admin@demo.leone");
        var res = admin.scarica(URL + "/modello");
        assertThat(res.statusCode()).isEqualTo(200);
        assertThat(res.headers().firstValue("Content-Type").orElse("")).startsWith("text/csv");
        assertThat(res.headers().firstValue("Content-Disposition").orElse("")).contains("importazione-modello").contains(".csv");
        byte[] b = res.body();
        assertThat(b).as("BOM UTF-8").startsWith(new byte[] {(byte) 0xEF, (byte) 0xBB, (byte) 0xBF});
        String testo = new String(b, 3, b.length - 3, StandardCharsets.UTF_8);
        assertThat(testo).contains(";").contains("\r\n").contains("Cognome").contains("Nome");
        String intestazioni = testo.split("\r\n")[0];
        assertThat(intestazioni.split(";").length).as("tutte le colonne supportate").isGreaterThanOrEqualTo(10);
        assertThat(testo.split("\r\n").length).as("intestazioni + riga di esempio").isGreaterThanOrEqualTo(2);
    }

    @Test
    void soloChiHaImpostazioniPuoImportare() throws Exception {
        var staff = come("staff@demo.leone");
        String vuoto = corpo(righe(r("cognome", "Prova", "nome", "Uno")), "SALTA", null);
        assertThat(staff.get(URL + "/modello").statusCode()).isEqualTo(403);
        assertThat(staff.post(URL + "/anteprima", vuoto).statusCode()).isEqualTo(403);
        assertThat(staff.post(URL + "/esegui", vuoto).statusCode()).isEqualTo(403);
        assertThat(anonimo().get(URL + "/modello").statusCode()).isIn(401, 403);
        assertThat(anonimo().post(URL + "/esegui", vuoto, false).statusCode()).isIn(401, 403);

        var admin = come("admin@demo.leone");
        assertThat(admin.get(URL + "/modello").statusCode()).isEqualTo(200);
        assertThat(admin.post(URL + "/anteprima", vuoto).statusCode()).isEqualTo(200);
    }

    // ---------------------------------------------------------------------------------------------------- anteprima a secco

    @Test
    void laAnteprimaNonScriveNulla() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome(), gruppo = "Gruppo csv " + lettere(6);
        String idGruppo = creaGruppo(admin, gruppo);
        try {
            var cod = codice();
            var esito = anteprima(admin, righe(r("cognome", cog, "nome", "Anita", "codiceFiscale", cf(), "dataNascita", "10/02/2013", "braccialetto", cod[0],
                "certificatoScadenza", "30/06/2029", "tesseramento", "si", "gruppo", gruppo)), "SALTA", stagione(admin));
            assertThat(esito).containsEntry("anteprima", true);
            assertThat(num(esito, "totaleRighe")).isEqualTo(1);
            assertThat(num(esito, "nuovi")).isEqualTo(1);
            assertThat(num(esito, "errori")).isZero();
            assertThat(stato(esito, 0)).isEqualTo("NUOVO");
            assertThat(num(esito, "braccialetti")).isEqualTo(1);
            assertThat(num(esito, "certificati")).isEqualTo(1);
            assertThat(num(esito, "tesseramenti")).isEqualTo(1);
            assertThat(num(esito, "gruppi")).isEqualTo(1);

            assertThat(cerca(segr, cog)).as("nessuna persona creata").isEmpty();
            assertThat(segr.get("/api/gruppi/" + idGruppo + "/persone").body()).doesNotContain(cog);
            // il codice è libero: si può dare subito a una persona vera
            String p = creaPersona(segr, "Libero", cognome(), "2012-01-01", null);
            assertThat(segr.post("/api/accessi/persone/" + p + "/braccialetti", "{\"codice\":\"" + cod[0] + "\",\"cauzione\":false}").statusCode()).isEqualTo(201);
        } finally {
            admin.delete("/api/gruppi/" + idGruppo + "?pesante=true");
        }
    }

    @Test
    void laAnteprimaDiUnaPersonaEsistenteNonLaModifica() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome(), codice = cf();
        String id = creaPersona(segr, "Elio", cog, "2011-05-05", codice);
        var cod = codice();
        var esito = anteprima(admin, righe(r("codiceFiscale", codice, "telefono", "333 9990001", "braccialetto", cod[0])), "COMPLETA_VUOTI", null);
        assertThat(stato(esito, 0)).isEqualTo("AGGIORNA");
        assertThat(scheda(segr, id).toString()).doesNotContain("333 9990001");
        assertThat(segr.get("/api/accessi/persone/" + id).body()).doesNotContain(cod[0]);
    }

    @Test
    void anteprimaEdEsegueDannoGliStessiContatori() throws Exception {
        var admin = come("admin@demo.leone");
        var dati = righe(
            r("cognome", cognome(), "nome", "Bea", "dataNascita", "2012-01-01"),
            r("cognome", cognome(), "nome", "Cleo", "dataNascita", "2012-01-02", "certificatoScadenza", "2029-01-01"),
            r("cognome", cognome(), "nome", "", "dataNascita", "2012-01-03"));
        var a = anteprima(admin, dati, "SALTA", null);
        var e = esegui(admin, dati);
        assertThat(a).containsEntry("anteprima", true);
        assertThat(e).containsEntry("anteprima", false);
        for (String k : List.of("totaleRighe", "nuovi", "aggiornati", "saltati", "errori", "braccialetti", "certificati", "tesseramenti", "gruppi"))
            assertThat(num(e, k)).as(k).isEqualTo(num(a, k));
        assertThat(num(e, "totaleRighe")).isEqualTo(3);
        assertThat(num(e, "nuovi")).isEqualTo(2);
        assertThat(num(e, "errori")).isEqualTo(1);
    }

    // ---------------------------------------------------------------------------------------------------- scrittura e validazioni

    @Test
    void unaRigaCompletaCreaLaPersonaConTuttiIDati() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome(), codice = cf();
        var esito = esegui(admin, righe(r("cognome", cog, "nome", "Marco", "codiceFiscale", " " + codice.toLowerCase() + " ", "dataNascita", "04/03/2012", "sesso", "maschio",
            "luogoNascita", "Chieti", "indirizzo", "Via dei Pini 3", "cap", "66100", "citta", "Chieti", "provincia", "CH", "nazione", "Italia",
            "email", "famiglia." + cog.toLowerCase() + "@esempio.it", "telefono", "333 1112223", "note", "Nota prova")));
        assertThat(num(esito, "nuovi")).isEqualTo(1);
        assertThat(num(esito, "errori")).isZero();
        assertThat(righeEsito(esito).getFirst()).containsEntry("numeroRiga", 2).containsEntry("stato", "NUOVO");
        String id = idDi(segr, cog);
        String s = scheda(segr, id).toString();
        assertThat(s).contains(codice).contains("2012-03-04").contains("Marco").contains("333 1112223").contains("Via dei Pini 3");
    }

    @Test
    void iFormatiDataAccettatiEGliImpossibiliDannoErrore() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] ok = {"04/03/2012", "4/3/2012", "2012-03-04", "04-03-2012"};
        String[] cog = new String[ok.length];
        var dati = new ArrayList<Map<String, String>>();
        for (int i = 0; i < ok.length; i++) {
            cog[i] = cognome();
            dati.add(r("cognome", cog[i], "nome", "Data", "dataNascita", ok[i]));
        }
        String impossibile = cognome(), futuro = cognome(), testo = cognome();
        dati.add(r("cognome", impossibile, "nome", "Data", "dataNascita", "31/02/2012"));
        dati.add(r("cognome", futuro, "nome", "Data", "dataNascita", LocalDate.now().plusYears(2).toString()));
        dati.add(r("cognome", testo, "nome", "Data", "dataNascita", "ieri"));
        var esito = esegui(admin, dati);
        for (int i = 0; i < ok.length; i++) {
            assertThat(stato(esito, i)).as(ok[i]).isEqualTo("NUOVO");
            assertThat(scheda(segr, idDi(segr, cog[i])).toString()).as(ok[i]).contains("2012-03-04");
        }
        for (int i = ok.length; i < dati.size(); i++) {
            assertThat(stato(esito, i)).as(dati.get(i).get("dataNascita")).isEqualTo("ERRORE");
            assertThat((String) righeEsito(esito).get(i).get("errore")).isNotBlank();
        }
        assertThat(cerca(segr, impossibile)).isEmpty();
        assertThat(cerca(segr, futuro)).isEmpty();
        assertThat(num(esito, "errori")).isEqualTo(3);
    }

    @Test
    void ilSessoAccettaMFMaschioFemminaSenzaMaiuscoleEPoiErrore() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] valori = {"M", "f", "Maschio", "FEMMINA"};
        String[] attesi = {"M", "F", "M", "F"};
        var dati = new ArrayList<Map<String, String>>();
        String[] cog = new String[valori.length];
        for (int i = 0; i < valori.length; i++) {
            cog[i] = cognome();
            dati.add(r("cognome", cog[i], "nome", "Sesso", "sesso", valori[i]));
        }
        String strano = cognome();
        dati.add(r("cognome", strano, "nome", "Sesso", "sesso", "Q"));
        var esito = esegui(admin, dati);
        for (int i = 0; i < valori.length; i++) {
            assertThat(stato(esito, i)).as(valori[i]).isEqualTo("NUOVO");
            assertThat(segr.get("/api/clienti/" + idDi(segr, cog[i])).body()).as(valori[i]).contains("\"sesso\":\"" + attesi[i] + "\"");
        }
        assertThat(stato(esito, valori.length)).isEqualTo("ERRORE");
        assertThat(cerca(segr, strano)).isEmpty();
    }

    @Test
    void ilCodiceFiscaleSiNormalizzaEUnaLunghezzaSbagliataDaErrore() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String bello = cf(), cogBello = cognome(), cogCorto = cognome(), cogLungo = cognome();
        var esito = esegui(admin, righe(
            r("cognome", cogBello, "nome", "Cf", "codiceFiscale", bello.substring(0, 8).toLowerCase() + " " + bello.substring(8).toLowerCase()),
            r("cognome", cogCorto, "nome", "Cf", "codiceFiscale", bello.substring(0, 10)),
            r("cognome", cogLungo, "nome", "Cf", "codiceFiscale", bello + "A")));
        assertThat(stato(esito, 0)).isEqualTo("NUOVO");
        assertThat(stato(esito, 1)).isEqualTo("ERRORE");
        assertThat(stato(esito, 2)).isEqualTo("ERRORE");
        assertThat(scheda(segr, idDi(segr, cogBello)).toString()).contains(bello);
        assertThat(cerca(segr, cogCorto)).isEmpty();
        assertThat(cerca(segr, cogLungo)).isEmpty();
    }

    @Test
    void unaRigaSenzaNomeOCognomeENonTrovataPerCfDaErrore() throws Exception {
        var admin = come("admin@demo.leone");
        var esito = esegui(admin, righe(r("cognome", cognome(), "nome", ""), r("cognome", "", "nome", "Senzacognome"), r("codiceFiscale", cf(), "nome", "", "cognome", "")));
        for (int i = 0; i < 3; i++) {
            assertThat(stato(esito, i)).isEqualTo("ERRORE");
            assertThat((String) righeEsito(esito).get(i).get("errore")).isNotBlank();
        }
        assertThat(num(esito, "nuovi")).isZero();
    }

    @Test
    void unaRigaNonValidaNonBloccaLeAltre() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String a = cognome(), b = cognome(), c = cognome(), d = cognome();
        var esito = esegui(admin, righe(
            r("cognome", a, "nome", "Uno", "dataNascita", "2010-01-01"),
            r("cognome", b, "nome", "Due", "dataNascita", "2010-01-02"),
            r("cognome", d, "nome", "Rotto", "dataNascita", "31/31/2010"),
            r("cognome", c, "nome", "Tre", "dataNascita", "2010-01-03")));
        assertThat(num(esito, "totaleRighe")).isEqualTo(4);
        assertThat(num(esito, "nuovi")).isEqualTo(3);
        assertThat(num(esito, "errori")).isEqualTo(1);
        assertThat(stato(esito, 2)).isEqualTo("ERRORE");
        var errata = righeEsito(esito).get(2);
        assertThat(errata).containsEntry("numeroRiga", 4);
        assertThat((String) errata.get("errore")).isNotBlank();
        assertThat(errata.get("valori")).isNotNull();
        for (String cog : List.of(a, b, c)) assertThat(cerca(segr, cog)).hasSize(1);
        assertThat(cerca(segr, d)).isEmpty();
    }

    @Test
    void laMappaturaUsaLeColonneDelFileEIgnoraQuelleNonAbbinate() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome();
        var valori = r("Cognome", cog, "Nome", "Mapp", "Cellulare", "333 4445556", "Diagnosi", "Testo sanitario riservato");
        var righe = List.of(Map.<String, Object>of("numeroRiga", 2, "valori", valori));
        var mappatura = r("Cognome", "cognome", "Nome", "nome", "Cellulare", "telefono");
        var res = admin.post(URL + "/esegui", corpoConMappatura(righe, mappatura, "SALTA", null));
        assertThat(res.statusCode()).as(res.body()).isEqualTo(200);
        assertThat(num(json(res), "nuovi")).isEqualTo(1);
        String s = scheda(segr, idDi(segr, cog)).toString();
        assertThat(s).contains("333 4445556").doesNotContain("Testo sanitario riservato");
    }

    @Test
    void unaListaVuotaNonScriveNulla() throws Exception {
        var admin = come("admin@demo.leone");
        var res = admin.post(URL + "/esegui", corpoConMappatura(List.of(), Map.of("Cognome", "cognome"), "SALTA", null));
        assertThat(res.statusCode()).isIn(200, 400);
        if (res.statusCode() == 200) {
            var e = json(res);
            assertThat(num(e, "totaleRighe")).isZero();
            assertThat(num(e, "nuovi")).isZero();
            assertThat(righeEsito(e)).isEmpty();
        }
    }

    // ---------------------------------------------------------------------------------------------------- braccialetti

    @Test
    void ilBraccialettoDecimaleEEsadecimaleSiNormalizzaSenzaCauzione() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var dec = codice();
        var hex = codice();
        String colonne = hex[0].substring(0, 2) + ":" + hex[0].substring(2, 4) + ":" + hex[0].substring(4, 6) + ":" + hex[0].substring(6);
        String cDec = cognome(), cHex = cognome();
        var esito = esegui(admin, righe(r("cognome", cDec, "nome", "Dec", "braccialetto", dec[1]), r("cognome", cHex, "nome", "Hex", "braccialetto", colonne.toLowerCase())));
        assertThat(num(esito, "nuovi")).isEqualTo(2);
        assertThat(num(esito, "braccialetti")).isEqualTo(2);
        String pDec = idDi(segr, cDec), pHex = idDi(segr, cHex);
        assertThat(segr.get("/api/accessi/persone/" + pDec).body()).contains(dec[0]);
        assertThat(segr.get("/api/accessi/persone/" + pHex).body()).contains(hex[0]);
    }

    @Test
    void unBraccialettoGiaAttivoSuUnAltraPersonaDaErroreEHaPersonaNonSiCrea() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var cod = codice();
        String titolare = creaPersona(segr, "Titolare", cognome(), "2010-01-01", null);
        assertThat(segr.post("/api/accessi/persone/" + titolare + "/braccialetti", "{\"codice\":\"" + cod[0] + "\",\"cauzione\":false}").statusCode()).isEqualTo(201);
        String cog = cognome();
        var esito = esegui(admin, righe(r("cognome", cog, "nome", "Ladro", "braccialetto", cod[1])));
        assertThat(stato(esito, 0)).isEqualTo("ERRORE");
        assertThat((String) righeEsito(esito).getFirst().get("errore")).isNotBlank();
        assertThat(num(esito, "braccialetti")).isZero();
        assertThat(cerca(segr, cog)).as("la riga con errore non crea la persona").isEmpty();
        assertThat(segr.get("/api/accessi/persone/" + titolare).body()).contains(cod[0]);
    }

    @Test
    void unBraccialettoRipetutoNelloStessoFileEErroreSullaSeconda() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var cod = codice();
        String prima = cognome(), seconda = cognome();
        var esito = esegui(admin, righe(r("cognome", prima, "nome", "Primo", "braccialetto", cod[0]), r("cognome", seconda, "nome", "Secondo", "braccialetto", cod[1])));
        assertThat(stato(esito, 0)).isEqualTo("NUOVO");
        assertThat(stato(esito, 1)).isEqualTo("ERRORE");
        assertThat(num(esito, "braccialetti")).isEqualTo(1);
        assertThat(segr.get("/api/accessi/persone/" + idDi(segr, prima)).body()).contains(cod[0]);
        assertThat(cerca(segr, seconda)).isEmpty();
    }

    @Test
    void unBraccialettoGiaDellaStessaPersonaSiIgnoraSenzaErrore() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var cod = codice();
        String cog = cognome(), codice = cf();
        String id = creaPersona(segr, "Stesso", cog, "2010-02-02", codice);
        assertThat(segr.post("/api/accessi/persone/" + id + "/braccialetti", "{\"codice\":\"" + cod[0] + "\",\"cauzione\":false}").statusCode()).isEqualTo(201);
        var esito = esegui(admin, righe(r("codiceFiscale", codice, "braccialetto", cod[1])), "COMPLETA_VUOTI", null);
        assertThat(stato(esito, 0)).isNotEqualTo("ERRORE");
        assertThat(num(esito, "errori")).isZero();
        assertThat(num(esito, "braccialetti")).isZero();
        assertThat(segr.get("/api/accessi/persone/" + id).body()).contains(cod[0]);
    }

    // ---------------------------------------------------------------------------------------------------- certificati

    @Test
    void ilCertificatoHaTipoDiBaseScadenzaENessunaNotaESiCreaUnaSolaVolta() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome(), codice = cf();
        var esito = esegui(admin, righe(r("cognome", cog, "nome", "Cert", "codiceFiscale", codice, "note", "Allergia riservata", "certificatoScadenza", "30/06/2029")));
        assertThat(num(esito, "certificati")).isEqualTo(1);
        String id = idDi(segr, cog);
        var certificati = elenco(scheda(segr, id).get("certificati"));
        assertThat(certificati).hasSize(1);
        assertThat(certificati.getFirst()).containsEntry("tipo", "NON_AGONISTICO");
        assertThat(certificati.getFirst().toString()).contains("2029-06-30").doesNotContain("Allergia riservata");

        // stesso certificato: nessun doppione
        var ancora = esegui(admin, righe(r("codiceFiscale", codice, "certificatoScadenza", "2029-06-30")), "COMPLETA_VUOTI", null);
        assertThat(num(ancora, "certificati")).isZero();
        assertThat(elenco(scheda(segr, id).get("certificati"))).hasSize(1);

        // altro tipo con la stessa scadenza, e altra scadenza con lo stesso tipo: sono certificati diversi
        esegui(admin, righe(r("codiceFiscale", codice, "certificatoScadenza", "2029-06-30", "certificatoTipo", "AGONISTICO")), "COMPLETA_VUOTI", null);
        esegui(admin, righe(r("codiceFiscale", codice, "certificatoScadenza", "2030-06-30")), "COMPLETA_VUOTI", null);
        assertThat(elenco(scheda(segr, id).get("certificati"))).hasSize(3);
    }

    @Test
    void iTipiDiCertificatoAgonisticoEProvvisorioSonoRiconosciuti() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String ago = cognome(), prov = cognome();
        esegui(admin, righe(r("cognome", ago, "nome", "Ago", "certificatoScadenza", "2029-01-31", "certificatoTipo", "AGONISTICO"),
            r("cognome", prov, "nome", "Prov", "certificatoScadenza", "2029-01-31", "certificatoTipo", "provvisorio")));
        assertThat(elenco(scheda(segr, idDi(segr, ago)).get("certificati")).getFirst()).containsEntry("tipo", "AGONISTICO");
        assertThat(elenco(scheda(segr, idDi(segr, prov)).get("certificati")).getFirst()).containsEntry("tipo", "PROVVISORIO");
    }

    // ---------------------------------------------------------------------------------------------------- tesseramenti

    @Test
    void ilTesseramentoSiRegistraPerLaStagioneScelta() throws Exception {
        var admin = come("admin@demo.leone");
        String st = stagione(admin);
        String[] vere = {"si", "sì", "true", "1", "x", "pagato", "15/09/" + annoProva};
        var dati = new ArrayList<Map<String, String>>();
        for (String v : vere) dati.add(r("cognome", cognome(), "nome", "Tess", "tesseramento", v));
        var esito = esegui(admin, dati, "SALTA", st);
        assertThat(num(esito, "errori")).isZero();
        assertThat(num(esito, "tesseramenti")).isEqualTo(vere.length);
    }

    @Test
    void ilTesseramentoNonSiDuplicaPerLaStessaStagione() throws Exception {
        var admin = come("admin@demo.leone");
        String st = stagione(admin);
        String cog = cognome(), codice = cf();
        var primo = esegui(admin, righe(r("cognome", cog, "nome", "Tess", "codiceFiscale", codice, "tesseramento", "si")), "SALTA", st);
        assertThat(num(primo, "tesseramenti")).isEqualTo(1);
        var secondo = esegui(admin, righe(r("codiceFiscale", codice, "tesseramento", "pagato")), "COMPLETA_VUOTI", st);
        assertThat(num(secondo, "tesseramenti")).isZero();
        assertThat(num(secondo, "errori")).isZero();
    }

    @Test
    void senzaStagioneIlTesseramentoVaAllaStagioneInCorsoOggi() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        orologio.alle("2028-03-01T09:00");
        String cog = cognome(), codice = cf();
        var esito = esegui(admin, righe(r("cognome", cog, "nome", "Corso", "codiceFiscale", codice, "tesseramento", "si")));
        assertThat(num(esito, "errori")).isZero();
        assertThat(num(esito, "tesseramenti")).isEqualTo(1);
        String id = idDi(segr, cog);
        assertThat(elenco(scheda(segr, id).get("tesseramenti"))).hasSize(1);
        // la stessa cosa a mano darebbe un blocco: il tesseramento c'è già per la stagione in corso
        assertThat(segr.post("/api/clienti/" + id + "/tesseramenti", "{}").statusCode()).isEqualTo(409);
        var ancora = esegui(admin, righe(r("codiceFiscale", codice, "tesseramento", "si")), "COMPLETA_VUOTI", null);
        assertThat(num(ancora, "tesseramenti")).isZero();
        assertThat(elenco(scheda(segr, id).get("tesseramenti"))).hasSize(1);
    }

    // ---------------------------------------------------------------------------------------------------- gruppi

    @Test
    void ilGruppoSiTrovaSenzaMaiuscoleEUnoInesistenteDaErroreSenzaDoppioni() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String nome = "Gruppo csv " + lettere(6);
        String gruppo = creaGruppo(admin, nome);
        try {
            String dentro = cognome(), fuori = cognome(), codice = cf();
            var esito = esegui(admin, righe(
                r("cognome", dentro, "nome", "Gr", "codiceFiscale", codice, "gruppo", nome.toUpperCase()),
                r("cognome", fuori, "nome", "Gr", "gruppo", "Gruppo che non esiste " + lettere(5))));
            assertThat(stato(esito, 0)).isEqualTo("NUOVO");
            assertThat(stato(esito, 1)).isEqualTo("ERRORE");
            assertThat((String) righeEsito(esito).get(1).get("errore")).isNotBlank();
            assertThat(num(esito, "gruppi")).isEqualTo(1);
            assertThat(cerca(segr, fuori)).isEmpty();
            String membri = segr.get("/api/gruppi/" + gruppo + "/persone").body();
            assertThat(membri).contains(dentro);

            // già nel gruppo: ignorato, nessun doppione
            var ancora = esegui(admin, righe(r("codiceFiscale", codice, "gruppo", nome)), "COMPLETA_VUOTI", null);
            assertThat(num(ancora, "errori")).isZero();
            assertThat(num(ancora, "gruppi")).isZero();
            String dopo = segr.get("/api/gruppi/" + gruppo + "/persone").body();
            assertThat(dopo.split(dentro, -1).length - 1).as("compare una volta sola").isEqualTo(1);
        } finally {
            admin.delete("/api/gruppi/" + gruppo + "?pesante=true");
        }
    }

    @Test
    void unGruppoNonAttivoNonSiUsa() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String nome = "Gruppo csv " + lettere(6);
        String gruppo = creaGruppo(admin, nome);
        try {
            assertThat(admin.put("/api/gruppi/" + gruppo, "{\"nome\":\"" + nome + "\",\"attivo\":false}").statusCode()).isEqualTo(204);
            String cog = cognome();
            var esito = esegui(admin, righe(r("cognome", cog, "nome", "Gr", "gruppo", nome)));
            assertThat(stato(esito, 0)).isEqualTo("ERRORE");
            assertThat(cerca(segr, cog)).isEmpty();
        } finally {
            admin.delete("/api/gruppi/" + gruppo + "?pesante=true");
        }
    }

    // ---------------------------------------------------------------------------------------------------- duplicati

    @Test
    void conSaltaLaPersonaEsistenteNonSiToccaNeiDatiNeiCollegati() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome(), codice = cf();
        String id = creaPersona(segr, "Gia", cog, "2011-03-03", codice);
        var cod = codice();
        var esito = esegui(admin, righe(r("cognome", cog, "nome", "Gia", "codiceFiscale", codice, "telefono", "333 7770001", "braccialetto", cod[0],
            "certificatoScadenza", "2029-01-01", "tesseramento", "si")), "SALTA", stagione(admin));
        assertThat(stato(esito, 0)).isEqualTo("SALTA");
        assertThat(num(esito, "saltati")).isEqualTo(1);
        assertThat(num(esito, "nuovi")).isZero();
        assertThat(num(esito, "braccialetti") + num(esito, "certificati") + num(esito, "tesseramenti")).isZero();
        assertThat(scheda(segr, id).toString()).doesNotContain("333 7770001");
        assertThat(elenco(scheda(segr, id).get("certificati"))).isEmpty();
        assertThat(segr.get("/api/accessi/persone/" + id).body()).doesNotContain(cod[0]);
        assertThat(cerca(segr, cog)).hasSize(1);
    }

    @Test
    void conCompletaVuotiSiCompilanoSoloICampiVuotiENonSiSovrascriveNulla() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome(), codice = cf();
        String id = creaPersona(segr, "Vuoti", cog, "2011-03-03", codice);
        assertThat(segr.put("/api/clienti/" + id + "/contatti", "{\"email\":\"vecchia." + cog.toLowerCase() + "@esempio.it\"}").statusCode()).isEqualTo(200);
        var cod = codice();
        var esito = esegui(admin, righe(r("cognome", cog, "nome", "Vuoti", "codiceFiscale", codice, "dataNascita", "1999-09-09",
            "email", "nuova." + cog.toLowerCase() + "@esempio.it", "telefono", "333 8880002", "indirizzo", "Via Nuova 9",
            "braccialetto", cod[0], "certificatoScadenza", "2029-02-02")), "COMPLETA_VUOTI", null);
        assertThat(stato(esito, 0)).isEqualTo("AGGIORNA");
        assertThat(num(esito, "aggiornati")).isEqualTo(1);
        assertThat(num(esito, "nuovi")).isZero();
        assertThat(num(esito, "braccialetti")).isEqualTo(1);
        assertThat(num(esito, "certificati")).isEqualTo(1);
        String s = scheda(segr, id).toString();
        assertThat(s).contains("333 8880002").contains("vecchia." + cog.toLowerCase()).contains("2011-03-03").contains("Via Vecchia 1");
        assertThat(s).doesNotContain("nuova." + cog.toLowerCase()).doesNotContain("1999-09-09").doesNotContain("Via Nuova 9");
        assertThat(segr.get("/api/accessi/persone/" + id).body()).contains(cod[0]);
        assertThat(elenco(scheda(segr, id).get("certificati"))).hasSize(1);
        assertThat(cerca(segr, cog)).hasSize(1);
    }

    @Test
    void conCompletaVuotiBastaIlCodiceFiscaleSenzaNomeECognome() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome(), codice = cf();
        String id = creaPersona(segr, "Solo", cog, "2012-12-12", codice);
        var cod = codice();
        var esito = esegui(admin, righe(r("codiceFiscale", codice.toLowerCase(), "braccialetto", cod[1])), "COMPLETA_VUOTI", null);
        assertThat(stato(esito, 0)).isEqualTo("AGGIORNA");
        assertThat(num(esito, "errori")).isZero();
        assertThat(segr.get("/api/accessi/persone/" + id).body()).contains(cod[0]);
    }

    @Test
    void senzaCodiceFiscaleSiRiconoscePerNomeCognomeEDataDiNascita() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome();
        String id = creaPersona(segr, "Gina", cog, "2013-07-07", null);
        var salta = esegui(admin, righe(r("cognome", cog.toUpperCase(), "nome", "gina", "dataNascita", "07/07/2013")), "SALTA", null);
        assertThat(stato(salta, 0)).isEqualTo("SALTA");
        var completa = esegui(admin, righe(r("cognome", cog, "nome", "Gina", "dataNascita", "2013-07-07", "telefono", "333 5550003")), "COMPLETA_VUOTI", null);
        assertThat(stato(completa, 0)).isEqualTo("AGGIORNA");
        assertThat(cerca(segr, cog)).hasSize(1);
        assertThat(scheda(segr, id).toString()).contains("333 5550003");
    }

    @Test
    void conUnaCorrispondenzaNonUnivocaNonSiModificaNessunoDeiDue() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome();
        String uno = creaPersona(segr, "Omo", cog, "2013-08-08", null);
        String due = creaPersona(segr, "Omo", cog, "2013-08-08", null);
        var esito = esegui(admin, righe(r("cognome", cog, "nome", "Omo", "dataNascita", "2013-08-08", "telefono", "333 6660004")), "COMPLETA_VUOTI", null);
        assertThat(stato(esito, 0)).isNotEqualTo("AGGIORNA");
        assertThat(scheda(segr, uno).toString()).doesNotContain("333 6660004");
        assertThat(scheda(segr, due).toString()).doesNotContain("333 6660004");
    }

    @Test
    void conLoStessoNomeMaDataDiversaNonEUnDuplicato() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome();
        creaPersona(segr, "Dino", cog, "2013-08-08", null);
        var esito = esegui(admin, righe(r("cognome", cog, "nome", "Dino", "dataNascita", "2014-09-09")), "SALTA", null);
        assertThat(stato(esito, 0)).isEqualTo("NUOVO");
        assertThat(cerca(segr, cog)).hasSize(2);
    }

    @Test
    void dueRigheConLoStessoNuovoCodiceFiscaleNonRomponoIlVincoloEfannoUnaSolaPersona() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome(), codice = cf();
        var esito = esegui(admin, righe(r("cognome", cog, "nome", "Prima", "codiceFiscale", codice), r("cognome", cog, "nome", "Seconda", "codiceFiscale", codice),
            r("cognome", cognome(), "nome", "Altra")), "SALTA", null);
        assertThat(stato(esito, 0)).isEqualTo("NUOVO");
        assertThat(stato(esito, 1)).isIn("SALTA", "ERRORE");
        assertThat(stato(esito, 2)).isEqualTo("NUOVO");
        assertThat(cerca(segr, cog)).hasSize(1);
    }

    @Test
    void conCompletaVuotiLaSecondaRigaConLoStessoCodiceCompletaLaPrimaSenzaDoppioni() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String cog = cognome(), codice = cf();
        var cod = codice();
        var esito = esegui(admin, righe(r("cognome", cog, "nome", "Prima", "codiceFiscale", codice), r("codiceFiscale", codice, "braccialetto", cod[0])), "COMPLETA_VUOTI", null);
        assertThat(stato(esito, 0)).isEqualTo("NUOVO");
        assertThat(stato(esito, 1)).isIn("AGGIORNA", "SALTA", "ERRORE");
        assertThat(cerca(segr, cog)).hasSize(1);
    }

    // ---------------------------------------------------------------------------------------------------- stagione sbagliata

    @Test
    void unaStagioneInesistenteNonCreaTesseramentiAStagioneCasuale() throws Exception {
        var admin = come("admin@demo.leone");
        var res = admin.post(URL + "/esegui", corpo(righe(r("cognome", cognome(), "nome", "Stagione", "tesseramento", "si")), "SALTA", UUID.randomUUID().toString()));
        assertThat(res.statusCode()).isIn(200, 400, 404, 409);
        if (res.statusCode() == 200) {
            var e = json(res);
            assertThat(num(e, "tesseramenti")).as("nessun tesseramento per una stagione che non c'è").isZero();
            assertThat(stato(e, 0)).isEqualTo("ERRORE");
        }
    }
}
