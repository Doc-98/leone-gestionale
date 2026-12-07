package it.leonexiii.gestionale.campagne;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** I passaggi di stato della fase 2 (richieste nuove): senza Spring e senza database. */
class StatoRichiestaFase2Test {

    @Test
    void ilCamminoDiUnaNuova() {
        assertThat(StatoRichiesta.IN_GRADUATORIA.puoPassareA(StatoRichiesta.PROPOSTA)).isTrue();
        assertThat(StatoRichiesta.PROPOSTA.puoPassareA(StatoRichiesta.ACCETTATA)).isTrue();
        assertThat(StatoRichiesta.PROPOSTA.puoPassareA(StatoRichiesta.ISCRITTA)).isTrue(); // conferma + iscrivi
        assertThat(StatoRichiesta.ACCETTATA.puoPassareA(StatoRichiesta.ISCRITTA)).isTrue();
    }

    @Test
    void laFamigliaRitiraLaDomandaORifiutaIlTurno() {
        assertThat(StatoRichiesta.IN_GRADUATORIA.puoPassareA(StatoRichiesta.RINUNCIATA)).isTrue();
        assertThat(StatoRichiesta.PROPOSTA.puoPassareA(StatoRichiesta.IN_GRADUATORIA)).isTrue(); // rifiuta il turno e resta
        assertThat(StatoRichiesta.PROPOSTA.puoPassareA(StatoRichiesta.RINUNCIATA)).isTrue();
        assertThat(StatoRichiesta.PROPOSTA.puoPassareA(StatoRichiesta.SCADUTA)).isTrue();
        assertThat(StatoRichiesta.SCADUTA.puoPassareA(StatoRichiesta.PROPOSTA)).isTrue(); // ripristino
    }

    @Test
    void unaRiconfermaScadutaPuoChiudersiPerRientrareTraLeNuove() {
        assertThat(StatoRichiesta.SCADUTA.puoPassareA(StatoRichiesta.CHIUSA)).isTrue();
        assertThat(StatoRichiesta.ACCETTATA.puoPassareA(StatoRichiesta.CHIUSA)).isFalse();
        assertThat(StatoRichiesta.ISCRITTA.puoPassareA(StatoRichiesta.IN_GRADUATORIA)).isFalse();
        assertThat(StatoRichiesta.RINUNCIATA.puoPassareA(StatoRichiesta.IN_GRADUATORIA)).isFalse();
        assertThat(StatoRichiesta.ACCETTATA.puoPassareA(StatoRichiesta.IN_GRADUATORIA)).isFalse();
    }
}
