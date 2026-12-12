package it.leonexiii.gestionale.campagne;

/** Gli avvisi della griglia di assegnazione (ADR 0026, §7b): mai blocchi, tranne la conferma del turno pieno. */
enum TipoAvviso { LIVELLO_ETA, LIVELLO_ESITO, FRATELLI_ORARI, TURNO_PIENO, TURNO_NON_SCELTO, SCAVALCAMENTO }
