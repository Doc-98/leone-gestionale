package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Scadenze e promemoria email: finestre di giorni prima della scadenza, una sola email per scadenza, tesseramento
 * mancante ripetuto, invio a mano (ADR 0013). Il tempo è fermo nel 2028 e le email finiscono in una casella finta.
 */
class PromemoriaTest extends ProvaApi {

    @Autowired
    AmbienteDiProva.CasellaFinta casella;

    @Test
    void iPromemoriaPartonoUnaVoltaPerScadenzaENelleFinestre() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2028-03-01T09:00");
        String corso = creaId(coord, "/api/corsi", "{\"impiantoId\":\"00000000-0000-0000-0000-0000000000b1\",\"nome\":\"Corso promemoria\",\"tipo\":\"ALTRO\"}");

        String persona = creaId(segr, "/api/clienti", "{\"nome\":\"Nora\",\"cognome\":\"Promemoria\",\"dataNascita\":\"2018-02-02\"}");
        String email = "famiglia.nora@esempio.it";
        assertThat(segr.put("/api/clienti/" + persona + "/contatti", "{\"email\":\"non-valida\"}").statusCode()).isEqualTo(400);
        assertThat(segr.put("/api/clienti/" + persona + "/contatti", "{\"email\":\"" + email + "\",\"telefono\":\"333 1234567\"}").statusCode()).isEqualTo(200);
        creaId(segr, "/api/clienti/" + persona + "/abbonamenti",
            "{\"tipo\":\"CORSO\",\"corsoId\":\"" + corso + "\",\"volteASettimana\":2,\"dal\":\"2027-09-01\",\"al\":\"2028-06-30\"}");
        creaId(segr, "/api/clienti/" + persona + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"scadenza\":\"2028-03-20\"}");
        // niente tesseramento 2027/28: abbonamento e certificato in ordine, ma il tornello darebbe rosso

        String senza = creaId(segr, "/api/clienti", "{\"nome\":\"Ugo\",\"cognome\":\"Senzaemail\",\"dataNascita\":\"2017-01-01\"}");
        creaId(segr, "/api/clienti/" + senza + "/abbonamenti",
            "{\"tipo\":\"CORSO\",\"corsoId\":\"" + corso + "\",\"volteASettimana\":1,\"dal\":\"2027-09-01\",\"al\":\"2028-06-30\"}");
        creaId(segr, "/api/clienti/" + senza + "/tesseramenti", "{}");
        creaId(segr, "/api/clienti/" + senza + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"scadenza\":\"2028-03-10\"}");

        // la pagina delle scadenze
        var sc = segr.get("/api/scadenze?entro=30").body();
        assertThat(sc).contains("Nora").contains("\"tipo\":\"CERTIFICATO\"").contains("\"giorni\":19").contains("\"tipo\":\"TESSERAMENTO_MANCANTE\"")
            .contains("\"postaConfigurata\":true").contains(email);
        assertThat(come("staff@demo.leone").get("/api/scadenze").statusCode()).isEqualTo(403);

        // primo giro: certificato (finestra dei 30 giorni) e tesseramento mancante
        assertThat(segr.post("/api/promemoria/esegui", "{}").statusCode()).isEqualTo(200);
        var prime = casella.per(email);
        assertThat(prime).hasSize(2);
        var cert = prime.stream().filter(m -> m.getSubject().contains("certificato")).findFirst().orElseThrow();
        assertThat(cert.getSubject()).isEqualTo("Il certificato medico di Nora scade il 20/03/2028");
        assertThat(cert.getText()).contains("Nora Promemoria").contains("tra 19 giorni").contains("Leone XIII Sport").doesNotContain("{");
        assertThat(prime.stream().anyMatch(m -> m.getSubject().equals("Manca il tesseramento 2027/28 di Nora"))).isTrue();

        // stesso giorno: niente doppioni
        segr.post("/api/promemoria/esegui", "{}");
        assertThat(casella.per(email)).hasSize(2);

        // a 7 giorni: il secondo promemoria del certificato; il tesseramento mancante si ripete (ogni 7 giorni)
        orologio.alle("2028-03-13T09:00");
        segr.post("/api/promemoria/esegui", "{}");
        assertThat(casella.per(email)).hasSize(4);
        assertThat(casella.per(email).stream().anyMatch(m -> m.getSubject().startsWith("Promemoria: il certificato medico di Nora"))).isTrue();

        // pagato il tesseramento: non arriva più; scaduto il certificato: nessun «in scadenza»
        creaId(segr, "/api/clienti/" + persona + "/tesseramenti", "{}");
        orologio.alle("2028-03-25T09:00");
        segr.post("/api/promemoria/esegui", "{}");
        assertThat(casella.per(email)).hasSize(4);

        // chi non ha l'email: registrato «senza email», si vede nel registro
        assertThat(segr.get("/api/clienti/" + senza).body()).contains("SENZA_EMAIL").contains("Il certificato medico di Ugo scade il 10/03/2028");
        assertThat(segr.get("/api/promemoria").body()).contains("SENZA_EMAIL");

        // a mano dalla pagina delle scadenze, con il testo modificato
        @SuppressWarnings("unchecked")
        var regole = (List<Map<String, Object>>) json(segr.get("/api/promemoria")).get("regole");
        var settegiorni = regole.stream().filter(r -> "CERTIFICATO".equals(r.get("tipo")) && ((Number) r.get("giorni")).intValue() == 7).findFirst().orElseThrow();
        assertThat(segr.put("/api/promemoria/" + settegiorni.get("id"),
            "{\"giorni\":7,\"attivo\":true,\"oggetto\":\"Certificato di {nome}: scade il {scadenza}\",\"testo\":\"Ciao {nome}, mancano {giorni} giorni. {societa}\"}").statusCode())
            .isEqualTo(200);
        String voce = (String) ((Map<?, ?>) ((List<?>) json(segr.get("/api/scadenze?entro=60")).get("certificati")).stream()
            .filter(v -> "Nora".equals(((Map<?, ?>) v).get("nome"))).findFirst().orElseThrow()).get("riferimento");
        var manuale = segr.post("/api/scadenze/promemoria", "{\"personaId\":\"" + persona + "\",\"tipo\":\"CERTIFICATO\",\"riferimento\":\"" + voce + "\"}");
        assertThat(manuale.statusCode()).as(manuale.body()).isEqualTo(200);
        assertThat(json(manuale).get("stato")).isEqualTo("INVIATA");
        assertThat(casella.per(email).getLast().getSubject()).isEqualTo("Certificato di Nora: scade il 20/03/2028");
        assertThat(segr.get("/api/clienti/" + persona).body()).contains("Certificato di Nora").contains("\"telefono\":\"333 1234567\"");
    }

    @Test
    void leRegoleDeiPromemoriaSiCreanoModificanoEdEliminano() throws Exception {
        var segr = come("segreteria@demo.leone");
        assertThat(come("staff@demo.leone").get("/api/promemoria").statusCode()).isEqualTo(403);
        assertThat(segr.post("/api/promemoria", "{}").statusCode()).isEqualTo(400);
        // una regola nuova nasce spenta, con un testo da completare
        var nuova = crea(segr, "/api/promemoria", "{\"tipo\":\"TESSERAMENTO_MANCANTE\"}");
        assertThat(nuova).containsEntry("attivo", false).containsEntry("giorni", 7).containsEntry("maxInvii", 3);
        String id = (String) nuova.get("id");
        var pagina = json(segr.get("/api/promemoria"));
        assertThat(pagina).containsEntry("postaConfigurata", true).containsEntry("orario", "spento"); // nei test il giro non parte da solo
        assertThat(pagina.get("regole").toString()).contains(id);

        String regola = "/api/promemoria/" + id;
        assertThat(segr.put(regola, "{\"giorni\":400,\"maxInvii\":3,\"attivo\":false,\"oggetto\":\"Tessera\",\"testo\":\"Testo\"}").statusCode()).isEqualTo(400);
        assertThat(segr.put(regola, "{\"giorni\":0,\"maxInvii\":3,\"attivo\":false,\"oggetto\":\"Tessera\",\"testo\":\"Testo\"}").statusCode()).isEqualTo(400);
        assertThat(segr.put(regola, "{\"giorni\":5,\"maxInvii\":21,\"attivo\":false,\"oggetto\":\"Tessera\",\"testo\":\"Testo\"}").statusCode()).isEqualTo(400);
        assertThat(segr.put(regola, "{\"giorni\":5,\"maxInvii\":2,\"attivo\":false,\"oggetto\":\" \",\"testo\":\"Testo\"}").statusCode()).isEqualTo(400);
        var modificata = json(segr.put(regola, "{\"giorni\":5,\"maxInvii\":2,\"attivo\":false,\"oggetto\":\" Tessera di {nome} \",\"testo\":\"Manca la tessera.\"}"));
        assertThat(modificata).containsEntry("giorni", 5).containsEntry("maxInvii", 2).containsEntry("oggetto", "Tessera di {nome}");

        assertThat(segr.delete(regola).statusCode()).isEqualTo(204);
        assertThat(segr.delete(regola).statusCode()).isEqualTo(404);
        assertThat(segr.put(regola, "{\"giorni\":5,\"maxInvii\":2,\"attivo\":false,\"oggetto\":\"x\",\"testo\":\"y\"}").statusCode()).isEqualTo(404);
    }

    @Test
    void ilTipoSiAccendeESiSpegneConUnaChiamataSola() throws Exception {
        var segr = come("segreteria@demo.leone");
        assertThat(come("staff@demo.leone").put("/api/promemoria/tipi/CERTIFICATO", "{\"attivo\":false}").statusCode()).isEqualTo(403);
        assertThat(segr.put("/api/promemoria/tipi/FRIGO", "{\"attivo\":false}").statusCode()).isEqualTo(400);
        assertThat(segr.put("/api/promemoria/tipi/CERTIFICATO", "{}").statusCode()).isEqualTo(400);

        var prima = elenco(json(segr.get("/api/promemoria")).get("regole"));
        long certificati = prima.stream().filter(r -> "CERTIFICATO".equals(r.get("tipo"))).count();
        assertThat(certificati).isGreaterThan(1);

        var pagamenti = prima.stream().filter(x -> "PAGAMENTO".equals(x.get("tipo"))).toList();
        assertThat(pagamenti).hasSize(1);
        var p = pagamenti.get(0);

        try {
            // spegne tutte le regole del tipo (e solo quelle); giorni e testi restano; risponde con tutte le regole, nello stesso ordine
            var r = segr.put("/api/promemoria/tipi/CERTIFICATO", "{\"attivo\":false}");
            assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
            var dopo = elenco(lista(r));
            assertThat(dopo).hasSameSizeAs(prima);
            for (int i = 0; i < prima.size(); i++) {
                var a = prima.get(i);
                var b = dopo.get(i);
                assertThat(b.get("id")).isEqualTo(a.get("id"));
                assertThat(b.get("giorni")).isEqualTo(a.get("giorni"));
                assertThat(b.get("oggetto")).isEqualTo(a.get("oggetto"));
                assertThat(b.get("testo")).isEqualTo(a.get("testo"));
                assertThat(b.get("attivo")).isEqualTo("CERTIFICATO".equals(a.get("tipo")) ? Boolean.FALSE : a.get("attivo"));
            }
            assertThat(elenco(json(segr.get("/api/promemoria")).get("regole"))).isEqualTo(dopo);

            // e di nuovo accese
            var accese = elenco(lista(segr.put("/api/promemoria/tipi/CERTIFICATO", "{\"attivo\":true}")));
            assertThat(accese.stream().filter(x -> "CERTIFICATO".equals(x.get("tipo"))).map(x -> x.get("attivo"))).hasSize((int) certificati).containsOnly(true);

            // un tipo senza regole: 404 (si toglie l'unica regola dei pagamenti e poi si rimette com'era)
            assertThat(segr.delete("/api/promemoria/" + p.get("id")).statusCode()).isEqualTo(204);
            var nonTrovato = segr.put("/api/promemoria/tipi/PAGAMENTO", "{\"attivo\":true}");
            assertThat(nonTrovato.statusCode()).isEqualTo(404);
            assertThat(nonTrovato.body()).contains("Nessun promemoria di questo tipo.");
        } finally {
            // com'era prima, anche se il test è fallito a metà: certificati come erano e la regola dei pagamenti rimessa
            for (var x : prima) {
                if ("CERTIFICATO".equals(x.get("tipo"))) assertThat(segr.put("/api/promemoria/" + x.get("id"), corpoRegola(x)).statusCode()).isEqualTo(200);
            }
            boolean pagamentiPresenti = elenco(json(segr.get("/api/promemoria")).get("regole")).stream().anyMatch(x -> "PAGAMENTO".equals(x.get("tipo")));
            if (!pagamentiPresenti) {
                String nuova = creaId(segr, "/api/promemoria", "{\"tipo\":\"PAGAMENTO\"}");
                assertThat(segr.put("/api/promemoria/" + nuova, corpoRegola(p)).statusCode()).isEqualTo(200);
            }
        }
    }

    /** Il permesso «Promemoria email»: chi ha «Clienti» legge, ma cambiare e mandare chiede il permesso nuovo. */
    @Test
    void ilPermessoPromemoriaServePerCambiareEMandare() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        // chi ha «Clienti» vede le ultime email (la demo ne ha già nel registro)
        assertThat(elenco(json(segr.get("/api/promemoria")).get("ultimeEmail"))).isNotEmpty();
        assertThat(elenco(json(admin.get("/api/promemoria")).get("ultimeEmail"))).isNotEmpty();
        // la migrazione lo ha dato a chi aveva «Clienti»: segreteria e coordinatori
        assertThat(segr.get("/api/me").body()).contains("\"PROMEMORIA\"");
        assertThat(come("coordinatore@demo.leone").get("/api/me").body()).contains("\"PROMEMORIA\"");
        assertThat(json(segr.get("/api/promemoria"))).containsEntry("modificabile", true);
        assertThat(json(admin.get("/api/promemoria"))).containsEntry("modificabile", true);
        assertThat(elenco(json(admin.get("/api/ruoli")).get("permessi")).stream().filter(x -> "PROMEMORIA".equals(x.get("codice"))).findFirst().orElseThrow())
            .containsEntry("gruppo", "Clienti e accessi").containsEntry("nome", "Promemoria email").containsEntry("potere", true)
            .containsEntry("descrizione", "Cambiare testi e giorni dei promemoria e mandare quelli di oggi");

        // un ruolo con «Clienti» ma senza «Promemoria email»: legge (200, non modificabile), non cambia e non manda (403)
        String codice = (String) crea(admin, "/api/ruoli", "{\"nome\":\"Solo clienti " + java.util.UUID.randomUUID().toString().substring(0, 6) + "\"}").get("codice");
        assertThat(admin.put("/api/ruoli/" + codice, "{\"nome\":\"Solo clienti\",\"permessi\":[\"TURNI\",\"CLIENTI\"]}").statusCode()).isEqualTo(204);
        String assegnazione = creaId(admin, "/api/ruoli/" + codice + "/assegnazioni", "{\"accountId\":\"00000000-0000-0000-0000-000000000205\"}");
        try {
            var marta = come("marta@demo.leone");
            var pagina = marta.get("/api/promemoria");
            assertThat(pagina.statusCode()).isEqualTo(200);
            assertThat(json(pagina)).containsEntry("modificabile", false);
            assertThat(marta.get("/api/scadenze").statusCode()).isEqualTo(200);
            assertThat(marta.post("/api/promemoria", "{\"tipo\":\"TESSERAMENTO_MANCANTE\"}").statusCode()).isEqualTo(403);
            assertThat(marta.put("/api/promemoria/" + UUID_QUALSIASI,
                "{\"giorni\":7,\"maxInvii\":3,\"attivo\":false,\"oggetto\":\"Prova\",\"testo\":\"Prova\"}").statusCode()).isEqualTo(403);
            assertThat(marta.put("/api/promemoria/tipi/CERTIFICATO", "{\"attivo\":false}").statusCode()).isEqualTo(403);
            assertThat(marta.delete("/api/promemoria/" + UUID_QUALSIASI).statusCode()).isEqualTo(403);
            assertThat(marta.post("/api/promemoria/esegui", "{}").statusCode()).isEqualTo(403);

            // dato il permesso vale subito (qui con richieste che non fanno niente: un tipo che non c'è, 400)
            assertThat(admin.put("/api/ruoli/" + codice, "{\"nome\":\"Solo clienti\",\"permessi\":[\"TURNI\",\"CLIENTI\",\"PROMEMORIA\"]}").statusCode()).isEqualTo(204);
            assertThat(json(marta.get("/api/promemoria"))).containsEntry("modificabile", true);
            assertThat(marta.put("/api/promemoria/tipi/FRIGO", "{\"attivo\":false}").statusCode()).isEqualTo(400);
            assertThat(marta.post("/api/promemoria", "{}").statusCode()).isEqualTo(400);
        } finally {
            assertThat(admin.delete("/api/assegnazioni/" + assegnazione).statusCode()).isEqualTo(204);
            assertThat(admin.delete("/api/ruoli/" + codice).statusCode()).isEqualTo(204);
        }
        // solo «Promemoria email», senza «Clienti»: la pagina si legge (e si può modificare), le scadenze no
        String solo = (String) crea(admin, "/api/ruoli", "{\"nome\":\"Solo promemoria\"}").get("codice");
        assertThat(admin.put("/api/ruoli/" + solo, "{\"nome\":\"Solo promemoria\",\"permessi\":[\"PROMEMORIA\"]}").statusCode()).isEqualTo(204);
        String a2 = creaId(admin, "/api/ruoli/" + solo + "/assegnazioni", "{\"accountId\":\"00000000-0000-0000-0000-000000000205\"}");
        try {
            var marta = come("marta@demo.leone");
            var soloPagina = json(marta.get("/api/promemoria"));
            assertThat(soloPagina).containsEntry("modificabile", true);
            // senza «Clienti» le ultime email non arrivano proprio (lista vuota, non assente)
            assertThat(soloPagina).containsEntry("ultimeEmail", List.of());
            assertThat(marta.put("/api/promemoria/tipi/FRIGO", "{\"attivo\":false}").statusCode()).isEqualTo(400);
            assertThat(marta.get("/api/scadenze").statusCode()).isEqualTo(403);
        } finally {
            assertThat(admin.delete("/api/assegnazioni/" + a2).statusCode()).isEqualTo(204);
            assertThat(admin.delete("/api/ruoli/" + solo).statusCode()).isEqualTo(204);
        }
        // senza il permesso nemmeno si legge: serve «Clienti»
        assertThat(come("staff@demo.leone").get("/api/promemoria").statusCode()).isEqualTo(403);
    }

    @Test
    void scadenzeConLimiteEInvioBatchInUnaSolaRichiesta() throws Exception {
        var segr = come("segreteria@demo.leone");
        String tag = sfx();
        String pConEmail = creaId(segr, "/api/clienti", js(m("nome", "BatchOk" + tag, "cognome", "Prova", "dataNascita", "2015-01-01")));
        String pSenzaEmail = creaId(segr, "/api/clienti", js(m("nome", "BatchNo" + tag, "cognome", "Prova", "dataNascita", "2015-01-02")));
        String email = "batch." + tag + "@example.org";
        assertThat(segr.put("/api/clienti/" + pConEmail + "/contatti", js(m("email", email))).statusCode()).isEqualTo(200);
        for (String p : List.of(pConEmail, pSenzaEmail)) {
            creaId(segr, "/api/clienti/" + p + "/abbonamenti", js(m("tipo", "CARNET", "ingressi", 10, "dal", "2029-01-01", "al", "2029-12-31", "importo", 0)));
            creaId(segr, "/api/clienti/" + p + "/certificati", js(m("tipo", "NON_AGONISTICO", "rilasciatoIl", "2028-04-01", "scadenza", "2029-04-10")));
        }

        orologio.alle("2029-04-01T09:00");
        var limitate = ok(segr.get("/api/scadenze?entro=30&limite=2"));
        int totLim = elenco(limitate.get("certificati")).size() + elenco(limitate.get("abbonamenti")).size()
            + elenco(limitate.get("tesseramento")).size() + elenco(limitate.get("pagamenti")).size();
        assertThat(totLim).isLessThanOrEqualTo(2);

        var cert = elenco(ok(segr.get("/api/scadenze?entro=30")).get("certificati"));
        var vOk = cert.stream().filter(v -> pConEmail.equals(v.get("personaId"))).findFirst().orElseThrow();
        var vNo = cert.stream().filter(v -> pSenzaEmail.equals(v.get("personaId"))).findFirst().orElseThrow();

        // lista vuota -> 400; senza permesso -> 403
        assertThat(segr.post("/api/scadenze/promemoria/batch", "[]").statusCode()).isEqualTo(400);
        assert403(come("staff@demo.leone").post("/api/scadenze/promemoria/batch", "[]"));

        // invio batch: 1 con email, 1 duplicata (ignorata), 1 senza email, 1 inesistente (fallita)
        var corpo = List.of(
            m("personaId", pConEmail, "tipo", vOk.get("tipo"), "riferimento", vOk.get("riferimento")),
            m("personaId", pConEmail, "tipo", vOk.get("tipo"), "riferimento", vOk.get("riferimento")),
            m("personaId", pSenzaEmail, "tipo", vNo.get("tipo"), "riferimento", vNo.get("riferimento")),
            m("personaId", UUID_QUALSIASI, "tipo", "CERTIFICATO", "riferimento", "inesistente"));
        var res = ok(segr.post("/api/scadenze/promemoria/batch", js(corpo)));
        assertThat(res).containsEntry("inviati", 1).containsEntry("registrati", 0).containsEntry("senzaEmail", 1).containsEntry("falliti", 1);
        assertThat(casella.per(email)).hasSize(1);
    }

    private static final String UUID_QUALSIASI = "00000000-0000-0000-0000-00000000dead";

    private static String corpoRegola(Map<String, Object> x) {
        return "{\"giorni\":" + x.get("giorni") + ",\"maxInvii\":" + x.get("maxInvii") + ",\"attivo\":" + x.get("attivo")
            + ",\"oggetto\":" + testoJson((String) x.get("oggetto")) + ",\"testo\":" + testoJson((String) x.get("testo")) + "}";
    }

    private static String testoJson(String t) {
        return "\"" + t.replace("\\", "\\\\").replace("\"", "\\\"").replace("\r", "\\r").replace("\n", "\\n") + "\"";
    }
}
