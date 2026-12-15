package it.leonexiii.gestionale.campagne;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** I passaggi di stato nuovi della fase 4 (brief R8): senza Spring e senza database. */
class StatoRichiestaFase4Test {

    @Test
    void iPassaggiNuovi() {
        assertThat(StatoRichiesta.DA_PROPORRE.puoPassareA(StatoRichiesta.CHIUSA)).isTrue(); // chiusura della campagna
        assertThat(StatoRichiesta.SCADUTA.puoPassareA(StatoRichiesta.IN_ATTESA)).isTrue();
        assertThat(StatoRichiesta.ACCETTATA.puoPassareA(StatoRichiesta.SCADUTA)).isTrue(); // acconto non pagato
        assertThat(StatoRichiesta.ISCRITTA.puoPassareA(StatoRichiesta.RINUNCIATA)).isTrue(); // recesso
    }

    @Test
    void ciCheRestaFermo() {
        assertThat(StatoRichiesta.ISCRITTA.puoPassareA(StatoRichiesta.ANNULLATA)).isFalse();
        assertThat(StatoRichiesta.ISCRITTA.puoPassareA(StatoRichiesta.IN_GRADUATORIA)).isFalse();
        assertThat(StatoRichiesta.ACCETTATA.puoPassareA(StatoRichiesta.CHIUSA)).isFalse();
        assertThat(StatoRichiesta.IN_GRADUATORIA.puoPassareA(StatoRichiesta.IN_ATTESA)).isTrue();
        assertThat(StatoRichiesta.IN_ATTESA.puoPassareA(StatoRichiesta.CHIUSA)).isTrue();
    }
}
