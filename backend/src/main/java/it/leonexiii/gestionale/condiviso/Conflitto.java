package it.leonexiii.gestionale.condiviso;

/** L'operazione contrasta con lo stato attuale dei dati (es. turni sovrapposti): diventa una risposta 409. */
public class Conflitto extends RuntimeException {
    private final String codice;

    public Conflitto(String messaggio) {
        this(messaggio, null);
    }

    /** Con un {@code codice} stabile (es. TURNO_PIENO) l'interfaccia riconosce il caso senza cercare nel testo. */
    public Conflitto(String messaggio, String codice) {
        super(messaggio);
        this.codice = codice;
    }

    public String getCodice() {
        return codice;
    }
}
