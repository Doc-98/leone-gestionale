package it.leonexiii.gestionale.config;

import static org.assertj.core.api.Assertions.assertThat;

import it.leonexiii.gestionale.condiviso.Conflitto;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

/** Il 409 di un conflitto porta il {@code codice} solo se chi lo lancia lo indica; il testo resta com'è. */
class GestioneErroriTest {

    private final GestioneErrori errori = new GestioneErrori();

    @Test
    void conflittoConCodiceLoMettePropriamenteNelProblemDetail() {
        var p = errori.conflitto(new Conflitto("Il turno è al completo: 2 iscritti su 2.\nPer iscriverlo lo stesso: usa il soprannumero.", "TURNO_PIENO"));
        assertThat(p.getStatus()).isEqualTo(HttpStatus.CONFLICT.value());
        assertThat(p.getDetail()).isEqualTo("Il turno è al completo: 2 iscritti su 2.\nPer iscriverlo lo stesso: usa il soprannumero.");
        assertThat(p.getProperties()).containsEntry("codice", "TURNO_PIENO");
    }

    @Test
    void conflittoSenzaCodiceNonHaLaProprieta() {
        var p = errori.conflitto(new Conflitto("Non si può fare: c'è un conflitto.\nControlla i dati: poi riprova."));
        assertThat(p.getStatus()).isEqualTo(HttpStatus.CONFLICT.value());
        assertThat(p.getProperties()).isNull();
    }
}
