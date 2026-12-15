/**
 * Importazione guidata da CSV (ADR 0038): anteprima a secco ed esecuzione riga per riga
 * di anagrafica clienti, braccialetti, certificati medici (solo tipo e scadenza), tesseramenti e gruppi.
 * Non ha tabelle proprie e usa solo le facciate pubbliche di identita, accessi, clienti e societa.
 */
@org.springframework.modulith.ApplicationModule(displayName = "Importazione")
package it.leonexiii.gestionale.importazione;
