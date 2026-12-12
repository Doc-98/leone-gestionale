package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import java.time.Clock;
import java.time.LocalDate;
import java.time.Period;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * La griglia di assegnazione (ADR 0026, §7a e 7b): per un corso, i turni con i posti della campagna e chi li occupa, le richieste in
 * ordine (prima le riconferme, poi la graduatoria) con gli avvisi; e le azioni che la fanno cambiare: le bozze di proposta e i posti
 * della campagna in un turno. Le posizioni e le categorie vengono dalla stessa graduatoria di {@code GET /graduatoria}; gli avvisi li
 * calcola la classe pura {@link AvvisiAssegnazione}. Ogni scrittura blocca la riga della campagna e i turni del corso, come le altre
 * azioni che occupano un posto, e risponde con la griglia riletta dopo il salvataggio.
 */
@Service
class AssegnazioneService {

    private final Contesto ctx;
    private final RichiesteCampagnaRepository richieste;
    private final PropostaRepository proposte;
    private final CampagnaTurnoRepository postiRepo;
    private final RichiesteCampagneService vista;
    private final GraduatoriaService graduatoria;
    private final CategorieCampagna categorie;
    private final Iscrizioni iscrizioni;
    private final Persone persone;
    private final Clock orologio;

    AssegnazioneService(Contesto ctx, RichiesteCampagnaRepository richieste, PropostaRepository proposte, CampagnaTurnoRepository postiRepo,
                        RichiesteCampagneService vista, GraduatoriaService graduatoria, CategorieCampagna categorie, Iscrizioni iscrizioni, Persone persone, Clock orologio) {
        this.ctx = ctx;
        this.richieste = richieste;
        this.proposte = proposte;
        this.postiRepo = postiRepo;
        this.vista = vista;
        this.graduatoria = graduatoria;
        this.categorie = categorie;
        this.iscrizioni = iscrizioni;
        this.persone = persone;
        this.orologio = orologio;
    }

    // ── Lettura ─────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    Dto.Assegnazione leggi(Utente u, UUID campagnaId, UUID corsoId) {
        Campagna c = ctx.campagna(campagnaId);
        ctx.leggere(u, c.getImpiantoId());
        if (corsoId == null || !c.getCorsi().contains(corsoId))
            throw new IllegalArgumentException("Non si può leggere la griglia: il corso non è tra quelli della campagna.\nScegli un corso della campagna: poi riprova.");
        return costruisci(u, c, corsoId);
    }

    /** Una richiesta della griglia con ciò che serve per vestirla. */
    private record Voce(Richiesta r, Sezione sezione, Proposta proposta, Integer posizione, Dto.Categoria categoria) {}

    private Dto.Assegnazione costruisci(Utente u, Campagna c, UUID corsoId) {
        Contesto.Finestra f = ctx.finestra(c);
        Iscrizioni.CorsoBreve corso = iscrizioni.corsi(List.of(corsoId)).stream().findFirst()
            .orElseThrow(() -> new NonTrovato("Non si trova il corso: forse è stato tolto.\nAggiorna la pagina: poi riprova."));
        boolean aperta = c.getStato() == StatoCampagna.APERTA;
        boolean modificabile = aperta && ctx.puo(u, it.leonexiii.gestionale.identita.Permesso.ISCRIZIONI, c.getImpiantoId());
        boolean postiModificabili = c.getStato() != StatoCampagna.CHIUSA && ctx.puo(u, it.leonexiii.gestionale.identita.Permesso.CAMPAGNE, c.getImpiantoId());

        // i turni e i posti: il limite della campagna è già dentro (Contesto)
        List<Contesto.TurnoPosti> turniPosti = ctx.turniDelCorso(c, corsoId, f);
        List<UUID> lezioni = turniPosti.stream().map(Contesto.TurnoPosti::lezioneId).toList();
        Set<UUID> conRiga = lezioni.isEmpty() ? Set.of() : postiRepo.deiTurni(c.getId(), lezioni).stream().map(CampagnaTurno::getLezioneId).collect(Collectors.toSet());
        Set<UUID> iscrittiDelCorso = new HashSet<>();
        turniPosti.forEach(t -> iscrittiDelCorso.addAll(t.turno().iscritti()));

        // le richieste: riconferme (per cognome e nome) e graduatoria (per posizione, la stessa di GET /graduatoria)
        GraduatoriaService.Calcolo k = graduatoria.calcola(c, f, corsoId);
        List<Richiesta> riconferme = richieste.riconfermeAttiveDelCorso(c.getId(), corsoId);
        Set<UUID> tutteLeRichieste = new HashSet<>();
        riconferme.forEach(r -> tutteLeRichieste.add(r.getId()));
        k.richieste().forEach(r -> tutteLeRichieste.add(r.getId()));
        Map<UUID, Proposta> occupante = new HashMap<>();
        if (!tutteLeRichieste.isEmpty())
            proposte.findByRichiestaIdInOrderByNumeroDesc(tutteLeRichieste).stream().filter(p -> p.getStato().occupa()).forEach(p -> occupante.putIfAbsent(p.getRichiestaId(), p));
        Map<UUID, Persone.PersonaScheda> schede = persone.schede(personeDi(riconferme, k.richieste()));

        List<Voce> voci = new ArrayList<>();
        List<Richiesta> perRiconferme = riconferme.stream().sorted(Comparator.comparing((Richiesta r) -> scheda(schede, r).cognome()).thenComparing(r -> scheda(schede, r).nome())).toList();
        for (Richiesta r : perRiconferme) voci.add(new Voce(r, Sezione.RICONFERME, propostaVisibile(r, occupante.get(r.getId())), null, null));
        Map<UUID, Richiesta> nuovePerId = k.richieste().stream().collect(Collectors.toMap(Richiesta::getId, r -> r));
        for (Graduatoria.Posizionata p : k.esito().righe()) {
            Richiesta r = nuovePerId.get(p.id());
            voci.add(new Voce(r, Sezione.GRADUATORIA, propostaVisibile(r, occupante.get(r.getId())), p.posizione(), graduatoria.categoriaDi(k, r)));
        }

        // i turni: continuano / proposte / bozze, ognuno una volta; gli occupanti sono chi ha una proposta della campagna sul turno
        Map<UUID, List<Object[]>> occupantiPerTurno = new HashMap<>();
        if (!lezioni.isEmpty()) for (Object[] o : proposte.occupantiDellaCampagna(c.getId(), lezioni)) occupantiPerTurno.computeIfAbsent((UUID) o[0], x -> new ArrayList<>()).add(o);
        Map<UUID, Richiesta> richiestePerId = new HashMap<>();
        voci.forEach(v -> richiestePerId.put(v.r().getId(), v.r()));
        Set<UUID> idsOccupanti = occupantiPerTurno.values().stream().flatMap(List::stream).map(o -> (UUID) o[1]).filter(id -> !richiestePerId.containsKey(id)).collect(Collectors.toSet());
        if (!idsOccupanti.isEmpty()) richieste.findAllById(idsOccupanti).forEach(r -> richiestePerId.put(r.getId(), r));
        Set<UUID> personeOccupanti = occupantiPerTurno.values().stream().flatMap(List::stream).map(o -> (UUID) o[2]).collect(Collectors.toSet());
        Map<UUID, Persone.PersonaScheda> schedeOccupanti = persone.schede(personeOccupanti);
        Map<UUID, Set<UUID>> altrePerTurno = ctx.altreCampagne(c, lezioni, f.dal(), f.al());
        List<Dto.TurnoAssegnazione> turni = new ArrayList<>();
        List<AvvisiAssegnazione.Turno> turniAvvisi = new ArrayList<>();
        for (Contesto.TurnoPosti t : turniPosti) {
            Set<UUID> conProposta = new HashSet<>(), conBozza = new HashSet<>();
            List<Dto.Occupante> occupanti = new ArrayList<>();
            for (Object[] o : occupantiPerTurno.getOrDefault(t.lezioneId(), List.of())) {
                UUID richiestaId = (UUID) o[1], personaId = (UUID) o[2];
                StatoProposta sp = StatoProposta.valueOf((String) o[3]);
                if (sp == StatoProposta.BOZZA) conBozza.add(personaId);
                else conProposta.add(personaId);
                Richiesta r = richiestePerId.get(richiestaId);
                Persone.PersonaScheda s = schedeOccupanti.get(personaId);
                Graduatoria.Posizionata pos = r != null && r.getTipo() == TipoRichiesta.NUOVA ? k.esito().di(richiestaId) : null;
                occupanti.add(new Dto.Occupante(richiestaId, personaId, s == null ? "?" : s.nome(), s == null ? "?" : s.cognome(), r == null ? null : r.getTipo(), sp,
                    pos == null ? null : pos.posizione()));
            }
            conBozza.removeAll(conProposta);
            occupanti.sort(Comparator.comparing(Dto.Occupante::cognome).thenComparing(Dto.Occupante::nome));
            PostiCampagna.Turno p = t.posti();
            // continuano = iscritti senza proposta né bozza di questa campagna; le proposte di altre campagne aperte vanno a parte
            Set<UUID> proprie = new HashSet<>(conProposta);
            proprie.addAll(conBozza);
            Set<UUID> continuanoSet = new HashSet<>(t.turno().iscritti());
            continuanoSet.removeAll(proprie);
            Set<UUID> altre = new HashSet<>(altrePerTurno.getOrDefault(t.lezioneId(), Set.of()));
            altre.removeAll(proprie);
            altre.removeAll(continuanoSet);
            int continuano = continuanoSet.size();
            int occupati = continuano + conProposta.size() + conBozza.size() + altre.size();
            Iscrizioni.Turno x = t.turno();
            turni.add(new Dto.TurnoAssegnazione(x.lezioneId(), x.giornoSettimana(), x.inizio(), x.fine(), p.postiTurno(), p.posti(), p.tenuti(), conRiga.contains(x.lezioneId()),
                continuano, conProposta.size(), conBozza.size(), altre.size(), occupati, p.posti() == null ? null : p.posti() - occupati, occupanti));
            turniAvvisi.add(new AvvisiAssegnazione.Turno(x.lezioneId(), x.giornoSettimana(), x.inizio(), x.fine(), p.posti(), p.occupanti()));
        }

        // gli avvisi: livello (età ed esito), fratelli, turni
        Map<UUID, UUID> livelli = iscrizioni.livelliSuccessivi(List.of(corsoId));
        Map<UUID, EsitoAtteso> esiti = esitiAttesi(c, f, corsoId, voci);
        Map<UUID, List<AvvisiAssegnazione.Fratello>> fratelli = c.isFratelliStessoTurno() ? fratelli(c, f, voci, schede) : Map.of();
        List<AvvisiAssegnazione.Riga> righeAvvisi = new ArrayList<>();
        for (Voce v : voci) {
            Richiesta r = v.r();
            Persone.PersonaScheda s = scheda(schede, r);
            Integer eta = s.dataNascita() == null ? null : Period.between(s.dataNascita(), f.dal()).getYears();
            Proposta p = v.proposta();
            boolean assegnabile = assegnabile(r) && modificabile;
            boolean daIscrivere = daIscrivere(r, p) && modificabile;
            EsitoAtteso e = esiti.get(r.getId());
            righeAvvisi.add(new AvvisiAssegnazione.Riga(r.getId(), r.getPersonaId(), s.nome(), s.cognome(), r.getTipo() == TipoRichiesta.RICONFERMA, r.getStato(), v.posizione(), eta,
                List.copyOf(r.getPreferenze()), r.isQualsiasiTurno(), Set.copyOf(r.getTurniEsclusi()), p == null ? Set.of() : Set.copyOf(p.getTurni()), p != null, r.getVolte(),
                r.getTipo() == TipoRichiesta.NUOVA && iscrittiDelCorso.contains(r.getPersonaId()),
                e == null ? null : e.corsoId(), e == null ? null : e.esito(), e == null ? null : e.corsoNome(), assegnabile || daIscrivere));
        }
        Map<UUID, AvvisiAssegnazione.Risultato> avvisi = AvvisiAssegnazione.calcola(new AvvisiAssegnazione.Dati(corsoId, corso.nome(), corso.etaDa(), corso.etaA(),
            c.isFratelliStessoTurno(), turniAvvisi, righeAvvisi, fratelli));

        Map<UUID, Boolean> conEmail = new HashMap<>();
        persone.destinatari(personeDi(riconferme, k.richieste())).forEach((id, d) -> conEmail.put(id, !d.isEmpty()));
        List<Dto.RigaAssegnazione> righe = new ArrayList<>();
        int bozze = 0, daInviare = 0, senzaPosto = 0;
        for (int i = 0; i < voci.size(); i++) {
            Voce v = voci.get(i);
            Richiesta r = v.r();
            Persone.PersonaScheda s = scheda(schede, r);
            Proposta p = v.proposta();
            AvvisiAssegnazione.Riga ra = righeAvvisi.get(i);
            AvvisiAssegnazione.Risultato av = avvisi.get(r.getId());
            boolean conBozza = p != null && p.getStato() == StatoProposta.BOZZA;
            boolean completa = conBozza && (r.getTipo() == TipoRichiesta.NUOVA ? r.getStato() == StatoRichiesta.IN_GRADUATORIA && p.getTurni().size() == r.getVolte()
                : r.getStato() == StatoRichiesta.DA_PROPORRE && (p.getTurni().isEmpty() || p.getTurni().size() == r.getVolte()));
            if (conBozza) bozze++;
            if (completa && aperta) daInviare++;
            if (v.sezione() == Sezione.GRADUATORIA && r.getStato() == StatoRichiesta.IN_GRADUATORIA && !conBozza && p == null) senzaPosto++;
            Map<UUID, List<Dto.Avviso>> perTurno = new LinkedHashMap<>();
            av.avvisiPerTurno().forEach((lez, aa) -> perTurno.put(lez, aa.stream().map(AssegnazioneService::avviso).toList()));
            righe.add(new Dto.RigaAssegnazione(r.getId(), v.sezione(), r.getTipo(), r.getStato(), r.getPersonaId(), s.nome(), s.cognome(), ra.eta(), v.posizione(), v.categoria(),
                r.getCodice(), r.getVolte(), List.copyOf(r.getPreferenze()), r.isQualsiasiTurno(), List.copyOf(r.getTurniEsclusi()), conEmail.getOrDefault(r.getPersonaId(), false),
                p == null ? null : new Dto.PropostaAssegnazione(p.getId(), p.getStato(), ordinati(p.getTurni(), turniPosti), p.getStato() == StatoProposta.BOZZA ? null : p.getScadeIl()),
                completa, ra.perTurno() && assegnabile(r), ra.perTurno() && daIscrivere(r, p), av.avvisi().stream().map(AssegnazioneService::avviso).toList(), perTurno));
        }

        Integer liberi = 0;
        int conPosto = 0;
        for (Dto.TurnoAssegnazione t : turni) {
            if (t.liberi() == null) liberi = null;
            else if (t.liberi() > 0 && liberi != null) liberi += t.liberi();
            if (t.liberi() == null || t.liberi() > 0) conPosto++;
        }
        Dto.RiepilogoAssegnazione riepilogo = new Dto.RiepilogoAssegnazione(liberi, conPosto, turni.size(), bozze, daInviare, senzaPosto);
        return new Dto.Assegnazione(c.getId(), corsoId, corso.nome(), corso.colore(), corso.etaDa(), corso.etaA(), c.getStato(), modificabile, postiModificabili,
            c.isFratelliStessoTurno(), riepilogo, turni, righe);
    }

    private static Dto.Avviso avviso(AvvisiAssegnazione.Avviso a) {
        return new Dto.Avviso(a.tipo(), a.testo(), a.lezioneId(), a.altraRichiestaId());
    }

    /** Si può assegnare: una nuova in graduatoria o una riconferma da proporre. */
    private static boolean assegnabile(Richiesta r) {
        return r.getTipo() == TipoRichiesta.NUOVA ? r.getStato() == StatoRichiesta.IN_GRADUATORIA : r.getStato() == StatoRichiesta.DA_PROPORRE;
    }

    /** Una riconferma accettata con meno turni delle volte: manca da iscrivere. */
    private static boolean daIscrivere(Richiesta r, Proposta p) {
        return r.getTipo() == TipoRichiesta.RICONFERMA && r.getStato() == StatoRichiesta.ACCETTATA && (p == null ? 0 : p.getTurni().size()) < r.getVolte();
    }

    /** La proposta che occupa, visibile nella riga: chi è già iscritta non ne ha più una che occupa (lo fa l'iscrizione). */
    private static Proposta propostaVisibile(Richiesta r, Proposta occupante) {
        return r.getStato() == StatoRichiesta.ISCRITTA ? null : occupante;
    }

    private static Set<UUID> personeDi(List<Richiesta> riconferme, List<Richiesta> nuove) {
        Set<UUID> out = new HashSet<>();
        riconferme.forEach(r -> out.add(r.getPersonaId()));
        nuove.forEach(r -> out.add(r.getPersonaId()));
        return out;
    }

    private static Persone.PersonaScheda scheda(Map<UUID, Persone.PersonaScheda> schede, Richiesta r) {
        Persone.PersonaScheda s = schede.get(r.getPersonaId());
        return s != null ? s : new Persone.PersonaScheda(r.getPersonaId(), "?", "?", null);
    }

    private static List<UUID> ordinati(Set<UUID> turni, List<Contesto.TurnoPosti> ordine) {
        List<UUID> out = ordine.stream().map(Contesto.TurnoPosti::lezioneId).filter(turni::contains).collect(Collectors.toCollection(ArrayList::new));
        turni.stream().filter(t -> !out.contains(t)).forEach(out::add);
        return out;
    }

    // ── Esito: dove porta ───────────────────────────────────────────────────

    /** Il corso a cui porta l'esito, con l'esito e il nome. */
    private record EsitoAtteso(UUID corsoId, String esito, String corsoNome) {}

    /**
     * Per ogni riga con un esito noto, il corso che l'esito indica: riconferma = l'esito usato («passa» = livello successivo del corso di
     * provenienza, «continua» = lo stesso); nuova = l'ultimo esito della persona nell'impianto, nella stagione precedente (o in quella
     * della campagna, se è di un periodo che non è il primo), con la stessa regola. Una query per gli esiti delle nuove, non una per riga.
     */
    private Map<UUID, EsitoAtteso> esitiAttesi(Campagna c, Contesto.Finestra f, UUID corsoId, List<Voce> voci) {
        Map<UUID, String[]> esitoDi = new HashMap<>(); // richiesta → {esito, corso di partenza}
        List<UUID> nuovePersone = voci.stream().filter(v -> v.r().getTipo() == TipoRichiesta.NUOVA).map(v -> v.r().getPersonaId()).distinct().toList();
        Map<UUID, Iscrizioni.EsitoDiPersona> perPersona = new HashMap<>();
        if (!nuovePersone.isEmpty()) {
            UUID stagione = categorie.stagionePrima(c, f);
            iscrizioni.esitiDellePersone(c.getImpiantoId(), stagione, nuovePersone).forEach(e -> perPersona.put(e.personaId(), e));
        }
        Set<UUID> partenze = new HashSet<>();
        Map<UUID, UUID> partenzaDi = new HashMap<>();
        Map<UUID, String> nomeEsito = new HashMap<>();
        for (Voce v : voci) {
            Richiesta r = v.r();
            if (r.getTipo() == TipoRichiesta.RICONFERMA) {
                if (r.getEsitoUsato() == null || r.getDaCorsoId() == null) continue;
                partenzaDi.put(r.getId(), r.getDaCorsoId());
                nomeEsito.put(r.getId(), r.getEsitoUsato());
            } else {
                Iscrizioni.EsitoDiPersona e = perPersona.get(r.getPersonaId());
                if (e == null) continue;
                partenzaDi.put(r.getId(), e.corsoId());
                nomeEsito.put(r.getId(), e.esito().name());
            }
            partenze.add(partenzaDi.get(r.getId()));
        }
        if (partenze.isEmpty()) return Map.of();
        Map<UUID, UUID> successivi = iscrizioni.livelliSuccessivi(partenze);
        Set<UUID> attesi = new HashSet<>();
        Map<UUID, UUID> attesoDi = new HashMap<>();
        partenzaDi.forEach((richiesta, da) -> {
            UUID atteso = "PASSA".equals(nomeEsito.get(richiesta)) ? successivi.get(da) : da;
            if (atteso != null) {
                attesoDi.put(richiesta, atteso);
                attesi.add(atteso);
            }
        });
        Map<UUID, String> nomi = iscrizioni.corsi(attesi).stream().collect(Collectors.toMap(Iscrizioni.CorsoBreve::id, Iscrizioni.CorsoBreve::nome));
        Map<UUID, EsitoAtteso> out = new HashMap<>();
        attesoDi.forEach((richiesta, atteso) -> out.put(richiesta, new EsitoAtteso(atteso, nomeEsito.get(richiesta), nomi.get(atteso))));
        return out;
    }

    // ── Fratelli ────────────────────────────────────────────────────────────

    /**
     * Per ogni persona delle righe, i suoi fratelli con i turni che hanno nelle date della campagna: le iscrizioni a turni dell'impianto e le
     * proposte (anche in bozza) di questa campagna. Poche query per tutte le righe.
     */
    private Map<UUID, List<AvvisiAssegnazione.Fratello>> fratelli(Campagna c, Contesto.Finestra f, List<Voce> voci, Map<UUID, Persone.PersonaScheda> schede) {
        Set<UUID> ids = voci.stream().map(v -> v.r().getPersonaId()).collect(Collectors.toSet());
        Map<UUID, Set<UUID>> fr = persone.fratelliDiTutti(ids);
        Set<UUID> tutti = fr.values().stream().flatMap(Set::stream).collect(Collectors.toSet());
        if (tutti.isEmpty()) return Map.of();
        Map<UUID, Map<UUID, AvvisiAssegnazione.TurnoFratello>> turniDi = new HashMap<>();
        for (Iscrizioni.TurnoDiPersona t : iscrizioni.turniDellePersone(c.getImpiantoId(), f.dal(), f.al(), tutti))
            turniDi.computeIfAbsent(t.personaId(), x -> new LinkedHashMap<>()).putIfAbsent(t.lezioneId(), new AvvisiAssegnazione.TurnoFratello(t.corso(), t.giornoSettimana(), t.inizio(), t.fine()));
        Map<UUID, Set<UUID>> lezioniProposte = new HashMap<>();
        for (Object[] o : proposte.turniChiTieneLaCampagna(c.getId()))
            if (o[2] != null && tutti.contains((UUID) o[1])) lezioniProposte.computeIfAbsent((UUID) o[1], x -> new LinkedHashSet<>()).add((UUID) o[2]);
        if (!lezioniProposte.isEmpty()) {
            Set<UUID> lezioni = lezioniProposte.values().stream().flatMap(Set::stream).collect(Collectors.toSet());
            List<Iscrizioni.Turno> dati = iscrizioni.turniPerId(lezioni, f.g());
            Map<UUID, String> nomiCorsi = iscrizioni.corsi(dati.stream().map(Iscrizioni.Turno::corsoId).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(Iscrizioni.CorsoBreve::id, Iscrizioni.CorsoBreve::nome));
            Map<UUID, Iscrizioni.Turno> perId = dati.stream().collect(Collectors.toMap(Iscrizioni.Turno::lezioneId, t -> t));
            lezioniProposte.forEach((persona, ll) -> ll.forEach(l -> {
                Iscrizioni.Turno t = perId.get(l);
                if (t != null)
                    turniDi.computeIfAbsent(persona, x -> new LinkedHashMap<>()).putIfAbsent(l, new AvvisiAssegnazione.TurnoFratello(nomiCorsi.getOrDefault(t.corsoId(), "?"), t.giornoSettimana(), t.inizio(), t.fine()));
            }));
        }
        Map<UUID, UUID> richiestaDi = new HashMap<>();
        richieste.diPersone(c.getId(), tutti).forEach(r -> richiestaDi.putIfAbsent(r.getPersonaId(), r.getId()));
        Map<UUID, Persone.PersonaScheda> nomi = persone.schede(tutti);
        Map<UUID, List<AvvisiAssegnazione.Fratello>> out = new HashMap<>();
        fr.forEach((persona, sorelle) -> out.put(persona, sorelle.stream().filter(turniDi::containsKey).sorted()
            .map(s -> {
                Persone.PersonaScheda n = nomi.get(s);
                return new AvvisiAssegnazione.Fratello(s, richiestaDi.get(s), n == null ? "?" : n.nome(), n == null ? "" : n.cognome(), List.copyOf(turniDi.get(s).values()));
            }).toList()));
        return out;
    }

    // ── Bozza ───────────────────────────────────────────────────────────────

    /** La richiesta, la campagna (bloccata) e le date: stessa cura di {@code AzioniService.apri}. */
    private record K(Campagna c, Richiesta r, Contesto.Finestra f) {}

    private K apri(Utente u, UUID richiestaId) {
        UUID campagnaId = richieste.campagnaDi(richiestaId).orElseThrow(() -> new NonTrovato("Non si trova la richiesta: forse è stata tolta.\nAggiorna la pagina: l'elenco è già cambiato."));
        Campagna c = ctx.bloccata(campagnaId);
        Richiesta r = vista.trova(richiestaId);
        ctx.richiediIscrizioni(u, c.getImpiantoId());
        ctx.richiediAperta(c);
        Contesto.Finestra f = ctx.finestra(c);
        // chi occupa un posto lo fa uno alla volta, come l'iscrizione dalla scheda: lock sui turni del corso
        ctx.bloccaCorso(r.getCorsoId(), f);
        return new K(c, r, f);
    }

    private Proposta bozzaDi(Richiesta r) {
        return proposte.findByRichiestaIdOrderByNumeroDesc(r.getId()).stream().filter(p -> p.getStato() == StatoProposta.BOZZA).findFirst().orElse(null);
    }

    /**
     * Crea o sostituisce i turni della bozza. Nuova in graduatoria: da 1 a {@code volte} turni, la richiesta resta in graduatoria. Riconferma
     * da proporre: da 0 a {@code volte} turni (nessuno = posto nel livello). Un turno senza posti serve il soprannumero esplicito; i turni
     * già nella bozza non si ricontrollano. Niente email, niente storico, nessuna scadenza.
     */
    @Transactional
    Dto.Assegnazione bozza(Utente u, UUID richiestaId, Dto.BozzaInput in) {
        K k = apri(u, richiestaId);
        Richiesta r = k.r();
        boolean nuova = r.getTipo() == TipoRichiesta.NUOVA;
        if (!assegnabile(r))
            throw new Conflitto("Non si può assegnare: la richiesta è " + (nuova ? r.getStato().testo() : r.getStato() == StatoRichiesta.DA_PROPORRE ? "da proporre" : r.getStato().testo() + " (una riconferma)") + ".\n"
                + (r.getStato() == StatoRichiesta.ACCETTATA && !nuova ? "Per una riconferma accettata usa «Conferma e iscrivi»." : "Si assegna una richiesta nuova in graduatoria o una riconferma da proporre: aggiorna la pagina se è cambiato."), "STATO_NON_VALIDO");
        if (in == null || in.turni() == null)
            throw new IllegalArgumentException("Non si può salvare la bozza: mancano i turni.\nScegli i turni da assegnare: poi salva di nuovo.");
        List<UUID> turni = in.turni();
        int minimo = nuova ? 1 : 0;
        if (turni.size() < minimo || turni.size() > r.getVolte())
            throw new IllegalArgumentException("Non si può salvare la bozza: i turni devono essere " + (nuova ? "da 1 a " : "da 0 a ") + r.getVolte() + " (le volte a settimana).\nScegli i turni giusti: poi salva di nuovo.");
        List<Contesto.TurnoPosti> validi = ctx.turniDelCorso(k.c(), r.getCorsoId(), k.f());
        Set<UUID> ammessi = validi.stream().map(Contesto.TurnoPosti::lezioneId).collect(Collectors.toSet());
        if (!ammessi.containsAll(turni) || new HashSet<>(turni).size() != turni.size() || turni.contains(null))
            throw new IllegalArgumentException("Non si possono scegliere questi turni: uno non è del corso, non vale nel periodo, o è ripetuto.\nScegli turni diversi tra quelli del corso.");
        Proposta bozza = bozzaDi(r);
        Set<UUID> giaNellaBozza = bozza == null ? Set.of() : bozza.getTurni();
        for (UUID l : turni)
            if (r.getTurniEsclusi().contains(l))
                throw new Conflitto("Non si può assegnare il turno " + etichetta(validi, l) + ": la famiglia lo ha già rifiutato.\nScegli un altro turno: oppure rimettilo tra le preferenze dalla modifica della richiesta.", "TURNO_ESCLUSO");
        boolean sopra = Boolean.TRUE.equals(in.soprannumero());
        Map<UUID, Contesto.TurnoPosti> perId = validi.stream().collect(Collectors.toMap(Contesto.TurnoPosti::lezioneId, t -> t));
        for (UUID l : turni) {
            if (giaNellaBozza.contains(l)) continue;
            Integer liberi = perId.get(l).posti().senza(r.getPersonaId()).liberi();
            if (!sopra && liberi != null && liberi < 1)
                throw new Conflitto("Non si può assegnare: il turno " + etichetta(validi, l) + " è al completo.\nScegli un altro turno: oppure conferma il soprannumero.", "TURNO_PIENO",
                    Map.of("lezioneId", l));
        }
        if (bozza == null) {
            List<Proposta> prima = proposte.findByRichiestaIdOrderByNumeroDesc(r.getId());
            bozza = new Proposta(r.getId(), prima.isEmpty() ? 1 : prima.getFirst().getNumero() + 1, nuova ? TipoProposta.NUOVA : TipoProposta.RICONFERMA, StatoProposta.BOZZA,
                new LinkedHashSet<>(turni), u.personaId(), orologio.instant());
            proposte.saveAndFlush(bozza);
        } else {
            bozza.turni(new LinkedHashSet<>(turni));
            proposte.flush();
        }
        return costruisci(u, k.c(), r.getCorsoId());
    }

    /** Toglie la bozza: di una nuova sparisce la riga; di una riconferma da proporre restano il posto nel livello e nessun turno. */
    @Transactional
    Dto.Assegnazione togliBozza(Utente u, UUID richiestaId) {
        K k = apri(u, richiestaId);
        Richiesta r = k.r();
        Proposta bozza = assegnabile(r) ? bozzaDi(r) : null;
        if (bozza == null)
            throw new Conflitto("Non si può togliere la bozza: la richiesta non ne ha una.\nControlla la griglia: aggiorna la pagina se è cambiata.", "STATO_NON_VALIDO");
        if (r.getTipo() == TipoRichiesta.NUOVA) {
            proposte.delete(bozza);
            proposte.flush();
        } else {
            bozza.turni(new LinkedHashSet<>());
            proposte.flush();
        }
        return costruisci(u, k.c(), r.getCorsoId());
    }

    private static String etichetta(List<Contesto.TurnoPosti> turni, UUID lezioneId) {
        return turni.stream().filter(t -> t.lezioneId().equals(lezioneId)).findFirst()
            .map(t -> AvvisiAssegnazione.etichetta(t.turno().giornoSettimana(), t.turno().inizio())).orElse("scelto");
    }

    // ── Posti della campagna in un turno ────────────────────────────────────

    /**
     * Cambia i posti che la campagna usa in un turno (i posti del turno meno questo limite sono i «tenuti per i passaggi»): da 0 ai posti del
     * turno, vuoto o uguale ai posti del turno = torna ai posti del turno. Sotto gli occupati serve la conferma esplicita; nessuno perde il posto.
     */
    @Transactional
    Dto.Assegnazione posti(Utente u, UUID campagnaId, UUID lezioneId, Dto.PostiTurnoInput in) {
        Campagna c = ctx.bloccata(campagnaId);
        ctx.richiediCampagne(u, c.getImpiantoId());
        if (c.getStato() == StatoCampagna.CHIUSA)
            throw new Conflitto("Non si possono cambiare i posti: la campagna «" + c.getNome() + "» è chiusa.\nUna campagna chiusa resta in sola lettura.", "CAMPAGNA_CHIUSA");
        if (in == null) throw new IllegalArgumentException("Non si possono cambiare i posti: manca il contenuto.\nRicarica la pagina: poi riprova.");
        Contesto.Finestra f = ctx.finestra(c);
        Iscrizioni.Turno t = iscrizioni.turniPerId(List.of(lezioneId), f.g()).stream().findFirst().orElse(null);
        Contesto.TurnoPosti turno = t == null || !c.getCorsi().contains(t.corsoId()) ? null
            : ctx.turniDelCorso(c, t.corsoId(), f).stream().filter(x -> x.lezioneId().equals(lezioneId)).findFirst().orElse(null);
        if (turno == null)
            throw new IllegalArgumentException("Non si possono cambiare i posti di questo turno: non è di un corso della campagna, o non vale nel periodo.\nScegli un turno del corso dalla griglia: poi riprova.");
        Integer posti = in.posti();
        if (posti != null && posti < 0)
            throw new IllegalArgumentException("Non si possono cambiare i posti: il numero è negativo.\nScrivi 0 o più posti: oppure lascia vuoto per usare i posti del turno.");
        Integer postiTurno = turno.posti().postiTurno();
        if (posti != null && postiTurno != null && posti > postiTurno)
            throw new IllegalArgumentException("Non si possono cambiare i posti: il turno ne ha " + postiTurno + " e la campagna non può averne di più.\nScrivi al massimo " + postiTurno + ": oppure lascia vuoto per usare i posti del turno.");
        int occupati = turno.posti().occupati(); // lo stesso conto della griglia: continuano + proposte + bozze + altre campagne
        if (posti != null && posti < occupati && !Boolean.TRUE.equals(in.confermaOltre()))
            throw new Conflitto("Sono già occupati " + occupati + " posti: portarli a " + posti + " metterebbe in soprannumero chi c'è già.\n"
                + "Conferma per portarli lo stesso a " + posti + " (nessuno perde il posto): oppure lascia i posti come sono.", "POSTI_SOTTO_OCCUPATI", Map.of("occupati", occupati));
        var riga = postiRepo.findById(new CampagnaTurno.Chiave(c.getId(), lezioneId)).orElse(null);
        if (posti == null || (postiTurno != null && posti.equals(postiTurno))) {
            if (riga != null) postiRepo.delete(riga);
        } else if (riga == null) postiRepo.save(new CampagnaTurno(c.getId(), lezioneId, posti, u.personaId(), orologio.instant()));
        else riga.cambia(posti, u.personaId(), orologio.instant());
        postiRepo.flush();
        return costruisci(u, c, t.corsoId());
    }
}
