package it.leonexiii.gestionale.staff;

/** IN_ATTESA_COLLEGA → IN_ATTESA_APPROVAZIONE → APPROVATA | RESPINTA; ANNULLATA dal richiedente finché è aperta. */
public enum StatoRichiesta {
    IN_ATTESA_COLLEGA,
    IN_ATTESA_APPROVAZIONE,
    APPROVATA,
    RESPINTA,
    ANNULLATA;

    /** Gli stati di una richiesta ancora aperta. */
    static final java.util.List<StatoRichiesta> APERTE = java.util.List.of(IN_ATTESA_COLLEGA, IN_ATTESA_APPROVAZIONE);

    boolean aperta() {
        return this == IN_ATTESA_COLLEGA || this == IN_ATTESA_APPROVAZIONE;
    }
}
