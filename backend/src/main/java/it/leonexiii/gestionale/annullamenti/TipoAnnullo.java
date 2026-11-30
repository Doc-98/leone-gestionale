package it.leonexiii.gestionale.annullamenti;

/**
 * Cosa è stato annullato, per l'elenco «Annullamenti» (ADR 0031). I primi tre sono soldi (si vedono con «Vedere gli
 * annullamenti»); gli altri vengono dalla scheda del cliente e si vedono solo a chi ha anche «Clienti».
 */
public enum TipoAnnullo {
    PAGAMENTO("pagamento", "pagamenti", false),
    ADDEBITO("addebito", "addebiti", false),
    RICEVUTA("ricevuta", "ricevute", false),
    ABBONAMENTO("abbonamento", "abbonamenti", true),
    TESSERAMENTO("tesseramento", "tesseramenti", true),
    CERTIFICATO("certificato", "certificati", true),
    SOSPENSIONE("sospensione", "sospensioni", true);

    private final String singolare;
    private final String plurale;
    private final boolean dellaScheda;

    TipoAnnullo(String singolare, String plurale, boolean dellaScheda) {
        this.singolare = singolare;
        this.plurale = plurale;
        this.dellaScheda = dellaScheda;
    }

    /** Il nome in minuscolo, per le frasi («1 ricevuta»). */
    public String singolare() { return singolare; }

    public String plurale() { return plurale; }

    /** Viene dalla scheda del cliente: si vede solo con il permesso «Clienti». */
    public boolean dellaScheda() { return dellaScheda; }

    /** Il nome con il numero davanti («1 ricevuta», «2 ricevute»). */
    String conNumero(int quanti) {
        return quanti + " " + (quanti == 1 ? singolare : plurale);
    }
}
