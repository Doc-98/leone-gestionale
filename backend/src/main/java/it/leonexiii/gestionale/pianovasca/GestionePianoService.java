package it.leonexiii.gestionale.pianovasca;

import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.PersonaBreve;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.struttura.Impianti;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Il lavoro del coordinatore sul piano: corsi, lezioni ricorrenti, salti e spostamenti, eventi. */
@Service
class GestionePianoService {

    private static final ZoneId FUSO = ZoneId.of("Europe/Rome");

    /**
     * Un turno, con gli iscritti di oggi e quanti aspettano un posto. {@code iniziato}: il turno è già cominciato
     * (prima data di oggi o passata): toglierlo lo termina da domani e lo storico resta; se non è ancora iniziato si elimina.
     */
    record LezioneDto(UUID id, int giornoSettimana, LocalTime inizio, LocalTime fine, LocalDate validaDal, LocalDate validaAl,
                      List<UUID> spazi, PersonaBreve istruttore, List<PersonaBreve> istruttori, Cadenza cadenza, Integer posti,
                      int iscritti, int inAttesa, boolean iniziato) {}

    /** Un corso con il suo parco istruttori ({@code istruttore} è il primo, per compatibilità) e i turni. */
    record CorsoDto(UUID id, UUID impiantoId, String nome, TipoCorso tipo, String livello, Integer etaDa, Integer etaA,
                    PersonaBreve istruttore, List<PersonaBreve> istruttori, String note, boolean attivo, String colore, List<LezioneDto> lezioni,
                    UUID livelloSuccessivoId) {}

    /**
     * {@code istruttori} è il parco; se manca vale {@code istruttoreId} (un solo istruttore, come prima).
     * {@code livelloSuccessivoId}: il corso in cui si passa dopo questo (ADR 0026), dello stesso impianto.
     */
    record CorsoInput(UUID impiantoId, String nome, TipoCorso tipo, String livello, Integer etaDa, Integer etaA, UUID istruttoreId,
                      List<UUID> istruttori, String note, Boolean attivo, String colore, UUID livelloSuccessivoId) {}

    /** {@code istruttori}: chi tiene il turno (se manca vale {@code istruttoreId}); {@code cadenza}: di base ogni settimana. */
    record LezioneInput(int giornoSettimana, LocalTime inizio, LocalTime fine, LocalDate validaDal, LocalDate validaAl,
                        List<UUID> spazi, UUID istruttoreId, List<UUID> istruttori, Cadenza cadenza, Integer posti) {}

    /** Più turni dello stesso corso in una volta: si creano tutti o nessuno. */
    record LezioniInput(List<LezioneInput> lezioni) {}

    record EccezioneInput(LocalDate data, TipoEccezione tipo, LocalDate nuovaData, LocalTime nuovoInizio, LocalTime nuovoFine, String motivo) {}

    record EventoInput(UUID impiantoId, TipoEvento tipo, String titolo, LocalDate data, LocalDate dataFine, LocalTime inizio, LocalTime fine,
                       List<UUID> spazi, UUID istruttoreId, String note) {}

    record EventoDto(UUID id, UUID impiantoId, TipoEvento tipo, String titolo, LocalDate data, LocalDate dataFine, LocalTime inizio,
                     LocalTime fine, List<UUID> spazi, PersonaBreve istruttore, String note, boolean annullato) {}

    /** Dopo una modifica: le sovrapposizioni che si sono create, da mostrare come avviso (non bloccano). */
    record Esito<T>(T valore, List<String> avvisi) {}

    private final CorsoRepository corsi;
    private final LezioneRepository lezioni;
    private final EccezioneRepository eccezioni;
    private final EventoRepository eventi;
    private final PianoService piano;
    private final Impianti impianti;
    private final Persone persone;
    private final AccessoPiano accesso;
    private final FasceService fasce;
    private final IscrizioneRepository iscrizioni;
    private final AttesaRepository attese;

    private final java.util.List<UsiTurno> usiTurno;

    GestionePianoService(CorsoRepository corsi, LezioneRepository lezioni, EccezioneRepository eccezioni, EventoRepository eventi,
                         PianoService piano, Impianti impianti, Persone persone, AccessoPiano accesso, FasceService fasce,
                         IscrizioneRepository iscrizioni, AttesaRepository attese, java.util.List<UsiTurno> usiTurno) {
        this.usiTurno = usiTurno;
        this.iscrizioni = iscrizioni;
        this.attese = attese;
        this.fasce = fasce;
        this.corsi = corsi;
        this.lezioni = lezioni;
        this.eccezioni = eccezioni;
        this.eventi = eventi;
        this.piano = piano;
        this.impianti = impianti;
        this.persone = persone;
        this.accesso = accesso;
    }

    // ── Corsi ───────────────────────────────────────────────────────────────

    /** Tutti i corsi degli impianti visibili (anche quelli non più attivi), con le lezioni. */
    @Transactional(readOnly = true)
    List<CorsoDto> corsi(Utente u) {
        Set<UUID> visibili = accesso.visibili(u);
        if (visibili.isEmpty()) return List.of();
        List<Corso> elenco = corsi.findByImpiantoIdInOrderByNome(visibili);
        if (elenco.isEmpty()) return List.of();
        Map<UUID, List<Lezione>> perCorso = new LinkedHashMap<>();
        lezioni.deiCorsi(elenco.stream().map(Corso::getId).toList()).forEach(l -> perCorso.computeIfAbsent(l.getCorso().getId(), k -> new ArrayList<>()).add(l));
        List<Lezione> tutte = perCorso.values().stream().flatMap(List::stream).toList();
        Map<UUID, String> nomi = nomi(elenco, tutte);
        Numeri numeri = numeri(tutte);
        return elenco.stream().map(c -> dto(c, perCorso.getOrDefault(c.getId(), List.of()), nomi, numeri)).toList();
    }

    @Transactional
    CorsoDto creaCorso(Utente u, CorsoInput in) {
        if (in.impiantoId() == null) throw new IllegalArgumentException("Non si può creare il corso: manca l'impianto.\nScegli l'impianto: poi salva di nuovo.");
        accesso.richiediGestione(u, in.impiantoId());
        List<UUID> parco = elenco(in.istruttori(), in.istruttoreId());
        parco.forEach(p -> controllaIstruttore(p, in.impiantoId()));
        List<Corso> dellImpianto = corsi.bloccaDelImpianto(in.impiantoId());
        Corso c = new Corso(in.impiantoId());
        c.modifica(in.nome(), in.tipo(), in.livello(), in.etaDa(), in.etaA(), parco, in.note(), in.attivo() == null || in.attivo(), in.colore());
        livelloSuccessivo(c, in.livelloSuccessivoId(), dellImpianto);
        corsi.saveAndFlush(c);
        return dto(c, List.of(), nomi(List.of(c), List.of()), Numeri.NESSUNO);
    }

    @Transactional
    CorsoDto modificaCorso(Utente u, UUID id, CorsoInput in) {
        Corso c = corso(u, id);
        // prima di ogni UPDATE: i corsi dell'impianto si bloccano sempre in ordine di nome (niente deadlock tra salvataggi)
        List<Corso> dellImpianto = corsi.bloccaDelImpianto(c.getImpiantoId());
        List<UUID> parco = elenco(in.istruttori(), in.istruttoreId());
        parco.forEach(p -> controllaIstruttore(p, c.getImpiantoId()));
        c.modifica(in.nome(), in.tipo(), in.livello(), in.etaDa(), in.etaA(), parco, in.note(), in.attivo() == null ? c.isAttivo() : in.attivo(), in.colore());
        livelloSuccessivo(c, in.livelloSuccessivoId(), dellImpianto);
        corsi.flush();
        List<Lezione> sue = lezioni.deiCorsi(List.of(id));
        return dto(c, sue, nomi(List.of(c), sue), numeri(sue));
    }

    // ── Lezioni ─────────────────────────────────────────────────────────────

    @Transactional
    Esito<LezioneDto> aggiungiLezione(Utente u, UUID corsoId, LezioneInput in) {
        Corso c = corso(u, corsoId);
        Lezione l = new Lezione(c);
        applica(l, c, in);
        lezioni.saveAndFlush(l);
        return new Esito<>(dto(l, nomi(List.of(c), List.of(l)), numeri(List.of(l))), avvisiLezione(l));
    }

    /** Giorni della settimana al massimo in una volta (uno per ogni giorno). */
    private static final int TURNI_MASSIMI = 7;

    /**
     * Crea più turni dello stesso corso in una sola transazione: se uno non va, nessuno resta creato e l'errore dice
     * quale giorno. Gli avvisi di sovrapposizione sono quelli di tutti i turni creati.
     */
    @Transactional
    Esito<List<LezioneDto>> aggiungiLezioni(Utente u, UUID corsoId, LezioniInput in) {
        Corso c = corso(u, corsoId);
        if (in == null || in.lezioni() == null || in.lezioni().isEmpty())
            throw new IllegalArgumentException("Non si possono aggiungere i turni: non ne hai indicato nessuno.\nScegli almeno un giorno: poi aggiungi di nuovo.");
        if (in.lezioni().size() > TURNI_MASSIMI)
            throw new IllegalArgumentException("Non si possono aggiungere tanti turni insieme: al massimo " + TURNI_MASSIMI + " per volta.\nAggiungili in due volte: nessun turno è stato creato.");
        List<Lezione> nuove = new ArrayList<>();
        for (LezioneInput li : in.lezioni()) {
            Lezione l = new Lezione(c);
            try {
                if (li == null) throw new IllegalArgumentException("Non si può salvare il turno: mancano i dati.\nCompila il turno: poi salva di nuovo.");
                applica(l, c, li);
            } catch (IllegalArgumentException e) {
                throw perGiorno(li == null ? null : li.giornoSettimana(), e);
            }
            nuove.add(l);
        }
        lezioni.saveAllAndFlush(nuove);
        Map<UUID, String> nomi = nomi(List.of(c), nuove);
        Numeri numeri = numeri(nuove);
        List<String> avvisi = nuove.stream().flatMap(l -> avvisiLezione(l).stream()).distinct().limit(10).toList();
        return new Esito<>(nuove.stream().map(l -> dto(l, nomi, numeri)).toList(), avvisi);
    }

    /** Lo stesso errore, ma che dice quale giorno non va e che nessun turno è stato creato (due righe, come gli altri). */
    private static IllegalArgumentException perGiorno(Integer giornoSettimana, IllegalArgumentException e) {
        String[] righe = (e.getMessage() == null ? "" : e.getMessage()).split("\n", 2);
        String giorno = giornoSettimana == null ? "uno dei turni" : "quello di " + Testi.giorno(giornoSettimana);
        String causa = righe[0].contains(":") ? righe[0].substring(righe[0].indexOf(':') + 1).strip() : righe[0].strip();
        String cosaFare = righe.length > 1 ? righe[1] : "Correggi il turno: poi aggiungi di nuovo.";
        return new IllegalArgumentException("Nessun turno aggiunto, " + giorno + " non va: " + causa + "\n" + cosaFare);
    }

    @Transactional
    Esito<LezioneDto> modificaLezione(Utente u, UUID id, LezioneInput in) {
        Lezione l = lezione(u, id);
        applica(l, l.getCorso(), in);
        lezioni.flush();
        return new Esito<>(dto(l, nomi(List.of(l.getCorso()), List.of(l)), numeri(List.of(l))), avvisiLezione(l));
    }

    /**
     * Toglie il turno dal piano. Se non è ancora iniziato si elimina (409 se ha iscritti: vanno tolti prima); se è già
     * iniziato si termina: l'ultimo giorno è oggi, quindi non si tiene più da domani, e lo storico (presenze, iscrizioni) resta.
     */
    @Transactional
    void togliLezione(Utente u, UUID id) {
        Lezione l = lezione(u, id);
        LocalDate oggi = LocalDate.now(FUSO);
        boolean conIscritti = !iscrizioni.findByLezioneIdOrderByDal(id).isEmpty();
        if (l.getValidaDal().isAfter(oggi)) {
            if (conIscritti) {
                int n = iscrizioni.findByLezioneIdOrderByDal(id).size();
                throw new it.leonexiii.gestionale.condiviso.Conflitto("Non si può eliminare: il turno ha " + n + (n == 1 ? " iscritto" : " iscritti") + ".\nRitira prima gli iscritti: poi potrai eliminarlo.");
            }
            int richieste = usiTurno.stream().mapToInt(x -> x.richieste(id)).sum();
            if (richieste > 0)
                throw new it.leonexiii.gestionale.condiviso.Conflitto("Non si può eliminare: il turno è in " + richieste + (richieste == 1 ? " richiesta" : " richieste") + " di una campagna di iscrizione.\n"
                    + "Cambia il turno nelle richieste o annullale dalla campagna: finché ci sono, il turno resta nel piano.");
            lezioni.delete(l);
        } else l.terminaIl(oggi);
    }

    @Transactional
    Esito<UUID> aggiungiEccezione(Utente u, UUID lezioneId, EccezioneInput in) {
        Lezione l = lezione(u, lezioneId);
        if (in.data() == null) throw new IllegalArgumentException("Non si può modificare quel giorno: manca la data.\nIndica il giorno del turno: poi salva di nuovo.");
        Eccezione e = l.aggiungiEccezione(in.data(), in.tipo(), in.nuovaData(), in.nuovoInizio(), in.nuovoFine(), in.motivo());
        lezioni.flush();
        List<String> avvisi = e.getTipo() == TipoEccezione.SPOSTATA
            ? avvisi(l.getCorso().getImpiantoId(), e.getNuovaData(), e.getNuovaData(), o -> e.getId().equals(o.eccezioneId()) && o.attiva())
            : List.of();
        return new Esito<>(e.getId(), avvisi);
    }

    /** Annulla il salto o lo spostamento: la lezione torna regolare in quella data. */
    @Transactional
    void togliEccezione(Utente u, UUID id) {
        Eccezione e = eccezioni.findById(id).orElseThrow(() -> new NonTrovato("Non si trova la modifica: forse è già stata annullata.\nAggiorna la pagina: il piano è già cambiato."));
        Lezione l = lezione(u, e.getLezione().getId());
        l.getEccezioni().remove(e);
    }

    // ── Eventi ──────────────────────────────────────────────────────────────

    /** Il calendario della stagione: dove l'utente lo può modificare e le chiusure di tutto l'impianto (annullate escluse). */
    record Calendario(List<UUID> impiantiGestiti, List<EventoDto> chiusure) {}

    @Transactional(readOnly = true)
    Calendario chiusure(Utente u, LocalDate da, LocalDate a) {
        if (a.isBefore(da)) throw new IllegalArgumentException("Non si può mostrare il calendario: la data finale è prima di quella iniziale.\nCambia le date: la finale deve essere uguale o dopo l'iniziale.");
        if (java.time.temporal.ChronoUnit.DAYS.between(da, a) > 400) throw new IllegalArgumentException("Non si può mostrare il calendario: l'intervallo è troppo lungo.\nScegli un periodo più breve: al massimo una stagione.");
        Set<UUID> imp = accesso.visibili(u);
        List<UUID> gestiti = List.copyOf(accesso.gestiti(u));
        if (imp.isEmpty()) return new Calendario(gestiti, List.of());
        return new Calendario(gestiti, eventi.nelPeriodo(imp, da, a).stream()
            .filter(e -> e.getTipo() == TipoEvento.CHIUSURA && !e.isAnnullato() && e.getSpazi().isEmpty())
            .map(this::dto).toList());
    }

    @Transactional
    Esito<EventoDto> creaEvento(Utente u, EventoInput in) {
        if (in.impiantoId() == null) throw new IllegalArgumentException("Non si può creare l'evento: manca l'impianto.\nScegli l'impianto: poi salva di nuovo.");
        accesso.richiediGestione(u, in.impiantoId());
        Evento e = new Evento(in.impiantoId());
        applica(e, in);
        eventi.saveAndFlush(e);
        return new Esito<>(dto(e), avvisiEvento(e));
    }

    @Transactional
    Esito<EventoDto> modificaEvento(Utente u, UUID id, EventoInput in) {
        Evento e = evento(u, id);
        if (e.isAnnullato()) throw new it.leonexiii.gestionale.condiviso.Conflitto("Non si può modificare l'evento: è annullato.\nCrea un nuovo evento: quello annullato resta nello storico.");
        applica(e, in);
        eventi.flush();
        return new Esito<>(dto(e), avvisiEvento(e));
    }

    @Transactional
    EventoDto annullaEvento(Utente u, UUID id) {
        Evento e = evento(u, id);
        e.annulla();
        return dto(e);
    }

    @Transactional(readOnly = true)
    EventoDto evento(Utente u, UUID id, boolean soloLettura) {
        Evento e = eventi.findById(id).orElseThrow(() -> new NonTrovato("Non si trova l'evento: forse è stato tolto.\nAggiorna la pagina: il piano è già cambiato."));
        if (!accesso.visibili(u).contains(e.getImpiantoId())) throw new NonTrovato("Non si trova l'evento: forse è stato tolto.\nAggiorna la pagina: il piano è già cambiato.");
        return dto(e);
    }

    // ── Supporto ────────────────────────────────────────────────────────────

    private void applica(Lezione l, Corso c, LezioneInput in) {
        Set<UUID> spazi = in.spazi() == null ? Set.of() : new HashSet<>(in.spazi());
        controllaSpazi(spazi, c.getImpiantoId());
        List<UUID> suoi = elenco(in.istruttori(), in.istruttoreId());
        suoi.forEach(p -> controllaIstruttore(p, c.getImpiantoId()));
        l.modifica(in.giornoSettimana(), in.inizio(), in.fine(), in.validaDal(), in.validaAl(), spazi, suoi, in.cadenza());
        l.posti(in.posti());
        c.aggiungiAlParco(new HashSet<>(suoi));
        controllaAssettoFascia(spazi, c.getImpiantoId(), in);
    }

    private void applica(Evento e, EventoInput in) {
        Set<UUID> spazi = in.spazi() == null ? Set.of() : new HashSet<>(in.spazi());
        controllaSpazi(spazi, e.getImpiantoId());
        controllaIstruttore(in.istruttoreId(), e.getImpiantoId());
        e.modifica(in.tipo(), in.titolo(), in.data(), in.dataFine(), in.inizio(), in.fine(), spazi, in.istruttoreId(), in.note());
    }

    /** Sovrapposizioni della lezione nelle prossime quattro settimane in cui vale. */
    private List<String> avvisiLezione(Lezione l) {
        LocalDate da = l.getValidaDal().isAfter(LocalDate.now(FUSO)) ? l.getValidaDal() : LocalDate.now(FUSO);
        LocalDate a = da.plusWeeks(4);
        if (l.getValidaAl() != null && l.getValidaAl().isBefore(a)) a = l.getValidaAl();
        if (a.isBefore(da)) return List.of();
        return avvisi(l.getCorso().getImpiantoId(), da, a, o -> l.getId().equals(o.lezioneId()) && o.attiva());
    }

    private List<String> avvisiEvento(Evento e) {
        if (e.getTipo() == TipoEvento.CHIUSURA) return List.of();
        return avvisi(e.getImpiantoId(), e.getData(), e.ultimoGiorno(), o -> e.getId().equals(o.eventoId()) && o.attiva());
    }

    private List<String> avvisi(UUID impiantoId, LocalDate da, LocalDate a, java.util.function.Predicate<PianoService.Occorrenza> mia) {
        List<PianoService.SpazioDto> spazi = impianti.spazi(Set.of(impiantoId)).stream()
            .map(PianoService::dto).toList();
        if (java.time.temporal.ChronoUnit.DAYS.between(da, a) > PianoService.GIORNI_MASSIMI) a = da.plusDays(PianoService.GIORNI_MASSIMI);
        return piano.calcola(Set.of(impiantoId), spazi, da, a).stream()
            .filter(mia).filter(o -> !o.conflitti().isEmpty())
            .map(o -> Testi.data(o.data()) + ": si sovrappone a " + String.join(", ", o.conflitti()))
            .distinct().limit(10).toList();
    }

    /** Gli spazi sono dell'impianto e, se sono corsie della stessa vasca, dello stesso assetto (tutte a 6 o tutte a 5). */
    private void controllaSpazi(Set<UUID> spazi, UUID impiantoId) {
        if (spazi.isEmpty()) return;
        Map<UUID, Impianti.SpazioBreve> perId = new java.util.HashMap<>();
        impianti.spazi(Set.of(impiantoId)).forEach(s -> perId.put(s.id(), s));
        Map<UUID, Integer> assettoPerVasca = new java.util.HashMap<>();
        for (UUID id : spazi) {
            Impianti.SpazioBreve s = perId.get(id);
            if (s == null) throw new IllegalArgumentException("Non si può salvare: uno spazio non è di questo impianto.\nScegli vasche e corsie dell'impianto del corso: poi salva di nuovo.");
            if (s.padreId() == null || s.assetto() == null) continue;
            Integer prima = assettoPerVasca.putIfAbsent(s.padreId(), s.assetto());
            if (prima != null && !prima.equals(s.assetto()))
                throw new IllegalArgumentException("Non si può salvare: le corsie sono di assetti diversi.\nScegli corsie divise tutte nello stesso modo: tutte a " + prima + " oppure tutte a " + s.assetto() + ".");
        }
    }

    /** Se la fascia in cui cade il turno ha un assetto (es. 5 corsie), le corsie scelte devono essere di quell'assetto. */
    private void controllaAssettoFascia(Set<UUID> spazi, UUID impiantoId, LezioneInput in) {
        Map<UUID, Impianti.SpazioBreve> perId = new java.util.HashMap<>();
        impianti.spazi(Set.of(impiantoId)).forEach(s -> perId.put(s.id(), s));
        for (UUID id : spazi) {
            Impianti.SpazioBreve s = perId.get(id);
            if (s == null || s.padreId() == null || s.assetto() == null) continue;
            Integer richiesto = fasce.assettoPer(s.padreId(), in.giornoSettimana(), in.inizio(), in.fine(), in.validaDal(), in.validaAl());
            if (richiesto != null && !richiesto.equals(s.assetto()))
                throw new IllegalArgumentException("Non si può salvare: in quella fascia la vasca è divisa in " + richiesto + " corsie.\nScegli le corsie a " + richiesto
                    + ": oppure cambia prima l'assetto della fascia.");
        }
    }

    /**
     * Il livello successivo è un corso dello stesso impianto, e i collegamenti non girano in tondo (409). I corsi dell'impianto
     * (passati qui) sono già bloccati prima di ogni UPDATE: due salvataggi insieme non possono creare un giro.
     */
    private void livelloSuccessivo(Corso c, UUID successivoId, List<Corso> dellImpianto) {
        Map<UUID, UUID> cambi = new java.util.HashMap<>();
        cambi.put(c.getId(), successivoId);
        ControlloLivelli.controlla(dellImpianto, Map.of(c.getId(), c.getNome()), cambi);
        c.livelloSuccessivo(successivoId);
    }

    private void controllaIstruttore(UUID personaId, UUID impiantoId) {
        if (personaId == null) return;
        if (!persone.haPermesso(personaId, Permesso.TURNI, impiantoId) && !persone.haPermesso(personaId, Permesso.PIANO_MODIFICA, impiantoId))
            throw new IllegalArgumentException("Non si può scegliere questo istruttore: non fa parte dello staff dell'impianto.\nScegli una persona dello staff: oppure aggiungila prima allo staff.");
    }

    private Corso corso(Utente u, UUID id) {
        Corso c = corsi.findById(id).orElseThrow(() -> new NonTrovato("Non si trova il corso: forse è stato tolto.\nAggiorna la pagina: l'elenco è già cambiato."));
        accesso.richiediGestione(u, c.getImpiantoId());
        return c;
    }

    private Lezione lezione(Utente u, UUID id) {
        Lezione l = lezioni.completa(id).orElseThrow(() -> new NonTrovato("Non si trova il turno: forse è stato tolto.\nAggiorna la pagina: il piano è già cambiato."));
        accesso.richiediGestione(u, l.getCorso().getImpiantoId());
        return l;
    }

    private Evento evento(Utente u, UUID id) {
        Evento e = eventi.findById(id).orElseThrow(() -> new NonTrovato("Non si trova l'evento: forse è stato tolto.\nAggiorna la pagina: il piano è già cambiato."));
        accesso.richiediGestione(u, e.getImpiantoId());
        return e;
    }

    private Map<UUID, String> nomi(List<Corso> c, List<Lezione> l) {
        return persone.nomiCompleti(Stream.concat(
                Stream.concat(c.stream().map(Corso::getIstruttoreId), c.stream().flatMap(x -> x.getIstruttori().stream())),
                Stream.concat(l.stream().map(Lezione::getIstruttoreId), l.stream().flatMap(x -> x.getIstruttori().stream())))
            .filter(Objects::nonNull).distinct().toList());
    }

    /** L'elenco di istruttori dalla richiesta: quello nuovo se c'è, altrimenti il vecchio campo singolo. */
    private static List<UUID> elenco(List<UUID> istruttori, UUID istruttoreId) {
        if (istruttori != null) return istruttori.stream().filter(Objects::nonNull).distinct().toList();
        return istruttoreId == null ? List.of() : List.of(istruttoreId);
    }

    /** Iscritti di oggi e persone in lista d'attesa, per turno. */
    private record Numeri(Map<UUID, Integer> iscritti, Map<UUID, Integer> inAttesa) {
        static final Numeri NESSUNO = new Numeri(Map.of(), Map.of());
    }

    private Numeri numeri(List<Lezione> turni) {
        if (turni.isEmpty()) return Numeri.NESSUNO;
        List<UUID> ids = turni.stream().map(Lezione::getId).toList();
        LocalDate oggi = LocalDate.now(FUSO);
        Map<UUID, Integer> isc = new java.util.HashMap<>();
        iscrizioni.nelPeriodo(ids, oggi, oggi).forEach(i -> isc.merge(i.getLezioneId(), 1, Integer::sum));
        Map<UUID, Integer> att = new java.util.HashMap<>();
        attese.inAttesa(ids).forEach(a -> att.merge(a.getLezioneId(), 1, Integer::sum));
        return new Numeri(isc, att);
    }

    private static List<PersonaBreve> brevi(java.util.Collection<UUID> ids, UUID primo, Map<UUID, String> nomi) {
        return ids.stream().filter(Objects::nonNull).distinct()
            .sorted(Comparator.comparing((UUID id) -> !id.equals(primo)).thenComparing(id -> nomi.getOrDefault(id, "?")))
            .map(id -> breve(id, nomi)).toList();
    }

    private static PersonaBreve breve(UUID id, Map<UUID, String> nomi) {
        return id == null ? null : new PersonaBreve(id, nomi.getOrDefault(id, "?"));
    }

    private CorsoDto dto(Corso c, List<Lezione> sue, Map<UUID, String> nomi, Numeri numeri) {
        return new CorsoDto(c.getId(), c.getImpiantoId(), c.getNome(), c.getTipo(), c.getLivello(), c.getEtaDa(), c.getEtaA(),
            breve(c.getIstruttoreId(), nomi), brevi(c.getIstruttori(), c.getIstruttoreId(), nomi), c.getNote(), c.isAttivo(), c.getColore(),
            sue.stream().sorted(Comparator.comparing(Lezione::getGiornoSettimana).thenComparing(Lezione::getInizio))
                .map(l -> dto(l, nomi, numeri)).toList(), c.getLivelloSuccessivoId());
    }

    private static LezioneDto dto(Lezione l, Map<UUID, String> nomi, Numeri numeri) {
        return new LezioneDto(l.getId(), l.getGiornoSettimana(), l.getInizio(), l.getFine(), l.getValidaDal(), l.getValidaAl(),
            l.getSpazi().stream().sorted().toList(), breve(l.getIstruttoreId(), nomi), brevi(l.getIstruttori(), l.getIstruttoreId(), nomi),
            l.getCadenza(), l.getPosti(), numeri.iscritti().getOrDefault(l.getId(), 0), numeri.inAttesa().getOrDefault(l.getId(), 0),
            !l.getValidaDal().isAfter(LocalDate.now(FUSO)));
    }

    private EventoDto dto(Evento e) {
        Map<UUID, String> nomi = e.getIstruttoreId() == null ? Map.of() : persone.nomiCompleti(List.of(e.getIstruttoreId()));
        return new EventoDto(e.getId(), e.getImpiantoId(), e.getTipo(), e.getTitolo(), e.getData(), e.getDataFine(), e.getInizio(), e.getFine(),
            e.getSpazi().stream().sorted().toList(), breve(e.getIstruttoreId(), nomi), e.getNote(), e.isAnnullato());
    }
}
