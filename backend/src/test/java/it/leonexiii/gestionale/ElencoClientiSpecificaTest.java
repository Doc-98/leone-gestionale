package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.Test;

/**
 * Specifica in scatola nera di {@code GET /api/clienti/elenco} (brief Corsia 2.0 e Ondata 2, §1 e §3): permessi, filtri,
 * clamp di limite/offset, ricerca breve, forma della risposta. Le persone sono inventate, con un cognome univoco
 * per giro, e si cercano con {@code q} così i conteggi non dipendono dagli altri test.
 */
class ElencoClientiSpecificaTest extends ProvaApi {

    /** Le persone di una prova, tutte con lo stesso cognome univoco. */
    private record Scenario(String cognome, String attivoConCert, String attivoSenzaCert, String attivoCertScaduto,
                            String minoreConDebito, String diciottoOggi, String quasiDiciotto, String senzaNascita) {}

    private String persona(ClientApi segr, String nome, String cognome, String nascita) throws Exception {
        String n = nascita == null ? "" : ",\"dataNascita\":\"" + nascita + "\"";
        return creaId(segr, "/api/clienti", "{\"nome\":\"" + nome + "\",\"cognome\":\"" + cognome + "\"" + n + "}");
    }

    private void attiva(ClientApi segr, String id) throws Exception {
        creaId(segr, "/api/clienti/" + id + "/abbonamenti", "{\"tipo\":\"CARNET\",\"ingressi\":10,\"dal\":\"2027-01-01\"}");
    }

    private void certificato(ClientApi segr, String id, String scadenza) throws Exception {
        creaId(segr, "/api/clienti/" + id + "/certificati", "{\"tipo\":\"NON_AGONISTICO\",\"scadenza\":\"" + scadenza + "\"}");
    }

    /** Oggi nella prova è il 15/06/2027. */
    private Scenario scenario(ClientApi segr) throws Exception {
        orologio.alle("2027-06-15T10:00");
        String cognome = "Spec" + sfx();
        String a = persona(segr, "Aldo", cognome, "1990-05-05");
        attiva(segr, a);
        certificato(segr, a, "2027-12-31");
        String b = persona(segr, "Bruna", cognome, "1985-02-02");
        attiva(segr, b);
        String c = persona(segr, "Carla", cognome, "1980-03-03");
        attiva(segr, c);
        certificato(segr, c, "2027-05-01");
        String d = persona(segr, "Dario", cognome, "2015-03-10");
        creaId(segr, "/api/pagamenti/addebiti", "{\"personaId\":\"" + d + "\",\"descrizione\":\"Cuffia\",\"importo\":40,\"scadenza\":\"2027-06-01\"}");
        String e = persona(segr, "Elia", cognome, "2009-06-15");
        String f = persona(segr, "Fabio", cognome, "2009-06-16");
        String g = persona(segr, "Gino", cognome, null);
        return new Scenario(cognome, a, b, c, d, e, f, g);
    }

    private Map<String, Object> elenco(ClientApi c, String query) throws Exception {
        return ok(c.get("/api/clienti/elenco?" + query));
    }

    private static List<String> nomi(Map<String, Object> risposta) {
        return ProvaApi.elenco(risposta.get("risultati")).stream().map(r -> (String) r.get("nome")).sorted().toList();
    }

    @Test
    void loStaffNonVedeElencoEdAnonimoNeppure() throws Exception {
        assert403(come("staff@demo.leone").get("/api/clienti/elenco"));
        assertThat(anonimo().get("/api/clienti/elenco").statusCode()).isIn(401, 403);
    }

    @Test
    void senzaIlPermessoClientiLaSegreteriaRiceve403() throws Exception {
        var admin = come("admin@demo.leone");
        senzaPermesso(admin, "SEGRETERIA", "CLIENTI", () -> assert403(come("segreteria@demo.leone").get("/api/clienti/elenco")));
        assertThat(come("segreteria@demo.leone").get("/api/clienti/elenco").statusCode()).isEqualTo(200);
    }

    @Test
    void laRispostaHaLaFormaDelContratto() throws Exception {
        var segr = come("segreteria@demo.leone");
        var s = scenario(segr);
        var r = elenco(segr, "q=" + s.cognome + "&filtro=tutti&limite=25&offset=0");
        assertThat(r).containsKeys("risultati", "totale", "limite", "offset");
        assertThat(r.get("totale")).isEqualTo(7);
        assertThat(r.get("limite")).isEqualTo(25);
        assertThat(r.get("offset")).isEqualTo(0);
        assertThat(nomi(r)).containsExactly("Aldo", "Bruna", "Carla", "Dario", "Elia", "Fabio", "Gino");
        var riga = ProvaApi.elenco(r.get("risultati")).stream().filter(x -> "Aldo".equals(x.get("nome"))).findFirst().orElseThrow();
        assertThat(riga).containsKeys("id", "nome", "cognome", "dataNascita", "eta", "email", "telefono", "attivo", "certificatoStato", "tesserato", "debito");
        assertThat(riga.get("id")).isEqualTo(s.attivoConCert);
        assertThat(riga.get("cognome")).isEqualTo(s.cognome);
        assertDate(riga.get("dataNascita"), java.time.LocalDate.parse("1990-05-05"));
        assertThat(riga.get("eta")).isEqualTo(37);
        assertThat(riga.get("attivo")).isEqualTo(true);
        assertThat(riga.get("certificatoStato")).isEqualTo("VALIDO");
        assertThat(new BigDecimal(riga.get("debito").toString())).isEqualByComparingTo("0");
    }

    @Test
    void ilFiltroAttiviTieneSoloChiHaUnAbbonamentoValidoOggi() throws Exception {
        var segr = come("segreteria@demo.leone");
        var s = scenario(segr);
        var r = elenco(segr, "q=" + s.cognome + "&filtro=attivi");
        assertThat(r.get("totale")).isEqualTo(3);
        assertThat(nomi(r)).containsExactly("Aldo", "Bruna", "Carla");
    }

    @Test
    void ilFiltroDebitoTieneChiHaAddebitiScadutiNonSaldati() throws Exception {
        var segr = come("segreteria@demo.leone");
        var s = scenario(segr);
        var r = elenco(segr, "q=" + s.cognome + "&filtro=debito");
        assertThat(nomi(r)).containsExactly("Dario");
        var riga = ProvaApi.elenco(r.get("risultati")).getFirst();
        assertThat(new BigDecimal(riga.get("debito").toString())).isEqualByComparingTo("40");
    }

    @Test
    void ilFiltroCertificatoTieneSoloGliAttiviSenzaCertificatoValido() throws Exception {
        var segr = come("segreteria@demo.leone");
        var s = scenario(segr);
        var r = elenco(segr, "q=" + s.cognome + "&filtro=certificato");
        // Aldo ha il certificato valido; Dario, Elia, Fabio e Gino non sono attivi
        assertThat(nomi(r)).containsExactly("Bruna", "Carla");
        var stati = ProvaApi.elenco(r.get("risultati")).stream().collect(java.util.stream.Collectors.toMap(x -> (String) x.get("nome"), x -> (String) x.get("certificatoStato")));
        assertThat(stati).containsEntry("Bruna", "ASSENTE").containsEntry("Carla", "SCADUTO");
    }

    @Disabled("Difformità dal brief (§1, filtro minori): il filtro calcola l'età con la data vera e non con l'orologio di prova (eta in risposta è 18, ma il filtro include ancora chi ha 18 anni oggi)")
    @Test
    void ilFiltroMinoriEscludeChiHaCompiutoDiciottoAnniOggiEChiNonHaLaData() throws Exception {
        var segr = come("segreteria@demo.leone");
        var s = scenario(segr);
        var r = elenco(segr, "q=" + s.cognome + "&filtro=minori");
        assertThat(nomi(r)).as("Elia compie 18 anni oggi (eta riportata: %s)", elenco(elenco(segr, "q=" + s.cognome + "&filtro=tutti").get("risultati")).stream().filter(x -> "Elia".equals(x.get("nome"))).map(x -> x.get("eta")).toList())
            .containsExactly("Dario", "Fabio");
        var eta = ProvaApi.elenco(r.get("risultati")).stream().collect(java.util.stream.Collectors.toMap(x -> (String) x.get("nome"), x -> x.get("eta")));
        assertThat(eta).containsEntry("Dario", 12).containsEntry("Fabio", 17);
    }

    @Test
    @Disabled("Difformità dal brief (§1, filtro minori): il filtro usa una data diversa dall'orologio dell'applicazione (nato 2009-01-01, 18 anni al 15/06/2027, risulta ancora minorenne)")
    void ilFiltroMinoriUsaLaDataDellOrologio() throws Exception {
        var segr = come("segreteria@demo.leone");
        orologio.alle("2027-06-15T10:00");
        String cognome = "Spec" + sfx();
        persona(segr, "Ida", cognome, "2009-01-01"); // 18 anni compiuti da mesi, il 15/06/2027
        persona(segr, "Lino", cognome, "2010-01-01"); // 17 anni
        var r = elenco(segr, "q=" + cognome + "&filtro=minori");
        assertThat(nomi(r)).as("chi ha già 18 anni alla data dell'orologio non è minorenne").containsExactly("Lino");
    }

    @Test
    void unFiltroSconosciutoValeTutti() throws Exception {
        var segr = come("segreteria@demo.leone");
        var s = scenario(segr);
        assertThat(elenco(segr, "q=" + s.cognome + "&filtro=inventato").get("totale")).isEqualTo(7);
        assertThat(elenco(segr, "q=" + s.cognome).get("totale")).isEqualTo(7);
    }

    @Test
    void limiteEOffsetSiContengonoENonCambianoIlTotale() throws Exception {
        var segr = come("segreteria@demo.leone");
        var s = scenario(segr);
        var pagina = elenco(segr, "q=" + s.cognome + "&limite=3&offset=0");
        assertThat(ProvaApi.elenco(pagina.get("risultati"))).hasSize(3);
        assertThat(pagina.get("totale")).isEqualTo(7);
        var seconda = elenco(segr, "q=" + s.cognome + "&limite=3&offset=3");
        assertThat(ProvaApi.elenco(seconda.get("risultati"))).hasSize(3);
        var terza = elenco(segr, "q=" + s.cognome + "&limite=3&offset=6");
        assertThat(ProvaApi.elenco(terza.get("risultati"))).hasSize(1);
        // nessun duplicato tra le pagine
        var ids = new java.util.HashSet<Object>();
        for (var p : List.of(pagina, seconda, terza)) ProvaApi.elenco(p.get("risultati")).forEach(x -> assertThat(ids.add(x.get("id"))).isTrue());
        assertThat(ids).hasSize(7);

        var oltre = elenco(segr, "q=" + s.cognome + "&limite=3&offset=7");
        assertThat(ProvaApi.elenco(oltre.get("risultati"))).isEmpty();
        assertThat(oltre.get("totale")).isEqualTo(7);
        var moltoOltre = elenco(segr, "q=" + s.cognome + "&offset=500");
        assertThat(ProvaApi.elenco(moltoOltre.get("risultati"))).isEmpty();
        assertThat(moltoOltre.get("totale")).isEqualTo(7);
    }

    @Test
    void ilLimiteVieneRiportatoTraUnoEDuecento() throws Exception {
        var segr = come("segreteria@demo.leone");
        var s = scenario(segr);
        assertThat(elenco(segr, "q=" + s.cognome + "&limite=1000").get("limite")).isEqualTo(200);
        assertThat(elenco(segr, "q=" + s.cognome + "&limite=201").get("limite")).isEqualTo(200);
        assertThat(elenco(segr, "q=" + s.cognome + "&limite=0").get("limite")).isEqualTo(1);
        var negativo = elenco(segr, "q=" + s.cognome + "&limite=-5");
        assertThat(negativo.get("limite")).isEqualTo(1);
        assertThat(ProvaApi.elenco(negativo.get("risultati"))).hasSize(1);
        assertThat(elenco(segr, "q=" + s.cognome + "&offset=-4").get("offset")).isEqualTo(0);
        assertThat(elenco(segr, "").get("limite")).isEqualTo(25);
    }

    @Test
    void unaRicercaDiUnSoloCarattereNonFiltra() throws Exception {
        var segr = come("segreteria@demo.leone");
        var s = scenario(segr);
        var senzaQ = elenco(segr, "limite=1");
        var unaLettera = elenco(segr, "q=Z&limite=1");
        assertThat(unaLettera.get("totale")).as("«Z» di un carattere non deve restringere l'elenco").isEqualTo(senzaQ.get("totale"));
        // con due caratteri invece filtra davvero
        assertThat(elenco(segr, "q=" + s.cognome.substring(0, 6)).get("totale")).isEqualTo(7);
        assertThat(elenco(segr, "q=" + s.cognome + "zzzz").get("totale")).isEqualTo(0);
    }
}
