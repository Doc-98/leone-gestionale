package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.clienti.Clienti;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import java.time.LocalDate;
import java.time.Period;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Le richieste per l'API: elenco di una campagna, richieste di una persona e scheda di una richiesta (con tutori, proposte e storico). */
@Service
class RichiesteCampagneService {

    private final Contesto ctx;
    private final RichiesteCampagnaRepository richieste;
    private final PropostaRepository proposte;
    private final RichiestaEventoRepository eventi;
    private final CampagnaRepository campagne;
    private final Iscrizioni iscrizioni;
    private final Persone persone;
    private final Clienti clienti;
    private final GraduatoriaService graduatoria;
    private final AccontoCampagne acconto;

    RichiesteCampagneService(Contesto ctx, RichiesteCampagnaRepository richieste, PropostaRepository proposte, RichiestaEventoRepository eventi, CampagnaRepository campagne,
                     Iscrizioni iscrizioni, Persone persone, Clienti clienti, GraduatoriaService graduatoria, AccontoCampagne acconto) {
        this.graduatoria = graduatoria;
        this.acconto = acconto;
        this.ctx = ctx;
        this.richieste = richieste;
        this.proposte = proposte;
        this.eventi = eventi;
        this.campagne = campagne;
        this.iscrizioni = iscrizioni;
        this.persone = persone;
        this.clienti = clienti;
    }

    // ── Letture ─────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    List<Dto.RigaRichiesta> elenco(Utente u, UUID campagnaId, TipoRichiesta tipo, List<StatoRichiesta> stati, UUID corso) {
        Campagna c = ctx.campagna(campagnaId);
        ctx.leggere(u, c.getImpiantoId());
        List<Richiesta> rs = richieste.findByCampagnaId(campagnaId).stream()
            .filter(r -> tipo == null || r.getTipo() == tipo)
            .filter(r -> stati == null || stati.isEmpty() || stati.contains(r.getStato()))
            .filter(r -> corso == null || r.getCorsoId().equals(corso)).toList();
        return righe(rs).stream().sorted(Comparator
            .comparing(Dto.RigaRichiesta::scadeIl, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(Dto.RigaRichiesta::cognome).thenComparing(Dto.RigaRichiesta::nome)).toList();
    }

    /** Le richieste di una persona nelle campagne degli impianti dove l'utente ha «Iscrizioni» o «Campagne», dalla più recente. */
    @Transactional(readOnly = true)
    List<Dto.RigaRichiesta> diPersona(Utente u, UUID personaId) {
        List<Richiesta> tutte = richieste.findByPersonaId(personaId);
        Map<UUID, Campagna> cc = campagne.findAllById(tutte.stream().map(Richiesta::getCampagnaId).collect(Collectors.toSet())).stream()
            .collect(Collectors.toMap(Campagna::getId, c -> c));
        List<Richiesta> visibili = tutte.stream().filter(r -> {
            Campagna c = cc.get(r.getCampagnaId());
            return ctx.puo(u, Permesso.ISCRIZIONI, c.getImpiantoId()) || ctx.puo(u, Permesso.CAMPAGNE, c.getImpiantoId());
        }).sorted(Comparator.comparing((Richiesta r) -> cc.get(r.getCampagnaId()).getCreataIl()).reversed().thenComparing(Richiesta::getCreataIl, Comparator.reverseOrder())).toList();
        return righe(visibili);
    }

    @Transactional(readOnly = true)
    Dto.Richiesta dettaglio(Utente u, UUID id) {
        Richiesta r = trova(id);
        Campagna c = ctx.campagna(r.getCampagnaId());
        ctx.leggere(u, c.getImpiantoId());
        return scheda(u, c, r);
    }

    /** La scheda della richiesta aperta da una persona: mostra i contatti dei tutori, quindi registra la consultazione. */
    @Transactional
    Dto.Richiesta consulta(Utente u, UUID id) {
        Richiesta r = trova(id);
        Campagna c = ctx.campagna(r.getCampagnaId());
        ctx.leggere(u, c.getImpiantoId());
        Dto.Richiesta d = scheda(u, c, r);
        clienti.registraConsultazione(r.getPersonaId(), u.personaId());
        return d;
    }

    Richiesta trova(UUID id) {
        return richieste.findById(id).orElseThrow(() -> new NonTrovato("Non si trova la richiesta: forse è stata tolta.\nAggiorna la pagina: l'elenco è già cambiato."));
    }

    // ── Costruzione ─────────────────────────────────────────────────────────

    /** Le righe per l'elenco, con poche query per tutte le richieste. */
    List<Dto.RigaRichiesta> righe(List<Richiesta> rs) {
        if (rs.isEmpty()) return List.of();
        Carico k = carica(rs);
        return rs.stream().map(r -> riga(k, r)).toList();
    }

    /** Tutto ciò che serve a vestire un gruppo di richieste. */
    private record Carico(Map<UUID, Campagna> campagne, Map<UUID, Contesto.Finestra> finestre, Map<UUID, Persone.PersonaScheda> schede,
                          Map<UUID, Iscrizioni.CorsoBreve> corsi, Map<UUID, List<Proposta>> proposte, Map<UUID, Map<UUID, Contesto.TurnoPosti>> turniPerCampagna,
                          Map<UUID, Iscrizioni.Turno> provenienza, Map<UUID, RichiestaEvento> ultimi, Set<UUID> conEmail, Map<UUID, Clienti.Vantaggi> vantaggi,
                          Map<String, GraduatoriaService.Calcolo> calcoli, LocalDate oggi) {}

    private Carico carica(List<Richiesta> rs) {
        Map<UUID, Campagna> cc = campagne.findAllById(rs.stream().map(Richiesta::getCampagnaId).collect(Collectors.toSet())).stream().collect(Collectors.toMap(Campagna::getId, c -> c));
        Map<UUID, Contesto.Finestra> ff = new HashMap<>();
        cc.values().forEach(c -> ff.put(c.getId(), ctx.finestra(c)));
        Set<UUID> ids = rs.stream().map(Richiesta::getId).collect(Collectors.toSet());
        Set<UUID> personeIds = rs.stream().map(Richiesta::getPersonaId).collect(Collectors.toSet());
        Map<UUID, Persone.PersonaScheda> schede = persone.schede(personeIds);
        Set<UUID> corsiIds = new HashSet<>();
        rs.forEach(r -> {
            corsiIds.add(r.getCorsoId());
            if (r.getDaCorsoId() != null) corsiIds.add(r.getDaCorsoId());
        });
        Map<UUID, Iscrizioni.CorsoBreve> corsi = iscrizioni.corsi(corsiIds).stream().collect(Collectors.toMap(Iscrizioni.CorsoBreve::id, x -> x));
        Map<UUID, List<Proposta>> pp = new HashMap<>();
        proposte.findByRichiestaIdInOrderByNumeroDesc(ids).forEach(p -> pp.computeIfAbsent(p.getRichiestaId(), x -> new ArrayList<>()).add(p));
        // i turni, per campagna (il giorno di conto è della campagna)
        Map<UUID, Set<UUID>> lezioniPerCampagna = new HashMap<>();
        for (Richiesta r : rs) {
            Set<UUID> l = lezioniPerCampagna.computeIfAbsent(r.getCampagnaId(), x -> new HashSet<>());
            l.addAll(r.getPreferenze());
            l.addAll(r.getTurniEsclusi());
            pp.getOrDefault(r.getId(), List.of()).forEach(p -> l.addAll(p.getTurni()));
        }
        Map<UUID, Iscrizioni.IscrizioneAttiva> prov = iscrizioni.iscrizioniPerId(rs.stream().map(Richiesta::getIscrizioneProvenienzaId).filter(Objects::nonNull).collect(Collectors.toSet()))
            .stream().collect(Collectors.toMap(Iscrizioni.IscrizioneAttiva::iscrizioneId, x -> x));
        prov.values().forEach(x -> lezioniPerCampagna.values().forEach(l -> l.add(x.lezioneId())));
        Map<UUID, Map<UUID, Contesto.TurnoPosti>> turni = new HashMap<>();
        lezioniPerCampagna.forEach((camp, l) -> turni.put(camp, ctx.turniPerId(cc.get(camp), l, ff.get(camp).g())));
        Map<UUID, Iscrizioni.Turno> provTurno = new HashMap<>();
        for (Richiesta r : rs) {
            var x = r.getIscrizioneProvenienzaId() == null ? null : prov.get(r.getIscrizioneProvenienzaId());
            if (x != null) {
                var t = turni.get(r.getCampagnaId()).get(x.lezioneId());
                if (t != null) provTurno.put(r.getId(), t.turno());
            }
        }
        Map<UUID, RichiestaEvento> ultimi = new HashMap<>();
        eventi.findByRichiestaIdIn(ids).forEach(e -> ultimi.merge(e.getRichiestaId(), e, (a, b) -> dopo(a, b) ? a : b));
        Map<UUID, List<String>> dest = persone.destinatari(personeIds);
        Set<UUID> conEmail = dest.entrySet().stream().filter(e -> !e.getValue().isEmpty()).map(Map.Entry::getKey).collect(Collectors.toSet());
        LocalDate oggi = ctx.oggi();
        Map<UUID, Clienti.Vantaggi> vv = new HashMap<>();
        for (UUID p : personeIds) vv.put(p, clienti.vantaggi(p, oggi));
        // la graduatoria di ogni corso con richieste nuove (una volta sola, per tutte le righe)
        Map<String, GraduatoriaService.Calcolo> calcoli = new HashMap<>();
        for (Richiesta r : rs)
            if (r.getTipo() == TipoRichiesta.NUOVA)
                calcoli.computeIfAbsent(r.getCampagnaId() + "/" + r.getCorsoId(), x -> graduatoria.calcola(cc.get(r.getCampagnaId()), ff.get(r.getCampagnaId()), r.getCorsoId()));
        return new Carico(cc, ff, schede, corsi, pp, turni, provTurno, ultimi, conEmail, vv, calcoli, oggi);
    }

    private static boolean dopo(RichiestaEvento a, RichiestaEvento b) {
        // l'ordine è quello di registrazione (il numero cresce), non l'orario: l'orologio può essere fermo o indietro
        return a.getNumero() != null && b.getNumero() != null && a.getNumero() > b.getNumero();
    }

    private Dto.RigaRichiesta riga(Carico k, Richiesta r) {
        Campagna c = k.campagne().get(r.getCampagnaId());
        Contesto.Finestra f = k.finestre().get(c.getId());
        Persone.PersonaScheda p = k.schede().get(r.getPersonaId());
        List<Proposta> pp = k.proposte().getOrDefault(r.getId(), List.of());
        Proposta corrente = pp.isEmpty() ? null : pp.getFirst();
        Dto.TurnoBreve turno = null;
        if (corrente != null && !corrente.getTurni().isEmpty()) {
            Contesto.TurnoPosti t = primo(corrente.getTurni(), k.turniPerCampagna().get(c.getId()));
            if (t != null) turno = ctx.vista(t, null, k.provenienza().get(r.getId()), r.getPreferenze());
        }
        LocalDate scadeIl = corrente != null && (corrente.getStato() == StatoProposta.APERTA || corrente.getStato() == StatoProposta.SCADUTA) ? corrente.getScadeIl() : null;
        Long scadutaDa = scadeIl != null && scadeIl.isBefore(k.oggi()) ? ChronoUnit.DAYS.between(scadeIl, k.oggi()) : null;
        Clienti.Vantaggi v = k.vantaggi().get(r.getPersonaId());
        int base = c.getDurataRiconferma();
        Dto.GruppoRichiesta gruppo = v != null && v.giorniPerRispondere() != null && v.giorniPerRispondere() > base ? new Dto.GruppoRichiesta(v.gruppo(), v.giorniPerRispondere()) : null;
        RichiestaEvento ult = k.ultimi().get(r.getId());
        Iscrizioni.CorsoBreve cor = k.corsi().get(r.getCorsoId()), da = r.getDaCorsoId() == null ? null : k.corsi().get(r.getDaCorsoId());
        Integer eta = p == null || p.dataNascita() == null ? null : Period.between(p.dataNascita(), f.g()).getYears();
        return new Dto.RigaRichiesta(r.getId(), c.getId(), c.getNome(), c.getStato(), r.getTipo(), r.getStato(), r.getPersonaId(), p == null ? "?" : p.nome(),
            p == null ? "?" : p.cognome(), eta, r.getDaCorsoId(), da == null ? null : da.nome(), r.getCorsoId(), cor == null ? "?" : cor.nome(), r.getEsitoUsato(),
            r.getVolte(), turno, scadeIl, scadutaDa, corrente == null ? null : corrente.getAvvisataIl(), corrente == null ? null : corrente.getAvvisataCome(),
            k.conEmail().contains(r.getPersonaId()), gruppo, r.isTardiva(), ult == null ? null : new Dto.UltimoEvento(ult.getTipo(), ult.getRegistratoIl()),
            r.getCodice(), posizione(k, r), accontoDi(c, r, pp.isEmpty() ? null : pp.getFirst()), r.getSaltataIl(), r.getAspettaFinoAl());
    }

    /** L'acconto della conferma: importo della campagna, scadenza della proposta e a che punto è il pagamento; vuoto se la richiesta non ne ha uno. */
    private Dto.Acconto accontoDi(Campagna c, Richiesta r, Proposta p) {
        if (r.getAbbonamentoId() == null || c.getAccontoImporto() == null) return null;
        if (r.getStato() != StatoRichiesta.ACCETTATA && !(r.getStato() == StatoRichiesta.ISCRITTA && c.isAcconto())) return null;
        return new Dto.Acconto(c.getAccontoImporto(), p == null ? null : p.getScadeIl(), acconto.stato(r));
    }

    private static Integer posizione(Carico k, Richiesta r) {
        if (r.getTipo() != TipoRichiesta.NUOVA) return null;
        GraduatoriaService.Calcolo c = k.calcoli().get(r.getCampagnaId() + "/" + r.getCorsoId());
        Graduatoria.Posizionata p = c == null ? null : c.esito().di(r.getId());
        return p == null ? null : p.posizione();
    }

    /** Il primo turno nell'ordine del piano (giorno della settimana, ora). */
    private static Contesto.TurnoPosti primo(Collection<UUID> lezioni, Map<UUID, Contesto.TurnoPosti> turni) {
        return lezioni.stream().map(turni::get).filter(Objects::nonNull)
            .min(Comparator.comparingInt((Contesto.TurnoPosti t) -> t.turno().giornoSettimana()).thenComparing(t -> t.turno().inizio())).orElse(null);
    }

    Dto.Richiesta scheda(Utente u, Campagna c, Richiesta r) {
        Carico k = carica(List.of(r));
        Dto.RigaRichiesta b = riga(k, r);
        Map<UUID, Contesto.TurnoPosti> turni = k.turniPerCampagna().get(c.getId());
        Iscrizioni.Turno rif = k.provenienza().get(r.getId());
        List<Dto.PropostaDto> pp = k.proposte().getOrDefault(r.getId(), List.of()).stream().map(p -> propostaDto(p, turni, rif, r)).toList();
        List<Dto.TurnoBreve> preferenze = r.getPreferenze().stream().map(turni::get).filter(Objects::nonNull).map(t -> ctx.vista(t, null, rif, r.getPreferenze())).toList();
        List<RichiestaEvento> ee = eventi.findByRichiestaIdOrderByNumeroDesc(r.getId());
        Map<UUID, String> nomi = persone.nomiCompleti(ee.stream().map(RichiestaEvento::getRegistratoDa).filter(Objects::nonNull).collect(Collectors.toSet()));
        List<Dto.Evento> storico = ee.stream().map(e -> new Dto.Evento(e.getId(), e.getTipo(), e.getRegistratoIl(),
            e.getRegistratoDa() == null ? null : new Dto.Persona(e.getRegistratoDa(), nomi.getOrDefault(e.getRegistratoDa(), "?")), e.getGiorno(), e.getCanale(), e.getNota(), e.isPerConto())).toList();
        List<Dto.Tutore> tutori = persone.tutoriDi(r.getPersonaId()).stream()
            .map(t -> new Dto.Tutore(t.personaId(), t.nome(), t.cognome(), t.relazione(), t.comunicazioni(), t.email(), t.telefono())).toList();
        Proposta corrente = k.proposte().getOrDefault(r.getId(), List.of()).stream().findFirst().orElse(null);
        boolean nuova = r.getTipo() == TipoRichiesta.NUOVA;
        GraduatoriaService.Calcolo calcolo = nuova ? k.calcoli().get(r.getCampagnaId() + "/" + r.getCorsoId()) : null;
        Dto.Categoria categoria = calcolo == null ? null : graduatoria.categoriaDi(calcolo, r);
        Dto.SeVerificato se = calcolo == null ? null : graduatoria.seVerificato(calcolo, r);
        Dto.StessoTurnoDi stesso = null;
        if (r.getStessoTurnoDi() != null) {
            Richiesta altra = richieste.findById(r.getStessoTurnoDi()).orElse(null);
            if (altra != null) stesso = new Dto.StessoTurnoDi(altra.getId(), persone.nomiCompleti(List.of(altra.getPersonaId())).getOrDefault(altra.getPersonaId(), "?"));
        }
        List<Dto.GruppoDichiarato> gruppi = clienti.appartenenzeDi(List.of(r.getPersonaId())).stream().filter(Clienti.AppartenenzaDi::dichiarabile)
            .map(a -> new Dto.GruppoDichiarato(a.appartenenzaId(), a.gruppoId(), a.nome(), a.verificata())).toList();
        List<Dto.TurnoBreve> esclusi = r.getTurniEsclusi().stream().map(turni::get).filter(Objects::nonNull).map(t -> ctx.vista(t, null, rif, r.getPreferenze())).toList();
        Richiesta versoR = r.getTipo() == TipoRichiesta.RICONFERMA ? richieste.findByDaRichiestaId(r.getId()).stream().findFirst().orElse(null) : null;
        UUID verso = versoR == null ? null : versoR.getId();
        Richiesta daR = r.getDaRichiestaId() == null ? null : richieste.findById(r.getDaRichiestaId()).orElse(null);
        return new Dto.Richiesta(b.id(), b.campagnaId(), b.campagna(), b.campagnaStato(), b.tipo(), b.stato(), b.personaId(), b.nome(), b.cognome(), b.eta(), b.daCorsoId(),
            b.daCorso(), b.corsoId(), b.corso(), b.esito(), b.volte(), b.turno(), b.scadeIl(), b.scadutaDaGiorni(), b.avvisataIl(), b.avvisataCome(), b.conEmail(),
            b.gruppo(), b.tardiva(), b.ultimoEvento(), tutori, preferenze, r.isStessoTurno(), pp.isEmpty() ? null : pp.getFirst(), pp, storico, r.getNota(),
            r.getIscrizioneId(), r.getAbbonamentoId(), r.getMotivoAnnullo(), azioni(u, c, r, corrente, k.oggi(), k.finestre().get(c.getId())),
            r.getCodice(), r.getArrivataIl(), r.getCanale(), r.isQualsiasiTurno(), categoria, b.posizione(),
            calcolo == null ? null : calcolo.esito().righe().size(), se, stesso, gruppi, esclusi, r.getDaRichiestaId(), verso,
            daR == null ? null : new Dto.RichiestaCollegata(daR.getId(), daR.getCodice()), versoR == null ? null : new Dto.RichiestaCollegata(versoR.getId(), versoR.getCodice()),
            b.acconto(), b.saltataIl(), b.aspettaFinoAl());
    }

    private Dto.PropostaDto propostaDto(Proposta p, Map<UUID, Contesto.TurnoPosti> turni, Iscrizioni.Turno rif, Richiesta r) {
        List<Dto.TurnoBreve> tt = p.getTurni().stream().map(turni::get).filter(Objects::nonNull)
            .sorted(Comparator.comparingInt((Contesto.TurnoPosti t) -> t.turno().giornoSettimana()).thenComparing(t -> t.turno().inizio()))
            .map(t -> ctx.vista(t, null, rif, r.getPreferenze())).toList();
        return new Dto.PropostaDto(p.getId(), p.getTipo(), p.getStato(), tt, p.getInviataIl(), p.getScadeIl(), p.getAvvisataIl(), p.getAvvisataCome());
    }

    /** Ciò che l'utente può fare adesso con la richiesta (i controlli veri sono nei servizi). */
    Dto.AzioniRichiesta azioni(Utente u, Campagna c, Richiesta r, Proposta corrente, LocalDate oggi, Contesto.Finestra f) {
        boolean iscr = ctx.puo(u, Permesso.ISCRIZIONI, c.getImpiantoId());
        boolean camp = ctx.puo(u, Permesso.CAMPAGNE, c.getImpiantoId());
        boolean aperta = c.getStato() == StatoCampagna.APERTA;
        StatoRichiesta s = r.getStato();
        boolean nuova = r.getTipo() == TipoRichiesta.NUOVA;
        boolean inCorso = iscr && aperta;
        boolean scadutaDaSegnare = inCorso && s == StatoRichiesta.PROPOSTA && corrente != null && corrente.getScadeIl() != null && corrente.getScadeIl().isBefore(oggi);
        boolean rispondi = inCorso && (s == StatoRichiesta.DA_PROPORRE || s == StatoRichiesta.PROPOSTA || s == StatoRichiesta.ACCETTATA || s == StatoRichiesta.SCADUTA
            || (nuova && s == StatoRichiesta.IN_GRADUATORIA));
        boolean entroChiusura = !Graduatoria.dopoChiusura(r.getArrivataIl(), c.getChiusuraPrecedenze());
        return new Dto.AzioniRichiesta(inCorso && s == StatoRichiesta.DA_PROPORRE, inCorso && (s == StatoRichiesta.DA_PROPORRE || s == StatoRichiesta.PROPOSTA),
            rispondi, inCorso && s == StatoRichiesta.ACCETTATA, inCorso && s == StatoRichiesta.SCADUTA, scadutaDaSegnare, inCorso && s == StatoRichiesta.DA_PROPORRE,
            iscr && c.getStato() != StatoCampagna.CHIUSA && s != StatoRichiesta.ISCRITTA && s != StatoRichiesta.ANNULLATA && !RinunciaService.serveRecesso(r), iscr && c.getStato() != StatoCampagna.CHIUSA,
            inCorso && nuova && s == StatoRichiesta.IN_GRADUATORIA,
            inCorso && nuova && (s == StatoRichiesta.IN_GRADUATORIA || s == StatoRichiesta.PROPOSTA || s == StatoRichiesta.SCADUTA),
            camp && c.getStato() != StatoCampagna.CHIUSA && nuova && s != StatoRichiesta.ANNULLATA && entroChiusura,
            inCorso && r.getTipo() == TipoRichiesta.RICONFERMA && s == StatoRichiesta.SCADUTA,
            iscr && nuova && s != StatoRichiesta.ANNULLATA,
            inCorso && RinunciaService.serveRecesso(r),
            inCorso && nuova && (s == StatoRichiesta.IN_GRADUATORIA || s == StatoRichiesta.SCADUTA),
            inCorso && nuova && s == StatoRichiesta.IN_GRADUATORIA);
    }
}
