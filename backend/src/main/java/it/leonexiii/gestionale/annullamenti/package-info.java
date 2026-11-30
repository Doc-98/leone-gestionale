/**
 * Modulo annullamenti (ADR 0031): le voci dei motivi d'annullamento, modificabili dalla società, e il limite di tempo per
 * annullare un pagamento. Dipende da {@code identita} e {@code societa}. Gli altri moduli (pagamenti, ricevute, clienti)
 * usano {@link it.leonexiii.gestionale.annullamenti.MotiviAnnullamento} per controllare la scelta e avere la copia da
 * salvare; il modulo non legge le loro tabelle.
 */
package it.leonexiii.gestionale.annullamenti;
