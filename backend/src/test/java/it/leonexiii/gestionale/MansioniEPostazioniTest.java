package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Postazioni e mansioni si eliminano sempre (ADR 0030): lo storico ne tiene la copia, si ferma solo ciò che è in corso.
 * Ogni test crea le sue mansioni e usa date nel 2033 con l'ora ferma al 10 marzo 2033, così non disturba gli altri test.
 */
class MansioniEPostazioniTest extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final String PAOLO = "00000000-0000-0000-0000-000000000102";
    static final String LUCA = "00000000-0000-0000-0000-000000000103";
    static final String GIULIA = "00000000-0000-0000-0000-000000000104";
    static final String MARTA = "00000000-0000-0000-0000-000000000105";
    static final String ADESSO = "2033-03-10T12:00";
    static final String CODA = "\nUsa di nuovo il cestino: si apre la finestra con le conseguenze.";

    @Autowired
    JdbcTemplate jdbc;

    /** Turni, richieste e tariffe che i test lasciano nel 2033 (storico delle mansioni eliminate): si tolgono, così le esecuzioni ripetute non si accumulano. */
    @org.junit.jupiter.api.AfterEach
    void pulisciIl2033() {
        String turni2033 = "select id from turno where data >= date '2033-01-01' and data < date '2034-01-01'";
        jdbc.update("delete from richiesta_turno where turno_id in (" + turni2033 + ") or turno_collega_id in (" + turni2033 + ")");
        jdbc.update("delete from turno where data >= date '2033-01-01' and data < date '2034-01-01'");
        jdbc.update("delete from tariffa where dal >= date '2033-01-01' and dal < date '2034-01-01'");
    }

    private static String mansione(ClientApi c, String nome, String voce) throws Exception {
        return creaId(c, "/api/staff/mansioni", "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"" + nome + "\""
            + (voce == null ? "" : ",\"voceFoglioOre\":\"" + voce + "\"") + "}");
    }

    private static String postazione(ClientApi c, String mansione, String nome) throws Exception {
        return creaId(c, "/api/staff/mansioni/" + mansione + "/postazioni", "{\"nome\":\"" + nome + "\"}");
    }

    private static String turno(ClientApi c, String postazione, String data, String inizio, String fine, String persona) throws Exception {
        return creaId(c, "/api/turni", """
            {"postazioneId":"%s","data":"%s","inizio":"%s","fine":"%s","personaId":%s}"""
            .formatted(postazione, data, inizio, fine, persona == null ? "null" : "\"" + persona + "\""));
    }

    private static Map<String, Object> eliminazionePostazione(ClientApi c, String id) throws Exception {
        var r = c.get("/api/staff/postazioni/" + id + "/eliminazione");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    private static Map<String, Object> eliminazioneMansione(ClientApi c, String id) throws Exception {
        var r = c.get("/api/staff/mansioni/" + id + "/eliminazione");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    private static Map<String, Object> mansioneDelElenco(ClientApi c, String id) throws Exception {
        return elenco(lista(c.get("/api/staff/mansioni"))).stream().filter(m -> id.equals(m.get("id"))).findFirst().orElseThrow();
    }

    private static Map<String, Object> postazioneDelElenco(ClientApi c, String mansione, String id) throws Exception {
        return elenco(mansioneDelElenco(c, mansione).get("postazioni")).stream().filter(p -> id.equals(p.get("id"))).findFirst().orElseThrow();
    }

    /** I turni di un periodo come li vede il coordinatore, per id. */
    private static Map<String, Object> turnoDelPeriodo(ClientApi c, String da, String a, String id) throws Exception {
        return elenco(lista(c.get("/api/turni?da=" + da + "&a=" + a))).stream().filter(t -> id.equals(t.get("id"))).findFirst().orElseThrow();
    }

    private static List<String> testi(Object righe) {
        return ((List<?>) righe).stream().map(Object::toString).toList();
    }

    @Test
    void unaPostazioneSenzaNienteInCorsoSiEliminaESuoiTurniRestanoNelloStorico() throws Exception {
        orologio.alle(ADESSO);
        var coord = come("coordinatore@demo.leone");
        String m = mansione(coord, "Prova storico", null);
        String p = postazione(coord, m, "Prova storico · Postazione 1");
        String vecchio = turno(coord, p, "2033-02-03", "09:00", "11:00", GIULIA);
        String altro = turno(coord, p, "2033-02-04", "09:00", "10:30", null);
        try {
            var e = eliminazionePostazione(coord, p);
            assertThat(e).containsEntry("nome", "Prova storico · Postazione 1").containsEntry("pesante", false).containsEntry("bloccata", false)
                .containsEntry("motivoBlocco", null).containsEntry("turniPassati", 2).containsEntry("turniFuturi", 0);
            assertThat(testi(e.get("conseguenze"))).containsExactly("2 turni passati restano nello storico con il nome «Prova storico · Postazione 1»");

            // l'elenco porta i campi dell'eliminazione (a chi può modificare)
            var dto = postazioneDelElenco(coord, m, p);
            assertThat(dto).containsEntry("eliminabile", true).containsEntry("motivoBlocco", null).containsEntry("eliminazionePesante", false)
                .containsEntry("turni", 2).containsEntry("turniFuturi", 0);
            var mans = mansioneDelElenco(coord, m);
            assertThat(mans).containsEntry("eliminabile", true).containsEntry("eliminazionePesante", true).containsEntry("turni", 2);

            // lo staff non elimina
            assertThat(come("staff@demo.leone").delete("/api/staff/postazioni/" + p).statusCode()).isEqualTo(403);

            assertThat(coord.delete("/api/staff/postazioni/" + p).statusCode()).isEqualTo(204);
            assertThat(coord.delete("/api/staff/postazioni/" + p).statusCode()).isEqualTo(404);
            assertThat(coord.get("/api/staff/postazioni/" + p + "/eliminazione").statusCode()).isEqualTo(404);
            assertThat(coord.get("/api/staff/mansioni").body()).doesNotContain(p);

            // i turni passati hanno la copia del nome, senza postazione
            assertThat(jdbc.queryForMap("select postazione_id, postazione_nome, mansione_nome from turno where id = ?::uuid", vecchio))
                .containsEntry("postazione_id", null).containsEntry("postazione_nome", "Prova storico · Postazione 1").containsEntry("mansione_nome", null);

            // si leggono dagli elenchi dei turni, con il nome e senza postazione
            var t = turnoDelPeriodo(coord, "2033-02-01", "2033-02-28", vecchio);
            assertThat(t).containsEntry("postazioneId", null).containsEntry("postazione", "Prova storico · Postazione 1")
                .containsEntry("mansione", "Prova storico").containsEntry("impiantoId", IMPIANTO).containsEntry("stato", "PIANIFICATO");
            var miei = elenco(lista(come("giulia@demo.leone").get("/api/turni/miei?da=2033-02-01&a=2033-02-28")));
            assertThat(miei).hasSize(1);
            assertThat(miei.getFirst()).containsEntry("id", vecchio).containsEntry("postazioneId", null).containsEntry("postazione", "Prova storico · Postazione 1");

            // ma non si modificano più
            String corpo = "{\"postazioneId\":null,\"data\":\"2033-02-03\",\"inizio\":\"10:00\",\"fine\":\"12:00\",\"personaId\":null}";
            var mod = coord.put("/api/turni/" + vecchio, corpo);
            assertThat(mod.statusCode()).isEqualTo(409);
            assertThat(json(mod).get("detail")).isEqualTo("Non si può modificare: la postazione «Prova storico · Postazione 1» è stata eliminata.\nIl turno resta nello storico com'era.");
            var ann = coord.post("/api/turni/" + altro + "/annulla", "");
            assertThat(ann.statusCode()).isEqualTo(409);
            assertThat(json(ann).get("detail")).isEqualTo("Non si può modificare: la postazione «Prova storico · Postazione 1» è stata eliminata.\nIl turno resta nello storico com'era.");

            // una richiesta su quel turno non si può nemmeno chiedere (è già passato, ma prima viene la postazione)
            var ric = come("giulia@demo.leone").post("/api/richieste", "{\"tipo\":\"SOSTITUZIONE\",\"turnoId\":\"" + vecchio + "\"}");
            assertThat(ric.statusCode()).isEqualTo(409);
            assertThat(json(ric).get("detail")).isEqualTo("Non si può chiedere: la postazione «Prova storico · Postazione 1» è stata eliminata.\nIl turno resta nello storico com'era.");

            // la mansione, ora senza postazioni, ha ancora i suoi turni: la elimina la finestra pesante
            assertThat(eliminazioneMansione(coord, m)).containsEntry("pesante", true).containsEntry("postazioni", 0).containsEntry("turniPassati", 2);
        } finally {
            coord.delete("/api/staff/mansioni/" + m + "?pesante=true");
        }
    }

    @Test
    void conQualcosaInCorsoServeLaFinestraConLeConseguenze() throws Exception {
        orologio.alle(ADESSO);
        var coord = come("coordinatore@demo.leone");
        var luca = come("staff@demo.leone");
        String m = mansione(coord, "Prova cose", null);
        String p1 = postazione(coord, m, "Prova cose · Postazione 1");
        String p2 = postazione(coord, m, "Prova cose · Postazione 2");
        String p3 = postazione(coord, m, "Prova cose · Postazione 3");
        String p4 = postazione(coord, m, "Prova cose · Postazione 4");
        String p5 = postazione(coord, m, "Prova cose · Postazione 5");
        String modello = creaId(coord, "/api/modelli", "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Prova cose\",\"validoDal\":\"2033-01-01\"}");
        try {
            // P1: due turni passati, uno di oggi già cominciato (resta valido), uno di oggi dopo le 12, tre domani e dopo, di cui due scoperti
            String passato = turno(coord, p1, "2033-03-01", "09:00", "11:00", GIULIA);
            String cominciato = turno(coord, p1, "2033-03-10", "09:00", "11:00", GIULIA);
            String oggiDopo = turno(coord, p1, "2033-03-10", "13:00", "15:00", GIULIA);
            String d11 = turno(coord, p1, "2033-03-11", "09:00", "11:00", GIULIA);
            String d12 = turno(coord, p1, "2033-03-12", "09:00", "11:00", null);
            String d13 = turno(coord, p1, "2033-03-13", "09:00", "11:00", null);
            String d14 = turno(coord, p1, "2033-03-14", "09:00", "11:00", LUCA);
            String richiesta1 = creaId(luca, "/api/richieste", "{\"tipo\":\"SOSTITUZIONE\",\"turnoId\":\"" + d14 + "\"}");
            // P2: un turno assegnato con una richiesta aperta
            String t2 = turno(coord, p2, "2033-03-15", "09:00", "11:00", LUCA);
            String richiesta2 = creaId(luca, "/api/richieste", "{\"tipo\":\"SOSTITUZIONE\",\"turnoId\":\"" + t2 + "\"}");
            // P3 due scoperti, P4 due assegnati, P5 uno scoperto
            turno(coord, p3, "2033-03-16", "09:00", "11:00", null);
            turno(coord, p3, "2033-03-17", "09:00", "11:00", null);
            turno(coord, p4, "2033-03-18", "09:00", "11:00", MARTA);
            turno(coord, p4, "2033-03-19", "09:00", "11:00", MARTA);
            turno(coord, p5, "2033-03-20", "09:00", "11:00", null);
            // settimana tipo: due righe su P1, una su P2
            for (String[] r : new String[][] {{p1, "1"}, {p1, "2"}, {p2, "3"}}) {
                var ag = coord.post("/api/modelli/" + modello + "/righe", "{\"postazioneId\":\"" + r[0] + "\",\"giornoSettimana\":" + r[1]
                    + ",\"inizio\":\"09:00\",\"fine\":\"10:00\",\"personaId\":null}");
                assertThat(ag.statusCode()).as(ag.body()).isEqualTo(200);
            }

            // ── i testi, singolari e plurali
            var e1 = eliminazionePostazione(coord, p1);
            assertThat(e1).containsEntry("pesante", true).containsEntry("bloccata", false).containsEntry("turniPassati", 2).containsEntry("turniFuturi", 5)
                .containsEntry("turniFuturiAssegnati", 3).containsEntry("richiesteAperte", 1).containsEntry("righeSettimaneTipo", 2);
            assertThat(testi(e1.get("conseguenze"))).containsExactly(
                "5 turni da oggi in poi verranno annullati: 3 assegnati e 2 scoperti",
                "1 richiesta aperta verrà chiusa",
                "2 righe delle settimane tipo spariscono",
                "2 turni passati restano nello storico con il nome «Prova cose · Postazione 1»");
            assertThat(testi(eliminazionePostazione(coord, p2).get("conseguenze"))).containsExactly(
                "1 turno assegnato da oggi in poi verrà annullato", "1 richiesta aperta verrà chiusa", "1 riga delle settimane tipo sparisce");
            assertThat(testi(eliminazionePostazione(coord, p3).get("conseguenze"))).containsExactly("2 turni da oggi in poi verranno annullati: tutti scoperti");
            assertThat(testi(eliminazionePostazione(coord, p4).get("conseguenze"))).containsExactly("2 turni da oggi in poi verranno annullati: tutti assegnati");
            assertThat(testi(eliminazionePostazione(coord, p5).get("conseguenze"))).containsExactly("1 turno scoperto da oggi in poi verrà annullato");
            assertThat(postazioneDelElenco(coord, m, p1)).containsEntry("eliminazionePesante", true).containsEntry("turni", 2).containsEntry("turniFuturi", 5);

            // ── senza «pesante» il server non elimina e dice perché
            var senza = coord.delete("/api/staff/postazioni/" + p1);
            assertThat(senza.statusCode()).isEqualTo(409);
            assertThat(json(senza).get("detail")).isEqualTo("Non si può eliminare così: «Prova cose · Postazione 1» ha 5 turni da adesso in poi, 1 richiesta aperta e 2 righe nelle settimane tipo." + CODA);
            assertThat(json(coord.delete("/api/staff/postazioni/" + p2)).get("detail"))
                .isEqualTo("Non si può eliminare così: «Prova cose · Postazione 2» ha 1 turno da adesso in poi, 1 richiesta aperta e 1 riga nelle settimane tipo." + CODA);
            assertThat(json(coord.delete("/api/staff/postazioni/" + p3)).get("detail"))
                .isEqualTo("Non si può eliminare così: «Prova cose · Postazione 3» ha 2 turni da adesso in poi." + CODA);
            assertThat(coord.get("/api/staff/mansioni").body()).contains(p1);
            assertThat(come("staff@demo.leone").delete("/api/staff/postazioni/" + p1 + "?pesante=true").statusCode()).isEqualTo(403);

            // ── con «pesante» fa tutto insieme
            assertThat(coord.delete("/api/staff/postazioni/" + p1 + "?pesante=true").statusCode()).isEqualTo(204);
            String da = "2033-03-01", a = "2033-03-31";
            assertThat(turnoDelPeriodo(coord, da, a, passato)).containsEntry("stato", "PIANIFICATO").containsEntry("postazioneId", null)
                .containsEntry("postazione", "Prova cose · Postazione 1");
            // quello di oggi, già cominciato alle 9, resta valido; quelli da adesso in poi sono annullati
            assertThat(turnoDelPeriodo(coord, da, a, cominciato)).containsEntry("stato", "PIANIFICATO");
            for (String id : List.of(oggiDopo, d11, d12, d13, d14))
                assertThat(turnoDelPeriodo(coord, da, a, id)).containsEntry("stato", "ANNULLATO").containsEntry("postazioneId", null)
                    .containsEntry("postazione", "Prova cose · Postazione 1");
            var mie = elenco(lista(luca.get("/api/richieste/mie")));
            var chiusa = mie.stream().filter(r -> richiesta1.equals(r.get("id"))).findFirst().orElseThrow();
            assertThat(chiusa).containsEntry("stato", "ANNULLATA").containsEntry("notaDecisione", "La postazione «Prova cose · Postazione 1» è stata eliminata.");
            // la richiesta di P2 resta aperta
            assertThat(mie.stream().filter(r -> richiesta2.equals(r.get("id"))).findFirst().orElseThrow()).containsEntry("stato", "IN_ATTESA_COLLEGA");
            // le righe della settimana tipo di P1 sono sparite, quella di P2 no
            var righe = elenco(mappa(elenco(lista(coord.get("/api/modelli"))).stream().filter(x -> modello.equals(x.get("id"))).findFirst().orElseThrow()).get("righe"));
            assertThat(righe).hasSize(1);
            assertThat(righe.getFirst()).containsEntry("postazioneId", p2);

            // ── la mansione: ora ha 4 postazioni; le conseguenze si sommano
            var em = eliminazioneMansione(coord, m);
            assertThat(em).containsEntry("pesante", true).containsEntry("bloccata", false).containsEntry("postazioni", 4).containsEntry("turniFuturi", 6)
                .containsEntry("turniFuturiAssegnati", 3).containsEntry("richiesteAperte", 1).containsEntry("righeSettimaneTipo", 1)
                .containsEntry("tariffe", 0).containsEntry("coordinatori", 0).containsEntry("turniPassati", 2);
            assertThat(testi(em.get("nomiPostazioni"))).containsExactly("Prova cose · Postazione 2", "Prova cose · Postazione 3", "Prova cose · Postazione 4", "Prova cose · Postazione 5");
            assertThat(testi(em.get("conseguenze"))).containsExactly(
                "4 postazioni si eliminano (Prova cose · Postazione 2, Prova cose · Postazione 3, Prova cose · Postazione 4 e un'altra)",
                "6 turni da oggi in poi verranno annullati: 3 assegnati e 3 scoperti",
                "1 richiesta aperta verrà chiusa",
                "1 riga delle settimane tipo sparisce",
                "2 turni passati restano nello storico con il nome «Prova cose»");
            var senzaM = coord.delete("/api/staff/mansioni/" + m);
            assertThat(senzaM.statusCode()).isEqualTo(409);
            assertThat(json(senzaM).get("detail")).isEqualTo("Non si può eliminare così: «Prova cose» ha 4 postazioni." + CODA);
            assertThat(come("staff@demo.leone").delete("/api/staff/mansioni/" + m + "?pesante=true").statusCode()).isEqualTo(403);

            assertThat(coord.delete("/api/staff/mansioni/" + m + "?pesante=true").statusCode()).isEqualTo(204);
            assertThat(coord.get("/api/staff/mansioni").body()).doesNotContain(m);
            assertThat(coord.delete("/api/staff/mansioni/" + m).statusCode()).isEqualTo(404);
            // i turni passati hanno anche la copia della mansione; la richiesta di P2 è chiusa
            assertThat(turnoDelPeriodo(coord, da, a, passato)).containsEntry("mansione", "Prova cose").containsEntry("postazione", "Prova cose · Postazione 1");
            assertThat(jdbc.queryForMap("select mansione_nome, voce_foglio_ore from turno where id = ?::uuid", passato))
                .containsEntry("mansione_nome", "Prova cose").containsEntry("voce_foglio_ore", "Prova cose");
            assertThat(elenco(lista(luca.get("/api/richieste/mie"))).stream().filter(r -> richiesta2.equals(r.get("id"))).findFirst().orElseThrow())
                .containsEntry("stato", "ANNULLATA");
            // la riga che restava nel modello è sparita con la sua postazione
            assertThat(elenco(mappa(elenco(lista(coord.get("/api/modelli"))).stream().filter(x -> modello.equals(x.get("id"))).findFirst().orElseThrow()).get("righe"))).isEmpty();
        } finally {
            coord.delete("/api/modelli/" + modello);
            coord.delete("/api/staff/mansioni/" + m + "?pesante=true");
        }
    }

    @Test
    void laMansioneEliminataLasciaOreFoglioOreECompensiDeiMesiPassatiIdentici() throws Exception {
        orologio.alle(ADESSO);
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String a = mansione(coord, "Prova gruppo A", "ASSISTENTE SPOGLIATOIO");
        String b = mansione(coord, "Prova gruppo B", null);
        String pa1 = postazione(coord, a, "Prova gruppo A · Postazione 1");
        String pa2 = postazione(coord, a, "Prova gruppo A · Postazione 2");
        postazione(coord, b, "Prova gruppo B · Postazione 1");
        try {
            // due tariffe, la seconda dal 15 febbraio: la prima si chiude il giorno prima
            creaId(coord, "/api/staff/tariffe", "{\"mansioneId\":\"" + a + "\",\"euroOra\":10.00,\"dal\":\"2033-01-01\"}");
            creaId(coord, "/api/staff/tariffe", "{\"mansioneId\":\"" + a + "\",\"euroOra\":12.50,\"dal\":\"2033-02-15\"}");
            // Paolo coordina A e B: da solo, vede solo questi due gruppi
            assertThat(coord.put("/api/staff/mansioni/" + a, "{\"nome\":\"Prova gruppo A\",\"voceFoglioOre\":\"ASSISTENTE SPOGLIATOIO\",\"coordinatori\":[\"" + PAOLO + "\"]}").statusCode()).isEqualTo(200);
            assertThat(coord.put("/api/staff/mansioni/" + b, "{\"nome\":\"Prova gruppo B\",\"coordinatori\":[\"" + PAOLO + "\"]}").statusCode()).isEqualTo(200);

            // Giulia: gennaio e febbraio (una parte prima e una dopo il cambio di tariffa), un turno scoperto
            turno(coord, pa1, "2033-01-10", "09:00", "13:00", GIULIA);
            turno(coord, pa1, "2033-01-11", "09:00", "11:30", GIULIA);
            turno(coord, pa2, "2033-01-11", "14:00", "16:00", MARTA);
            turno(coord, pa1, "2033-02-14", "09:00", "12:00", GIULIA);
            turno(coord, pa1, "2033-02-15", "09:00", "12:00", GIULIA);
            turno(coord, pa2, "2033-02-16", "10:00", "11:00", null);

            var prima = new ArrayList<Object>();
            for (String mese : List.of("2033-01", "2033-02")) prima.add(riepilogo(admin, mese));
            var foglioPrima = foglio(admin, GIULIA, "2033-02");
            var foglioMartaPrima = foglio(admin, MARTA, "2033-01");
            assertThat(gruppo(admin, "2033-02", "Prova gruppo A")).containsEntry("eliminato", false).containsEntry("turniScoperti", 1);
            // 3 h a 10,00 il 14 e 3 h a 12,50 il 15 (i turni di gennaio a 10,00)
            assertThat(((Number) gruppo(admin, "2033-02", "Prova gruppo A").get("compenso")).doubleValue()).isEqualTo(67.5);
            // Paolo vede A e B e non i gruppi demo
            assertThat(elenco(riepilogoCompleto(coord, "2033-02").get("gruppi"))).extracting(g -> g.get("nome")).containsExactlyInAnyOrder("Prova gruppo A", "Prova gruppo B");
            assertThat(coord.get("/api/staff/tariffe").body()).contains(a);

            // le conseguenze dicono cosa resta
            var e = eliminazioneMansione(coord, a);
            assertThat(testi(e.get("conseguenze"))).containsExactly(
                "2 postazioni si eliminano (Prova gruppo A · Postazione 1 e Prova gruppo A · Postazione 2)",
                "1 coordinatore non coordina più il gruppo",
                "2 tariffe restano nello storico: ore e compensi dei mesi passati non cambiano",
                "6 turni passati restano nello storico con il nome «Prova gruppo A»");

            assertThat(coord.delete("/api/staff/mansioni/" + a + "?pesante=true").statusCode()).isEqualTo(204);

            // ── la direzione: stessi totali, stesse righe, stessa colonna del foglio ore; il gruppo è «eliminato»
            var dopo = new ArrayList<Object>();
            for (String mese : List.of("2033-01", "2033-02")) dopo.add(riepilogo(admin, mese));
            assertThat(dopo).isEqualTo(prima);
            assertThat(foglio(admin, GIULIA, "2033-02")).isEqualTo(foglioPrima);
            assertThat(foglio(admin, MARTA, "2033-01")).isEqualTo(foglioMartaPrima);
            var gA = gruppo(admin, "2033-02", "Prova gruppo A");
            assertThat(gA).containsEntry("eliminato", true).containsEntry("turniScoperti", 1).containsEntry("persone", 1);
            assertThat(((Number) gA.get("compenso")).doubleValue()).isEqualTo(67.5);
            assertThat(testi(gA.get("coordinatori"))).isEmpty();
            // il filtro per gruppo accetta l'id della mansione eliminata
            assertThat(admin.get("/api/riepilogo?mese=2033-02&gruppo=" + a).statusCode()).isEqualTo(200);
            assertThat(admin.get("/api/foglio-ore/tutti?mese=2033-02&gruppo=" + a).statusCode()).isEqualTo(200);
            // gli altri mesi non hanno quel gruppo
            assertThat(elenco(json(admin.get("/api/riepilogo?mese=2033-05")).get("gruppi")).stream().map(g -> g.get("nome"))).doesNotContain("Prova gruppo A");

            // ── Paolo coordina ancora B: non vede più A
            var suo = riepilogoCompleto(coord, "2033-02");
            assertThat(elenco(suo.get("gruppi")).stream().map(g -> g.get("nome"))).containsExactly("Prova gruppo B");
            assertThat(elenco(suo.get("righe"))).isEmpty();
            assertThat(coord.get("/api/riepilogo?mese=2033-02&gruppo=" + a).statusCode()).isEqualTo(403);
            assertThat(coord.scarica("/api/foglio-ore/persone/" + GIULIA + "?mese=2033-02").statusCode()).isEqualTo(404);

            // ── le tariffe non compaiono più, ma restano nel database con il nome
            assertThat(coord.get("/api/staff/tariffe").body()).doesNotContain(a);
            assertThat(jdbc.queryForObject("select count(*) from tariffa where mansione_id = ?::uuid and mansione_nome = 'Prova gruppo A'", Integer.class, a)).isEqualTo(2);
            assertThat(jdbc.queryForObject("select count(*) from mansione_coordinatore where mansione_id = ?::uuid", Integer.class, a)).isZero();
        } finally {
            coord.delete("/api/staff/mansioni/" + b + "?pesante=true");
            coord.delete("/api/staff/mansioni/" + a + "?pesante=true");
            ripristinaDirezione();
        }
    }

    /** Paolo non coordina più niente: toglie la riga «senza gruppi», così per gli altri test torna direzione come nella demo. */
    private void ripristinaDirezione() {
        jdbc.update("delete from coordinatore_senza_gruppi where persona_id = ?::uuid", PAOLO);
    }

    private static String coordina(String nome, String... persone) {
        return "{\"nome\":\"" + nome + "\",\"coordinatori\":[" + String.join(",", java.util.Arrays.stream(persone).map(p -> "\"" + p + "\"").toList()) + "]}";
    }

    @Test
    void ilCoordinatoreCheResteSenzaGruppiNonDiventaDirezione() throws Exception {
        orologio.alle(ADESSO);
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String a = mansione(coord, "Prova unico gruppo", null);
        String pa = postazione(coord, a, "Prova unico gruppo · Postazione 1");
        String b = null;
        try {
            turno(coord, pa, "2033-02-14", "09:00", "12:00", GIULIA);
            // all'inizio Paolo è la direzione: vede tutto, senza il flag
            assertThat(riepilogoCompleto(coord, "2033-02")).containsEntry("senzaGruppi", false);
            assertThat(elenco(riepilogoCompleto(coord, "2033-02").get("gruppi"))).extracting(g -> g.get("nome")).contains("Prova unico gruppo");

            // diventa coordinatore dell'unica mansione: vede solo quella
            assertThat(coord.put("/api/staff/mansioni/" + a, coordina("Prova unico gruppo", PAOLO)).statusCode()).isEqualTo(200);
            assertThat(jdbc.queryForObject("select count(*) from coordinatore_senza_gruppi where persona_id = ?::uuid", Integer.class, PAOLO)).isZero();
            var suo = riepilogoCompleto(coord, "2033-02");
            assertThat(suo).containsEntry("senzaGruppi", false);
            assertThat(elenco(suo.get("gruppi"))).extracting(g -> g.get("nome")).containsExactly("Prova unico gruppo");

            // lo si toglie dai coordinatori: non vede più niente, e non è direzione
            assertThat(coord.put("/api/staff/mansioni/" + a, coordina("Prova unico gruppo")).statusCode()).isEqualTo(200);
            assertThat(jdbc.queryForObject("select count(*) from coordinatore_senza_gruppi where persona_id = ?::uuid and impianto_id = ?::uuid", Integer.class, PAOLO, IMPIANTO)).isEqualTo(1);
            var vuoto = riepilogoCompleto(coord, "2033-02");
            assertThat(vuoto).containsEntry("senzaGruppi", true).containsEntry("totaleOre", 0.0).containsEntry("totaleCompenso", 0.0);
            assertThat(elenco(vuoto.get("righe"))).isEmpty();
            assertThat(elenco(vuoto.get("gruppi"))).isEmpty();
            assertThat(coord.scarica("/api/foglio-ore/persone/" + GIULIA + "?mese=2033-02").statusCode()).isEqualTo(404);

            // chi non è mai stato coordinatore continua a vedere tutto
            var tutto = riepilogoCompleto(admin, "2033-02");
            assertThat(tutto).containsEntry("senzaGruppi", false);
            assertThat(elenco(tutto.get("gruppi"))).extracting(g -> g.get("nome")).contains("Prova unico gruppo");

            // lo si rimette coordinatore: rivede il suo gruppo e la riga sparisce
            assertThat(coord.put("/api/staff/mansioni/" + a, coordina("Prova unico gruppo", PAOLO)).statusCode()).isEqualTo(200);
            assertThat(jdbc.queryForObject("select count(*) from coordinatore_senza_gruppi where persona_id = ?::uuid", Integer.class, PAOLO)).isZero();
            var torna = riepilogoCompleto(coord, "2033-02");
            assertThat(torna).containsEntry("senzaGruppi", false);
            assertThat(elenco(torna.get("gruppi"))).extracting(g -> g.get("nome")).containsExactly("Prova unico gruppo");

            // un'altra mansione coordinata da lui: togliendolo da una sola non resta senza gruppi
            b = mansione(coord, "Prova secondo gruppo", null);
            assertThat(coord.put("/api/staff/mansioni/" + b, coordina("Prova secondo gruppo", PAOLO)).statusCode()).isEqualTo(200);
            assertThat(coord.put("/api/staff/mansioni/" + a, coordina("Prova unico gruppo")).statusCode()).isEqualTo(200);
            assertThat(riepilogoCompleto(coord, "2033-02")).containsEntry("senzaGruppi", false);
            assertThat(eliminazioneMansione(coord, a)).containsEntry("coordinatoriSenzaGruppi", List.of());
            assertThat(coord.put("/api/staff/mansioni/" + a, coordina("Prova unico gruppo", PAOLO)).statusCode()).isEqualTo(200);
            assertThat(eliminazioneMansione(coord, a)).containsEntry("coordinatoriSenzaGruppi", List.of());

            // eliminando anche B (l'ultima): le conseguenze lo dicono, l'eliminazione lo lascia senza gruppi
            assertThat(coord.delete("/api/staff/mansioni/" + a + "?pesante=true").statusCode()).isEqualTo(204);
            assertThat(eliminazioneMansione(coord, b)).containsEntry("coordinatoriSenzaGruppi", List.of("Paolo Galli"));
            assertThat(coord.delete("/api/staff/mansioni/" + b + "?pesante=true").statusCode()).isEqualTo(204);
            b = null;
            var senza = riepilogoCompleto(coord, "2033-02");
            assertThat(senza).containsEntry("senzaGruppi", true);
            assertThat(elenco(senza.get("righe"))).isEmpty();
            assertThat(elenco(senza.get("gruppi"))).isEmpty();
            // nemmeno i turni della mansione eliminata
            assertThat(elenco(riepilogoCompleto(admin, "2033-02").get("gruppi")).stream().filter(g -> "Prova unico gruppo".equals(g.get("nome"))).findFirst().orElseThrow())
                .containsEntry("eliminato", true);
        } finally {
            if (b != null) coord.delete("/api/staff/mansioni/" + b + "?pesante=true");
            coord.delete("/api/staff/mansioni/" + a + "?pesante=true");
            ripristinaDirezione();
            // i turni passati della mansione eliminata restano nello storico: si tolgono perché il test si possa ripetere
            jdbc.update("delete from turno where mansione_nome = 'Prova unico gruppo'");
        }
    }

    @Test
    void ilCoordinatoreCheHaRuoliNonResteSenzaGruppi() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String adminPersona = (String) json(admin.get("/api/me")).get("personaId");
        String a = mansione(coord, "Prova direzione", null);
        try {
            // admin coordina l'unica mansione che ha un nome nostro: vede solo quella
            assertThat(coord.put("/api/staff/mansioni/" + a, coordina("Prova direzione", adminPersona)).statusCode()).isEqualTo(200);
            assertThat(elenco(riepilogoCompleto(admin, "2033-02").get("gruppi"))).extracting(g -> g.get("nome")).containsExactly("Prova direzione");
            // le conseguenze non lo elencano: ha «Ruoli e permessi»
            assertThat(eliminazioneMansione(coord, a)).containsEntry("coordinatoriSenzaGruppi", List.of());
            // lo si toglie dai coordinatori: continua a vedere tutto, nessuna riga «senza gruppi»
            assertThat(coord.put("/api/staff/mansioni/" + a, coordina("Prova direzione")).statusCode()).isEqualTo(200);
            assertThat(jdbc.queryForObject("select count(*) from coordinatore_senza_gruppi where persona_id = ?::uuid", Integer.class, adminPersona)).isZero();
            var tutto = riepilogoCompleto(admin, "2033-02");
            assertThat(tutto).containsEntry("senzaGruppi", false);
            assertThat(elenco(tutto.get("gruppi")).size()).isGreaterThan(1);
            // anche eliminando l'ultima mansione che coordinava
            assertThat(coord.put("/api/staff/mansioni/" + a, coordina("Prova direzione", adminPersona)).statusCode()).isEqualTo(200);
            assertThat(coord.delete("/api/staff/mansioni/" + a).statusCode()).isEqualTo(204);
            a = null;
            assertThat(riepilogoCompleto(admin, "2033-02")).containsEntry("senzaGruppi", false);
            assertThat(jdbc.queryForObject("select count(*) from coordinatore_senza_gruppi where persona_id = ?::uuid", Integer.class, adminPersona)).isZero();
        } finally {
            if (a != null) coord.delete("/api/staff/mansioni/" + a + "?pesante=true");
            jdbc.update("delete from coordinatore_senza_gruppi where persona_id = ?::uuid", adminPersona);
        }
    }

    @Test
    void leTariffePerPersonaLeVedeSoloChiHaAnagraficheStaffOOreStaff() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String m = mansione(coord, "Prova tariffe persona", null);
        creaId(coord, "/api/staff/tariffe", "{\"mansioneId\":\"" + m + "\",\"euroOra\":10.00,\"dal\":\"2033-01-01\"}");
        creaId(coord, "/api/staff/tariffe", "{\"mansioneId\":\"" + m + "\",\"personaId\":\"" + LUCA + "\",\"euroOra\":12.00,\"dal\":\"2033-01-01\"}");
        String codice = (String) crea(admin, "/api/ruoli", "{\"nome\":\"Solo pianificazione " + java.util.UUID.randomUUID().toString().substring(0, 6) + "\"}").get("codice");
        String assegnazione = creaId(admin, "/api/ruoli/" + codice + "/assegnazioni", "{\"accountId\":\"00000000-0000-0000-0000-000000000205\"}");
        try {
            var marta = come("marta@demo.leone");
            for (var permessi : List.of("\"PIANIFICAZIONE\"", "\"PIANIFICAZIONE\",\"ANAGRAFICHE_STAFF\"", "\"PIANIFICAZIONE\",\"ORE_STAFF\"")) {
                assertThat(admin.put("/api/ruoli/" + codice, "{\"nome\":\"Solo pianificazione\",\"permessi\":[" + permessi + "]}").statusCode()).isEqualTo(204);
                var sue = elenco(lista(marta.get("/api/staff/tariffe"))).stream().filter(t -> m.equals(t.get("mansioneId"))).toList();
                boolean conCompensi = !permessi.equals("\"PIANIFICAZIONE\"");
                // la tariffa della mansione la vede sempre chi pianifica
                assertThat(sue).as(permessi).anyMatch(t -> t.get("persona") == null);
                assertThat(sue.stream().anyMatch(t -> t.get("persona") != null)).as(permessi).isEqualTo(conCompensi);
            }
        } finally {
            admin.delete("/api/assegnazioni/" + assegnazione);
            admin.delete("/api/ruoli/" + codice);
            coord.delete("/api/staff/mansioni/" + m + "?pesante=true");
        }
    }

    private static Map<String, Object> riepilogo(ClientApi c, String mese) throws Exception {
        var r = c.get("/api/riepilogo?mese=" + mese);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        var j = json(r);
        // righe e totali: ciò che non deve cambiare (i gruppi cambiano solo per il campo «eliminato»)
        return Map.of("righe", j.get("righe"), "totaleOre", j.get("totaleOre"), "totaleCompenso", j.get("totaleCompenso"), "turniScoperti", j.get("turniScoperti"));
    }

    private static Map<String, Object> riepilogoCompleto(ClientApi c, String mese) throws Exception {
        var r = c.get("/api/riepilogo?mese=" + mese);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    private static Map<String, Object> gruppo(ClientApi c, String mese, String nome) throws Exception {
        return elenco(riepilogoCompleto(c, mese).get("gruppi")).stream().filter(g -> nome.equals(g.get("nome"))).findFirst().orElseThrow();
    }

    /** Il contenuto delle celle del foglio ore (testo come lo vedrebbe l'utente). */
    private static List<String> foglio(ClientApi c, String persona, String mese) throws Exception {
        var r = c.scarica("/api/foglio-ore/persone/" + persona + "?mese=" + mese);
        assertThat(r.statusCode()).isEqualTo(200);
        var celle = new ArrayList<String>();
        var fmt = new DataFormatter();
        try (var wb = new XSSFWorkbook(new ByteArrayInputStream(r.body()))) {
            for (Row riga : wb.getSheetAt(0)) for (Cell cella : riga) {
                String v = fmt.formatCellValue(cella);
                if (!v.isBlank()) celle.add(cella.getAddress() + "=" + v);
            }
        }
        assertThat(celle).isNotEmpty();
        return celle;
    }

    @Test
    void laMansioneVuotaSiEliminaConDueTocchiEChiNonModificaNonVedeIlResto() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String m = mansione(coord, "Prova vuota", null);
        var e = eliminazioneMansione(coord, m);
        assertThat(e).containsEntry("pesante", false).containsEntry("postazioni", 0).containsEntry("turniPassati", 0);
        assertThat(testi(e.get("conseguenze"))).isEmpty();
        assertThat(mansioneDelElenco(coord, m)).containsEntry("eliminabile", true).containsEntry("eliminazionePesante", false).containsEntry("turni", 0);

        // chi non gestisce l'anagrafica dello staff non elimina né legge le conseguenze
        assertThat(come("staff@demo.leone").delete("/api/staff/mansioni/" + m).statusCode()).isEqualTo(403);
        assertThat(come("staff@demo.leone").get("/api/staff/mansioni/" + m + "/eliminazione").statusCode()).isEqualTo(403);

        // chi vede le mansioni ma non può modificarle (solo PIANIFICAZIONE) non vede i campi dell'eliminazione né elimina
        var admin = come("admin@demo.leone");
        var ruoli = elenco(json(admin.get("/api/ruoli")).get("ruoli"));
        var permessi = ((List<?>) ruoli.stream().filter(r -> "COORDINATORE".equals(r.get("codice"))).findFirst().orElseThrow().get("permessi")).stream().map(Object::toString).toList();
        String senza = permessi.stream().filter(p -> !p.equals("ANAGRAFICHE_STAFF")).map(p -> "\"" + p + "\"").reduce((x, y) -> x + "," + y).orElseThrow();
        String con = permessi.stream().map(p -> "\"" + p + "\"").reduce((x, y) -> x + "," + y).orElseThrow();
        try {
            assertThat(admin.put("/api/ruoli/COORDINATORE", "{\"nome\":\"Coordinatore\",\"permessi\":[" + senza + "]}").statusCode()).isEqualTo(204);
            var lettura = mansioneDelElenco(coord, m);
            assertThat(lettura).containsEntry("eliminabile", null).containsEntry("eliminazionePesante", null).containsEntry("turni", null);
            assertThat(coord.delete("/api/staff/mansioni/" + m).statusCode()).isEqualTo(403);
            assertThat(coord.get("/api/staff/mansioni/" + m + "/eliminazione").statusCode()).isEqualTo(403);
            // in sola lettura le elenca tutte (mansioni con postazioni, tariffe, impianti, spazi), non modifica niente
            for (String percorso : List.of("/api/staff/mansioni", "/api/staff/tariffe", "/api/staff/impianti", "/api/staff/spazi",
                "/api/foglio-ore/voci", "/api/staff/persone"))
                assertThat(coord.get(percorso).statusCode()).as(percorso).isEqualTo(200);
            // gli elementi non portano i campi dell'eliminazione: è il segnale di sola lettura
            var sola = elenco(lista(coord.get("/api/staff/mansioni")));
            assertThat(sola).isNotEmpty().allSatisfy(x -> assertThat(x).containsEntry("eliminabile", null));
            assertThat(sola.stream().flatMap(x -> elenco(x.get("postazioni")).stream()).toList())
                .isNotEmpty().allSatisfy(x -> assertThat(x).containsEntry("eliminabile", null));
            assertThat(coord.post("/api/staff/tariffe", "{\"mansioneId\":\"" + m + "\",\"euroOra\":9.00,\"dal\":\"2033-01-01\"}").statusCode()).isEqualTo(403);
        } finally {
            assertThat(admin.put("/api/ruoli/COORDINATORE", "{\"nome\":\"Coordinatore\",\"permessi\":[" + con + "]}").statusCode()).isEqualTo(204);
        }

        assertThat(coord.delete("/api/staff/mansioni/" + m).statusCode()).isEqualTo(204);
        assertThat(coord.delete("/api/staff/mansioni/" + m).statusCode()).isEqualTo(404);
        assertThat(coord.get("/api/staff/mansioni/" + m + "/eliminazione").statusCode()).isEqualTo(404);
    }

    @Test
    void ilNuovoOrdineDeveContenereTutteLePostazioniDellImpianto() throws Exception {
        var coord = come("coordinatore@demo.leone");
        List<String> originale = new ArrayList<>();
        for (var m : elenco(lista(coord.get("/api/staff/mansioni")))) for (var p : elenco(m.get("postazioni"))) originale.add((String) p.get("id"));
        originale.sort(null);
        // l'ordine di partenza è quello della lista (ordine, nome)
        List<String> inOrdine = elenco(lista(coord.get("/api/staff/mansioni"))).stream().flatMap(m -> elenco(m.get("postazioni")).stream())
            .sorted(java.util.Comparator.comparing((Map<String, Object> p) -> ((Number) p.get("ordine")).intValue()).thenComparing(p -> (String) p.get("nome")))
            .map(p -> (String) p.get("id")).toList();
        assertThat(inOrdine).hasSameSizeAs(originale).hasSizeGreaterThanOrEqualTo(5);
        String esatto = "L'ordine deve contenere, una volta sola, tutte le postazioni dell'impianto.";
        String corpo = "{\"ids\":[%s]}";
        java.util.function.Function<List<String>, String> conIds = ids -> corpo.formatted(ids.stream().map(i -> "\"" + i + "\"").reduce((x, y) -> x + "," + y).orElse(""));
        try {
            // ne manca una
            var manca = coord.put("/api/staff/postazioni/ordine", conIds.apply(inOrdine.subList(1, inOrdine.size())));
            assertThat(manca.statusCode()).isEqualTo(400);
            assertThat(json(manca).get("detail")).isEqualTo(esatto);
            // una due volte
            var doppia = new ArrayList<>(inOrdine);
            doppia.set(1, doppia.get(0));
            assertThat(coord.put("/api/staff/postazioni/ordine", conIds.apply(doppia)).statusCode()).isEqualTo(400);
            // vuoto
            assertThat(coord.put("/api/staff/postazioni/ordine", "{\"ids\":[]}").statusCode()).isEqualTo(400);
            // una postazione che non c'è
            var falsa = new ArrayList<>(inOrdine);
            falsa.set(0, "00000000-0000-0000-0000-0000000fffff");
            assertThat(coord.put("/api/staff/postazioni/ordine", conIds.apply(falsa)).statusCode()).isEqualTo(404);
            // lo staff non riordina
            assertThat(come("staff@demo.leone").put("/api/staff/postazioni/ordine", conIds.apply(inOrdine)).statusCode()).isEqualTo(403);

            // l'ordine inverso, completo: una sola chiamata, l'elenco ritorna nel nuovo ordine
            var inverso = new ArrayList<>(inOrdine);
            java.util.Collections.reverse(inverso);
            var ok = coord.put("/api/staff/postazioni/ordine", conIds.apply(inverso));
            assertThat(ok.statusCode()).as(ok.body()).isEqualTo(200);
            var ordini = new java.util.HashMap<String, Integer>();
            for (var m : elenco(lista(ok))) for (var p : elenco(m.get("postazioni"))) ordini.put((String) p.get("id"), ((Number) p.get("ordine")).intValue());
            for (int i = 0; i < inverso.size(); i++) assertThat(ordini).containsEntry(inverso.get(i), i + 1);
        } finally {
            assertThat(coord.put("/api/staff/postazioni/ordine", conIds.apply(inOrdine)).statusCode()).isEqualTo(200);
        }
    }
}
