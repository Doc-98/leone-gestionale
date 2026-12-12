package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Autorizzazioni;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import it.leonexiii.gestionale.societa.Societa;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

/**
 * Ciò che serve a tutti i servizi del modulo: permessi sull'impianto della campagna, le date della campagna (periodo o
 * stagione, giorno di conto) e i posti con la regola unica ({@link PostiCampagna}). Legge gli altri moduli solo dalle loro classi pubbliche.
 */
@Component("contestoCampagne")
class Contesto {

    /** Le date di una campagna: dal/al del periodo (o della stagione), il giorno di conto G (il primo giorno, o oggi se è dopo) e oggi. */
    record Finestra(LocalDate dal, LocalDate al, LocalDate g, LocalDate oggi, String periodoNome, Societa.Stagione stagione) {

        /** Il primo giorno del periodo (o della stagione) è oggi o è già passato. */
        boolean iniziata() { return !dal.isAfter(oggi); }
    }

    /** Un turno con i suoi dati e chi lo occupa (iscritti ∪ proposte). */
    record TurnoPosti(Iscrizioni.Turno turno, PostiCampagna.Turno posti) {
        UUID lezioneId() { return turno.lezioneId(); }
    }

    private final CampagnaRepository campagne;
    private final CampagnaTurnoRepository postiCampagna;
    private final PropostaRepository proposte;
    private final Societa societa;
    private final Iscrizioni iscrizioni;
    private final Autorizzazioni autorizzazioni;
    private final Clock orologio;

    Contesto(CampagnaRepository campagne, CampagnaTurnoRepository postiCampagna, PropostaRepository proposte, Societa societa, Iscrizioni iscrizioni,
             Autorizzazioni autorizzazioni, Clock orologio) {
        this.campagne = campagne;
        this.postiCampagna = postiCampagna;
        this.proposte = proposte;
        this.societa = societa;
        this.iscrizioni = iscrizioni;
        this.autorizzazioni = autorizzazioni;
        this.orologio = orologio;
    }

    LocalDate oggi() { return LocalDate.now(orologio); }

    // ── Campagne e permessi ─────────────────────────────────────────────────

    Campagna campagna(UUID id) {
        return campagne.findById(id).orElseThrow(this::nonTrovata);
    }

    /** La campagna con la riga bloccata: per ogni azione che cambia gli occupati. */
    Campagna bloccata(UUID id) {
        return campagne.bloccata(id).orElseThrow(this::nonTrovata);
    }

    private NonTrovato nonTrovata() {
        return new NonTrovato("Non si trova la campagna: forse è stata eliminata.\nAggiorna la pagina: l'elenco è già cambiato.");
    }

    boolean puo(Utente u, Permesso p, UUID impiantoId) { return autorizzazioni.puo(u, p, impiantoId); }

    /** Vede la campagna chi ha «Iscrizioni» o «Campagne» nel suo impianto. */
    void leggere(Utente u, UUID impiantoId) {
        if (!puo(u, Permesso.ISCRIZIONI, impiantoId) && !puo(u, Permesso.CAMPAGNE, impiantoId))
            throw new AccessDeniedException("Non puoi vedere le campagne di questo impianto: ti manca il permesso «Iscrizioni» o «Campagne».\nChiedi a chi gestisce i ruoli: può dartelo.");
    }

    void richiediIscrizioni(Utente u, UUID impiantoId) {
        if (!puo(u, Permesso.ISCRIZIONI, impiantoId))
            throw new AccessDeniedException("Non puoi registrare le richieste: ti manca il permesso «Iscrizioni».\nChiedi a chi gestisce i ruoli: può dartelo.");
    }

    void richiediCampagne(Utente u, UUID impiantoId) {
        if (!puo(u, Permesso.CAMPAGNE, impiantoId))
            throw new AccessDeniedException("Non puoi cambiare le campagne: ti manca il permesso «Campagne».\nChiedi a chi gestisce i ruoli: può dartelo.");
    }

    void richiediAperta(Campagna c) {
        if (c.getStato() != StatoCampagna.APERTA)
            throw new Conflitto("Non si può farlo ora: la campagna «" + c.getNome() + "» è " + (c.getStato() == StatoCampagna.BOZZA ? "ancora in bozza" : "chiusa") + ".\n"
                + (c.getStato() == StatoCampagna.BOZZA ? "Apri la campagna: poi potrai inviare le proposte e registrare le risposte." : "Una campagna chiusa resta in sola lettura."), "CAMPAGNA_NON_APERTA");
    }

    // ── Date ────────────────────────────────────────────────────────────────

    Finestra finestra(Campagna c) {
        Societa.Stagione s = societa.stagione(c.getStagioneId()).orElseThrow(() -> new NonTrovato("Non si trova la stagione della campagna.\nAggiorna la pagina: poi riprova."));
        Societa.Periodo p = c.getPeriodoId() == null ? null : societa.periodo(c.getPeriodoId()).orElse(null);
        LocalDate dal = p != null ? p.dal() : s.dal();
        LocalDate al = p != null ? p.al() : s.al();
        LocalDate oggi = oggi();
        return new Finestra(dal, al, dal.isBefore(oggi) ? oggi : dal, oggi, p == null ? null : p.nome(), s);
    }

    /** Settimane intere (per eccesso) tra due giorni, estremi compresi. */
    static int settimane(LocalDate dal, LocalDate al) {
        long giorni = ChronoUnit.DAYS.between(dal, al) + 1;
        return (int) Math.max(0, (giorni + 6) / 7);
    }

    /** La stagione in corso nel giorno indicato, se c'è. */
    java.util.Optional<UUID> stagioneIl(LocalDate giorno) {
        return societa.stagioneIl(giorno).map(Societa.Stagione::id);
    }

    // ── Posti ───────────────────────────────────────────────────────────────

    /**
     * I turni del corso validi nel periodo, con chi li occupa nel giorno di conto. Il limite dei posti è quello della campagna
     * ({@code campagna_turno}, se c'è): è il solo punto in cui entra, così ogni conto della campagna lo usa.
     */
    List<TurnoPosti> turniDelCorso(Campagna c, UUID corsoId, Finestra f) {
        List<Iscrizioni.Turno> turni = iscrizioni.turniDelCorso(corsoId, f.dal(), f.al(), f.g());
        return unisci(c, turni, f.dal(), f.al());
    }

    /** I turni indicati, con chi li occupa nel giorno e il limite dei posti della campagna. */
    Map<UUID, TurnoPosti> turniPerId(Campagna c, Collection<UUID> lezioni, LocalDate giorno) {
        Map<UUID, TurnoPosti> out = new HashMap<>();
        unisci(c, iscrizioni.turniPerId(lezioni, giorno), giorno, giorno).forEach(t -> out.put(t.lezioneId(), t));
        return out;
    }

    /**
     * Iscritti e proposte, uniti. Contano solo le proposte delle campagne aperte il cui periodo si accavalla con le date
     * considerate: la stessa regola dei posti tenuti del piano ({@code PostiTenutiCampagne}), così i due conti coincidono.
     */
    private List<TurnoPosti> unisci(Campagna c, List<Iscrizioni.Turno> turni, LocalDate dal, LocalDate al) {
        if (turni.isEmpty()) return List.of();
        Map<UUID, Integer> limiti = new HashMap<>();
        postiCampagna.deiTurni(c.getId(), turni.stream().map(Iscrizioni.Turno::lezioneId).toList()).forEach(x -> limiti.put(x.getLezioneId(), x.getPosti()));
        List<UUID> ids = turni.stream().map(Iscrizioni.Turno::lezioneId).toList();
        Map<UUID, Set<UUID>> conProposta = new HashMap<>();
        // le proposte di questa campagna contano sempre, in qualsiasi stato della campagna
        for (Object[] r : proposte.occupantiDellaCampagna(c.getId(), ids)) conProposta.computeIfAbsent((UUID) r[0], k -> new HashSet<>()).add((UUID) r[2]);
        altreCampagne(c, ids, dal, al).forEach((l, persone) -> conProposta.computeIfAbsent(l, k -> new HashSet<>()).addAll(persone));
        return turni.stream().map(t -> new TurnoPosti(t, PostiCampagna.turno(t.lezioneId(), t.posti(), limiti.get(t.lezioneId()), t.iscritti(), conProposta.getOrDefault(t.lezioneId(), Set.of())))).toList();
    }

    /**
     * Chi ha una proposta (bozza, aperta o accettata) sul turno in un'altra campagna aperta il cui periodo si accavalla con le date
     * considerate: turno, persone. Non include questa campagna.
     */
    Map<UUID, Set<UUID>> altreCampagne(Campagna c, Collection<UUID> lezioni, LocalDate dal, LocalDate al) {
        Map<UUID, Set<UUID>> out = new HashMap<>();
        if (lezioni.isEmpty()) return out;
        Map<UUID, Boolean> sovrapposta = new HashMap<>();
        for (Object[] r : proposte.occupantiDeiTurni(lezioni)) {
            UUID altra = (UUID) r[2];
            if (altra.equals(c.getId())) continue;
            boolean dentro = sovrapposta.computeIfAbsent(altra, id -> {
                Finestra f = finestra(campagne.findById(id).orElseThrow());
                return !f.dal().isAfter(al) && !f.al().isBefore(dal);
            });
            if (dentro) out.computeIfAbsent((UUID) r[0], k -> new HashSet<>()).add((UUID) r[1]);
        }
        return out;
    }

    /** Le persone con una proposta senza turno, per corso, nella campagna. */
    Map<UUID, Set<UUID>> senzaTurno(UUID campagnaId) {
        Map<UUID, Set<UUID>> out = new HashMap<>();
        for (Object[] r : proposte.senzaTurno(campagnaId)) out.computeIfAbsent((UUID) r[0], k -> new HashSet<>()).add((UUID) r[1]);
        return out;
    }

    /** Prende il lock sui turni del corso (in ordine di id): chi occupa un posto lo fa uno alla volta, come l'iscrizione dalla scheda. */
    void bloccaCorso(UUID corsoId, Finestra f) {
        bloccaCorsi(List.of(corsoId), f);
    }

    void bloccaCorsi(Collection<UUID> corsi, Finestra f) {
        List<UUID> ids = new java.util.ArrayList<>();
        for (UUID corso : corsi) iscrizioni.turniDelCorso(corso, f.dal(), f.al(), f.g()).forEach(t -> ids.add(t.lezioneId()));
        iscrizioni.bloccaTurni(ids);
    }

    /** I posti liberi del corso (null = illimitati), senza contare la persona indicata. */
    Integer liberiDelCorso(Campagna c, Finestra f, UUID corsoId, UUID senzaPersona) {
        List<PostiCampagna.Turno> turni = turniDelCorso(c, corsoId, f).stream().map(t -> t.posti().senza(senzaPersona)).toList();
        Set<UUID> senza = new HashSet<>(senzaTurno(c.getId()).getOrDefault(corsoId, Set.of()));
        if (senzaPersona != null) senza.remove(senzaPersona);
        return PostiCampagna.liberiDelCorso(turni, senza.size());
    }

    // ── Turni nelle risposte ────────────────────────────────────────────────

    /** Il turno per l'API. {@code senzaPersona}: non conta questa persona tra gli occupati; {@code riferimento}: il turno di provenienza. */
    Dto.TurnoBreve vista(TurnoPosti t, UUID senzaPersona, Iscrizioni.Turno riferimento, List<UUID> preferenze) {
        PostiCampagna.Turno p = t.posti().senza(senzaPersona);
        Iscrizioni.Turno x = t.turno();
        boolean stesso = riferimento != null && riferimento.giornoSettimana() == x.giornoSettimana() && riferimento.inizio().equals(x.inizio());
        int pos = preferenze == null ? -1 : preferenze.indexOf(x.lezioneId());
        return new Dto.TurnoBreve(x.lezioneId(), x.giornoSettimana(), x.inizio(), x.fine(), p.posti(), p.occupati(), p.liberi(), stesso, pos < 0 ? null : pos + 1, p.postiTurno());
    }

    static <T> List<T> senzaNull(Collection<T> c) {
        return c.stream().filter(java.util.Objects::nonNull).collect(Collectors.toList());
    }
}
