package it.leonexiii.gestionale.societa;

import java.util.UUID;

/**
 * Chi usa un periodo della stagione (ADR 0026): le campagne di iscrizione. Come {@link UsiStagione}, un modulo non legge le
 * tabelle di un altro: {@link Societa} chiede a chi implementa l'interfaccia.
 */
public interface UsiPeriodo {

    /** Quante campagne usano il periodo (in qualsiasi stato). */
    int campagne(UUID periodoId);

    /** Quante campagne usano il periodo e non sono più in bozza: finché ce n'è una, le date del periodo non cambiano. */
    int campagneAperteOChiuse(UUID periodoId);
}
