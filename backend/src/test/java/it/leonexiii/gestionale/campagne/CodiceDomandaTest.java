package it.leonexiii.gestionale.campagne;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Il codice di domanda: formato, alfabeto, normalizzazione, ritentativo su collisione. Senza Spring e senza database. */
class CodiceDomandaTest {

    @Test
    void sonoSeiCaratteriDellAlfabetoSenzaQuelliCheSiConfondono() {
        assertThat(CodiceDomanda.ALFABETO).hasSize(31).doesNotContain("0", "O", "1", "I", "L");
        Set<Character> visti = new HashSet<>();
        for (int i = 0; i < 2000; i++) {
            String c = CodiceDomanda.seiCaratteri();
            assertThat(c).hasSize(6).matches("[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}");
            for (char x : c.toCharArray()) visti.add(x);
        }
        // in 12 000 estrazioni escono quasi tutte le lettere: il caso non è bloccato su pochi caratteri
        assertThat(visti.size()).isGreaterThan(25);
    }

    @Test
    void ilCodiceHaIlPrefissoIlTrattinoESeiCaratteri() {
        assertThat(CodiceDomanda.genera("ISC27", () -> "K7QH4M", c -> false)).isEqualTo("ISC27-K7QH4M");
    }

    @Test
    void suCollisioneSiRitentaEPoiSiArrende() {
        List<String> sorteggi = new ArrayList<>(List.of("AAAAAA", "AAAAAA", "BBBBBB"));
        String c = CodiceDomanda.genera("ISC", () -> sorteggi.removeFirst(), x -> x.equals("ISC-AAAAAA"));
        assertThat(c).isEqualTo("ISC-BBBBBB");
        int[] tentativi = {0};
        assertThatThrownBy(() -> CodiceDomanda.genera("ISC", () -> {
            tentativi[0]++;
            return "AAAAAA";
        }, x -> true)).isInstanceOf(IllegalStateException.class);
        assertThat(tentativi[0]).isEqualTo(10);
    }

    @Test
    void laNormalizzazioneTogliSpaziETrattiniEMettiIlTrattinoPrimaDegliUltimiSei() {
        assertThat(CodiceDomanda.normalizza("  isc27-k7qh4m ")).isEqualTo("ISC27-K7QH4M");
        assertThat(CodiceDomanda.normalizza("isc27k7qh4m")).isEqualTo("ISC27-K7QH4M");
        assertThat(CodiceDomanda.normalizza("ISC 27 - K7 QH4M")).isEqualTo("ISC27-K7QH4M");
        assertThat(CodiceDomanda.normalizza("ISC27-K7QH4M")).isEqualTo("ISC27-K7QH4M");
        // sei caratteri o meno: nessun prefisso, si cerca per finale
        assertThat(CodiceDomanda.normalizza("k7qh4m")).isEqualTo("K7QH4M");
        assertThat(CodiceDomanda.normalizza("h4m")).isEqualTo("H4M");
        assertThat(CodiceDomanda.conPrefisso("K7QH4M")).isFalse();
        assertThat(CodiceDomanda.conPrefisso("ISC27-K7QH4M")).isTrue();
        assertThat(CodiceDomanda.normalizza(null)).isEmpty();
        assertThat(CodiceDomanda.normalizza("   ")).isEmpty();
        // niente caratteri che romperebbero una ricerca
        assertThat(CodiceDomanda.normalizza("%_")).isEmpty();
    }
}
