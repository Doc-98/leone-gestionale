package it.leonexiii.gestionale.notifiche;

import it.leonexiii.gestionale.identita.Utente;
import java.util.List;

/**
 * Un conteggio «da fare» calcolato dal vivo dal modulo che possiede la cosa (richieste dei turni, avvisi della cassa):
 * cala quando la cosa è fatta, non quando si legge (ADR 0039, D1). Implementata dai moduli, come {@code FonteAnnullamenti}.
 */
public interface FonteDaFare {

    /** codice: {@code RICHIESTE_TURNI}, {@code CASSA}; sezione e azione servono al riquadro «Da fare» della campanella. */
    record VoceDaFare(String codice, String etichetta, int numero, String sezione, String azione) {}

    /** La voce solo se l'utente ha il permesso (anche con {@code numero = 0}); altrimenti l'elenco è vuoto. */
    List<VoceDaFare> voci(Utente utente);
}
