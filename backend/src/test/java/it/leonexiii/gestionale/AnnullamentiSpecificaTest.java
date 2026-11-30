package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assumptions.assumeThat;

import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Annullamenti con motivo (ADR 0031), scritti dalla specifica (ADR, brief B1-B4 del piano, regole di dominio) e non
 * dall'implementazione: voci dei motivi e impostazioni, motivo obbligatorio e facoltativo per ogni tipo, «Altro» e il
 * testo (300 caratteri), certificato senza testo libero, limite di tempo e permesso per superarlo, contanti annullati
 * dopo la chiusura della cassa, catena degli annulli, PDF della ricevuta, certificato «non più valido» (tornello,
 * scadenze, promemoria), permessi e elenco degli annullamenti.
 *
 * Ogni test crea le sue persone. Le regole che cambia (limite di tempo, impostazioni della cassa) le rimette com'erano.
 * I test di cassa lavorano su casse nuove (impostazione «una cassa per postazione») e in date lontane, così le
 * sessioni delle altre prove non cambiano.
 */
@SuppressWarnings("unchecked")
class AnnullamentiSpecificaTest extends ProvaApi {

    private static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    private static final String DELFINO_GIALLO = "00000000-0000-0000-0000-000000000615";
    private static final String PERSONA_COORDINATORE = "00000000-0000-0000-0000-000000000102";
    private static final List<String> AMBITI = List.of("PAGAMENTO", "ADDEBITO", "RICEVUTA", "ABBONAMENTO", "TESSERAMENTO", "CERTIFICATO");

    @Autowired
    JdbcTemplate db;

    @Autowired
    AmbienteDiProva.CasellaFinta casella;

    /** Qualunque cosa succeda, il limite di tempo torna a «sempre» (di partenza). */
    @AfterEach
    void rimettoLeRegole() throws Exception {
        var admin = come("admin@demo.leone");
        admin.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"SEMPRE\"}");
    }

    // ── Aiuti ─────────────────────────────────────────────────────────────────────────────────────────────────────

    private static String sfx() {
        return UUID.randomUUID().toString().substring(0, 6);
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

    private static String lungo(int n) {
        return "a".repeat(n);
    }

    private String persona(ClientApi segr, String nome) throws Exception {
        return creaId(segr, "/api/clienti", "{\"nome\":\"" + nome + "\",\"cognome\":\"Annullo\",\"dataNascita\":\"1985-02-03\"}");
    }

    private String addebito(ClientApi c, String persona, String descrizione, double importo) throws Exception {
        return creaId(c, "/api/pagamenti/addebiti", "{\"personaId\":\"" + persona + "\",\"descrizione\":\"" + descrizione + "\",\"importo\":" + importo + "}");
    }

    private String paga(ClientApi c, String persona, String metodo, double importo) throws Exception {
        String a = addebito(c, persona, "Ingresso", importo);
        var r = crea(c, "/api/pagamenti", "{\"paganteId\":\"" + persona + "\",\"addebiti\":[\"" + a + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(c, metodo) + "\",\"importo\":" + importo + "}]}");
        return (String) r.get("id");
    }

    private String pagaMisto(ClientApi c, String persona, double contanti, double bancomat) throws Exception {
        String a = addebito(c, persona, "Corso", contanti + bancomat);
        return (String) crea(c, "/api/pagamenti", "{\"paganteId\":\"" + persona + "\",\"addebiti\":[\"" + a + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(c, "Contanti") + "\",\"importo\":" + contanti + "},{\"metodoId\":\"" + metodoPagamento(c, "Bancomat") + "\",\"importo\":" + bancomat + "}]}")
            .get("id");
    }

    private static List<Map<String, Object>> voci(ClientApi c, String ambito) throws Exception {
        var r = c.get("/api/annullamenti/motivi?ambito=" + ambito);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return lista(r).stream().map(ProvaApi::mappa).toList();
    }

    private static String idVoce(ClientApi c, String ambito, String testo) throws Exception {
        return (String) voci(c, ambito).stream().filter(v -> testo.equals(v.get("testo"))).findFirst()
            .orElseThrow(() -> new AssertionError("Manca la voce «" + testo + "» per " + ambito)).get("id");
    }

    private static String altro(ClientApi c, String ambito) throws Exception {
        return (String) voci(c, ambito).stream().filter(v -> Boolean.TRUE.equals(v.get("conTesto"))).findFirst()
            .orElseThrow(() -> new AssertionError("Manca la voce «Altro» per " + ambito)).get("id");
    }

    private static Map<String, Object> conto(ClientApi c, String persona) throws Exception {
        var r = c.get("/api/pagamenti/persone/" + persona);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    private static Map<String, Object> pagamentoDi(ClientApi c, String persona, String id) throws Exception {
        return elenco(conto(c, persona).get("pagamenti")).stream().filter(p -> id.equals(p.get("id"))).findFirst().orElseThrow();
    }

    private static Map<String, Object> addebitoDi(ClientApi c, String persona, String id) throws Exception {
        return elenco(conto(c, persona).get("addebiti")).stream().filter(p -> id.equals(p.get("id"))).findFirst().orElseThrow();
    }

    private static List<Map<String, Object>> ricevuteDi(ClientApi c, String pagamento) throws Exception {
        var r = c.get("/api/ricevute?pagamentoId=" + pagamento);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return lista(r).stream().map(ProvaApi::mappa).toList();
    }

    private static List<Map<String, Object>> emetti(ClientApi c, String pagamento, String modo) throws Exception {
        var r = c.post("/api/ricevute", "{\"pagamentoId\":\"" + pagamento + "\"" + (modo == null ? "" : ",\"modo\":\"" + modo + "\"") + "}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return lista(r).stream().map(ProvaApi::mappa).toList();
    }

    private static void impostaLimite(ClientApi admin, String limite) throws Exception {
        var r = admin.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"" + limite + "\"}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
    }

    private static String testoPdf(byte[] pdf) throws Exception {
        var reader = new com.lowagie.text.pdf.PdfReader(pdf);
        var estrattore = new com.lowagie.text.pdf.parser.PdfTextExtractor(reader);
        var sb = new StringBuilder();
        for (int i = 1; i <= reader.getNumberOfPages(); i++) sb.append(estrattore.getTextFromPage(i)).append(' ');
        reader.close();
        return sb.toString().replaceAll("\\s+", " ");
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
        var r = admin.post("/api/account", "{\"nome\":\"Prova\",\"cognome\":\"Tester" + s + "\",\"email\":\"" + email + "\"}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        String accountId = (String) json(r).get("accountId");
        String temporanea = (String) json(r).get("password");
        if (codice != null) crea(admin, "/api/ruoli/" + codice + "/assegnazioni", "{\"accountId\":\"" + accountId + "\"}");
        var c = come(email, temporanea);
        assertThat(c.put("/api/me/password", "{\"attuale\":\"" + temporanea + "\",\"nuova\":\"unaPasswordLunga1\"}").statusCode()).isEqualTo(204);
        return c;
    }

    // ── Le voci dei motivi ────────────────────────────────────────────────────────────────────────────────────────

    @Test
    void leVociDiPartenzaPerAmbito() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var attese = Map.of(
            "PAGAMENTO", List.of("Registrato due volte", "Importo sbagliato", "Persona sbagliata", "Metodo di pagamento sbagliato", "Il cliente ha rinunciato", "Altro"),
            "ADDEBITO", List.of("Registrato due volte", "Importo sbagliato", "Persona sbagliata", "Il cliente ha rinunciato", "Altro"),
            "RICEVUTA", List.of("Registrato due volte", "Importo sbagliato", "Persona sbagliata", "Intestata alla persona sbagliata", "Dati sbagliati", "Altro"),
            "ABBONAMENTO", List.of("Registrato due volte", "Persona sbagliata", "Date sbagliate", "Altro"),
            "TESSERAMENTO", List.of("Registrato due volte", "Persona sbagliata", "Date sbagliate", "Altro"),
            "CERTIFICATO", List.of("Registrato due volte", "Persona sbagliata", "Date sbagliate", "Tipo sbagliato"));
        for (var e : attese.entrySet()) {
            var v = voci(coord, e.getKey());
            assertThat(v).as(e.getKey()).extracting(x -> x.get("testo")).containsSubsequence(e.getValue().toArray());
            assertThat(v).allSatisfy(x -> assertThat(x).containsKeys("id", "testo", "conTesto"));
        }
        // «Altro» chiede il testo; per il certificato non esiste una voce che lo chieda
        for (String ambito : List.of("PAGAMENTO", "ADDEBITO", "RICEVUTA", "ABBONAMENTO", "TESSERAMENTO"))
            assertThat(voci(coord, ambito).stream().filter(x -> "Altro".equals(x.get("testo")))).as(ambito).anySatisfy(x -> assertThat(x).containsEntry("conTesto", true));
        assertThat(voci(coord, "CERTIFICATO")).allSatisfy(x -> assertThat(x).containsEntry("conTesto", false));
        // una voce di un ambito non compare negli altri
        assertThat(voci(coord, "PAGAMENTO")).extracting(x -> x.get("testo")).doesNotContain("Dati sbagliati", "Tipo sbagliato");
        assertThat(voci(coord, "CERTIFICATO")).extracting(x -> x.get("testo")).doesNotContain("Importo sbagliato", "Altro");
    }

    @Test
    void chiPuoLeggereLeVociDiUnAmbito() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        var senzaRuoli = accountCon(come("admin@demo.leone"), null);
        // soldi: «Annullare pagamenti»; scheda: «Clienti»
        for (String ambito : List.of("PAGAMENTO", "ADDEBITO", "RICEVUTA")) {
            assertThat(coord.get("/api/annullamenti/motivi?ambito=" + ambito).statusCode()).as(ambito).isEqualTo(200);
            assertThat(segr.get("/api/annullamenti/motivi?ambito=" + ambito).statusCode()).as("segreteria " + ambito).isEqualTo(403);
        }
        for (String ambito : List.of("ABBONAMENTO", "TESSERAMENTO", "CERTIFICATO")) {
            assertThat(coord.get("/api/annullamenti/motivi?ambito=" + ambito).statusCode()).as(ambito).isEqualTo(200);
            assertThat(segr.get("/api/annullamenti/motivi?ambito=" + ambito).statusCode()).as("segreteria " + ambito).isEqualTo(200);
        }
        for (String ambito : AMBITI) {
            assertThat(staff.get("/api/annullamenti/motivi?ambito=" + ambito).statusCode()).as("staff " + ambito).isEqualTo(403);
            assertThat(senzaRuoli.get("/api/annullamenti/motivi?ambito=" + ambito).statusCode()).as("senza ruoli " + ambito).isEqualTo(403);
            assertThat(anonimo().get("/api/annullamenti/motivi?ambito=" + ambito).statusCode()).as("anonimo " + ambito).isIn(401, 403);
        }
        assertThat(coord.get("/api/annullamenti/motivi?ambito=INVENTATO").statusCode()).isEqualTo(400);
    }

    @Test
    void leVociSiGestisconoNelleImpostazioniSoloConIlPermesso() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        var senzaRuoli = accountCon(admin, null);
        String corpoVoce = "{\"testo\":\"Voce di prova\",\"ambiti\":[\"PAGAMENTO\"],\"conTesto\":false}";
        for (var c : List.of(coord, segr, senzaRuoli)) {
            assertThat(c.get("/api/impostazioni/motivi-annullamento").statusCode()).isEqualTo(403);
            assertThat(c.post("/api/impostazioni/motivi-annullamento", corpoVoce).statusCode()).isEqualTo(403);
            assertThat(c.put("/api/impostazioni/motivi-annullamento/" + UUID.randomUUID(), corpoVoce).statusCode()).isEqualTo(403);
            assertThat(c.delete("/api/impostazioni/motivi-annullamento/" + UUID.randomUUID()).statusCode()).isEqualTo(403);
            assertThat(c.put("/api/impostazioni/motivi-annullamento/ordine", "{\"ids\":[]}").statusCode()).isEqualTo(403);
            assertThat(c.get("/api/impostazioni/annullamenti").statusCode()).isEqualTo(403);
            assertThat(c.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"GIORNATA\"}").statusCode()).isEqualTo(403);
        }
        assertThat(anonimo().get("/api/impostazioni/motivi-annullamento").statusCode()).isIn(401, 403);
        // il limite non è cambiato da nessuno dei tentativi
        assertThat(json(admin.get("/api/impostazioni/annullamenti"))).containsEntry("limitePagamenti", "SEMPRE");
    }

    @Test
    void creareModificareRiordinareEdEliminareUnaVoce() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        String nome = "Voce prova " + sfx();
        var r = admin.post("/api/impostazioni/motivi-annullamento", "{\"testo\":\"" + nome + "\",\"ambiti\":[\"PAGAMENTO\",\"ADDEBITO\"],\"conTesto\":false}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        String id = (String) json(r).get("id");
        // vale per i suoi ambiti e per gli altri no
        assertThat(voci(coord, "PAGAMENTO")).extracting(x -> x.get("testo")).contains(nome);
        assertThat(voci(coord, "ADDEBITO")).extracting(x -> x.get("testo")).contains(nome);
        assertThat(voci(coord, "RICEVUTA")).extracting(x -> x.get("testo")).doesNotContain(nome);
        // le scelte non valide dicono cosa non va
        assertThat(admin.post("/api/impostazioni/motivi-annullamento", "{\"testo\":\"  \",\"ambiti\":[\"PAGAMENTO\"],\"conTesto\":false}").statusCode()).isEqualTo(400);
        assertThat(admin.post("/api/impostazioni/motivi-annullamento", "{\"testo\":\"" + lungo(81) + "\",\"ambiti\":[\"PAGAMENTO\"],\"conTesto\":false}").statusCode()).isEqualTo(400);
        assertThat(admin.post("/api/impostazioni/motivi-annullamento", "{\"testo\":\"Ambito finto\",\"ambiti\":[\"INVENTATO\"],\"conTesto\":false}").statusCode()).isEqualTo(400);
        // una voce che chiede il testo non può valere per il certificato (dati sulla salute)
        assertThat(admin.post("/api/impostazioni/motivi-annullamento", "{\"testo\":\"Altro certificato\",\"ambiti\":[\"CERTIFICATO\"],\"conTesto\":true}").statusCode()).isEqualTo(400);
        assertThat(admin.post("/api/impostazioni/motivi-annullamento", "{\"testo\":\"Altro misto\",\"ambiti\":[\"ABBONAMENTO\",\"CERTIFICATO\"],\"conTesto\":true}").statusCode()).isEqualTo(400);
        assertThat(admin.put("/api/impostazioni/motivi-annullamento/" + id,
            "{\"testo\":\"" + nome + "\",\"ambiti\":[\"PAGAMENTO\",\"CERTIFICATO\"],\"conTesto\":true,\"attivo\":true}").statusCode()).isEqualTo(400);

        // spenta, non si offre più e non si può scegliere
        String nuovoNome = nome + " bis";
        var spenta = admin.put("/api/impostazioni/motivi-annullamento/" + id,
            "{\"testo\":\"" + nuovoNome + "\",\"ambiti\":[\"PAGAMENTO\",\"ADDEBITO\"],\"conTesto\":false,\"attivo\":false}");
        assertThat(spenta.statusCode()).as(spenta.body()).isEqualTo(200);
        assertThat(voci(coord, "PAGAMENTO")).extracting(x -> x.get("testo")).doesNotContain(nome, nuovoNome);
        var segr = come("segreteria@demo.leone");
        String persona = persona(segr, "Voce");
        String pag = paga(segr, persona, "Contanti", 10);
        var no = coord.post("/api/pagamenti/" + pag + "/annulla", corpo(id, null));
        assertThat(no.statusCode()).as(no.body()).isEqualTo(400);
        assertThat(pagamentoDi(coord, persona, pag).get("annullatoIl")).isNull();

        // il riordino: l'elenco delle impostazioni segue il nuovo ordine, poi si rimette com'era
        var prima = elenco(lista(admin.get("/api/impostazioni/motivi-annullamento"))).stream().map(x -> (String) x.get("id")).toList();
        var rovesciato = new ArrayList<>(prima);
        Collections.reverse(rovesciato);
        var ordinato = admin.put("/api/impostazioni/motivi-annullamento/ordine", "{\"ids\":[\"" + String.join("\",\"", rovesciato) + "\"]}");
        assertThat(ordinato.statusCode()).as(ordinato.body()).isBetween(200, 299);
        try {
            assertThat(elenco(lista(admin.get("/api/impostazioni/motivi-annullamento"))).stream().map(x -> (String) x.get("id")).toList()).isEqualTo(rovesciato);
            var vociPagamento = voci(coord, "PAGAMENTO").stream().map(x -> (String) x.get("id")).toList();
            var attese = rovesciato.stream().filter(vociPagamento::contains).toList();
            assertThat(vociPagamento).as("l'ordine vale anche per chi sceglie").isEqualTo(attese);
        } finally {
            assertThat(admin.put("/api/impostazioni/motivi-annullamento/ordine", "{\"ids\":[\"" + String.join("\",\"", prima) + "\"]}").statusCode()).isBetween(200, 299);
        }

        // si elimina sempre, anche se è stata usata: gli annulli passati tengono la copia (qui, su un'altra voce di prova)
        assertThat(admin.delete("/api/impostazioni/motivi-annullamento/" + id).statusCode()).isEqualTo(204);
        assertThat(elenco(lista(admin.get("/api/impostazioni/motivi-annullamento"))).stream().map(x -> x.get("id"))).doesNotContain(id);
        assertThat(admin.delete("/api/impostazioni/motivi-annullamento/" + UUID.randomUUID()).statusCode()).isEqualTo(404);
    }

    @Test
    void altroRichiestoDalSistemaNonSiEliminaNeSiSpegneMaQuelloDegliAltriAmbitiSi() throws Exception {
        var admin = come("admin@demo.leone");
        var tutte = elenco(lista(admin.get("/api/impostazioni/motivi-annullamento")));
        var sistema = tutte.stream().filter(v -> Boolean.TRUE.equals(v.get("diSistema"))).toList();
        assertThat(sistema).as("«Altro» di pagamento, addebito e ricevuta").hasSize(1);
        var altroSistema = sistema.getFirst();
        assertThat((List<Object>) altroSistema.get("ambiti")).containsExactlyInAnyOrder("PAGAMENTO", "ADDEBITO", "RICEVUTA");
        assertThat(altroSistema).containsEntry("conTesto", true).containsEntry("eliminabile", false);
        assertThat(String.valueOf(altroSistema.get("motivoBlocco")).split("\n")).as("il perché su due righe").hasSize(2);
        String url = "/api/impostazioni/motivi-annullamento/" + altroSistema.get("id");
        assertBloccoADueRighe(admin.delete(url));
        assertBloccoADueRighe(admin.put(url, "{\"testo\":\"" + altroSistema.get("testo") + "\",\"ambiti\":[\"PAGAMENTO\",\"ADDEBITO\",\"RICEVUTA\"],\"conTesto\":true,\"attivo\":false}"));
        assertThat(elenco(lista(admin.get("/api/impostazioni/motivi-annullamento"))).stream().filter(v -> altroSistema.get("id").equals(v.get("id"))).findFirst().orElseThrow())
            .containsEntry("attivo", true);

        // l'«Altro» degli ambiti con motivo facoltativo si elimina: lo provo su una voce uguale, creata qui (quella vera serve agli altri test)
        String mia = (String) crea(admin, "/api/impostazioni/motivi-annullamento",
            "{\"testo\":\"Altro prova " + sfx() + "\",\"ambiti\":[\"ABBONAMENTO\",\"TESSERAMENTO\"],\"conTesto\":true}").get("id");
        assertThat(elenco(lista(admin.get("/api/impostazioni/motivi-annullamento"))).stream().filter(v -> mia.equals(v.get("id"))).findFirst().orElseThrow())
            .containsEntry("eliminabile", true).containsEntry("motivoBlocco", null);
        assertThat(admin.delete("/api/impostazioni/motivi-annullamento/" + mia).statusCode()).isEqualTo(204);
    }

    @Test
    void ilLimiteDiTempoSiLeggeEsiCambiaConLoStessoPermesso() throws Exception {
        var admin = come("admin@demo.leone");
        assertThat(json(admin.get("/api/impostazioni/annullamenti"))).containsEntry("limitePagamenti", "SEMPRE");
        for (String l : List.of("GIORNATA", "CHIUSURA_CASSA", "SEMPRE")) {
            impostaLimite(admin, l);
            assertThat(json(admin.get("/api/impostazioni/annullamenti"))).containsEntry("limitePagamenti", l);
        }
        assertThat(admin.put("/api/impostazioni/annullamenti", "{\"limitePagamenti\":\"MAI\"}").statusCode()).isEqualTo(400);
        assertThat(admin.put("/api/impostazioni/annullamenti", "{}").statusCode()).isEqualTo(400);
        assertThat(json(admin.get("/api/impostazioni/annullamenti"))).containsEntry("limitePagamenti", "SEMPRE");
    }

    @Test
    void iDuePermessiNuoviEIlLoroPuntoDiPartenza() throws Exception {
        var admin = come("admin@demo.leone");
        var pagina = json(admin.get("/api/ruoli"));
        var catalogo = elenco(pagina.get("permessi"));
        assertThat(catalogo.stream().filter(p -> "ANNULLA_SENZA_LIMITE".equals(p.get("codice"))).findFirst().orElseThrow())
            .containsEntry("gruppo", "Clienti e accessi").containsEntry("nome", "Annullare senza limite di tempo");
        assertThat(catalogo.stream().filter(p -> "ANNULLAMENTI_ELENCO".equals(p.get("codice"))).findFirst().orElseThrow())
            .containsEntry("gruppo", "Clienti e accessi").containsEntry("nome", "Vedere gli annullamenti");
        var ruoli = elenco(pagina.get("ruoli"));
        for (var ruolo : ruoli) {
            var permessi = (List<Object>) ruolo.get("permessi");
            String codice = (String) ruolo.get("codice");
            if (permessi.contains("RUOLI")) assertThat(permessi).as(codice).contains("ANNULLA_SENZA_LIMITE", "ANNULLAMENTI_ELENCO");
        }
        var coordinatore = ruoli.stream().filter(r -> "COORDINATORE".equals(r.get("codice"))).findFirst().orElseThrow();
        assertThat((List<Object>) coordinatore.get("permessi")).contains("ANNULLAMENTI_ELENCO").doesNotContain("ANNULLA_SENZA_LIMITE");
        for (String codice : List.of("SEGRETERIA", "STAFF")) {
            var r = ruoli.stream().filter(x -> codice.equals(x.get("codice"))).findFirst().orElseThrow();
            assertThat((List<Object>) r.get("permessi")).as(codice).doesNotContain("ANNULLA_SENZA_LIMITE", "ANNULLAMENTI_ELENCO");
        }
        // l'admin non ha righe nei ruoli ma ha tutto
        var admin1 = json(admin.get("/api/me"));
        assertThat(admin1).containsEntry("admin", true);
        assertThat((List<Object>) admin1.get("permessi")).contains("ANNULLA_SENZA_LIMITE", "ANNULLAMENTI_ELENCO");
        var coord1 = json(come("coordinatore@demo.leone").get("/api/me"));
        assertThat((List<Object>) coord1.get("permessi")).contains("ANNULLAMENTI_ELENCO").doesNotContain("ANNULLA_SENZA_LIMITE");
    }

    // ── Annullare un pagamento ────────────────────────────────────────────────────────────────────────────────────

    @Test
    void ilPagamentoSiAnnullaConUnaVoceEIlConsensoDelPermesso() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-07T10:00");
        String anna = persona(segr, "Anna");
        String pag = paga(segr, anna, "Contanti", 45);
        String importoSbagliato = idVoce(coord, "PAGAMENTO", "Importo sbagliato");
        String url = "/api/pagamenti/" + pag + "/annulla";

        // chi non ha «Annullare pagamenti» non annulla, anche con un corpo giusto
        assertThat(segr.post(url, corpo(importoSbagliato, null)).statusCode()).isEqualTo(403);
        assertThat(anonimo().post(url, corpo(importoSbagliato, null), false).statusCode()).isIn(401, 403);
        // il motivo è obbligatorio
        var senza = coord.post(url, "{}");
        assertThat(senza.statusCode()).as(senza.body()).isEqualTo(400);
        assertThat(detail(senza)).contains("Scegli il motivo");
        assertThat(coord.post(url, corpo(null, "Un testo ma nessuna voce")).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(UUID.randomUUID().toString(), null)).statusCode()).isEqualTo(400);
        // una voce di un altro ambito non vale
        var altroAmbito = coord.post(url, corpo(idVoce(coord, "RICEVUTA", "Intestata alla persona sbagliata"), null));
        assertThat(altroAmbito.statusCode()).as(altroAmbito.body()).isEqualTo(400);
        assertThat(detail(altroAmbito)).contains("non vale");
        // dopo tutti i rifiuti il pagamento è com'era
        var intatto = pagamentoDi(coord, anna, pag);
        assertThat(intatto.get("annullatoIl")).isNull();
        assertThat(mappa(conto(coord, anna).get("totali"))).containsEntry("daPagare", 0.0);

        // con una voce: la copia del testo, l'autore, nessun testo libero; l'addebito torna da pagare
        assertThat(coord.post(url, corpo(importoSbagliato, null)).statusCode()).isEqualTo(204);
        var annullato = pagamentoDi(coord, anna, pag);
        assertThat(annullato.get("annullatoIl")).isNotNull();
        assertThat(annullato).containsEntry("motivoVoce", "Importo sbagliato").containsEntry("annullatoDa", "Paolo Galli").containsEntry("annulloAutomatico", false);
        assertThat(annullato.get("motivoTesto")).isNull();
        assertThat(mappa(conto(coord, anna).get("totali"))).containsEntry("daPagare", 45.0);
        // la segreteria vede l'annullo (voce e autore) ma non ha il potere: niente «annullabile» né blocco
        var visto = pagamentoDi(segr, anna, pag);
        assertThat(visto).containsEntry("motivoVoce", "Importo sbagliato").containsEntry("annullatoDa", "Paolo Galli");
        assertThat(visto.get("annullabile")).isNull();
        assertThat(visto.get("bloccoAnnullo")).isNull();
        // non si annulla due volte
        assertThat(coord.post(url, corpo(importoSbagliato, null)).statusCode()).isIn(400, 409);
    }

    @Test
    void altroChiedeIlTestoEIlTestoHaUnLimiteDi300Caratteri() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-08T10:00");
        String anna = persona(segr, "Altro");
        String altro = altro(coord, "PAGAMENTO");
        String pag = paga(segr, anna, "Contanti", 20);
        String url = "/api/pagamenti/" + pag + "/annulla";

        var senzaTesto = coord.post(url, corpo(altro, null));
        assertThat(senzaTesto.statusCode()).as(senzaTesto.body()).isEqualTo(400);
        assertThat(detail(senzaTesto)).contains("Altro");
        assertThat(coord.post(url, corpo(altro, "   ")).statusCode()).isEqualTo(400);
        var troppo = coord.post(url, corpo(altro, lungo(301)));
        assertThat(troppo.statusCode()).as(troppo.body()).isEqualTo(400);
        assertThat(detail(troppo)).contains("300");
        assertThat(pagamentoDi(coord, anna, pag).get("annullatoIl")).as("i rifiuti non toccano il pagamento").isNull();
        // 300 caratteri sono ammessi: voce «Altro» e testo libero
        var ok = coord.post(url, corpo(altro, lungo(300)));
        assertThat(ok.statusCode()).as(ok.body()).isEqualTo(204);
        assertThat(pagamentoDi(coord, anna, pag)).containsEntry("motivoVoce", "Altro").containsEntry("motivoTesto", lungo(300));
    }

    @Test
    void ilCorpoVecchioConIlSoloMotivoDiventaAltro() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-09T10:00");
        String anna = persona(segr, "Passaggio");
        String pag = paga(segr, anna, "Contanti", 20);
        assertThat(coord.post("/api/pagamenti/" + pag + "/annulla", "{\"motivo\":\"Errore di cassa\"}").statusCode()).isEqualTo(204);
        assertThat(pagamentoDi(coord, anna, pag)).containsEntry("motivoVoce", "Altro").containsEntry("motivoTesto", "Errore di cassa");
        // il vecchio corpo vuoto o con spazi resta un errore
        String altro = persona(segr, "Passaggio due");
        String pag2 = paga(segr, altro, "Contanti", 20);
        assertThat(coord.post("/api/pagamenti/" + pag2 + "/annulla", "{\"motivo\":\"  \"}").statusCode()).isEqualTo(400);
    }

    @Test
    void unTestoSenzaAltroNonDiventaUnMotivo() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-09T11:00");
        String anna = persona(segr, "Testo");
        String pag = paga(segr, anna, "Contanti", 20);
        var r = coord.post("/api/pagamenti/" + pag + "/annulla", corpo(idVoce(coord, "PAGAMENTO", "Persona sbagliata"), "Una nota che nessuno ha chiesto"));
        // il piano dice «si ignora (o 400)»: in tutti e due i casi il testo non si salva come motivo
        assertThat(r.statusCode()).as(r.body()).isIn(204, 400);
        if (r.statusCode() == 204) assertThat(pagamentoDi(coord, anna, pag).get("motivoTesto")).isNull();
        else assertThat(pagamentoDi(coord, anna, pag).get("annullatoIl")).isNull();
    }

    @Test
    void unaVoceRinominataOEliminataNonCambiaGliAnnulliPassati() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-09T12:00");
        String nome = "Voce da cambiare " + sfx();
        String id = (String) crea(admin, "/api/impostazioni/motivi-annullamento", "{\"testo\":\"" + nome + "\",\"ambiti\":[\"PAGAMENTO\",\"RICEVUTA\"],\"conTesto\":false}").get("id");
        String anna = persona(segr, "Copia");
        String pag = paga(segr, anna, "Contanti", 30);
        String altra = persona(segr, "Copia due");
        String pag2 = paga(segr, altra, "Contanti", 30);
        assertThat(coord.post("/api/pagamenti/" + pag + "/annulla", corpo(id, null)).statusCode()).isEqualTo(204);
        assertThat(pagamentoDi(coord, anna, pag)).containsEntry("motivoVoce", nome);

        // rinominata: l'annullo di prima dice il nome di allora
        assertThat(admin.put("/api/impostazioni/motivi-annullamento/" + id,
            "{\"testo\":\"" + nome + " nuova\",\"ambiti\":[\"PAGAMENTO\",\"RICEVUTA\"],\"conTesto\":false,\"attivo\":true}").statusCode()).isEqualTo(200);
        assertThat(pagamentoDi(coord, anna, pag)).containsEntry("motivoVoce", nome);
        // il nuovo annullo copia il nome nuovo
        assertThat(coord.post("/api/pagamenti/" + pag2 + "/annulla", corpo(id, null)).statusCode()).isEqualTo(204);
        assertThat(pagamentoDi(coord, altra, pag2)).containsEntry("motivoVoce", nome + " nuova");
        // eliminata (anche se usata): gli annulli passati restano com'erano
        assertThat(admin.delete("/api/impostazioni/motivi-annullamento/" + id).statusCode()).isEqualTo(204);
        assertThat(pagamentoDi(coord, anna, pag)).containsEntry("motivoVoce", nome).containsEntry("annullatoDa", "Paolo Galli");
        assertThat(pagamentoDi(coord, altra, pag2)).containsEntry("motivoVoce", nome + " nuova");
        assertThat(db.queryForObject("select count(*) from pagamento where id = ? and motivo_id is null and motivo_voce = ?", Integer.class, UUID.fromString(pag), nome))
            .as("la voce eliminata lascia l'annullo con la copia e senza collegamento").isEqualTo(1);
    }

    // ── Annullare un addebito ─────────────────────────────────────────────────────────────────────────────────────

    @Test
    void ilMotivoDiUnAddebitoNonPagatoEObbligatorioEVaDaPagamentiAnnulla() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-10T10:00");
        String anna = persona(segr, "Addebito");
        String ad = addebito(segr, anna, "Cuffia", 8);
        String url = "/api/pagamenti/addebiti/" + ad + "/annulla";
        String rinuncia = idVoce(coord, "ADDEBITO", "Il cliente ha rinunciato");

        assertThat(segr.post(url, corpo(rinuncia, null)).statusCode()).isEqualTo(403);
        assertThat(coord.post(url, "{}").statusCode()).isEqualTo(400);
        // una voce che vale solo per i pagamenti non vale per l'addebito
        var altroAmbito = coord.post(url, corpo(idVoce(coord, "PAGAMENTO", "Metodo di pagamento sbagliato"), null));
        assertThat(altroAmbito.statusCode()).as(altroAmbito.body()).isEqualTo(400);
        assertThat(coord.post(url, corpo(altro(coord, "ADDEBITO"), null)).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(altro(coord, "ADDEBITO"), lungo(301))).statusCode()).isEqualTo(400);
        assertThat(addebitoDi(coord, anna, ad).get("annullatoIl")).isNull();

        assertThat(coord.post(url, corpo(rinuncia, null)).statusCode()).isEqualTo(204);
        assertThat(addebitoDi(coord, anna, ad)).containsEntry("motivoVoce", "Il cliente ha rinunciato").containsEntry("annullatoDa", "Paolo Galli")
            .containsEntry("annulloAutomatico", false);
        assertThat(addebitoDi(coord, anna, ad).get("annullatoIl")).isNotNull();

        // «Altro» con il testo
        String ad2 = addebito(segr, anna, "Cuffia due", 8);
        assertThat(coord.post("/api/pagamenti/addebiti/" + ad2 + "/annulla", corpo(altro(coord, "ADDEBITO"), "Messo sul conto sbagliato")).statusCode()).isEqualTo(204);
        assertThat(addebitoDi(coord, anna, ad2)).containsEntry("motivoVoce", "Altro").containsEntry("motivoTesto", "Messo sul conto sbagliato");

        // un addebito già pagato non si annulla: prima il pagamento (messaggio su due righe)
        String pagato = addebito(segr, anna, "Gara", 10);
        crea(segr, "/api/pagamenti", "{\"paganteId\":\"" + anna + "\",\"addebiti\":[\"" + pagato + "\"],\"metodi\":[{\"metodoId\":\"" + metodoPagamento(segr, "Contanti") + "\",\"importo\":10}]}");
        assertBloccoADueRighe(coord.post("/api/pagamenti/addebiti/" + pagato + "/annulla", corpo(rinuncia, null)));
        // vecchio corpo
        String ad3 = addebito(segr, anna, "Cuffia tre", 8);
        assertThat(coord.post("/api/pagamenti/addebiti/" + ad3 + "/annulla", "{\"motivo\":\"Errore\"}").statusCode()).isEqualTo(204);
        assertThat(addebitoDi(coord, anna, ad3)).containsEntry("motivoVoce", "Altro").containsEntry("motivoTesto", "Errore");
    }

    // ── Annullare una ricevuta e il suo PDF ───────────────────────────────────────────────────────────────────────

    @Test
    void laRicevutaSiAnnullaConUnaVoceESenzaLimiteDiTempo() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-14T10:00");
        String anna = persona(segr, "Ricevuta");
        String pag = paga(segr, anna, "Contanti", 60);
        var ricevuta = emetti(segr, pag, null).getFirst();
        String id = (String) ricevuta.get("id");
        String url = "/api/ricevute/" + id + "/annulla";

        assertThat(segr.post(url, corpo(idVoce(coord, "RICEVUTA", "Dati sbagliati"), null)).statusCode()).isEqualTo(403);
        assertThat(coord.post(url, "{}").statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(altro(coord, "RICEVUTA"), null)).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(altro(coord, "RICEVUTA"), lungo(301))).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(idVoce(coord, "PAGAMENTO", "Metodo di pagamento sbagliato"), null)).statusCode()).isEqualTo(400);
        assertThat(ricevuteDi(segr, pag).getFirst().get("annullataIl")).as("i rifiuti non toccano la ricevuta").isNull();

        // anche con il limite «solo in giornata», tre giorni dopo: per le ricevute non c'è limite
        impostaLimite(admin, "GIORNATA");
        orologio.alle("2029-04-17T10:00");
        var r = coord.post(url, "{\"motivoId\":\"" + idVoce(coord, "RICEVUTA", "Dati sbagliati") + "\",\"rifai\":true}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        var nuova = lista(r).stream().map(ProvaApi::mappa).toList();
        assertThat(nuova).hasSize(1);
        var vecchia = ricevuteDi(segr, pag).stream().filter(x -> id.equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(vecchia).containsEntry("motivoVoce", "Dati sbagliati").containsEntry("annullatoDa", "Paolo Galli").containsEntry("annulloAutomatico", false)
            .containsEntry("sostituitaDa", nuova.getFirst().get("id"));
        assertThat(vecchia.get("annullataIl")).isNotNull();
        assertThat(vecchia.get("motivoTesto")).isNull();
        // la segreteria vede voce e autore (non il potere di annullare)
        assertThat(ricevuteDi(segr, pag).stream().filter(x -> id.equals(x.get("id"))).findFirst().orElseThrow()).containsEntry("motivoVoce", "Dati sbagliati");
    }

    @Test
    void ilPdfDellaRicevutaAnnullataStampaLaSolaVoce() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-15T10:00");
        String nota = "Nota interna riservata " + sfx();

        // con «Altro»: la voce è «Altro», il testo libero è una nota interna e non si stampa mai; il rimando alla ricevuta nuova sì
        String anna = persona(segr, "Pdf");
        String pag = paga(segr, anna, "Contanti", 60);
        var prima = emetti(segr, pag, null).getFirst();
        var rifatta = lista(coord.post("/api/ricevute/" + prima.get("id") + "/annulla", "{\"motivoId\":\"" + altro(coord, "RICEVUTA") + "\",\"testo\":\"" + nota + "\",\"rifai\":true}"))
            .stream().map(ProvaApi::mappa).toList();
        String testo = testoPdf(segr.scarica("/api/ricevute/" + prima.get("id") + "/pdf").body());
        assertThat(testo).containsIgnoringCase("ANNULLATA").contains("Altro").doesNotContain(nota);
        assertThat(ricevuteDi(segr, pag).stream().filter(x -> prima.get("id").equals(x.get("id"))).findFirst().orElseThrow()).containsEntry("motivoTesto", nota);

        // con una voce normale: la voce
        String bruno = persona(segr, "Pdf due");
        String pag2 = paga(segr, bruno, "Contanti", 40);
        var seconda = emetti(segr, pag2, null).getFirst();
        assertThat(coord.post("/api/ricevute/" + seconda.get("id") + "/annulla", corpo(idVoce(coord, "RICEVUTA", "Intestata alla persona sbagliata"), null)).statusCode()).isEqualTo(200);
        assertThat(testoPdf(segr.scarica("/api/ricevute/" + seconda.get("id") + "/pdf").body())).containsIgnoringCase("ANNULLATA").contains("Intestata alla persona sbagliata");

        // un annullo vecchio, con solo il testo libero: «ANNULLATA» senza motivo
        String carla = persona(segr, "Pdf tre");
        String pag3 = paga(segr, carla, "Contanti", 40);
        var terza = emetti(segr, pag3, null).getFirst();
        assertThat(coord.post("/api/ricevute/" + terza.get("id") + "/annulla", corpo(idVoce(coord, "RICEVUTA", "Persona sbagliata"), null)).statusCode()).isEqualTo(200);
        assertThat(db.update("update ricevuta set motivo_voce = null, motivo_id = null, motivo_annullamento = 'Testo libero di una volta' where id = ?", UUID.fromString((String) terza.get("id"))))
            .isEqualTo(1);
        String vecchio = testoPdf(segr.scarica("/api/ricevute/" + terza.get("id") + "/pdf").body());
        assertThat(vecchio).containsIgnoringCase("ANNULLATA").doesNotContain("Testo libero di una volta").doesNotContain("Persona sbagliata");
    }

    /** L'ADR: il PDF della ricevuta annullata porta «ANNULLATA», la sola voce e il rimando alla ricevuta nuova. */
    @Test
    void ilPdfDellaRicevutaAnnullataERifattaRimandaAllaNuova() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-15T12:00");
        String anna = persona(segr, "Rimando");
        String pag = paga(segr, anna, "Contanti", 60);
        var prima = emetti(segr, pag, null).getFirst();
        var rifatta = lista(coord.post("/api/ricevute/" + prima.get("id") + "/annulla", "{\"motivoId\":\"" + idVoce(coord, "RICEVUTA", "Dati sbagliati") + "\",\"rifai\":true}"))
            .stream().map(ProvaApi::mappa).toList();
        assertThat(testoPdf(segr.scarica("/api/ricevute/" + prima.get("id") + "/pdf").body())).contains((String) rifatta.getFirst().get("numero"));
    }

    // ── Annulli a catena ──────────────────────────────────────────────────────────────────────────────────────────

    @Test
    void annullareUnPagamentoAnnullaLeSueRicevuteComeAutomatiche() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2029-04-16T10:00");
        String papa = persona(segr, "Papa");
        String uno = creaId(segr, "/api/clienti", "{\"nome\":\"Uno\",\"cognome\":\"Catena\",\"dataNascita\":\"2017-01-01\"}");
        String due = creaId(segr, "/api/clienti", "{\"nome\":\"Due\",\"cognome\":\"Catena\",\"dataNascita\":\"2019-01-01\"}");
        for (String figlio : List.of(uno, due)) creaId(segr, "/api/clienti/" + figlio + "/tutori", "{\"tutoreId\":\"" + papa + "\",\"relazione\":\"PADRE\"}");
        String a1 = addebito(segr, uno, "Corso uno", 100), a2 = addebito(segr, due, "Corso due", 80);
        String pag = (String) crea(segr, "/api/pagamenti", "{\"paganteId\":\"" + papa + "\",\"addebiti\":[\"" + a1 + "\",\"" + a2 + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(segr, "Contanti") + "\",\"importo\":180}],\"separati\":false}").get("id");
        var ricevute = emetti(segr, pag, "PERSONA");
        assertThat(ricevute).hasSize(2);
        // una delle due l'ho già annullata io, a mano: la catena non la tocca
        String giaFatta = (String) ricevute.getFirst().get("id");
        assertThat(coord.post("/api/ricevute/" + giaFatta + "/annulla", corpo(idVoce(coord, "RICEVUTA", "Dati sbagliati"), null)).statusCode()).isEqualTo(200);

        assertThat(coord.post("/api/pagamenti/" + pag + "/annulla", corpo(idVoce(coord, "PAGAMENTO", "Registrato due volte"), null)).statusCode()).isEqualTo(204);
        var dopo = ricevuteDi(segr, pag);
        assertThat(dopo).hasSize(2).allSatisfy(x -> assertThat(x.get("annullataIl")).isNotNull());
        var automatica = dopo.stream().filter(x -> !giaFatta.equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(automatica).containsEntry("annulloAutomatico", true).containsEntry("motivoVoce", "Pagamento annullato");
        assertThat(String.valueOf(automatica.get("motivoTesto"))).contains("Registrato due volte");
        var manuale = dopo.stream().filter(x -> giaFatta.equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(manuale).containsEntry("annulloAutomatico", false).containsEntry("motivoVoce", "Dati sbagliati");
        // il pagamento invece ha il motivo vero e non è automatico
        assertThat(pagamentoDi(coord, papa, pag)).containsEntry("annulloAutomatico", false).containsEntry("motivoVoce", "Registrato due volte");
        // e non se ne fanno più
        assertThat(segr.post("/api/ricevute", "{\"pagamentoId\":\"" + pag + "\"}").statusCode()).isEqualTo(409);
    }

    @Test
    void annullareTesseramentoOAbbonamentoAnnullaIlSuoAddebitoNonPagatoMaSiFermaSeCePagamento() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2028-03-02T10:00");
        String anna = persona(segr, "Catena scheda");
        String tess = creaId(segr, "/api/clienti/" + anna + "/tesseramenti", "{}");
        String abb = creaId(segr, "/api/clienti/" + anna + "/abbonamenti", "{\"tipo\":\"CORSO\",\"corsoId\":\"" + DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        var addebiti = elenco(conto(segr, anna).get("addebiti"));
        String addTess = (String) addebiti.stream().filter(a -> tess.equals(a.get("riferimentoId"))).findFirst().orElseThrow().get("id");
        String addAbb = (String) addebiti.stream().filter(a -> abb.equals(a.get("riferimentoId"))).findFirst().orElseThrow().get("id");

        assertThat(coord.post("/api/clienti/abbonamenti/" + abb + "/annulla", corpo(idVoce(coord, "ABBONAMENTO", "Persona sbagliata"), null)).statusCode()).isEqualTo(204);
        var a = addebitoDi(coord, anna, addAbb);
        assertThat(a.get("annullatoIl")).isNotNull();
        assertThat(a).containsEntry("annulloAutomatico", true).containsEntry("motivoVoce", "Abbonamento annullato");
        assertThat(String.valueOf(a.get("motivoTesto"))).contains("Persona sbagliata");
        // il tesseramento senza motivo (è facoltativo): l'addebito è automatico lo stesso
        assertThat(coord.post("/api/clienti/tesseramenti/" + tess + "/annulla", "").statusCode()).isEqualTo(204);
        assertThat(addebitoDi(coord, anna, addTess)).containsEntry("annulloAutomatico", true).containsEntry("motivoVoce", "Tesseramento annullato");

        // con un pagamento sopra, il tesseramento non si annulla: messaggio su due righe
        String bruno = persona(segr, "Catena ferma");
        String tess2 = creaId(segr, "/api/clienti/" + bruno + "/tesseramenti", "{}");
        String add2 = (String) elenco(conto(segr, bruno).get("addebiti")).stream().filter(x -> tess2.equals(x.get("riferimentoId"))).findFirst().orElseThrow().get("id");
        crea(segr, "/api/pagamenti", "{\"paganteId\":\"" + bruno + "\",\"addebiti\":[\"" + add2 + "\"],\"metodi\":[{\"metodoId\":\"" + metodoPagamento(segr, "Contanti") + "\",\"importo\":35}]}");
        assertBloccoADueRighe(coord.post("/api/clienti/tesseramenti/" + tess2 + "/annulla", corpo(idVoce(coord, "TESSERAMENTO", "Date sbagliate"), null)));
        assertThat(addebitoDi(coord, bruno, add2).get("annullatoIl")).isNull();
    }

    // ── Il limite di tempo ────────────────────────────────────────────────────────────────────────────────────────

    @Test
    void conIlLimiteInGiornataOltreLaMezzanotteDiRomaSiBloccaESuperaConIlPermesso() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var conPotere = accountCon(admin, "[\"CLIENTI\",\"PAGAMENTI\",\"PAGAMENTI_ANNULLA\",\"ANNULLA_SENZA_LIMITE\"]");
        var soloLimite = accountCon(admin, "[\"CLIENTI\",\"PAGAMENTI\",\"ANNULLA_SENZA_LIMITE\"]");
        String voce = idVoce(coord, "PAGAMENTO", "Importo sbagliato");
        impostaLimite(admin, "GIORNATA");

        // registrato a mezzanotte e mezza (di Roma: in UTC è ancora il giorno prima), annullato alle 23:50 dello stesso giorno: si può
        orologio.alle("2029-05-10T00:30");
        String anna = persona(segr, "Limite");
        String presto = paga(segr, anna, "Contanti", 10);
        orologio.alle("2029-05-10T10:00");
        String mezzogiorno = paga(segr, anna, "Contanti", 20);
        String daSuperare = paga(segr, anna, "Contanti", 30);
        String perAdmin = paga(segr, anna, "Contanti", 40);
        String sistema = paga(segr, anna, "Contanti", 50);
        orologio.alle("2029-05-10T23:50");
        var dto = pagamentoDi(coord, anna, mezzogiorno);
        assertThat(dto).containsEntry("annullabile", true);
        assertThat(dto.get("bloccoAnnullo")).isNull();
        assertThat(coord.post("/api/pagamenti/" + presto + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);

        // dalla mezzanotte è un altro giorno: bloccato, con due righe che dicono cosa fare
        orologio.alle("2029-05-11T00:10");
        var bloccato = pagamentoDi(coord, anna, mezzogiorno);
        assertThat(bloccato).containsEntry("annullabile", false);
        String[] righe = String.valueOf(bloccato.get("bloccoAnnullo")).split("\n");
        assertThat(righe).hasSize(2);
        assertThat(righe[0]).startsWith("Non si può più annullare:");
        assertThat(righe[1]).startsWith("Chiedi a chi può annullare senza limite di tempo:");
        // chi non può annullare non vede né il permesso né il blocco
        var visto = pagamentoDi(segr, anna, mezzogiorno);
        assertThat(visto.get("annullabile")).isNull();
        assertThat(visto.get("bloccoAnnullo")).isNull();
        var r = coord.post("/api/pagamenti/" + mezzogiorno + "/annulla", corpo(voce, null));
        assertBloccoADueRighe(r);
        assertThat(detail(r)).startsWith("Non si può più annullare:").contains("senza limite di tempo");
        assertThat(pagamentoDi(coord, anna, mezzogiorno).get("annullatoIl")).isNull();

        // chi ha «Annullare senza limite di tempo» (e «Annullare pagamenti») passa, e l'admin ha sempre tutti i poteri
        assertThat(pagamentoDi(conPotere, anna, daSuperare)).containsEntry("annullabile", true);
        assertThat(conPotere.post("/api/pagamenti/" + daSuperare + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
        assertThat(admin.post("/api/pagamenti/" + perAdmin + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
        // il permesso di superare il limite da solo non dà il potere di annullare
        assertThat(soloLimite.post("/api/pagamenti/" + sistema + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(403);
        assertThat(segr.post("/api/pagamenti/" + sistema + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(403);

        // con «sempre» tutto si può annullare, anche dopo settimane
        impostaLimite(admin, "SEMPRE");
        orologio.alle("2029-07-01T09:00");
        assertThat(coord.post("/api/pagamenti/" + mezzogiorno + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
        assertThat(coord.post("/api/pagamenti/" + sistema + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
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
        String abb = creaId(segr, "/api/clienti/" + anna + "/abbonamenti", "{\"tipo\":\"CORSO\",\"corsoId\":\"" + DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        String cert = creaId(segr, "/api/clienti/" + anna + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"scadenza\":\"2029-01-01\"}");
        String voce = idVoce(coord, "ADDEBITO", "Persona sbagliata");
        // stesso giorno: sì
        orologio.alle("2028-03-06T20:00");
        assertThat(coord.post("/api/pagamenti/addebiti/" + ad + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
        // il giorno dopo: l'addebito è bloccato (due righe); registrazioni della scheda no, nessun limite
        orologio.alle("2028-03-07T09:00");
        var dto = addebitoDi(coord, anna, ad2);
        assertThat(dto).containsEntry("annullabile", false);
        assertThat(String.valueOf(dto.get("bloccoAnnullo")).split("\n")).hasSize(2);
        assertBloccoADueRighe(coord.post("/api/pagamenti/addebiti/" + ad2 + "/annulla", corpo(voce, null)));
        assertThat(coord.post("/api/clienti/certificati/" + cert + "/annulla", "").statusCode()).isEqualTo(204);
        assertThat(coord.post("/api/clienti/abbonamenti/" + abb + "/annulla", "").statusCode()).isEqualTo(204);
        assertThat(coord.post("/api/clienti/tesseramenti/" + tess + "/annulla", "").statusCode()).isEqualTo(204);
        // con «sempre» anche l'addebito del giorno prima
        impostaLimite(admin, "SEMPRE");
        assertThat(coord.post("/api/pagamenti/addebiti/" + ad2 + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
    }

    // ── Cassa: contanti annullati dopo la chiusura ────────────────────────────────────────────────────────────────

    private Map<String, Object> impostazioniCassa(ClientApi c) throws Exception {
        return mappa(json(c.get("/api/cassa")).get("impostazioni"));
    }

    private static String comeJson(Map<String, Object> m) {
        var sb = new StringBuilder("{");
        for (var e : m.entrySet()) {
            if (sb.length() > 1) sb.append(",");
            sb.append("\"").append(e.getKey()).append("\":");
            if (e.getValue() instanceof String s) sb.append("\"").append(s).append("\"");
            else sb.append(e.getValue());
        }
        return sb.append("}").toString();
    }

    private static void impostaCassa(ClientApi admin, String casse, String fondo, String chiusura, boolean cieca) throws Exception {
        var r = admin.put("/api/cassa/impostazioni", "{\"casse\":\"" + casse + "\",\"fondo\":\"" + fondo + "\",\"importoFondo\":" + (fondo.equals("FISSO") ? 150 : 100)
            + ",\"chiusura\":\"" + chiusura + "\",\"cieca\":" + cieca + ",\"banca\":false}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
    }

    private static String nuovaCassa(ClientApi admin, String nome) throws Exception {
        return (String) crea(admin, "/api/cassa/casse", "{\"nome\":\"" + nome + " " + sfx() + "\"}").get("id");
    }

    private static Map<String, Object> stato(ClientApi c, String cassaId) throws Exception {
        return elenco(json(c.get("/api/cassa")).get("stati")).stream().filter(s -> cassaId.equals(mappa(s.get("cassa")).get("id"))).findFirst().orElseThrow();
    }

    private static Map<String, Object> corrente(ClientApi c, String cassaId) throws Exception {
        return mappa(stato(c, cassaId).get("corrente"));
    }

    private static Map<String, Object> conti(ClientApi c, String cassaId) throws Exception {
        return mappa(corrente(c, cassaId).get("conti"));
    }

    private static double attesi(ClientApi c, String cassa) throws Exception {
        var esito = c.post("/api/cassa/casse/" + cassa + "/confronta", "{\"contati\":0}");
        assertThat(esito.statusCode()).as(esito.body()).isEqualTo(200);
        return num(mappa(mappa(json(esito).get("sessione")).get("conti")).get("attesi"));
    }

    /** Chiude con i contati uguali agli attesi; restituisce la sessione chiusa. */
    private static Map<String, Object> chiudi(ClientApi c, String cassa, boolean conLasciato) throws Exception {
        double a = attesi(c, cassa);
        var r = c.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + a + (conLasciato ? ",\"lasciato\":" + Math.min(100, a) : "") + "}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    /** Gli incassi in contanti di un periodo (importo della riga «Contanti» negli incassi), 0 se non c'è. */
    private static double contantiIncassi(ClientApi c, String da, String a) throws Exception {
        var r = c.get("/api/pagamenti/incassi?da=" + da + "&a=" + a);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        // netto dei contanti: entrate meno uscite su tutte le righe in contanti (anche un metodo contanti eliminato, letto dalla copia)
        return elenco(json(r).get("perMetodo")).stream().filter(m -> Boolean.TRUE.equals(m.get("contanti")))
            .mapToDouble(m -> num(m.get("importo")) - (m.get("uscite") == null ? 0 : num(m.get("uscite")))).sum();
    }

    private static Map<String, Object> sessione(ClientApi c, String id) throws Exception {
        var r = c.get("/api/cassa/sessioni/" + id);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    private static List<Map<String, Object>> contanti(Map<String, Object> sessioneOStato) {
        return elenco(sessioneOStato.get("contanti"));
    }

    private static List<Map<String, Object>> uscite(List<Map<String, Object>> contanti) {
        return contanti.stream().filter(v -> "USCITA".equals(v.get("tipo"))).toList();
    }

    /** Chiude ciò che è aperto, rimette le impostazioni della cassa com'erano e spegne le casse di prova. */
    private void rimettiLaCassa(ClientApi admin, ClientApi segr, Map<String, Object> originale, String... casse) throws Exception {
        for (String id : casse) {
            var s = stato(segr, id);
            if (Boolean.TRUE.equals(s.get("aperta"))) chiudi(segr, id, true);
        }
        var r = admin.put("/api/cassa/impostazioni", comeJson(originale));
        assertThat(r.statusCode()).as("impostazioni della cassa rimesse: " + r.body()).isEqualTo(200);
        for (String id : casse) admin.put("/api/cassa/casse/" + id, "{\"attiva\":false}");
    }

    /**
     * Il caso del difetto: un pagamento in contanti annullato dopo la chiusura della sua sessione esce dalla cassa di oggi come
     * contanti restituiti; la chiusura fatta non cambia (totali ed elenco); carte e borsellino non muovono il cassetto; il metodo
     * eliminato lascia la copia; riaprire la chiusura non cambia le uscite e non conta due volte.
     */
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
            String voce = idVoce(coord, "PAGAMENTO", "Registrato due volte");

            orologio.alle("2029-03-03T08:00");
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            double fondo = num(conti(segr, cassa).get("fondo"));
            orologio.alle("2029-03-03T09:00");
            String resta = paga(segr, anna, "Contanti", 30);
            String p45 = paga(segr, anna, "Contanti", 45);
            String p12 = paga(segr, anna, "Contanti", 12);
            String misto = pagaMisto(segr, anna, 20, 30);
            String bancomat = paga(segr, anna, "Bancomat", 33);
            String borsellino = paga(segr, anna, "Borsellino", 10);
            String delMetodo = paga(segr, anna, mio, 8);
            assertThat(num(conti(segr, cassa).get("attesi"))).isEqualTo(fondo + 30 + 45 + 12 + 20 + 8);

            // nella stessa sessione ancora aperta: esce dagli attesi, senza uscita (se no si conterebbe due volte)
            orologio.alle("2029-03-03T10:00");
            assertThat(coord.post("/api/pagamenti/" + p12 + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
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
            assertThat(admin.delete("/api/pagamenti/metodi/" + metodoPagamento(admin, mio)).statusCode()).as("chiusa la cassa il metodo si elimina").isEqualTo(204);

            // il giorno dopo, a cassa chiusa: annullo un pagamento in contanti già dentro la chiusura
            orologio.alle("2029-03-04T09:00");
            double fondoOggi = num(stato(segr, cassa).get("fondoProposto"));
            assertThat(coord.post("/api/pagamenti/" + p45 + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
            var s = stato(segr, cassa);
            assertThat(s).containsEntry("aperta", false);
            var c = conti(segr, cassa);
            assertThat(num(c.get("usciti"))).isEqualTo(45);
            assertThat(num(c.get("entrati"))).isZero();
            assertThat(c).containsEntry("quanteUscite", 1);
            assertThat(num(c.get("attesi"))).as("gli attesi di oggi tornano con il cassetto").isEqualTo(fondoOggi - 45);
            var restituzione = uscite(contanti(corrente(segr, cassa)));
            assertThat(restituzione).hasSize(1);
            assertThat(restituzione.getFirst()).containsEntry("pagamentoId", p45).containsEntry("metodo", "Contanti").containsEntry("operatore", "Paolo Galli");
            assertThat(num(restituzione.getFirst().get("importo"))).isEqualTo(45);
            assertThat(String.valueOf(restituzione.getFirst().get("descrizione"))).startsWith("Contanti restituiti").contains("03/03").contains("annullato");

            // la chiusura di ieri non cambia: stessi totali, stesso elenco; il pagamento resta e si dice «annullato dopo la chiusura»
            var dopo = sessione(segr, idChiusa);
            for (String chiave : List.of("attesi", "contati", "differenza", "lasciato", "versato", "fondo", "perCassaforte"))
                assertThat(dopo.get(chiave)).as(chiave).isEqualTo(prima.get(chiave));
            assertThat(dopo.get("conti")).isEqualTo(prima.get("conti"));
            assertThat(contanti(dopo)).extracting(v -> v.get("id")).containsExactlyInAnyOrderElementsOf(contanti(prima).stream().map(v -> v.get("id")).toList());
            assertThat(contanti(dopo).stream().filter(v -> Boolean.TRUE.equals(v.get("annullatoDopo"))).map(v -> v.get("id"))).containsExactly(p45);

            // pagamento misto: escono solo i contanti (20 su 50)
            assertThat(coord.post("/api/pagamenti/" + misto + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
            assertThat(num(conti(segr, cassa).get("usciti"))).isEqualTo(65);
            assertThat(uscite(contanti(corrente(segr, cassa))).stream().filter(v -> misto.equals(v.get("pagamentoId"))).map(v -> num(v.get("importo")))).containsExactly(20.0);
            // bancomat e borsellino non muovono il cassetto; il borsellino riporta gli euro
            assertThat(coord.post("/api/pagamenti/" + bancomat + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
            assertThat(coord.post("/api/pagamenti/" + borsellino + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
            assertThat(num(conti(segr, cassa).get("usciti"))).isEqualTo(65);
            assertThat(conti(segr, cassa)).containsEntry("quanteUscite", 2);
            assertThat(num(elenco(conto(segr, anna).get("borsellini")).stream().filter(b -> anna.equals(b.get("personaId"))).findFirst().orElseThrow().get("euro"))).isEqualTo(40.0);
            // metodo eliminato: l'uscita usa la copia
            assertThat(coord.post("/api/pagamenti/" + delMetodo + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
            assertThat(uscite(contanti(corrente(segr, cassa))).stream().filter(v -> delMetodo.equals(v.get("pagamentoId"))).findFirst().orElseThrow())
                .containsEntry("metodo", mio);
            assertThat(num(conti(segr, cassa).get("usciti"))).isEqualTo(73);
            assertThat(num(conti(segr, cassa).get("attesi"))).isEqualTo(fondoOggi - 73);
            assertThat(sessione(segr, idChiusa).get("conti")).as("la chiusura passata non cambia nemmeno dopo gli altri annulli").isEqualTo(prima.get("conti"));

            // Incassi: il pagamento annullato con una restituzione attiva resta tra gli incassi del suo giorno; l'uscita lo compensa nel giorno dell'annullo
            double giorno1 = contantiIncassi(segr, "2029-03-03", "2029-03-03"), giorno2 = contantiIncassi(segr, "2029-03-04", "2029-03-04");
            double periodo = contantiIncassi(segr, "2029-03-03", "2029-03-04");

            // riaprire la chiusura NON annulla le uscite di restituzione: i pagamenti restano tra le entrate della loro sessione e l'uscita li compensa
            assertThat(coord.post("/api/cassa/sessioni/" + idChiusa + "/riapri", "{\"motivo\":\"Contati male\"}").statusCode()).isEqualTo(200);
            var riaperta = stato(segr, cassa);
            assertThat(riaperta).containsEntry("aperta", true);
            var cr = conti(segr, cassa);
            assertThat(num(cr.get("attesi"))).as("nessun doppio conteggio: entrate meno restituzioni = 30").isEqualTo(fondo + 30);
            assertThat(num(cr.get("entrati")) - num(cr.get("usciti"))).isEqualTo(30);
            // la riapertura non toglie le uscite e i pagamenti restituiti restano nell'elenco della sessione (letto prima di richiudere: dopo la chiusura la cassa non ha più una sessione corrente)
            var elencoRiaperta = contanti(corrente(segr, cassa));
            assertThat(elencoRiaperta.stream().map(v -> v.get("id"))).contains(resta, p45, misto, delMetodo).doesNotContain(p12, bancomat, borsellino);
            assertThat(uscite(elencoRiaperta).stream().map(v -> v.get("pagamentoId"))).as("le uscite non si annullano").containsExactlyInAnyOrder(p45, misto, delMetodo);
            // la chiusura nuova torna
            var nuova = chiudi(segr, cassa, true);
            assertThat(num(nuova.get("differenza"))).isZero();
            assertThat(num(nuova.get("attesi"))).isEqualTo(fondo + 30);
            assertThat(contantiIncassi(segr, "2029-03-03", "2029-03-04")).as("gli incassi non cambiano con la riapertura").isEqualTo(30);
            // gli incassi (controllati per ultimi, così il resto del caso gira anche se questa regola non c'è ancora)
            assertThat(giorno1).as("incassi contanti del primo giorno: i pagamenti restituiti restano").isEqualTo(30 + 45 + 20 + 8);
            assertThat(giorno2).as("incassi contanti del giorno dell'annullo: le uscite compensano").isEqualTo(-73);
            assertThat(periodo).as("su più giorni nessun doppio conteggio").isEqualTo(30);
        } finally {
            rimettiLaCassa(admin, segr, originale, cassa);
        }
    }

    /** Senza cassa aperta (chiusura per turno) l'uscita finisce nella prossima sessione, «segnata a cassa chiusa» come i pagamenti fatti a cassa chiusa. */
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
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            orologio.alle("2029-09-04T09:00");
            String pag = paga(segr, anna, "Contanti", 45);
            orologio.alle("2029-09-04T19:00");
            chiudi(segr, cassa, true);
            // un pagamento a cassa chiusa (dopo l'ultima chiusura), per confronto: è segnato «a cassa chiusa»
            orologio.alle("2029-09-05T08:00");
            paga(segr, anna, "Contanti", 5);
            assertThat(coord.post("/api/pagamenti/" + pag + "/annulla", corpo(idVoce(coord, "PAGAMENTO", "Registrato due volte"), null)).statusCode()).isEqualTo(204);
            // quando si apre la cassa, la prossima sessione contiene i movimenti fatti prima dell'apertura, segnati «a cassa chiusa»
            orologio.alle("2029-09-05T09:00");
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            var voci = contanti(corrente(segr, cassa));
            assertThat(voci.stream().filter(v -> "ENTRATA".equals(v.get("tipo"))).findFirst().orElseThrow()).containsEntry("aCassaChiusa", true);
            assertThat(uscite(voci)).hasSize(1);
            assertThat(uscite(voci).getFirst()).containsEntry("aCassaChiusa", true);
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
            String voce = idVoce(coord, "PAGAMENTO", "Persona sbagliata");
            orologio.alle("2029-05-02T09:00");
            String a = paga(segr, anna, "Contanti", 60);
            String b = paga(segr, anna, "Contanti", 25);
            // nello stesso giorno, prima della chiusura: basta il filtro, nessuna uscita
            orologio.alle("2029-05-02T10:00");
            assertThat(coord.post("/api/pagamenti/" + b + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
            assertThat(num(conti(segr, cassa).get("usciti"))).isZero();
            assertThat(num(conti(segr, cassa).get("attesi"))).isEqualTo(150 + 60);
            orologio.alle("2029-05-02T18:00");
            var chiusa = chiudi(segr, cassa, false);
            var prima = sessione(segr, (String) chiusa.get("id"));
            // il giorno dopo: l'uscita entra nella sessione del giorno
            orologio.alle("2029-05-03T09:00");
            assertThat(coord.post("/api/pagamenti/" + a + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
            var c = conti(segr, cassa);
            assertThat(num(c.get("usciti"))).isEqualTo(60);
            assertThat(c).containsEntry("quanteUscite", 1);
            assertThat(num(c.get("attesi"))).isEqualTo(150 - 60);
            assertThat(uscite(contanti(corrente(segr, cassa))).getFirst()).containsEntry("pagamentoId", a);
            var dopo = sessione(segr, (String) chiusa.get("id"));
            assertThat(dopo.get("conti")).isEqualTo(prima.get("conti"));
            assertThat(contanti(dopo).stream().filter(v -> Boolean.TRUE.equals(v.get("annullatoDopo"))).map(v -> v.get("id"))).containsExactly(a);
            assertThat(contanti(dopo)).extracting(v -> v.get("id")).containsExactlyInAnyOrderElementsOf(contanti(prima).stream().map(v -> v.get("id")).toList());
            // e la chiusura di oggi torna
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
            String voce = idVoce(coordB, "PAGAMENTO", "Importo sbagliato");
            orologio.alle("2029-06-05T09:00");
            String chiuso = paga(segrA, anna, "Contanti", 40);
            orologio.alle("2029-06-05T18:00");
            chiudi(segrA, cassaA, false);
            orologio.alle("2029-06-06T09:00");
            String ancoraAperto = paga(segrA, anna, "Contanti", 15);
            double fondoA = num(conti(segrA, cassaA).get("fondo"));

            // annullo dalla cassa B un pagamento della cassa A già chiuso: l'uscita sta nella B, la A non cambia
            orologio.alle("2029-06-06T10:00");
            assertThat(coordB.post("/api/pagamenti/" + chiuso + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
            assertThat(num(conti(segrA, cassaB).get("usciti"))).isEqualTo(40);
            assertThat(uscite(contanti(corrente(segrA, cassaB))).getFirst()).containsEntry("pagamentoId", chiuso);
            assertThat(num(conti(segrA, cassaA).get("usciti"))).isZero();
            assertThat(uscite(contanti(corrente(segrA, cassaA)))).isEmpty();
            // annullo dalla B un pagamento della A ancora nella sessione di oggi della A: esce dagli attesi della A, nessuna uscita da nessuna parte
            assertThat(coordB.post("/api/pagamenti/" + ancoraAperto + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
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
            String voce = idVoce(coord, "PAGAMENTO", "Importo sbagliato");
            orologio.alle("2029-07-03T08:00");
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            orologio.alle("2029-07-03T09:00");
            String pag = paga(segr, anna, "Contanti", 45);
            orologio.alle("2029-07-03T19:00");
            chiudi(segr, cassa, true);
            orologio.alle("2029-07-04T08:00");
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            assertThat(coord.post("/api/pagamenti/" + pag + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
            // alla cieca: gli attesi non si vedono, ma l'uscita è registrata come movimento
            var s = stato(segr, cassa);
            assertThat(mappa(s.get("corrente"))).containsEntry("nascosti", true);
            var c = conti(segr, cassa);
            assertThat(c).containsEntry("attesi", null).containsEntry("entrati", null).containsEntry("quanteUscite", 1);
            // il confronto mostra gli attesi: il fondo meno i 45 restituiti
            double fondo = num(conti(segr, cassa).get("fondo"));
            assertThat(attesi(segr, cassa)).isEqualTo(fondo - 45);
        } finally {
            rimettiLaCassa(admin, segr, originale, cassa);
        }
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
            String voce = idVoce(coord, "PAGAMENTO", "Importo sbagliato");
            String voceAddebito = idVoce(coord, "ADDEBITO", "Importo sbagliato");
            orologio.alle("2029-08-07T08:00");
            assertThat(segr.post("/api/cassa/casse/" + cassa + "/apri", "{}").statusCode()).isEqualTo(200);
            orologio.alle("2029-08-07T09:00");
            String p1 = paga(segr, anna, "Contanti", 10);
            String p2 = paga(segr, anna, "Contanti", 20);
            String ad1 = addebito(segr, anna, "Cuffia", 8);
            orologio.alle("2029-08-07T09:30");
            // la sessione non è chiusa: si annulla
            assertThat(pagamentoDi(coord, anna, p1)).containsEntry("annullabile", true);
            assertThat(coord.post("/api/pagamenti/" + p1 + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
            orologio.alle("2029-08-07T19:00");
            chiudi(segr, cassa, true);

            // chiusa: il pagamento è bloccato (due righe), anche se è lo stesso giorno
            orologio.alle("2029-08-07T19:30");
            var dto = pagamentoDi(coord, anna, p2);
            assertThat(dto).containsEntry("annullabile", false);
            String[] righe = String.valueOf(dto.get("bloccoAnnullo")).split("\n");
            assertThat(righe).hasSize(2);
            assertThat(righe[0]).startsWith("Non si può più annullare:").contains("cassa già chiusa");
            assertThat(righe[1]).startsWith("Chiedi a chi può annullare senza limite di tempo:");
            assertBloccoADueRighe(coord.post("/api/pagamenti/" + p2 + "/annulla", corpo(voce, null)));
            assertThat(pagamentoDi(coord, anna, p2).get("annullatoIl")).isNull();
            // l'addebito non sta in una cassa: «fino alla chiusura» vale «in giornata», quindi oggi si annulla anche dopo la chiusura
            assertThat(addebitoDi(coord, anna, ad1)).containsEntry("annullabile", true);
            assertThat(coord.post("/api/pagamenti/addebiti/" + ad1 + "/annulla", corpo(voceAddebito, null)).statusCode()).isEqualTo(204);
            // il giorno dopo l'addebito di ieri è bloccato come con «solo in giornata»
            orologio.alle("2029-08-08T09:00");
            String ad2Vecchio = addebito(segr, anna, "Cuffia due", 8);
            orologio.alle("2029-08-09T09:00");
            assertBloccoADueRighe(coord.post("/api/pagamenti/addebiti/" + ad2Vecchio + "/annulla", corpo(voceAddebito, null)));
            // chi ha il permesso senza limite supera il blocco: il contante esce dalla cassa di oggi
            assertThat(admin.dallaCassa(cassa).post("/api/pagamenti/" + p2 + "/annulla", corpo(voce, null)).statusCode()).isEqualTo(204);
            assertThat(num(conti(segr, cassa).get("usciti"))).isEqualTo(20);
        } finally {
            impostaLimite(admin, "SEMPRE");
            rimettiLaCassa(admin, segr, originale, cassa);
        }
    }

    // ── La scheda: motivo facoltativo, certificato senza testo, autore ────────────────────────────────────────────

    private Map<String, Object> riga(String tabella, String id) {
        return db.queryForMap("select * from " + tabella + " where id = ?", UUID.fromString(id));
    }

    @Test
    void tesseramentoEAbbonamentoSiAnnullanoConMotivoFacoltativoEAltroChiedeIlTesto() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var staff = come("staff@demo.leone");
        orologio.alle("2028-03-02T10:00");
        String anna = persona(segr, "Scheda");
        String tess = creaId(segr, "/api/clienti/" + anna + "/tesseramenti", "{}");
        String abb = creaId(segr, "/api/clienti/" + anna + "/abbonamenti", "{\"tipo\":\"CORSO\",\"corsoId\":\"" + DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        String urlTess = "/api/clienti/tesseramenti/" + tess + "/annulla", urlAbb = "/api/clienti/abbonamenti/" + abb + "/annulla";

        // serve «Clienti»
        assertThat(staff.post(urlTess, "{}").statusCode()).isEqualTo(403);
        assertThat(staff.post(urlAbb, "{}").statusCode()).isEqualTo(403);
        // il motivo è facoltativo, ma se c'è deve valere
        String altro = altro(coord, "ABBONAMENTO");
        var senzaTesto = coord.post(urlAbb, corpo(altro, null));
        assertThat(senzaTesto.statusCode()).as(senzaTesto.body()).isEqualTo(400);
        assertThat(detail(senzaTesto)).contains("Altro");
        assertThat(coord.post(urlAbb, corpo(altro, lungo(301))).statusCode()).isEqualTo(400);
        assertThat(coord.post(urlAbb, corpo(idVoce(coord, "PAGAMENTO", "Metodo di pagamento sbagliato"), null)).statusCode()).isEqualTo(400);
        assertThat(coord.post(urlAbb, corpo(UUID.randomUUID().toString(), null)).statusCode()).isEqualTo(400);
        assertThat(riga("abbonamento", abb).get("annullato_il")).as("i rifiuti non annullano").isNull();

        // abbonamento con «Altro» e il testo
        assertThat(coord.post(urlAbb, corpo(altro, "Corso sbagliato, ne volevano un altro")).statusCode()).isEqualTo(204);
        var a = riga("abbonamento", abb);
        assertThat(a.get("annullato_il")).isNotNull();
        assertThat(a).containsEntry("motivo_voce", "Altro").containsEntry("motivo_annullamento", "Corso sbagliato, ne volevano un altro");
        assertThat(String.valueOf(a.get("annullato_da"))).isEqualTo(PERSONA_COORDINATORE);
        // tesseramento con una voce
        assertThat(coord.post(urlTess, corpo(idVoce(coord, "TESSERAMENTO", "Date sbagliate"), null)).statusCode()).isEqualTo(204);
        var t = riga("tesseramento", tess);
        assertThat(t).containsEntry("motivo_voce", "Date sbagliate");
        assertThat(t.get("motivo_annullamento")).isNull();
        assertThat(String.valueOf(t.get("annullato_da"))).isEqualTo(PERSONA_COORDINATORE);

        // senza nessun corpo (come oggi) si annulla lo stesso, e l'autore si salva comunque
        String bruno = persona(segr, "Scheda due");
        String tess2 = creaId(segr, "/api/clienti/" + bruno + "/tesseramenti", "{}");
        assertThat(segr.post("/api/clienti/tesseramenti/" + tess2 + "/annulla", "").statusCode()).isEqualTo(204);
        var t2 = riga("tesseramento", tess2);
        assertThat(t2.get("annullato_il")).isNotNull();
        assertThat(t2.get("motivo_voce")).isNull();
        assertThat(t2.get("annullato_da")).isNotNull();
        // vecchio corpo vuoto: oggetto vuoto
        String abb2 = creaId(segr, "/api/clienti/" + bruno + "/abbonamenti", "{\"tipo\":\"CORSO\",\"corsoId\":\"" + DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        assertThat(segr.post("/api/clienti/abbonamenti/" + abb2 + "/annulla", "{}").statusCode()).isEqualTo(204);
    }

    @Test
    void ilCertificatoSiAnnullaSenzaTestoLiberoMai() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var staff = come("staff@demo.leone");
        orologio.alle("2028-03-02T10:00");
        String anna = persona(segr, "Certificato");
        String cert = creaId(segr, "/api/clienti/" + anna + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"scadenza\":\"2029-01-01\"}");
        String url = "/api/clienti/certificati/" + cert + "/annulla";
        String tipoSbagliato = idVoce(coord, "CERTIFICATO", "Tipo sbagliato");

        assertThat(staff.post(url, "{}").statusCode()).isEqualTo(403);
        // un testo libero è sempre rifiutato (400), con o senza voce: potrebbe contenere dati sulla salute
        var conTesto = coord.post(url, corpo(tipoSbagliato, "Il medico ha scritto una diagnosi"));
        assertThat(conTesto.statusCode()).as(conTesto.body()).isEqualTo(400);
        assertThat(detail(conTesto)).contains("certificato").contains("scegli una voce");
        assertThat(coord.post(url, corpo(null, "Solo testo")).statusCode()).isEqualTo(400);
        // l'«Altro» degli altri ambiti non vale per il certificato
        assertThat(coord.post(url, corpo(altro(coord, "ABBONAMENTO"), "Altro")).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(altro(coord, "ABBONAMENTO"), null)).statusCode()).isEqualTo(400);
        assertThat(coord.post(url, corpo(idVoce(coord, "PAGAMENTO", "Importo sbagliato"), null)).statusCode()).isEqualTo(400);
        assertThat(riga("certificato_medico", cert).get("annullato_il")).as("i rifiuti non annullano").isNull();

        // con una voce (facoltativa) sì: voce copiata e autore
        assertThat(coord.post(url, corpo(tipoSbagliato, null)).statusCode()).isEqualTo(204);
        var r = riga("certificato_medico", cert);
        assertThat(r.get("annullato_il")).isNotNull();
        assertThat(r).containsEntry("motivo_voce", "Tipo sbagliato");
        assertThat(String.valueOf(r.get("annullato_da"))).isEqualTo(PERSONA_COORDINATORE);

        // senza voce, come oggi
        String bruno = persona(segr, "Certificato due");
        String cert2 = creaId(segr, "/api/clienti/" + bruno + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"scadenza\":\"2029-01-01\"}");
        assertThat(segr.post("/api/clienti/certificati/" + cert2 + "/annulla", "").statusCode()).isEqualTo(204);
        var r2 = riga("certificato_medico", cert2);
        assertThat(r2.get("annullato_il")).isNotNull();
        assertThat(r2.get("motivo_voce")).isNull();
        assertThat(r2.get("annullato_da")).isNotNull();
    }

    @Test
    void laSospensioneResteADueTocchiMaSalvaChiLAnnulla() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2028-03-02T10:00");
        String anna = persona(segr, "Sospesa");
        String abb = creaId(segr, "/api/clienti/" + anna + "/abbonamenti", "{\"tipo\":\"CORSO\",\"corsoId\":\"" + DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300,"
            + "\"dal\":\"2027-09-01\",\"al\":\"2028-06-30\"}");
        var creata = segr.post("/api/clienti/abbonamenti/" + abb + "/sospensioni", "{\"dal\":\"2028-04-03\",\"al\":\"2028-04-09\"}");
        assertThat(creata.statusCode()).as(creata.body()).isEqualTo(201);
        String sosp = (String) json(creata).get("id");
        // nessun motivo: un corpo vuoto basta
        assertThat(coord.post("/api/clienti/sospensioni/" + sosp + "/annulla", "{}").statusCode()).isEqualTo(204);
        var r = riga("sospensione", sosp);
        assertThat(r.get("annullata_il")).isNotNull();
        assertThat(String.valueOf(r.get("annullata_da"))).isEqualTo(PERSONA_COORDINATORE);
    }

    @Test
    void laSchedaMostraLeRigheAnnullateConAutoreEVoce() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2028-03-02T10:00");
        String anna = persona(segr, "Storico");
        String tess = creaId(segr, "/api/clienti/" + anna + "/tesseramenti", "{}");
        String cert = creaId(segr, "/api/clienti/" + anna + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"scadenza\":\"2029-01-01\"}");
        assertThat(coord.post("/api/clienti/tesseramenti/" + tess + "/annulla", corpo(idVoce(coord, "TESSERAMENTO", "Date sbagliate"), null)).statusCode()).isEqualTo(204);
        assertThat(coord.post("/api/clienti/certificati/" + cert + "/annulla", corpo(idVoce(coord, "CERTIFICATO", "Tipo sbagliato"), null)).statusCode()).isEqualTo(204);
        // «Nella scheda la riga annullata è sbiadita… annullato il 12/11 da Giulia Rossi · Registrato due volte»: le righe annullate stanno in un elenco a parte
        var scheda = json(segr.get("/api/clienti/" + anna));
        assertThat(elenco(scheda.get("tesseramenti")).stream().map(x -> x.get("id"))).as("fuori dai validi").doesNotContain(tess);
        assertThat(elenco(scheda.get("certificati")).stream().map(x -> x.get("id"))).as("fuori dai validi").doesNotContain(cert);
        var annullati = elenco(scheda.get("annullati"));
        var t = annullati.stream().filter(x -> "TESSERAMENTO".equals(x.get("tipo")) && tess.equals(x.get("id"))).findFirst();
        var c = annullati.stream().filter(x -> "CERTIFICATO".equals(x.get("tipo")) && cert.equals(x.get("id"))).findFirst();
        assertThat(t).as("il tesseramento annullato resta nella scheda").isPresent();
        assertThat(t.orElseThrow()).containsEntry("annullatoDa", "Paolo Galli").containsEntry("motivoVoce", "Date sbagliate");
        assertThat(t.orElseThrow().get("annullatoIl")).isNotNull();
        assertThat(c).as("il certificato annullato resta nella scheda").isPresent();
        assertThat(c.orElseThrow()).containsEntry("annullatoDa", "Paolo Galli").containsEntry("motivoVoce", "Tipo sbagliato");
        assertThat(c.orElseThrow().get("motivoTesto")).as("mai un testo libero sul certificato").isNull();
        assertThat(c.orElseThrow().get("annullatoIl")).isNotNull();
    }

    // ── Certificato «non più valido» ──────────────────────────────────────────────────────────────────────────────

    private static List<Object> codici(Map<String, Object> esito) {
        return elenco(esito.get("motivi")).stream().map(m -> m.get("codice")).toList();
    }

    private Map<String, Object> passa(ClientApi staff, String quando, String codice) throws Exception {
        orologio.alle(quando);
        var r = staff.post("/api/accessi/passaggi", "{\"codice\":\"" + codice + "\"}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    private static boolean unCodiceDelCertificato(Map<String, Object> esito) {
        return codici(esito).stream().anyMatch(c -> String.valueOf(c).startsWith("CERTIFICATO"));
    }

    @Test
    void unCertificatoNonPiuValidoEScadutoAlTornelloDaQuellaDataSenzaDirePerche() throws Exception {
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        orologio.alle("2028-06-01T09:00");
        String anna = persona(segr, "Tornello");
        String codice = UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase();
        creaId(segr, "/api/accessi/persone/" + anna + "/braccialetti", "{\"codice\":\"" + codice + "\"}");
        String cert = creaId(segr, "/api/clienti/" + anna + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"rilasciatoIl\":\"2028-05-01\",\"scadenza\":\"2029-05-01\"}");
        assertThat(unCodiceDelCertificato(passa(staff, "2028-06-02T06:00", codice))).as("certificato in regola").isFalse();

        assertThat(segr.post("/api/clienti/certificati/" + cert + "/non-valido", "{\"dal\":\"2028-06-03\",\"perche\":\"REVOCATO\"}").statusCode()).isEqualTo(204);
        // valido fino al giorno prima: il 2/6 passa ancora, dal 3/6 no
        assertThat(unCodiceDelCertificato(passa(staff, "2028-06-02T06:00", codice))).isFalse();
        assertThat(elenco(json(segr.get("/api/clienti/" + anna)).get("certificati")).getFirst()).containsEntry("valido", true)
            .containsEntry("nonValidoDal", "2028-06-03").containsEntry("nonValidoPerche", "REVOCATO");
        var rosso = passa(staff, "2028-06-03T06:00", codice);
        assertThat(rosso).containsEntry("verde", false);
        assertThat(codici(rosso)).contains("CERTIFICATO_NON_VALIDO").doesNotContain("CERTIFICATO_MANCANTE");
        assertThat((String) elenco(rosso.get("motivi")).stream().filter(m -> "CERTIFICATO_NON_VALIDO".equals(m.get("codice"))).findFirst().orElseThrow().get("messaggio"))
            .startsWith("Certificato medico non più valido dal ").endsWith(".");
        // il tornello non dice perché (è un dato del medico)
        String testoEsito = rosso.toString().toLowerCase();
        assertThat(testoEsito).doesNotContain("revocat").doesNotContain("sospes");
        assertThat(elenco(json(segr.get("/api/clienti/" + anna)).get("certificati")).getFirst()).containsEntry("valido", false);

        // non torna valido da solo: lo stato non si segna due volte, e serve un certificato nuovo
        assertBloccoADueRighe(segr.post("/api/clienti/certificati/" + cert + "/non-valido", "{\"dal\":\"2028-06-10\",\"perche\":\"SOSPESO\"}"));
        creaId(segr, "/api/clienti/" + anna + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"rilasciatoIl\":\"2028-06-04\",\"scadenza\":\"2029-06-04\"}");
        assertThat(unCodiceDelCertificato(passa(staff, "2028-06-04T06:00", codice))).as("con un certificato nuovo").isFalse();
    }

    /** Il messaggio del tornello usa la data lunga, come gli altri messaggi del tornello: «Certificato medico non più valido dal 03/06/2028.» */
    @Test
    void ilMessaggioDelTornelloHaLaDataLunga() throws Exception {
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        orologio.alle("2028-06-01T09:00");
        String anna = persona(segr, "Messaggio");
        String codice = UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase();
        creaId(segr, "/api/accessi/persone/" + anna + "/braccialetti", "{\"codice\":\"" + codice + "\"}");
        String cert = creaId(segr, "/api/clienti/" + anna + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"rilasciatoIl\":\"2028-05-01\",\"scadenza\":\"2029-05-01\"}");
        assertThat(segr.post("/api/clienti/certificati/" + cert + "/non-valido", "{\"dal\":\"2028-06-03\",\"perche\":\"SOSPESO\"}").statusCode()).isEqualTo(204);
        var rosso = passa(staff, "2028-06-03T06:00", codice);
        assertThat(elenco(rosso.get("motivi")).stream().filter(m -> "CERTIFICATO_NON_VALIDO".equals(m.get("codice"))).findFirst().orElseThrow().get("messaggio"))
            .isEqualTo("Certificato medico non più valido dal 03/06/2028.");
    }

    @Test
    void lStatoNonPiuValidoSiTogliePerErroreEIlTornelloTornaVerde() throws Exception {
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        orologio.alle("2028-06-05T09:00");
        String anna = persona(segr, "Errore");
        String codice = UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase();
        creaId(segr, "/api/accessi/persone/" + anna + "/braccialetti", "{\"codice\":\"" + codice + "\"}");
        String cert = creaId(segr, "/api/clienti/" + anna + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"rilasciatoIl\":\"2028-05-01\",\"scadenza\":\"2029-05-01\"}");
        assertThat(segr.post("/api/clienti/certificati/" + cert + "/non-valido", "{\"dal\":\"2028-06-05\",\"perche\":\"SOSPESO\"}").statusCode()).isEqualTo(204);
        assertThat(codici(passa(staff, "2028-06-05T09:30", codice))).contains("CERTIFICATO_NON_VALIDO");
        // segnato per errore: si toglie
        assertThat(staff.delete("/api/clienti/certificati/" + cert + "/non-valido").statusCode()).isEqualTo(403);
        assertThat(segr.delete("/api/clienti/certificati/" + cert + "/non-valido").statusCode()).isEqualTo(204);
        assertThat(unCodiceDelCertificato(passa(staff, "2028-06-05T09:40", codice))).isFalse();
        var scheda = elenco(json(segr.get("/api/clienti/" + anna)).get("certificati")).getFirst();
        assertThat(scheda).containsEntry("valido", true);
        assertThat(scheda.get("nonValidoDal")).isNull();
        assertThat(scheda.get("nonValidoPerche")).isNull();
        // e si può segnare di nuovo, questa volta davvero
        assertThat(segr.post("/api/clienti/certificati/" + cert + "/non-valido", "{\"dal\":\"2028-06-06\",\"perche\":\"REVOCATO\"}").statusCode()).isEqualTo(204);
    }

    @Test
    void ilCertificatoNonPiuValidoHaLeSueRegole() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var staff = come("staff@demo.leone");
        orologio.alle("2028-06-05T09:00");
        String anna = persona(segr, "Regole");
        String cert = creaId(segr, "/api/clienti/" + anna + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"rilasciatoIl\":\"2028-05-01\",\"scadenza\":\"2029-05-01\"}");
        String url = "/api/clienti/certificati/" + cert + "/non-valido";
        assertThat(staff.post(url, "{\"dal\":\"2028-06-06\",\"perche\":\"SOSPESO\"}").statusCode()).isEqualTo(403);
        assertThat(anonimo().post(url, "{\"dal\":\"2028-06-06\",\"perche\":\"SOSPESO\"}", false).statusCode()).isIn(401, 403);
        // il perché è una di due voci fisse, e nessun testo
        assertThat(segr.post(url, "{\"dal\":\"2028-06-06\",\"perche\":\"ALTRO\"}").statusCode()).isEqualTo(400);
        assertThat(segr.post(url, "{\"dal\":\"2028-06-06\"}").statusCode()).isEqualTo(400);
        assertThat(segr.post(url, "{\"perche\":\"SOSPESO\"}").statusCode()).isEqualTo(400);
        // non prima del rilascio
        assertThat(segr.post(url, "{\"dal\":\"2028-04-30\",\"perche\":\"SOSPESO\"}").statusCode()).isEqualTo(400);
        var dopoErrori = segr.get("/api/clienti/" + anna);
        assertThat(dopoErrori.statusCode()).as(dopoErrori.body()).isEqualTo(200);
        assertThat(elenco(json(dopoErrori).get("certificati")).getFirst().get("nonValidoDal")).isNull();
        assertThat(coord.post(url, "{\"dal\":\"2028-06-06\",\"perche\":\"SOSPESO\"}").statusCode()).isEqualTo(204);
        // un certificato annullato non si segna non valido (messaggio su due righe)
        String bruno = persona(segr, "Regole due");
        String cert2 = creaId(segr, "/api/clienti/" + bruno + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"rilasciatoIl\":\"2028-05-01\",\"scadenza\":\"2029-05-01\"}");
        assertThat(segr.post("/api/clienti/certificati/" + cert2 + "/annulla", "").statusCode()).isEqualTo(204);
        assertBloccoADueRighe(segr.post("/api/clienti/certificati/" + cert2 + "/non-valido", "{\"dal\":\"2028-06-06\",\"perche\":\"SOSPESO\"}"));
        // non è un annullamento: non lascia voce né annullo
        assertThat(riga("certificato_medico", cert).get("annullato_il")).isNull();
    }

    @Test
    void ilCertificatoNonPiuValidoContaComeScadutoNelleScadenzeENeiPromemoria() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2028-03-01T09:00");
        String corso = creaId(coord, "/api/corsi", "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Corso non valido " + sfx() + "\",\"tipo\":\"ALTRO\"}");
        String tipico = sfx();
        // due persone uguali: una con il certificato non più valido da prima, l'altra in ordine (controllo)
        String[] ids = new String[2], emails = new String[2], certs = new String[2];
        for (int i = 0; i < 2; i++) {
            ids[i] = creaId(segr, "/api/clienti", "{\"nome\":\"Nora" + tipico + i + "\",\"cognome\":\"Scadenza\",\"dataNascita\":\"2018-02-02\"}");
            emails[i] = "famiglia." + tipico + i + "@esempio.it";
            assertThat(segr.put("/api/clienti/" + ids[i] + "/contatti", "{\"email\":\"" + emails[i] + "\"}").statusCode()).isEqualTo(200);
            creaId(segr, "/api/clienti/" + ids[i] + "/abbonamenti", "{\"tipo\":\"CORSO\",\"corsoId\":\"" + corso + "\",\"volteASettimana\":2,\"dal\":\"2027-09-01\",\"al\":\"2028-06-30\"}");
            certs[i] = creaId(segr, "/api/clienti/" + ids[i] + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"rilasciatoIl\":\"2028-02-01\",\"scadenza\":\"2028-03-20\"}");
        }
        assertThat(segr.post("/api/clienti/certificati/" + certs[0] + "/non-valido", "{\"dal\":\"2028-02-20\",\"perche\":\"REVOCATO\"}").statusCode()).isEqualTo(204);

        var voci = elenco(json(segr.get("/api/scadenze?entro=60")).get("certificati"));
        var nonValido = voci.stream().filter(v -> ids[0].equals(v.get("personaId"))).findFirst().orElseThrow(() -> new AssertionError("il certificato non più valido manca dalle scadenze"));
        var inOrdine = voci.stream().filter(v -> ids[1].equals(v.get("personaId"))).findFirst().orElseThrow();
        assertThat(num(inOrdine.get("giorni"))).as("il certificato in ordine scade tra 19 giorni").isEqualTo(19);
        assertThat(num(nonValido.get("giorni"))).as("il non più valido conta come scaduto").isNegative();

        // i promemoria: «scade il…» parte per chi ha il certificato in ordine, non per chi lo ha già non più valido
        assertThat(segr.post("/api/promemoria/esegui", "{}").statusCode()).isEqualTo(200);
        assertThat(casella.per(emails[1])).as("controllo: il certificato in scadenza fa partire il promemoria").anyMatch(m -> m.getSubject().toLowerCase().contains("certificato"));
        assertThat(casella.per(emails[0])).noneMatch(m -> m.getSubject().toLowerCase().contains("certificato"));
    }

    // ── Permessi ──────────────────────────────────────────────────────────────────────────────────────────────────

    @Test
    void unAccountSenzaPermessiNonEntraInNessunaApiNuova() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var famiglia = accountCon(admin, null);
        String id = UUID.randomUUID().toString();
        String corpo = corpo(UUID.randomUUID().toString(), "x");
        String persona = persona(segr, "Senza permessi");
        String pag = paga(segr, persona, "Contanti", 10);
        for (var c : List.of(famiglia, anonimo())) {
            assertThat(c.post("/api/pagamenti/" + pag + "/annulla", corpo).statusCode()).isIn(401, 403);
            assertThat(c.post("/api/pagamenti/addebiti/" + id + "/annulla", corpo).statusCode()).isIn(401, 403);
            assertThat(c.post("/api/ricevute/" + id + "/annulla", corpo).statusCode()).isIn(401, 403);
            for (String cosa : List.of("certificati", "tesseramenti", "abbonamenti")) assertThat(c.post("/api/clienti/" + cosa + "/" + id + "/annulla", "{}").statusCode()).isIn(401, 403);
            assertThat(c.post("/api/clienti/certificati/" + id + "/non-valido", "{\"dal\":\"2028-06-06\",\"perche\":\"SOSPESO\"}").statusCode()).isIn(401, 403);
            assertThat(c.delete("/api/clienti/certificati/" + id + "/non-valido").statusCode()).isIn(401, 403);
        }
        // e nessuno dei tentativi ha annullato qualcosa
        assertThat(pagamentoDi(segr, persona, pag).get("annullatoIl")).isNull();
    }

    // ── L'elenco degli annullamenti (lotto B4: finché l'endpoint non c'è, i test restano in attesa) ───────────────────

    private HttpResponse<String> elencoAnnullamenti(ClientApi c, String query) throws Exception {
        return c.get("/api/annullamenti?" + query);
    }

    @Test
    void lElencoDegliAnnullamentiLoVedeSoloChiHaIlPermesso() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        var senzaRuoli = accountCon(admin, null);
        var risposta = elencoAnnullamenti(coord, "dal=2031-01-01&al=2031-12-31");
        assumeThat(risposta.statusCode()).as("in attesa di B4: GET /api/annullamenti non c'è ancora").isNotEqualTo(404);
        assertThat(risposta.statusCode()).as(risposta.body()).isEqualTo(200);
        assertThat(elencoAnnullamenti(admin, "dal=2031-01-01&al=2031-12-31").statusCode()).isEqualTo(200);
        for (var c : List.of(segr, senzaRuoli)) {
            assertThat(elencoAnnullamenti(c, "dal=2031-01-01&al=2031-12-31").statusCode()).isEqualTo(403);
            assertThat(c.get("/api/annullamenti.csv?dal=2031-01-01&al=2031-12-31").statusCode()).isEqualTo(403);
        }
        assertThat(elencoAnnullamenti(anonimo(), "dal=2031-01-01&al=2031-12-31").statusCode()).isIn(401, 403);
        assertThat(coord.get("/api/annullamenti.csv?dal=2031-01-01&al=2031-12-31").statusCode()).isEqualTo(200);
    }

    @Test
    void lElencoHaUnLimiteDi366GiorniPerRichiesta() throws Exception {
        var coord = come("coordinatore@demo.leone");
        assumeThat(elencoAnnullamenti(coord, "dal=2031-01-01&al=2031-12-31").statusCode()).as("in attesa di B4: GET /api/annullamenti non c'è ancora").isNotEqualTo(404);
        assertThat(elencoAnnullamenti(coord, "dal=2031-01-01&al=2031-12-31").statusCode()).isEqualTo(200);
        assertThat(elencoAnnullamenti(coord, "dal=2032-01-01&al=2032-12-31").statusCode()).as("2032 è bisestile: 366 giorni").isEqualTo(200);
        var troppo = elencoAnnullamenti(coord, "dal=2030-01-01&al=2032-12-31");
        assertThat(troppo.statusCode()).as(troppo.body()).isEqualTo(400);
        assertThat(coord.get("/api/annullamenti.csv?dal=2030-01-01&al=2032-12-31").statusCode()).isEqualTo(400);
        assertThat(elencoAnnullamenti(coord, "dal=2031-12-31&al=2031-01-01").statusCode()).isEqualTo(400);
    }

    @Test
    void lElencoMettePerLeggeriGliAnnulliATrovaIlPagamentoELeSueRicevuteInUnaRiga() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        assumeThat(elencoAnnullamenti(coord, "dal=2031-01-01&al=2031-12-31").statusCode()).as("in attesa di B4: GET /api/annullamenti non c'è ancora").isNotEqualTo(404);
        orologio.alle("2029-09-09T10:00");
        String papa = persona(segr, "Elenco");
        String uno = creaId(segr, "/api/clienti", "{\"nome\":\"Uno\",\"cognome\":\"Elenco\",\"dataNascita\":\"2017-01-01\"}");
        String due = creaId(segr, "/api/clienti", "{\"nome\":\"Due\",\"cognome\":\"Elenco\",\"dataNascita\":\"2019-01-01\"}");
        for (String figlio : List.of(uno, due)) creaId(segr, "/api/clienti/" + figlio + "/tutori", "{\"tutoreId\":\"" + papa + "\",\"relazione\":\"PADRE\"}");
        String a1 = addebito(segr, uno, "Corso uno", 100), a2 = addebito(segr, due, "Corso due", 80), cuffia = addebito(segr, papa, "Cuffia elenco", 8);
        String pag = (String) crea(segr, "/api/pagamenti", "{\"paganteId\":\"" + papa + "\",\"addebiti\":[\"" + a1 + "\",\"" + a2 + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(segr, "Contanti") + "\",\"importo\":180}],\"separati\":false}").get("id");
        var ricevute = emetti(segr, pag, "PERSONA");
        orologio.alle("2029-09-09T11:00");
        assertThat(coord.post("/api/pagamenti/addebiti/" + cuffia + "/annulla", corpo(idVoce(coord, "ADDEBITO", "Il cliente ha rinunciato"), null)).statusCode()).isEqualTo(204);
        assertThat(coord.post("/api/pagamenti/" + pag + "/annulla", corpo(idVoce(coord, "PAGAMENTO", "Registrato due volte"), null)).statusCode()).isEqualTo(204);

        var r = elencoAnnullamenti(coord, "dal=2029-09-09&al=2029-09-09");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        String corpoRisposta = r.body();
        // le righe del periodo: il pagamento (con il motivo), l'addebito; le ricevute automatiche stanno dentro la riga del pagamento
        assertThat(corpoRisposta).contains("Registrato due volte").contains("Il cliente ha rinunciato").contains(papa);
        for (var ric : ricevute) assertThat(corpoRisposta).as("la ricevuta " + ric.get("numero") + " compare").contains((String) ric.get("numero"));
        // filtro per periodo: un altro giorno non ha nulla di tutto questo
        var altroGiorno = elencoAnnullamenti(coord, "dal=2029-09-10&al=2029-09-10");
        assertThat(altroGiorno.statusCode()).isEqualTo(200);
        assertThat(altroGiorno.body()).doesNotContain(papa);
        // il CSV ha le stesse righe
        var csv = coord.get("/api/annullamenti.csv?dal=2029-09-09&al=2029-09-09");
        assertThat(csv.statusCode()).isEqualTo(200);
        assertThat(csv.body()).contains("Registrato due volte").contains("Il cliente ha rinunciato");
        // senza «Clienti» (solo soldi e elenco) le righe della scheda non si vedono
        var soloSoldi = accountCon(admin, "[\"PAGAMENTI\",\"PAGAMENTI_ANNULLA\",\"ANNULLAMENTI_ELENCO\"]");
        var visto = elencoAnnullamenti(soloSoldi, "dal=2029-09-09&al=2029-09-09");
        assertThat(visto.statusCode()).isEqualTo(200);
        assertThat(visto.body()).contains("Registrato due volte");
    }
}
