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
            // alla chiusura della campagna una riconferma rimasta da proporre si chiude
            case DA_PROPORRE -> EnumSet.of(PROPOSTA, ACCETTATA, ISCRITTA, RINUNCIATA, CHIUSA, ANNULLATA);
            case IN_GRADUATORIA -> EnumSet.of(PROPOSTA, RINUNCIATA, IN_ATTESA, CHIUSA, ANNULLATA);
            // per una nuova, rifiutare il turno la riporta in graduatoria
            case PROPOSTA -> EnumSet.of(ACCETTATA, ISCRITTA, RINUNCIATA, SCADUTA, IN_GRADUATORIA, ANNULLATA);
            // SCADUTA: l'acconto non è stato pagato entro la scadenza (fase 4)
            case ACCETTATA -> EnumSet.of(ISCRITTA, RINUNCIATA, SCADUTA, ANNULLATA);
            // ripristinata, oppure risposta arrivata in tempo ma registrata dopo la scadenza
            // una riconferma scaduta può rientrare tra le nuove (CHIUSA)
            // IN_ATTESA: una richiesta nuova scaduta passa alla lista d'attesa (fase 4)
            case SCADUTA -> EnumSet.of(PROPOSTA, ACCETTATA, ISCRITTA, RINUNCIATA, IN_ATTESA, CHIUSA, ANNULLATA);
            case RINUNCIATA -> EnumSet.of(ANNULLATA);
            case IN_ATTESA -> EnumSet.of(PROPOSTA, CHIUSA, ANNULLATA);
            case CHIUSA -> EnumSet.of(ANNULLATA);
            // ISCRITTA → RINUNCIATA: la rinuncia dopo l'accettazione è un recesso (fase 4)
            case ISCRITTA -> EnumSet.of(RINUNCIATA);
            case ANNULLATA -> EnumSet.noneOf(StatoRichiesta.class);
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
