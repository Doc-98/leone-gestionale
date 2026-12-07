package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.condiviso.Conflitto;
import java.util.EnumSet;
import java.util.Set;

/**
 * Gli stati di una richiesta e i passaggi ammessi (ADR 0026, §4): una macchina sola, usata dai servizi e dalla scadenza
 * automatica. Un passaggio non ammesso è un 409 {@code STATO_NON_VALIDO}.
 */
enum StatoRichiesta {
    DA_PROPORRE, IN_GRADUATORIA, PROPOSTA, ACCETTATA, ISCRITTA, SCADUTA, RINUNCIATA, IN_ATTESA, CHIUSA, ANNULLATA;

    /** Da qui dove si può andare. */
    Set<StatoRichiesta> successivi() {
        return switch (this) {
            case DA_PROPORRE -> EnumSet.of(PROPOSTA, ACCETTATA, ISCRITTA, RINUNCIATA, ANNULLATA);
            case IN_GRADUATORIA -> EnumSet.of(PROPOSTA, RINUNCIATA, IN_ATTESA, CHIUSA, ANNULLATA);
            // per una nuova, rifiutare il turno la riporta in graduatoria
            case PROPOSTA -> EnumSet.of(ACCETTATA, ISCRITTA, RINUNCIATA, SCADUTA, IN_GRADUATORIA, ANNULLATA);
            case ACCETTATA -> EnumSet.of(ISCRITTA, RINUNCIATA, ANNULLATA);
            // ripristinata, oppure risposta arrivata in tempo ma registrata dopo la scadenza
            // una riconferma scaduta può rientrare tra le nuove (CHIUSA)
            case SCADUTA -> EnumSet.of(PROPOSTA, ACCETTATA, ISCRITTA, RINUNCIATA, CHIUSA, ANNULLATA);
            case RINUNCIATA -> EnumSet.of(ANNULLATA);
            case IN_ATTESA -> EnumSet.of(PROPOSTA, CHIUSA, ANNULLATA);
            case CHIUSA -> EnumSet.of(ANNULLATA);
            case ISCRITTA, ANNULLATA -> EnumSet.noneOf(StatoRichiesta.class);
        };
    }

    boolean puoPassareA(StatoRichiesta nuovo) { return successivi().contains(nuovo); }

    /** Il testo per i messaggi: «da proporre», «iscritta»… */
    String testo() { return name().toLowerCase(java.util.Locale.ROOT).replace('_', ' '); }

    /** Lancia il 409 se il passaggio non è ammesso. {@code azione} completa «Non si può …». */
    void controllaPassaggio(StatoRichiesta nuovo, String azione) {
        if (!puoPassareA(nuovo))
            throw new Conflitto("Non si può " + azione + ": la richiesta è " + testo() + ".\nControlla lo stato nella scheda della richiesta: aggiorna la pagina se è cambiato.", "STATO_NON_VALIDO");
    }
}
