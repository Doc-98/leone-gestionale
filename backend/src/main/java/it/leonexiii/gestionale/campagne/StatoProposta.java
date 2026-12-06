package it.leonexiii.gestionale.campagne;

/** Bozza, aperta e accettata occupano il posto; scaduta, rifiutata e ritirata no. */
enum StatoProposta {
    BOZZA, APERTA, ACCETTATA, RIFIUTATA, SCADUTA, RITIRATA;

    boolean occupa() { return this == BOZZA || this == APERTA || this == ACCETTATA; }
}
