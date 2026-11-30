package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import it.leonexiii.gestionale.clienti.Clienti;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Le regole pure del certificato «non più valido» (ADR 0031): fino a quando conta, e quando smette per il medico e non per la scadenza. */
class CertificatoNonValidoTest {

    private static Clienti.Certificato cert(String tipo, String rilasciato, String scadenza, String nonValidoDal) {
        return new Clienti.Certificato(UUID.randomUUID(), tipo, rilasciato == null ? null : LocalDate.parse(rilasciato), LocalDate.parse(scadenza),
            nonValidoDal == null ? null : LocalDate.parse(nonValidoDal));
    }

    @Test
    void senzaStatoValeFinoAllaScadenza() {
        var c = cert("NON_AGONISTICO", null, "2028-12-31", null);
        assertThat(c.validoFino(30)).isEqualTo(LocalDate.parse("2028-12-31"));
        assertThat(c.fermatoDalMedico(30)).isFalse();
    }

    @Test
    void nonPiuValidoDalFermaIlGiornoPrima() {
        var c = cert("NON_AGONISTICO", null, "2028-12-31", "2028-12-03");
        assertThat(c.validoFino(30)).isEqualTo(LocalDate.parse("2028-12-02"));
        assertThat(c.fermatoDalMedico(30)).isTrue();
    }

    @Test
    void sePrimaERaGiaScadutoLaScadenzaRestaLaCausa() {
        var c = cert("NON_AGONISTICO", null, "2028-11-30", "2028-12-03");
        assertThat(c.validoFino(30)).isEqualTo(LocalDate.parse("2028-11-30"));
        assertThat(c.fermatoDalMedico(30)).isFalse();
    }

    @Test
    void ilProvvisorioSiFermaAlPrimoDeiTreLimiti() {
        // firmato il 1/1, al massimo 30 giorni (fino al 30/1): lo stato dal 15/1 viene prima, quello dal 10/2 dopo
        var prima = cert("PROVVISORIO", "2028-01-01", "2028-03-01", "2028-01-15");
        assertThat(prima.validoFino(30)).isEqualTo(LocalDate.parse("2028-01-14"));
        assertThat(prima.fermatoDalMedico(30)).isTrue();
        var dopo = cert("PROVVISORIO", "2028-01-01", "2028-03-01", "2028-02-10");
        assertThat(dopo.validoFino(30)).isEqualTo(LocalDate.parse("2028-01-30"));
        assertThat(dopo.fermatoDalMedico(30)).isFalse();
    }
}
