package it.leonexiii.gestionale.condiviso;

/** L'operazione contrasta con lo stato attuale dei dati (es. turni sovrapposti): diventa una risposta 409. */
public class Conflitto extends RuntimeException {
    private final String codice;
    private final java.util.Map<String, Object> dati;

    public Conflitto(String messaggio) {
        this(messaggio, null);
    }

    /** Con un {@code codice} stabile (es. TURNO_PIENO) l'interfaccia riconosce il caso senza cercare nel testo. */
    public Conflitto(String messaggio, String codice) {
        this(messaggio, codice, java.util.Map.of());
    }

    /** Con dati in più (es. {@code peggiorano}) che finiscono come proprietà nel corpo dell'errore. */
    public Conflitto(String messaggio, String codice, java.util.Map<String, Object> dati) {
        super(messaggio);
        this.codice = codice;
        this.dati = dati;
    }

    public java.util.Map<String, Object> getDati() {
        return dati;
    }

    public String getCodice() {
        return codice;
    }
}
