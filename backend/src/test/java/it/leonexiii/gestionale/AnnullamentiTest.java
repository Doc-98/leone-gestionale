package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Annullamenti con motivo (ADR 0031): voci e impostazioni, limiti temporali, annullamento di pagamenti, addebiti e
 * ricevute (con PDF e annulli a catena), contanti restituiti in cassa dopo la chiusura, elenco globale con filtri ed
 * esportazione CSV, e relativi permessi.
 *
 * Ogni test usa persone proprie e date isolate per l'elenco e la cassa; le voci, le impostazioni e i ruoli temporanei
 * vengono sempre ripristinati.
 */
@SuppressWarnings("unchecked")
class AnnullamentiTest extends ProvaApi {

    private static final String VOCI = "/api/impostazioni/motivi-annullamento";
    private static final List<String> AMBITI = List.of("PAGAMENTO", "ADDEBITO", "RICEVUTA", "ABBONAMENTO", "TESSERAMENTO", "CERTIFICATO");

    @Autowired
    JdbcTemplate db;

    /** Qualunque cosa succeda, il limite di tempo torna al valore di partenza («SEMPRE»). */
    @AfterEach
    void rimettiLimite() throws Exception {
        come("admin@demo.leone").put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"SEMPRE\"}");
    }

    // ── Aiuti ───────────────────────────────────────────────────────────────

    private static List<Map<String, Object>> voci(ClientApi c) throws Exception {
        return mappe(c.get(VOCI));
    }

    private static List<Map<String, Object>> vociAmbito(ClientApi c, String ambito) throws Exception {
        return mappe(c.get("/api/annullamenti/motivi?ambito=" + ambito));
    }

    /** L'id della voce con quel testo che vale per l'ambito (le due «Altro» si distinguono dall'ambito). */
    private static String voce(ClientApi admin, String testo, String ambito) throws Exception {
        return (String) voci(admin).stream().filter(v -> testo.equals(v.get("testo")) && ((List<?>) v.get("ambiti")).contains(ambito)).findFirst()
            .orElseThrow(() -> new AssertionError("Manca la voce " + testo + " per " + ambito)).get("id");
    }

    private static String idVoce(ClientApi c, String ambito, String testo) throws Exception {
        return (String) vociAmbito(c, ambito).stream().filter(v -> testo.equals(v.get("testo"))).findFirst()
            .orElseThrow(() -> new AssertionError("Manca la voce «" + testo + "» per " + ambito)).get("id");
    }

    private static String altro(ClientApi c, String ambito) throws Exception {
        return (String) vociAmbito(c, ambito).stream().filter(v -> Boolean.TRUE.equals(v.get("conTesto"))).findFirst()
            .orElseThrow(() -> new AssertionError("Manca la voce «Altro» per " + ambito)).get("id");
    }

    private static String primaVoce(ClientApi c, String ambito, boolean conTesto) throws Exception {
        return (String) vociAmbito(c, ambito).stream().filter(v -> Boolean.valueOf(conTesto).equals(v.get("conTesto"))).findFirst()
            .orElseThrow().get("id");
    }

    private static List<String> testiPerAmbito(ClientApi c, String ambito) throws Exception {
        return vociAmbito(c, ambito).stream().map(v -> (String) v.get("testo")).toList();
    }

    private static String nuovoNome(String base) {
        return base + " " + sfx();
    }

    private static String creaVoce(ClientApi admin, String nome, String ambiti, boolean conTesto) throws Exception {
        return creaId(admin, VOCI, "{\"testo\":\"" + nome + "\",\"ambiti\":" + ambiti + ",\"conTesto\":" + conTesto + "}");
    }

    private static void impostaLimite(ClientApi admin, String limite) throws Exception {
        ok(admin.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"" + limite + "\"}"));
    }

    private static double num(Object o) {
        return ((Number) o).doubleValue();
    }

    private static String detail(HttpResponse<String> r) {
        return String.valueOf(json(r).get("detail"));
    }

    private static String corpo(String motivoId, String testo) {
        StringBuilder sb = new StringBuilder("{");
        if (motivoId != null) sb.append("\"motivoId\":\"").append(motivoId).append("\"");
        if (testo != null) {
            if (sb.length() > 1) sb.append(",");
            sb.append("\"testo\":\"").append(testo).append("\"");
        }
        return sb.append("}").toString();
    }

    private String persona(ClientApi segr) throws Exception {
        return persona(segr, "Annullo");
    }

    private String persona(ClientApi segr, String nome) throws Exception {
        return creaId(segr, "/api/clienti", "{\"nome\":\"" + nome + "\",\"cognome\":\"Prova\",\"dataNascita\":\"1985-02-03\"}");
    }

    private String addebito(ClientApi c, String persona, String descrizione, double importo) throws Exception {
        return creaId(c, "/api/pagamenti/addebiti", "{\"personaId\":\"" + persona + "\",\"descrizione\":\"" + descrizione + "\",\"importo\":" + importo
            + ",\"scadenza\":\"2033-12-31\"}");
    }

    private String addebito(ClientApi segr, String persona, int importo) throws Exception {
        return addebito(segr, persona, "Ingresso", importo);
    }

    private String paga(ClientApi c, String persona, String addebito, int importo) throws Exception {
        return creaId(c, "/api/pagamenti", "{\"paganteId\":\"" + persona + "\",\"addebiti\":[\"" + addebito + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(c, "Contanti") + "\",\"importo\":" + importo + "}]}");
    }

    private String pagaConMetodo(ClientApi c, String persona, String metodo, double importo) throws Exception {
        String a = addebito(c, persona, "Ingresso", importo);
        return creaId(c, "/api/pagamenti", "{\"paganteId\":\"" + persona + "\",\"addebiti\":[\"" + a + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(c, metodo) + "\",\"importo\":" + importo + "}]}");
    }

    private String pagaMisto(ClientApi c, String persona, double contanti, double bancomat) throws Exception {
        String a = addebito(c, persona, "Corso", contanti + bancomat);
        return creaId(c, "/api/pagamenti", "{\"paganteId\":\"" + persona + "\",\"addebiti\":[\"" + a + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(c, "Contanti") + "\",\"importo\":" + contanti + "},{\"metodoId\":\"" + metodoPagamento(c, "Bancomat") + "\",\"importo\":" + bancomat + "}]}");
    }

    /** Persona, addebito e pagamento da 10 €: {persona, addebito, pagamento}. */
    private String[] pagamento(ClientApi segr) throws Exception {
        String p = persona(segr);
        String a = addebito(segr, p, 10);
        return new String[] {p, a, paga(segr, p, a, 10)};
    }

    private static Map<String, Object> conto(ClientApi c, String persona) throws Exception {
        return ok(c.get("/api/pagamenti/persone/" + persona));
    }

    private static Map<String, Object> pagamentoNelConto(ClientApi c, String persona, String id) throws Exception {
        return elenco(conto(c, persona).get("pagamenti")).stream().filter(p -> id.equals(p.get("id"))).findFirst().orElseThrow();
    }

    private static Map<String, Object> addebitoNelConto(ClientApi c, String persona, String id) throws Exception {
        return elenco(conto(c, persona).get("addebiti")).stream().filter(p -> id.equals(p.get("id"))).findFirst().orElseThrow();
    }

    private static List<Map<String, Object>> ricevuteDi(ClientApi c, String pagamento) throws Exception {
        return mappe(c.get("/api/ricevute?pagamentoId=" + pagamento));
    }

    private static List<Map<String, Object>> emetti(ClientApi c, String pagamento, String modo) throws Exception {
        var r = c.post("/api/ricevute", "{\"pagamentoId\":\"" + pagamento + "\"" + (modo == null ? "" : ",\"modo\":\"" + modo + "\"") + "}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return lista(r).stream().map(ProvaApi::mappa).toList();
    }

    private static String testoDelPdf(byte[] pdf) throws Exception {
        var lettore = new PdfReader(pdf);
        try {
            var estrattore = new PdfTextExtractor(lettore);
            StringBuilder sb = new StringBuilder();
            for (int i = 1; i <= lettore.getNumberOfPages(); i++) sb.append(estrattore.getTextFromPage(i)).append('\n');
            return sb.toString();
        } finally {
            lettore.close();
        }
    }

    /** Un account nuovo (senza ruolo se {@code permessi} è null, altrimenti con un ruolo nuovo con quei permessi), già entrato. */
    private ClientApi accountCon(ClientApi admin, String permessi) throws Exception {
        String s = sfx();
        String codice = null;
        if (permessi != null) {
            String nome = "Ruolo di prova " + s;
            codice = (String) crea(admin, "/api/ruoli", "{\"nome\":\"" + nome + "\"}").get("codice");
            assertThat(admin.put("/api/ruoli/" + codice, "{\"nome\":\"" + nome + "\",\"permessi\":" + permessi + "}").statusCode()).isEqualTo(204);
        }
        String email = "prova." + s + "@demo.leone";
        var r = creato(admin.post("/api/account", "{\"nome\":\"Prova\",\"cognome\":\"Tester" + s + "\",\"email\":\"" + email + "\"}"));
        String accountId = (String) r.get("accountId");
        String temporanea = (String) r.get("password");
        if (codice != null) crea(admin, "/api/ruoli/" + codice + "/assegnazioni", "{\"accountId\":\"" + accountId + "\"}");
        var c = come(email, temporanea);
        assertThat(c.put("/api/me/password", "{\"attuale\":\"" + temporanea + "\",\"nuova\":\"unaPasswordLunga1\"}").statusCode()).isEqualTo(204);
        return c;
    }

    // ── Motivi e impostazioni ───────────────────────────────────────────────

    @Test
    void leVociDiPartenzaPerAmbitoNellOrdine() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        var senzaRuoli = accountCon(admin, null);

        assertThat(testiPerAmbito(coord, "PAGAMENTO")).containsExactly("Registrato due volte", "Importo sbagliato", "Persona sbagliata",
            "Metodo di pagamento sbagliato", "Il cliente ha rinunciato", "Altro");
        assertThat(testiPerAmbito(coord, "ADDEBITO")).containsExactly("Registrato due volte", "Importo sbagliato", "Persona sbagliata",
            "Il cliente ha rinunciato", "Altro");
        assertThat(testiPerAmbito(coord, "RICEVUTA")).containsExactly("Registrato due volte", "Importo sbagliato", "Persona sbagliata",
            "Intestata alla persona sbagliata", "Dati sbagliati", "Altro");
        assertThat(testiPerAmbito(segr, "ABBONAMENTO")).containsExactly("Registrato due volte", "Persona sbagliata", "Date sbagliate", "Altro");
        assertThat(testiPerAmbito(segr, "TESSERAMENTO")).containsExactly("Registrato due volte", "Persona sbagliata", "Date sbagliate", "Altro");
        assertThat(testiPerAmbito(segr, "CERTIFICATO")).containsExactly("Registrato due volte", "Persona sbagliata", "Date sbagliate", "Tipo sbagliato");

        // campi e flag conTesto per ogni ambito: mai testo libero sul certificato
        for (String ambito : AMBITI) {
            var v = vociAmbito(coord, ambito);
            assertThat(v).as(ambito).allSatisfy(x -> assertThat(x).containsKeys("id", "testo", "conTesto"));
            if ("CERTIFICATO".equals(ambito)) assertThat(v).allSatisfy(x -> assertThat(x).containsEntry("conTesto", false));
            else assertThat(v.stream().filter(x -> "Altro".equals(x.get("testo")))).as(ambito).anySatisfy(x -> assertThat(x).containsEntry("conTesto", true));
        }
        assertThat(coord.get("/api/annullamenti/motivi?ambito=INVENTATO").statusCode()).isEqualTo(400);

        // permessi per ambito: soldi richiede «Annullare pagamenti», scheda richiede «Clienti»
        for (String ambito : List.of("PAGAMENTO", "ADDEBITO", "RICEVUTA")) assert403(segr.get("/api/annullamenti/motivi?ambito=" + ambito));
        for (String ambito : AMBITI) {
            assert403(staff.get("/api/annullamenti/motivi?ambito=" + ambito));
            assert403(senzaRuoli.get("/api/annullamenti/motivi?ambito=" + ambito));
            assertThat(anonimo().get("/api/annullamenti/motivi?ambito=" + ambito).statusCode()).isIn(401, 403);
        }

        // l'elenco delle impostazioni distingue «Altro» di sistema da quello degli ambiti facoltativi
        var altroSoldi = voci(admin).stream().filter(v -> "Altro".equals(v.get("testo")) && ((List<?>) v.get("ambiti")).contains("RICEVUTA")).findFirst().orElseThrow();
        assertThat(altroSoldi).containsEntry("diSistema", true).containsEntry("conTesto", true).containsEntry("eliminabile", false);
        var altroScheda = voci(admin).stream().filter(v -> "Altro".equals(v.get("testo")) && ((List<?>) v.get("ambiti")).contains("ABBONAMENTO")).findFirst().orElseThrow();
        assertThat(altroScheda).containsEntry("diSistema", false).containsEntry("conTesto", true).containsEntry("eliminabile", true);
    }

    @Test
    void leImpostazioniLeVedeEleCambiaSoloChiHaIlPermesso() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        var senzaRuoli = accountCon(admin, null);
        String corpoVoce = "{\"testo\":\"Voce di prova\",\"ambiti\":[\"PAGAMENTO\"],\"conTesto\":false}";
        for (var c : List.of(coord, segr, senzaRuoli)) {
            assert403(c.get(VOCI));
            assert403(c.post(VOCI, corpoVoce));
            assert403(c.put(VOCI + "/" + UUID.randomUUID(), corpoVoce));
            assert403(c.delete(VOCI + "/" + UUID.randomUUID()));
            assert403(c.put(VOCI + "/ordine", "{\"ids\":[]}"));
            assert403(c.get("/api/impostazioni/annullamenti"));
            assert403(c.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"GIORNATA\"}"));
        }
        assertThat(anonimo().get(VOCI).statusCode()).isIn(401, 403);

        assertThat(ok(admin.get("/api/impostazioni/annullamenti"))).containsEntry("limitePagamenti", "SEMPRE");
        try {
            for (String limite : List.of("GIORNATA", "CHIUSURA_CASSA", "SEMPRE")) {
                impostaLimite(admin, limite);
                assertThat(ok(admin.get("/api/impostazioni/annullamenti"))).containsEntry("limitePagamenti", limite);
            }
            assertThat(admin.put("/api/impostazioni/annullamenti", "{}").statusCode()).isEqualTo(400);
            assertThat(admin.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"MAI\"}").statusCode()).isEqualTo(400);
        } finally {
            impostaLimite(admin, "SEMPRE");
        }
        assertThat(ok(admin.get("/api/impostazioni/annullamenti"))).containsEntry("limitePagamenti", "SEMPRE");
    }

    @Test
    void creareModificareOrdinareEdEliminareUnaVoce() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String nome = nuovoNome("Voce di prova");
        var creata = crea(admin, VOCI, "{\"testo\":\"" + nome + "\",\"ambiti\":[\"PAGAMENTO\",\"ADDEBITO\"]}");
        String id = (String) creata.get("id");
        assertThat(creata).containsEntry("attivo", true).containsEntry("conTesto", false).containsEntry("diSistema", false).containsEntry("eliminabile", true);
        try {
            // convalide: nome vuoto o troppo lungo, ambiti mancanti o sconosciuti, «conTesto» sul certificato
            assertThat(admin.post(VOCI, "{\"testo\":\" \",\"ambiti\":[\"PAGAMENTO\"]}").statusCode()).isEqualTo(400);
            assertThat(admin.post(VOCI, "{\"testo\":\"" + "x".repeat(81) + "\",\"ambiti\":[\"PAGAMENTO\"]}").statusCode()).isEqualTo(400);
            assertThat(admin.post(VOCI, "{\"testo\":\"Senza ambiti\",\"ambiti\":[]}").statusCode()).isEqualTo(400);
            assertThat(admin.post(VOCI, "{\"testo\":\"Ambito finto\",\"ambiti\":[\"INVENTATO\"]}").statusCode()).isEqualTo(400);
            var certificatoConTesto = admin.post(VOCI, "{\"testo\":\"Dati sanitari\",\"ambiti\":[\"CERTIFICATO\"],\"conTesto\":true}");
            assertThat(certificatoConTesto.statusCode()).isEqualTo(400);
            assertThat(certificatoConTesto.body()).contains("certificato");
            assertThat(admin.post(VOCI, "{\"testo\":\"Altro misto\",\"ambiti\":[\"ABBONAMENTO\",\"CERTIFICATO\"],\"conTesto\":true}").statusCode()).isEqualTo(400);
            assertThat(admin.put(VOCI + "/" + id, "{\"testo\":\"" + nome + "\",\"ambiti\":[\"PAGAMENTO\",\"CERTIFICATO\"],\"conTesto\":true,\"attivo\":true}").statusCode()).isEqualTo(400);

            // compare per i suoi ambiti, in fondo; spenta sparisce; si modifica
            assertThat(testiPerAmbito(coord, "PAGAMENTO")).endsWith(nome);
            assertThat(testiPerAmbito(coord, "ADDEBITO")).contains(nome);
            assertThat(testiPerAmbito(coord, "RICEVUTA")).doesNotContain(nome);
            ok(admin.put(VOCI + "/" + id, "{\"attivo\":false}"));
            assertThat(testiPerAmbito(coord, "PAGAMENTO")).doesNotContain(nome);
            var modificata = ok(admin.put(VOCI + "/" + id, "{\"testo\":\"" + nome + " bis\",\"ambiti\":[\"PAGAMENTO\"],\"attivo\":true}"));
            assertThat(modificata).containsEntry("testo", nome + " bis").containsEntry("attivo", true);
            assertThat(modificata.get("ambiti")).isEqualTo(List.of("PAGAMENTO"));

            // riordino: tutte le voci, ognuna una volta; l'ordine vale anche per chi sceglie
            List<String> ids = voci(admin).stream().map(v -> (String) v.get("id")).toList();
            assertThat(admin.put(VOCI + "/ordine", "{\"ids\":[]}").statusCode()).isEqualTo(400);
            assertThat(admin.put(VOCI + "/ordine", "{\"ids\":[\"" + String.join("\",\"", ids.subList(1, ids.size())) + "\"]}").statusCode()).isEqualTo(400);
            var rovesciato = new ArrayList<>(ids);
            Collections.reverse(rovesciato);
            try {
                var r = mappe(admin.put(VOCI + "/ordine", "{\"ids\":[\"" + String.join("\",\"", rovesciato) + "\"]}"));
                assertThat(r.stream().map(v -> (String) v.get("id")).toList()).isEqualTo(rovesciato);
                var vociPagamento = vociAmbito(coord, "PAGAMENTO").stream().map(v -> (String) v.get("id")).toList();
                assertThat(vociPagamento).as("l'ordine vale anche per chi sceglie").isEqualTo(rovesciato.stream().filter(vociPagamento::contains).toList());
            } finally {
                mappe(admin.put(VOCI + "/ordine", "{\"ids\":[\"" + String.join("\",\"", ids) + "\"]}"));
            }
            assertThat(voci(admin).stream().map(v -> (String) v.get("id")).toList()).isEqualTo(ids);

            assert403(segr.delete(VOCI + "/" + id));
        } finally {
            assertThat(admin.delete(VOCI + "/" + id).statusCode()).isEqualTo(204);
        }
        assertThat(voci(admin)).extracting(v -> v.get("id")).doesNotContain(id);
        assertThat(admin.delete(VOCI + "/" + id).statusCode()).isEqualTo(404);
    }

    @Test
    void altroDiSistemaNonSiEliminaNeSiSpegneMaUnAltroDiUnaltroAmbitoSi() throws Exception {
        var admin = come("admin@demo.leone");
        var sistema = voci(admin).stream().filter(v -> Boolean.TRUE.equals(v.get("diSistema"))).toList();
        assertThat(sistema).as("«Altro» di pagamento, addebito e ricevuta").hasSize(1);
        var altroSistema = sistema.getFirst();
        String altro = (String) altroSistema.get("id");
        assertThat((List<Object>) altroSistema.get("ambiti")).containsExactlyInAnyOrder("PAGAMENTO", "ADDEBITO", "RICEVUTA");
        assertThat(altroSistema).containsEntry("conTesto", true).containsEntry("eliminabile", false);
        assertThat(String.valueOf(altroSistema.get("motivoBlocco")).split("\n")).as("il perché su due righe").hasSize(2);

        assertBloccoADueRighe(admin.delete(VOCI + "/" + altro));
        assertBloccoADueRighe(admin.put(VOCI + "/" + altro, "{\"attivo\":false}"));
        assertBloccoADueRighe(admin.put(VOCI + "/" + altro, "{\"conTesto\":false}"));
        assertBloccoADueRighe(admin.put(VOCI + "/" + altro, "{\"ambiti\":[\"PAGAMENTO\"]}"));
        assertThat(voci(admin).stream().filter(v -> altro.equals(v.get("id"))).findFirst().orElseThrow()).containsEntry("attivo", true);
        // rinominarla si può (poi torna com'era)
        try {
            ok(admin.put(VOCI + "/" + altro, "{\"testo\":\"Altro motivo\"}"));
        } finally {
            ok(admin.put(VOCI + "/" + altro, "{\"testo\":\"Altro\"}"));
        }

        // l'«Altro» degli ambiti facoltativi è eliminabile: lo prova una voce uguale creata apposta
        String id = creaVoce(admin, nuovoNome("Altro prova"), "[\"ABBONAMENTO\",\"TESSERAMENTO\"]", true);
        assertThat(voci(admin).stream().filter(v -> id.equals(v.get("id"))).findFirst().orElseThrow())
            .containsEntry("eliminabile", true).containsEntry("motivoBlocco", null);
        assertThat(admin.delete(VOCI + "/" + id).statusCode()).isEqualTo(204);
    }

    @Test
    void ilDatabaseRifiutaLAltroPerIlCertificato() {
        assertThatThrownBy(() -> db.update("insert into motivo_annullamento (testo, ambiti, con_testo, ordine) values ('Altro sanitario', array['CERTIFICATO'], true, 999)"))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> db.update("insert into motivo_annullamento (testo, ambiti, con_testo, ordine) values ('Ambito strano', array['TURNO'], false, 999)"))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> db.update("insert into motivo_annullamento (testo, ambiti, con_testo, ordine) values ('Senza ambiti', array[]::varchar[], false, 999)"))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> db.update("update impostazioni_annullamenti set limite_pagamenti = 'MAI'")).isInstanceOf(DataIntegrityViolationException.class);
    }

    // ── Annullamento di pagamenti, addebiti, ricevute e PDF ─────────────────

    @Test
    void annulloDelPagamentoConLaVoceScelta() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String[] x = pagamento(segr);
        String url = "/api/pagamenti/" + x[2] + "/annulla";
        String doppio = voce(admin, "Registrato due volte", "PAGAMENTO");

        // senza permesso, senza motivo, solo testo o voce inesistente
        assert403(segr.post(url, corpo(doppio, null)));
        assertThat(anonimo().post(url, corpo(doppio, null), false).statusCode()).isIn(401, 403);
        var senza = coord.post(url, "{}");
        assertThat(senza.statusCode()).isEqualTo(400);
        assertThat(detail(senza)).contains("Scegli il motivo dell'annullamento.");
        assertThat(coord.post(url, corpo(null, "Un testo ma nessuna voce")).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(UUID.randomUUID().toString(), null)).statusCode()).isEqualTo(400);
        assertThat(pagamentoNelConto(segr, x[0], x[2]).get("annullatoIl")).isNull();
        assertThat(mappa(conto(coord, x[0]).get("totali"))).containsEntry("daPagare", 0.0);

        var r = coord.post(url, corpo(doppio, null));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(204);
        var p = pagamentoNelConto(segr, x[0], x[2]);
        assertThat(p).containsEntry("motivoVoce", "Registrato due volte").containsEntry("annullatoDa", "Paolo Galli").containsEntry("annulloAutomatico", false);
        assertThat(p.get("motivoTesto")).isNull();
        assertThat(p.get("annullatoIl")).isNotNull();
        // chi non ha il potere di annullare vede motivo e autore ma non «annullabile» né il blocco
        assertThat(p.get("annullabile")).isNull();
        assertThat(p.get("bloccoAnnullo")).isNull();
        assertThat(mappa(conto(coord, x[0]).get("totali"))).containsEntry("daPagare", 10.0);
        // già annullato
        assertThat(coord.post(url, corpo(doppio, null)).statusCode()).isIn(400, 409);
    }

    @Test
    void conAltroServeIlTestoEUnTestoSenzaAltroSiIgnora() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String altroId = voce(admin, "Altro", "PAGAMENTO");
        String doppio = voce(admin, "Registrato due volte", "PAGAMENTO");

        String[] x = pagamento(segr);
        String url = "/api/pagamenti/" + x[2] + "/annulla";
        var senzaTesto = coord.post(url, corpo(altroId, null));
        assertThat(senzaTesto.statusCode()).isEqualTo(400);
        assertThat(detail(senzaTesto)).contains("Scrivi il motivo: hai scelto «Altro».");
        assertThat(coord.post(url, corpo(altroId, "   ")).statusCode()).isEqualTo(400);
        var lungo = coord.post(url, corpo(altroId, "a".repeat(301)));
        assertThat(lungo.statusCode()).isEqualTo(400);
        assertThat(detail(lungo)).contains("Il motivo è troppo lungo (al massimo 300 caratteri).");
        assertThat(pagamentoNelConto(segr, x[0], x[2]).get("annullatoIl")).isNull();
        // 300 sì (con trim)
        assertThat(coord.post(url, corpo(altroId, "  " + "a".repeat(300) + "  ")).statusCode()).isEqualTo(204);
        assertThat(pagamentoNelConto(segr, x[0], x[2])).containsEntry("motivoVoce", "Altro").containsEntry("motivoTesto", "a".repeat(300));

        // un testo con una voce senza «Altro» si ignora
        String[] y = pagamento(segr);
        assertThat(coord.post("/api/pagamenti/" + y[2] + "/annulla", corpo(doppio, "Questo non si salva")).statusCode()).isEqualTo(204);
        var p = pagamentoNelConto(segr, y[0], y[2]);
        assertThat(p).containsEntry("motivoVoce", "Registrato due volte");
        assertThat(p.get("motivoTesto")).isNull();
    }

    @Test
    void unaVoceDiUnAltroAmbitoOSpentaNonVale() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String[] x = pagamento(segr);
        String url = "/api/pagamenti/" + x[2] + "/annulla";
        // «Tipo sbagliato» è del certificato, «Dati sbagliati» delle ricevute
        var altroAmbito = coord.post(url, corpo(voce(admin, "Tipo sbagliato", "CERTIFICATO"), null));
        assertThat(altroAmbito.statusCode()).isEqualTo(400);
        assertThat(detail(altroAmbito)).contains("Quella voce non vale per questo annullamento.");
        assertThat(coord.post(url, corpo(voce(admin, "Dati sbagliati", "RICEVUTA"), null)).statusCode()).isEqualTo(400);

        String spenta = creaVoce(admin, nuovoNome("Spenta"), "[\"PAGAMENTO\"]", false);
        try {
            ok(admin.put(VOCI + "/" + spenta, "{\"attivo\":false}"));
            var r = coord.post(url, corpo(spenta, null));
            assertThat(r.statusCode()).isEqualTo(400);
            assertThat(detail(r)).contains("Quella voce non vale per questo annullamento.");
            assertThat(pagamentoNelConto(segr, x[0], x[2]).get("annullatoIl")).isNull();
        } finally {
            admin.delete(VOCI + "/" + spenta);
        }
    }

    @Test
    void ilCorpoVecchioConIlSoloMotivoNonSiAccettaPiu() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        String[] x = pagamento(segr);
        // senza motivoId: 400 su due righe, anche se c'è il vecchio {motivo}
        var r = coord.post("/api/pagamenti/" + x[2] + "/annulla", "{\"motivo\":\"Errore di cassa\"}");
        assertThat(r.statusCode()).isEqualTo(400);
        assertThat(detail(r)).isEqualTo("Scegli il motivo dell'annullamento.\nTocca una voce dell'elenco.");
        assertThat(coord.post("/api/pagamenti/" + x[2] + "/annulla", "{}").statusCode()).isEqualTo(400);
        String a = addebito(segr, x[0], 7);
        assertThat(coord.post("/api/pagamenti/addebiti/" + a + "/annulla", "{\"motivo\":\"Già data\"}").statusCode()).isEqualTo(400);
        assertThat(coord.post("/api/ricevute/" + UUID.randomUUID() + "/annulla", "{\"motivo\":\"x\"}").statusCode()).isEqualTo(400);
    }

    @Test
    void voceRinominataOEliminataGliAnnulliPassatiNonCambiano() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String nome = nuovoNome("Voce effimera");
        String id = creaVoce(admin, nome, "[\"PAGAMENTO\"]", false);
        String[] x = pagamento(segr);
        String[] y = pagamento(segr);
        try {
            assertThat(coord.post("/api/pagamenti/" + x[2] + "/annulla", corpo(id, null)).statusCode()).isEqualTo(204);
            assertThat(pagamentoNelConto(segr, x[0], x[2])).containsEntry("motivoVoce", nome);
            assertThat(db.queryForObject("select motivo_id from pagamento where id = ?::uuid", UUID.class, x[2])).isEqualTo(UUID.fromString(id));

            // rinominata: l'annullo passato tiene il nome vecchio, il nuovo copia quello nuovo
            ok(admin.put(VOCI + "/" + id, "{\"testo\":\"" + nome + " rinominata\"}"));
            assertThat(pagamentoNelConto(segr, x[0], x[2])).containsEntry("motivoVoce", nome);
            assertThat(coord.post("/api/pagamenti/" + y[2] + "/annulla", corpo(id, null)).statusCode()).isEqualTo(204);
            assertThat(pagamentoNelConto(segr, y[0], y[2])).containsEntry("motivoVoce", nome + " rinominata");

            // eliminata (anche se usata): entrambi gli annulli mantengono la copia e motivo_id diventa null
            assertThat(admin.delete(VOCI + "/" + id).statusCode()).isEqualTo(204);
            assertThat(pagamentoNelConto(segr, x[0], x[2])).containsEntry("motivoVoce", nome).containsEntry("annullatoDa", "Paolo Galli");
            assertThat(pagamentoNelConto(segr, y[0], y[2])).containsEntry("motivoVoce", nome + " rinominata");
            assertThat(db.queryForObject("select motivo_id from pagamento where id = ?::uuid", UUID.class, x[2])).isNull();
        } finally {
            admin.delete(VOCI + "/" + id);
        }
    }

    @Test
    void annulloDiUnAddebitoConLaVoce() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr);
        String a = addebito(segr, p, 12);
        String url = "/api/pagamenti/addebiti/" + a + "/annulla";
        String importoSbagliato = voce(admin, "Importo sbagliato", "ADDEBITO");
        String altroAdd = altro(coord, "ADDEBITO");

        assert403(segr.post(url, corpo(importoSbagliato, null)));
        assertThat(coord.post(url, "{}").statusCode()).isEqualTo(400);
        // «Metodo di pagamento sbagliato» è solo dei pagamenti
        assertThat(coord.post(url, corpo(voce(admin, "Metodo di pagamento sbagliato", "PAGAMENTO"), null)).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(altroAdd, null)).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(altroAdd, "a".repeat(301))).statusCode()).isEqualTo(400);
        assertThat(addebitoNelConto(segr, p, a).get("annullatoIl")).isNull();

        assertThat(coord.post(url, corpo(importoSbagliato, null)).statusCode()).isEqualTo(204);
        assertThat(addebitoNelConto(segr, p, a)).containsEntry("stato", "ANNULLATO").containsEntry("motivoVoce", "Importo sbagliato")
            .containsEntry("annullatoDa", "Paolo Galli").containsEntry("annulloAutomatico", false);

        // «Altro» con testo
        String a2 = addebito(segr, p, "Cuffia due", 8);
        assertThat(coord.post("/api/pagamenti/addebiti/" + a2 + "/annulla", corpo(altroAdd, "Messo sul conto sbagliato")).statusCode()).isEqualTo(204);
        assertThat(addebitoNelConto(segr, p, a2)).containsEntry("motivoVoce", "Altro").containsEntry("motivoTesto", "Messo sul conto sbagliato");

        // un addebito già pagato non si annulla: prima il pagamento (messaggio su due righe)
        String pagato = addebito(segr, p, "Gara", 10);
        paga(segr, p, pagato, 10);
        assertBloccoADueRighe(coord.post("/api/pagamenti/addebiti/" + pagato + "/annulla", corpo(importoSbagliato, null)));
    }

    @Test
    void annulloDelPagamentoAnnullaLeRicevuteComeAutomatiche() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-16T10:00");
        String papa = persona(segr, "Papa");
        String uno = creaId(segr, "/api/clienti", "{\"nome\":\"Uno\",\"cognome\":\"Catena\",\"dataNascita\":\"2017-01-01\"}");
        String due = creaId(segr, "/api/clienti", "{\"nome\":\"Due\",\"cognome\":\"Catena\",\"dataNascita\":\"2019-01-01\"}");
        for (String figlio : List.of(uno, due)) creaId(segr, "/api/clienti/" + figlio + "/tutori", "{\"tutoreId\":\"" + papa + "\",\"relazione\":\"PADRE\"}");
        String a1 = addebito(segr, uno, "Corso uno", 100);
        String a2 = addebito(segr, due, "Corso due", 80);
        String pag = creaId(segr, "/api/pagamenti", "{\"paganteId\":\"" + papa + "\",\"addebiti\":[\"" + a1 + "\",\"" + a2 + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(segr, "Contanti") + "\",\"importo\":180}],\"separati\":false}");
        var ricevute = emetti(segr, pag, "PERSONA");
        assertThat(ricevute).hasSize(2);

        // una delle due già annullata a mano: la catena non la sovrascrive
        String giaFatta = (String) ricevute.getFirst().get("id");
        assertThat(coord.post("/api/ricevute/" + giaFatta + "/annulla", corpo(idVoce(coord, "RICEVUTA", "Dati sbagliati"), null)).statusCode()).isEqualTo(200);

        assertThat(coord.post("/api/pagamenti/" + pag + "/annulla", corpo(idVoce(coord, "PAGAMENTO", "Registrato due volte"), null)).statusCode()).isEqualTo(204);
        var dopo = ricevuteDi(segr, pag);
        assertThat(dopo).hasSize(2).allSatisfy(x -> assertThat(x.get("annullataIl")).isNotNull());
        var automatica = dopo.stream().filter(x -> !giaFatta.equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(automatica).containsEntry("annulloAutomatico", true).containsEntry("motivoVoce", "Pagamento annullato")
            .containsEntry("motivoTesto", "Registrato due volte").containsEntry("annullatoDa", "Paolo Galli");
        var manuale = dopo.stream().filter(x -> giaFatta.equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(manuale).containsEntry("annulloAutomatico", false).containsEntry("motivoVoce", "Dati sbagliati");
        assertThat(pagamentoNelConto(coord, papa, pag)).containsEntry("annulloAutomatico", false).containsEntry("motivoVoce", "Registrato due volte");
        // su un pagamento annullato non si emettono più ricevute
        assertThat(segr.post("/api/ricevute", "{\"pagamentoId\":\"" + pag + "\"}").statusCode()).isEqualTo(409);
    }

    @Test
    void annulloDiUnaRicevutaConVoceESenzaLimiteDiTempo() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-14T10:00");
        String anna = persona(segr, "Ricevuta");
        String pag = pagaConMetodo(segr, anna, "Contanti", 60);
        String id = (String) emetti(segr, pag, null).getFirst().get("id");
        String url = "/api/ricevute/" + id + "/annulla";
        String datiSbagliati = idVoce(coord, "RICEVUTA", "Dati sbagliati");
        String altroRic = altro(coord, "RICEVUTA");

        assert403(segr.post(url, corpo(datiSbagliati, null)));
        assertThat(coord.post(url, "{}").statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(altroRic, null)).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(altroRic, "a".repeat(301))).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(idVoce(coord, "PAGAMENTO", "Metodo di pagamento sbagliato"), null)).statusCode()).isEqualTo(400);
        assertThat(ricevuteDi(segr, pag).getFirst().get("annullataIl")).isNull();

        // anche con il limite «in giornata», tre giorni dopo: per le ricevute non c'è limite di tempo
        impostaLimite(admin, "GIORNATA");
        orologio.alle("2029-04-17T10:00");
        var rifatta = mappe(coord.post(url, "{\"motivoId\":\"" + datiSbagliati + "\",\"rifai\":true}"));
        assertThat(rifatta).hasSize(1);
        var vecchia = ricevuteDi(segr, pag).stream().filter(x -> id.equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(vecchia).containsEntry("motivoVoce", "Dati sbagliati").containsEntry("annullatoDa", "Paolo Galli")
            .containsEntry("annulloAutomatico", false).containsEntry("sostituitaDa", rifatta.getFirst().get("id"));
        assertThat(vecchia.get("annullataIl")).isNotNull();
        assertThat(vecchia.get("motivoTesto")).isNull();
    }

    @Test
    void ilPdfDellaRicevutaAnnullataStampaSoloLaVoceEIlRimando() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-15T10:00");
        String nota = "Nota interna riservata " + sfx();

        // con «Altro» e rifai=true: nel PDF la sola voce e il rimando alla ricevuta nuova, mai il testo libero
        String[] x = pagamento(segr);
        String r1 = (String) emetti(segr, x[2], null).getFirst().get("id");
        var rifatta1 = mappe(coord.post("/api/ricevute/" + r1 + "/annulla",
            "{\"motivoId\":\"" + altro(coord, "RICEVUTA") + "\",\"testo\":\"" + nota + "\",\"rifai\":true}"));
        assertThat(ricevuteDi(coord, x[2]).stream().filter(r -> r1.equals(r.get("id"))).findFirst().orElseThrow())
            .containsEntry("motivoVoce", "Altro").containsEntry("motivoTesto", nota).containsEntry("annullatoDa", "Paolo Galli").containsEntry("annulloAutomatico", false);
        var pdf1 = segr.scarica("/api/ricevute/" + r1 + "/pdf");
        assertThat(pdf1.statusCode()).isEqualTo(200);
        String testo1 = testoDelPdf(pdf1.body());
        assertThat(testo1).contains("Annullata: Altro").contains((String) rifatta1.getFirst().get("numero")).doesNotContain(nota);

        // con una voce normale e rifai=true: stampa la voce e il numero della nuova ricevuta
        String[] y = pagamento(segr);
        String r2 = (String) emetti(segr, y[2], null).getFirst().get("id");
        var rifatta2 = mappe(coord.post("/api/ricevute/" + r2 + "/annulla",
            "{\"motivoId\":\"" + idVoce(coord, "RICEVUTA", "Dati sbagliati") + "\",\"rifai\":true}"));
        assertThat(rifatta2).hasSize(1);
        assertThat(testoDelPdf(segr.scarica("/api/ricevute/" + r2 + "/pdf").body()))
            .contains("Annullata: Dati sbagliati").contains((String) rifatta2.getFirst().get("numero"));

        // con «Altro» senza rifai: nel PDF solo la voce, mai il testo libero
        String[] z = pagamento(segr);
        String r3 = (String) emetti(segr, z[2], null).getFirst().get("id");
        assertThat(coord.post("/api/ricevute/" + r3 + "/annulla", annulloAltro(coord, "RICEVUTA", "Indirizzo sbagliato")).statusCode()).isEqualTo(200);
        assertThat(testoDelPdf(segr.scarica("/api/ricevute/" + r3 + "/pdf").body())).contains("Annullata: Altro").doesNotContain("Indirizzo sbagliato");

        // un annullo storico con solo testo libero nel DB: «ANNULLATA» senza stampare il testo libero
        String[] w = pagamento(segr);
        String r4 = (String) emetti(segr, w[2], null).getFirst().get("id");
        assertThat(coord.post("/api/ricevute/" + r4 + "/annulla", corpo(idVoce(coord, "RICEVUTA", "Persona sbagliata"), null)).statusCode()).isEqualTo(200);
        assertThat(db.update("update ricevuta set motivo_voce = null, motivo_id = null, motivo_annullamento = 'Testo libero di una volta' where id = ?::uuid", r4))
            .isEqualTo(1);
        assertThat(testoDelPdf(segr.scarica("/api/ricevute/" + r4 + "/pdf").body()))
            .containsIgnoringCase("ANNULLATA").doesNotContain("Testo libero di una volta").doesNotContain("Persona sbagliata");
    }

    // ── Limiti temporali ────────────────────────────────────────────────────

    @Test
    void conIlLimiteInGiornataOltreLaMezzanotteDiRomaSiBloccaESuperaConIlPermesso() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var conPotere = accountCon(admin, "[\"CLIENTI\",\"PAGAMENTI\",\"PAGAMENTI_ANNULLA\",\"ANNULLA_SENZA_LIMITE\"]");
        var soloLimite = accountCon(admin, "[\"CLIENTI\",\"PAGAMENTI\",\"ANNULLA_SENZA_LIMITE\"]");
        String voceId = idVoce(coord, "PAGAMENTO", "Importo sbagliato");
        impostaLimite(admin, "GIORNATA");

        // registrato a mezzanotte e mezza di Roma (in UTC è ancora il giorno prima), annullato alle 23:50 dello stesso giorno: si può
        orologio.alle("2029-05-10T00:30");
        String anna = persona(segr, "Limite");
        String presto = pagaConMetodo(segr, anna, "Contanti", 10);
        orologio.alle("2029-05-10T10:00");
        String mezzogiorno = pagaConMetodo(segr, anna, "Contanti", 20);
        String daSuperare = pagaConMetodo(segr, anna, "Contanti", 30);
        String perAdmin = pagaConMetodo(segr, anna, "Contanti", 40);
        String sistema = pagaConMetodo(segr, anna, "Contanti", 50);
        orologio.alle("2029-05-10T23:50");
        var dto = pagamentoNelConto(coord, anna, mezzogiorno);
        assertThat(dto).containsEntry("annullabile", true);
        assertThat(dto.get("bloccoAnnullo")).isNull();
        assertThat(coord.post("/api/pagamenti/" + presto + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);

        // dalla mezzanotte è un altro giorno: bloccato, con due righe che dicono cosa fare
        orologio.alle("2029-05-11T00:10");
        var bloccato = pagamentoNelConto(coord, anna, mezzogiorno);
        assertThat(bloccato).containsEntry("annullabile", false);
        String[] righe = String.valueOf(bloccato.get("bloccoAnnullo")).split("\n");
        assertThat(righe).hasSize(2);
        assertThat(righe[0]).startsWith("Non si può più annullare:");
        assertThat(righe[1]).startsWith("Chiedi a chi può annullare senza limite di tempo:");
        // chi non può annullare non vede né il permesso né il blocco
        var visto = pagamentoNelConto(segr, anna, mezzogiorno);
        assertThat(visto.get("annullabile")).isNull();
        assertThat(visto.get("bloccoAnnullo")).isNull();
        var r = coord.post("/api/pagamenti/" + mezzogiorno + "/annulla", corpo(voceId, null));
        assertBloccoADueRighe(r);
        assertThat(detail(r)).startsWith("Non si può più annullare:").contains("senza limite di tempo");
        assertThat(pagamentoNelConto(coord, anna, mezzogiorno).get("annullatoIl")).isNull();

        // chi ha «Annullare senza limite di tempo» (e «Annullare pagamenti») passa, e l'admin ha sempre tutti i poteri
        assertThat(pagamentoNelConto(conPotere, anna, daSuperare)).containsEntry("annullabile", true);
        assertThat(conPotere.post("/api/pagamenti/" + daSuperare + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
        assertThat(admin.post("/api/pagamenti/" + perAdmin + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
        // il permesso di superare il limite da solo non dà il potere di annullare
        assert403(soloLimite.post("/api/pagamenti/" + sistema + "/annulla", corpo(voceId, null)));
        assert403(segr.post("/api/pagamenti/" + sistema + "/annulla", corpo(voceId, null)));

        // con «SEMPRE» tutto si può annullare, anche dopo settimane
        impostaLimite(admin, "SEMPRE");
        orologio.alle("2029-07-01T09:00");
        assertThat(coord.post("/api/pagamenti/" + mezzogiorno + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
        assertThat(coord.post("/api/pagamenti/" + sistema + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
    }

    @Test
    void ilLimiteInGiornataValeAncheSuiAddebitiMaNonSuRicevuteEScheda() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        impostaLimite(admin, "GIORNATA");
        orologio.alle("2028-03-06T10:00");
        String anna = persona(segr, "Limite addebito");
        String ad = addebito(segr, anna, "Cuffia", 8);
        String ad2 = addebito(segr, anna, "Cuffia due", 8);
        String tess = creaId(segr, "/api/clienti/" + anna + "/tesseramenti", "{}");
        String abb = creaId(segr, "/api/clienti/" + anna + "/abbonamenti",
            "{\"tipo\":\"CORSO\",\"corsoId\":\"" + PagamentiTest.DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        String cert = creaId(segr, "/api/clienti/" + anna + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"scadenza\":\"2029-01-01\"}");
        String voceId = idVoce(coord, "ADDEBITO", "Persona sbagliata");

        // stesso giorno: sì
        orologio.alle("2028-03-06T20:00");
        assertThat(coord.post("/api/pagamenti/addebiti/" + ad + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
        // il giorno dopo: l'addebito è bloccato (due righe); le registrazioni della scheda no
        orologio.alle("2028-03-07T09:00");
        var dto = addebitoNelConto(coord, anna, ad2);
        assertThat(dto).containsEntry("annullabile", false);
        assertThat(String.valueOf(dto.get("bloccoAnnullo")).split("\n")).hasSize(2);
        assertBloccoADueRighe(coord.post("/api/pagamenti/addebiti/" + ad2 + "/annulla", corpo(voceId, null)));
        assertThat(coord.post("/api/clienti/certificati/" + cert + "/annulla", "").statusCode()).isEqualTo(204);
        assertThat(coord.post("/api/clienti/abbonamenti/" + abb + "/annulla", "").statusCode()).isEqualTo(204);
        assertThat(coord.post("/api/clienti/tesseramenti/" + tess + "/annulla", "").statusCode()).isEqualTo(204);
        // con «SEMPRE» anche l'addebito del giorno prima
        impostaLimite(admin, "SEMPRE");
        assertThat(coord.post("/api/pagamenti/addebiti/" + ad2 + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
    }

    // ── Cassa: contanti annullati dopo la chiusura ──────────────────────────

    private static Map<String, Object> impostazioniCassa(ClientApi c) throws Exception {
        return mappa(ok(c.get("/api/cassa")).get("impostazioni"));
    }

    private static void impostaCassa(ClientApi admin, String casse, String fondo, String chiusura, boolean cieca) throws Exception {
        ok(admin.put("/api/cassa/impostazioni", "{\"casse\":\"" + casse + "\",\"fondo\":\"" + fondo + "\",\"importoFondo\":" + (fondo.equals("FISSO") ? 150 : 100)
            + ",\"chiusura\":\"" + chiusura + "\",\"cieca\":" + cieca + ",\"banca\":false}"));
    }

    private static String nuovaCassa(ClientApi admin, String nome) throws Exception {
        return creaId(admin, "/api/cassa/casse", "{\"nome\":\"" + nome + " " + sfx() + "\"}");
    }

    private static Map<String, Object> statoCassa(ClientApi c, String cassaId) throws Exception {
        return elenco(ok(c.get("/api/cassa")).get("stati")).stream().filter(s -> cassaId.equals(mappa(s.get("cassa")).get("id"))).findFirst().orElseThrow();
    }

    private static Map<String, Object> corrente(ClientApi c, String cassaId) throws Exception {
        return mappa(statoCassa(c, cassaId).get("corrente"));
    }

    private static Map<String, Object> conti(ClientApi c, String cassaId) throws Exception {
        return mappa(corrente(c, cassaId).get("conti"));
    }

    private static double attesi(ClientApi c, String cassa) throws Exception {
        var esito = ok(c.post("/api/cassa/casse/" + cassa + "/confronta", "{\"contati\":0}"));
        return num(mappa(mappa(esito.get("sessione")).get("conti")).get("attesi"));
    }

    /** Chiude con i contati uguali agli attesi; restituisce la sessione chiusa. */
    private static Map<String, Object> chiudi(ClientApi c, String cassa, boolean conLasciato) throws Exception {
        double a = attesi(c, cassa);
        return ok(c.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + a + (conLasciato ? ",\"lasciato\":" + Math.min(100, a) : "") + "}"));
    }

    /** Netto dei contanti negli incassi di un periodo (entrate meno uscite su tutte le righe in contanti). */
    private static double contantiIncassi(ClientApi c, String da, String a) throws Exception {
        return elenco(ok(c.get("/api/pagamenti/incassi?da=" + da + "&a=" + a)).get("perMetodo")).stream().filter(m -> Boolean.TRUE.equals(m.get("contanti")))
            .mapToDouble(m -> num(m.get("importo")) - (m.get("uscite") == null ? 0 : num(m.get("uscite")))).sum();
    }

    private static Map<String, Object> sessione(ClientApi c, String id) throws Exception {
        return ok(c.get("/api/cassa/sessioni/" + id));
    }

    private static List<Map<String, Object>> contanti(Map<String, Object> sessioneOStato) {
        return elenco(sessioneOStato.get("contanti"));
    }

    private static List<Map<String, Object>> uscite(List<Map<String, Object>> contanti) {
        return contanti.stream().filter(v -> "USCITA".equals(v.get("tipo"))).toList();
    }

    /** Chiude ciò che è aperto, rimette le impostazioni della cassa com'erano e spegne le casse di prova. */
    private static void rimettiLaCassa(ClientApi admin, ClientApi segr, Map<String, Object> originale, String... casse) throws Exception {
        for (String id : casse) {
            if (Boolean.TRUE.equals(statoCassa(segr, id).get("aperta"))) chiudi(segr, id, true);
        }
        ok(admin.put("/api/cassa/impostazioni", js(originale)));
        for (String id : casse) admin.put("/api/cassa/casse/" + id, "{\"attiva\":false}");
    }

    @Test
    void conIlLimiteFinoAllaChiusuraDellaCassaUnPagamentoChiusoSiBloccaMaUnAddebitoVaInGiornata() throws Exception {
        var admin = come("admin@demo.leone");
        var originale = impostazioniCassa(admin);
        orologio.alle("2029-08-07T07:00");
        impostaCassa(admin, "PER_POSTAZIONE", "RIPORTATO", "TURNO", false);
        String cassa = nuovaCassa(admin, "Cassa limite");
        var segr = come("segreteria@demo.leone").dallaCassa(cassa);
        var coord = come("coordinatore@demo.leone").dallaCassa(cassa);
        try {
            impostaLimite(admin, "CHIUSURA_CASSA");
            String anna = persona(segr, "Fino alla chiusura");
            String voceId = idVoce(coord, "PAGAMENTO", "Importo sbagliato");
            String voceAddebito = idVoce(coord, "ADDEBITO", "Importo sbagliato");
            orologio.alle("2029-08-07T08:00");
            ok(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}"));
            orologio.alle("2029-08-07T09:00");
            String p1 = pagaConMetodo(segr, anna, "Contanti", 10);
            String p2 = pagaConMetodo(segr, anna, "Contanti", 20);
            String ad1 = addebito(segr, anna, "Cuffia", 8);
            orologio.alle("2029-08-07T09:30");
            // la sessione non è chiusa: si annulla
            assertThat(pagamentoNelConto(coord, anna, p1)).containsEntry("annullabile", true);
            assertThat(coord.post("/api/pagamenti/" + p1 + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            orologio.alle("2029-08-07T19:00");
            chiudi(segr, cassa, true);

            // chiusa: il pagamento è bloccato (due righe), anche se è lo stesso giorno
            orologio.alle("2029-08-07T19:30");
            var dto = pagamentoNelConto(coord, anna, p2);
            assertThat(dto).containsEntry("annullabile", false);
            String[] righe = String.valueOf(dto.get("bloccoAnnullo")).split("\n");
            assertThat(righe).hasSize(2);
            assertThat(righe[0]).startsWith("Non si può più annullare:").contains("cassa già chiusa");
            assertThat(righe[1]).startsWith("Chiedi a chi può annullare senza limite di tempo:");
            assertBloccoADueRighe(coord.post("/api/pagamenti/" + p2 + "/annulla", corpo(voceId, null)));
            assertThat(pagamentoNelConto(coord, anna, p2).get("annullatoIl")).isNull();
            // l'addebito non sta in una cassa: «fino alla chiusura» vale «in giornata»
            assertThat(addebitoNelConto(coord, anna, ad1)).containsEntry("annullabile", true);
            assertThat(coord.post("/api/pagamenti/addebiti/" + ad1 + "/annulla", corpo(voceAddebito, null)).statusCode()).isEqualTo(204);
            orologio.alle("2029-08-08T09:00");
            String ad2Vecchio = addebito(segr, anna, "Cuffia due", 8);
            orologio.alle("2029-08-09T09:00");
            assertBloccoADueRighe(coord.post("/api/pagamenti/addebiti/" + ad2Vecchio + "/annulla", corpo(voceAddebito, null)));
            // chi ha il permesso senza limite supera il blocco: il contante esce dalla cassa di oggi
            assertThat(admin.dallaCassa(cassa).post("/api/pagamenti/" + p2 + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            assertThat(num(conti(segr, cassa).get("usciti"))).isEqualTo(20);
        } finally {
            impostaLimite(admin, "SEMPRE");
            rimettiLaCassa(admin, segr, originale, cassa);
        }
    }

    @Test
    void iContantiAnnullatiDopoLaChiusuraEscono() throws Exception {
        var admin = come("admin@demo.leone");
        var segr0 = come("segreteria@demo.leone");
        var coord0 = come("coordinatore@demo.leone");
        var originale = impostazioniCassa(admin);
        orologio.alle("2029-03-03T07:00");
        impostaCassa(admin, "PER_POSTAZIONE", "RIPORTATO", "TURNO", false);
        String cassa = nuovaCassa(admin, "Cassa annulli");
        var segr = come("segreteria@demo.leone").dallaCassa(cassa);
        var coord = come("coordinatore@demo.leone").dallaCassa(cassa);
        try {
            String anna = persona(segr0, "Cassa");
            String mio = "Contanti a parte " + sfx();
            creaId(admin, "/api/pagamenti/metodi", "{\"nome\":\"" + mio + "\",\"contanti\":true}");
            assertThat(coord0.post("/api/borsellino/persone/" + anna + "/correzioni", "{\"saldo\":\"EURO\",\"quantita\":40,\"motivo\":\"Rimborso\"}").statusCode()).isEqualTo(204);
            String voceId = idVoce(coord, "PAGAMENTO", "Registrato due volte");

            orologio.alle("2029-03-03T08:00");
            ok(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}"));
            double fondo = num(conti(segr, cassa).get("fondo"));
            orologio.alle("2029-03-03T09:00");
            String resta = pagaConMetodo(segr, anna, "Contanti", 30);
            String p45 = pagaConMetodo(segr, anna, "Contanti", 45);
            String p12 = pagaConMetodo(segr, anna, "Contanti", 12);
            String misto = pagaMisto(segr, anna, 20, 30);
            String bancomat = pagaConMetodo(segr, anna, "Bancomat", 33);
            String borsellino = pagaConMetodo(segr, anna, "Borsellino", 10);
            String delMetodo = pagaConMetodo(segr, anna, mio, 8);
            assertThat(num(conti(segr, cassa).get("attesi"))).isEqualTo(fondo + 30 + 45 + 12 + 20 + 8);

            // nella stessa sessione ancora aperta: esce dagli attesi, senza uscita
            orologio.alle("2029-03-03T10:00");
            assertThat(coord.post("/api/pagamenti/" + p12 + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            var aperta = conti(segr, cassa);
            assertThat(num(aperta.get("attesi"))).isEqualTo(fondo + 30 + 45 + 20 + 8);
            assertThat(num(aperta.get("usciti"))).isZero();
            assertThat(aperta).containsEntry("quanteUscite", 0);
            assertThat(uscite(contanti(corrente(segr, cassa)))).isEmpty();

            orologio.alle("2029-03-03T19:00");
            var chiusa = chiudi(segr, cassa, true);
            String idChiusa = (String) chiusa.get("id");
            var prima = sessione(segr, idChiusa);
            assertThat(contanti(prima)).extracting(v -> v.get("id")).containsExactlyInAnyOrder(resta, p45, misto, delMetodo);
            assertThat(contanti(prima)).allSatisfy(v -> assertThat(v).containsEntry("annullatoDopo", false));
            assertThat(admin.delete("/api/pagamenti/metodi/" + metodoPagamento(admin, mio)).statusCode()).isEqualTo(204);

            // il giorno dopo, a cassa chiusa: annullo un pagamento in contanti già dentro la chiusura
            orologio.alle("2029-03-04T09:00");
            double fondoOggi = num(statoCassa(segr, cassa).get("fondoProposto"));
            assertThat(coord.post("/api/pagamenti/" + p45 + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            assertThat(statoCassa(segr, cassa)).containsEntry("aperta", false);
            var c = conti(segr, cassa);
            assertThat(num(c.get("usciti"))).isEqualTo(45);
            assertThat(num(c.get("entrati"))).isZero();
            assertThat(c).containsEntry("quanteUscite", 1);
            assertThat(num(c.get("attesi"))).isEqualTo(fondoOggi - 45);
            var restituzione = uscite(contanti(corrente(segr, cassa)));
            assertThat(restituzione).hasSize(1);
            assertThat(restituzione.getFirst()).containsEntry("pagamentoId", p45).containsEntry("metodo", "Contanti").containsEntry("operatore", "Paolo Galli");
            assertThat(num(restituzione.getFirst().get("importo"))).isEqualTo(45);
            assertThat(String.valueOf(restituzione.getFirst().get("descrizione"))).startsWith("Contanti restituiti").contains("03/03").contains("annullato");

            // la chiusura di ieri non cambia; il pagamento è segnato «annullato dopo la chiusura»
            var dopo = sessione(segr, idChiusa);
            for (String chiave : List.of("attesi", "contati", "differenza", "lasciato", "versato", "fondo", "perCassaforte"))
                assertThat(dopo.get(chiave)).as(chiave).isEqualTo(prima.get(chiave));
            assertThat(dopo.get("conti")).isEqualTo(prima.get("conti"));
            assertThat(contanti(dopo)).extracting(v -> v.get("id")).containsExactlyInAnyOrderElementsOf(contanti(prima).stream().map(v -> v.get("id")).toList());
            assertThat(contanti(dopo).stream().filter(v -> Boolean.TRUE.equals(v.get("annullatoDopo"))).map(v -> v.get("id"))).containsExactly(p45);

            // pagamento misto: escono solo i contanti (20 su 50)
            assertThat(coord.post("/api/pagamenti/" + misto + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            assertThat(num(conti(segr, cassa).get("usciti"))).isEqualTo(65);
            assertThat(uscite(contanti(corrente(segr, cassa))).stream().filter(v -> misto.equals(v.get("pagamentoId"))).map(v -> num(v.get("importo")))).containsExactly(20.0);
            // bancomat e borsellino non muovono il cassetto; il borsellino ripristina gli euro
            assertThat(coord.post("/api/pagamenti/" + bancomat + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            assertThat(coord.post("/api/pagamenti/" + borsellino + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            assertThat(num(conti(segr, cassa).get("usciti"))).isEqualTo(65);
            assertThat(conti(segr, cassa)).containsEntry("quanteUscite", 2);
            assertThat(num(elenco(conto(segr, anna).get("borsellini")).stream().filter(b -> anna.equals(b.get("personaId"))).findFirst().orElseThrow().get("euro"))).isEqualTo(40.0);
            // metodo eliminato: l'uscita usa la copia del nome
            assertThat(coord.post("/api/pagamenti/" + delMetodo + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            assertThat(uscite(contanti(corrente(segr, cassa))).stream().filter(v -> delMetodo.equals(v.get("pagamentoId"))).findFirst().orElseThrow())
                .containsEntry("metodo", mio);
            assertThat(num(conti(segr, cassa).get("usciti"))).isEqualTo(73);
            assertThat(num(conti(segr, cassa).get("attesi"))).isEqualTo(fondoOggi - 73);
            assertThat(sessione(segr, idChiusa).get("conti")).isEqualTo(prima.get("conti"));

            double giorno1 = contantiIncassi(segr, "2029-03-03", "2029-03-03");
            double giorno2 = contantiIncassi(segr, "2029-03-04", "2029-03-04");
            double periodo = contantiIncassi(segr, "2029-03-03", "2029-03-04");

            // riaprire la chiusura non annulla le uscite e non conta due volte
            ok(coord.post("/api/cassa/sessioni/" + idChiusa + "/riapri", "{\"motivo\":\"Contati male\"}"));
            assertThat(statoCassa(segr, cassa)).containsEntry("aperta", true);
            var cr = conti(segr, cassa);
            assertThat(num(cr.get("attesi"))).isEqualTo(fondo + 30);
            assertThat(num(cr.get("entrati")) - num(cr.get("usciti"))).isEqualTo(30);
            var elencoRiaperta = contanti(corrente(segr, cassa));
            assertThat(elencoRiaperta.stream().map(v -> v.get("id"))).contains(resta, p45, misto, delMetodo).doesNotContain(p12, bancomat, borsellino);
            assertThat(uscite(elencoRiaperta).stream().map(v -> v.get("pagamentoId"))).containsExactlyInAnyOrder(p45, misto, delMetodo);
            var nuova = chiudi(segr, cassa, true);
            assertThat(num(nuova.get("differenza"))).isZero();
            assertThat(num(nuova.get("attesi"))).isEqualTo(fondo + 30);
            assertThat(contantiIncassi(segr, "2029-03-03", "2029-03-04")).isEqualTo(30);
            assertThat(giorno1).isEqualTo(30 + 45 + 20 + 8);
            assertThat(giorno2).isEqualTo(-73);
            assertThat(periodo).isEqualTo(30);
        } finally {
            rimettiLaCassa(admin, segr, originale, cassa);
        }
    }

    @Test
    void luscitaRegistrataACassaChiusaESegnataACassaChiusa() throws Exception {
        var admin = come("admin@demo.leone");
        var originale = impostazioniCassa(admin);
        orologio.alle("2029-09-04T07:00");
        impostaCassa(admin, "PER_POSTAZIONE", "RIPORTATO", "TURNO", false);
        String cassa = nuovaCassa(admin, "Cassa chiusa");
        var segr = come("segreteria@demo.leone").dallaCassa(cassa);
        var coord = come("coordinatore@demo.leone").dallaCassa(cassa);
        try {
            String anna = persona(segr, "ACassaChiusa");
            orologio.alle("2029-09-04T08:00");
            ok(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}"));
            orologio.alle("2029-09-04T09:00");
            String pag = pagaConMetodo(segr, anna, "Contanti", 45);
            orologio.alle("2029-09-04T19:00");
            chiudi(segr, cassa, true);

            // un pagamento e un annullo a cassa chiusa finiscono nella prossima sessione, segnati «a cassa chiusa»
            orologio.alle("2029-09-05T08:00");
            pagaConMetodo(segr, anna, "Contanti", 5);
            assertThat(coord.post("/api/pagamenti/" + pag + "/annulla", corpo(idVoce(coord, "PAGAMENTO", "Registrato due volte"), null)).statusCode()).isEqualTo(204);
            orologio.alle("2029-09-05T09:00");
            ok(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}"));
            var movimenti = contanti(corrente(segr, cassa));
            assertThat(movimenti.stream().filter(v -> "ENTRATA".equals(v.get("tipo"))).findFirst().orElseThrow()).containsEntry("aCassaChiusa", true);
            assertThat(uscite(movimenti)).hasSize(1);
            assertThat(uscite(movimenti).getFirst()).containsEntry("aCassaChiusa", true);
        } finally {
            rimettiLaCassa(admin, segr, originale, cassa);
        }
    }

    @Test
    void conLaChiusuraPerGiornataLUscitaEntraNelGiornoDopo() throws Exception {
        var admin = come("admin@demo.leone");
        var originale = impostazioniCassa(admin);
        orologio.alle("2029-05-02T07:00");
        impostaCassa(admin, "PER_POSTAZIONE", "FISSO", "GIORNATA", false);
        String cassa = nuovaCassa(admin, "Cassa giornata");
        var segr = come("segreteria@demo.leone").dallaCassa(cassa);
        var coord = come("coordinatore@demo.leone").dallaCassa(cassa);
        try {
            String anna = persona(segr, "Giornata");
            String voceId = idVoce(coord, "PAGAMENTO", "Persona sbagliata");
            orologio.alle("2029-05-02T09:00");
            String a = pagaConMetodo(segr, anna, "Contanti", 60);
            String b = pagaConMetodo(segr, anna, "Contanti", 25);
            // nello stesso giorno prima della chiusura: nessuna uscita
            orologio.alle("2029-05-02T10:00");
            assertThat(coord.post("/api/pagamenti/" + b + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            assertThat(num(conti(segr, cassa).get("usciti"))).isZero();
            assertThat(num(conti(segr, cassa).get("attesi"))).isEqualTo(150 + 60);
            orologio.alle("2029-05-02T18:00");
            var chiusa = chiudi(segr, cassa, false);
            var prima = sessione(segr, (String) chiusa.get("id"));
            // il giorno dopo: l'uscita entra nella sessione del giorno
            orologio.alle("2029-05-03T09:00");
            assertThat(coord.post("/api/pagamenti/" + a + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            var c = conti(segr, cassa);
            assertThat(num(c.get("usciti"))).isEqualTo(60);
            assertThat(c).containsEntry("quanteUscite", 1);
            assertThat(num(c.get("attesi"))).isEqualTo(150 - 60);
            assertThat(uscite(contanti(corrente(segr, cassa))).getFirst()).containsEntry("pagamentoId", a);
            var dopo = sessione(segr, (String) chiusa.get("id"));
            assertThat(dopo.get("conti")).isEqualTo(prima.get("conti"));
            assertThat(contanti(dopo).stream().filter(v -> Boolean.TRUE.equals(v.get("annullatoDopo"))).map(v -> v.get("id"))).containsExactly(a);
            assertThat(contanti(dopo)).extracting(v -> v.get("id")).containsExactlyInAnyOrderElementsOf(contanti(prima).stream().map(v -> v.get("id")).toList());
            assertThat(num(chiudi(segr, cassa, false).get("differenza"))).isZero();
        } finally {
            rimettiLaCassa(admin, segr, originale, cassa);
        }
    }

    @Test
    void conUnaCassaPerPostazioneLaDomandaSiFaSullaCassaDelPagamentoELUscitaEsceDaQuellaDaCuiSiAnnulla() throws Exception {
        var admin = come("admin@demo.leone");
        var originale = impostazioniCassa(admin);
        orologio.alle("2029-06-05T07:00");
        impostaCassa(admin, "PER_POSTAZIONE", "FISSO", "GIORNATA", false);
        String cassaA = nuovaCassa(admin, "Cassa A");
        String cassaB = nuovaCassa(admin, "Cassa B");
        var segrA = come("segreteria@demo.leone").dallaCassa(cassaA);
        var coordB = come("coordinatore@demo.leone").dallaCassa(cassaB);
        try {
            String anna = persona(segrA, "Postazione");
            String voceId = idVoce(coordB, "PAGAMENTO", "Importo sbagliato");
            orologio.alle("2029-06-05T09:00");
            String chiuso = pagaConMetodo(segrA, anna, "Contanti", 40);
            orologio.alle("2029-06-05T18:00");
            chiudi(segrA, cassaA, false);
            orologio.alle("2029-06-06T09:00");
            String ancoraAperto = pagaConMetodo(segrA, anna, "Contanti", 15);
            double fondoA = num(conti(segrA, cassaA).get("fondo"));

            // annullo dalla cassa B un pagamento della cassa A già chiuso: l'uscita sta nella B, la A non cambia
            orologio.alle("2029-06-06T10:00");
            assertThat(coordB.post("/api/pagamenti/" + chiuso + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            assertThat(num(conti(segrA, cassaB).get("usciti"))).isEqualTo(40);
            assertThat(uscite(contanti(corrente(segrA, cassaB))).getFirst()).containsEntry("pagamentoId", chiuso);
            assertThat(num(conti(segrA, cassaA).get("usciti"))).isZero();
            assertThat(uscite(contanti(corrente(segrA, cassaA)))).isEmpty();
            // annullo dalla B un pagamento della A ancora aperto: esce dagli attesi della A, nessuna uscita
            assertThat(coordB.post("/api/pagamenti/" + ancoraAperto + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            assertThat(num(conti(segrA, cassaA).get("attesi"))).isEqualTo(fondoA);
            assertThat(num(conti(segrA, cassaB).get("usciti"))).isEqualTo(40);
            assertThat(conti(segrA, cassaB)).containsEntry("quanteUscite", 1);
            assertThat(conti(segrA, cassaA)).containsEntry("quanteUscite", 0);
        } finally {
            rimettiLaCassa(admin, segrA, originale, cassaA, cassaB);
        }
    }

    @Test
    void allaCiecaGliAttesiRestanoNascostiMaLUscitaSiConta() throws Exception {
        var admin = come("admin@demo.leone");
        var originale = impostazioniCassa(admin);
        orologio.alle("2029-07-03T07:00");
        impostaCassa(admin, "PER_POSTAZIONE", "RIPORTATO", "TURNO", true);
        String cassa = nuovaCassa(admin, "Cassa cieca");
        var segr = come("segreteria@demo.leone").dallaCassa(cassa);
        var coord = come("coordinatore@demo.leone").dallaCassa(cassa);
        try {
            String anna = persona(segr, "Cieca");
            String voceId = idVoce(coord, "PAGAMENTO", "Importo sbagliato");
            orologio.alle("2029-07-03T08:00");
            ok(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}"));
            orologio.alle("2029-07-03T09:00");
            String pag = pagaConMetodo(segr, anna, "Contanti", 45);
            orologio.alle("2029-07-03T19:00");
            chiudi(segr, cassa, true);
            orologio.alle("2029-07-04T08:00");
            ok(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}"));
            assertThat(coord.post("/api/pagamenti/" + pag + "/annulla", corpo(voceId, null)).statusCode()).isEqualTo(204);
            // alla cieca: gli attesi non si vedono, ma l'uscita è registrata come movimento
            assertThat(corrente(segr, cassa)).containsEntry("nascosti", true);
            var c = conti(segr, cassa);
            assertThat(c).containsEntry("attesi", null).containsEntry("entrati", null).containsEntry("quanteUscite", 1);
            double fondo = num(c.get("fondo"));
            assertThat(attesi(segr, cassa)).isEqualTo(fondo - 45);
        } finally {
            rimettiLaCassa(admin, segr, originale, cassa);
        }
    }

    // ── Elenco globale degli annullamenti e CSV ─────────────────────────────

    private static Map<String, Object> elencoDel(ClientApi c, String giorno, String filtri) throws Exception {
        return ok(c.get("/api/annullamenti?dal=" + giorno + "&al=" + giorno + filtri));
    }

    private static List<String> tipi(Map<String, Object> e) {
        return elenco(e.get("righe")).stream().map(r -> (String) r.get("tipo")).toList();
    }

    @Test
    void righeDaTreModuliConGliAutomaticiDentroLaCausa() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String p = creaId(segr, "/api/clienti", "{\"nome\":\"Primo\",\"cognome\":\"Elencati\",\"dataNascita\":\"1985-02-03\"}");
        String add = addebito(segr, p, 10);
        String pag = paga(segr, p, add, 10);
        var emessa = emetti(segr, pag, null);
        String numeroRic = (String) emessa.getFirst().get("numero");
        String abb = creaId(segr, "/api/clienti/" + p + "/abbonamenti",
            "{\"tipo\":\"CORSO\",\"corsoId\":\"" + PagamentiTest.DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        String cert = creaId(segr, "/api/clienti/" + p + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"scadenza\":\"2035-12-31\"}");
        String sosp = creaId(segr, "/api/clienti/abbonamenti/" + abb + "/sospensioni", "{\"dal\":\"2050-03-01\",\"al\":\"2050-03-15\",\"motivo\":\"Infortunio\"}");

        orologio.alle("2033-05-10T09:00");
        assertThat(segr.post("/api/clienti/certificati/" + cert + "/annulla", corpo(primaVoce(segr, "CERTIFICATO", false), null)).statusCode()).isEqualTo(204);
        orologio.alle("2033-05-10T10:00");
        assertThat(segr.post("/api/clienti/sospensioni/" + sosp + "/annulla", "{}").statusCode()).isEqualTo(204);
        orologio.alle("2033-05-10T11:00");
        assertThat(segr.post("/api/clienti/tesseramenti/" + tess + "/annulla", "{}").statusCode()).isEqualTo(204);
        orologio.alle("2033-05-10T12:00");
        assertThat(segr.post("/api/clienti/abbonamenti/" + abb + "/annulla", corpo(primaVoce(segr, "ABBONAMENTO", true), "Scelto il corso sbagliato")).statusCode()).isEqualTo(204);
        orologio.alle("2033-05-10T13:00");
        assertThat(coord.post("/api/pagamenti/" + pag + "/annulla", corpo(primaVoce(coord, "PAGAMENTO", false), null)).statusCode()).isEqualTo(204);

        var e = elencoDel(admin, "2033-05-10", "");
        assertThat(e).containsEntry("dal", "2033-05-10").containsEntry("al", "2033-05-10");
        // dal più recente; le ricevute e gli addebiti a catena non sono righe a sé
        assertThat(tipi(e)).containsExactly("PAGAMENTO", "ABBONAMENTO", "TESSERAMENTO", "SOSPENSIONE", "CERTIFICATO");
        var righe = elenco(e.get("righe"));
        var pagRiga = righe.get(0);
        assertThat(pagRiga).containsEntry("id", pag).containsEntry("da", "Paolo Galli").containsEntry("persona", "Primo Elencati").containsEntry("personaId", p)
            .containsEntry("collegateTesto", "con 1 ricevuta").containsEntry("automatico", false);
        assertThat(pagRiga.get("importo")).isEqualTo(10.0);
        assertThat(pagRiga.get("motivoVoce")).isNotNull();
        assertThat(elenco(pagRiga.get("collegate"))).hasSize(1).allSatisfy(c -> {
            assertThat(c).containsEntry("tipo", "RICEVUTA").containsEntry("automatico", true)
                .containsEntry("motivoVoce", "Pagamento annullato").containsEntry("da", "Paolo Galli");
            assertThat(String.valueOf(c)).contains(numeroRic);
        });
        var ab = righe.get(1);
        assertThat(ab).containsEntry("id", abb).containsEntry("da", "Anna Villa").containsEntry("motivoTesto", "Scelto il corso sbagliato");
        assertThat(elenco(ab.get("collegate"))).isNotEmpty().allSatisfy(c -> assertThat(c).containsEntry("tipo", "ADDEBITO").containsEntry("automatico", true)
            .containsEntry("motivoVoce", "Abbonamento annullato"));
        assertThat((String) ab.get("collegateTesto")).startsWith("con ").containsAnyOf("addebito", "addebiti");
        // il certificato non ha mai il testo libero; la sospensione non ha motivo; chi ha annullato è sempre scritto
        assertThat(righe.get(4)).containsEntry("tipo", "CERTIFICATO").containsEntry("motivoTesto", null);
        assertThat(righe.get(3)).containsEntry("motivoVoce", null).containsEntry("da", "Anna Villa");
        assertThat(elenco(e.get("operatori"))).extracting(o -> o.get("nome")).containsExactly("Anna Villa", "Paolo Galli");
    }

    @Test
    void filtriPerOperatoreETipoELimitePeriodo() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr, "Secondo");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        String add = addebito(segr, p, 7);
        orologio.alle("2033-05-18T09:00");
        assertThat(segr.post("/api/clienti/tesseramenti/" + tess + "/annulla", "").statusCode()).isEqualTo(204);
        orologio.alle("2033-05-18T10:00");
        assertThat(coord.post("/api/pagamenti/addebiti/" + add + "/annulla", corpo(primaVoce(coord, "ADDEBITO", false), null)).statusCode()).isEqualTo(204);

        var tutte = elencoDel(admin, "2033-05-18", "");
        assertThat(tipi(tutte)).containsExactly("ADDEBITO", "TESSERAMENTO");
        String anna = (String) elenco(tutte.get("operatori")).stream().filter(o -> "Anna Villa".equals(o.get("nome"))).findFirst().orElseThrow().get("id");
        assertThat(tipi(elencoDel(admin, "2033-05-18", "&operatore=" + anna))).containsExactly("TESSERAMENTO");
        assertThat(tipi(elencoDel(admin, "2033-05-18", "&tipo=ADDEBITO"))).containsExactly("ADDEBITO");
        assertThat(tipi(elencoDel(admin, "2033-05-18", "&tipo=PAGAMENTO"))).isEmpty();
        assertThat(tipi(elencoDel(admin, "2033-05-18", "&operatore=" + UUID.randomUUID()))).isEmpty();
        // i filtri non cambiano chi compare tra gli operatori
        assertThat(elenco(elencoDel(admin, "2033-05-18", "&tipo=ADDEBITO").get("operatori"))).hasSize(2);
        // giorno vuoto e intervallo su più giorni
        assertThat(tipi(elencoDel(admin, "2033-05-19", ""))).isEmpty();
        assertThat(tipi(ok(admin.get("/api/annullamenti?dal=2033-05-17&al=2033-05-19")))).containsExactly("ADDEBITO", "TESSERAMENTO");
        // limite di 366 giorni (compreso l'anno bisestile 2032) e periodo non valido (anche sul CSV)
        assertThat(coord.get("/api/annullamenti?dal=2031-01-01&al=2031-12-31").statusCode()).isEqualTo(200);
        assertThat(coord.get("/api/annullamenti?dal=2032-01-01&al=2032-12-31").statusCode()).as("2032 è bisestile: 366 giorni").isEqualTo(200);
        assertThat(admin.get("/api/annullamenti?dal=2033-05-19&al=2033-05-17").statusCode()).isEqualTo(400);
        assertThat(admin.get("/api/annullamenti?dal=2033-01-01&al=2034-01-03").statusCode()).isEqualTo(400);
        assertThat(coord.get("/api/annullamenti.csv?dal=2030-01-01&al=2032-12-31").statusCode()).isEqualTo(400);
    }

    @Test
    void laSchedaSiVedeSoloConClientiEIlPermessoServe() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        var senzaRuoli = accountCon(admin, null);
        String p = persona(segr, "Terzo");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        String add = addebito(segr, p, 7);
        orologio.alle("2033-05-13T09:00");
        assertThat(segr.post("/api/clienti/tesseramenti/" + tess + "/annulla", "").statusCode()).isEqualTo(204);
        assertThat(admin.post("/api/pagamenti/addebiti/" + add + "/annulla", corpo(primaVoce(admin, "ADDEBITO", false), null)).statusCode()).isEqualTo(204);

        // permessi sull'elenco e sul CSV
        assertThat(coord.get("/api/annullamenti?dal=2033-05-13&al=2033-05-13").statusCode()).isEqualTo(200);
        assertThat(coord.get("/api/annullamenti.csv?dal=2033-05-13&al=2033-05-13").statusCode()).isEqualTo(200);
        for (var c : List.of(segr, senzaRuoli)) {
            assert403(c.get("/api/annullamenti?dal=2033-05-13"));
            assert403(c.get("/api/annullamenti.csv?dal=2033-05-13"));
        }
        assertThat(anonimo().get("/api/annullamenti").statusCode()).isEqualTo(401);
        assertThat(tipi(elencoDel(admin, "2033-05-13", ""))).containsExactlyInAnyOrder("ADDEBITO", "TESSERAMENTO");

        // un ruolo con il solo elenco: i soldi sì, la scheda no (neppure nel CSV o tra gli operatori)
        String codice = (String) crea(admin, "/api/ruoli", "{\"nome\":\"Solo elenco annulli\"}").get("codice");
        String assegnazione = null;
        try {
            assertThat(admin.put("/api/ruoli/" + codice, "{\"nome\":\"Solo elenco annulli\",\"permessi\":[\"ANNULLAMENTI_ELENCO\"]}").statusCode()).isEqualTo(204);
            assegnazione = creaId(admin, "/api/ruoli/" + codice + "/assegnazioni", "{\"accountId\":\"" + RuoliTest.ACCOUNT_LUCA + "\"}");
            var luca = come("staff@demo.leone");
            var e = elencoDel(luca, "2033-05-13", "");
            assertThat(tipi(e)).containsExactly("ADDEBITO");
            assertThat(tipi(elencoDel(luca, "2033-05-13", "&tipo=TESSERAMENTO"))).isEmpty();
            assertThat(elenco(e.get("operatori"))).extracting(o -> o.get("nome")).containsExactly("Chiara Ferri");
            var csv = luca.get("/api/annullamenti.csv?dal=2033-05-13&al=2033-05-13");
            assertThat(csv.statusCode()).isEqualTo(200);
            assertThat(csv.body()).contains("Ingresso").doesNotContain("Tesseramento");
        } finally {
            if (assegnazione != null) admin.delete("/api/assegnazioni/" + assegnazione);
            admin.delete("/api/ruoli/" + codice);
        }
    }

    @Test
    void ilCsvHaLeStesseRigheEFormatoDaFoglioDiCalcolo() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String p = creaId(segr, "/api/clienti", "{\"nome\":\"Quarto\",\"cognome\":\"Elencati\",\"dataNascita\":\"1985-02-03\"}");
        String add = addebito(segr, p, "Ingresso", 12.5);
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        orologio.alle("2033-05-14T09:30");
        assertThat(coord.post("/api/pagamenti/addebiti/" + add + "/annulla",
            "{\"motivoId\":\"" + primaVoce(coord, "ADDEBITO", true) + "\",\"testo\":\"=Un \\\"testo\\\"; strano\"}").statusCode()).isEqualTo(204);
        orologio.alle("2033-05-14T09:29");
        assertThat(segr.post("/api/clienti/tesseramenti/" + tess + "/annulla", "").statusCode()).isEqualTo(204);

        var r = admin.get("/api/annullamenti.csv?dal=2033-05-14&al=2033-05-14");
        assertThat(r.statusCode()).isEqualTo(200);
        assertThat(r.headers().firstValue("content-type").orElse("")).startsWith("text/csv");
        assertThat(r.headers().firstValue("content-disposition").orElse("")).contains("filename=\"leone-incassi-annullamenti-2033-05-14.csv\"");
        assertThat(admin.get("/api/annullamenti.csv?dal=2033-05-14&al=2033-05-15").headers().firstValue("content-disposition").orElse(""))
            .contains("filename=\"leone-incassi-annullamenti-2033-05-14_2033-05-15.csv\"");
        String[] righe = r.body().split("\r\n");
        assertThat(righe[0]).startsWith("\uFEFFQuando;Operatore;Cosa;Descrizione;Persona;Importo €;Motivo;Testo del motivo;A catena;Contanti restituiti €");
        assertThat(righe).hasSize(1 + elenco(elencoDel(admin, "2033-05-14", "").get("righe")).size()).hasSize(3);
        assertThat(righe[1]).startsWith("14/05/2033 09:30;Paolo Galli;addebito;Ingresso;Quarto Elencati;12,50;");
        assertThat(righe[1]).contains("\"'=Un \"\"testo\"\"; strano\"");
        assertThat(righe[2]).startsWith("14/05/2033 09:29;Anna Villa;tesseramento;Tesseramento ");
        String solo = admin.get("/api/annullamenti.csv?dal=2033-05-14&al=2033-05-14&tipo=TESSERAMENTO").body();
        assertThat(solo.split("\r\n")).hasSize(2);
    }

    @Test
    void iContantiRestituitiSonoNellaRigaDelPagamento() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String cassa = (String) elenco(ok(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
        String p = persona(segr, "Quinto");
        orologio.alle("2033-05-15T08:00");
        String pag = pagaConMetodo(segr, p, "Contanti", 45);
        try {
            orologio.alle("2033-05-15T12:00");
            chiudi(segr, cassa, true);
            orologio.alle("2033-05-15T15:00");
            assertThat(coord.post("/api/pagamenti/" + pag + "/annulla", corpo(primaVoce(coord, "PAGAMENTO", false), null)).statusCode()).isEqualTo(204);

            var righe = elenco(elencoDel(admin, "2033-05-15", "").get("righe"));
            // una riga sola: l'uscita di restituzione non è una riga a sé
            assertThat(righe).hasSize(1);
            assertThat(righe.getFirst()).containsEntry("id", pag).containsEntry("restituito", 45.0);
            assertThat(admin.get("/api/annullamenti.csv?dal=2033-05-15&al=2033-05-15").body()).contains(";45,00\r\n");
        } finally {
            db.update("delete from uscita where pagamento_id = ?::uuid", pag);
            db.update("delete from sessione_cassa where chiusa_il >= '2033-05-15T00:00:00Z'::timestamptz and chiusa_il < '2033-05-16T00:00:00Z'::timestamptz");
        }
    }

    @Test
    void ilTestoDellaCausaDellaSchedaNonSiVedeSenzaClienti() throws Exception {
        var segr = come("segreteria@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr, "Sesto");
        String abb = creaId(segr, "/api/clienti/" + p + "/abbonamenti",
            "{\"tipo\":\"CORSO\",\"corsoId\":\"" + PagamentiTest.DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        orologio.alle("2033-06-02T09:00");
        assertThat(segr.post("/api/clienti/abbonamenti/" + abb + "/annulla", corpo(primaVoce(segr, "ABBONAMENTO", true), "Riservato della segreteria")).statusCode()).isEqualTo(204);
        // la causa è di un altro periodo: gli addebiti a catena restano righe a sé
        db.update("update abbonamento set annullato_il = annullato_il - interval '3 days' where id = ?::uuid", abb);

        var intero = elenco(elencoDel(admin, "2033-06-02", "").get("righe"));
        assertThat(intero).isNotEmpty().allSatisfy(r -> assertThat(r).containsEntry("tipo", "ADDEBITO").containsEntry("automatico", true)
            .containsEntry("motivoTesto", "Riservato della segreteria"));

        String codice = (String) crea(admin, "/api/ruoli", "{\"nome\":\"Elenco senza clienti\"}").get("codice");
        String assegnazione = null;
        try {
            assertThat(admin.put("/api/ruoli/" + codice, "{\"nome\":\"Elenco senza clienti\",\"permessi\":[\"ANNULLAMENTI_ELENCO\"]}").statusCode()).isEqualTo(204);
            assegnazione = creaId(admin, "/api/ruoli/" + codice + "/assegnazioni", "{\"accountId\":\"" + RuoliTest.ACCOUNT_LUCA + "\"}");
            var luca = come("staff@demo.leone");
            var righe = elenco(elencoDel(luca, "2033-06-02", "").get("righe"));
            assertThat(righe).hasSameSizeAs(intero).allSatisfy(x -> assertThat(x).containsEntry("motivoVoce", "Abbonamento annullato").containsEntry("motivoTesto", null));
            assertThat(luca.get("/api/annullamenti.csv?dal=2033-06-02&al=2033-06-02").body()).doesNotContain("Riservato della segreteria");
        } finally {
            if (assegnazione != null) admin.delete("/api/assegnazioni/" + assegnazione);
            admin.delete("/api/ruoli/" + codice);
        }
    }

    // ── Permessi e dati demo ────────────────────────────────────────────────

    @Test
    void iPermessiNuoviSonoDatiAlleGiusteFigure() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var pagina = ok(admin.get("/api/ruoli"));
        var catalogo = elenco(pagina.get("permessi"));
        assertThat(catalogo.stream().filter(p -> "ANNULLA_SENZA_LIMITE".equals(p.get("codice"))).findFirst().orElseThrow())
            .containsEntry("gruppo", "Clienti e accessi").containsEntry("nome", "Annullare senza limite di tempo");
        assertThat(catalogo.stream().filter(p -> "ANNULLAMENTI_ELENCO".equals(p.get("codice"))).findFirst().orElseThrow())
            .containsEntry("gruppo", "Clienti e accessi").containsEntry("nome", "Vedere gli annullamenti");

        var ruoli = elenco(pagina.get("ruoli"));
        for (var ruolo : ruoli) {
            var permessi = (List<Object>) ruolo.get("permessi");
            if (permessi.contains("RUOLI")) assertThat(permessi).as((String) ruolo.get("codice")).contains("ANNULLA_SENZA_LIMITE", "ANNULLAMENTI_ELENCO");
        }
        var coordRuolo = ruoli.stream().filter(r -> "COORDINATORE".equals(r.get("codice"))).findFirst().orElseThrow();
        assertThat((List<Object>) coordRuolo.get("permessi")).contains("ANNULLAMENTI_ELENCO").doesNotContain("ANNULLA_SENZA_LIMITE");
        for (String codice : List.of("SEGRETERIA", "STAFF")) {
            var r = ruoli.stream().filter(x -> codice.equals(x.get("codice"))).findFirst().orElseThrow();
            assertThat((List<Object>) r.get("permessi")).as(codice).doesNotContain("ANNULLA_SENZA_LIMITE", "ANNULLAMENTI_ELENCO");
        }

        // /api/me e database
        var meCoord = ok(come("coordinatore@demo.leone").get("/api/me"));
        assertThat((List<Object>) meCoord.get("permessi")).contains("ANNULLAMENTI_ELENCO", "PAGAMENTI_ANNULLA").doesNotContain("ANNULLA_SENZA_LIMITE");
        var meSegr = ok(segr.get("/api/me"));
        assertThat((List<Object>) meSegr.get("permessi")).doesNotContain("ANNULLAMENTI_ELENCO", "ANNULLA_SENZA_LIMITE");
        var meAdmin = ok(admin.get("/api/me"));
        assertThat(meAdmin).containsEntry("admin", true);
        assertThat((List<Object>) meAdmin.get("permessi")).contains("ANNULLAMENTI_ELENCO", "ANNULLA_SENZA_LIMITE");

        assertThat(db.queryForObject("select count(*) from ruolo_permesso where permesso = 'ANNULLAMENTI_ELENCO' and ruolo = 'COORDINATORE'", Integer.class)).isEqualTo(1);
        assertThat(db.queryForObject("select count(*) from ruolo_permesso where permesso = 'ANNULLA_SENZA_LIMITE' and ruolo = 'COORDINATORE'", Integer.class)).isZero();
        assertThat(db.queryForObject("""
            select count(*) from ruolo_permesso r where r.permesso = 'RUOLI'
              and (not exists (select 1 from ruolo_permesso x where x.ruolo = r.ruolo and x.permesso = 'ANNULLA_SENZA_LIMITE')
                   or not exists (select 1 from ruolo_permesso x where x.ruolo = r.ruolo and x.permesso = 'ANNULLAMENTI_ELENCO'))""", Integer.class)).isZero();

        // un account senza ruoli e un anonimo non accedono a nessuna API di annullamento
        var senzaRuoli = accountCon(admin, null);
        String id = UUID.randomUUID().toString();
        String[] x = pagamento(segr);
        String body = corpo(UUID.randomUUID().toString(), "x");
        for (var c : List.of(senzaRuoli, anonimo())) {
            assertThat(c.post("/api/pagamenti/" + x[2] + "/annulla", body).statusCode()).isIn(401, 403);
            assertThat(c.post("/api/pagamenti/addebiti/" + id + "/annulla", body).statusCode()).isIn(401, 403);
            assertThat(c.post("/api/ricevute/" + id + "/annulla", body).statusCode()).isIn(401, 403);
            for (String cosa : List.of("certificati", "tesseramenti", "abbonamenti")) assertThat(c.post("/api/clienti/" + cosa + "/" + id + "/annulla", "{}").statusCode()).isIn(401, 403);
            assertThat(c.post("/api/clienti/certificati/" + id + "/non-valido", "{\"dal\":\"2028-06-06\",\"perche\":\"SOSPESO\"}").statusCode()).isIn(401, 403);
            assertThat(c.delete("/api/clienti/certificati/" + id + "/non-valido").statusCode()).isIn(401, 403);
        }
        assertThat(pagamentoNelConto(segr, x[0], x[2]).get("annullatoIl")).isNull();
    }

    @Test
    void gliAnnulliDemoHannoLaCopiaDellaVoce() {
        // i dati demo: voci diverse, uno con «Altro» e il suo testo, e un pagamento annullato
        assertThat(db.queryForObject("select count(*) from addebito where motivo_voce is not null and annullato_il is not null", Integer.class)).isGreaterThanOrEqualTo(3);
        assertThat(db.queryForObject("select count(distinct motivo_voce) from addebito where motivo_voce is not null", Integer.class)).isGreaterThanOrEqualTo(3);
        assertThat(db.queryForObject("select count(*) from addebito where motivo_voce = 'Altro' and motivo_annullamento is not null", Integer.class)).isGreaterThanOrEqualTo(1);
        assertThat(db.queryForObject("select count(*) from pagamento where motivo_voce is not null and annullato_il is not null", Integer.class)).isGreaterThanOrEqualTo(1);
    }
}
