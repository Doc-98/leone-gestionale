package it.leonexiii.gestionale.campagne;

import java.security.SecureRandom;
import java.util.function.Predicate;
import java.util.function.Supplier;

/**
 * Il codice di domanda (ADR 0026, §6): prefisso della campagna, trattino e 6 caratteri casuali senza quelli che si confondono
 * (0, O, 1, I, L), es. {@code ISC27-K7QH4M}. Classe pura: la normalizzazione è la stessa della ricerca (e della lib del frontend).
 */
final class CodiceDomanda {

    static final String ALFABETO = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
    static final int LUNGHEZZA = 6;
    static final int TENTATIVI = 10;
    private static final SecureRandom CASO = new SecureRandom();

    private CodiceDomanda() {}

    /** Sei caratteri casuali (SecureRandom) dell'alfabeto. */
    static String seiCaratteri() {
        StringBuilder b = new StringBuilder(LUNGHEZZA);
        for (int i = 0; i < LUNGHEZZA; i++) b.append(ALFABETO.charAt(CASO.nextInt(ALFABETO.length())));
        return b.toString();
    }

    /** Un codice libero: se esiste già si ritenta, fino a 10 volte; poi errore (finisce nel log come 500). */
    static String genera(String prefisso, Supplier<String> sei, Predicate<String> giaInUso) {
        for (int i = 0; i < TENTATIVI; i++) {
            String codice = prefisso + "-" + sei.get();
            if (!giaInUso.test(codice)) return codice;
        }
        throw new IllegalStateException("Non si trova un codice di domanda libero dopo " + TENTATIVI + " tentativi.");
    }

    /**
     * Un codice scritto da una persona: via spazi e trattini, maiuscole; se restano più di 6 caratteri, il trattino va prima degli
     * ultimi 6. Con 6 caratteri o meno non c'è prefisso (si cerca per finale). Restano solo lettere e cifre.
     */
    static String normalizza(String testo) {
        if (testo == null) return "";
        String t = testo.strip().toUpperCase(java.util.Locale.ROOT).replaceAll("[\\s\\-]", "").replaceAll("[^A-Z0-9]", "");
        if (t.length() > LUNGHEZZA) return t.substring(0, t.length() - LUNGHEZZA) + "-" + t.substring(t.length() - LUNGHEZZA);
        return t;
    }

    /** Il codice normalizzato ha il prefisso (si cerca preciso) o è solo la finale (si cerca per finale). */
    static boolean conPrefisso(String normalizzato) {
        return normalizzato.contains("-");
    }
}
