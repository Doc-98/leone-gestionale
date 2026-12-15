package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.clienti.Clienti;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.notifiche.Posta;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import java.time.Clock;
import java.time.LocalDate;
import java.time.Period;
import java.util.ArrayList;
import java.util.Collection;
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
import org.springframework.transaction.support.TransactionTemplate;

/**
 * «Posti liberati» (fase 4, R1–R2): la coda delle richieste nuove in graduatoria che possono avere un posto adesso, la proposta di
 * scorrimento (con l'anteprima del testo) e «Passa alla prossima». Nessun posto è tenuto finché la proposta non parte: l'invio
 * ricontrolla tutto sotto il blocco della campagna e dei turni del corso.
 */
@Service
class ScorrimentoService {

    private final Contesto ctx;
    private final RichiesteCampagnaRepository richieste;
    private final PropostaRepository proposte;
    private final GraduatoriaService graduatoria;
    private final AssegnazioneService assegnazione;
    private final AzioniService azioni;
    private final Storico storico;
    private final Iscrizioni iscrizioni;
    private final Persone persone;
    private final Clienti clienti;
    private final Posta posta;
    private final ImpostazioniCampagneService impostazioni;
    private final Clock orologio;
    private final TransactionTemplate transazione;

    ScorrimentoService(Contesto ctx, RichiesteCampagnaRepository richieste, PropostaRepository proposte, GraduatoriaService graduatoria, AssegnazioneService assegnazione,
                       AzioniService azioni, Storico storico, Iscrizioni iscrizioni, Persone persone, Clienti clienti, Posta posta, ImpostazioniCampagneService impostazioni,
                       Clock orologio, TransactionTemplate transazione) {
        this.ctx = ctx;
        this.richieste = richieste;
        this.proposte = proposte;
        this.graduatoria = graduatoria;
        this.assegnazione = assegnazione;
        this.azioni = azioni;
        this.storico = storico;
        this.iscrizioni = iscrizioni;
        this.persone = persone;
        this.clienti = clienti;
        this.posta = posta;
        this.impostazioni = impostazioni;
        this.orologio = orologio;
        this.transazione = transazione;
    }

    // ── La coda ─────────────────────────────────────────────────────────────

    /** Una persona in coda, con la sua graduatoria e i turni del corso. */
    private record Voce(Richiesta r, Graduatoria.Posizionata pos, GraduatoriaService.Calcolo k, List<Contesto.TurnoPosti> turniConPosto) {
        boolean saltata() { return r.getSaltataIl() != null; }
    }

    /** La coda di un corso e i suoi turni: {@code turni} sono tutti quelli validi nel periodo. */
    private record CodaCorso(UUID corsoId, List<Contesto.TurnoPosti> turni, List<Voce> voci) {}

    private static boolean conPosto(Contesto.TurnoPosti t, UUID persona) {
        Integer liberi = t.posti().senza(persona).liberi();
        return liberi == null || liberi >= 1;
    }

    private CodaCorso codaDelCorso(Campagna c, Contesto.Finestra f, UUID corsoId) {
        List<Contesto.TurnoPosti> turni = ctx.turniDelCorso(c, corsoId, f);
        GraduatoriaService.Calcolo k = graduatoria.calcola(c, f, corsoId);
        Map<UUID, Richiesta> perId = k.richieste().stream().collect(Collectors.toMap(Richiesta::getId, r -> r));
        Set<UUID> occupano = new HashSet<>();
        if (!perId.isEmpty())
            proposte.findByRichiestaIdInOrderByNumeroDesc(perId.keySet()).stream().filter(p -> p.getStato().occupa()).forEach(p -> occupano.add(p.getRichiestaId()));
        List<Voce> voci = new ArrayList<>();
        for (Graduatoria.Posizionata p : k.esito().righe()) {
            Richiesta r = perId.get(p.id());
            if (r == null || r.getStato() != StatoRichiesta.IN_GRADUATORIA || occupano.contains(r.getId())) continue;
            List<Contesto.TurnoPosti> ok = turni.stream().filter(t -> !r.getTurniEsclusi().contains(t.lezioneId())).filter(t -> conPosto(t, r.getPersonaId())).toList();
            if (ok.isEmpty()) continue;
            voci.add(new Voce(r, p, k, ok));
        }
        return new CodaCorso(corsoId, turni, voci);
    }

    /** I corsi della campagna nell'ordine della pagina (per nome). */
    private List<Iscrizioni.CorsoBreve> corsiOrdinati(Campagna c) {
        return iscrizioni.corsi(c.getCorsi()).stream().sorted(Comparator.comparing(Iscrizioni.CorsoBreve::nome)).toList();
    }

    /** La coda intera: corso per corso (non saltate), poi tutte le saltate dalla più vecchia. */
    private List<Voce> coda(List<CodaCorso> perCorso) {
        List<Voce> normali = new ArrayList<>(), saltate = new ArrayList<>();
        for (CodaCorso cc : perCorso)
            for (Voce v : cc.voci()) (v.saltata() ? saltate : normali).add(v);
        saltate.sort(Comparator.comparing((Voce v) -> v.r().getSaltataIl()));
        List<Voce> tutte = new ArrayList<>(normali);
        tutte.addAll(saltate);
        return tutte;
    }

    /** C'è qualcuno in coda (per il pulsante «Posti liberati» della pagina della campagna). */
    boolean qualcunoInCoda(Campagna c, Contesto.Finestra f) {
        for (UUID corso : c.getCorsi())
            if (!codaDelCorso(c, f, corso).voci().isEmpty()) return true;
        return false;
    }

    @Transactional(readOnly = true)
    Dto.Scorrimento leggi(Utente u, UUID campagnaId, UUID corsoFiltro, UUID richiestaId) {
        Campagna c = ctx.campagna(campagnaId);
        ctx.leggere(u, c.getImpiantoId());
        if (corsoFiltro != null && !c.getCorsi().contains(corsoFiltro))
            throw new IllegalArgumentException("Non si può leggere la coda: il corso non è tra quelli della campagna.\nScegli un corso della campagna: poi riprova.");
        Contesto.Finestra f = ctx.finestra(c);
        List<Iscrizioni.CorsoBreve> corsi = corsiOrdinati(c);
        Map<UUID, CodaCorso> perCorso = new LinkedHashMap<>();
        for (Iscrizioni.CorsoBreve cb : corsi) perCorso.put(cb.id(), codaDelCorso(c, f, cb.id()));
        List<Dto.CorsoScorrimento> elencoCorsi = new ArrayList<>();
        for (Iscrizioni.CorsoBreve cb : corsi) {
            CodaCorso cc = perCorso.get(cb.id());
            elencoCorsi.add(new Dto.CorsoScorrimento(cb.id(), cb.nome(), cb.colore(), cc.voci().size(), liberiDi(cc.turni())));
        }
        List<CodaCorso> filtrati = perCorso.values().stream().filter(cc -> corsoFiltro == null || cc.corsoId().equals(corsoFiltro)).toList();
        List<Voce> coda = coda(filtrati);
        boolean modificabile = c.getStato() == StatoCampagna.APERTA && ctx.puo(u, it.leonexiii.gestionale.identita.Permesso.ISCRIZIONI, c.getImpiantoId());
        Voce corrente = coda.stream().filter(v -> v.r().getId().equals(richiestaId)).findFirst().orElse(coda.isEmpty() ? null : coda.getFirst());
        List<Dto.RigaCoda> poi = new ArrayList<>();
        Set<UUID> personeIds = coda.stream().map(v -> v.r().getPersonaId()).collect(Collectors.toSet());
        Map<UUID, Persone.PersonaScheda> schede = persone.schede(personeIds);
        Map<UUID, Iscrizioni.CorsoBreve> nomiCorsi = corsi.stream().collect(Collectors.toMap(Iscrizioni.CorsoBreve::id, x -> x));
        for (Voce v : coda) {
            if (v == corrente) continue;
            Persone.PersonaScheda p = schede.get(v.r().getPersonaId());
            Contesto.TurnoPosti prima = primaSceltaConPosto(v);
            Iscrizioni.CorsoBreve cb = nomiCorsi.get(v.r().getCorsoId());
            poi.add(new Dto.RigaCoda(v.r().getId(), v.r().getPersonaId(), p == null ? "?" : p.nome(), p == null ? "?" : p.cognome(), v.pos().posizione() == null ? 0 : v.pos().posizione(),
                v.r().getCorsoId(), cb == null ? "?" : cb.nome(), cb == null ? null : cb.colore(), prima == null ? null : turnoCoda(prima.turno()),
                !scelteSenzaPosto(v, perCorso.get(v.r().getCorsoId()).turni()).isEmpty(), v.saltata(), v.r().getSaltataIl()));
        }
        // chi aspetta una risposta nei corsi filtrati
        List<Richiesta> delFiltro = richieste.findByCampagnaId(c.getId()).stream().filter(r -> corsoFiltro == null || r.getCorsoId().equals(corsoFiltro)).toList();
        Map<UUID, List<Proposta>> pp = new HashMap<>();
        if (!delFiltro.isEmpty())
            proposte.findByRichiestaIdInOrderByNumeroDesc(delFiltro.stream().map(Richiesta::getId).toList()).forEach(p -> pp.computeIfAbsent(p.getRichiestaId(), x -> new ArrayList<>()).add(p));
        int aperte = 0, oggiScade = 0;
        for (List<Proposta> l : pp.values()) {
            Proposta ultima = l.getFirst();
            if (ultima.getStato() != StatoProposta.APERTA) continue;
            aperte++;
            if (ultima.getScadeIl() != null && ultima.getScadeIl().equals(f.oggi())) oggiScade++;
        }
        // turni con posto che nessuno in coda ha scelto
        List<Dto.PostoSenzaCandidati> senza = new ArrayList<>();
        for (CodaCorso cc : filtrati) {
            Iscrizioni.CorsoBreve cb = nomiCorsi.get(cc.corsoId());
            boolean qualsiasi = cc.voci().stream().anyMatch(v -> v.r().isQualsiasiTurno());
            Set<UUID> scelti = cc.voci().stream().flatMap(v -> v.r().getPreferenze().stream()).collect(Collectors.toSet());
            for (Contesto.TurnoPosti t : cc.turni()) {
                Integer liberi = t.posti().liberi();
                if (liberi != null && liberi < 1) continue;
                if (qualsiasi || scelti.contains(t.lezioneId())) continue;
                Iscrizioni.Turno x = t.turno();
                senza.add(new Dto.PostoSenzaCandidati(x.lezioneId(), cc.corsoId(), cb == null ? "?" : cb.nome(), x.giornoSettimana(), x.inizio(), x.fine(), liberi));
            }
        }
        Dto.PersonaScorrimento dtoCorrente = corrente == null ? null : persona(u, c, f, corrente, perCorso.get(corrente.r().getCorsoId()), modificabile, nomiCorsi.get(corrente.r().getCorsoId()));
        return new Dto.Scorrimento(c.getId(), corsoFiltro, c.getStato(), modificabile, coda.size(), elencoCorsi, dtoCorrente, poi, new Dto.Aspettano(aperte, oggiScade), senza);
    }

    /** I posti liberi del corso, senza contare nessuno in particolare; null se un turno non ha limite. */
    private static Integer liberiDi(List<Contesto.TurnoPosti> turni) {
        int somma = 0;
        for (Contesto.TurnoPosti t : turni) {
            Integer l = t.posti().liberi();
            if (l == null) return null;
            if (l > 0) somma += l;
        }
        return somma;
    }

    private static Dto.TurnoCoda turnoCoda(Iscrizioni.Turno t) {
        return new Dto.TurnoCoda(t.lezioneId(), t.giornoSettimana(), t.inizio(), t.fine());
    }

    private static List<Contesto.TurnoPosti> scelteSenzaPosto(Voce v, List<Contesto.TurnoPosti> turniDelCorso) {
        Map<UUID, Contesto.TurnoPosti> perId = turniDelCorso.stream().collect(Collectors.toMap(Contesto.TurnoPosti::lezioneId, t -> t));
        return v.r().getPreferenze().stream().filter(l -> !v.r().getTurniEsclusi().contains(l)).map(perId::get).filter(Objects::nonNull)
            .filter(t -> !conPosto(t, v.r().getPersonaId())).toList();
    }

    private static Contesto.TurnoPosti primaSceltaConPosto(Voce v) {
        Map<UUID, Contesto.TurnoPosti> conPosto = v.turniConPosto().stream().collect(Collectors.toMap(Contesto.TurnoPosti::lezioneId, t -> t));
        for (UUID l : v.r().getPreferenze()) {
            Contesto.TurnoPosti t = conPosto.get(l);
            if (t != null) return t;
        }
        if (v.r().isQualsiasiTurno() || v.r().getPreferenze().isEmpty()) return ordinati(v.turniConPosto()).stream().findFirst().orElse(null);
        return null;
    }

    private static List<Contesto.TurnoPosti> ordinati(Collection<Contesto.TurnoPosti> turni) {
        return turni.stream().sorted(Comparator.comparingInt((Contesto.TurnoPosti t) -> t.turno().giornoSettimana()).thenComparing(t -> t.turno().inizio())).toList();
    }

    private Dto.PersonaScorrimento persona(Utente u, Campagna c, Contesto.Finestra f, Voce v, CodaCorso cc, boolean modificabile, Iscrizioni.CorsoBreve corso) {
        Richiesta r = v.r();
        Persone.PersonaScheda p = persone.schede(List.of(r.getPersonaId())).get(r.getPersonaId());
        Dto.Categoria categoria = graduatoria.categoriaDi(v.k(), r);
        // gli avvisi della griglia, per i turni di questa persona (solo con «Iscrizioni» e campagna aperta, come nella griglia)
        Map<UUID, List<Dto.Avviso>> perTurno = Map.of();
        List<Dto.Avviso> dellaRiga = List.of();
        if (modificabile) {
            Dto.Assegnazione g = assegnazione.costruisci(u, c, r.getCorsoId());
            Dto.RigaAssegnazione riga = g.richieste().stream().filter(x -> x.richiestaId().equals(r.getId())).findFirst().orElse(null);
            if (riga != null) {
                perTurno = riga.avvisiPerTurno();
                dellaRiga = riga.avvisi();
            }
        }
        boolean fratelli = c.isFratelliStessoTurno();
        boolean rigaConFratelli = fratelli && (dellaRiga.stream().anyMatch(a -> a.tipo() == TipoAvviso.FRATELLI_ORARI)
            || perTurno.values().stream().flatMap(List::stream).anyMatch(a -> a.tipo() == TipoAvviso.FRATELLI_ORARI));
        List<Dto.TurnoScorrimento> turni = new ArrayList<>();
        for (Contesto.TurnoPosti t : v.turniConPosto()) {
            int pref = r.getPreferenze().indexOf(t.lezioneId());
            boolean scelto = pref >= 0 || r.isQualsiasiTurno();
            List<Dto.Avviso> tutti = new ArrayList<>(perTurno.getOrDefault(t.lezioneId(), List.of()));
            for (Dto.Avviso a : dellaRiga) if (tutti.stream().noneMatch(x -> x.tipo() == a.tipo() && Objects.equals(x.testo(), a.testo()))) tutti.add(a);
            boolean stessoOrario = rigaConFratelli && tutti.stream().noneMatch(a -> a.tipo() == TipoAvviso.FRATELLI_ORARI);
            Iscrizioni.Turno x = t.turno();
            turni.add(new Dto.TurnoScorrimento(x.lezioneId(), x.giornoSettimana(), x.inizio(), x.fine(), t.posti().senza(r.getPersonaId()).posti(), t.posti().senza(r.getPersonaId()).liberi(),
                pref < 0 ? null : pref + 1, scelto, stessoOrario, tutti));
        }
        // scelti per preferenza, poi gli altri per giorno e ora
        turni.sort(Comparator.comparing((Dto.TurnoScorrimento t) -> t.preferenza() == null ? 1 : 0).thenComparing(t -> t.preferenza() == null ? 0 : t.preferenza())
            .thenComparingInt(Dto.TurnoScorrimento::giornoSettimana).thenComparing(Dto.TurnoScorrimento::inizio));
        List<Dto.TurnoCoda> piene = scelteSenzaPosto(v, cc.turni()).stream().map(t -> turnoCoda(t.turno())).toList();
        Dto.GruppoRichiesta gruppo = null;
        Clienti.Vantaggi vant = clienti.vantaggi(r.getPersonaId(), f.oggi());
        int durata = c.getDurataScorrimento();
        if (vant != null && vant.giorniPerRispondere() != null && vant.giorniPerRispondere() > durata) {
            durata = vant.giorniPerRispondere();
            gruppo = new Dto.GruppoRichiesta(vant.gruppo(), vant.giorniPerRispondere());
        }
        List<Dto.DestinatarioScorrimento> dest = destinatari(r.getPersonaId(), p);
        Integer eta = p == null || p.dataNascita() == null ? null : Period.between(p.dataNascita(), f.g()).getYears();
        return new Dto.PersonaScorrimento(r.getId(), r.getPersonaId(), p == null ? "?" : p.nome(), p == null ? "?" : p.cognome(), eta, r.getCodice(),
            v.pos().posizione() == null ? 0 : v.pos().posizione(), categoria, r.getCorsoId(), corso == null ? "?" : corso.nome(), corso == null ? null : corso.colore(), r.getVolte(),
            r.isQualsiasiTurno(), v.saltata(), r.getSaltataIl(), turni, piene, dest, !dest.isEmpty(), durata, f.oggi().plusDays(durata), gruppo);
    }

    /** Chi riceve la proposta: i tutori che ricevono le comunicazioni (con email), altrimenti la persona stessa. */
    private List<Dto.DestinatarioScorrimento> destinatari(UUID personaId, Persone.PersonaScheda p) {
        List<Dto.DestinatarioScorrimento> out = new ArrayList<>();
        for (var t : persone.tutoriDi(personaId))
            if (Boolean.TRUE.equals(t.comunicazioni()) && t.email() != null && !t.email().isBlank())
                out.add(new Dto.DestinatarioScorrimento(t.personaId(), (t.nome() + " " + t.cognome()).strip(), t.relazione(), t.email()));
        if (!out.isEmpty()) return out;
        List<String> sua = persone.destinatari(List.of(personaId)).getOrDefault(personaId, List.of());
        if (!sua.isEmpty()) out.add(new Dto.DestinatarioScorrimento(personaId, p == null ? "?" : p.nomeCompleto(), null, sua.getFirst()));
        return out;
    }

    // ── Anteprima e invio ───────────────────────────────────────────────────

    /** Ciò che serve a controllare e comporre una proposta di scorrimento. */
    private record Piano(AzioniService.K k, List<UUID> turni, boolean nonScelto, String motivo, String nota, LocalDate scade, boolean email, boolean testoSuo,
                         Persone.PersonaScheda persona, List<String> emailA, Map<UUID, Contesto.TurnoPosti> perId) {}

    private Piano piano(Utente u, AzioniService.K k, Dto.AnteprimaScorrimentoInput in, Dto.ProponiScorrimento invio) {
        Richiesta r = k.r();
        if (r.getTipo() != TipoRichiesta.NUOVA || r.getStato() != StatoRichiesta.IN_GRADUATORIA)
            throw new Conflitto("Non si può proporre un posto: la richiesta è " + (r.getTipo() == TipoRichiesta.NUOVA ? r.getStato().testo() : "una riconferma") + ".\n"
                + "Lo scorrimento riguarda solo le richieste nuove in graduatoria: aggiorna la pagina se è cambiato.", "STATO_NON_VALIDO");
        List<UUID> turni = (invio != null ? invio.turni() : in == null ? null : in.turni()) == null ? List.of() : (invio != null ? invio.turni() : in.turni());
        if (turni.size() != r.getVolte() || new HashSet<>(turni).size() != turni.size())
            throw new IllegalArgumentException("Non si può proporre il posto: i turni devono essere " + r.getVolte() + (r.getVolte() == 1 ? " (una volta a settimana)" : " (le volte a settimana)") + ", tutti diversi.\nScegli i turni giusti: poi riprova.");
        List<Contesto.TurnoPosti> validi = ctx.turniDelCorso(k.c(), r.getCorsoId(), k.f());
        AzioniService.validaTurni(turni, validi);
        Map<UUID, Contesto.TurnoPosti> perId = validi.stream().collect(Collectors.toMap(Contesto.TurnoPosti::lezioneId, t -> t));
        for (UUID l : turni)
            if (r.getTurniEsclusi().contains(l))
                throw new Conflitto("Non si può proporre il turno " + AzioniService.descrizione(perId.get(l)) + ": la famiglia lo ha già rifiutato.\nScegli un altro turno: oppure rimettilo tra le preferenze dalla modifica della richiesta.", "TURNO_ESCLUSO", Map.of("lezioneId", l));
        boolean sopra = invio != null && Boolean.TRUE.equals(invio.soprannumero());
        for (UUID l : turni) {
            Integer liberi = perId.get(l).posti().senza(r.getPersonaId()).liberi();
            if (!sopra && liberi != null && liberi < 1)
                throw new Conflitto("Non si può proporre: il turno " + AzioniService.descrizione(perId.get(l)) + " è al completo.\nScegli un altro turno: oppure conferma il soprannumero.", "TURNO_PIENO", Map.of("lezioneId", l));
        }
        boolean nonScelto = !r.isQualsiasiTurno() && turni.stream().anyMatch(l -> !r.getPreferenze().contains(l));
        String motivoGrezzo = invio != null ? invio.motivo() : in == null ? null : in.motivo();
        String motivo = motivoGrezzo == null || motivoGrezzo.isBlank() ? null : motivoGrezzo.strip();
        if (motivo != null && motivo.length() > 300) throw new IllegalArgumentException("Il motivo è troppo lungo: al massimo 300 caratteri.\nAccorcialo: poi riprova.");
        if (invio != null) {
            if (nonScelto && motivo == null)
                throw new IllegalArgumentException("Non si può proporre questo turno: la famiglia non lo aveva scelto e manca il perché.\nScrivi il motivo (arriva alla famiglia nel messaggio): poi invia di nuovo.");
            if (!nonScelto && motivo != null)
                throw new IllegalArgumentException("Non serve il motivo: tutti i turni sono tra quelli scelti dalla famiglia.\nTogli il motivo: poi invia di nuovo.");
        }
        LocalDate oggi = k.f().oggi();
        LocalDate chiesta = invio != null ? invio.scadeIl() : in == null ? null : in.scadeIl();
        if (chiesta != null && chiesta.isBefore(oggi))
            throw new IllegalArgumentException("Non si può proporre il posto: la scadenza è già passata.\nScegli una scadenza da oggi in poi: poi riprova.");
        LocalDate scade = chiesta != null ? chiesta : scadenzaDiBase(k.c(), r, oggi);
        boolean email = invio == null || "EMAIL".equals(invio.modo());
        boolean testoSuo = invio != null && (invio.oggetto() != null || invio.testo() != null);
        if (invio != null) {
            if (!email && !"A_VOCE".equals(invio.modo()))
                throw new IllegalArgumentException("Non si può proporre il posto: manca il modo.\nScegli «email» oppure «a voce»: poi riprova.");
            if (email && testoSuo && (invio.oggetto() == null || invio.oggetto().isBlank() || invio.testo() == null || invio.testo().isBlank()))
                throw new IllegalArgumentException("Non si può inviare l'email: l'oggetto o il testo è vuoto.\nScrivili entrambi: oppure lasciali vuoti entrambi per usare il testo di partenza.");
            if (!email) {
                if (invio.canale() != Canale.TELEFONO && invio.canale() != Canale.SPORTELLO)
                    throw new IllegalArgumentException("Non si può registrare l'avviso a voce: manca il canale.\nScegli «telefono» o «sportello»: poi riprova.");
                AzioniService.giornoValido(invio.giorno(), oggi);
            }
        }
        String nota = AzioniService.nota(invio == null ? null : invio.nota());
        Persone.PersonaScheda persona = persone.schede(List.of(r.getPersonaId())).get(r.getPersonaId());
        List<String> emailA = persone.destinatari(List.of(r.getPersonaId())).getOrDefault(r.getPersonaId(), List.of());
        return new Piano(k, turni, nonScelto, motivo, nota, scade, email, testoSuo, persona, emailA, perId);
    }

    /** Oggi più la durata dello scorrimento, allungata dai «giorni per rispondere» del gruppo (vale il più lungo). */
    private LocalDate scadenzaDiBase(Campagna c, Richiesta r, LocalDate oggi) {
        Integer gruppo = clienti.vantaggi(r.getPersonaId(), oggi).giorniPerRispondere();
        int durata = c.getDurataScorrimento();
        return oggi.plusDays(gruppo != null && gruppo > durata ? gruppo : durata);
    }

    /** Il testo, già con i segnaposto, per una proposta (non salvata) di questi turni. */
    private String[] testi(Piano p, String oggetto, String testo) {
        Richiesta r = p.k().r();
        ImpostazioniCampagne imp = impostazioni.riga();
        String[] modello = p.testoSuo() ? new String[] {oggetto, testo} : p.nonScelto() ? imp.scorrimentoNonScelto() : imp.scorrimento();
        Proposta finta = new Proposta(r.getId(), 0, TipoProposta.SCORRIMENTO, StatoProposta.BOZZA, new LinkedHashSet<>(p.turni()), null, orologio.instant());
        Iscrizioni.CorsoBreve corso = iscrizioni.corsi(List.of(r.getCorsoId())).stream().findFirst().orElse(null);
        return new String[] {
            azioni.segnaposto(modello[0], p.persona(), corso, finta, p.scade(), ctx, r.getCodice(), p.motivo()),
            azioni.segnaposto(modello[1], p.persona(), corso, finta, p.scade(), ctx, r.getCodice(), p.motivo())};
    }

    @Transactional(readOnly = true)
    Dto.AnteprimaScorrimento anteprima(Utente u, UUID richiestaId, Dto.AnteprimaScorrimentoInput in) {
        UUID campagnaId = richieste.campagnaDi(richiestaId).orElseThrow(() -> new it.leonexiii.gestionale.condiviso.NonTrovato("Non si trova la richiesta: forse è stata tolta.\nAggiorna la pagina: l'elenco è già cambiato."));
        Campagna c = ctx.campagna(campagnaId);
        Richiesta r = richieste.findById(richiestaId).orElseThrow();
        ctx.richiediIscrizioni(u, c.getImpiantoId());
        ctx.richiediAperta(c);
        if (in == null) throw new IllegalArgumentException("Non si può preparare l'anteprima: manca il contenuto.\nRicarica la pagina: poi riprova.");
        Piano p = piano(u, new AzioniService.K(c, r, ctx.finestra(c)), in, null);
        String[] t = testi(p, null, null);
        // la prossima della coda dopo questa persona
        Contesto.Finestra f = p.k().f();
        List<CodaCorso> perCorso = new ArrayList<>();
        for (Iscrizioni.CorsoBreve cb : corsiOrdinati(c)) perCorso.add(codaDelCorso(c, f, cb.id()));
        List<Voce> coda = coda(perCorso);
        Dto.ChiPoi poi = null;
        for (int i = 0; i < coda.size(); i++)
            if (coda.get(i).r().getId().equals(richiestaId) && i + 1 < coda.size()) {
                Voce n = coda.get(i + 1);
                Persone.PersonaScheda ps = persone.schede(List.of(n.r().getPersonaId())).get(n.r().getPersonaId());
                poi = new Dto.ChiPoi(n.r().getId(), ps == null ? "?" : ps.nomeCompleto(), n.pos().posizione() == null ? 0 : n.pos().posizione());
            }
        return new Dto.AnteprimaScorrimento(t[0], t[1], p.nonScelto(), p.nonScelto(), p.scade(), p.emailA(), poi);
    }

    private record Preparata(AzioniService.DaInviare email, LocalDate scade, String modo, String nome, List<String> destinatari) {}

    Dto.EsitoScorrimento proponi(Utente u, UUID richiestaId, Dto.ProponiScorrimento in) {
        Preparata fase = transazione.execute(st -> prepara(u, richiestaId, in));
        String esito = null;
        if (fase.email() != null) {
            AzioniService.DaInviare d = fase.email();
            Posta.Esito e = posta.invia(d.personaId(), d.destinatari(), d.oggetto(), d.testo(), u.personaId());
            if (e.stato() == Posta.Stato.INVIATA) esito = "INVIATA";
            else if (e.stato() == Posta.Stato.NON_INVIATA) esito = "NON_INVIATA";
            else {
                esito = "NON_PARTITA";
                transazione.executeWithoutResult(st -> storico.scrivi(d.richiestaId(), TipoEvento.NOTA, u, null, Canale.EMAIL,
                    "L'email non è partita: avvisa la famiglia a voce o per telefono.", false));
            }
        }
        return new Dto.EsitoScorrimento(richiestaId, fase.nome(), fase.scade(), fase.modo(), esito, fase.destinatari());
    }

    private Preparata prepara(Utente u, UUID richiestaId, Dto.ProponiScorrimento in) {
        AzioniService.K k = azioni.apri(u, richiestaId, false);
        if (in == null) throw new IllegalArgumentException("Non si può proporre il posto: manca il contenuto.\nRicarica la pagina: poi riprova.");
        Richiesta r = k.r();
        Piano p = piano(u, k, null, in);
        LocalDate oggi = k.f().oggi();
        if (p.email() && p.emailA().isEmpty())
            throw new Conflitto("Non si può inviare l'email: " + p.persona().nomeCompleto() + " non ha un indirizzo email.\nAvvisa la famiglia a voce o per telefono: poi scegli «a voce».", "SENZA_EMAIL");
        List<Proposta> prima = proposte.findByRichiestaIdOrderByNumeroDesc(r.getId());
        azioni.togliBozzaDiNuova(r); // la bozza della griglia, se c'era, cede il posto alla proposta
        Proposta prop = new Proposta(r.getId(), prima.isEmpty() ? 1 : prima.getFirst().getNumero() + 1, TipoProposta.SCORRIMENTO, StatoProposta.BOZZA,
            new LinkedHashSet<>(p.turni()), u.personaId(), orologio.instant());
        prop.apri(p.scade(), orologio.instant());
        proposte.saveAndFlush(prop);
        r.passaA(StatoRichiesta.PROPOSTA, "proporre il posto");
        String notaStorico = (p.motivo() == null ? "" : "Turno non scelto: " + p.motivo()) + (p.nota() == null ? "" : (p.motivo() == null ? "" : " · ") + p.nota());
        if (notaStorico.length() > 600) notaStorico = notaStorico.substring(0, 600);
        if (notaStorico.isEmpty()) notaStorico = null;
        AzioniService.DaInviare daInviare = null;
        if (p.email()) {
            String[] t = testi(p, in.oggetto(), in.testo());
            daInviare = new AzioniService.DaInviare(r.getId(), r.getPersonaId(), String.join(", ", p.emailA()), t[0], t[1], p.persona().nomeCompleto());
            storico.scrivi(r.getId(), TipoEvento.INVIATA, u, oggi, Canale.EMAIL, notaStorico, false);
        } else {
            prop.avvisata(orologio.instant(), "A_VOCE");
            storico.scrivi(r.getId(), TipoEvento.AVVISATA, u, in.giorno() != null ? in.giorno() : oggi, in.canale(), notaStorico, false);
        }
        richieste.flush();
        proposte.flush();
        return new Preparata(daInviare, p.scade(), p.email() ? "EMAIL" : "A_VOCE", p.persona().nomeCompleto(), p.emailA());
    }

    // ── Passa alla prossima ─────────────────────────────────────────────────

    @Transactional
    void salta(Utente u, UUID richiestaId, Dto.SaltaInput in) {
        AzioniService.K k = azioni.apri(u, richiestaId, false);
        Richiesta r = k.r();
        if (r.getTipo() != TipoRichiesta.NUOVA || r.getStato() != StatoRichiesta.IN_GRADUATORIA)
            throw new Conflitto("Non si può passare alla prossima: la richiesta è " + (r.getTipo() == TipoRichiesta.NUOVA ? r.getStato().testo() : "una riconferma") + ".\n"
                + "Si salta solo chi è in graduatoria: aggiorna la pagina se è cambiato.", "STATO_NON_VALIDO");
        String nota = AzioniService.nota(in == null ? null : in.nota());
        r.saltata(orologio.instant());
        storico.scrivi(r.getId(), TipoEvento.SALTATA, u, k.f().oggi(), null, nota, false);
        richieste.flush();
    }
}
