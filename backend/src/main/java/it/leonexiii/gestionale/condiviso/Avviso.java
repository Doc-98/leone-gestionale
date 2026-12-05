package it.leonexiii.gestionale.condiviso;

/**
 * Qualcosa di insolito ma permesso (es. due turni accavallati della stessa persona): diventa una risposta 409 con
 * {@code avviso: true}. L'interfaccia mostra il messaggio e, se l'utente conferma, ripete la richiesta con
 * {@code forza: true}.
 */
public class Avviso extends RuntimeException {
    private final String codice;

    public Avviso(String messaggio) {
        this(messaggio, null);
    }

    /** Con un {@code codice} stabile (es. CASSA_OLTRE_ATTESI) l'interfaccia riconosce il caso senza cercare nel testo. */
    public Avviso(String messaggio, String codice) {
        super(messaggio);
        this.codice = codice;
    }

    public String getCodice() {
        return codice;
    }
}
