package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Annullamenti con motivo (ADR 0031, lotto B1): le voci di partenza e le impostazioni, l'annullo di pagamenti, addebiti e
 * ricevute con la voce scelta (più il testo con «Altro»), la copia che non cambia se la voce cambia, gli annulli a catena,
 * il PDF con la sola voce e i permessi. Le voci della società che un test cambia sono sue (le crea e le toglie).
 */
class AnnullamentiTest extends ProvaApi {

    private static final String VOCI = "/api/impostazioni/motivi-annullamento";

    @Autowired
    JdbcTemplate db;

    // ── Aiuti ───────────────────────────────────────────────────────────────

    private static List<Map<String, Object>> voci(ClientApi c) throws Exception {
        var r = c.get(VOCI);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return lista(r).stream().map(ProvaApi::mappa).toList();
    }

    /** L'id della voce con quel testo che vale per l'ambito (le due «Altro» si distinguono dall'ambito). */
    private static String voce(ClientApi admin, String testo, String ambito) throws Exception {
        return (String) voci(admin).stream().filter(v -> testo.equals(v.get("testo")) && ((List<?>) v.get("ambiti")).contains(ambito)).findFirst()
            .orElseThrow(() -> new AssertionError("Manca la voce " + testo + " per " + ambito)).get("id");
    }

    private static List<String> testiPerAmbito(ClientApi c, String ambito) throws Exception {
        var r = c.get("/api/annullamenti/motivi?ambito=" + ambito);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return lista(r).stream().map(v -> (String) mappa(v).get("testo")).toList();
    }

    private static String nuovoNome(String base) {
        return base + " " + UUID.randomUUID().toString().substring(0, 6);
    }

    private static String creaVoce(ClientApi admin, String nome, String ambiti, boolean conTesto) throws Exception {
        return creaId(admin, VOCI, "{\"testo\":\"" + nome + "\",\"ambiti\":" + ambiti + ",\"conTesto\":" + conTesto + "}");
    }

    private String persona(ClientApi segr) throws Exception {
        return creaId(segr, "/api/clienti", "{\"nome\":\"Annullo\",\"cognome\":\"Prova\",\"dataNascita\":\"1985-02-03\"}");
    }

    private String addebito(ClientApi segr, String persona, int importo) throws Exception {
        return creaId(segr, "/api/pagamenti/addebiti", "{\"personaId\":\"" + persona + "\",\"descrizione\":\"Ingresso\",\"importo\":" + importo
            + ",\"scadenza\":\"2030-12-31\"}");
    }

    private String paga(ClientApi segr, String persona, String addebito, int importo) throws Exception {
        return creaId(segr, "/api/pagamenti", "{\"paganteId\":\"" + persona + "\",\"addebiti\":[\"" + addebito + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(segr, "Contanti") + "\",\"importo\":" + importo + "}]}");
    }

    /** Persona, addebito e pagamento da 10 €: {persona, addebito, pagamento}. */
    private String[] pagamento(ClientApi segr) throws Exception {
        String p = persona(segr);
        String a = addebito(segr, p, 10);
        return new String[] {p, a, paga(segr, p, a, 10)};
    }

    private static Map<String, Object> pagamentoNelConto(ClientApi c, String persona, String id) throws Exception {
        return elenco(json(c.get("/api/pagamenti/persone/" + persona)).get("pagamenti")).stream().filter(p -> id.equals(p.get("id"))).findFirst().orElseThrow();
    }

    private static Map<String, Object> addebitoNelConto(ClientApi c, String persona, String id) throws Exception {
        return elenco(json(c.get("/api/pagamenti/persone/" + persona)).get("addebiti")).stream().filter(p -> id.equals(p.get("id"))).findFirst().orElseThrow();
    }

    private static String corpo(String motivoId, String testo) {
        return "{\"motivoId\":\"" + motivoId + "\"" + (testo == null ? "" : ",\"testo\":\"" + testo + "\"") + "}";
    }

    // ── Le voci ─────────────────────────────────────────────────────────────

    @Test
    void leVociDiPartenzaPerAmbitoNellOrdine() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        assertThat(testiPerAmbito(coord, "PAGAMENTO")).containsExactly("Registrato due volte", "Importo sbagliato", "Persona sbagliata",
            "Metodo di pagamento sbagliato", "Il cliente ha rinunciato", "Altro");
        assertThat(testiPerAmbito(coord, "ADDEBITO")).containsExactly("Registrato due volte", "Importo sbagliato", "Persona sbagliata",
            "Il cliente ha rinunciato", "Altro");
        assertThat(testiPerAmbito(coord, "RICEVUTA")).containsExactly("Registrato due volte", "Importo sbagliato", "Persona sbagliata",
            "Intestata alla persona sbagliata", "Dati sbagliati", "Altro");
        // la scheda (permesso «Clienti»): la segreteria ha le voci di abbonamento, tesseramento e certificato
        assertThat(testiPerAmbito(segr, "ABBONAMENTO")).containsExactly("Registrato due volte", "Persona sbagliata", "Date sbagliate", "Altro");
        assertThat(testiPerAmbito(segr, "TESSERAMENTO")).containsExactly("Registrato due volte", "Persona sbagliata", "Date sbagliate", "Altro");
        assertThat(testiPerAmbito(segr, "CERTIFICATO")).containsExactly("Registrato due volte", "Persona sbagliata", "Date sbagliate", "Tipo sbagliato");
        // chi non ha il permesso di quell'ambito non le vede
        assertThat(segr.get("/api/annullamenti/motivi?ambito=PAGAMENTO").statusCode()).isEqualTo(403);
        assertThat(come("staff@demo.leone").get("/api/annullamenti/motivi?ambito=ABBONAMENTO").statusCode()).isEqualTo(403);
        assertThat(anonimo().get("/api/annullamenti/motivi?ambito=PAGAMENTO").statusCode()).isIn(401, 403);

        // l'elenco delle impostazioni dice quali «Altro» sono del sistema e si eliminano
        var admin = come("admin@demo.leone");
        var altroSoldi = voci(admin).stream().filter(v -> "Altro".equals(v.get("testo")) && ((List<?>) v.get("ambiti")).contains("RICEVUTA")).findFirst().orElseThrow();
        assertThat(altroSoldi).containsEntry("diSistema", true).containsEntry("conTesto", true).containsEntry("eliminabile", false);
        var altroScheda = voci(admin).stream().filter(v -> "Altro".equals(v.get("testo")) && ((List<?>) v.get("ambiti")).contains("ABBONAMENTO")).findFirst().orElseThrow();
        assertThat(altroScheda).containsEntry("diSistema", false).containsEntry("conTesto", true).containsEntry("eliminabile", true);
    }

    @Test
    void leImpostazioniLeVedeEleCambiaSoloChiHaIlPermesso() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        assertThat(coord.get(VOCI).statusCode()).isEqualTo(403);
        assertThat(coord.post(VOCI, "{\"testo\":\"X\",\"ambiti\":[\"PAGAMENTO\"]}").statusCode()).isEqualTo(403);
        assertThat(coord.get("/api/impostazioni/annullamenti").statusCode()).isEqualTo(403);
        assertThat(coord.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"GIORNATA\"}").statusCode()).isEqualTo(403);

        assertThat(json(admin.get("/api/impostazioni/annullamenti"))).containsEntry("limitePagamenti", "SEMPRE");
        try {
            assertThat(json(admin.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"GIORNATA\"}"))).containsEntry("limitePagamenti", "GIORNATA");
            assertThat(json(admin.get("/api/impostazioni/annullamenti"))).containsEntry("limitePagamenti", "GIORNATA");
            assertThat(admin.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"CHIUSURA_CASSA\"}").statusCode()).isEqualTo(200);
            assertThat(admin.put("/api/impostazioni/annullamenti", "{}").statusCode()).isEqualTo(400);
            assertThat(admin.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"MAI\"}").statusCode()).isEqualTo(400);
        } finally {
            assertThat(admin.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"SEMPRE\"}").statusCode()).isEqualTo(200);
        }
        assertThat(json(admin.get("/api/impostazioni/annullamenti"))).containsEntry("limitePagamenti", "SEMPRE");
    }

    @Test
    void creareModificareOrdinareEdEliminareUnaVoce() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String nome = nuovoNome("Voce di prova");
        var creata = crea(admin, VOCI, "{\"testo\":\"" + nome + "\",\"ambiti\":[\"PAGAMENTO\",\"ADDEBITO\"]}");
        String id = (String) creata.get("id");
        assertThat(creata).containsEntry("attivo", true).containsEntry("conTesto", false).containsEntry("diSistema", false).containsEntry("eliminabile", true);
        try {
            // convalide: nome vuoto o troppo lungo, nessun ambito, «scrivi il motivo» sul certificato
            assertThat(admin.post(VOCI, "{\"testo\":\" \",\"ambiti\":[\"PAGAMENTO\"]}").statusCode()).isEqualTo(400);
            assertThat(admin.post(VOCI, "{\"testo\":\"" + "x".repeat(81) + "\",\"ambiti\":[\"PAGAMENTO\"]}").statusCode()).isEqualTo(400);
            assertThat(admin.post(VOCI, "{\"testo\":\"Senza ambiti\",\"ambiti\":[]}").statusCode()).isEqualTo(400);
            var certificatoConTesto = admin.post(VOCI, "{\"testo\":\"Dati sanitari\",\"ambiti\":[\"CERTIFICATO\"],\"conTesto\":true}");
            assertThat(certificatoConTesto.statusCode()).isEqualTo(400);
            assertThat(certificatoConTesto.body()).contains("certificato");

            // compare per chi annulla, in fondo; spenta sparisce
            assertThat(testiPerAmbito(come("coordinatore@demo.leone"), "PAGAMENTO")).endsWith(nome);
            assertThat(testiPerAmbito(come("coordinatore@demo.leone"), "RICEVUTA")).doesNotContain(nome);
            assertThat(admin.put(VOCI + "/" + id, "{\"attivo\":false}").statusCode()).isEqualTo(200);
            assertThat(testiPerAmbito(come("coordinatore@demo.leone"), "PAGAMENTO")).doesNotContain(nome);
            var modificata = json(admin.put(VOCI + "/" + id, "{\"testo\":\"" + nome + " bis\",\"ambiti\":[\"PAGAMENTO\"],\"attivo\":true}"));
            assertThat(modificata).containsEntry("testo", nome + " bis").containsEntry("attivo", true);
            assertThat(modificata.get("ambiti")).isEqualTo(List.of("PAGAMENTO"));

            // riordino: tutte le voci, ognuna una volta
            List<String> ids = voci(admin).stream().map(v -> (String) v.get("id")).toList();
            assertThat(admin.put(VOCI + "/ordine", "{\"ids\":[]}").statusCode()).isEqualTo(400);
            assertThat(admin.put(VOCI + "/ordine", "{\"ids\":[\"" + String.join("\",\"", ids.subList(1, ids.size())) + "\"]}").statusCode()).isEqualTo(400);
            var rovesciato = new java.util.ArrayList<>(ids);
            java.util.Collections.reverse(rovesciato);
            var r = admin.put(VOCI + "/ordine", "{\"ids\":[\"" + String.join("\",\"", rovesciato) + "\"]}");
            assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
            assertThat(lista(r).stream().map(v -> (String) mappa(v).get("id")).toList()).isEqualTo(rovesciato);
            assertThat(admin.put(VOCI + "/ordine", "{\"ids\":[\"" + String.join("\",\"", ids) + "\"]}").statusCode()).isEqualTo(200);
            assertThat(voci(admin).stream().map(v -> (String) v.get("id")).toList()).isEqualTo(ids);

            assertThat(segr.delete(VOCI + "/" + id).statusCode()).isEqualTo(403);
        } finally {
            assertThat(admin.delete(VOCI + "/" + id).statusCode()).isEqualTo(204);
        }
        assertThat(voci(admin)).extracting(v -> v.get("id")).doesNotContain(id);
        assertThat(admin.delete(VOCI + "/" + id).statusCode()).isEqualTo(404);
    }

    @Test
    void altroDiSistemaNonSiEliminaNeSiSpegneMaUnAltroDiUnaltroAmbitoSi() throws Exception {
        var admin = come("admin@demo.leone");
        String altro = voce(admin, "Altro", "PAGAMENTO");
        assertBloccoADueRighe(admin.delete(VOCI + "/" + altro));
        assertBloccoADueRighe(admin.put(VOCI + "/" + altro, "{\"attivo\":false}"));
        assertBloccoADueRighe(admin.put(VOCI + "/" + altro, "{\"conTesto\":false}"));
        assertBloccoADueRighe(admin.put(VOCI + "/" + altro, "{\"ambiti\":[\"PAGAMENTO\"]}"));
        // rinominarla si può (poi com'era)
        assertThat(admin.put(VOCI + "/" + altro, "{\"testo\":\"Altro motivo\"}").statusCode()).isEqualTo(200);
        assertThat(admin.put(VOCI + "/" + altro, "{\"testo\":\"Altro\"}").statusCode()).isEqualTo(200);

        // l'«Altro» degli ambiti facoltativi si elimina: lo prova una voce uguale, creata apposta
        String nome = nuovoNome("Altro prova");
        String id = creaVoce(admin, nome, "[\"ABBONAMENTO\",\"TESSERAMENTO\"]", true);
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

    // ── L'annullo di un pagamento ───────────────────────────────────────────

    @Test
    void annulloDelPagamentoConLaVoceScelta() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String[] x = pagamento(segr);
        String url = "/api/pagamenti/" + x[2] + "/annulla";
        String doppio = voce(admin, "Registrato due volte", "PAGAMENTO");

        // senza permesso, senza motivo, con una voce che non esiste
        assertThat(segr.post(url, corpo(doppio, null)).statusCode()).isEqualTo(403);
        var senza = coord.post(url, "{}");
        assertThat(senza.statusCode()).isEqualTo(400);
        assertThat(senza.body()).contains("Scegli il motivo dell'annullamento.");
        assertThat(coord.post(url, corpo(UUID.randomUUID().toString(), null)).statusCode()).isEqualTo(400);
        assertThat(pagamentoNelConto(segr, x[0], x[2]).get("annullatoIl")).isNull();

        var r = coord.post(url, corpo(doppio, null));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(204);
        var p = pagamentoNelConto(segr, x[0], x[2]);
        assertThat(p).containsEntry("motivoVoce", "Registrato due volte").containsEntry("annullatoDa", "Paolo Galli").containsEntry("annulloAutomatico", false);
        assertThat(p.get("motivoTesto")).isNull();
        assertThat(p.get("annullatoIl")).isNotNull();
        // già annullato
        assertThat(coord.post(url, corpo(doppio, null)).statusCode()).isEqualTo(400);
    }

    @Test
    void conAltroServeIlTestoEUnTestoSenzaAltroSiIgnora() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String altro = voce(admin, "Altro", "PAGAMENTO");
        String doppio = voce(admin, "Registrato due volte", "PAGAMENTO");

        String[] x = pagamento(segr);
        String url = "/api/pagamenti/" + x[2] + "/annulla";
        var senzaTesto = coord.post(url, corpo(altro, null));
        assertThat(senzaTesto.statusCode()).isEqualTo(400);
        assertThat(senzaTesto.body()).contains("Scrivi il motivo: hai scelto «Altro».");
        assertThat(coord.post(url, corpo(altro, "   ")).statusCode()).isEqualTo(400);
        var lungo = coord.post(url, corpo(altro, "a".repeat(301)));
        assertThat(lungo.statusCode()).isEqualTo(400);
        assertThat(lungo.body()).contains("Il motivo è troppo lungo (al massimo 300 caratteri).");
        // 300 sì
        assertThat(coord.post(url, corpo(altro, "  " + "a".repeat(300) + "  ")).statusCode()).isEqualTo(204);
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
        assertThat(altroAmbito.body()).contains("Quella voce non vale per questo annullamento.");
        assertThat(coord.post(url, corpo(voce(admin, "Dati sbagliati", "RICEVUTA"), null)).statusCode()).isEqualTo(400);

        String spenta = creaVoce(admin, nuovoNome("Spenta"), "[\"PAGAMENTO\"]", false);
        try {
            assertThat(admin.put(VOCI + "/" + spenta, "{\"attivo\":false}").statusCode()).isEqualTo(200);
            var r = coord.post(url, corpo(spenta, null));
            assertThat(r.statusCode()).isEqualTo(400);
            assertThat(r.body()).contains("Quella voce non vale per questo annullamento.");
            assertThat(pagamentoNelConto(segr, x[0], x[2]).get("annullatoIl")).isNull();
        } finally {
            admin.delete(VOCI + "/" + spenta);
        }
    }

    @Test
    void ilCorpoVecchioConSoloIlMotivoDiventaAltro() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        String[] x = pagamento(segr);
        assertThat(coord.post("/api/pagamenti/" + x[2] + "/annulla", "{\"motivo\":\"Errore di cassa\"}").statusCode()).isEqualTo(204);
        assertThat(pagamentoNelConto(segr, x[0], x[2])).containsEntry("motivoVoce", "Altro").containsEntry("motivoTesto", "Errore di cassa")
            .containsEntry("motivoAnnullamento", "Errore di cassa");
        // vuoto o troppo lungo: 400 come con il corpo nuovo
        String[] y = pagamento(segr);
        assertThat(coord.post("/api/pagamenti/" + y[2] + "/annulla", "{\"motivo\":\"  \"}").statusCode()).isEqualTo(400);
        assertThat(coord.post("/api/pagamenti/" + y[2] + "/annulla", "{\"motivo\":\"" + "a".repeat(301) + "\"}").statusCode()).isEqualTo(400);
        // lo stesso per l'addebito
        String a = addebito(segr, y[0], 7);
        assertThat(coord.post("/api/pagamenti/addebiti/" + a + "/annulla", "{\"motivo\":\"Già data\"}").statusCode()).isEqualTo(204);
        assertThat(addebitoNelConto(segr, y[0], a)).containsEntry("motivoVoce", "Altro").containsEntry("motivoTesto", "Già data").containsEntry("annullatoDa", "Paolo Galli");
    }

    @Test
    void voceRinominataOEliminataGliAnnulliPassatiNonCambiano() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String nome = nuovoNome("Voce effimera");
        String id = creaVoce(admin, nome, "[\"PAGAMENTO\"]", false);
        String[] x = pagamento(segr);
        try {
            assertThat(coord.post("/api/pagamenti/" + x[2] + "/annulla", corpo(id, null)).statusCode()).isEqualTo(204);
            assertThat(pagamentoNelConto(segr, x[0], x[2])).containsEntry("motivoVoce", nome);
            assertThat(db.queryForObject("select motivo_id from pagamento where id = ?::uuid", UUID.class, x[2])).isEqualTo(UUID.fromString(id));

            assertThat(admin.put(VOCI + "/" + id, "{\"testo\":\"" + nome + " rinominata\"}").statusCode()).isEqualTo(200);
            assertThat(pagamentoNelConto(segr, x[0], x[2])).containsEntry("motivoVoce", nome);

            assertThat(admin.delete(VOCI + "/" + id).statusCode()).isEqualTo(204);
            assertThat(pagamentoNelConto(segr, x[0], x[2])).containsEntry("motivoVoce", nome).containsEntry("annullatoDa", "Paolo Galli");
            assertThat(db.queryForObject("select motivo_id from pagamento where id = ?::uuid", UUID.class, x[2])).isNull();
        } finally {
            admin.delete(VOCI + "/" + id);
        }
    }

    // ── Addebiti, ricevute e annulli a catena ───────────────────────────────

    @Test
    void annulloDiUnAddebitoConLaVoce() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr);
        String a = addebito(segr, p, 12);
        String url = "/api/pagamenti/addebiti/" + a + "/annulla";
        assertThat(segr.post(url, corpo(voce(admin, "Importo sbagliato", "ADDEBITO"), null)).statusCode()).isEqualTo(403);
        assertThat(coord.post(url, "{}").statusCode()).isEqualTo(400);
        // «Metodo di pagamento sbagliato» è solo dei pagamenti
        assertThat(coord.post(url, corpo(voce(admin, "Metodo di pagamento sbagliato", "PAGAMENTO"), null)).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(voce(admin, "Importo sbagliato", "ADDEBITO"), null)).statusCode()).isEqualTo(204);
        assertThat(addebitoNelConto(segr, p, a)).containsEntry("stato", "ANNULLATO").containsEntry("motivoVoce", "Importo sbagliato")
            .containsEntry("annullatoDa", "Paolo Galli").containsEntry("annulloAutomatico", false);
    }

    @Test
    void annulloDiUnAbbonamentoSegnaGliAddebitiComeAutomatici() throws Exception {
        var segr = come("segreteria@demo.leone");
        String p = persona(segr);
        String abb = creaId(segr, "/api/clienti/" + p + "/abbonamenti", "{\"tipo\":\"CORSO\",\"corsoId\":\"" + PagamentiTest.DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        var addebiti = elenco(json(segr.get("/api/pagamenti/persone/" + p)).get("addebiti"));
        assertThat(addebiti).isNotEmpty().allSatisfy(a -> assertThat(a.get("stato")).isNotEqualTo("ANNULLATO"));
        assertThat(segr.post("/api/clienti/abbonamenti/" + abb + "/annulla", "").statusCode()).isEqualTo(204);
        var dopo = elenco(json(segr.get("/api/pagamenti/persone/" + p)).get("addebiti"));
        assertThat(dopo).hasSameSizeAs(addebiti).allSatisfy(a -> {
            assertThat(a).containsEntry("stato", "ANNULLATO").containsEntry("annulloAutomatico", true).containsEntry("motivoVoce", "Abbonamento annullato");
            assertThat(a.get("annullatoDa")).isNotNull();
        });
    }

    @Test
    void annulloDelPagamentoAnnullaLeRicevuteComeAutomatiche() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String[] x = pagamento(segr);
        var emessa = lista(segr.post("/api/ricevute", "{\"pagamentoId\":\"" + x[2] + "\"}")).stream().map(ProvaApi::mappa).toList();
        assertThat(emessa).hasSize(1);
        assertThat(coord.post("/api/pagamenti/" + x[2] + "/annulla", corpo(voce(admin, "Importo sbagliato", "PAGAMENTO"), null)).statusCode()).isEqualTo(204);
        var ricevute = lista(segr.get("/api/ricevute?pagamentoId=" + x[2])).stream().map(ProvaApi::mappa).toList();
        assertThat(ricevute).hasSize(1).allSatisfy(r -> assertThat(r).containsEntry("annulloAutomatico", true).containsEntry("motivoVoce", "Pagamento annullato")
            .containsEntry("motivoTesto", "Importo sbagliato").containsEntry("annullatoDa", "Paolo Galli"));
    }

    @Test
    void annulloDiUnaRicevutaConVoceETestoESoloLaVoceNelPdf() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String[] x = pagamento(segr);
        String ricevuta = (String) lista(segr.post("/api/ricevute", "{\"pagamentoId\":\"" + x[2] + "\"}")).stream().map(ProvaApi::mappa).findFirst().orElseThrow().get("id");
        String url = "/api/ricevute/" + ricevuta + "/annulla";
        String altro = voce(admin, "Altro", "RICEVUTA");

        assertThat(segr.post(url, corpo(altro, "Nota interna riservata")).statusCode()).isEqualTo(403);
        assertThat(coord.post(url, "{}").statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(altro, null)).statusCode()).isEqualTo(400);
        // la voce dei pagamenti non vale per le ricevute
        assertThat(coord.post(url, corpo(voce(admin, "Metodo di pagamento sbagliato", "PAGAMENTO"), null)).statusCode()).isEqualTo(400);
        var r = coord.post(url, corpo(altro, "Nota interna riservata"));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        assertThat(mappa(lista(coord.get("/api/ricevute?pagamentoId=" + x[2])).getFirst())).containsEntry("motivoVoce", "Altro")
            .containsEntry("motivoTesto", "Nota interna riservata").containsEntry("annullatoDa", "Paolo Galli").containsEntry("annulloAutomatico", false);

        // il PDF: «ANNULLATA» e solo la voce, mai il testo libero
        var pdf = segr.scarica("/api/ricevute/" + ricevuta + "/pdf");
        assertThat(pdf.statusCode()).isEqualTo(200);
        String testo = testoDelPdf(pdf.body());
        assertThat(testo).contains("Annullata: Altro").doesNotContain("Nota interna riservata");

        // una ricevuta annullata con una voce senza testo, e con «rifai»
        String[] y = pagamento(segr);
        String r2 = (String) lista(segr.post("/api/ricevute", "{\"pagamentoId\":\"" + y[2] + "\"}")).stream().map(ProvaApi::mappa).findFirst().orElseThrow().get("id");
        var rifatta = coord.post("/api/ricevute/" + r2 + "/annulla", "{\"motivoId\":\"" + voce(admin, "Dati sbagliati", "RICEVUTA") + "\",\"rifai\":true}");
        assertThat(rifatta.statusCode()).as(rifatta.body()).isEqualTo(200);
        assertThat(lista(rifatta)).hasSize(1);
        assertThat(testoDelPdf(segr.scarica("/api/ricevute/" + r2 + "/pdf").body())).contains("Annullata: Dati sbagliati");
        // il corpo vecchio: «Altro» con quel testo; nel PDF solo «Altro»
        String[] z = pagamento(segr);
        String r3 = (String) lista(segr.post("/api/ricevute", "{\"pagamentoId\":\"" + z[2] + "\"}")).stream().map(ProvaApi::mappa).findFirst().orElseThrow().get("id");
        assertThat(coord.post("/api/ricevute/" + r3 + "/annulla", "{\"motivo\":\"Indirizzo sbagliato\"}").statusCode()).isEqualTo(200);
        assertThat(testoDelPdf(segr.scarica("/api/ricevute/" + r3 + "/pdf").body())).contains("Annullata: Altro").doesNotContain("Indirizzo sbagliato");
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

    // ── Permessi ────────────────────────────────────────────────────────────

    @Test
    void iPermessiNuoviSonoDatiAlleGiusteFigure() throws Exception {
        // il coordinatore vede l'elenco ma non annulla senza limite; la segreteria nessuno dei due; l'admin ha tutto
        var coord = come("coordinatore@demo.leone").get("/api/me").body();
        assertThat(coord).contains("\"ANNULLAMENTI_ELENCO\"").doesNotContain("\"ANNULLA_SENZA_LIMITE\"").contains("\"PAGAMENTI_ANNULLA\"");
        var segr = come("segreteria@demo.leone").get("/api/me").body();
        assertThat(segr).doesNotContain("\"ANNULLAMENTI_ELENCO\"").doesNotContain("\"ANNULLA_SENZA_LIMITE\"");
        var admin = come("admin@demo.leone").get("/api/me").body();
        assertThat(admin).contains("\"ANNULLAMENTI_ELENCO\"").contains("\"ANNULLA_SENZA_LIMITE\"");
        // nel database: chi ha «Ruoli e permessi» ha il permesso senza limite e l'elenco, senza doppioni
        assertThat(db.queryForObject("select count(*) from ruolo_permesso where permesso = 'ANNULLAMENTI_ELENCO' and ruolo = 'COORDINATORE'", Integer.class)).isEqualTo(1);
        assertThat(db.queryForObject("select count(*) from ruolo_permesso where permesso = 'ANNULLA_SENZA_LIMITE' and ruolo = 'COORDINATORE'", Integer.class)).isZero();
        assertThat(db.queryForObject("""
            select count(*) from ruolo_permesso r where r.permesso = 'RUOLI'
              and (not exists (select 1 from ruolo_permesso x where x.ruolo = r.ruolo and x.permesso = 'ANNULLA_SENZA_LIMITE')
                   or not exists (select 1 from ruolo_permesso x where x.ruolo = r.ruolo and x.permesso = 'ANNULLAMENTI_ELENCO'))""", Integer.class)).isZero();
    }

    @Test
    void gliAnnulliDemoHannoLaCopiaDellaVoce() {
        // i dati demo (V1027): voci diverse, uno con «Altro» e il suo testo, e un pagamento annullato
        assertThat(db.queryForObject("select count(*) from addebito where motivo_voce is not null and annullato_il is not null", Integer.class)).isGreaterThanOrEqualTo(3);
        assertThat(db.queryForObject("select count(distinct motivo_voce) from addebito where motivo_voce is not null", Integer.class)).isGreaterThanOrEqualTo(3);
        assertThat(db.queryForObject("select count(*) from addebito where motivo_voce = 'Altro' and motivo_annullamento is not null", Integer.class)).isGreaterThanOrEqualTo(1);
        assertThat(db.queryForObject("select count(*) from pagamento where motivo_voce is not null and annullato_il is not null", Integer.class)).isGreaterThanOrEqualTo(1);
    }
}
