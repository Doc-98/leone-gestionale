package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * La migrazione V40 riscrive gli importi in formato inglese dei testi già salvati («Ricarica di 1175.6 €») nel formato
 * di {@code Importi.testo}; il testo libero e i testi già corretti non cambiano. Qui si inseriscono righe «vecchie»
 * e si riesegue lo script della migrazione (si può rieseguire: è fatto per questo).
 */
class ImportiNeiTestiSalvatiTest extends ProvaApi {

    static final String NBSP = " ";
    static final String PREFISSO = "Prova V40 · ";

    @Autowired
    JdbcTemplate jdbc;

    String persona;

    @BeforeEach
    void pulisciePrendiPersona() {
        pulisci();
        persona = jdbc.queryForObject("select id::text from persona order by id limit 1", String.class);
    }

    @AfterEach
    void pulisci() {
        jdbc.update("delete from movimento_borsellino where creato_da is null and quantita = 0.01");
        jdbc.update("delete from addebito where origine = 'RIMBORSO' and importo = 0.01");
    }

    private void movimento(String descrizione) {
        jdbc.update("insert into movimento_borsellino (persona_id, saldo, quantita, causale, descrizione) values (?::uuid, 'EURO', 0.01, 'RICARICA', ?)",
            persona, descrizione);
    }

    private void addebito(String descrizione, String note) {
        jdbc.update("insert into addebito (persona_id, descrizione, importo, scadenza, origine, note) values (?::uuid, ?, 0.01, current_date, 'RIMBORSO', ?)",
            persona, descrizione, note);
    }

    private List<String> descrizioniMovimenti() {
        return jdbc.queryForList("select descrizione from movimento_borsellino where creato_da is null and quantita = 0.01 order by descrizione", String.class);
    }

    private void eseguiMigrazione() throws Exception {
        String sql = new String(new ClassPathResource("db/migration/V40__importi_nei_testi_salvati.sql").getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        jdbc.execute(sql);
    }

    @Test
    void leRicaricheInFormatoIngleseDiventanoItaliane() throws Exception {
        movimento("Ricarica di 1175.6 €");
        movimento("Ricarica di 5.00 €");
        movimento("Ricarica di 12.50 € scritta sul braccialetto");
        movimento("Ricarica di 20 €");
        movimento("Ricarica di 1000 €");
        movimento("Ricarica di 1234567.89 €");
        eseguiMigrazione();
        assertThat(descrizioniMovimenti()).containsExactlyInAnyOrder(
            "Ricarica di 1.175,60" + NBSP + "€",
            "Ricarica di 5" + NBSP + "€",
            "Ricarica di 12,50" + NBSP + "€ scritta sul braccialetto",
            "Ricarica di 20" + NBSP + "€",
            "Ricarica di 1.000" + NBSP + "€",
            "Ricarica di 1.234.567,89" + NBSP + "€");
    }

    @Test
    void ilTestoLiberoEQuelloGiaCorrettoNonCambiano() throws Exception {
        List<String> intatti = List.of(
            "Ricarica di 1.175,60" + NBSP + "€",
            "Ricarica di 1.000" + NBSP + "€",
            "Ricarica di 1175.6 € in contanti a mano",
            "Ho preso 5.00 € dal cassetto",
            "Ricarica di cinque euro",
            "Rimborso per recesso (stagione scorsa)");
        intatti.forEach(this::movimento);
        eseguiMigrazione();
        assertThat(descrizioniMovimenti()).containsExactlyInAnyOrderElementsOf(intatti);
    }

    @Test
    void ilRimborsoPerRecessoSiRiscriveSiaNelBorsellinoSiaNellAddebito() throws Exception {
        movimento("Rimborso per recesso (50% di 120.00 €)");
        movimento("Rimborso per recesso (30% di 1234.5 €)");
        addebito("Rimborso per recesso (50% di 99.90 €)", null);
        eseguiMigrazione();
        assertThat(descrizioniMovimenti()).containsExactlyInAnyOrder(
            "Rimborso per recesso (30% di 1.234,50" + NBSP + "€)",
            "Rimborso per recesso (50% di 120" + NBSP + "€)");
        assertThat(jdbc.queryForObject("select descrizione from addebito where origine = 'RIMBORSO' and importo = 0.01", String.class))
            .isEqualTo("Rimborso per recesso (50% di 99,90" + NBSP + "€)");
    }

    @Test
    void laNotaDiUnAddebitoRidottoCambiaSoloIlFinale() throws Exception {
        addebito("Quota", "Pagata a metà · Recesso dal 2026-12-01 (era 1245.5 €)");
        eseguiMigrazione();
        assertThat(jdbc.queryForObject("select note from addebito where origine = 'RIMBORSO' and importo = 0.01", String.class))
            .isEqualTo("Pagata a metà · Recesso dal 2026-12-01 (era 1.245,50" + NBSP + "€)");

        // una nota scritta a mano, che non finisce col modello del codice, resta com'è
        jdbc.update("delete from addebito where origine = 'RIMBORSO' and importo = 0.01");
        addebito("Quota", "Cliente dice (era 5.00 €) ma non è vero");
        eseguiMigrazione();
        assertThat(jdbc.queryForObject("select note from addebito where origine = 'RIMBORSO' and importo = 0.01", String.class))
            .isEqualTo("Cliente dice (era 5.00 €) ma non è vero");
    }

    @Test
    void rieseguireLaMigrazioneNonCambiaPiuNiente() throws Exception {
        movimento("Ricarica di 1175.6 €");
        addebito("Quota", "Recesso (era 45.00 €)");
        eseguiMigrazione();
        List<Map<String, Object>> dopoUna = jdbc.queryForList("select descrizione from movimento_borsellino where creato_da is null and quantita = 0.01");
        String nota = jdbc.queryForObject("select note from addebito where origine = 'RIMBORSO' and importo = 0.01", String.class);
        eseguiMigrazione();
        assertThat(jdbc.queryForList("select descrizione from movimento_borsellino where creato_da is null and quantita = 0.01")).isEqualTo(dopoUna);
        assertThat(jdbc.queryForObject("select note from addebito where origine = 'RIMBORSO' and importo = 0.01", String.class)).isEqualTo(nota);
    }

    @Test
    void ilDatoDemoDelleRicaricheEGiaNelFormatoDiOggi() {
        // su un database nuovo la V1018 scrive «5.00 €» dopo la V40: ci pensa la V1026
        assertThat(jdbc.queryForObject("select count(*) from movimento_borsellino where descrizione ~ '^Ricarica di \\d+(\\.\\d+)? €'", Long.class))
            .isZero();
    }
}
