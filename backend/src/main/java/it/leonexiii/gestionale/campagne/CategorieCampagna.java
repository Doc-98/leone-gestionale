package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.clienti.Clienti;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import it.leonexiii.gestionale.societa.Societa;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/**
 * Calcola «frequentava prima», «fratello o sorella» e «gruppo» per un insieme di persone (ADR 0026, §5 e 6a), con poche query:
 * una chiamata a ogni facciata per tutte le persone, non una per riga. Dice anche il motivo (solo per lo staff) e dove andrebbe
 * la persona se i gruppi dichiarati e non ancora verificati lo fossero.
 */
@Component
class CategorieCampagna {

    private static final DateTimeFormatter GG_MM = DateTimeFormatter.ofPattern("dd/MM");

    /** Una persona da esaminare, con i gruppi che si stanno per aggiungere (anteprima o richiesta nuova), verificati o da verificare. */
    record Esame(UUID personaId, Set<UUID> verificatiExtra, Set<UUID> daVerificareExtra) {
        static Esame di(UUID personaId) { return new Esame(personaId, Set.of(), Set.of()); }
    }

    /**
     * {@code indice}: 1..n se un criterio è soddisfatto, n+1 (ordine di arrivo) altrimenti. {@code seVerificato}: l'indice se i gruppi
     * da verificare lo fossero, solo se migliora; {@code daVerificare}: i nomi di quei gruppi.
     */
    record Risultato(int indice, String motivo, Integer indiceSeVerificato, String motivoSeVerificato, List<String> daVerificare) {}

    private final Contesto ctx;
    private final Societa societa;
    private final Iscrizioni iscrizioni;
    private final Persone persone;
    private final Clienti clienti;
    private final RichiesteCampagnaRepository richieste;

    CategorieCampagna(Contesto ctx, Societa societa, Iscrizioni iscrizioni, Persone persone, Clienti clienti, RichiesteCampagnaRepository richieste) {
        this.ctx = ctx;
        this.societa = societa;
        this.iscrizioni = iscrizioni;
        this.persone = persone;
        this.clienti = clienti;
        this.richieste = richieste;
    }

    List<Risultato> calcola(Campagna c, Contesto.Finestra f, List<CriterioGraduatoria> criteri, List<Esame> esami) {
        Set<UUID> ids = esami.stream().map(Esame::personaId).filter(java.util.Objects::nonNull).collect(Collectors.toSet());
        boolean conFrequentava = criteri.stream().anyMatch(x -> x.getTipo() == TipoCriterio.FREQUENTAVA);
        boolean conFratello = criteri.stream().anyMatch(x -> x.getTipo() == TipoCriterio.FRATELLO);
        Set<UUID> frequentavano = conFrequentava ? frequentavano(c, f, ids) : Set.of();
        String etichetta = conFrequentava ? etichettaPrima(c, f) : "";
        Map<UUID, String> fratelli = conFratello ? fratelli(c, f, ids) : Map.of();
        LocalDate oggi = f.oggi();
        Map<UUID, List<Clienti.AppartenenzaDi>> gruppi = new HashMap<>();
        clienti.appartenenzeDi(ids).stream().filter(a -> !a.dal().isAfter(oggi)).forEach(a -> gruppi.computeIfAbsent(a.personaId(), k -> new ArrayList<>()).add(a));
        Set<UUID> idGruppiExtra = new HashSet<>();
        esami.forEach(e -> {
            idGruppiExtra.addAll(e.verificatiExtra());
            idGruppiExtra.addAll(e.daVerificareExtra());
        });
        Map<UUID, String> nomiExtra = clienti.nomiGruppi(idGruppiExtra);

        List<Risultato> out = new ArrayList<>();
        for (Esame e : esami) {
            List<Clienti.AppartenenzaDi> suoi = e.personaId() == null ? List.of() : gruppi.getOrDefault(e.personaId(), List.of());
            Map<UUID, String> verificati = new HashMap<>(), daVerificare = new HashMap<>();
            for (Clienti.AppartenenzaDi a : suoi) {
                if (a.verificata()) verificati.put(a.gruppoId(), a.verificataIl() != null ? "gruppo verificato il " + a.verificataIl().format(GG_MM) : "nel gruppo dal " + a.dal().format(GG_MM));
                else if (a.dichiarabile()) daVerificare.put(a.gruppoId(), a.nome());
            }
            for (UUID g : e.verificatiExtra()) {
                verificati.put(g, "gruppo verificato il " + oggi.format(GG_MM));
                daVerificare.remove(g);
            }
            for (UUID g : e.daVerificareExtra()) if (!verificati.containsKey(g)) daVerificare.put(g, nomiExtra.getOrDefault(g, "?"));
            String motFreq = e.personaId() != null && frequentavano.contains(e.personaId()) ? "iscritto nel " + etichetta : null;
            String motFr = e.personaId() == null ? null : fratelli.get(e.personaId());
            int reale = primo(criteri, motFreq, motFr, verificati, null);
            String motivo = reale > criteri.size() ? null : motivoDi(criteri.get(reale - 1), motFreq, motFr, verificati);
            Integer se = null;
            String motivoSe = null;
            if (!daVerificare.isEmpty()) {
                int ipotesi = primo(criteri, motFreq, motFr, verificati, daVerificare);
                if (ipotesi < reale) {
                    se = ipotesi;
                    Map<UUID, String> tutti = new HashMap<>(verificati);
                    daVerificare.keySet().forEach(g -> tutti.putIfAbsent(g, "gruppo da verificare"));
                    motivoSe = motivoDi(criteri.get(ipotesi - 1), motFreq, motFr, tutti);
                }
            }
            out.add(new Risultato(reale, motivo, se, motivoSe, daVerificare.values().stream().sorted().toList()));
        }
        return out;
    }

    /** Il primo criterio soddisfatto (1..n), o n+1. {@code extra}: gruppi da verificare, contati come verificati. */
    private static int primo(List<CriterioGraduatoria> criteri, String freq, String fratello, Map<UUID, String> verificati, Map<UUID, String> extra) {
        for (int i = 0; i < criteri.size(); i++) {
            CriterioGraduatoria x = criteri.get(i);
            boolean ok = switch (x.getTipo()) {
                case FREQUENTAVA -> freq != null;
                case FRATELLO -> fratello != null;
                // un criterio con il gruppo eliminato (gruppoId vuoto) non dà niente a nessuno
                case GRUPPO -> x.getGruppoId() != null && (verificati.containsKey(x.getGruppoId()) || (extra != null && extra.containsKey(x.getGruppoId())));
            };
            if (ok) return i + 1;
        }
        return criteri.size() + 1;
    }

    private static String motivoDi(CriterioGraduatoria x, String freq, String fratello, Map<UUID, String> verificati) {
        return switch (x.getTipo()) {
            case FREQUENTAVA -> freq;
            case FRATELLO -> fratello;
            case GRUPPO -> verificati.get(x.getGruppoId());
        };
    }

    // ── Frequentava prima ───────────────────────────────────────────────────

    /** Le date da guardare: il periodo precedente (campagna di un periodo che non è il primo) o la stagione precedente. */
    private record Prima(LocalDate dal, LocalDate al, String nome, UUID stagioneId) {}

    /** La stagione in cui cercare «prima»: la stessa della campagna se è di un periodo che non è il primo, altrimenti quella precedente (null se non c'è). */
    UUID stagionePrima(Campagna c, Contesto.Finestra f) {
        Prima p = prima(c, f);
        return p == null ? null : p.stagioneId();
    }

    private Prima prima(Campagna c, Contesto.Finestra f) {
        if (c.getPeriodoId() != null) {
            List<Societa.Periodo> pp = societa.periodi(c.getStagioneId());
            for (int i = 1; i < pp.size(); i++)
                if (pp.get(i).id().equals(c.getPeriodoId())) return new Prima(pp.get(i - 1).dal(), pp.get(i - 1).al(), pp.get(i - 1).nome(), c.getStagioneId());
            if (pp.stream().noneMatch(p -> p.id().equals(c.getPeriodoId()))) return null;
            // è il primo periodo: vale la stagione precedente
        }
        return societa.stagioni().stream().filter(s -> s.al().isBefore(f.stagione().dal())).max(Comparator.comparing(Societa.Stagione::al))
            .map(s -> new Prima(s.dal(), s.al(), s.nome(), s.id())).orElse(null);
    }

    private String etichettaPrima(Campagna c, Contesto.Finestra f) {
        Prima p = prima(c, f);
        return p == null ? "" : p.nome();
    }

    private Set<UUID> frequentavano(Campagna c, Contesto.Finestra f, Set<UUID> ids) {
        Prima p = prima(c, f);
        if (p == null || ids.isEmpty()) return Set.of();
        return iscrizioni.personeIscritteNellImpianto(c.getImpiantoId(), p.dal(), p.al(), ids);
    }

    // ── Fratelli ────────────────────────────────────────────────────────────

    /** Per ogni persona che ha un fratello iscritto (nelle date della campagna) o con una richiesta accettata o iscritta: il motivo. */
    private Map<UUID, String> fratelli(Campagna c, Contesto.Finestra f, Set<UUID> ids) {
        Map<UUID, Set<UUID>> fr = persone.fratelliDiTutti(ids);
        Set<UUID> tutti = fr.values().stream().flatMap(Set::stream).collect(Collectors.toCollection(TreeSet::new));
        if (tutti.isEmpty()) return Map.of();
        Map<UUID, UUID> corsoDelFratello = new HashMap<>();
        iscrizioni.iscrizioniNellImpianto(c.getImpiantoId(), f.dal(), f.al(), tutti).forEach(x -> corsoDelFratello.putIfAbsent(x.personaId(), x.corsoId()));
        richieste.diPersone(c.getId(), tutti).stream().filter(r -> r.getStato() == StatoRichiesta.ACCETTATA || r.getStato() == StatoRichiesta.ISCRITTA)
            .forEach(r -> corsoDelFratello.putIfAbsent(r.getPersonaId(), r.getCorsoId()));
        if (corsoDelFratello.isEmpty()) return Map.of();
        Map<UUID, Persone.PersonaScheda> schede = persone.schede(corsoDelFratello.keySet());
        Map<UUID, String> corsi = iscrizioni.corsi(new HashSet<>(corsoDelFratello.values())).stream().collect(Collectors.toMap(Iscrizioni.CorsoBreve::id, Iscrizioni.CorsoBreve::nome));
        Map<UUID, String> out = new HashMap<>();
        for (UUID id : ids) {
            fr.getOrDefault(id, Set.of()).stream().filter(corsoDelFratello::containsKey).sorted().findFirst().ifPresent(s -> {
                Persone.PersonaScheda p = schede.get(s);
                out.put(id, (p == null ? "Un fratello" : p.nomeCompleto()) + " in " + corsi.getOrDefault(corsoDelFratello.get(s), "?"));
            });
        }
        return out;
    }
}
