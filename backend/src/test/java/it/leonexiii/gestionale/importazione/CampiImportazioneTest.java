package it.leonexiii.gestionale.importazione;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class CampiImportazioneTest {

    @Test
    void leggeDateInFormatiItalianiEIso() {
        assertThat(CampiImportazione.leggiData("15/06/2027", "Scadenza")).isEqualTo(LocalDate.of(2027, 6, 15));
        assertThat(CampiImportazione.leggiData("5/6/2027", "Scadenza")).isEqualTo(LocalDate.of(2027, 6, 5));
        assertThat(CampiImportazione.leggiData("2027-06-15", "Scadenza")).isEqualTo(LocalDate.of(2027, 6, 15));
        assertThat(CampiImportazione.leggiData("15-06-2027 00:00:00", "Scadenza")).isEqualTo(LocalDate.of(2027, 6, 15));
        assertThat(CampiImportazione.leggiData("", "Scadenza")).isNull();
        assertThatThrownBy(() -> CampiImportazione.leggiData("31/02/2027", "Scadenza"))
            .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void normalizzaSessoETipoCertificato() {
        assertThat(CampiImportazione.leggiSesso("maschio")).isEqualTo("M");
        assertThat(CampiImportazione.leggiSesso("F")).isEqualTo("F");
        assertThatThrownBy(() -> CampiImportazione.leggiSesso("X")).isInstanceOf(IllegalArgumentException.class);

        assertThat(CampiImportazione.leggiTipoCertificato(null)).isEqualTo("NON_AGONISTICO");
        assertThat(CampiImportazione.leggiTipoCertificato("Agonistico")).isEqualTo("AGONISTICO");
        assertThat(CampiImportazione.leggiTipoCertificato("provvisorio")).isEqualTo("PROVVISORIO");
        assertThatThrownBy(() -> CampiImportazione.leggiTipoCertificato("invalido")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void interpretaTesseramentoFlagOData() {
        LocalDate oggi = LocalDate.of(2026, 12, 14);
        assertThat(CampiImportazione.leggiTesseramento("SI", oggi)).isEqualTo(new CampiImportazione.EsitoTesseramento(true, oggi));
        assertThat(CampiImportazione.leggiTesseramento("no", oggi)).isEqualTo(new CampiImportazione.EsitoTesseramento(false, null));
        assertThat(CampiImportazione.leggiTesseramento("10/09/2026", oggi))
            .isEqualTo(new CampiImportazione.EsitoTesseramento(true, LocalDate.of(2026, 9, 10)));
    }

    @Test
    void modelloCsvUsaFormatoExcelItalianoConBomEPuntoEVirgola() {
        String testo = new String(CampiImportazione.modelloCsv(), StandardCharsets.UTF_8);
        assertThat(testo).startsWith("\uFEFFCognome;Nome;Codice Fiscale;");
        assertThat(testo).contains("\r\n").contains("PRVMRC85A01F205W");
    }
}
