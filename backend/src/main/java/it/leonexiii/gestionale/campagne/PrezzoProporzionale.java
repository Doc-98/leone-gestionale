package it.leonexiii.gestionale.campagne;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * Il prezzo di un abbonamento per una campagna di un periodo (ADR 0026, §9, decisione del 07/12/2026): il prezzo della stagione
 * in proporzione alle settimane in cui l'iscrizione vale (dal giorno da cui vale alla fine del periodo) rispetto alle settimane
 * della stagione. Le settimane si contano per eccesso sui giorni, estremi compresi. Classe pura, senza Spring.
 */
final class PrezzoProporzionale {

    private PrezzoProporzionale() {}

    /** {@code percentuale} è intera e serve a mostrare; l'importo si calcola sulle settimane, non sulla percentuale arrotondata. */
    record Risultato(int settimane, int settimaneStagione, int percentuale, BigDecimal proposto) {}

    static Risultato calcola(BigDecimal prezzoStagione, LocalDate dal, LocalDate fine, LocalDate stagioneDal, LocalDate stagioneAl) {
        int settimane = settimane(dal, fine);
        int settimaneStagione = Math.max(1, settimane(stagioneDal, stagioneAl));
        int percentuale = BigDecimal.valueOf(100L * settimane).divide(BigDecimal.valueOf(settimaneStagione), 0, RoundingMode.HALF_UP).intValue();
        BigDecimal proposto = prezzoStagione.multiply(BigDecimal.valueOf(settimane)).divide(BigDecimal.valueOf(settimaneStagione), 2, RoundingMode.HALF_UP);
        return new Risultato(settimane, settimaneStagione, percentuale, proposto);
    }

    /** Giorni da {@code dal} a {@code al} (estremi compresi) divisi per 7, per eccesso; 0 se {@code al} è prima di {@code dal}. */
    static int settimane(LocalDate dal, LocalDate al) {
        long giorni = ChronoUnit.DAYS.between(dal, al) + 1;
        return giorni <= 0 ? 0 : (int) ((giorni + 6) / 7);
    }
}
