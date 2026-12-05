package it.leonexiii.gestionale.condiviso;

import java.text.Normalizer;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Locale;

/**
 * I nomi dei file scaricati (ADR 0034): {@code <prefisso>-<pagina>-<periodo>.<ext>}, es. {@code leone-ore-2026-11.zip}.
 * Il prefisso è la prima parola del nome della società, minuscola e senza accenti. Pura: niente Spring.
 */
public final class NomeFile {

    /** Il prefisso quando la società non ha un nome. */
    public static final String PREFISSO_PREDEFINITO = "gestionale";

    private NomeFile() {}

    /** «Leone XIII Sport» → «leone»; «Società Nuoto Rho» → «societa»; vuoto o senza lettere → «gestionale». */
    public static String prefisso(String nomeSocieta) {
        if (nomeSocieta == null || nomeSocieta.isBlank()) return PREFISSO_PREDEFINITO;
        String prima = nomeSocieta.strip().split("\\s+")[0];
        String semplice = Normalizer.normalize(prima, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
            .toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        return semplice.isEmpty() ? PREFISSO_PREDEFINITO : semplice;
    }

    /** Un mese: {@code 2026-11}. */
    public static String periodo(YearMonth mese) {
        return mese.toString();
    }

    /** Un giorno ({@code 2026-11-05}) se le date coincidono, altrimenti {@code 2026-11-01_2026-11-15}. */
    public static String periodo(LocalDate dal, LocalDate al) {
        return al == null || al.equals(dal) ? dal.toString() : dal + "_" + al;
    }

    /** {@code leone-ore-2026-11.zip}; {@code ext} senza punto. */
    public static String di(String prefisso, String pagina, String periodo, String ext) {
        return prefisso + "-" + pagina + "-" + periodo + "." + ext;
    }
}
