package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import it.leonexiii.gestionale.condiviso.NomeFile;
import java.time.LocalDate;
import java.time.YearMonth;
import org.junit.jupiter.api.Test;

/** I nomi dei file scaricati (ADR 0034): regole pure, senza Spring. */
class NomeFileTest {

    @Test
    void ilPrefissoELaPrimaParolaMinuscolaESenzaAccenti() {
        assertThat(NomeFile.prefisso("Leone XIII Sport")).isEqualTo("leone");
        assertThat(NomeFile.prefisso("Società Nuoto Rho")).isEqualTo("societa");
        assertThat(NomeFile.prefisso("  Àquila   d'Oro ")).isEqualTo("aquila");
        assertThat(NomeFile.prefisso("Città-Nuoto 2000")).isEqualTo("cittanuoto");
        assertThat(NomeFile.prefisso("A.S.D. Delfini")).isEqualTo("asd");
    }

    @Test
    void senzaNomeUtilizzabileSiUsaGestionale() {
        assertThat(NomeFile.prefisso(null)).isEqualTo("gestionale");
        assertThat(NomeFile.prefisso("")).isEqualTo("gestionale");
        assertThat(NomeFile.prefisso("   ")).isEqualTo("gestionale");
        assertThat(NomeFile.prefisso("¡¿ Nuoto")).isEqualTo("gestionale");
    }

    @Test
    void ilPeriodoEUnMeseUnGiornoOUnIntervallo() {
        assertThat(NomeFile.periodo(YearMonth.of(2026, 11))).isEqualTo("2026-11");
        assertThat(NomeFile.periodo(LocalDate.of(2026, 11, 5), LocalDate.of(2026, 11, 5))).isEqualTo("2026-11-05");
        assertThat(NomeFile.periodo(LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 15))).isEqualTo("2026-11-01_2026-11-15");
    }

    @Test
    void ilNomeComponePrefissoPaginaPeriodoEEstensione() {
        assertThat(NomeFile.di("leone", "ore", "2026-11", "zip")).isEqualTo("leone-ore-2026-11.zip");
        assertThat(NomeFile.di("leone", "incassi-annullamenti", NomeFile.periodo(LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 15)), "csv"))
            .isEqualTo("leone-incassi-annullamenti-2026-11-01_2026-11-15.csv");
    }
}
