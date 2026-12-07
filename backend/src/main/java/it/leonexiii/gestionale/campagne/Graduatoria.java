package it.leonexiii.gestionale.campagne;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * La graduatoria di un corso (ADR 0026, §5 e 6a): classe pura, senza Spring né database, come {@link PostiCampagna}.
 * Dati i criteri (n categorie, poi «ordine di arrivo» = n+1 e «dopo la chiusura» = n+2) e le righe, dice per ognuna categoria,
 * posizione ed {@code entroIPosti}. Prima della fotografia la categoria è quella calcolata (o corretta a mano); dopo, le righe
 * arrivate entro la chiusura si ordinano per la posizione fotografata e nessuna peggiora da sola.
 */
final class Graduatoria {

    static final ZoneId ROMA = ZoneId.of("Europe/Rome");

    private Graduatoria() {}

    /**
     * Una richiesta nuova. {@code categoriaCalcolata} è il primo criterio soddisfatto (1..n) o n+1; la correzione a mano e la
     * fotografia sono vuote finché non ci sono. {@code inGraduatoria} falso = rinunciata o chiusa (va in «fuori»); {@code scaduta}:
     * non conta per i posti; {@code iscritta}: sta già in un turno, quindi i posti per i nuovi l'hanno già tolta e non si conta due volte.
     */
    record Riga(UUID id, Instant arrivataIl, String codice, int categoriaCalcolata, Integer categoriaManuale, Integer categoriaFoto,
                Integer posizioneFoto, int volte, boolean scaduta, boolean inGraduatoria, boolean iscritta) {

        /** Una riga non iscritta (la più comune nei calcoli e nei test). */
        Riga(UUID id, Instant arrivataIl, String codice, int categoriaCalcolata, Integer categoriaManuale, Integer categoriaFoto, Integer posizioneFoto, int volte,
             boolean scaduta, boolean inGraduatoria) {
            this(id, arrivataIl, codice, categoriaCalcolata, categoriaManuale, categoriaFoto, posizioneFoto, volte, scaduta, inGraduatoria, false);
        }

        Riga conCategoriaCalcolata(int c) {
            return new Riga(id, arrivataIl, codice, c, categoriaManuale, categoriaFoto, posizioneFoto, volte, scaduta, inGraduatoria, iscritta);
        }

        Riga conManuale(Integer m) {
            return new Riga(id, arrivataIl, codice, categoriaCalcolata, m, categoriaFoto, posizioneFoto, volte, scaduta, inGraduatoria, iscritta);
        }

        Riga conArrivo(Instant a) {
            return new Riga(id, a, codice, categoriaCalcolata, categoriaManuale, categoriaFoto, posizioneFoto, volte, scaduta, inGraduatoria, iscritta);
        }
    }

    /** Il posto di una riga. {@code posizione} vuota = fuori dalla graduatoria. */
    record Posizionata(UUID id, int categoria, Integer posizione, boolean entroIPosti) {}

    record Esito(List<Posizionata> righe, List<Posizionata> fuori) {

        Posizionata di(UUID id) {
            return righe.stream().filter(p -> p.id().equals(id)).findFirst().orElse(fuori.stream().filter(p -> p.id().equals(id)).findFirst().orElse(null));
        }
    }

    /** Categoria e posizione fotografate di una riga. */
    record Foto(int categoria, int posizione) {}

    static LocalDate giorno(Instant arrivataIl) {
        return arrivataIl.atZone(ROMA).toLocalDate();
    }

    /** Arrivata dopo la chiusura delle precedenze (senza chiusura non c'è «dopo»). */
    static boolean dopoChiusura(Instant arrivataIl, LocalDate chiusura) {
        return chiusura != null && giorno(arrivataIl).isAfter(chiusura);
    }

    /** La categoria che conta: dopo la chiusura n+2; poi la correzione a mano; poi, a fotografia fatta, quella fotografata; poi il calcolo. */
    static int categoria(Riga r, int criteri, LocalDate chiusura, boolean fotografata) {
        if (dopoChiusura(r.arrivataIl(), chiusura)) return criteri + 2;
        if (r.categoriaManuale() != null) return r.categoriaManuale();
        if (fotografata && r.categoriaFoto() != null) return r.categoriaFoto();
        return r.categoriaCalcolata();
    }

    /** Ordina le righe, assegna le posizioni e segna chi sta entro i posti per i nuovi ({@code null} = senza limite). */
    static Esito ordina(List<Riga> righe, int criteri, LocalDate chiusura, boolean fotografata, Integer postiPerINuovi) {
        List<Riga> dentro = righe.stream().filter(Riga::inGraduatoria).toList();
        List<Riga> ordinate = new ArrayList<>(dentro);
        ordinate.sort(confronto(criteri, chiusura, fotografata));
        List<Posizionata> out = new ArrayList<>();
        int somma = 0, pos = 0;
        for (Riga r : ordinate) {
            pos++;
            boolean entro;
            if (r.scaduta()) entro = false;
            else if (r.iscritta()) entro = true; // il suo posto è già tolto dai posti per i nuovi: non si somma di nuovo
            else {
                somma += r.volte();
                entro = postiPerINuovi == null || somma <= postiPerINuovi;
            }
            out.add(new Posizionata(r.id(), categoria(r, criteri, chiusura, fotografata), pos, entro));
        }
        List<Posizionata> fuori = righe.stream().filter(r -> !r.inGraduatoria())
            .sorted(Comparator.comparing(Riga::arrivataIl).thenComparing(Riga::codice))
            .map(r -> new Posizionata(r.id(), categoria(r, criteri, chiusura, fotografata), null, false)).toList();
        return new Esito(out, fuori);
    }

    private static Comparator<Riga> confronto(int criteri, LocalDate chiusura, boolean fotografata) {
        Comparator<Riga> perArrivo = Comparator.comparing(Riga::arrivataIl).thenComparing(Riga::codice);
        if (!fotografata) return Comparator.comparingInt((Riga r) -> categoria(r, criteri, chiusura, false)).thenComparing(perArrivo);
        // dopo la fotografia: prima chi è arrivato entro la chiusura, per posizione fotografata; poi gli altri, per arrivo
        return Comparator.comparingInt((Riga r) -> dopoChiusura(r.arrivataIl(), chiusura) ? 1 : 0)
            .thenComparingInt(r -> dopoChiusura(r.arrivataIl(), chiusura) ? 0 : r.posizioneFoto() == null ? Integer.MAX_VALUE : r.posizioneFoto())
            .thenComparing(perArrivo);
    }

    /**
     * La fotografia: per ogni riga arrivata entro la chiusura, la categoria (quella già fotografata, altrimenti il calcolo) e la
     * posizione tra tutte quelle arrivate entro la chiusura, in ordine di categoria (con la correzione a mano), arrivo e codice.
     * Rifatta con le stesse categorie dà la stessa fotografia: serve anche a rifare le posizioni dopo una correzione.
     */
    static Map<UUID, Foto> fotografa(List<Riga> righe, int criteri, LocalDate chiusura) {
        List<Riga> entro = new ArrayList<>(righe.stream().filter(r -> !dopoChiusura(r.arrivataIl(), chiusura)).toList());
        Comparator<Riga> perCategoria = Comparator.comparingInt((Riga r) -> r.categoriaManuale() != null ? r.categoriaManuale()
            : r.categoriaFoto() != null ? r.categoriaFoto() : r.categoriaCalcolata());
        entro.sort(perCategoria.thenComparing(Riga::arrivataIl).thenComparing(Riga::codice));
        Map<UUID, Foto> out = new HashMap<>();
        int pos = 0;
        for (Riga r : entro) out.put(r.id(), new Foto(r.categoriaFoto() != null ? r.categoriaFoto() : r.categoriaCalcolata(), ++pos));
        return out;
    }

    /** Quante righe (presenti in tutte e due) scendono di posizione passando da {@code prima} a {@code dopo}. */
    static int peggiorano(Esito prima, Esito dopo) { return peggiorano(prima, dopo, null); }

    /** Come sopra, ma senza contare la riga {@code modificata} (quella che l'operatore sta cambiando). */
    static int peggiorano(Esito prima, Esito dopo, UUID modificata) {
        Map<UUID, Integer> p = new HashMap<>();
        prima.righe().forEach(x -> p.put(x.id(), x.posizione()));
        int n = 0;
        for (Posizionata x : dopo.righe()) {
            Integer vecchia = p.get(x.id());
            if (vecchia != null && !x.id().equals(modificata) && x.posizione() > vecchia) n++;
        }
        return n;
    }

    /** Le righe con le fotografie applicate (per simulare una modifica dopo la fotografia). */
    static List<Riga> conFoto(List<Riga> righe, Map<UUID, Foto> foto) {
        return righe.stream().map(r -> {
            Foto f = foto.get(r.id());
            return f == null ? r : new Riga(r.id(), r.arrivataIl(), r.codice(), r.categoriaCalcolata(), r.categoriaManuale(), f.categoria(), f.posizione(), r.volte(), r.scaduta(), r.inGraduatoria(), r.iscritta());
        }).toList();
    }
}
