package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Annullamenti sulla scheda cliente e certificato «non più valido» (ADR 0031): abbonamento, tesseramento e certificato
 * registrati per errore si annullano con motivo facoltativo e autore (mai testo libero sul certificato); annulli a
 * catena sugli addebiti; sospensioni; certificato sospeso o revocato su tornello, scadenze e promemoria; permessi.
 */
class SchedaAnnullamentiTest extends ProvaApi {

    @Autowired
    JdbcTemplate db;

    @Autowired
    AmbienteDiProva.CasellaFinta casella;

    // ── Aiuti ───────────────────────────────────────────────────────────────

    private String persona(ClientApi segr, String nome) throws Exception {
        return creaId(segr, "/api/clienti", "{\"nome\":\"" + nome + "\",\"cognome\":\"Prova\",\"dataNascita\":\"1985-02-03\"}");
    }

    /** L'id della voce con quel testo che vale per l'ambito. */
    private static String voce(ClientApi admin, String testo, String ambito) throws Exception {
        return mappe(admin.get("/api/impostazioni/motivi-annullamento")).stream()
            .filter(v -> testo.equals(v.get("testo")) && ((List<?>) v.get("ambiti")).contains(ambito)).findFirst()
            .orElseThrow(() -> new AssertionError("Manca la voce " + testo + " per " + ambito)).get("id").toString();
    }

    private static String corpo(String motivoId, String testo) {
        return "{" + (motivoId == null ? "" : "\"motivoId\":\"" + motivoId + "\"") + (motivoId != null && testo != null ? "," : "")
            + (testo == null ? "" : "\"testo\":\"" + testo + "\"") + "}";
    }

    private String certificato(ClientApi segr, String persona, String scadenza) throws Exception {
        return creaId(segr, "/api/clienti/" + persona + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"scadenza\":\"" + scadenza + "\"}");
    }

    private Map<String, Object> riga(String tabella, String id) {
        return db.queryForMap("select * from " + tabella + " where id = ?::uuid", id);
    }

    /** Il nome di chi ha annullato, letto dal database. */
    private String autoreDi(String tabella, String colonna, String id) {
        return db.queryForObject("select p.nome || ' ' || p.cognome from " + tabella + " t join persona p on p.id = t." + colonna + " where t.id = ?::uuid", String.class, id);
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> motivi(Map<String, Object> esito) {
        return (List<Map<String, Object>>) esito.get("motivi");
    }

    private static List<Object> codici(Map<String, Object> esito) {
        return motivi(esito).stream().map(x -> x.get("codice")).toList();
    }

    private Map<String, Object> passa(ClientApi staff, String quando, String codice) throws Exception {
        orologio.alle(quando);
        return ok(staff.post("/api/accessi/passaggi", "{\"codice\":\"" + codice + "\"}"));
    }

    private Map<String, Object> voceCertificato(ClientApi segr, String nome) throws Exception {
        return elenco(ok(segr.get("/api/scadenze?entro=30")).get("certificati")).stream()
            .filter(v -> nome.equals(v.get("nome")) && "CERTIFICATO".equals(v.get("tipo"))).findFirst().orElse(null);
    }

    // ── Annulli sulla scheda ────────────────────────────────────────────────

    @Test
    void gliAbbonamentiAnnullatiDellaSchedaPortanoIlCorsoELIngressiDelCarnet() throws Exception {
        var segr = come("segreteria@demo.leone");
        String p = persona(segr, "Corsoannullato");
        String corso = creaId(segr, "/api/clienti/" + p + "/abbonamenti",
            "{\"tipo\":\"CORSO\",\"corsoId\":\"" + PagamentiTest.DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        String carnetLibero = creaId(segr, "/api/clienti/" + p + "/abbonamenti", "{\"tipo\":\"CARNET\",\"ingressi\":5,\"dal\":\"2028-01-01\"}");
        String carnetCorso = creaId(segr, "/api/clienti/" + p + "/abbonamenti",
            "{\"tipo\":\"CARNET\",\"ingressi\":8,\"corsoId\":\"" + PagamentiTest.DELFINO_GIALLO + "\",\"dal\":\"2028-01-01\"}");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        String cert = certificato(segr, p, "2030-12-31");
        // il nome del corso, come lo mostra l'abbonamento attivo
        String nomeCorso = (String) elenco(ok(segr.get("/api/clienti/" + p)).get("abbonamenti")).stream()
            .filter(a -> corso.equals(a.get("id"))).findFirst().orElseThrow().get("corso");
        assertThat(nomeCorso).isNotBlank();
        for (String[] x : new String[][] {{"abbonamenti", corso}, {"abbonamenti", carnetLibero}, {"abbonamenti", carnetCorso}, {"tesseramenti", tess}, {"certificati", cert}})
            assertThat(segr.post("/api/clienti/" + x[0] + "/" + x[1] + "/annulla", "").statusCode()).isEqualTo(204);
        var annullati = elenco(ok(segr.get("/api/clienti/" + p)).get("annullati"));
        assertThat(annullati).hasSize(5);
        Function<String, Map<String, Object>> per = id -> annullati.stream().filter(a -> id.equals(a.get("id"))).findFirst().orElseThrow();
        assertThat(per.apply(corso)).containsEntry("dettaglio", "CORSO").containsEntry("corso", nomeCorso).containsEntry("ingressi", null);
        assertThat(per.apply(carnetLibero)).containsEntry("dettaglio", "CARNET").containsEntry("corso", null).containsEntry("ingressi", 5);
        assertThat(per.apply(carnetCorso)).containsEntry("dettaglio", "CARNET").containsEntry("corso", nomeCorso).containsEntry("ingressi", 8);
        assertThat(per.apply(tess)).containsEntry("corso", null).containsEntry("ingressi", null);
        assertThat(per.apply(cert)).containsEntry("corso", null).containsEntry("ingressi", null);
    }

    @Test
    void annulloSenzaCorpoComeOggiMaConLAutore() throws Exception {
        var segr = come("segreteria@demo.leone");
        String p = persona(segr, "Senzacorpo");
        String cert = certificato(segr, p, "2030-12-31");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        String abb = creaId(segr, "/api/clienti/" + p + "/abbonamenti", "{\"tipo\":\"CARNET\",\"ingressi\":5,\"dal\":\"2028-01-01\"}");
        for (String[] x : new String[][] {{"certificati", "certificato_medico", cert, ""}, {"tesseramenti", "tesseramento", tess, ""}, {"abbonamenti", "abbonamento", abb, "{}"}}) {
            assertThat(segr.post("/api/clienti/" + x[0] + "/" + x[2] + "/annulla", x[3]).statusCode()).as(x[0]).isEqualTo(204);
            var r = riga(x[1], x[2]);
            assertThat(r.get("annullato_il")).as(x[0]).isNotNull();
            assertThat(autoreDi(x[1], "annullato_da", x[2])).as(x[0]).isEqualTo("Anna Villa");
            assertThat(r.get("motivo_id")).isNull();
            assertThat(r.get("motivo_voce")).isNull();
        }
        // fuori dagli elenchi attivi; stanno in «annullati» con chi, quando e senza voce
        var scheda = ok(segr.get("/api/clienti/" + p));
        assertThat(elenco(scheda.get("certificati"))).isEmpty();
        assertThat(elenco(scheda.get("tesseramenti"))).isEmpty();
        assertThat(elenco(scheda.get("abbonamenti"))).isEmpty();
        var annullati = elenco(scheda.get("annullati"));
        assertThat(annullati).extracting(a -> a.get("tipo")).containsExactlyInAnyOrder("CERTIFICATO", "TESSERAMENTO", "ABBONAMENTO");
        assertThat(annullati).allSatisfy(a -> assertThat(a).containsEntry("annullatoDa", "Anna Villa").containsEntry("motivoVoce", null));
        assertThat(annullati).allSatisfy(a -> assertThat(a.get("annullatoIl")).isNotNull());
        assertThat(annullati).extracting(a -> a.get("id")).containsExactlyInAnyOrder(cert, tess, abb);
        // un secondo annullo non cambia niente; id o tipo sconosciuto -> 404
        assertThat(segr.post("/api/clienti/certificati/" + cert + "/annulla", "{}").statusCode()).isEqualTo(204);
        assertThat(segr.post("/api/clienti/certificati/" + UUID.randomUUID() + "/annulla", "").statusCode()).isEqualTo(404);
        assertThat(segr.post("/api/clienti/cose/" + cert + "/annulla", "").statusCode()).isEqualTo(404);
    }

    @Test
    void annulloConLaVoceELaCopiaDelTesto() throws Exception {
        var segr = come("segreteria@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr, "Convoce");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        String cert = certificato(segr, p, "2030-12-31");
        String sbagliate = voce(admin, "Date sbagliate", "TESSERAMENTO");
        assertThat(segr.post("/api/clienti/tesseramenti/" + tess + "/annulla", corpo(sbagliate, null)).statusCode()).isEqualTo(204);
        var t = riga("tesseramento", tess);
        assertThat(t.get("motivo_id")).hasToString(sbagliate);
        assertThat(t.get("motivo_voce")).isEqualTo("Date sbagliate");
        assertThat(t.get("motivo_annullamento")).isNull();
        // anche il certificato: solo la voce
        String tipo = voce(admin, "Tipo sbagliato", "CERTIFICATO");
        assertThat(segr.post("/api/clienti/certificati/" + cert + "/annulla", corpo(tipo, null)).statusCode()).isEqualTo(204);
        var c = riga("certificato_medico", cert);
        assertThat(c.get("motivo_voce")).isEqualTo("Tipo sbagliato");
        assertThat(autoreDi("certificato_medico", "annullato_da", cert)).isEqualTo("Anna Villa");
        // nella scheda: fuori dai validi, dentro «annullati» con autore, data e voce (mai testo sul certificato)
        var scheda = ok(segr.get("/api/clienti/" + p));
        assertThat(elenco(scheda.get("tesseramenti"))).extracting(x -> x.get("id")).doesNotContain(tess);
        assertThat(elenco(scheda.get("certificati"))).extracting(x -> x.get("id")).doesNotContain(cert);
        var annullati = elenco(scheda.get("annullati"));
        assertThat(annullati).hasSize(2);
        var tessAnnullato = annullati.stream().filter(a -> "TESSERAMENTO".equals(a.get("tipo"))).findFirst().orElseThrow();
        assertThat(tessAnnullato).containsEntry("motivoVoce", "Date sbagliate").containsEntry("motivoTesto", null).containsEntry("annullatoDa", "Anna Villa");
        assertThat(tessAnnullato.get("annullatoIl")).isNotNull();
        var certAnnullato = annullati.stream().filter(a -> "CERTIFICATO".equals(a.get("tipo"))).findFirst().orElseThrow();
        assertThat(certAnnullato).containsEntry("motivoVoce", "Tipo sbagliato").containsEntry("motivoTesto", null).containsEntry("annullatoDa", "Anna Villa");
        assertThat(certAnnullato.get("annullatoIl")).isNotNull();
    }

    @Test
    void conAltroServeIlTestoEResta() throws Exception {
        var segr = come("segreteria@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr, "Altro");
        String abb = creaId(segr, "/api/clienti/" + p + "/abbonamenti", "{\"tipo\":\"CARNET\",\"ingressi\":5,\"dal\":\"2028-01-01\"}");
        String altro = voce(admin, "Altro", "ABBONAMENTO");
        String url = "/api/clienti/abbonamenti/" + abb + "/annulla";
        // «Altro» senza testo o troppo lungo: 400 e non si annulla niente
        var senza = segr.post(url, corpo(altro, null));
        assertThat(senza.statusCode()).isEqualTo(400);
        assertThat(senza.body()).contains("Scrivi il motivo");
        assertThat(segr.post(url, corpo(altro, "x".repeat(301))).statusCode()).isEqualTo(400);
        // voci di altri ambiti o sconosciute non valgono
        assertThat(segr.post(url, corpo(voce(admin, "Tipo sbagliato", "CERTIFICATO"), null)).statusCode()).isEqualTo(400);
        assertThat(segr.post(url, corpo(voce(admin, "Metodo di pagamento sbagliato", "PAGAMENTO"), null)).statusCode()).isEqualTo(400);
        assertThat(segr.post(url, corpo(UUID.randomUUID().toString(), null)).statusCode()).isEqualTo(400);
        assertThat(riga("abbonamento", abb).get("annullato_il")).isNull();

        assertThat(segr.post(url, corpo(altro, "Cambiato il turno con la segreteria")).statusCode()).isEqualTo(204);
        var r = riga("abbonamento", abb);
        assertThat(r.get("motivo_voce")).isEqualTo("Altro");
        assertThat(r.get("motivo_annullamento")).isEqualTo("Cambiato il turno con la segreteria");
        assertThat(r.get("annullo_automatico")).isEqualTo(false);
        assertThat(elenco(ok(segr.get("/api/clienti/" + p)).get("annullati")).getFirst())
            .containsEntry("tipo", "ABBONAMENTO").containsEntry("motivoVoce", "Altro").containsEntry("motivoTesto", "Cambiato il turno con la segreteria");
    }

    @Test
    void perIlCertificatoUnTestoDa400AncheSenzaVoce() throws Exception {
        var segr = come("segreteria@demo.leone");
        var admin = come("admin@demo.leone");
        String p = persona(segr, "Certtesto");
        String cert = certificato(segr, p, "2030-12-31");
        String url = "/api/clienti/certificati/" + cert + "/annulla";
        var solo = segr.post(url, corpo(null, "Ha avuto un infortunio"));
        assertThat(solo.statusCode()).isEqualTo(400);
        assertThat(solo.body()).contains("certificato").contains("scegli una voce");
        assertThat(segr.post(url, corpo(voce(admin, "Registrato due volte", "CERTIFICATO"), "Ha avuto un infortunio")).statusCode()).isEqualTo(400);
        // l'«Altro» e le voci di altri ambiti non valgono sul certificato
        assertThat(segr.post(url, corpo(voce(admin, "Altro", "ABBONAMENTO"), "Altro")).statusCode()).isEqualTo(400);
        assertThat(segr.post(url, corpo(voce(admin, "Altro", "ABBONAMENTO"), null)).statusCode()).isEqualTo(400);
        assertThat(segr.post(url, corpo(voce(admin, "Importo sbagliato", "PAGAMENTO"), null)).statusCode()).isEqualTo(400);
        assertThat(riga("certificato_medico", cert).get("annullato_il")).isNull();
        // un testo di soli spazi è come nessun testo
        assertThat(segr.post(url, corpo(voce(admin, "Registrato due volte", "CERTIFICATO"), "  ")).statusCode()).isEqualTo(204);
        // la colonna del testo libero sul certificato non esiste
        assertThat(db.queryForObject("select count(*) from information_schema.columns where table_schema = current_schema() and table_name = 'certificato_medico' and column_name = 'motivo_annullamento'",
            Integer.class)).isZero();
    }

    @Test
    void annulloDiAbbonamentoOTesseramentoAnnullaGliAddebitiESiFermaSePagati() throws Exception {
        var segr = come("segreteria@demo.leone");
        var admin = come("admin@demo.leone");
        // abbonamento annullato con motivo: passa il motivo agli addebiti automatici
        String p = persona(segr, "Catena");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        String abb = creaId(segr, "/api/clienti/" + p + "/abbonamenti",
            "{\"tipo\":\"CORSO\",\"corsoId\":\"" + PagamentiTest.DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        var iniziali = elenco(ok(segr.get("/api/pagamenti/persone/" + p)).get("addebiti"));
        String addTess = (String) iniziali.stream().filter(a -> tess.equals(a.get("riferimentoId"))).findFirst().orElseThrow().get("id");
        List<String> addAbbIds = iniziali.stream().filter(a -> abb.equals(a.get("riferimentoId"))).map(a -> (String) a.get("id")).toList();
        assertThat(addAbbIds).isNotEmpty();

        assertThat(segr.post("/api/clienti/abbonamenti/" + abb + "/annulla", corpo(voce(admin, "Persona sbagliata", "ABBONAMENTO"), null)).statusCode()).isEqualTo(204);
        var dopoAbb = elenco(ok(segr.get("/api/pagamenti/persone/" + p)).get("addebiti"));
        assertThat(dopoAbb.stream().filter(a -> addAbbIds.contains(a.get("id")))).hasSameSizeAs(addAbbIds).allSatisfy(a -> {
            assertThat(a).containsEntry("stato", "ANNULLATO").containsEntry("annulloAutomatico", true)
                .containsEntry("motivoVoce", "Abbonamento annullato").containsEntry("motivoTesto", "Persona sbagliata");
            assertThat(a.get("annullatoDa")).isNotNull();
        });

        // tesseramento annullato senza motivo: anche il suo addebito diventa automatico
        assertThat(segr.post("/api/clienti/tesseramenti/" + tess + "/annulla", "").statusCode()).isEqualTo(204);
        var tessAdd = elenco(ok(segr.get("/api/pagamenti/persone/" + p)).get("addebiti")).stream().filter(a -> addTess.equals(a.get("id"))).findFirst().orElseThrow();
        assertThat(tessAdd).containsEntry("stato", "ANNULLATO").containsEntry("annulloAutomatico", true).containsEntry("motivoVoce", "Tesseramento annullato");

        // abbonamento annullato senza corpo: gli addebiti diventano comunque automatici
        String pSenza = persona(segr, "Catena senza motivo");
        String abbSenza = creaId(segr, "/api/clienti/" + pSenza + "/abbonamenti",
            "{\"tipo\":\"CORSO\",\"corsoId\":\"" + PagamentiTest.DELFINO_GIALLO + "\",\"volteASettimana\":1,\"importo\":300}");
        var addebitiSenza = elenco(ok(segr.get("/api/pagamenti/persone/" + pSenza)).get("addebiti"));
        assertThat(addebitiSenza).isNotEmpty().allSatisfy(a -> assertThat(a.get("stato")).isNotEqualTo("ANNULLATO"));
        assertThat(segr.post("/api/clienti/abbonamenti/" + abbSenza + "/annulla", "").statusCode()).isEqualTo(204);
        assertThat(elenco(ok(segr.get("/api/pagamenti/persone/" + pSenza)).get("addebiti"))).hasSameSizeAs(addebitiSenza).allSatisfy(a -> {
            assertThat(a).containsEntry("stato", "ANNULLATO").containsEntry("annulloAutomatico", true).containsEntry("motivoVoce", "Abbonamento annullato");
            assertThat(a.get("annullatoDa")).isNotNull();
        });

        // con un pagamento sopra, il tesseramento non si annulla: blocco su due righe e addebito intatto
        String pPagato = persona(segr, "Catena ferma");
        String tessPagato = creaId(segr, "/api/clienti/" + pPagato + "/tesseramenti", "{}");
        String addPagato = (String) elenco(ok(segr.get("/api/pagamenti/persone/" + pPagato)).get("addebiti")).stream()
            .filter(x -> tessPagato.equals(x.get("riferimentoId"))).findFirst().orElseThrow().get("id");
        crea(segr, "/api/pagamenti", "{\"paganteId\":\"" + pPagato + "\",\"addebiti\":[\"" + addPagato + "\"],\"metodi\":[{\"metodoId\":\""
            + metodoPagamento(segr, "Contanti") + "\",\"importo\":35}]}");
        assertBloccoADueRighe(segr.post("/api/clienti/tesseramenti/" + tessPagato + "/annulla", corpo(voce(admin, "Date sbagliate", "TESSERAMENTO"), null)));
        assertThat(elenco(ok(segr.get("/api/pagamenti/persone/" + pPagato)).get("addebiti")).stream()
            .filter(x -> addPagato.equals(x.get("id"))).findFirst().orElseThrow().get("annullatoIl")).isNull();
    }

    @Test
    void laSospensioneSalvaChiLHaAnnullata() throws Exception {
        var segr = come("segreteria@demo.leone");
        String p = persona(segr, "Sospesa");
        String abb = creaId(segr, "/api/clienti/" + p + "/abbonamenti", "{\"tipo\":\"CARNET\",\"ingressi\":10,\"dal\":\"2050-01-01\",\"al\":\"2050-12-31\"}");
        String sosp = creaId(segr, "/api/clienti/abbonamenti/" + abb + "/sospensioni", "{\"dal\":\"2050-03-01\",\"al\":\"2050-03-15\",\"motivo\":\"Infortunio\"}");
        assertThat(riga("sospensione", sosp).get("annullata_da")).isNull();
        assertThat(segr.post("/api/clienti/sospensioni/" + sosp + "/annulla", "{}").statusCode()).isEqualTo(204);
        assertThat(riga("sospensione", sosp).get("annullata_il")).isNotNull();
        assertThat(autoreDi("sospensione", "annullata_da", sosp)).isEqualTo("Anna Villa");
    }

    @Test
    void ilPermessoClientiServeAncheAdesso() throws Exception {
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        String p = persona(segr, "Permessi");
        String cert = certificato(segr, p, "2030-12-31");
        String tess = creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        String abb = creaId(segr, "/api/clienti/" + p + "/abbonamenti", "{\"tipo\":\"CARNET\",\"ingressi\":5,\"dal\":\"2028-01-01\"}");

        assert403(staff.post("/api/clienti/certificati/" + cert + "/annulla", "{}"));
        assert403(staff.post("/api/clienti/tesseramenti/" + tess + "/annulla", "{}"));
        assert403(staff.post("/api/clienti/abbonamenti/" + abb + "/annulla", "{}"));
        assert403(staff.post("/api/clienti/certificati/" + cert + "/non-valido", "{\"dal\":\"2030-01-01\",\"perche\":\"REVOCATO\"}"));
        assert403(staff.delete("/api/clienti/certificati/" + cert + "/non-valido"));
        assertThat(anonimo().post("/api/clienti/certificati/" + cert + "/annulla", "{}", false).statusCode()).isIn(401, 403);
        assertThat(anonimo().post("/api/clienti/certificati/" + cert + "/non-valido", "{\"dal\":\"2030-01-01\",\"perche\":\"REVOCATO\"}", false).statusCode()).isIn(401, 403);
        assertThat(riga("certificato_medico", cert).get("annullato_il")).isNull();
        assertThat(riga("tesseramento", tess).get("annullato_il")).isNull();
        assertThat(riga("abbonamento", abb).get("annullato_il")).isNull();
    }

    // ── Certificato «non più valido» ────────────────────────────────────────

    @Test
    void alTornelloUnCertificatoNonPiuValidoContaComeScadutoSenzaDirePerche() throws Exception {
        var segr = come("segreteria@demo.leone");
        var staff = come("giulia@demo.leone");
        orologio.alle("2028-01-02T11:00");
        String p = persona(segr, "Tornello");
        String codice = UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase();
        creaId(segr, "/api/accessi/persone/" + p + "/braccialetti", "{\"codice\":\"" + codice + "\"}");
        String cert = certificato(segr, p, "2028-12-31");
        creaId(segr, "/api/clienti/" + p + "/tesseramenti", "{}");
        creaId(segr, "/api/clienti/" + p + "/abbonamenti", "{\"tipo\":\"CARNET\",\"ingressi\":20,\"dal\":\"2028-01-01\"}");

        // segnato in anticipo: il certificato non vale dal 3/1
        var segna = segr.post("/api/clienti/certificati/" + cert + "/non-valido", "{\"dal\":\"2028-01-03\",\"perche\":\"REVOCATO\"}");
        assertThat(segna.statusCode()).as(segna.body()).isEqualTo(204);
        var dbRiga = riga("certificato_medico", cert);
        assertThat(dbRiga.get("non_valido_perche")).isEqualTo("REVOCATO");
        assertThat(dbRiga.get("non_valido_segnato_il")).isNotNull();
        assertThat(autoreDi("certificato_medico", "non_valido_segnato_da", cert)).isEqualTo("Anna Villa");

        // il 2/1 è ancora verde (e valido in scheda con lo stato futuro); il 3/1 rosso con data lunga e senza il perché
        assertThat(passa(staff, "2028-01-02T12:00", codice).get("verde")).isEqualTo(true);
        assertThat(elenco(ok(segr.get("/api/clienti/" + p)).get("certificati")).getFirst())
            .containsEntry("valido", true).containsEntry("nonValidoDal", "2028-01-03").containsEntry("nonValidoPerche", "REVOCATO");
        var rosso = passa(staff, "2028-01-03T12:00", codice);
        assertThat(rosso.get("verde")).isEqualTo(false);
        assertThat(codici(rosso)).containsExactly("CERTIFICATO_NON_VALIDO").doesNotContain("CERTIFICATO_MANCANTE");
        var motivo = motivi(rosso).getFirst();
        assertThat(motivo.get("messaggio")).isEqualTo("Certificato medico non più valido dal 03/01/2028.");
        assertThat(motivo.get("rimedio")).isEqualTo("Portare un certificato nuovo in segreteria.");
        assertThat(rosso.toString().toLowerCase()).doesNotContain("revocat").doesNotContain("sospes");

        // la scheda il 3/1 mostra stato, data, autore e valido=false
        orologio.alle("2028-01-03T12:00");
        assertThat(segr.get("/api/clienti/" + p).body())
            .contains("\"nonValidoDal\":\"2028-01-03\"").contains("\"nonValidoPerche\":\"REVOCATO\"")
            .contains("\"nonValidoSegnatoDa\":\"Anna Villa\"").contains("\"valido\":false");

        // segnato per errore: si toglie e torna verde; un secondo DELETE è idempotente e conserva la traccia
        assertThat(segr.delete("/api/clienti/certificati/" + cert + "/non-valido").statusCode()).isEqualTo(204);
        var tracciaPrima = riga("certificato_medico", cert).get("non_valido_tolto_il");
        assertThat(segr.delete("/api/clienti/certificati/" + cert + "/non-valido").statusCode()).isEqualTo(204);
        assertThat(riga("certificato_medico", cert).get("non_valido_tolto_il")).isEqualTo(tracciaPrima);
        var tolto = riga("certificato_medico", cert);
        assertThat(tolto.get("non_valido_dal")).isNull();
        assertThat(tolto.get("non_valido_perche")).isNull();
        assertThat(tolto.get("non_valido_segnato_il")).isNull();
        assertThat(tolto.get("non_valido_tolto_il")).isNotNull();
        assertThat(autoreDi("certificato_medico", "non_valido_tolto_da", cert)).isEqualTo("Anna Villa");
        var dopoTolto = elenco(ok(segr.get("/api/clienti/" + p)).get("certificati")).getFirst();
        assertThat(dopoTolto).containsEntry("nonValidoDal", null).containsEntry("nonValidoPerche", null)
            .containsEntry("nonValidoToltoDa", "Anna Villa").containsEntry("valido", true);
        assertThat(dopoTolto.get("nonValidoToltoIl")).isNotNull();
        assertThat(passa(staff, "2028-01-04T12:00", codice).get("verde")).isEqualTo(true);

        // sospeso dal 5/1: non torna valido da solo; serve un certificato nuovo
        assertThat(segr.post("/api/clienti/certificati/" + cert + "/non-valido", "{\"dal\":\"2028-01-05\",\"perche\":\"SOSPESO\"}").statusCode()).isEqualTo(204);
        assertThat(codici(passa(staff, "2028-01-06T12:00", codice))).containsExactly("CERTIFICATO_NON_VALIDO");
        assertThat(codici(passa(staff, "2028-02-01T12:00", codice))).containsExactly("CERTIFICATO_NON_VALIDO");
        certificato(segr, p, "2029-06-30");
        assertThat(passa(staff, "2028-02-02T12:00", codice).get("verde")).isEqualTo(true);
    }

    @Test
    void ilStatoSiSegnaSoloAlleCondizioni() throws Exception {
        var segr = come("segreteria@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2028-01-02T11:00");
        String p = persona(segr, "Condizioni");
        String cert = creaId(segr, "/api/clienti/" + p + "/certificati", "{\"tipo\":\"AGONISTICO\",\"rilasciatoIl\":\"2027-06-01\",\"scadenza\":\"2028-12-31\"}");
        String url = "/api/clienti/certificati/" + cert + "/non-valido";

        assertThat(segr.post(url, "{\"perche\":\"REVOCATO\"}").statusCode()).isEqualTo(400);
        assertThat(segr.post(url, "{\"dal\":\"2028-01-03\"}").statusCode()).isEqualTo(400);
        assertThat(segr.post(url, "{\"dal\":\"2028-01-03\",\"perche\":\"SCADUTO\"}").statusCode()).isEqualTo(400);
        assertThat(segr.post(url, "{\"dal\":\"2028-01-03\",\"perche\":\"ALTRO\"}").statusCode()).isEqualTo(400);
        var prima = segr.post(url, "{\"dal\":\"2027-05-31\",\"perche\":\"REVOCATO\"}");
        assertThat(prima.statusCode()).isEqualTo(400);
        assertThat(prima.body()).contains("rilascio");
        assertThat(elenco(ok(segr.get("/api/clienti/" + p)).get("certificati")).getFirst().get("nonValidoDal")).isNull();

        // anche il coordinatore ha «Clienti»; segnare non valido non annulla il certificato
        assertThat(coord.post(url, "{\"dal\":\"2027-06-01\",\"perche\":\"REVOCATO\"}").statusCode()).isEqualTo(204);
        assertThat(riga("certificato_medico", cert).get("annullato_il")).isNull();
        // già non valido: 409 su due righe
        assertBloccoADueRighe(segr.post(url, "{\"dal\":\"2028-01-03\",\"perche\":\"SOSPESO\"}"));
        // annullato: 409 su due righe
        String annullato = certificato(segr, p, "2028-12-31");
        assertThat(segr.post("/api/clienti/certificati/" + annullato + "/annulla", "").statusCode()).isEqualTo(204);
        assertBloccoADueRighe(segr.post("/api/clienti/certificati/" + annullato + "/non-valido", "{\"dal\":\"2028-01-03\",\"perche\":\"SOSPESO\"}"));
        // sconosciuto: 404
        assertThat(segr.post("/api/clienti/certificati/" + UUID.randomUUID() + "/non-valido", "{\"dal\":\"2028-01-03\",\"perche\":\"SOSPESO\"}").statusCode()).isEqualTo(404);
        assertThat(segr.delete("/api/clienti/certificati/" + UUID.randomUUID() + "/non-valido").statusCode()).isEqualTo(404);
        // un certificato non valido si può annullare (registrato per errore)
        assertThat(segr.post("/api/clienti/certificati/" + cert + "/annulla", "").statusCode()).isEqualTo(204);
    }

    @Test
    void ilDatabaseTieneInsiemeITreCampiDelloStato() throws Exception {
        var segr = come("segreteria@demo.leone");
        String p = persona(segr, "Vincoli");
        String cert = certificato(segr, p, "2030-12-31");
        for (String parziale : List.of("non_valido_dal = current_date", "non_valido_perche = 'REVOCATO'", "non_valido_segnato_il = now()")) {
            assertThatThrownBy(() -> db.update("update certificato_medico set " + parziale + " where id = ?::uuid", cert))
                .as(parziale).isInstanceOf(DataIntegrityViolationException.class);
        }
        assertThatThrownBy(() -> db.update(
            "update certificato_medico set non_valido_dal = current_date, non_valido_perche = 'ALTRO', non_valido_segnato_il = now() where id = ?::uuid", cert))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(db.update("update certificato_medico set non_valido_dal = current_date, non_valido_perche = 'SOSPESO', non_valido_segnato_il = now() where id = ?::uuid", cert)).isEqualTo(1);
    }

    @Test
    void scadenzeEPromemoriaLoContanoComeScaduto() throws Exception {
        var segr = come("segreteria@demo.leone");
        orologio.alle("2028-03-01T09:00");
        // Una con il certificato già non più valido dal 20/2; l'altra ancora valido, segnato in anticipo dal 10/3
        String passata = persona(segr, "Scaduta");
        String futura = persona(segr, "Inanticipo");
        String emailPassata = "famiglia.scaduta." + sfx() + "@esempio.it";
        String emailFutura = "famiglia.inanticipo." + sfx() + "@esempio.it";
        ok(segr.put("/api/clienti/" + passata + "/contatti", "{\"email\":\"" + emailPassata + "\"}"));
        ok(segr.put("/api/clienti/" + futura + "/contatti", "{\"email\":\"" + emailFutura + "\"}"));
        for (String x : List.of(passata, futura)) {
            creaId(segr, "/api/clienti/" + x + "/abbonamenti", "{\"tipo\":\"CARNET\",\"ingressi\":10,\"dal\":\"2028-01-01\"}");
            creaId(segr, "/api/clienti/" + x + "/tesseramenti", "{}");
        }
        String certPassata = certificato(segr, passata, "2028-12-31");
        String certFutura = certificato(segr, futura, "2028-12-31");
        assertThat(voceCertificato(segr, "Scaduta")).isNull();
        assertThat(voceCertificato(segr, "Inanticipo")).isNull();

        assertThat(segr.post("/api/clienti/certificati/" + certPassata + "/non-valido", "{\"dal\":\"2028-02-20\",\"perche\":\"REVOCATO\"}").statusCode()).isEqualTo(204);
        assertThat(segr.post("/api/clienti/certificati/" + certFutura + "/non-valido", "{\"dal\":\"2028-03-10\",\"perche\":\"SOSPESO\"}").statusCode()).isEqualTo(204);

        // nelle scadenze: l'ultimo giorno buono è il giorno prima, senza mai citare revoca o sospensione
        var scaduta = voceCertificato(segr, "Scaduta");
        assertThat(scaduta).containsEntry("tipo", "CERTIFICATO").containsEntry("scadenza", "2028-02-19").containsEntry("giorni", -11);
        var inScadenza = voceCertificato(segr, "Inanticipo");
        assertThat(inScadenza).containsEntry("scadenza", "2028-03-09").containsEntry("giorni", 8);
        assertThat(scaduta.toString().toLowerCase()).doesNotContain("revocat").doesNotContain("sospes");

        // il promemoria «in scadenza» parte per chi sta per perdere il certificato, non per chi l'ha già perso
        ok(segr.post("/api/promemoria/esegui", "{}"));
        var arrivate = casella.per(emailFutura).stream().filter(mm -> mm.getSubject().contains("certificato")).toList();
        assertThat(arrivate).hasSize(1);
        assertThat(arrivate.getFirst().getSubject()).contains("09/03/2028");
        assertThat(casella.per(emailPassata)).noneMatch(mm -> mm.getSubject().toLowerCase().contains("certificato"));

        // tolto lo stato, sparisce dalle scadenze; un certificato nuovo sostituisce quello non più valido
        assertThat(segr.delete("/api/clienti/certificati/" + certPassata + "/non-valido").statusCode()).isEqualTo(204);
        assertThat(voceCertificato(segr, "Scaduta")).isNull();
        certificato(segr, futura, "2029-12-31");
        assertThat(voceCertificato(segr, "Inanticipo")).isNull();
    }

    @Test
    void iDatiDemoHannoUnCertificatoRevocatoEUnoAnnullatoConLaVoce() throws Exception {
        var segr = come("segreteria@demo.leone");
        var revocato = ok(segr.get("/api/clienti/00000000-0000-0000-0000-000000000560"));
        var c = elenco(revocato.get("certificati")).getFirst();
        assertThat(c).containsEntry("nonValidoPerche", "REVOCATO").containsEntry("valido", false);
        var annullato = ok(segr.get("/api/clienti/00000000-0000-0000-0000-000000000561"));
        assertThat(elenco(annullato.get("certificati"))).hasSize(1).allSatisfy(x -> assertThat(x).containsEntry("valido", true));
        assertThat(elenco(annullato.get("annullati"))).hasSize(1).allSatisfy(x -> assertThat(x).containsEntry("tipo", "CERTIFICATO")
            .containsEntry("motivoVoce", "Date sbagliate"));
    }
}
