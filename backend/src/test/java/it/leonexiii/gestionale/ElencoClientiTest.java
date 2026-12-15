package it.leonexiii.gestionale;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;

/** Directory clienti filtrabile e paginata (`/api/clienti/elenco`). Dati inventati. */
class ElencoClientiTest extends ProvaApi {

    @Test
    void filtraPerAttiviCertificatoScadutoDebitoMinoriERicercaPaginata() throws Exception {
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        assertThat(staff.get("/api/clienti/elenco").statusCode()).isEqualTo(403);

        String tag = "DirTest" + System.nanoTime() % 100000;
        LocalDate oggi = LocalDate.now(java.time.ZoneId.of("Europe/Rome"));

        // 1) Minore attivo con certificato scaduto e debito aperto
        var pMinore = json(segr.post("/api/clienti", """
            {"nome":"Marco","cognome":"%s","dataNascita":"%s"}""".formatted(tag, oggi.minusYears(10))));
        String idMinore = (String) pMinore.get("id");
        assertThat(segr.post("/api/clienti/" + idMinore + "/abbonamenti", """
            {"tipo":"CARNET","ingressi":10,"dal":"%s","al":"%s","importo":120}""".formatted(oggi.minusDays(5), oggi.plusDays(60))).statusCode()).isEqualTo(201);
        assertThat(segr.post("/api/clienti/" + idMinore + "/certificati", """
            {"tipo":"NON_AGONISTICO","rilasciatoIl":"%s","scadenza":"%s"}""".formatted(oggi.minusYears(2), oggi.minusDays(3))).statusCode()).isEqualTo(201);
        // Addebito scaduto per verificare il filtro "debito"
        assertThat(segr.post("/api/pagamenti/addebiti", """
            {"personaId":"%s","descrizione":"Rata scaduta","importo":55,"scadenza":"%s"}""".formatted(idMinore, oggi.minusDays(2))).statusCode()).isEqualTo(201);

        // 2) Adulto non attivo con certificato valido
        var pAdulto = json(segr.post("/api/clienti", """
            {"nome":"Giulia","cognome":"%s","dataNascita":"%s"}""".formatted(tag, oggi.minusYears(30))));
        String idAdulto = (String) pAdulto.get("id");
        assertThat(segr.post("/api/clienti/" + idAdulto + "/certificati", """
            {"tipo":"NON_AGONISTICO","rilasciatoIl":"%s","scadenza":"%s"}""".formatted(oggi.minusDays(10), oggi.plusMonths(6))).statusCode()).isEqualTo(201);

        // Ricerca "tutti" per cognome condiviso: trova entrambi, paginabile
        var tutti = json(segr.get("/api/clienti/elenco?q=" + tag + "&filtro=tutti&limite=1&offset=0"));
        assertThat(((Number) tutti.get("totale")).longValue()).isEqualTo(2L);
        assertThat((List<?>) tutti.get("risultati")).hasSize(1);

        // Filtro "minori": solo Marco
        var minori = json(segr.get("/api/clienti/elenco?q=" + tag + "&filtro=minori"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rMinori = (List<Map<String, Object>>) minori.get("risultati");
        assertThat(rMinori).extracting(m -> m.get("id")).containsExactly(idMinore);
        assertThat(rMinori.getFirst().get("attivo")).isEqualTo(true);
        assertThat(rMinori.getFirst().get("certificatoStato")).isEqualTo("SCADUTO");
        assertThat(((Number) rMinori.getFirst().get("debito")).doubleValue()).isGreaterThanOrEqualTo(55.0);

        // Filtro "attivi": solo Marco
        var attivi = json(segr.get("/api/clienti/elenco?q=" + tag + "&filtro=attivi"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rAttivi = (List<Map<String, Object>>) attivi.get("risultati");
        assertThat(rAttivi).extracting(m -> m.get("id")).containsExactly(idMinore);

        // Filtro "certificato": solo Marco (attivo con certificato scaduto)
        var cert = json(segr.get("/api/clienti/elenco?q=" + tag + "&filtro=certificato"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rCert = (List<Map<String, Object>>) cert.get("risultati");
        assertThat(rCert).extracting(m -> m.get("id")).containsExactly(idMinore);

        // Filtro "debito": solo Marco
        var debito = json(segr.get("/api/clienti/elenco?q=" + tag + "&filtro=debito"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rDebito = (List<Map<String, Object>>) debito.get("risultati");
        assertThat(rDebito).extracting(m -> m.get("id")).containsExactly(idMinore);
    }
}
