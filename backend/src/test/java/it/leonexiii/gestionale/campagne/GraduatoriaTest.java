package it.leonexiii.gestionale.campagne;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** La graduatoria pura (ADR 0026, §5 e 6a): ordine, categorie, fotografia, chi peggiora, posti. Senza Spring e senza database. */
class GraduatoriaTest {

    /** Tre criteri: categorie 1..3; «ordine di arrivo» = 4; «dopo la chiusura» = 5. */
    private static final int N = 3;
    private static final LocalDate CHIUSURA = LocalDate.of(2027, 6, 30);

    private static Instant giorno(int mese, int g, int ora) {
        return LocalDateTime.of(2027, mese, g, ora, 0).atZone(Graduatoria.ROMA).toInstant();
    }

    private static Graduatoria.Riga riga(String codice, int categoria, Instant arrivo) {
        return new Graduatoria.Riga(UUID.nameUUIDFromBytes(codice.getBytes()), arrivo, codice, categoria, null, null, null, 1, false, true);
    }

    private static UUID id(String codice) { return UUID.nameUUIDFromBytes(codice.getBytes()); }

    private static List<String> ordine(Graduatoria.Esito e, List<Graduatoria.Riga> righe) {
        return e.righe().stream().map(p -> righe.stream().filter(r -> r.id().equals(p.id())).findFirst().orElseThrow().codice()).toList();
    }

    @Test
    void ordinaPerCategoriaPoiPerArrivoPoiPerCodice() {
        var righe = List.of(riga("D", 4, giorno(3, 1, 9)), riga("B", 1, giorno(3, 3, 9)), riga("A", 1, giorno(3, 2, 9)), riga("C", 2, giorno(3, 1, 8)),
            riga("F", 1, giorno(3, 2, 9)));
        var e = Graduatoria.ordina(righe, N, null, false, null);
        // A e F arrivate nello stesso istante: spareggio col codice
        assertThat(ordine(e, righe)).containsExactly("A", "F", "B", "C", "D");
        assertThat(e.righe().stream().map(Graduatoria.Posizionata::posizione).toList()).containsExactly(1, 2, 3, 4, 5);
        assertThat(e.righe().stream().map(Graduatoria.Posizionata::categoria).toList()).containsExactly(1, 1, 1, 2, 4);
    }

    @Test
    void chiArrivaDopoLaChiusuraVaInFondoInOrdineDiArrivoQualunqueCategoria() {
        var righe = List.of(riga("A", 1, giorno(7, 2, 9)), riga("B", 4, giorno(6, 30, 23)), riga("C", 1, giorno(7, 1, 9)));
        var e = Graduatoria.ordina(righe, N, CHIUSURA, false, null);
        assertThat(ordine(e, righe)).containsExactly("B", "C", "A");
        assertThat(e.di(id("A")).categoria()).isEqualTo(N + 2);
        assertThat(e.di(id("C")).categoria()).isEqualTo(N + 2);
        assertThat(e.di(id("B")).categoria()).isEqualTo(N + 1);
    }

    @Test
    void laChiusuraSiGuardaInOraDiRoma() {
        // 30/06 23:30 a Roma è già 30/06 21:30 UTC: dentro; 01/07 00:30 a Roma è ancora 30/06 22:30 UTC: fuori
        Instant dentro = LocalDateTime.of(2027, 6, 30, 23, 30).atZone(Graduatoria.ROMA).toInstant();
        Instant fuori = LocalDateTime.of(2027, 7, 1, 0, 30).atZone(Graduatoria.ROMA).toInstant();
        assertThat(Graduatoria.dopoChiusura(dentro, CHIUSURA)).isFalse();
        assertThat(Graduatoria.dopoChiusura(fuori, CHIUSURA)).isTrue();
        assertThat(Graduatoria.dopoChiusura(fuori, null)).isFalse();
    }

    @Test
    void laCorrezioneAMano() {
        var a = riga("A", 4, giorno(3, 1, 9));
        var b = riga("B", 4, giorno(3, 2, 9)).conManuale(1);
        var e = Graduatoria.ordina(List.of(a, b), N, null, false, null);
        assertThat(e.righe().getFirst().id()).isEqualTo(b.id());
        assertThat(e.righe().getFirst().categoria()).isEqualTo(1);
    }

    @Test
    void rinunciateEChiuseVannoFuoriSenzaPosizione() {
        var a = riga("A", 1, giorno(3, 1, 9));
        var fuori = new Graduatoria.Riga(id("X"), giorno(3, 1, 8), "X", 1, null, null, null, 1, false, false);
        var e = Graduatoria.ordina(List.of(a, fuori), N, null, false, 5);
        assertThat(e.righe()).hasSize(1);
        assertThat(e.fuori()).singleElement().satisfies(p -> {
            assertThat(p.posizione()).isNull();
            assertThat(p.entroIPosti()).isFalse();
        });
        // la posizione conta solo le righe della graduatoria
        assertThat(e.di(a.id()).posizione()).isEqualTo(1);
    }

    @Test
    void unaIscrittaStaEntroIPostiMaNonSiSommaDiNuovo() {
        // il suo posto è già tolto dai posti per i nuovi: con 1 posto, l'iscritta A non lo consuma e B (arrivata dopo) ci sta
        var a = new Graduatoria.Riga(id("A"), giorno(3, 1, 9), "A", 1, null, null, null, 1, false, true, true);
        var b = riga("B", 1, giorno(3, 2, 9));
        var c = riga("C", 1, giorno(3, 3, 9));
        var e = Graduatoria.ordina(List.of(a, b, c), N, null, false, 1);
        assertThat(e.righe().stream().map(Graduatoria.Posizionata::entroIPosti).toList()).containsExactly(true, true, false);
        // con zero posti l'iscritta resta dentro (è già al suo posto) e gli altri fuori
        var zero = Graduatoria.ordina(List.of(a, b), N, null, false, 0);
        assertThat(zero.righe().stream().map(Graduatoria.Posizionata::entroIPosti).toList()).containsExactly(true, false);
    }

    @Test
    void entroIPostiSommaLeVolteESaltaLeScadute() {
        var a = riga("A", 1, giorno(3, 1, 9));
        var b = new Graduatoria.Riga(id("B"), giorno(3, 2, 9), "B", 1, null, null, null, 2, false, true);
        var s = new Graduatoria.Riga(id("S"), giorno(3, 3, 9), "S", 1, null, null, null, 1, true, true);
        var c = riga("C", 1, giorno(3, 4, 9));
        var d = riga("D", 1, giorno(3, 5, 9));
        var righe = List.of(a, b, s, c, d);
        // 3 posti: A (1) + B (2) = 3 → dentro; la scaduta non conta e ha sempre false; C porta a 4 → fuori; D 5 → fuori
        var e = Graduatoria.ordina(righe, N, null, false, 3);
        assertThat(e.righe().stream().map(Graduatoria.Posizionata::entroIPosti).toList()).containsExactly(true, true, false, false, false);
        // la scaduta resta in graduatoria con la sua posizione
        assertThat(e.di(s.id()).posizione()).isEqualTo(3);
    }

    @Test
    void entroIPostiConUnaRigaDa2CheNonCiStaFermaLeSuccessive() {
        var a = new Graduatoria.Riga(id("A"), giorno(3, 1, 9), "A", 1, null, null, null, 2, false, true);
        var b = riga("B", 1, giorno(3, 2, 9));
        // 1 posto: A (2 volte) non ci sta, e la somma resta sopra: B fuori anche se avrebbe 1 volta
        var e = Graduatoria.ordina(List.of(a, b), N, null, false, 1);
        assertThat(e.righe().stream().map(Graduatoria.Posizionata::entroIPosti).toList()).containsExactly(false, false);
    }

    @Test
    void senzaLimiteDiPostiSonoTutteDentro() {
        var righe = List.of(riga("A", 1, giorno(3, 1, 9)), riga("B", 2, giorno(3, 2, 9)));
        assertThat(Graduatoria.ordina(righe, N, null, false, null).righe()).allMatch(Graduatoria.Posizionata::entroIPosti);
        // zero posti: nessuno
        assertThat(Graduatoria.ordina(righe, N, null, false, 0).righe()).noneMatch(Graduatoria.Posizionata::entroIPosti);
    }

    @Test
    void laFotografiaDaLaPosizioneChePoiResta() {
        var righe = new ArrayList<>(List.of(riga("A", 3, giorno(3, 1, 9)), riga("B", 1, giorno(3, 2, 9)), riga("C", 2, giorno(3, 3, 9)),
            riga("T", 1, giorno(7, 2, 9))));
        var foto = Graduatoria.fotografa(righe, N, CHIUSURA);
        // T è arrivata dopo la chiusura: senza fotografia
        assertThat(foto).doesNotContainKey(id("T"));
        assertThat(foto.get(id("B"))).isEqualTo(new Graduatoria.Foto(1, 1));
        assertThat(foto.get(id("C"))).isEqualTo(new Graduatoria.Foto(2, 2));
        assertThat(foto.get(id("A"))).isEqualTo(new Graduatoria.Foto(3, 3));
        // dopo la fotografia: i gruppi verificati dopo (categoria calcolata che cambia) non cambiano niente
        var fotografate = new ArrayList<>(Graduatoria.conFoto(righe, foto));
        fotografate.set(0, fotografate.get(0).conCategoriaCalcolata(1));
        var e = Graduatoria.ordina(fotografate, N, CHIUSURA, true, null);
        assertThat(ordine(e, fotografate)).containsExactly("B", "C", "A", "T");
        assertThat(e.di(id("A")).categoria()).isEqualTo(3);
    }

    @Test
    void fotografareDueVolteDaLaStessaFotografia() {
        var righe = List.of(riga("A", 3, giorno(3, 1, 9)), riga("B", 1, giorno(3, 2, 9)));
        var una = Graduatoria.fotografa(righe, N, CHIUSURA);
        var due = Graduatoria.fotografa(Graduatoria.conFoto(righe, una), N, CHIUSURA);
        assertThat(due).isEqualTo(una);
    }

    @Test
    void chiEsceNonFaPeggiorareNessuno() {
        var righe = List.of(riga("A", 1, giorno(3, 1, 9)), riga("B", 2, giorno(3, 2, 9)), riga("C", 3, giorno(3, 3, 9)));
        var foto = Graduatoria.fotografa(righe, N, CHIUSURA);
        var fotografate = Graduatoria.conFoto(righe, foto);
        var prima = Graduatoria.ordina(fotografate, N, CHIUSURA, true, null);
        // B rinuncia: esce dalla graduatoria
        var senzaB = fotografate.stream().map(r -> r.codice().equals("B") ? new Graduatoria.Riga(r.id(), r.arrivataIl(), r.codice(), r.categoriaCalcolata(), null, r.categoriaFoto(), r.posizioneFoto(), 1, false, false) : r).toList();
        var dopo = Graduatoria.ordina(senzaB, N, CHIUSURA, true, null);
        assertThat(Graduatoria.peggiorano(prima, dopo)).isZero();
        assertThat(dopo.di(id("C")).posizione()).isEqualTo(2);
    }

    @Test
    void contaQuanteScendonoDopoUnaCorrezione() {
        var righe = List.of(riga("A", 1, giorno(3, 1, 9)), riga("B", 2, giorno(3, 2, 9)), riga("C", 3, giorno(3, 3, 9)), riga("D", 3, giorno(3, 4, 9)));
        var fotografate = Graduatoria.conFoto(righe, Graduatoria.fotografa(righe, N, CHIUSURA));
        var prima = Graduatoria.ordina(fotografate, N, CHIUSURA, true, null);
        // D corretta alla categoria 1: passa davanti a B e C (e dopo A per arrivo); B e C scendono
        var corrette = fotografate.stream().map(r -> r.codice().equals("D") ? r.conManuale(1) : r).toList();
        var dopo = Graduatoria.ordina(Graduatoria.conFoto(corrette, Graduatoria.fotografa(corrette, N, CHIUSURA)), N, CHIUSURA, true, null);
        assertThat(ordine(dopo, corrette)).containsExactly("A", "D", "B", "C");
        assertThat(Graduatoria.peggiorano(prima, dopo)).isEqualTo(2);
        // peggiorare la propria categoria conta: A corretta a 3 scende (e B, C, D salgono)
        var peggiore = fotografate.stream().map(r -> r.codice().equals("A") ? r.conManuale(3) : r).toList();
        var dopo2 = Graduatoria.ordina(Graduatoria.conFoto(peggiore, Graduatoria.fotografa(peggiore, N, CHIUSURA)), N, CHIUSURA, true, null);
        assertThat(Graduatoria.peggiorano(prima, dopo2)).isEqualTo(1);
    }

    @Test
    void unaNuovaEntroLaChiusuraDopoLaFotografiaFaScendereChiLeStaDietro() {
        var righe = List.of(riga("A", 1, giorno(3, 1, 9)), riga("B", 2, giorno(3, 2, 9)));
        var fotografate = Graduatoria.conFoto(righe, Graduatoria.fotografa(righe, N, CHIUSURA));
        var prima = Graduatoria.ordina(fotografate, N, CHIUSURA, true, null);
        var con = new ArrayList<>(fotografate);
        con.add(riga("N", 1, giorno(6, 1, 9)));
        var dopo = Graduatoria.ordina(Graduatoria.conFoto(con, Graduatoria.fotografa(con, N, CHIUSURA)), N, CHIUSURA, true, null);
        assertThat(ordine(dopo, con)).containsExactly("A", "N", "B");
        assertThat(Graduatoria.peggiorano(prima, dopo)).isEqualTo(1);
        // una arrivata dopo la chiusura non cambia niente a nessuno
        var tardi = new ArrayList<>(fotografate);
        tardi.add(riga("Z", 1, giorno(7, 5, 9)));
        var dopoTardi = Graduatoria.ordina(Graduatoria.conFoto(tardi, Graduatoria.fotografa(tardi, N, CHIUSURA)), N, CHIUSURA, true, null);
        assertThat(Graduatoria.peggiorano(prima, dopoTardi)).isZero();
        assertThat(dopoTardi.righe().getLast().id()).isEqualTo(id("Z"));
    }

    @Test
    void laCorrezioneAMandoVinceSulLaFotografia() {
        var righe = List.of(riga("A", 1, giorno(3, 1, 9)), riga("B", 3, giorno(3, 2, 9)));
        var f = Graduatoria.conFoto(righe, Graduatoria.fotografa(righe, N, CHIUSURA));
        var b = f.get(1).conManuale(1);
        assertThat(Graduatoria.categoria(b, N, CHIUSURA, true)).isEqualTo(1);
        assertThat(Graduatoria.categoria(f.get(1), N, CHIUSURA, true)).isEqualTo(3);
        assertThat(Map.of(1, 1)).isNotEmpty();
    }
}
