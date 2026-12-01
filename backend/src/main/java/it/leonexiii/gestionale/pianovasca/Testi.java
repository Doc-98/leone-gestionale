package it.leonexiii.gestionale.pianovasca;

/** Controlli sui testi inseriti dagli utenti. */
final class Testi {

    private Testi() {}

    static String obbligatorio(String testo, String cosa, int massimo) {
        String t = facoltativo(testo, cosa, massimo);
        if (t == null) throw new IllegalArgumentException("Manca " + cosa + ": non si può salvare.\nScrivi " + cosa + ": poi salva di nuovo.");
        return t;
    }

    static String facoltativo(String testo, String cosa, int massimo) {
        if (testo == null || testo.isBlank()) return null;
        String t = testo.strip();
        if (t.length() > massimo) throw new IllegalArgumentException("Testo troppo lungo per " + cosa + ": non si può salvare.\nAccorcia il testo: al massimo " + massimo + " caratteri.");
        return t;
    }

    private static final String[] GIORNI_BREVI = {"", "lun", "mar", "mer", "gio", "ven", "sab", "dom"};

    /** Una data leggibile nei testi per le persone: «mar 17/11/2026» (mai il formato ISO). */
    static String data(java.time.LocalDate d) {
        return GIORNI_BREVI[d.getDayOfWeek().getValue()] + " " + d.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"));
    }

    private static final String[] GIORNI = {"", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"};

    /** 1 → «lunedì» … 7 → «domenica». */
    static String giorno(int giornoSettimana) {
        return giornoSettimana >= 1 && giornoSettimana <= 7 ? GIORNI[giornoSettimana] : "?";
    }
}
