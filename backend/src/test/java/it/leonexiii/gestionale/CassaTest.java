package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;

/**
 * Cassa (ADR 0018, parte 11): apertura per turno con il fondo riportato, contanti attesi, spese, chiusura con la
 * differenza, un pagamento annullato dopo non cambia la chiusura fatta, riapertura; casse per postazione con il fondo
 * fisso e la chiusura a fine giornata, versamenti, fondo da contare a ogni apertura; i controlli (conta alla cieca,
 * tolleranza, riscontro con il POS, controllo del responsabile, avviso, cassaforte e banca).
 * In ordine e con le date che crescono (maggio, giugno, luglio 2030): una sessione conta dalla chiusura prima.
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class CassaTest extends ProvaApi {

    @org.springframework.beans.factory.annotation.Autowired
    org.springframework.jdbc.core.JdbcTemplate db;

    private String persona(ClientApi segr, String nome) throws Exception {
        return creaId(segr, "/api/clienti", "{\"nome\":\"" + nome + "\",\"cognome\":\"Cassieri\",\"dataNascita\":\"1985-02-03\"}");
    }

    /** Un addebito pagato subito con un metodo solo; restituisce l'id del pagamento. */
    private String paga(ClientApi segr, String persona, String metodo, double importo) throws Exception {
        String addebito = creaId(segr, "/api/pagamenti/addebiti", "{\"personaId\":\"" + persona + "\",\"descrizione\":\"Ingresso\",\"importo\":" + importo
            + ",\"scadenza\":\"2030-12-31\"}");
        var r = crea(segr, "/api/pagamenti", "{\"paganteId\":\"" + persona + "\",\"addebiti\":[\"" + addebito + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(segr, metodo) + "\",\"importo\":" + importo + "}]}");
        return (String) r.get("id");
    }

    private static Map<String, Object> stato(ClientApi c, String cassaId) throws Exception {
        return elenco(json(c.get("/api/cassa")).get("stati")).stream().filter(s -> cassaId.equals(mappa(s.get("cassa")).get("id"))).findFirst().orElseThrow();
    }

    private static Map<String, Object> conti(Map<String, Object> stato) {
        return mappa(mappa(stato.get("corrente")).get("conti"));
    }

    private static double num(Object o) {
        return ((Number) o).doubleValue();
    }

    /**
     * Chiude quello che c'è da chiudere (con i contati uguali agli attesi), così la prova parte da adesso: la sessione
     * conta dalla chiusura prima, e i dati demo e le altre prove hanno pagamenti in altre date.
     */
    private static void azzera(ClientApi c, String cassa) throws Exception {
        // il confronto mostra gli attesi anche con la conta alla cieca
        var esito = c.post("/api/cassa/casse/" + cassa + "/confronta", "{\"contati\":0}");
        assertThat(esito.statusCode()).as(esito.body()).isEqualTo(200);
        double attesi = num(mappa(mappa(json(esito).get("sessione")).get("conti")).get("attesi"));
        var r = c.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + attesi + ",\"lasciato\":" + Math.min(100, attesi) + "}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
    }

    @Test
    @Order(1)
    void unTurnoConIlFondoRiportato() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var staff = come("staff@demo.leone");
        orologio.alle("2030-05-06T08:00");
        // qui gli attesi si vedono sempre (la conta alla cieca ha la sua prova)
        assertThat(come("admin@demo.leone").put("/api/cassa/impostazioni",
            "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\",\"cieca\":false}").statusCode()).isEqualTo(200);
        var pagina = json(segr.get("/api/cassa"));
        assertThat(mappa(pagina.get("impostazioni"))).containsEntry("casse", "UNICA").containsEntry("fondo", "RIPORTATO").containsEntry("chiusura", "TURNO");
        String cassa = (String) elenco(pagina.get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
        orologio.alle("2030-05-06T07:00");
        azzera(segr, cassa);
        orologio.alle("2030-05-06T08:00");
        double fondo = num(stato(segr, cassa).get("fondoProposto"));
        assertThat(staff.get("/api/cassa").statusCode()).isEqualTo(403);
        assertThat(staff.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(403);

        // apertura: il fondo è quello lasciato alla chiusura prima
        var aperta = segr.post("/api/cassa/casse/" + cassa + "/apri", "{}");
        assertThat(aperta.statusCode()).as(aperta.body()).isEqualTo(200);
        assertThat(json(aperta)).containsEntry("esplicita", true).containsEntry("apertaDa", "Anna Villa");
        assertThat(num(json(aperta).get("fondo"))).isEqualTo(fondo);
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(409);

        // due pagamenti (uno in contanti) e una spesa pagata con la cassa
        String anna = persona(segr, "Anna");
        orologio.alle("2030-05-06T09:00");
        String contanti = paga(segr, anna, "Contanti", 50);
        orologio.alle("2030-05-06T09:10");
        paga(segr, anna, "Bancomat", 30);
        orologio.alle("2030-05-06T10:00");
        var spesa = segr.post("/api/cassa/casse/" + cassa + "/movimenti", "{\"tipo\":\"SPESA\",\"importo\":5,\"descrizione\":\"Cancelleria\"}");
        assertThat(spesa.statusCode()).as(spesa.body()).isEqualTo(200);
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/movimenti", "{\"tipo\":\"REGALO\",\"importo\":5}").statusCode()).isEqualTo(400);

        var s = stato(segr, cassa);
        assertThat(s).containsEntry("aperta", true);
        var c = conti(s);
        assertThat(num(c.get("entrati"))).isEqualTo(50);
        assertThat(num(c.get("spese"))).isEqualTo(5);
        assertThat(num(c.get("attesi"))).isEqualTo(fondo + 45);
        assertThat(c).containsEntry("pagamenti", 2);
        assertThat(elenco(c.get("perMetodo"))).extracting(m -> m.get("metodo")).containsExactlyInAnyOrder("Contanti", "Bancomat");
        assertThat(elenco(mappa(s.get("corrente")).get("contanti"))).hasSize(1).first().satisfies(v -> assertThat(v).containsEntry("chi", "Anna Cassieri"));
        assertThat(elenco(mappa(s.get("corrente")).get("movimenti"))).extracting(m -> m.get("descrizione")).containsExactly("Cancelleria");

        // chiusura: se nel frattempo è cambiato qualcosa non si chiude; poi mancano 2 €
        orologio.alle("2030-05-06T12:00");
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":10,\"attesiVisti\":1}").statusCode()).isEqualTo(409);
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":10,\"lasciato\":11}").statusCode()).isEqualTo(400);
        var chiusa = segr.post("/api/cassa/casse/" + cassa + "/chiudi",
            "{\"contati\":" + (fondo + 43) + ",\"lasciato\":40,\"note\":\"Forse un resto sbagliato\",\"attesiVisti\":" + (fondo + 45) + "}");
        assertThat(chiusa.statusCode()).as(chiusa.body()).isEqualTo(200);
        var ch = json(chiusa);
        assertThat(num(ch.get("differenza"))).isEqualTo(-2);
        assertThat(num(ch.get("lasciato"))).isEqualTo(40);
        assertThat(num(ch.get("versato"))).isEqualTo(fondo + 3);
        assertThat(ch).containsEntry("chiusaDa", "Anna Villa").containsEntry("note", "Forse un resto sbagliato");
        String sessione = (String) ch.get("id");

        // a cassa chiusa: il pagamento va nella sessione dopo, che parte dal fondo lasciato
        orologio.alle("2030-05-06T13:00");
        paga(segr, anna, "Contanti", 20);
        s = stato(segr, cassa);
        assertThat(s).containsEntry("aperta", false);
        assertThat(num(s.get("fondoProposto"))).isEqualTo(40);
        assertThat(num(conti(s).get("entrati"))).isEqualTo(20);
        assertThat(mappa(s.get("ultimaChiusa"))).containsEntry("id", sessione);

        // annullare dopo un pagamento non cambia la chiusura fatta
        assertThat(coord.post("/api/pagamenti/" + contanti + "/annulla", annullo(coord, "PAGAMENTO")).statusCode()).isEqualTo(204);
        List<Map<String, Object>> storico = elenco(lista(segr.get("/api/cassa/sessioni?da=2030-05-06")));
        assertThat(storico).hasSize(2); // con quella delle 7 (azzera), la più recente per prima
        assertThat(storico.getFirst()).containsEntry("id", sessione);
        assertThat(num(mappa(storico.getFirst().get("conti")).get("entrati"))).isEqualTo(50);
        var pdf = segr.scarica("/api/cassa/sessioni/" + sessione + "/pdf");
        assertThat(pdf.statusCode()).isEqualTo(200);
        assertThat(new String(pdf.body(), 0, 4)).isEqualTo("%PDF");

        // riaprire l'ultima chiusura: con il permesso «Annullare pagamenti» e il motivo
        assertThat(segr.post("/api/cassa/sessioni/" + sessione + "/riapri", "{\"motivo\":\"Contati male\"}").statusCode()).isEqualTo(403);
        assertThat(coord.post("/api/cassa/sessioni/" + sessione + "/riapri", "{}").statusCode()).isEqualTo(400);
        var riaperta = coord.post("/api/cassa/sessioni/" + sessione + "/riapri", "{\"motivo\":\"Contati male\"}");
        assertThat(riaperta.statusCode()).as(riaperta.body()).isEqualTo(200);
        assertThat((String) json(riaperta).get("note")).contains("Riaperta 06/05/2030 alle 13:00 da Paolo Galli: Contati male");
        assertThat(coord.post("/api/cassa/sessioni/" + sessione + "/riapri", "{\"motivo\":\"Ancora\"}").statusCode()).isEqualTo(409);
        // ora conta anche il pagamento delle 13; quello annullato dopo resta tra le entrate (con i 50 € restituiti, uscita di oggi): gli attesi non cambiano
        assertThat(num(conti(stato(segr, cassa)).get("entrati"))).isEqualTo(70);
        assertThat(num(conti(stato(segr, cassa)).get("usciti"))).isEqualTo(50);
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + (fondo + 15) + ",\"lasciato\":100}").statusCode()).isEqualTo(200);
        assertThat(num(json(segr.get("/api/cassa/sessioni/" + sessione)).get("differenza"))).isEqualTo(0);
    }

    @Test
    @Order(2)
    void unaCassaPerPostazioneConIlFondoFisso() throws Exception {
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        var admin = come("admin@demo.leone");
        orologio.alle("2030-06-03T08:00");
        String imp = "{\"casse\":\"PER_POSTAZIONE\",\"fondo\":\"FISSO\",\"importoFondo\":150,\"chiusura\":\"GIORNATA\",\"cieca\":false}";
        assertThat(staff.put("/api/cassa/impostazioni", imp).statusCode()).isEqualTo(403);
        assertThat(admin.put("/api/cassa/impostazioni", imp.replace("150", "-1")).statusCode()).isEqualTo(400);
        assertThat(admin.put("/api/cassa/impostazioni", imp).statusCode()).isEqualTo(200);
        String principale = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale")))
            .findFirst().orElseThrow().get("id");
        azzera(segr, principale);
        var seconda = admin.post("/api/cassa/casse", "{\"nome\":\"Segreteria 2\"}");
        assertThat(seconda.statusCode()).as(seconda.body()).isEqualTo(201);
        String due = (String) json(seconda).get("id");
        assertThat(admin.post("/api/cassa/casse", "{\"nome\":\"segreteria 2\"}").statusCode()).isEqualTo(409);

        // ogni computer dice la sua cassa; senza, il pagamento va nella principale
        var segr2 = come("segreteria@demo.leone").dallaCassa(due);
        String bruno = persona(segr, "Bruno");
        orologio.alle("2030-06-03T09:00");
        paga(segr2, bruno, "Contanti", 70);
        orologio.alle("2030-06-03T09:05");
        paga(segr, bruno, "Contanti", 25);
        assertThat(elenco(json(segr.get("/api/cassa")).get("stati"))).hasSize(2);
        assertThat(num(conti(stato(segr, principale)).get("entrati"))).isEqualTo(25);
        assertThat(num(conti(stato(segr, principale)).get("fondo"))).isEqualTo(150);
        assertThat(num(conti(stato(segr, due)).get("entrati"))).isEqualTo(70);

        // a fine giornata, senza averla aperta: un versamento durante il giorno, poi la chiusura che torna
        orologio.alle("2030-06-03T15:00");
        var versamento = segr2.post("/api/cassa/casse/" + due + "/movimenti", "{\"tipo\":\"VERSAMENTO\",\"importo\":50}");
        assertThat(json(versamento)).containsEntry("esplicita", false);
        orologio.alle("2030-06-03T19:00");
        var ch = json(segr2.post("/api/cassa/casse/" + due + "/chiudi", "{\"contati\":170}"));
        assertThat(num(ch.get("attesi"))).isEqualTo(170);
        assertThat(num(ch.get("differenza"))).isEqualTo(0);
        assertThat(num(ch.get("lasciato"))).isEqualTo(150);
        assertThat(num(ch.get("versato"))).isEqualTo(20);

        // con una cassa aperta non si torna a una cassa sola, e non la si spegne
        assertThat(segr.post("/api/cassa/casse/" + principale + "/movimenti", "{\"tipo\":\"AGGIUNTA\",\"importo\":10,\"descrizione\":\"Monete\"}").statusCode())
            .isEqualTo(200);
        assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"FISSO\",\"importoFondo\":150,\"chiusura\":\"GIORNATA\"}").statusCode())
            .isEqualTo(409);
        var principaleAperta = admin.put("/api/cassa/casse/" + principale, "{\"attiva\":false}");
        assertThat(principaleAperta.statusCode()).isEqualTo(400);
        assertThat(principaleAperta.body()).contains("La cassa principale non si spegne");
        assertThat(num(json(segr.post("/api/cassa/casse/" + principale + "/chiudi", "{\"contati\":185}")).get("differenza"))).isEqualTo(0);
        // la principale non si spegne nemmeno chiusa (prima se ne sceglie un'altra)
        assertThat(admin.put("/api/cassa/casse/" + principale, "{\"attiva\":false}").statusCode()).isEqualTo(400);

        // fondo da contare: prima si apre contando, e si vede se torna con quello lasciato
        assertThat(admin.put("/api/cassa/impostazioni", imp.replace("FISSO", "CONTATO")).statusCode()).isEqualTo(200);
        orologio.alle("2030-06-04T08:00");
        assertThat(segr2.post("/api/cassa/casse/" + due + "/chiudi", "{\"contati\":150}").statusCode()).isEqualTo(409);
        assertThat(segr2.post("/api/cassa/casse/" + due + "/apri", "{}").statusCode()).isEqualTo(400);
        var aperta = json(segr2.post("/api/cassa/casse/" + due + "/apri", "{\"fondo\":148}"));
        assertThat(num(aperta.get("fondo"))).isEqualTo(148);
        assertThat(num(aperta.get("fondoAtteso"))).isEqualTo(150);
        assertThat(segr2.post("/api/cassa/casse/" + due + "/chiudi", "{\"contati\":148,\"lasciato\":148}").statusCode()).isEqualTo(200);

        // si torna come prima (una cassa sola), e la seconda si spegne
        assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\"}").statusCode())
            .isEqualTo(200);
        assertThat(admin.put("/api/cassa/casse/" + due, "{\"attiva\":false}").statusCode()).isEqualTo(200);
        assertThat(elenco(json(segr.get("/api/cassa")).get("stati"))).hasSize(1);
    }

    @Test
    @Order(3)
    void iControlliDellaChiusura() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        orologio.alle("2030-07-01T07:00");
        assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\","
            + "\"cieca\":true,\"tolleranza\":5,\"controllo\":\"OLTRE\",\"spese\":false,\"banca\":false,\"oreAvviso\":2}").statusCode()).isEqualTo(200);
        assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\","
            + "\"controllo\":\"QUALCUNA\"}").statusCode()).isEqualTo(400);
        var pagina = json(segr.get("/api/cassa"));
        String cassa = (String) elenco(pagina.get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
        assertThat(elenco(pagina.get("daRiscontrare"))).extracting(m -> m.get("nome")).containsExactly("Bancomat");
        azzera(segr, cassa);
        double fondo = num(stato(segr, cassa).get("fondoProposto"));
        // il conto della cassaforte parte da quando si accende (la chiusura delle 7 non c'entra)
        orologio.alle("2030-07-01T07:30");
        assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\","
            + "\"banca\":true}").statusCode()).isEqualTo(200);

        // alla cieca: della cassa aperta si vedono il fondo e quanti pagamenti, non gli importi
        orologio.alle("2030-07-01T08:00");
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
        String eva = persona(segr, "Eva");
        orologio.alle("2030-07-01T09:00");
        paga(segr, eva, "Contanti", 60);
        orologio.alle("2030-07-01T09:10");
        paga(segr, eva, "Bancomat", 40);
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/movimenti", "{\"tipo\":\"SPESA\",\"importo\":3}").statusCode()).isEqualTo(400);
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/movimenti", "{\"tipo\":\"VERSAMENTO\",\"importo\":20}").statusCode()).isEqualTo(200);
        var s = stato(segr, cassa);
        var corrente = mappa(s.get("corrente"));
        assertThat(corrente).containsEntry("nascosti", true).containsEntry("contanti", null);
        assertThat(conti(s)).containsEntry("attesi", null).containsEntry("entrati", null).containsEntry("quanteEntrate", 1).containsEntry("pagamenti", 2);
        assertThat(s).containsEntry("apertaDaTroppo", false);

        // dopo 2 ore aperta: l'avviso
        orologio.alle("2030-07-01T11:00");
        assertThat(stato(segr, cassa)).containsEntry("apertaDaTroppo", true);
        assertThat(elenco(json(segr.get("/api/cassa/avvisi")).get("aperteDaTroppo"))).hasSize(1);

        // il confronto: mancano 12 € (oltre i 5 tollerati), il POS torna; resta il primo conteggio
        var esito = json(segr.post("/api/cassa/casse/" + cassa + "/confronta", "{\"contati\":" + (fondo + 28)
            + ",\"riscontri\":[{\"metodoId\":\"" + metodoPagamento(segr, "Bancomat") + "\",\"importo\":40}]}"));
        assertThat(num(esito.get("differenza"))).isEqualTo(-12);
        assertThat(esito).containsEntry("oltre", true).containsEntry("notaObbligatoria", true).containsEntry("daControllare", true);
        assertThat(num(mappa(mappa(esito.get("sessione")).get("conti")).get("attesi"))).isEqualTo(fondo + 40);
        assertThat(mappa(esito.get("sessione"))).containsEntry("nascosti", false);
        assertThat(elenco(esito.get("riscontri"))).singleElement().satisfies(r -> assertThat(num(r.get("differenza"))).isZero());

        // riconta: 2 € in meno, dentro la tolleranza; ma con un POS che non torna serve la nota
        String bancomat = metodoPagamento(segr, "Bancomat");
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + (fondo + 38) + ",\"lasciato\":100,"
            + "\"riscontri\":[{\"metodoId\":\"" + bancomat + "\",\"importo\":35}]}").statusCode()).isEqualTo(400);
        var ch = json(segr.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + (fondo + 38) + ",\"lasciato\":100,"
            + "\"riscontri\":[{\"metodoId\":\"" + bancomat + "\",\"importo\":40}]}"));
        assertThat(num(ch.get("primoConteggio"))).isEqualTo(fondo + 28);
        assertThat(num(ch.get("differenza"))).isEqualTo(-2);
        assertThat(ch).containsEntry("daControllare", false);
        assertThat(num(ch.get("perCassaforte"))).isEqualTo(fondo + 38 - 100 + 20);
        double primaInCassaforte = num(ch.get("perCassaforte"));

        // un'altra sessione che non torna: nota obbligatoria, poi da controllare
        orologio.alle("2030-07-01T15:00");
        paga(segr, eva, "Contanti", 50);
        orologio.alle("2030-07-01T19:00");
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":140,\"lasciato\":100}").statusCode()).isEqualTo(400);
        var seconda = json(segr.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":140,\"lasciato\":100,\"note\":\"Non trovo 10 euro\"}"));
        assertThat(seconda).containsEntry("daControllare", true);
        String id = (String) seconda.get("id");
        assertThat(json(segr.get("/api/cassa/avvisi")).get("daControllare")).isEqualTo(1);
        assertThat(segr.post("/api/cassa/sessioni/" + id + "/controlla", "{}").statusCode()).isEqualTo(403);
        var controllata = json(coord.post("/api/cassa/sessioni/" + id + "/controlla", "{\"nota\":\"Riconteggiato con Anna\"}"));
        assertThat(controllata).containsEntry("controllataDa", "Paolo Galli").containsEntry("notaControllo", "Riconteggiato con Anna");
        assertThat(coord.post("/api/cassa/sessioni/" + id + "/controlla", "{}").statusCode()).isEqualTo(409);
        assertThat(json(segr.get("/api/cassa/avvisi")).get("daControllare")).isEqualTo(0);

        // cassaforte e banca: le due chiusure, poi in banca; una chiusura in banca non si riapre
        var forte = json(segr.get("/api/cassa/cassaforte"));
        assertThat(num(forte.get("totale"))).isEqualTo(primaInCassaforte + 40);
        assertThat(elenco(forte.get("chiusure"))).hasSize(2);
        assertThat(segr.post("/api/cassa/versamenti", "{\"data\":\"2030-07-02\"}").statusCode()).isEqualTo(400);
        var versamento = segr.post("/api/cassa/versamenti", "{\"data\":\"2030-07-01\",\"distinta\":\"0042\"}");
        assertThat(versamento.statusCode()).as(versamento.body()).isEqualTo(201);
        assertThat(num(json(versamento).get("importo"))).isEqualTo(primaInCassaforte + 40);
        assertThat(num(json(segr.get("/api/cassa/cassaforte")).get("totale"))).isZero();
        assertThat(coord.post("/api/cassa/sessioni/" + id + "/riapri", "{\"motivo\":\"Prova\"}").statusCode()).isEqualTo(409);
        String vid = (String) json(versamento).get("id");
        assertThat(segr.post("/api/cassa/versamenti/" + vid + "/annulla", "{}").statusCode()).isEqualTo(403);
        assertThat(coord.post("/api/cassa/versamenti/" + vid + "/annulla", "{}").statusCode()).isEqualTo(200);
        assertThat(num(json(segr.get("/api/cassa/cassaforte")).get("totale"))).isEqualTo(primaInCassaforte + 40);
        var pdf = segr.scarica("/api/cassa/sessioni/" + id + "/pdf");
        assertThat(new String(pdf.body(), 0, 4)).isEqualTo("%PDF");

        // si torna alle scelte di base
        assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\","
            + "\"cieca\":true,\"tolleranza\":5,\"controllo\":\"OLTRE\",\"spese\":true,\"banca\":false,\"oreAvviso\":14}").statusCode()).isEqualTo(200);
        assertThat(segr.get("/api/cassa/cassaforte").statusCode()).isEqualTo(409);
    }

    @Test
    @Order(4)
    void unMetodoEliminatoLasciaLoStorico() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        orologio.alle("2030-09-02T07:00");
        assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\","
            + "\"cieca\":false,\"tolleranza\":5,\"controllo\":\"OLTRE\",\"spese\":true,\"banca\":false,\"oreAvviso\":14}").statusCode()).isEqualTo(200);
        String cassa = (String) elenco(json(segr.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
        azzera(segr, cassa);

        // un metodo da riscontrare con il POS e uno da incassare a mano
        String suffisso = java.util.UUID.randomUUID().toString().substring(0, 6);
        String pos = "App pagamenti " + suffisso, banca = "Bonifico veloce " + suffisso;
        String posId = creaId(admin, "/api/pagamenti/metodi", "{\"nome\":\"" + pos + "\",\"riscontro\":true}");
        String bancaId = creaId(admin, "/api/pagamenti/metodi", "{\"nome\":\"" + banca + "\",\"daIncassare\":true}");
        orologio.alle("2030-09-02T08:00");
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
        String anna = persona(segr, "Elisa");
        orologio.alle("2030-09-02T09:00");
        String pagPos = paga(segr, anna, pos, 30);
        orologio.alle("2030-09-02T09:10");
        paga(segr, anna, banca, 20);

        // un metodo rinominato a cassa aperta resta una riga sola nei totali della cassa, con il nome attuale
        String terzo = "Buono famiglia " + suffisso, terzoNuovo = "Buono famiglia due " + suffisso;
        String terzoId = creaId(admin, "/api/pagamenti/metodi", "{\"nome\":\"" + terzo + "\"}");
        orologio.alle("2030-09-02T09:20");
        paga(segr, anna, terzo, 5);
        assertThat(admin.put("/api/pagamenti/metodi/" + terzoId, "{\"nome\":\"" + terzoNuovo + "\"}").statusCode()).isEqualTo(200);
        orologio.alle("2030-09-02T09:25");
        paga(segr, anna, terzoNuovo, 5);
        var righeBuono = elenco(conti(stato(segr, cassa)).get("perMetodo")).stream().filter(m -> ((String) m.get("metodo")).startsWith("Buono famiglia")).toList();
        assertThat(righeBuono).hasSize(1);
        assertThat(righeBuono.getFirst()).containsEntry("metodo", terzoNuovo).containsEntry("metodoId", terzoId);
        assertThat(num(righeBuono.getFirst().get("entrate"))).isEqualTo(10);

        // con la cassa aperta, e con un bonifico da incassare, non si elimina (e il messaggio dice cosa fare)
        var inCassa = admin.delete("/api/pagamenti/metodi/" + posId);
        assertThat(inCassa.statusCode()).isEqualTo(409);
        assertThat((String) json(inCassa).get("detail")).startsWith("Non si può eliminare: «" + pos + "» è in una cassa non ancora chiusa («Segreteria»).\n").endsWith("Chiudi la cassa: poi potrai eliminarlo.");
        var daIncassare = admin.delete("/api/pagamenti/metodi/" + bancaId);
        assertThat(daIncassare.statusCode()).isEqualTo(409);
        assertThat(daIncassare.body()).contains("ha ancora 1 pagamento da incassare");
        var elencoMetodi = elenco(lista(admin.get("/api/pagamenti/metodi")));
        assertThat(elencoMetodi.stream().filter(m -> posId.equals(m.get("id"))).findFirst().orElseThrow()).containsEntry("eliminabile", false);

        // si chiude la cassa (il POS torna): il metodo del POS è libero, il bonifico aspetta ancora di essere incassato
        orologio.alle("2030-09-02T12:00");
        double attesi = num(mappa(mappa(json(segr.post("/api/cassa/casse/" + cassa + "/confronta", "{\"contati\":0}")).get("sessione")).get("conti")).get("attesi"));
        var chiusa = segr.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + attesi + ",\"lasciato\":" + Math.min(100, attesi)
            + ",\"riscontri\":[{\"metodoId\":\"" + posId + "\",\"importo\":30}]}");
        assertThat(chiusa.statusCode()).as(chiusa.body()).isEqualTo(200);
        String sessione = (String) json(chiusa).get("id");
        elencoMetodi = elenco(lista(admin.get("/api/pagamenti/metodi")));
        assertThat(elencoMetodi.stream().filter(m -> posId.equals(m.get("id"))).findFirst().orElseThrow()).containsEntry("eliminabile", true).containsEntry("motivoBlocco", null);
        assertThat(admin.delete("/api/pagamenti/metodi/" + bancaId).statusCode()).isEqualTo(409);
        String voceBonifico = (String) elenco(json(segr.get("/api/pagamenti/persone/" + anna)).get("pagamenti")).stream()
            .flatMap(p -> elenco(p.get("metodi")).stream()).filter(m -> bancaId.equals(m.get("metodoId"))).toList().getFirst().get("id");
        assertThat(segr.post("/api/pagamenti/metodi-usati/" + voceBonifico + "/incassa", "{}").statusCode()).isEqualTo(204);

        // tutto chiuso: si eliminano tutti e due, anche se sono stati usati
        assertThat(segr.delete("/api/pagamenti/metodi/" + posId).statusCode()).isEqualTo(403);
        assertThat(admin.delete("/api/pagamenti/metodi/" + posId).statusCode()).isEqualTo(204);
        assertThat(admin.delete("/api/pagamenti/metodi/" + bancaId).statusCode()).isEqualTo(204);
        assertThat(elenco(lista(admin.get("/api/pagamenti/metodi"))).stream().map(m -> m.get("nome"))).doesNotContain(pos, banca);

        // lo storico legge la copia: il conto della persona, gli incassi del giorno, la cassa chiusa e la ricevuta mostrano ancora nomi e totali
        var conto = json(segr.get("/api/pagamenti/persone/" + anna));
        var usati = elenco(conto.get("pagamenti")).stream().flatMap(p -> elenco(p.get("metodi")).stream()).toList();
        // il metodo rinominato mostra il nome di allora nei due pagamenti (prima e dopo la rinomina)
        assertThat(usati).extracting(m -> m.get("metodo")).containsExactlyInAnyOrder(pos, banca, terzo, terzoNuovo);
        assertThat(usati.stream().filter(m -> pos.equals(m.get("metodo")) || banca.equals(m.get("metodo")))).allSatisfy(m -> assertThat(m.get("metodoId")).isNull());
        assertThat(usati.stream().filter(m -> banca.equals(m.get("metodo"))).findFirst().orElseThrow()).containsEntry("daIncassare", true).containsEntry("importo", 20.0);
        assertThat(mappa(conto.get("totali"))).containsEntry("daIncassare", 0.0);
        var incassi = json(segr.get("/api/pagamenti/incassi?da=2030-09-02&a=2030-09-02"));
        var perMetodo = elenco(incassi.get("perMetodo"));
        assertThat(perMetodo.stream().filter(m -> pos.equals(m.get("metodo"))).findFirst().orElseThrow()).containsEntry("importo", 30.0);
        assertThat(perMetodo.stream().filter(m -> banca.equals(m.get("metodo"))).findFirst().orElseThrow()).containsEntry("importo", 20.0);
        assertThat(num(incassi.get("totale"))).isEqualTo(60.0);
        // due metodi eliminati nello stesso periodo sono due righe distinte (id vuoto, nome della copia)
        assertThat(perMetodo.stream().filter(m -> m.get("metodoId") == null).map(m -> m.get("metodo"))).containsExactlyInAnyOrder(pos, banca);
        var chiusaDopo = json(segr.get("/api/cassa/sessioni/" + sessione));
        assertThat(elenco(mappa(chiusaDopo.get("conti")).get("perMetodo"))).extracting(m -> m.get("metodo")).contains(pos, banca);
        assertThat(elenco(chiusaDopo.get("riscontri"))).extracting(r -> r.get("metodo")).contains(pos);
        assertThat(segr.scarica("/api/cassa/sessioni/" + sessione + "/pdf").statusCode()).isEqualTo(200);
        var ricevute = segr.post("/api/ricevute", "{\"pagamentoId\":\"" + pagPos + "\"}");
        assertThat(ricevute.statusCode()).as(ricevute.body()).isEqualTo(201);
        assertThat(mappa(lista(ricevute).getFirst())).containsEntry("metodi", pos);

        // si può annullare un pagamento vecchio fatto con un metodo che non c'è più; la chiusura fatta non cambia
        var annullato = coord.post("/api/pagamenti/" + pagPos + "/annulla", annullo(coord, "PAGAMENTO"));
        assertThat(annullato.statusCode()).as(annullato.body()).isEqualTo(204);
        assertThat(json(segr.get("/api/cassa/sessioni/" + sessione)).get("conti").toString()).contains(pos);
        assertThat(num(json(segr.get("/api/pagamenti/incassi?da=2030-09-02&a=2030-09-02")).get("totale"))).isEqualTo(30.0);

        // un pagamento a cassa chiusa, dopo l'ultima chiusura, aspetta la chiusura successiva: il metodo non si elimina finché non c'è
        orologio.alle("2030-09-02T13:00");
        paga(segr, anna, terzoNuovo, 3);
        var dopoChiusura = admin.delete("/api/pagamenti/metodi/" + terzoId);
        assertThat(dopoChiusura.statusCode()).isEqualTo(409);
        assertThat(dopoChiusura.body()).contains("cassa non ancora chiusa");
        orologio.alle("2030-09-02T13:30");
        azzera(segr, cassa);
        assertThat(admin.delete("/api/pagamenti/metodi/" + terzoId).statusCode()).isEqualTo(204);

        // si torna alle scelte di base
        assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\","
            + "\"cieca\":true,\"tolleranza\":5,\"controllo\":\"OLTRE\",\"spese\":true,\"banca\":false,\"oreAvviso\":14}").statusCode()).isEqualTo(200);
    }

    @Test
    @Order(5)
    void conLaCassaApertaUnMetodoNonEntraNeEsceDalCassetto() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        orologio.alle("2030-10-07T07:00");
        assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\","
            + "\"cieca\":false,\"tolleranza\":5,\"controllo\":\"OLTRE\",\"spese\":true,\"banca\":false,\"oreAvviso\":14}").statusCode()).isEqualTo(200);
        String cassa = (String) elenco(json(segr.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
        azzera(segr, cassa);

        String nome = "Gettone " + java.util.UUID.randomUUID().toString().substring(0, 6);
        String id = creaId(admin, "/api/pagamenti/metodi", "{\"nome\":\"" + nome + "\"}");
        String url = "/api/pagamenti/metodi/" + id;
        String corpo = "{\"nome\":\"" + nome + "\",\"contanti\":%s,\"daIncassare\":%s}";

        // cassa chiusa: si passa nel cassetto e si torna
        var dentro = admin.put(url, corpo.formatted(true, false));
        assertThat(dentro.statusCode()).as(dentro.body()).isEqualTo(200);
        assertThat(json(dentro)).containsEntry("contanti", true);
        assertThat(json(admin.put(url, corpo.formatted(false, false)))).containsEntry("contanti", false);

        // cassa aperta: il metodo non entra nel cassetto (409 col nome e cosa fare)…
        orologio.alle("2030-10-07T08:00");
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
        var no = admin.put(url, corpo.formatted(true, false));
        assertThat(no.statusCode()).isEqualTo(409);
        assertThat(json(no).get("detail")).isEqualTo("Non si può cambiare adesso: c'è una cassa aperta.\nChiudi la cassa: poi potrai spostare «" + nome + "» da o verso «Nel cassetto».");
        assertThat(elenco(lista(admin.get("/api/pagamenti/metodi"))).stream().filter(m -> id.equals(m.get("id"))).findFirst().orElseThrow()).containsEntry("contanti", false);

        // …ma nome, acceso/spento e «da incassare» ↔ «incassato subito» si cambiano lo stesso
        assertThat(json(admin.put(url, corpo.formatted(false, true)))).containsEntry("daIncassare", true).containsEntry("contanti", false);
        assertThat(json(admin.put(url, corpo.formatted(false, false)))).containsEntry("daIncassare", false);
        assertThat(json(admin.put(url, "{\"nome\":\"" + nome + " bis\",\"attivo\":false}"))).containsEntry("nome", nome + " bis").containsEntry("attivo", false);
        assertThat(json(admin.put(url, "{\"nome\":\"" + nome + "\",\"attivo\":true}"))).containsEntry("attivo", true);
        // da incassare con il cassetto in un colpo solo è sempre impossibile
        assertThat(admin.put(url, corpo.formatted(true, true)).statusCode()).isIn(400, 409);

        // un metodo che è già nel cassetto non ne esce a cassa aperta
        orologio.alle("2030-10-07T08:30");
        String contanti = metodoPagamento(admin, "Contanti");
        var esce = admin.put("/api/pagamenti/metodi/" + contanti, "{\"nome\":\"Contanti\",\"contanti\":false}");
        assertThat(esce.statusCode()).isEqualTo(409);
        assertThat(esce.body()).contains("«Contanti»").contains("Chiudi la cassa");
        // lo stesso valore (il foglio rimanda tutto com'è) non è un cambio
        assertThat(admin.put("/api/pagamenti/metodi/" + contanti, "{\"nome\":\"Contanti\",\"contanti\":true}").statusCode()).isEqualTo(200);

        // cassa chiusa: ora sì
        orologio.alle("2030-10-07T12:00");
        azzera(segr, cassa);
        var finalmente = admin.put(url, corpo.formatted(true, false));
        assertThat(finalmente.statusCode()).as(finalmente.body()).isEqualTo(200);
        assertThat(json(finalmente)).containsEntry("contanti", true);

        assertThat(admin.delete(url).statusCode()).isEqualTo(204);
        // si torna alle scelte di base
        assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\","
            + "\"cieca\":true,\"tolleranza\":5,\"controllo\":\"OLTRE\",\"spese\":true,\"banca\":false,\"oreAvviso\":14}").statusCode()).isEqualTo(200);
    }

    private static String corpoOrdine(List<String> ids) {
        return "{\"ids\":[" + String.join(",", ids.stream().map(i -> "\"" + i + "\"").toList()) + "]}";
    }

    private static List<String> idCasse(ClientApi c) throws Exception {
        return elenco(json(c.get("/api/cassa")).get("casse")).stream().map(x -> (String) x.get("id")).toList();
    }

    @Test
    @Order(6)
    void leCasseSiRiordinanoESiEliminanoSeNonSonoInCorso() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var anonimo = anonimo();
        orologio.alle("2030-07-01T08:00");
        String imp = "{\"casse\":\"PER_POSTAZIONE\",\"fondo\":\"FISSO\",\"importoFondo\":150,\"chiusura\":\"GIORNATA\",\"cieca\":false}";
        assertThat(admin.put("/api/cassa/impostazioni", imp).statusCode()).isEqualTo(200);
        String nomeUno = "Cassa uno " + java.util.UUID.randomUUID().toString().substring(0, 6);
        var uno = crea(admin, "/api/cassa/casse", "{\"nome\":\"" + nomeUno + "\"}");
        String nomeDue = "Cassa due " + java.util.UUID.randomUUID().toString().substring(0, 6);
        var due = crea(admin, "/api/cassa/casse", "{\"nome\":\"" + nomeDue + "\"}");
        assertThat(uno).containsEntry("eliminabile", true).containsEntry("motivoBlocco", null).containsEntry("sessioni", 0);
        List<String> prima = idCasse(admin);
        assertThat(prima).hasSizeGreaterThanOrEqualTo(3);

        // riordino: serve il permesso, e gli id di tutte le casse, ognuna una volta
        List<String> rovesciato = new java.util.ArrayList<>(prima);
        java.util.Collections.reverse(rovesciato);
        assertThat(segr.put("/api/cassa/casse/ordine", corpoOrdine(rovesciato)).statusCode()).isEqualTo(403);
        assertThat(anonimo.put("/api/cassa/casse/ordine", corpoOrdine(rovesciato)).statusCode()).isIn(401, 403);
        assertThat(admin.put("/api/cassa/casse/ordine", "{\"ids\":[]}").statusCode()).isEqualTo(400);
        var manca = admin.put("/api/cassa/casse/ordine", corpoOrdine(prima.subList(1, prima.size())));
        assertThat(manca.statusCode()).isEqualTo(400);
        assertThat(manca.body()).contains("L'elenco delle casse è cambiato");
        List<String> doppione = new java.util.ArrayList<>(prima);
        doppione.set(0, prima.get(1));
        var doppio = admin.put("/api/cassa/casse/ordine", corpoOrdine(doppione));
        assertThat(doppio.statusCode()).isEqualTo(400);
        assertThat(doppio.body()).contains("compare due volte");
        assertThat(idCasse(admin)).isEqualTo(prima);
        var r = admin.put("/api/cassa/casse/ordine", corpoOrdine(rovesciato));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        assertThat(lista(r).stream().map(x -> (String) mappa(x).get("id")).toList()).isEqualTo(rovesciato);
        assertThat(idCasse(segr)).isEqualTo(rovesciato);
        assertThat(admin.put("/api/cassa/casse/ordine", corpoOrdine(prima)).statusCode()).isEqualTo(200);
        assertThat(idCasse(admin)).isEqualTo(prima);

        // chi non gestisce le impostazioni non sa se una cassa si elimina, e non la elimina
        assertThat(elenco(json(segr.get("/api/cassa")).get("casse"))).allSatisfy(x -> {
            assertThat(x.get("eliminabile")).isNull();
            assertThat(x.get("motivoBlocco")).isNull();
            assertThat(x.get("sessioni")).isNull();
        });
        String urlUno = "/api/cassa/casse/" + uno.get("id");
        assertThat(segr.delete(urlUno).statusCode()).isEqualTo(403);
        assertThat(anonimo.delete(urlUno).statusCode()).isIn(401, 403);

        // la principale non si elimina
        var principale = elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(x -> Boolean.TRUE.equals(x.get("principale"))).findFirst().orElseThrow();
        assertThat(principale).containsEntry("eliminabile", false);
        var no = admin.delete("/api/cassa/casse/" + principale.get("id"));
        assertThat(no.statusCode()).isEqualTo(409);
        assertThat((String) json(no).get("detail")).isEqualTo(principale.get("motivoBlocco"))
            .isEqualTo("Non si può eliminare: «" + principale.get("nome") + "» è la cassa principale.\nPer eliminarla scegli prima un'altra cassa come principale.");

        // una cassa mai aperta si elimina; la seconda volta non c'è più
        assertThat(admin.delete(urlUno).statusCode()).isEqualTo(204);
        assertThat(idCasse(admin)).doesNotContain((String) uno.get("id"));
        assertThat(admin.delete(urlUno).statusCode()).isEqualTo(404);
        // il nome torna libero
        assertThat(admin.post("/api/cassa/casse", "{\"nome\":\"" + nomeUno + "\"}").statusCode()).isEqualTo(201);

        // una cassa aperta non si elimina: prima si chiude
        String idDue = (String) due.get("id");
        String urlDue = "/api/cassa/casse/" + idDue;
        assertThat(segr.post("/api/cassa/casse/" + idDue + "/apri", "{}").statusCode()).isEqualTo(200);
        var aperta = admin.delete(urlDue);
        assertThat(aperta.statusCode()).isEqualTo(409);
        String testoAperta = "Non si può eliminare: «" + nomeDue + "» è aperta.\nChiudila e poi potrai eliminarla: le sessioni chiuse restano nello storico con il suo nome.";
        assertThat((String) json(aperta).get("detail")).isEqualTo(testoAperta);
        var dtoAperta = elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(x -> idDue.equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(dtoAperta).containsEntry("eliminabile", false).containsEntry("motivoBlocco", testoAperta).containsEntry("sessioni", 0);
        var chiusuraDue = segr.post("/api/cassa/casse/" + idDue + "/chiudi", "{\"contati\":150,\"lasciato\":150}");
        assertThat(chiusuraDue.statusCode()).isEqualTo(200);
        String sessioneChiusa = (String) json(chiusuraDue).get("id");

        // chiusa e senza movimenti in sospeso, con una chiusura nello storico: si può eliminare (e il DTO dice quante sessioni restano)
        var chiusa = elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(x -> idDue.equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(chiusa).containsEntry("eliminabile", true).containsEntry("motivoBlocco", null).containsEntry("sessioni", 1);

        // una cassa spenta non si propone più: un computer che l'aveva scelta paga lo stesso, e il movimento nuovo va nella principale;
        // le sessioni già chiuse della cassa spenta non cambiano
        assertThat(admin.put(urlDue, "{\"attiva\":false}").statusCode()).isEqualTo(200);
        orologio.alle("2030-11-03T09:00"); // dopo le chiusure delle altre prove: la principale conta da lì
        String idPrincipale = (String) principale.get("id");
        double entratiPrima = num(conti(stato(admin, idPrincipale)).get("entrati"));
        var chiusaPrima = json(admin.get("/api/cassa/sessioni/" + sessioneChiusa));
        paga(come("segreteria@demo.leone").dallaCassa(idDue), persona(segr, "Spenta"), "Contanti", 12);
        assertThat(num(conti(stato(admin, idPrincipale)).get("entrati"))).isEqualTo(entratiPrima + 12);
        assertThat(json(admin.get("/api/cassa/sessioni/" + sessioneChiusa))).isEqualTo(chiusaPrima);

        // una cassa mai aperta ma con pagamenti non ancora in una chiusura non si elimina: prima si chiude
        String nomeTre = "Cassa tre " + java.util.UUID.randomUUID().toString().substring(0, 6);
        String idTre = (String) crea(admin, "/api/cassa/casse", "{\"nome\":\"" + nomeTre + "\"}").get("id");
        var segr3 = come("segreteria@demo.leone").dallaCassa(idTre);
        paga(segr3, persona(segr, "Tre"), "Contanti", 10);
        var conPagamento = admin.delete("/api/cassa/casse/" + idTre);
        assertThat(conPagamento.statusCode()).isEqualTo(409);
        String testoTre = "Non si può eliminare: «" + nomeTre + "» ha 1 pagamento non ancora in una chiusura.\n"
            + "Chiudila e poi potrai eliminarla: le sessioni chiuse restano nello storico con il suo nome.";
        assertThat((String) json(conPagamento).get("detail")).isEqualTo(testoTre);
        var tre = elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(x -> idTre.equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(tre).containsEntry("eliminabile", false).containsEntry("motivoBlocco", testoTre).containsEntry("sessioni", 0);
        // spenta non si può chiudere: il messaggio dice di riaccenderla prima
        assertThat(admin.put("/api/cassa/casse/" + idTre, "{\"attiva\":false}").statusCode()).isEqualTo(200);
        assertThat((String) json(admin.delete("/api/cassa/casse/" + idTre)).get("detail")).isEqualTo("Non si può eliminare: «" + nomeTre
            + "» ha 1 pagamento non ancora in una chiusura.\nRiaccendila, chiudila e poi potrai eliminarla: le sessioni chiuse restano nello storico con il suo nome.");
        assertThat(admin.put("/api/cassa/casse/" + idTre, "{\"attiva\":true}").statusCode()).isEqualTo(200);
        orologio.alle("2030-11-03T18:00");
        assertThat(segr3.post("/api/cassa/casse/" + idTre + "/chiudi", "{\"contati\":160,\"lasciato\":150}").statusCode()).isEqualTo(200);
        assertThat(admin.delete("/api/cassa/casse/" + idTre).statusCode()).isEqualTo(204);

        // pulizia: la cassa ricreata e quella spenta (con il suo storico) si eliminano, e si torna alle scelte di base
        String ricreata = elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(x -> nomeUno.equals(x.get("nome"))).findFirst().orElseThrow()
            .get("id").toString();
        assertThat(admin.delete("/api/cassa/casse/" + ricreata).statusCode()).isEqualTo(204);
        assertThat(admin.delete(urlDue).statusCode()).isEqualTo(204);
        assertThat(idCasse(admin)).doesNotContain(idDue, idTre, ricreata);
        assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\"}").statusCode())
            .isEqualTo(200);
    }

    private static java.util.Map<String, String> corpiSessioni(ClientApi c, List<String> ids) throws Exception {
        java.util.Map<String, String> out = new java.util.LinkedHashMap<>();
        for (String id : ids) {
            var r = c.get("/api/cassa/sessioni/" + id);
            assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
            out.put(id, r.body());
        }
        return out;
    }

    private static List<String> idSessioni(ClientApi c, String cassa) throws Exception {
        return elenco(lista(c.get("/api/cassa/sessioni?da=2031-02-03&a=2031-02-06&cassaId=" + cassa))).stream().map(x -> (String) x.get("id")).toList();
    }

    /**
     * Una cassa con la sua storia si elimina (ADR 0030): le chiusure restano com'erano, con il nome della cassa, e i suoi
     * pagamenti non finiscono nei conti della principale.
     */
    @Test
    @Order(7)
    void unaCassaConLoStoricoSiEliminaEILeChiusureRestanoIdentiche() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        String regoleBorsellino = admin.get("/api/borsellino/regole").body();
        try {
            orologio.alle("2031-02-03T07:00");
            String imp = "{\"casse\":\"PER_POSTAZIONE\",\"fondo\":\"FISSO\",\"importoFondo\":150,\"chiusura\":\"GIORNATA\",\"cieca\":false,\"banca\":true}";
            assertThat(admin.put("/api/cassa/impostazioni", imp).statusCode()).isEqualTo(200);
            String principale = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale")))
                .findFirst().orElseThrow().get("id");
            azzera(segr, principale);
            String nome = "Segreteria 2 " + java.util.UUID.randomUUID().toString().substring(0, 6);
            String due = (String) crea(admin, "/api/cassa/casse", "{\"nome\":\"" + nome + "\"}").get("id");
            var segr2 = come("segreteria@demo.leone").dallaCassa(due);
            String anna = persona(segr, "Anna");

            // tre giorni: ogni cassa ha le sue entrate (la principale quelle dei computer senza cassa) e chiude la sera
            orologio.alle("2031-02-03T09:00");
            paga(segr2, anna, "Contanti", 40);
            orologio.alle("2031-02-03T09:05");
            paga(segr2, anna, "Bancomat", 25);
            orologio.alle("2031-02-03T09:10");
            paga(segr, anna, "Contanti", 30);
            orologio.alle("2031-02-03T12:00");
            assertThat(segr2.post("/api/cassa/casse/" + due + "/movimenti", "{\"tipo\":\"VERSAMENTO\",\"importo\":10}").statusCode()).isEqualTo(200);
            orologio.alle("2031-02-03T19:00");
            assertThat(segr2.post("/api/cassa/casse/" + due + "/chiudi", "{\"contati\":180,\"lasciato\":150}").statusCode()).isEqualTo(200);
            orologio.alle("2031-02-03T19:05");
            assertThat(segr.post("/api/cassa/casse/" + principale + "/chiudi", "{\"contati\":180,\"lasciato\":150}").statusCode()).isEqualTo(200);
            orologio.alle("2031-02-04T10:00");
            paga(segr2, anna, "Contanti", 15);
            paga(segr, anna, "Contanti", 5);
            orologio.alle("2031-02-04T19:00");
            assertThat(segr2.post("/api/cassa/casse/" + due + "/chiudi", "{\"contati\":165,\"lasciato\":150}").statusCode()).isEqualTo(200);
            assertThat(segr.post("/api/cassa/casse/" + principale + "/chiudi", "{\"contati\":155,\"lasciato\":150}").statusCode()).isEqualTo(200);
            orologio.alle("2031-02-05T11:00");
            paga(segr2, anna, "Contanti", 20);
            paga(segr, anna, "Contanti", 10);
            orologio.alle("2031-02-05T19:00");
            assertThat(segr2.post("/api/cassa/casse/" + due + "/chiudi", "{\"contati\":170,\"lasciato\":150}").statusCode()).isEqualTo(200);
            assertThat(segr.post("/api/cassa/casse/" + principale + "/chiudi", "{\"contati\":160,\"lasciato\":150}").statusCode()).isEqualTo(200);

            // chiusa, senza niente in sospeso: si potrebbe eliminare; il quarto giorno ha pagamenti e un'uscita non ancora in una chiusura
            var dto = elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(x -> due.equals(x.get("id"))).findFirst().orElseThrow();
            assertThat(dto).containsEntry("eliminabile", true).containsEntry("sessioni", 3);
            String rimborsabile = regoleBorsellino.replaceAll("\"restituibile\":(true|false)", "\"restituibile\":true")
                .replaceAll("\"validitaEuroMesi\":(\\d+|null)", "\"validitaEuroMesi\":1");
            assertThat(admin.put("/api/borsellino/regole", rimborsabile).statusCode()).isEqualTo(200);
            String resto = creaId(segr, "/api/clienti", "{\"nome\":\"Resto\",\"cognome\":\"Cassieri\"}");
            orologio.alle("2031-02-06T09:00");
            paga(segr2, anna, "Contanti", 10);
            orologio.alle("2031-02-06T09:05");
            paga(segr2, anna, "Contanti", 20);
            orologio.alle("2031-02-06T09:10");
            paga(segr2, anna, "Contanti", 30);
            orologio.alle("2031-02-06T09:15");
            String annullato = paga(segr2, anna, "Contanti", 99);
            assertThat(coord.post("/api/pagamenti/" + annullato + "/annulla", annullo(coord, "PAGAMENTO")).statusCode()).isEqualTo(204);
            orologio.alle("2031-02-06T09:20");
            assertThat(coord.post("/api/borsellino/persone/" + resto + "/correzioni", "{\"saldo\":\"EURO\",\"quantita\":10,\"motivo\":\"Rimborso lezione\"}").statusCode()).isEqualTo(204);
            assertThat(coord.dallaCassa(due).post("/api/borsellino/persone/" + resto + "/restituzioni", "{\"importo\":3}").statusCode()).isEqualTo(204);
            String urlDue = "/api/cassa/casse/" + due;
            String sospesi = "Non si può eliminare: «" + nome + "» ha 3 pagamenti e 1 uscita non ancora in una chiusura.\n"
                + "Chiudila e poi potrai eliminarla: le sessioni chiuse restano nello storico con il suo nome.";
            var bloccata = admin.delete(urlDue);
            assertThat(bloccata.statusCode()).isEqualTo(409);
            assertThat((String) json(bloccata).get("detail")).isEqualTo(sospesi);
            dto = elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(x -> due.equals(x.get("id"))).findFirst().orElseThrow();
            assertThat(dto).containsEntry("eliminabile", false).containsEntry("motivoBlocco", sospesi).containsEntry("sessioni", 3);

            // con una cassa sola i movimenti non ancora chiusi non bloccano
            assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"FISSO\",\"importoFondo\":150,\"chiusura\":\"GIORNATA\"}").statusCode()).isEqualTo(200);
            dto = elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(x -> due.equals(x.get("id"))).findFirst().orElseThrow();
            assertThat(dto).containsEntry("eliminabile", true).containsEntry("motivoBlocco", null);
            assertThat(admin.put("/api/cassa/impostazioni", imp).statusCode()).isEqualTo(200);

            // aperta non si elimina; si chiude e allora sì
            orologio.alle("2031-02-06T09:30");
            assertThat(segr2.post("/api/cassa/casse/" + due + "/apri", "{}").statusCode()).isEqualTo(200);
            var aperta = admin.delete(urlDue);
            assertThat(aperta.statusCode()).isEqualTo(409);
            assertThat((String) json(aperta).get("detail")).isEqualTo("Non si può eliminare: «" + nome
                + "» è aperta.\nChiudila e poi potrai eliminarla: le sessioni chiuse restano nello storico con il suo nome.");
            orologio.alle("2031-02-06T19:00");
            azzera(segr2, due);
            dto = elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(x -> due.equals(x.get("id"))).findFirst().orElseThrow();
            assertThat(dto).containsEntry("eliminabile", true).containsEntry("motivoBlocco", null).containsEntry("sessioni", 4);

            // le chiusure di prima (della cassa e della principale), lo storico e la cassaforte, come sono prima dell'eliminazione
            List<String> sueSessioni = idSessioni(admin, due), dellaPrincipale = idSessioni(admin, principale);
            assertThat(sueSessioni).hasSize(4);
            assertThat(dellaPrincipale).hasSizeGreaterThanOrEqualTo(3);
            var tutteLeSessioni = new java.util.ArrayList<>(sueSessioni);
            tutteLeSessioni.addAll(dellaPrincipale);
            var corpiPrima = corpiSessioni(admin, tutteLeSessioni);
            String storicoPrima = admin.get("/api/cassa/sessioni?da=2031-02-03&a=2031-02-06&cassaId=" + due).body();
            var cassaforteDi = (java.util.function.Supplier<Object>) () -> {
                try {
                    var forte = json(admin.get("/api/cassa/cassaforte"));
                    // alla stessa ora due chiusure non hanno un ordine fisso: si confrontano per id
                    return List.of(forte.get("totale"), elenco(forte.get("chiusure")).stream().sorted(java.util.Comparator.comparing(x -> (String) x.get("id"))).toList());
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            };
            Object cassafortePrima = cassaforteDi.get();
            assertThat(cassafortePrima.toString()).contains(nome);
            String ultima = sueSessioni.getFirst();

            // l'eliminazione
            assertThat(segr.delete(urlDue).statusCode()).isEqualTo(403);
            assertThat(admin.delete(urlDue).statusCode()).isEqualTo(204);
            assertThat(idCasse(admin)).doesNotContain(due);
            assertThat(elenco(json(admin.get("/api/cassa")).get("stati")).stream().map(x -> mappa(x.get("cassa")).get("id"))).doesNotContain(due);
            assertThat(admin.delete(urlDue).statusCode()).isEqualTo(404);
            assertThat(db.queryForObject("select count(*) from sessione_cassa where cassa_id = ? and cassa_nome = ?", Long.class, java.util.UUID.fromString(due), nome)).isEqualTo(4);

            // un computer che aveva scelto quella cassa paga lo stesso: il pagamento va nella principale, non nelle chiusure della cassa
            double entratiPrima = num(conti(stato(admin, principale)).get("entrati"));
            orologio.alle("2031-02-07T09:00");
            paga(segr2, anna, "Contanti", 12);
            assertThat(num(conti(stato(admin, principale)).get("entrati"))).isEqualTo(entratiPrima + 12);

            // tutto come prima: ogni chiusura (sua e della principale, nello stesso periodo) è identica, anche il nome
            assertThat(corpiSessioni(admin, tutteLeSessioni)).isEqualTo(corpiPrima);
            assertThat(idSessioni(admin, due)).isEqualTo(sueSessioni);
            assertThat(admin.get("/api/cassa/sessioni?da=2031-02-03&a=2031-02-06&cassaId=" + due).body()).isEqualTo(storicoPrima);
            assertThat(cassaforteDi.get()).isEqualTo(cassafortePrima);
            var dopo = json(admin.get("/api/cassa/sessioni/" + ultima));
            assertThat(dopo).containsEntry("cassa", nome).containsEntry("cassaId", due);
            assertThat(elenco(lista(admin.get("/api/cassa/sessioni?da=2031-02-03&a=2031-02-06"))).stream().filter(x -> due.equals(x.get("cassaId"))))
                .hasSize(4).allSatisfy(x -> assertThat(x).containsEntry("cassa", nome));
            var pdf = segr.scarica("/api/cassa/sessioni/" + ultima + "/pdf");
            assertThat(pdf.statusCode()).isEqualTo(200);
            assertThat(new String(pdf.body(), 0, 4)).isEqualTo("%PDF");
            assertThat(pdf.headers().firstValue("Content-Disposition").orElse("")).contains("chiusura-segreteria-2-");

            // il controllo di una chiusura funziona; riaprirla no (409 con il testo giusto)
            var controllata = coord.post("/api/cassa/sessioni/" + ultima + "/controlla", "{\"nota\":\"Visto\"}");
            assertThat(controllata.statusCode()).as(controllata.body()).isEqualTo(200);
            assertThat(json(controllata)).containsEntry("cassa", nome).containsEntry("controllataDa", "Paolo Galli");
            assertThat(segr.post("/api/cassa/sessioni/" + ultima + "/riapri", "{\"motivo\":\"Prova\"}").statusCode()).isEqualTo(403);
            var riapri = coord.post("/api/cassa/sessioni/" + ultima + "/riapri", "{\"motivo\":\"Contati male\"}");
            assertThat(riapri.statusCode()).isEqualTo(409);
            assertThat((String) json(riapri).get("detail")).isEqualTo("Non si può riaprire: la cassa «" + nome + "» è stata eliminata.\nLa chiusura resta nello storico com'è.");

            // su un id che non c'è più: 404, come per ogni cassa sconosciuta
            for (String azione : List.of("apri", "confronta", "chiudi", "movimenti")) {
                String corpo = switch (azione) {
                    case "movimenti" -> "{\"tipo\":\"AGGIUNTA\",\"importo\":1}";
                    case "apri" -> "{}";
                    default -> "{\"contati\":0}";
                };
                var r = segr.post("/api/cassa/casse/" + due + "/" + azione, corpo);
                assertThat(r.statusCode()).as(azione).isEqualTo(404);
                assertThat((String) json(r).get("detail")).isEqualTo("Cassa non trovata.");
            }

            // il nome torna libero
            String stessoNome = creaId(admin, "/api/cassa/casse", "{\"nome\":\"" + nome + "\"}");
            assertThat(admin.delete("/api/cassa/casse/" + stessoNome).statusCode()).isEqualTo(204);
        } finally {
            assertThat(admin.put("/api/borsellino/regole", regoleBorsellino).statusCode()).isEqualTo(200);
            assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\",\"banca\":false}")
                .statusCode()).isEqualTo(200);
        }
    }

    // ── Annullamenti dopo la chiusura e limite di tempo (ADR 0031, lotto B2) ─────────────────────────────────────────

    private static final String RIMETTI_UNICA = "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\",\"cieca\":false,\"banca\":false}";

    private static String motivoDiAnnullo(ClientApi c, String ambito) throws Exception {
        var r = c.get("/api/annullamenti/motivi?ambito=" + ambito);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return (String) lista(r).stream().map(ProvaApi::mappa).filter(v -> Boolean.FALSE.equals(v.get("conTesto"))).findFirst().orElseThrow().get("id");
    }

    private static String annulloCon(ClientApi c) throws Exception {
        return "{\"motivoId\":\"" + motivoDiAnnullo(c, "PAGAMENTO") + "\"}";
    }

    private static String annulloAddebitoCon(ClientApi c) throws Exception {
        return "{\"motivoId\":\"" + motivoDiAnnullo(c, "ADDEBITO") + "\"}";
    }

    private static void impostaLimite(ClientApi admin, String limite) throws Exception {
        assertThat(admin.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"" + limite + "\"}").statusCode()).isEqualTo(200);
    }

    /** Un pagamento con due metodi (contanti e bancomat) per un addebito solo; restituisce l'id del pagamento. */
    private String pagaMisto(ClientApi segr, String persona, double contanti, double bancomat) throws Exception {
        double tot = contanti + bancomat;
        String addebito = creaId(segr, "/api/pagamenti/addebiti", "{\"personaId\":\"" + persona + "\",\"descrizione\":\"Corso\",\"importo\":" + tot
            + ",\"scadenza\":\"2031-12-31\"}");
        return (String) crea(segr, "/api/pagamenti", "{\"paganteId\":\"" + persona + "\",\"addebiti\":[\"" + addebito + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(segr, "Contanti") + "\",\"importo\":" + contanti + "},{\"metodoId\":\"" + metodoPagamento(segr, "Bancomat") + "\",\"importo\":" + bancomat + "}]}")
            .get("id");
    }

    private static double attesiOra(ClientApi c, String cassa) throws Exception {
        var esito = c.post("/api/cassa/casse/" + cassa + "/confronta", "{\"contati\":0}");
        assertThat(esito.statusCode()).as(esito.body()).isEqualTo(200);
        return num(mappa(mappa(json(esito).get("sessione")).get("conti")).get("attesi"));
    }

    /** Chiude con i contati uguali agli attesi e restituisce l'id della sessione. */
    private static String chiudiPari(ClientApi c, String cassa, double lasciato) throws Exception {
        double attesi = attesiOra(c, cassa);
        var r = c.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + attesi + ",\"lasciato\":" + Math.min(lasciato, attesi) + "}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return (String) json(r).get("id");
    }

    private static Map<String, Object> pagamentoDelConto(ClientApi c, String persona, String id) throws Exception {
        var r = c.get("/api/pagamenti/persone/" + persona);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return elenco(json(r).get("pagamenti")).stream().filter(p -> id.equals(p.get("id"))).findFirst().orElseThrow();
    }

    private static Map<String, Object> addebitoDelConto(ClientApi c, String persona, String id) throws Exception {
        var r = c.get("/api/pagamenti/persone/" + persona);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return elenco(json(r).get("addebiti")).stream().filter(p -> id.equals(p.get("id"))).findFirst().orElseThrow();
    }

    private static double euroBorsellino(ClientApi c, String persona) throws Exception {
        return num(elenco(json(c.get("/api/pagamenti/persone/" + persona)).get("borsellini")).stream().filter(b -> persona.equals(b.get("personaId"))).findFirst().orElseThrow().get("euro"));
    }

    /**
     * Contanti annullati dopo la chiusura (con la chiusura per turno): escono dalla cassa di oggi come uscita, la chiusura fatta resta
     * identica (totali ed elenco, con il pagamento segnato annullato dopo); nella stessa sessione niente uscita; carte, bancomat e
     * borsellino non muovono il cassetto; un pagamento misto restituisce solo i contanti; il metodo eliminato lascia la copia;
     * riaprire la chiusura annulla l'uscita (nessun doppio conteggio) e la chiusura nuova torna.
     */
    @Test
    @Order(8)
    void iContantiAnnullatiDopoLaChiusuraEscono() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        try {
            orologio.alle("2031-03-03T07:00");
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
            impostaLimite(admin, "SEMPRE");
            String cassa = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
            azzera(segr, cassa);
            String anna = persona(segr, "Anna");
            String suffisso = java.util.UUID.randomUUID().toString().substring(0, 6);
            String mio = "Contanti a parte " + suffisso;
            creaId(admin, "/api/pagamenti/metodi", "{\"nome\":\"" + mio + "\",\"contanti\":true}");
            assertThat(coord.post("/api/borsellino/persone/" + anna + "/correzioni", "{\"saldo\":\"EURO\",\"quantita\":40,\"motivo\":\"Rimborso\"}").statusCode()).isEqualTo(204);

            // il primo giorno: due pagamenti in contanti, uno misto, uno col borsellino, uno col bancomat, uno col metodo che verrà eliminato
            orologio.alle("2031-03-03T08:00");
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            orologio.alle("2031-03-03T09:00");
            String contanti = paga(segr, anna, "Contanti", 45);
            orologio.alle("2031-03-03T09:05");
            String nellaSessione = paga(segr, anna, "Contanti", 12);
            orologio.alle("2031-03-03T09:10");
            String misto = pagaMisto(segr, anna, 20, 30);
            orologio.alle("2031-03-03T09:15");
            String borsellino = paga(segr, anna, "Borsellino", 10);
            orologio.alle("2031-03-03T09:20");
            String bancomat = paga(segr, anna, "Bancomat", 33);
            orologio.alle("2031-03-03T09:25");
            String delMetodoEliminato = paga(segr, anna, mio, 8);

            // annullato nella stessa sessione, ancora aperta: esce dagli attesi e niente uscita (se no si conterebbe due volte)
            orologio.alle("2031-03-03T10:00");
            double fondo = num(conti(stato(segr, cassa)).get("fondo"));
            assertThat(num(conti(stato(segr, cassa)).get("attesi"))).isEqualTo(fondo + 45 + 12 + 20 + 8);
            assertThat(coord.post("/api/pagamenti/" + nellaSessione + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            var c10 = conti(stato(segr, cassa));
            assertThat(num(c10.get("attesi"))).isEqualTo(fondo + 45 + 20 + 8);
            assertThat(num(c10.get("usciti"))).isEqualTo(0);
            assertThat(c10).containsEntry("quanteUscite", 0);

            orologio.alle("2031-03-03T19:00");
            String chiusa = chiudiPari(segr, cassa, 100);
            var prima = json(segr.get("/api/cassa/sessioni/" + chiusa));
            double lasciato = num(prima.get("lasciato"));
            var elencoPrima = elenco(prima.get("contanti"));
            assertThat(elencoPrima).extracting(v -> v.get("id")).contains(contanti, misto, delMetodoEliminato).doesNotContain(nellaSessione, borsellino, bancomat);
            assertThat(elencoPrima).allSatisfy(v -> assertThat(v).containsEntry("annullatoDopo", false));
            assertThat(num(mappa(prima.get("conti")).get("entrati"))).isEqualTo(45 + 20 + 8);
            // il metodo eliminato (chiusa la cassa si può): la copia resta
            assertThat(admin.delete("/api/pagamenti/metodi/" + metodoPagamento(admin, mio)).statusCode()).isEqualTo(204);

            // il giorno dopo, con la cassa chiusa: si annullano contanti, misto, borsellino, bancomat e il pagamento col metodo eliminato
            orologio.alle("2031-03-04T09:00");
            double fondoDopo = num(stato(segr, cassa).get("fondoProposto"));
            assertThat(fondoDopo).isEqualTo(lasciato);
            assertThat(coord.post("/api/pagamenti/" + contanti + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            var s = stato(segr, cassa);
            assertThat(s).containsEntry("aperta", false);
            var c = conti(s);
            assertThat(num(c.get("usciti"))).isEqualTo(45);
            assertThat(num(c.get("entrati"))).isEqualTo(0);
            assertThat(c).containsEntry("quanteUscite", 1);
            assertThat(num(c.get("attesi"))).isEqualTo(fondoDopo - 45);
            var uscita = elenco(mappa(s.get("corrente")).get("contanti")).getFirst();
            assertThat(uscita).containsEntry("tipo", "USCITA").containsEntry("pagamentoId", contanti).containsEntry("chi", "Anna Cassieri")
                .containsEntry("descrizione", "Contanti restituiti \u00b7 pagamento del 03/03 annullato").containsEntry("metodo", "Contanti");
            assertThat(num(uscita.get("importo"))).isEqualTo(45);

            // la chiusura di ieri non cambia: totali ed elenco, con il pagamento che c'era segnato annullato dopo
            var dopo = json(segr.get("/api/cassa/sessioni/" + chiusa));
            assertThat(mappa(dopo.get("conti"))).isEqualTo(mappa(prima.get("conti")));
            assertThat(dopo.get("attesi")).isEqualTo(prima.get("attesi"));
            assertThat(elenco(dopo.get("contanti"))).extracting(v -> v.get("id")).containsExactlyInAnyOrderElementsOf(elencoPrima.stream().map(v -> v.get("id")).toList());
            assertThat(elenco(dopo.get("contanti"))).allSatisfy(v -> assertThat(v).containsEntry("annullatoDopo", contanti.equals(v.get("id"))));
            var storico = elenco(lista(segr.get("/api/cassa/sessioni?da=2031-03-03&a=2031-03-03"))).stream().filter(x -> chiusa.equals(x.get("id"))).findFirst().orElseThrow();
            assertThat(mappa(storico.get("conti"))).isEqualTo(mappa(prima.get("conti")));
            // negli incassi del giorno l'uscita si riconosce dal pagamento
            var incassi = json(segr.get("/api/pagamenti/incassi?da=2031-03-04"));
            assertThat(elenco(incassi.get("uscite"))).hasSize(1).first().satisfies(u -> assertThat(u).containsEntry("pagamentoId", contanti).containsEntry("contanti", true));
            // negli incassi del giorno del pagamento, il contante annullato dopo la chiusura c'è e dice «annullatoDopo»; quello annullato nella
            // stessa sessione (niente uscita) c'è come annullato ma senza il segno; gli attivi no
            var delGiorno = elenco(json(segr.get("/api/pagamenti/incassi?da=2031-03-03&a=2031-03-03")).get("pagamenti"));
            assertThat(delGiorno).filteredOn(v -> contanti.equals(v.get("id"))).hasSize(1).first().satisfies(v -> assertThat(v).containsEntry("annullatoDopo", true));
            assertThat(delGiorno).filteredOn(v -> nellaSessione.equals(v.get("id"))).hasSize(1).first().satisfies(v -> assertThat(v).containsEntry("annullatoDopo", false));
            assertThat(delGiorno).filteredOn(v -> misto.equals(v.get("id"))).hasSize(1).first().satisfies(v -> assertThat(v).containsEntry("annullatoDopo", false));

            // misto: solo i contanti; bancomat e borsellino: nessuna uscita (al borsellino tornano gli euro)
            double euroPrima = euroBorsellino(segr, anna);
            assertThat(coord.post("/api/pagamenti/" + misto + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            assertThat(coord.post("/api/pagamenti/" + bancomat + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            assertThat(coord.post("/api/pagamenti/" + borsellino + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            assertThat(euroBorsellino(segr, anna)).isEqualTo(euroPrima + 10);
            assertThat(coord.post("/api/pagamenti/" + delMetodoEliminato + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            c = conti(stato(segr, cassa));
            assertThat(c).containsEntry("quanteUscite", 3);
            assertThat(num(c.get("usciti"))).isEqualTo(45 + 20 + 8);
            assertThat(db.queryForList("select importo, metodo_nome, metodo_id from uscita where pagamento_id = ?", java.util.UUID.fromString(misto))).hasSize(1)
                .first().satisfies(r -> assertThat(r.get("metodo_nome")).isEqualTo("Contanti"));
            assertThat(db.queryForList("select metodo_nome, metodo_id from uscita where pagamento_id = ?", java.util.UUID.fromString(delMetodoEliminato))).hasSize(1)
                .first().satisfies(r -> {
                    assertThat(r.get("metodo_nome")).isEqualTo(mio);
                    assertThat(r.get("metodo_id")).isNull();
                });
            // la chiusura di ieri è ancora quella: l'elenco ha tutti, segnati annullati dopo
            dopo = json(segr.get("/api/cassa/sessioni/" + chiusa));
            assertThat(mappa(dopo.get("conti"))).isEqualTo(mappa(prima.get("conti")));
            assertThat(elenco(dopo.get("contanti"))).hasSize(elencoPrima.size()).allSatisfy(v -> assertThat(v).containsEntry("annullatoDopo", true));

            // la cassa si apre dopo: le uscite, registrate prima dell'apertura, sono «a cassa chiusa»
            orologio.alle("2031-03-04T10:00");
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            assertThat(elenco(mappa(stato(segr, cassa).get("corrente")).get("contanti"))).hasSize(3).allSatisfy(v -> assertThat(v).containsEntry("aCassaChiusa", true));
            orologio.alle("2031-03-04T12:00");
            chiudiPari(segr, cassa, 100);
            // di chiusure ce n'è una dopo: quella di ieri non si riapre più (si riapre solo l'ultima)
            assertThat(coord.post("/api/cassa/sessioni/" + chiusa + "/riapri", "{\"motivo\":\"Contati male\"}").statusCode()).isEqualTo(409);
        } finally {
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
            impostaLimite(admin, "SEMPRE");
        }
    }

    /**
     * Riaprire l'ultima chiusura non tocca i contanti restituiti: il pagamento annullato dopo resta tra le entrate della sessione
     * riaperta e l'uscita (di oggi) lo compensa, quindi gli attesi sono uguali al cassetto; la chiusura nuova torna.
     */
    @Test
    @Order(9)
    void riaprireLaChiusuraLasciaLeUsciteDiRestituzione() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        try {
            orologio.alle("2031-03-10T07:00");
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
            impostaLimite(admin, "SEMPRE");
            String cassa = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
            azzera(segr, cassa);
            String bruno = persona(segr, "Bruno");
            orologio.alle("2031-03-10T08:00");
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            orologio.alle("2031-03-10T09:00");
            String pagamento = paga(segr, bruno, "Contanti", 60);
            orologio.alle("2031-03-10T09:10");
            paga(segr, bruno, "Contanti", 15);
            orologio.alle("2031-03-10T18:00");
            String chiusa = chiudiPari(segr, cassa, 100);

            // annullato dopo: l'uscita è nella cassa di oggi
            orologio.alle("2031-03-10T18:30");
            assertThat(coord.post("/api/pagamenti/" + pagamento + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            assertThat(num(conti(stato(segr, cassa)).get("usciti"))).isEqualTo(60);

            // si riapre la chiusura: l'uscita resta, il pagamento resta tra le entrate; gli attesi sono quelli del cassetto
            orologio.alle("2031-03-10T19:00");
            var riaperta = coord.post("/api/cassa/sessioni/" + chiusa + "/riapri", "{\"motivo\":\"Contati male\"}");
            assertThat(riaperta.statusCode()).as(riaperta.body()).isEqualTo(200);
            assertThat(db.queryForObject("select count(*) from uscita where pagamento_id = ? and annullato_il is null", Long.class, java.util.UUID.fromString(pagamento))).isEqualTo(1);
            var c = conti(stato(segr, cassa));
            assertThat(num(c.get("entrati"))).isEqualTo(75);
            assertThat(num(c.get("usciti"))).isEqualTo(60);
            assertThat(num(c.get("attesi"))).isEqualTo(num(c.get("fondo")) + 15);
            assertThat(c).containsEntry("quanteEntrate", 2).containsEntry("quanteUscite", 1);
            assertThat(elenco(json(segr.get("/api/pagamenti/incassi?da=2031-03-10&a=2031-03-11")).get("uscite"))).hasSize(1);

            // la chiusura nuova torna: contati = attesi, differenza zero; l'elenco ha il pagamento (non «annullato dopo») e l'uscita
            orologio.alle("2031-03-10T19:10");
            double contati = num(c.get("fondo")) + 15;
            var nuova = segr.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + contati + ",\"lasciato\":" + Math.min(100, contati) + "}");
            assertThat(nuova.statusCode()).as(nuova.body()).isEqualTo(200);
            assertThat(num(json(nuova).get("differenza"))).isEqualTo(0);
            var dopo = json(segr.get("/api/cassa/sessioni/" + chiusa));
            // il pagamento annullato dopo resta con la sua restituzione attiva: anche richiusa dopo la riapertura dice «annullatoDopo» (gli altri no)
            assertThat(elenco(dopo.get("contanti"))).hasSize(3).allSatisfy(v -> assertThat(v).containsEntry("annullatoDopo", pagamento.equals(v.get("id"))));
            assertThat(elenco(dopo.get("contanti"))).extracting(v -> v.get("id")).contains(pagamento);
            assertThat(elenco(json(segr.get("/api/pagamenti/incassi?da=2031-03-10&a=2031-03-10")).get("pagamenti"))).filteredOn(v -> pagamento.equals(v.get("id")))
                .hasSize(1).first().satisfies(v -> assertThat(v).containsEntry("annullatoDopo", true));
        } finally {
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
        }
    }

    /**
     * Cassa per postazione: il pagamento è su A (già chiusa), si annulla da B, poi si riapre A. Con B chiusa o ancora aperta gli
     * attesi di tutte e due le casse sono uguali al cassetto (A tiene i contanti, B li ha restituiti) e negli Incassi su due
     * giorni il netto dei contanti è zero.
     */
    @Test
    @Order(13)
    void riaprireLaCassaDelPagamentoConUnaCassaPerPostazione() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String due = null;
        try {
            orologio.alle("2031-06-02T07:00");
            assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"FISSO\",\"importoFondo\":150,\"chiusura\":\"GIORNATA\",\"cieca\":false}").statusCode()).isEqualTo(200);
            impostaLimite(admin, "SEMPRE");
            String principale = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
            azzera(segr, principale);
            assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"PER_POSTAZIONE\",\"fondo\":\"FISSO\",\"importoFondo\":150,\"chiusura\":\"GIORNATA\",\"cieca\":false}").statusCode()).isEqualTo(200);
            due = creaId(admin, "/api/cassa/casse", "{\"nome\":\"Segreteria 2 " + java.util.UUID.randomUUID().toString().substring(0, 6) + "\"}");
            var segrA = come("segreteria@demo.leone").dallaCassa(due);
            String eva = persona(segr, "Eva");

            // caso 1: B (la principale) chiude prima che si riapra A
            orologio.alle("2031-06-02T09:00");
            String p1 = paga(segrA, eva, "Contanti", 45);
            orologio.alle("2031-06-02T19:00");
            String chiusaA1 = chiudiPari(segrA, due, 150);
            chiudiPari(segr, principale, 150);
            orologio.alle("2031-06-03T10:00");
            assertThat(coord.post("/api/pagamenti/" + p1 + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            orologio.alle("2031-06-03T19:00");
            String chiusaB = chiudiPari(segr, principale, 150);
            var b = json(segr.get("/api/cassa/sessioni/" + chiusaB));
            assertThat(num(b.get("attesi"))).isEqualTo(150 - 45);
            assertThat(num(mappa(b.get("conti")).get("usciti"))).isEqualTo(45);
            orologio.alle("2031-06-03T19:10");
            assertThat(coord.post("/api/cassa/sessioni/" + chiusaA1 + "/riapri", "{\"motivo\":\"Contati male\"}").statusCode()).isEqualTo(200);
            var a = conti(stato(segr, due));
            assertThat(num(a.get("entrati"))).isEqualTo(45); // il pagamento resta: i contanti sono ancora nel cassetto di A
            assertThat(num(a.get("usciti"))).isEqualTo(0);
            assertThat(num(a.get("attesi"))).isEqualTo(num(a.get("fondo")) + 45);
            assertThat(json(segr.get("/api/cassa/sessioni/" + chiusaB)).get("attesi")).isEqualTo(b.get("attesi")); // B non cambia
            chiudiPari(segrA, due, 150);
            // negli incassi su due giorni i contanti fanno zero (entrata 45, uscita 45)
            var incassi = json(segr.get("/api/pagamenti/incassi?da=2031-06-02&a=2031-06-03"));
            var contanti = elenco(incassi.get("perMetodo")).stream().filter(m -> "Contanti".equals(m.get("metodo"))).findFirst().orElseThrow();
            assertThat(num(contanti.get("importo")) - num(contanti.get("uscite"))).isEqualTo(0);

            // caso 2: B è ancora aperta quando si riapre A
            orologio.alle("2031-06-09T09:00");
            String p2 = paga(segrA, eva, "Contanti", 30);
            orologio.alle("2031-06-09T19:00");
            String chiusaA2 = chiudiPari(segrA, due, 150);
            chiudiPari(segr, principale, 150);
            orologio.alle("2031-06-10T09:00");
            assertThat(segr.post("/api/cassa/casse/" + principale + "/apri", "{}").statusCode()).isEqualTo(200);
            orologio.alle("2031-06-10T10:00");
            assertThat(coord.post("/api/pagamenti/" + p2 + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            orologio.alle("2031-06-10T11:00");
            assertThat(coord.post("/api/cassa/sessioni/" + chiusaA2 + "/riapri", "{\"motivo\":\"Contati male\"}").statusCode()).isEqualTo(200);
            a = conti(stato(segr, due));
            var bAperta = conti(stato(segr, principale));
            assertThat(num(a.get("attesi"))).isEqualTo(num(a.get("fondo")) + 30);
            assertThat(num(bAperta.get("usciti"))).isEqualTo(30);
            assertThat(num(bAperta.get("attesi"))).isEqualTo(num(bAperta.get("fondo")) - 30);
            orologio.alle("2031-06-10T19:00");
            chiudiPari(segr, principale, 150);
            chiudiPari(segrA, due, 150);
            incassi = json(segr.get("/api/pagamenti/incassi?da=2031-06-09&a=2031-06-10"));
            contanti = elenco(incassi.get("perMetodo")).stream().filter(m -> "Contanti".equals(m.get("metodo"))).findFirst().orElseThrow();
            assertThat(num(contanti.get("importo")) - num(contanti.get("uscite"))).isEqualTo(0);
        } finally {
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
            if (due != null) assertThat(admin.delete("/api/cassa/casse/" + due).statusCode()).isEqualTo(204);
        }
    }

    /** Due annulli dello stesso pagamento insieme: uno solo riesce, una sola restituzione, un solo storno del borsellino. */
    @Test
    @Order(14)
    void dueAnnulliInParalleloDelloStessoPagamento() throws Exception {
        var segr = come("segreteria@demo.leone");
        var admin = come("admin@demo.leone");
        var coord1 = come("coordinatore@demo.leone");
        var coord2 = come("coordinatore@demo.leone");
        try {
            orologio.alle("2031-06-16T07:00");
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
            impostaLimite(admin, "SEMPRE");
            String cassa = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
            azzera(segr, cassa);
            String fabio = persona(segr, "Fabio");
            orologio.alle("2031-06-16T09:00");
            String pagamento = paga(segr, fabio, "Contanti", 40);
            orologio.alle("2031-06-16T18:00");
            chiudiPari(segr, cassa, 100);
            orologio.alle("2031-06-17T09:00");
            String corpo = annulloCon(coord1);
            var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
            var via = new java.util.concurrent.CountDownLatch(1);
            var f1 = pool.submit(() -> { via.await(); return coord1.post("/api/pagamenti/" + pagamento + "/annulla", corpo).statusCode(); });
            var f2 = pool.submit(() -> { via.await(); return coord2.post("/api/pagamenti/" + pagamento + "/annulla", corpo).statusCode(); });
            via.countDown();
            var esiti = List.of(f1.get(), f2.get());
            pool.shutdown();
            assertThat(esiti).containsExactlyInAnyOrder(204, 400);
            assertThat(db.queryForObject("select count(*) from uscita where pagamento_id = ?", Long.class, java.util.UUID.fromString(pagamento))).isEqualTo(1);
            // e un secondo annullo dopo il primo è sempre 400
            assertThat(coord1.post("/api/pagamenti/" + pagamento + "/annulla", corpo).statusCode()).isEqualTo(400);
            assertThat(db.queryForObject("select count(*) from uscita where pagamento_id = ?", Long.class, java.util.UUID.fromString(pagamento))).isEqualTo(1);
        } finally {
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
        }
    }

    /**
     * Chiusura per giornata (sessione che si apre da sola): l'uscita entra nel giorno, senza segno «a cassa chiusa». Con una cassa
     * per postazione la domanda «è già in una chiusura?» si fa sulla cassa del pagamento e l'uscita esce dalla cassa da cui si annulla.
     */
    @Test
    @Order(10)
    void conLaChiusuraPerGiornataEConUnaCassaPerPostazione() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String due = null;
        try {
            // per giornata, una cassa sola
            orologio.alle("2031-03-17T07:00");
            assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"UNICA\",\"fondo\":\"FISSO\",\"importoFondo\":150,\"chiusura\":\"GIORNATA\",\"cieca\":false}").statusCode()).isEqualTo(200);
            impostaLimite(admin, "SEMPRE");
            String principale = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
            azzera(segr, principale);
            String carla = persona(segr, "Carla");
            orologio.alle("2031-03-17T09:00");
            String ieri = paga(segr, carla, "Contanti", 40);
            orologio.alle("2031-03-17T19:00");
            chiudiPari(segr, principale, 150);
            orologio.alle("2031-03-18T10:00");
            assertThat(coord.post("/api/pagamenti/" + ieri + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            var s = stato(segr, principale);
            assertThat(num(conti(s).get("usciti"))).isEqualTo(40);
            assertThat(num(conti(s).get("attesi"))).isEqualTo(150 - 40);
            assertThat(elenco(mappa(s.get("corrente")).get("contanti"))).hasSize(1).first().satisfies(v -> assertThat(v).containsEntry("aCassaChiusa", false).containsEntry("pagamentoId", ieri));

            // una cassa per postazione: il pagamento è sulla seconda cassa, chiusa; l'annullo viene dalla principale
            assertThat(admin.put("/api/cassa/impostazioni", "{\"casse\":\"PER_POSTAZIONE\",\"fondo\":\"FISSO\",\"importoFondo\":150,\"chiusura\":\"GIORNATA\",\"cieca\":false}").statusCode()).isEqualTo(200);
            String nome = "Segreteria 2 " + java.util.UUID.randomUUID().toString().substring(0, 6);
            due = creaId(admin, "/api/cassa/casse", "{\"nome\":\"" + nome + "\"}");
            var segr2 = come("segreteria@demo.leone").dallaCassa(due);
            var coord1 = come("coordinatore@demo.leone");
            var coord2 = come("coordinatore@demo.leone").dallaCassa(due);
            chiudiPari(segr, principale, 150);
            orologio.alle("2031-03-19T09:00");
            String suDue = paga(segr2, carla, "Contanti", 70);
            orologio.alle("2031-03-19T09:05");
            String suPrincipale = paga(segr, carla, "Contanti", 25);
            orologio.alle("2031-03-19T19:00");
            chiudiPari(segr2, due, 150);
            orologio.alle("2031-03-20T10:00");
            var chiusaDue = elenco(lista(segr.get("/api/cassa/sessioni?da=2031-03-19&a=2031-03-19&cassaId=" + due))).getFirst();
            // il pagamento di «due», già in una chiusura, annullato dalla principale: l'uscita è nella principale, «due» non cambia
            assertThat(coord1.post("/api/pagamenti/" + suDue + "/annulla", annulloCon(coord1)).statusCode()).isEqualTo(204);
            assertThat(num(conti(stato(segr, principale)).get("usciti"))).isEqualTo(70);
            assertThat(num(conti(stato(segr, due)).get("usciti"))).isEqualTo(0);
            assertThat(json(segr.get("/api/cassa/sessioni/" + chiusaDue.get("id"))).get("conti")).isEqualTo(chiusaDue.get("conti"));
            assertThat(db.queryForObject("select cassa_id from uscita where pagamento_id = ?", java.util.UUID.class, java.util.UUID.fromString(suDue))).isNull(); // la principale
            // il pagamento della principale, ancora nella sua sessione, annullato dalla seconda cassa: nessuna uscita (e se ne va dagli attesi)
            double attesiPrima = num(conti(stato(segr, principale)).get("attesi"));
            assertThat(coord2.post("/api/pagamenti/" + suPrincipale + "/annulla", annulloCon(coord2)).statusCode()).isEqualTo(204);
            assertThat(db.queryForObject("select count(*) from uscita where pagamento_id = ?", Long.class, java.util.UUID.fromString(suPrincipale))).isEqualTo(0);
            assertThat(num(conti(stato(segr, principale)).get("attesi"))).isEqualTo(attesiPrima - 25);
            // un pagamento di «due» ancora aperto, annullato dalla principale: niente uscita; già chiuso, annullato da «due»: l'uscita è su «due»
            String ancora = paga(segr2, carla, "Contanti", 10);
            assertThat(coord1.post("/api/pagamenti/" + ancora + "/annulla", annulloCon(coord1)).statusCode()).isEqualTo(204);
            assertThat(db.queryForObject("select count(*) from uscita where pagamento_id = ?", Long.class, java.util.UUID.fromString(ancora))).isEqualTo(0);
            orologio.alle("2031-03-21T10:00");
            String giaChiuso = paga(segr2, carla, "Contanti", 33);
            orologio.alle("2031-03-21T19:00");
            chiudiPari(segr2, due, 150);
            orologio.alle("2031-03-22T10:00");
            assertThat(coord2.post("/api/pagamenti/" + giaChiuso + "/annulla", annulloCon(coord2)).statusCode()).isEqualTo(204);
            assertThat(db.queryForObject("select cassa_id from uscita where pagamento_id = ?", java.util.UUID.class, java.util.UUID.fromString(giaChiuso)).toString()).isEqualTo(due);
        } finally {
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
            if (due != null) assertThat(admin.delete("/api/cassa/casse/" + due).statusCode()).isEqualTo(204);
        }
    }

    /** Con la conta alla cieca l'uscita compare come movimento, ma gli attesi restano nascosti fino al confronto. */
    @Test
    @Order(11)
    void conLaContaAllaCiecaLUscitaSiVedeMaGliAttesiNo() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        try {
            orologio.alle("2031-03-24T07:00");
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
            impostaLimite(admin, "SEMPRE");
            String cassa = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
            azzera(segr, cassa);
            String dario = persona(segr, "Dario");
            orologio.alle("2031-03-24T09:00");
            String pagamento = paga(segr, dario, "Contanti", 45);
            orologio.alle("2031-03-24T18:00");
            chiudiPari(segr, cassa, 100);
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA.replace("\"cieca\":false", "\"cieca\":true")).statusCode()).isEqualTo(200);
            orologio.alle("2031-03-25T09:00");
            assertThat(coord.post("/api/pagamenti/" + pagamento + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            var s = stato(segr, cassa);
            assertThat(mappa(s.get("corrente"))).containsEntry("nascosti", true);
            var c = conti(s);
            assertThat(c).containsEntry("quanteUscite", 1).containsEntry("attesi", null).containsEntry("usciti", null);
            assertThat(mappa(s.get("corrente")).get("contanti")).isNull();
            // al confronto gli attesi si vedono, con l'uscita
            var esito = json(segr.post("/api/cassa/casse/" + cassa + "/confronta", "{\"contati\":55}"));
            var cc = mappa(mappa(esito.get("sessione")).get("conti"));
            assertThat(num(cc.get("usciti"))).isEqualTo(45);
            assertThat(num(cc.get("attesi"))).isEqualTo(num(cc.get("fondo")) - 45);
            assertThat(num(esito.get("differenza"))).isEqualTo(55 - num(cc.get("attesi")));
            chiudiPari(segr, cassa, 100);
        } finally {
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
        }
    }

    /**
     * Il limite di tempo per annullare un pagamento o un addebito (sempre, in giornata, fino alla chiusura della cassa): oltre il limite 409
     * su due righe; con «Annullare senza limite di tempo» passa; il conto dice se si può annullare e perché no, solo a chi ha «Annullare pagamenti».
     */
    @Test
    @Order(12)
    void ilLimiteDiTempoPerAnnullare() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        try {
            orologio.alle("2031-04-07T07:00");
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
            String cassa = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
            azzera(segr, cassa);
            String elia = persona(segr, "Elia");
            String corpo = annulloCon(coord);

            // in giornata: lo stesso giorno (anche la sera tardi) sì, il giorno dopo no, neanche per pochi minuti
            impostaLimite(admin, "GIORNATA");
            orologio.alle("2031-04-07T09:00");
            String oggi = paga(segr, elia, "Contanti", 10);
            orologio.alle("2031-04-07T23:30");
            String tardi = paga(segr, elia, "Bancomat", 20);
            String addebitoTardi = creaId(segr, "/api/pagamenti/addebiti", "{\"personaId\":\"" + elia + "\",\"descrizione\":\"Extra\",\"importo\":7,\"scadenza\":\"2031-12-31\"}");
            assertThat(pagamentoDelConto(coord, elia, oggi)).containsEntry("annullabile", true).containsEntry("bloccoAnnullo", null);
            assertThat(coord.post("/api/pagamenti/" + oggi + "/annulla", corpo).statusCode()).isEqualTo(204);
            assertThat(pagamentoDelConto(coord, elia, oggi)).containsEntry("annullabile", false).containsEntry("bloccoAnnullo", null);
            orologio.alle("2031-04-08T00:10");
            var blocco = coord.post("/api/pagamenti/" + tardi + "/annulla", corpo);
            assertBloccoADueRighe(blocco);
            assertThat((String) json(blocco).get("detail")).isEqualTo("Non si può più annullare: il pagamento è di un altro giorno.\nChiedi a chi può annullare senza limite di tempo: di solito la direzione.");
            var dto = pagamentoDelConto(coord, elia, tardi);
            assertThat(dto).containsEntry("annullabile", false).containsEntry("bloccoAnnullo", json(blocco).get("detail"));
            assertThat(pagamentoDelConto(admin, elia, tardi)).containsEntry("annullabile", true).containsEntry("bloccoAnnullo", null);
            // chi non può annullare non riceve niente
            assertThat(pagamentoDelConto(segr, elia, tardi)).containsEntry("annullabile", null).containsEntry("bloccoAnnullo", null);
            assertThat(addebitoDelConto(segr, elia, addebitoTardi)).containsEntry("annullabile", null);
            // il giorno è quello di Roma, non quello di Greenwich: dopo mezzanotte (a Roma) il giorno nuovo è già cominciato
            orologio.alle("2031-04-08T00:30");
            String dopoMezzanotte = paga(segr, elia, "Contanti", 9);
            orologio.alle("2031-04-08T09:00");
            assertThat(coord.post("/api/pagamenti/" + dopoMezzanotte + "/annulla", corpo).statusCode()).isEqualTo(204);
            // l'addebito segue la giornata; con «fino alla chiusura della cassa» vale lo stesso
            assertThat(addebitoDelConto(coord, elia, addebitoTardi)).containsEntry("annullabile", false);
            var bloccoAddebito = coord.post("/api/pagamenti/addebiti/" + addebitoTardi + "/annulla", corpo);
            assertBloccoADueRighe(bloccoAddebito);
            assertThat((String) json(bloccoAddebito).get("detail")).startsWith("Non si può più annullare: l'addebito è di un altro giorno.\n");
            impostaLimite(admin, "CHIUSURA_CASSA");
            assertBloccoADueRighe(coord.post("/api/pagamenti/addebiti/" + addebitoTardi + "/annulla", corpo));
            // con il permesso si passa
            assertThat(admin.post("/api/pagamenti/addebiti/" + addebitoTardi + "/annulla", annulloAddebitoCon(admin)).statusCode()).isEqualTo(204);
            assertThat(admin.post("/api/pagamenti/" + tardi + "/annulla", annulloCon(admin)).statusCode()).isEqualTo(204);

            // fino alla chiusura della cassa: nella sessione aperta sì; dopo la chiusura, anche lo stesso giorno, no
            impostaLimite(admin, "CHIUSURA_CASSA");
            orologio.alle("2031-04-09T08:00");
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            orologio.alle("2031-04-09T09:00");
            String chiuso = paga(segr, elia, "Contanti", 12);
            String senzaCassa = paga(segr, elia, "Bancomat", 13);
            assertThat(pagamentoDelConto(coord, elia, chiuso)).containsEntry("annullabile", true);
            orologio.alle("2031-04-09T12:00");
            chiudiPari(segr, cassa, 100);
            orologio.alle("2031-04-09T12:30");
            String dopoLaChiusura = paga(segr, elia, "Contanti", 14); // fatto a cassa chiusa: è nella sessione dopo
            assertThat(pagamentoDelConto(coord, elia, dopoLaChiusura)).containsEntry("annullabile", true);
            assertThat(pagamentoDelConto(coord, elia, chiuso)).containsEntry("annullabile", false)
                .containsEntry("bloccoAnnullo", "Non si può più annullare: il pagamento è in una cassa già chiusa.\nChiedi a chi può annullare senza limite di tempo: di solito la direzione.");
            var chiusoBlocco = coord.post("/api/pagamenti/" + chiuso + "/annulla", corpo);
            assertBloccoADueRighe(chiusoBlocco);
            assertThat((String) json(chiusoBlocco).get("detail")).startsWith("Non si può più annullare: il pagamento è in una cassa già chiusa.\n");
            assertBloccoADueRighe(coord.post("/api/pagamenti/" + senzaCassa + "/annulla", corpo)); // vale anche per carte e bancomat
            assertThat(coord.post("/api/pagamenti/" + dopoLaChiusura + "/annulla", corpo).statusCode()).isEqualTo(204);
            // chi ha il permesso annulla anche dopo la chiusura: i contanti escono dalla cassa di oggi
            assertThat(admin.post("/api/pagamenti/" + chiuso + "/annulla", annulloCon(admin)).statusCode()).isEqualTo(204);
            assertThat(db.queryForObject("select importo from uscita where pagamento_id = ? and annullato_il is null", java.math.BigDecimal.class, java.util.UUID.fromString(chiuso)).doubleValue()).isEqualTo(12);
            // il bancomat dopo la chiusura non muove il cassetto: nessuna uscita
            assertThat(admin.post("/api/pagamenti/" + senzaCassa + "/annulla", annulloCon(admin)).statusCode()).isEqualTo(204);
            assertThat(db.queryForObject("select count(*) from uscita where pagamento_id = ?", Long.class, java.util.UUID.fromString(senzaCassa))).isEqualTo(0);

            // sempre: nessun limite
            impostaLimite(admin, "SEMPRE");
            orologio.alle("2031-04-12T10:00");
            String vecchio = paga(segr, elia, "Contanti", 5);
            orologio.alle("2031-05-20T10:00");
            assertThat(pagamentoDelConto(coord, elia, vecchio)).containsEntry("annullabile", true);
            assertThat(coord.post("/api/pagamenti/" + vecchio + "/annulla", corpo).statusCode()).isEqualTo(204);
        } finally {
            impostaLimite(admin, "SEMPRE");
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
        }
    }

    private static double nettoContanti(ClientApi c, String da, String a) throws Exception {
        var r = c.get("/api/pagamenti/incassi?da=" + da + "&a=" + a);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return elenco(json(r).get("perMetodo")).stream().filter(m -> Boolean.TRUE.equals(m.get("contanti"))).mapToDouble(m -> num(m.get("importo")) - num(m.get("uscite"))).sum();
    }

    /**
     * Incassi con un metodo contanti eliminato prima dell'annullo: l'uscita di restituzione porta la copia, finisce nella stessa riga
     * del pagamento (metodo senza id, riconosciuto dal nome della copia) e i contanti del periodo fanno zero; il giorno del
     * pagamento restano tutti, il giorno dell'annullo escono.
     */
    @Test
    @Order(15)
    void gliIncassiRiconosconoIlMetodoEliminatoDallaCopia() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        try {
            orologio.alle("2031-07-07T07:00");
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
            impostaLimite(admin, "SEMPRE");
            String cassa = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
            azzera(segr, cassa);
            String gina = persona(segr, "Gina");
            String mio = "Contanti eliminato " + java.util.UUID.randomUUID().toString().substring(0, 6);
            String mioId = creaId(admin, "/api/pagamenti/metodi", "{\"nome\":\"" + mio + "\",\"contanti\":true}");
            orologio.alle("2031-07-07T09:00");
            String normale = paga(segr, gina, "Contanti", 30);
            orologio.alle("2031-07-07T09:05");
            String delMetodo = paga(segr, gina, mio, 8);
            orologio.alle("2031-07-07T18:00");
            chiudiPari(segr, cassa, 100);
            assertThat(admin.delete("/api/pagamenti/metodi/" + mioId).statusCode()).isEqualTo(204);
            orologio.alle("2031-07-08T09:00");
            assertThat(coord.post("/api/pagamenti/" + normale + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);
            assertThat(coord.post("/api/pagamenti/" + delMetodo + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);

            assertThat(nettoContanti(segr, "2031-07-07", "2031-07-07")).isEqualTo(38);
            assertThat(nettoContanti(segr, "2031-07-08", "2031-07-08")).isEqualTo(-38);
            assertThat(nettoContanti(segr, "2031-07-07", "2031-07-08")).isEqualTo(0);
            var righe = elenco(json(segr.get("/api/pagamenti/incassi?da=2031-07-07&a=2031-07-08")).get("perMetodo"));
            // la riga del metodo eliminato è una sola: entrata e restituzione, senza id, con il nome della copia
            var riga = righe.stream().filter(m -> mio.equals(m.get("metodo"))).toList();
            assertThat(riga).hasSize(1);
            assertThat(riga.getFirst()).containsEntry("metodoId", null).containsEntry("contanti", true);
            assertThat(num(riga.getFirst().get("importo"))).isEqualTo(8);
            assertThat(num(riga.getFirst().get("uscite"))).isEqualTo(8);
        } finally {
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
        }
    }

    /**
     * Pagamento misto (30 € contanti + 15 € bancomat) annullato dopo la chiusura (decisione del 30/11/2026): resta tra le entrate del suo
     * giorno solo per i contanti, compensato dall'uscita di restituzione; la parte su bancomat esce dai conti. Sul periodo i totali per metodo
     * tornano a zero. La chiusura fatta non cambia; riaperta e richiusa, la sessione ha solo i 30 € in contanti.
     */
    @Test
    @Order(16)
    void unPagamentoMistoAnnullatoDopoLaChiusuraResteSoloPerIContanti() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        try {
            orologio.alle("2031-09-01T07:00");
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
            impostaLimite(admin, "SEMPRE");
            String cassa = (String) elenco(json(admin.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");
            azzera(segr, cassa);
            String ugo = persona(segr, "Ugo");
            orologio.alle("2031-09-01T08:00");
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            orologio.alle("2031-09-01T09:00");
            String misto = pagaMisto(segr, ugo, 30, 15);
            orologio.alle("2031-09-01T18:00");
            String chiusa = chiudiPari(segr, cassa, 100);
            var prima = json(segr.get("/api/cassa/sessioni/" + chiusa));

            orologio.alle("2031-09-02T10:00");
            assertThat(coord.post("/api/pagamenti/" + misto + "/annulla", annulloCon(coord)).statusCode()).isEqualTo(204);

            // il giorno del pagamento: solo i contanti, con la pillola; il bancomat non c'è
            var giorno1 = json(segr.get("/api/pagamenti/incassi?da=2031-09-01&a=2031-09-01"));
            assertThat(totaleMetodo(giorno1, "Contanti", "importo")).isEqualTo(30);
            assertThat(totaleMetodo(giorno1, "Contanti", "uscite")).isEqualTo(0);
            assertThat(totaleMetodo(giorno1, "Bancomat", "importo")).isEqualTo(0);
            assertThat(num(giorno1.get("totale"))).isEqualTo(30);
            var pagamento = elenco(giorno1.get("pagamenti")).stream().filter(p -> misto.equals(p.get("id"))).findFirst().orElseThrow();
            assertThat(pagamento).containsEntry("annullatoDopo", true);
            assertThat(num(pagamento.get("importo"))).isEqualTo(30);
            assertThat(num(pagamento.get("importoOriginale"))).isEqualTo(45);
            assertThat(elenco(pagamento.get("metodi"))).hasSize(1).first().satisfies(m -> assertThat(m).containsEntry("metodo", "Contanti").containsEntry("contanti", true));

            // il giorno dell'annullo: l'uscita di 30
            var giorno2 = json(segr.get("/api/pagamenti/incassi?da=2031-09-02&a=2031-09-02"));
            assertThat(totaleMetodo(giorno2, "Contanti", "uscite")).isEqualTo(30);
            assertThat(totaleMetodo(giorno2, "Bancomat", "uscite")).isEqualTo(0);
            assertThat(elenco(giorno2.get("uscite"))).hasSize(1).first().satisfies(u -> assertThat(num(u.get("importo"))).isEqualTo(30));

            // sul periodo che li comprende: totale e metodi a zero (entrate meno restituzioni)
            var periodo = json(segr.get("/api/pagamenti/incassi?da=2031-09-01&a=2031-09-02"));
            assertThat(totaleMetodo(periodo, "Contanti", "importo") - totaleMetodo(periodo, "Contanti", "uscite")).isEqualTo(0);
            assertThat(totaleMetodo(periodo, "Bancomat", "importo") - totaleMetodo(periodo, "Bancomat", "uscite")).isEqualTo(0);
            assertThat(num(periodo.get("totale")) - elenco(periodo.get("uscite")).stream().mapToDouble(u -> num(u.get("importo"))).sum()).isEqualTo(0);

            // la chiusura fatta non cambia: totali fotografati, attesi ed elenco (il pagamento intero, segnato annullato dopo)
            var dopo = json(segr.get("/api/cassa/sessioni/" + chiusa));
            assertThat(mappa(dopo.get("conti"))).isEqualTo(mappa(prima.get("conti")));
            assertThat(dopo.get("attesi")).isEqualTo(prima.get("attesi"));
            assertThat(elenco(mappa(dopo.get("conti")).get("perMetodo")).stream().filter(m -> "Bancomat".equals(m.get("metodo"))).findFirst().orElseThrow()).containsEntry("entrate", 15.0);
            assertThat(elenco(dopo.get("contanti"))).extracting(v -> v.get("id")).containsExactly(misto);
            assertThat(elenco(dopo.get("contanti")).getFirst()).containsEntry("annullatoDopo", true);

            // riaperta e richiusa: la sessione ha solo i contanti (30 in entrata, il bancomat è stornato) e gli attesi tornano al cassetto
            orologio.alle("2031-09-02T11:00");
            assertThat(coord.post("/api/cassa/sessioni/" + chiusa + "/riapri", "{\"motivo\":\"Contati male\"}").statusCode()).isEqualTo(200);
            var c = conti(stato(segr, cassa));
            assertThat(num(c.get("entrati"))).isEqualTo(30);
            assertThat(num(c.get("usciti"))).isEqualTo(30);
            assertThat(num(c.get("attesi"))).isEqualTo(num(c.get("fondo")));
            assertThat(elenco(c.get("perMetodo")).stream().filter(m -> "Bancomat".equals(m.get("metodo"))).mapToDouble(m -> num(m.get("entrate"))).sum()).isEqualTo(0);
            orologio.alle("2031-09-02T11:10");
            String richiusa = chiudiPari(segr, cassa, 100);
            var nuova = json(segr.get("/api/cassa/sessioni/" + richiusa));
            assertThat(num(mappa(nuova.get("conti")).get("entrati"))).isEqualTo(30);
            assertThat(elenco(nuova.get("contanti"))).filteredOn(v -> misto.equals(v.get("id"))).hasSize(1).first().satisfies(v -> assertThat(v).containsEntry("annullatoDopo", true));
        } finally {
            assertThat(admin.put("/api/cassa/impostazioni", RIMETTI_UNICA).statusCode()).isEqualTo(200);
        }
    }

    /** Un campo («importo», «uscite») della riga di un metodo nei totali degli incassi; 0 se la riga non c'è. */
    private static double totaleMetodo(Map<String, Object> incassi, String metodo, String campo) {
        return elenco(incassi.get("perMetodo")).stream().filter(m -> metodo.equals(m.get("metodo"))).mapToDouble(m -> num(m.get(campo))).sum();
    }

    private static final String BASE_CASSA = "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\","
        + "\"cieca\":true,\"tolleranza\":5,\"controllo\":\"OLTRE\",\"spese\":true,\"banca\":false,\"oreAvviso\":14}";

    private static double attesiInChiaro(ClientApi c, String cassa) throws Exception {
        return num(conti(stato(c, cassa)).get("attesi"));
    }

    private static String movimentoCassa(String tipo, double importo, Boolean forza) {
        return "{\"tipo\":\"" + tipo + "\",\"importo\":" + importo + (forza == null ? "" : ",\"forza\":" + forza) + "}";
    }

    /** Chiude quello che c'è da chiudere con i contati uguali agli attesi (cassa in chiaro); con attesi negativi o nulli riporta al fondo di base. */
    private static void chiudiConRipianamento(ClientApi c, String cassa) throws Exception {
        double attesi = attesiOra(c, cassa);
        if (attesi <= 0) {
            assertThat(c.post("/api/cassa/casse/" + cassa + "/movimenti", movimentoCassa("AGGIUNTA", 100 - attesi, null)).statusCode()).isEqualTo(200);
            attesi = attesiOra(c, cassa);
        }
        var r = c.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + attesi + ",\"lasciato\":" + Math.min(100, attesi) + "}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
    }

    /**
     * Decisioni del 05/12 (ADR 0035): in chiaro il versamento o la spesa oltre i contanti attesi avvisano con 409 senza
     * salvare (nemmeno la sessione aperta da sola) e «forza» registra lo stesso; con la conta alla cieca nessun avviso.
     */
    @Test
    @Order(17)
    void usciteOltreGliAttesiAvvisanoSoloSenzaContaAllaCieca() throws Exception {
        var segr = come("segreteria@demo.leone");
        var admin = come("admin@demo.leone");
        orologio.alle("2031-10-05T07:00");
        String cassa = (String) elenco(json(segr.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale")))
            .findFirst().orElseThrow().get("id");
        try {
            assertThat(admin.put("/api/cassa/impostazioni", BASE_CASSA.replace("\"cieca\":true", "\"cieca\":false")).statusCode()).isEqualTo(200);
            chiudiConRipianamento(segr, cassa);

            // nessuna sessione ancora aperta: si apre da sola col primo movimento (e, se si avvisa, non resta)
            orologio.alle("2031-10-05T09:10");
            assertThat(stato(segr, cassa)).containsEntry("aperta", false);
            double attesi = attesiInChiaro(segr, cassa);
            String oltre = String.format(java.util.Locale.ROOT, "%.2f", attesi + 30);

            // in chiaro: 409 con avviso e codice, il testo dice gli attesi e l'importo; nulla salvato, nemmeno la sessione aperta da sola
            var v = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimentoCassa("VERSAMENTO", attesi + 30, null));
            assertThat(v.statusCode()).as(v.body()).isEqualTo(409);
            var p = json(v);
            assertThat(p).containsEntry("avviso", true).containsEntry("codice", "CASSA_OLTRE_ATTESI");
            String detail = (String) p.get("detail");
            assertThat(detail).startsWith("Nel cassetto dovrebbero esserci ").contains("il versamento di ").contains(" li supera.\n")
                .endsWith("Se lo registri lo stesso, la differenza si vedrà alla chiusura.");
            assertThat(detail).contains(oltre.replace('.', ',') + "\u00a0€"); // importo con due decimali
            assertBloccoADueRighe(v);
            var s = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimentoCassa("SPESA", attesi + 30, false));
            assertThat(s.statusCode()).as(s.body()).isEqualTo(409);
            assertThat(json(s)).containsEntry("avviso", true).containsEntry("codice", "CASSA_OLTRE_ATTESI");
            assertThat((String) json(s).get("detail")).contains("la spesa di ");
            assertThat(stato(segr, cassa)).containsEntry("aperta", false);
            assertThat(elenco(mappa(stato(segr, cassa).get("corrente")).get("movimenti"))).isEmpty();

            // una aggiunta, anche grande, non chiede niente
            var agg = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimentoCassa("AGGIUNTA", 500, null));
            assertThat(agg.statusCode()).as(agg.body()).isEqualTo(200);
            double dopo = attesiInChiaro(segr, cassa);
            assertThat(dopo).isEqualTo(attesi + 500);

            // con «forza» si registra lo stesso: gli attesi vanno sotto zero
            var forzato = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimentoCassa("VERSAMENTO", dopo + 1, true));
            assertThat(forzato.statusCode()).as(forzato.body()).isEqualTo(200);
            assertThat(attesiInChiaro(segr, cassa)).isEqualTo(-1);

            // uguale agli attesi: nessun avviso (si riporta a 50 e si versa proprio 50)
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimentoCassa("AGGIUNTA", 51, null)).statusCode()).isEqualTo(200);
            var pari = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimentoCassa("SPESA", 50, null));
            assertThat(pari.statusCode()).as(pari.body()).isEqualTo(200);
            assertThat(attesiInChiaro(segr, cassa)).isZero();

            // attesi a zero: il testo non parla di una cifra da superare
            var zero = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimentoCassa("VERSAMENTO", 5, null));
            assertThat(zero.statusCode()).as(zero.body()).isEqualTo(409);
            assertThat((String) json(zero).get("detail")).startsWith("Nel cassetto non dovrebbero esserci contanti: il versamento di 5,00\u00a0€ è di troppo.\n");

            // con la conta alla cieca nessun avviso: si registra subito, la differenza emerge alla chiusura
            assertThat(admin.put("/api/cassa/impostazioni", BASE_CASSA).statusCode()).isEqualTo(200);
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimentoCassa("VERSAMENTO", 5, null)).statusCode()).isEqualTo(200);
            var spesaCieca = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimentoCassa("SPESA", 5000, null));
            assertThat(spesaCieca.statusCode()).as(spesaCieca.body()).isEqualTo(200);
            assertThat(spesaCieca.body()).doesNotContain("CASSA_OLTRE_ATTESI");
        } finally {
            // si torna alle scelte di base, con la cassa chiusa, anche se una verifica è fallita
            assertThat(admin.put("/api/cassa/impostazioni", BASE_CASSA.replace("\"cieca\":true", "\"cieca\":false")).statusCode()).isEqualTo(200);
            chiudiConRipianamento(segr, cassa);
            assertThat(admin.put("/api/cassa/impostazioni", BASE_CASSA).statusCode()).isEqualTo(200);
        }
    }
}
