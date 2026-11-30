package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * L'elenco «Annullamenti» e il suo CSV (ADR 0031, lotto B4): righe da pagamenti, ricevute e clienti, gli annulli a catena dentro
 * la riga che li ha causati, filtri, visibilità (la scheda solo con «Clienti») e permesso. Ogni prova vive in un giorno suo
 * (orologio fermo), così nell'elenco ci sono solo le sue righe.
 */
class ElencoAnnullamentiLottoB4Test extends ProvaApi {

    @Autowired
    JdbcTemplate db;

    private String persona(ClientApi segr, String nome) throws Exception {
        return creaId(segr, "/api/clienti", "{\"nome\":\"" + nome + "\",\"cognome\":\"Elencati\",\"dataNascita\":\"1985-02-03\"}");
    }

    private static String primaVoce(ClientApi c, String ambito, boolean conTesto) throws Exception {
        return (String) lista(c.get("/api/annullamenti/motivi?ambito=" + ambito)).stream().map(ProvaApi::mappa)
            .filter(v -> Boolean.valueOf(conTesto).equals(v.get("conTesto"))).findFirst().orElseThrow().get("id");
    }

    private static Map<String, Object> elencoDel(ClientApi c, String giorno, String filtri) throws Exception {
        var r = c.get("/api/annullamenti?dal=" + giorno + "&al=" + giorno + filtri);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    private static List<String> tipi(Map<String, Object> e) {
        return elenco(e.get("righe")).stream().map(r -> (String) r.get("tipo")).toList();
    }

    @Test
    void righeDaTreModuliConGliAutomaticiDentroLaCausa() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr, "Primo");
        String addebito = creaId(segr, "/api/pagamenti/addebiti", "{\"personaId\":\"" + p + "\",\"descrizione\":\"Ingresso\",\"importo\":10,\"scadenza\":\"2033-12-31\"}");
        String pagamento = creaId(segr, "/api/pagamenti", "{\"paganteId\":\"" + p + "\",\"addebiti\":[\"" + addebito + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(segr, "Contanti") + "\",\"importo\":10}]}");
        assertThat(segr.post("/api/ricevute", "{\"pagamentoId\":\"" + pagamento + "\"}").statusCode()).isEqualTo(201);
        String abb = creaId(segr, "/api/clienti/" + p + "/abbonamenti", "{\"tipo\":\"CORSO\",\"corsoId\":\"" + PagamentiTest.DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        String cert = creaId(segr, "/api/clienti/" + p + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"scadenza\":\"2035-12-31\"}");
        String sosp = creaId(segr, "/api/clienti/abbonamenti/" + abb + "/sospensioni", "{\"dal\":\"2050-03-01\",\"al\":\"2050-03-15\",\"motivo\":\"Infortunio\"}");

        orologio.alle("2033-05-10T09:00");
        assertThat(segr.post("/api/clienti/certificati/" + cert + "/annulla", "{\"motivoId\":\"" + primaVoce(segr, "CERTIFICATO", false) + "\"}").statusCode()).isEqualTo(204);
        orologio.alle("2033-05-10T10:00");
        assertThat(segr.post("/api/clienti/sospensioni/" + sosp + "/annulla", "{}").statusCode()).isEqualTo(204);
        orologio.alle("2033-05-10T11:00");
        assertThat(segr.post("/api/clienti/tesseramenti/" + tess + "/annulla", "{}").statusCode()).isEqualTo(204);
        orologio.alle("2033-05-10T12:00");
        assertThat(segr.post("/api/clienti/abbonamenti/" + abb + "/annulla", "{\"motivoId\":\"" + primaVoce(segr, "ABBONAMENTO", true) + "\",\"testo\":\"Scelto il corso sbagliato\"}").statusCode()).isEqualTo(204);
        orologio.alle("2033-05-10T13:00");
        assertThat(coord.post("/api/pagamenti/" + pagamento + "/annulla", "{\"motivoId\":\"" + primaVoce(coord, "PAGAMENTO", false) + "\"}").statusCode()).isEqualTo(204);

        var e = elencoDel(admin, "2033-05-10", "");
        assertThat(e).containsEntry("dal", "2033-05-10").containsEntry("al", "2033-05-10");
        // dal più recente; le ricevute e gli addebiti a catena non sono righe a sé
        assertThat(tipi(e)).containsExactly("PAGAMENTO", "ABBONAMENTO", "TESSERAMENTO", "SOSPENSIONE", "CERTIFICATO");
        var righe = elenco(e.get("righe"));
        var pag = righe.get(0);
        assertThat(pag).containsEntry("id", pagamento).containsEntry("da", "Paolo Galli").containsEntry("persona", "Primo Elencati").containsEntry("personaId", p)
            .containsEntry("collegateTesto", "con 1 ricevuta").containsEntry("automatico", false);
        assertThat(pag.get("importo")).isEqualTo(10.0);
        assertThat(pag.get("motivoVoce")).isNotNull();
        assertThat(elenco(pag.get("collegate"))).hasSize(1).allSatisfy(c -> assertThat(c).containsEntry("tipo", "RICEVUTA").containsEntry("automatico", true)
            .containsEntry("motivoVoce", "Pagamento annullato").containsEntry("da", "Paolo Galli"));
        var ab = righe.get(1);
        assertThat(ab).containsEntry("id", abb).containsEntry("da", "Anna Villa").containsEntry("motivoTesto", "Scelto il corso sbagliato");
        assertThat(elenco(ab.get("collegate"))).isNotEmpty().allSatisfy(c -> assertThat(c).containsEntry("tipo", "ADDEBITO").containsEntry("automatico", true)
            .containsEntry("motivoVoce", "Abbonamento annullato"));
        assertThat((String) ab.get("collegateTesto")).startsWith("con ").containsAnyOf("addebito", "addebiti");
        // il certificato non ha mai il testo libero; la sospensione non ha motivo; chi ha annullato è sempre scritto
        assertThat(righe.get(4)).containsEntry("tipo", "CERTIFICATO").containsEntry("motivoTesto", null);
        assertThat(righe.get(3)).containsEntry("motivoVoce", null).containsEntry("da", "Anna Villa");
        // gli operatori del periodo, per il filtro
        assertThat(elenco(e.get("operatori"))).extracting(o -> o.get("nome")).containsExactly("Anna Villa", "Paolo Galli");
    }

    @Test
    void filtriPerOperatoreETipo() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr, "Secondo");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        String addebito = creaId(segr, "/api/pagamenti/addebiti", "{\"personaId\":\"" + p + "\",\"descrizione\":\"Ingresso\",\"importo\":7,\"scadenza\":\"2033-12-31\"}");
        orologio.alle("2033-05-11T09:00");
        assertThat(segr.post("/api/clienti/tesseramenti/" + tess + "/annulla", "").statusCode()).isEqualTo(204);
        orologio.alle("2033-05-11T10:00");
        assertThat(coord.post("/api/pagamenti/addebiti/" + addebito + "/annulla", "{\"motivoId\":\"" + primaVoce(coord, "ADDEBITO", false) + "\"}").statusCode()).isEqualTo(204);

        var tutte = elencoDel(admin, "2033-05-11", "");
        assertThat(tipi(tutte)).containsExactly("ADDEBITO", "TESSERAMENTO");
        String anna = (String) elenco(tutte.get("operatori")).stream().filter(o -> "Anna Villa".equals(o.get("nome"))).findFirst().orElseThrow().get("id");
        assertThat(tipi(elencoDel(admin, "2033-05-11", "&operatore=" + anna))).containsExactly("TESSERAMENTO");
        assertThat(tipi(elencoDel(admin, "2033-05-11", "&tipo=ADDEBITO"))).containsExactly("ADDEBITO");
        assertThat(tipi(elencoDel(admin, "2033-05-11", "&tipo=PAGAMENTO"))).isEmpty();
        assertThat(tipi(elencoDel(admin, "2033-05-11", "&operatore=" + UUID.randomUUID()))).isEmpty();
        // i filtri non cambiano chi compare tra gli operatori
        assertThat(elenco(elencoDel(admin, "2033-05-11", "&tipo=ADDEBITO").get("operatori"))).hasSize(2);
        // un giorno senza annulli; il periodo è in giorni: due giorni li comprendono entrambi
        assertThat(tipi(elencoDel(admin, "2033-05-12", ""))).isEmpty();
        assertThat(tipi(json(admin.get("/api/annullamenti?dal=2033-05-10&al=2033-05-12")))).containsExactly("ADDEBITO", "TESSERAMENTO");
        // periodo storto o troppo lungo: 400 con due righe
        assertThat(admin.get("/api/annullamenti?dal=2033-05-12&al=2033-05-10").statusCode()).isEqualTo(400);
        assertThat(admin.get("/api/annullamenti?dal=2033-01-01&al=2034-01-03").statusCode()).isEqualTo(400);
    }

    @Test
    void laSchedaSiVedeSoloConClientiEIlPermessoServe() throws Exception {
        var segr = come("segreteria@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr, "Terzo");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        String addebito = creaId(segr, "/api/pagamenti/addebiti", "{\"personaId\":\"" + p + "\",\"descrizione\":\"Ingresso\",\"importo\":7,\"scadenza\":\"2033-12-31\"}");
        orologio.alle("2033-05-13T09:00");
        assertThat(segr.post("/api/clienti/tesseramenti/" + tess + "/annulla", "").statusCode()).isEqualTo(204);
        assertThat(admin.post("/api/pagamenti/addebiti/" + addebito + "/annulla", "{\"motivoId\":\"" + primaVoce(admin, "ADDEBITO", false) + "\"}").statusCode()).isEqualTo(204);

        // 403: la segreteria ha «Clienti» ma non «Vedere gli annullamenti»; nessun accesso = 401
        assertThat(segr.get("/api/annullamenti?dal=2033-05-13").statusCode()).isEqualTo(403);
        assertThat(segr.get("/api/annullamenti.csv?dal=2033-05-13").statusCode()).isEqualTo(403);
        assertThat(anonimo().get("/api/annullamenti").statusCode()).isEqualTo(401);
        assertThat(tipi(elencoDel(admin, "2033-05-13", ""))).containsExactlyInAnyOrder("ADDEBITO", "TESSERAMENTO"); // stesso istante dell'orologio: l'ordine fra i due non è definito

        // un ruolo con il solo elenco: i soldi sì, la scheda no (e neppure nel CSV e tra gli operatori)
        var r = admin.post("/api/ruoli", "{\"nome\":\"Solo elenco annulli\"}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        String codice = (String) json(r).get("codice");
        String assegnazione = null;
        try {
            assertThat(admin.put("/api/ruoli/" + codice, "{\"nome\":\"Solo elenco annulli\",\"permessi\":[\"ANNULLAMENTI_ELENCO\"]}").statusCode()).isEqualTo(204);
            var a = admin.post("/api/ruoli/" + codice + "/assegnazioni", "{\"accountId\":\"" + RuoliTest.ACCOUNT_LUCA + "\"}");
            assertThat(a.statusCode()).as(a.body()).isEqualTo(201);
            assegnazione = (String) json(a).get("id");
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
        String p = persona(segr, "Quarto");
        String addebito = creaId(segr, "/api/pagamenti/addebiti", "{\"personaId\":\"" + p + "\",\"descrizione\":\"Ingresso\",\"importo\":12.5,\"scadenza\":\"2033-12-31\"}");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        orologio.alle("2033-05-14T09:30");
        assertThat(coord.post("/api/pagamenti/addebiti/" + addebito + "/annulla", "{\"motivoId\":\"" + primaVoce(coord, "ADDEBITO", true) + "\",\"testo\":\"=Un \\\"testo\\\"; strano\"}").statusCode()).isEqualTo(204);
        orologio.alle("2033-05-14T09:29");
        assertThat(segr.post("/api/clienti/tesseramenti/" + tess + "/annulla", "").statusCode()).isEqualTo(204);

        var r = admin.get("/api/annullamenti.csv?dal=2033-05-14&al=2033-05-14");
        assertThat(r.statusCode()).isEqualTo(200);
        assertThat(r.headers().firstValue("content-type").orElse("")).startsWith("text/csv");
        assertThat(r.headers().firstValue("content-disposition").orElse("")).contains("annullamenti-2033-05-14.csv");
        String[] righe = r.body().split("\r\n");
        assertThat(righe[0]).startsWith("﻿Quando;Operatore;Cosa;Descrizione;Persona;Importo €;Motivo;Testo del motivo;A catena;Contanti restituiti €");
        // le stesse righe dell'elenco (due), con data italiana (Europe/Rome), importo con la virgola e il testo a prova di formula
        assertThat(righe).hasSize(1 + elenco(elencoDel(admin, "2033-05-14", "").get("righe")).size()).hasSize(3);
        assertThat(righe[1]).startsWith("14/05/2033 09:30;Paolo Galli;addebito;Ingresso;Quarto Elencati;12,50;");
        assertThat(righe[1]).contains("\"'=Un \"\"testo\"\"; strano\"");
        assertThat(righe[2]).startsWith("14/05/2033 09:29;Anna Villa;tesseramento;Tesseramento ");
        // gli stessi filtri dell'elenco
        String solo = admin.get("/api/annullamenti.csv?dal=2033-05-14&al=2033-05-14&tipo=TESSERAMENTO").body();
        assertThat(solo.split("\r\n")).hasSize(2);
    }

    @Test
    void iContantiRestituitiSonoNellaRigaDelPagamento() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String cassa = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
        String p = persona(segr, "Quinto");
        orologio.alle("2033-05-15T08:00");
        String addebito = creaId(segr, "/api/pagamenti/addebiti", "{\"personaId\":\"" + p + "\",\"descrizione\":\"Ingresso\",\"importo\":45,\"scadenza\":\"2033-12-31\"}");
        String pagamento = creaId(segr, "/api/pagamenti", "{\"paganteId\":\"" + p + "\",\"addebiti\":[\"" + addebito + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(segr, "Contanti") + "\",\"importo\":45}]}");
        // la cassa si chiude con il pagamento dentro, poi si annulla: i contanti escono dalla cassa di oggi. La chiusura è dello stato
        // condiviso della cassa (le altre prove contano dall'ultima chiusura): alla fine si toglie, con l'uscita di restituzione
        try {
            orologio.alle("2033-05-15T12:00");
            var confronto = segr.post("/api/cassa/casse/" + cassa + "/confronta", "{\"contati\":0}");
            assertThat(confronto.statusCode()).as(confronto.body()).isEqualTo(200);
            double attesi = ((Number) mappa(mappa(json(confronto).get("sessione")).get("conti")).get("attesi")).doubleValue();
            var chiusa = segr.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + attesi + ",\"lasciato\":" + Math.min(100, attesi) + "}");
            assertThat(chiusa.statusCode()).as(chiusa.body()).isEqualTo(200);
            orologio.alle("2033-05-15T15:00");
            assertThat(coord.post("/api/pagamenti/" + pagamento + "/annulla", "{\"motivoId\":\"" + primaVoce(coord, "PAGAMENTO", false) + "\"}").statusCode()).isEqualTo(204);

            var righe = elenco(elencoDel(admin, "2033-05-15", "").get("righe"));
            // una riga sola: l'uscita di restituzione non è una riga a sé
            assertThat(righe).hasSize(1);
            assertThat(righe.getFirst()).containsEntry("id", pagamento).containsEntry("restituito", 45.0);
            assertThat(admin.get("/api/annullamenti.csv?dal=2033-05-15&al=2033-05-15").body()).contains(";45,00\r\n");
        } finally {
            db.update("delete from uscita where pagamento_id = ?::uuid", pagamento);
            db.update("delete from sessione_cassa where chiusa_il >= '2033-05-15T00:00:00Z'::timestamptz and chiusa_il < '2033-05-16T00:00:00Z'::timestamptz");
        }
    }

    @Test
    void ilTestoDellaCausaDellaSchedaNonSiVedeSenzaClienti() throws Exception {
        var segr = come("segreteria@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr, "Sesto");
        String abb = creaId(segr, "/api/clienti/" + p + "/abbonamenti", "{\"tipo\":\"CORSO\",\"corsoId\":\"" + PagamentiTest.DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        orologio.alle("2033-06-02T09:00");
        assertThat(segr.post("/api/clienti/abbonamenti/" + abb + "/annulla", "{\"motivoId\":\"" + primaVoce(segr, "ABBONAMENTO", true) + "\",\"testo\":\"Riservato della segreteria\"}").statusCode()).isEqualTo(204);
        // la causa è di un altro periodo (tre giorni prima): gli addebiti a catena restano righe a sé
        db.update("update abbonamento set annullato_il = annullato_il - interval '3 days' where id = ?::uuid", abb);

        var intero = elenco(elencoDel(admin, "2033-06-02", "").get("righe"));
        assertThat(intero).isNotEmpty().allSatisfy(r -> assertThat(r).containsEntry("tipo", "ADDEBITO").containsEntry("automatico", true)
            .containsEntry("motivoTesto", "Riservato della segreteria"));

        var r = admin.post("/api/ruoli", "{\"nome\":\"Elenco senza clienti\"}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        String codice = (String) json(r).get("codice");
        String assegnazione = null;
        try {
            assertThat(admin.put("/api/ruoli/" + codice, "{\"nome\":\"Elenco senza clienti\",\"permessi\":[\"ANNULLAMENTI_ELENCO\"]}").statusCode()).isEqualTo(204);
            var a = admin.post("/api/ruoli/" + codice + "/assegnazioni", "{\"accountId\":\"" + RuoliTest.ACCOUNT_LUCA + "\"}");
            assertThat(a.statusCode()).as(a.body()).isEqualTo(201);
            assegnazione = (String) json(a).get("id");
            var luca = come("staff@demo.leone");
            var righe = elenco(elencoDel(luca, "2033-06-02", "").get("righe"));
            assertThat(righe).hasSameSizeAs(intero).allSatisfy(x -> assertThat(x).containsEntry("motivoVoce", "Abbonamento annullato").containsEntry("motivoTesto", null));
            assertThat(luca.get("/api/annullamenti.csv?dal=2033-06-02&al=2033-06-02").body()).doesNotContain("Riservato della segreteria");
        } finally {
            if (assegnazione != null) admin.delete("/api/assegnazioni/" + assegnazione);
            admin.delete("/api/ruoli/" + codice);
        }
    }

    @Test
    void ilVecchioCorpoConSoloIlMotivoUsaAltroDiSistemaAncheSeUnaltraVoceConTestoVieneAPrima() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr, "Settimo");
        String addebito = creaId(segr, "/api/pagamenti/addebiti", "{\"personaId\":\"" + p + "\",\"descrizione\":\"Ingresso\",\"importo\":3,\"scadenza\":\"2033-12-31\"}");
        String nome = "Altra voce con testo " + UUID.randomUUID().toString().substring(0, 6);
        String mia = creaId(admin, "/api/impostazioni/motivi-annullamento", "{\"testo\":\"" + nome + "\",\"ambiti\":[\"ADDEBITO\"],\"conTesto\":true}");
        try {
            // la voce nuova passa in testa all'elenco
            var ids = new java.util.ArrayList<String>();
            ids.add(mia);
            lista(admin.get("/api/impostazioni/motivi-annullamento")).stream().map(ProvaApi::mappa).map(v -> (String) v.get("id")).filter(x -> !x.equals(mia)).forEach(ids::add);
            var ord = admin.put("/api/impostazioni/motivi-annullamento/ordine", "{\"ids\":[" + ids.stream().map(x -> "\"" + x + "\"").collect(java.util.stream.Collectors.joining(",")) + "]}");
            assertThat(ord.statusCode()).as(ord.body()).isEqualTo(200);
            assertThat(coord.post("/api/pagamenti/addebiti/" + addebito + "/annulla", "{\"motivo\":\"Scritto a mano\"}").statusCode()).isEqualTo(204);
            assertThat(db.queryForObject("select motivo_voce from addebito where id = ?::uuid", String.class, addebito)).isEqualTo("Altro");
        } finally {
            admin.delete("/api/impostazioni/motivi-annullamento/" + mia);
        }
    }
}
