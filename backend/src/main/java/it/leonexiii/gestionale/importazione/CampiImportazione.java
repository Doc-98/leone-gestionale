package it.leonexiii.gestionale.importazione;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Regole pure per interpretare date, campi booleani, sesso, tipo certificato e modello CSV (ADR 0038).
 */
final class CampiImportazione {

    private CampiImportazione() {}

    static final Set<String> CAMPI_AMMESSI = Set.of(
        "nome", "cognome", "codiceFiscale", "dataNascita", "sesso", "luogoNascita",
        "indirizzo", "cap", "citta", "provincia", "nazione",
        "email", "telefono", "note",
        "braccialetto", "certificatoScadenza", "certificatoTipo", "tesseramento", "gruppo"
    );

    private static final List<DateTimeFormatter> FORMATI_DATA = List.of(
        DateTimeFormatter.ofPattern("d/M/uuuu", Locale.ITALIAN).withResolverStyle(ResolverStyle.STRICT),
        DateTimeFormatter.ofPattern("uuuu-M-d", Locale.ROOT).withResolverStyle(ResolverStyle.STRICT),
        DateTimeFormatter.ofPattern("d-M-uuuu", Locale.ITALIAN).withResolverStyle(ResolverStyle.STRICT),
        DateTimeFormatter.ofPattern("d.M.uuuu", Locale.ITALIAN).withResolverStyle(ResolverStyle.STRICT)
    );

    private static final Set<String> VERI = Set.of("si", "sì", "s", "true", "1", "x", "ok", "pagato", "attivo", "yes", "y");
    private static final Set<String> FALSI = Set.of("no", "n", "false", "0", "non pagato", "da pagare");

    static LocalDate leggiData(String grezzo, String nomeCampo) {
        if (grezzo == null || grezzo.isBlank()) return null;
        String pulito = grezzo.strip();
        // Gestisce eventuali timestamp ISO o data+ora ("2027-06-15 00:00:00" o "15/06/2027 10:00")
        int spazio = pulito.indexOf(' ');
        if (spazio > 0) pulito = pulito.substring(0, spazio);
        int t = pulito.indexOf('T');
        if (t > 0) pulito = pulito.substring(0, t);
        for (DateTimeFormatter f : FORMATI_DATA) {
            try {
                return LocalDate.parse(pulito, f);
            } catch (DateTimeParseException ignored) {
                // prova il formato successivo
            }
        }
        throw new IllegalArgumentException(nomeCampo + " non valida («" + grezzo.strip() + "»): usa GG/MM/AAAA o AAAA-MM-GG.");
    }

    static String leggiSesso(String grezzo) {
        if (grezzo == null || grezzo.isBlank()) return null;
        String s = grezzo.strip().toUpperCase(Locale.ROOT);
        return switch (s) {
            case "M", "MASCHIO", "UOMO", "MALE" -> "M";
            case "F", "FEMMINA", "DONNA", "FEMALE" -> "F";
            default -> throw new IllegalArgumentException("Sesso non valido («" + grezzo.strip() + "»): usa M o F.");
        };
    }

    static String leggiTipoCertificato(String grezzo) {
        if (grezzo == null || grezzo.isBlank()) return "NON_AGONISTICO";
        String s = grezzo.strip().toLowerCase(Locale.ROOT).replaceAll("[\\s_-]+", "");
        if (s.equals("agonistico") || s.equals("ag") || s.equals("agon")) return "AGONISTICO";
        if (s.equals("nonagonistico") || s.equals("na") || s.equals("ludicomotorio") || s.equals("base") || s.equals("ordinario")) {
            return "NON_AGONISTICO";
        }
        if (s.equals("provvisorio") || s.equals("prov") || s.equals("autocertificazione")) return "PROVVISORIO";
        throw new IllegalArgumentException("Tipo certificato non riconosciuto («" + grezzo.strip() + "»): usa NON_AGONISTICO, AGONISTICO o PROVVISORIO.");
    }

    record EsitoTesseramento(boolean presente, LocalDate pagatoIl) {}

    /**
     * Interpreta la colonna tesseramento: vuoto o «no» = non registrare; «sì»/«pagato»/«1»/«x» = registra (pagato oggi);
     * una data valida = registra con quella data di pagamento.
     */
    static EsitoTesseramento leggiTesseramento(String grezzo, LocalDate oggi) {
        if (grezzo == null || grezzo.isBlank()) return new EsitoTesseramento(false, null);
        String s = grezzo.strip().toLowerCase(Locale.ROOT);
        if (FALSI.contains(s)) return new EsitoTesseramento(false, null);
        if (VERI.contains(s)) return new EsitoTesseramento(true, oggi);
        LocalDate data = leggiData(grezzo, "Data tesseramento");
        return new EsitoTesseramento(true, data);
    }

    /** Modello CSV pronto per Excel italiano (BOM UTF-8, separatore `;`, `\r\n`, ADR 0034). */
    static byte[] modelloCsv() {
        String intestazione = String.join(";", List.of(
            "Cognome", "Nome", "Codice Fiscale", "Data di nascita", "Sesso", "Luogo di nascita",
            "Indirizzo", "CAP", "Citta", "Provincia", "Nazione",
            "Email", "Telefono", "Note",
            "Braccialetto", "Scadenza certificato", "Tipo certificato", "Tesseramento", "Gruppo"
        ));
        String esempio = String.join(";", List.of(
            "Prova", "Marco", "PRVMRC85A01F205W", "01/01/1985", "M", "Milano",
            "Via Esempio 10", "20100", "Milano", "MI", "Italia",
            "marco.prova@esempio.test", "3331234567", "",
            "0983503556", "30/06/2027", "NON_AGONISTICO", "SI", ""
        ));
        String contenuto = "\uFEFF" + intestazione + "\r\n" + esempio + "\r\n";
        return contenuto.getBytes(StandardCharsets.UTF_8);
    }
}
