package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.pianovasca.UsiTurno;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Le richieste di campagna che usano un turno: preferenze e proposte (anche vecchie: restano nello storico). */
@Component
class UsiTurnoCampagne implements UsiTurno {

    private final PropostaRepository proposte;

    UsiTurnoCampagne(PropostaRepository proposte) {
        this.proposte = proposte;
    }

    @Override
    @Transactional(readOnly = true)
    public int richieste(UUID lezioneId) {
        return proposte.richiesteDelTurno(lezioneId);
    }
}
