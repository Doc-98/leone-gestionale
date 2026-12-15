package it.leonexiii.gestionale.pianovasca;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.Period;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Chi frequenta i turni dei corsi (corso + giorno + orario) e le presenze di ogni data.
 * La lista la vedono l'istruttore del turno, i coordinatori e la segreteria; iscrive la segreteria (o un
 * coordinatore); le presenze le segna l'istruttore (o un coordinatore), solo per le date in cui il turno si tiene.
 */
@Service
class IscrizioniService {

    private static final ZoneId FUSO = ZoneId.of("Europe/Rome");

    record IscrittoDto(UUID iscrizioneId, UUID personaId, String nome, String cognome, LocalDate dataNascita, Integer eta,
                       LocalDate dal, LocalDate al, Boolean presente) {}

    record ElencoIscritti(UUID lezioneId, UUID corsoId, String corso, int giornoSettimana, LocalTime inizio, LocalTime fine,
                          LocalDate data, boolean siTiene, Integer posti, int postiTenuti, List<IscrittoDto> iscritti,
                          boolean puoSegnarePresenze, boolean puoIscrivere) {}

    record NuovaPersona(String nome, String cognome, LocalDate dataNascita) {}

    record NuovaIscrizione(UUID personaId, NuovaPersona nuovaPersona, LocalDate dal, Boolean forza) {}

    record Termine(LocalDate al) {}

    /** Passa a un altro turno (anche di un altro corso) da una data: l'iscrizione attuale finisce il giorno prima. */
    record Cambio(UUID lezioneId, LocalDate dal, Boolean forza) {}

    record CambioFatto(IscrittoDto iscrizione, String corsoPrima, String corsoDopo, boolean corsoCambiato) {}

    record PresenzaInput(UUID personaId, boolean presente) {}

    record Presenze(LocalDate data, List<PresenzaInput> presenze) {}

    private final LezioneRepository lezioni;
    private final IscrizioneRepository iscrizioni;
    private final PresenzaRepository presenze;
    private final Persone persone;
    private final AccessoPiano accesso;
    private final AttesaRepository attese;
    private final AttesaEventoRepository eventiAttesa;
    private final java.time.Clock orologio;
    private final Passaggi passaggi;
    private final List<PostiTenuti> postiTenuti;

    IscrizioniService(LezioneRepository lezioni, IscrizioneRepository iscrizioni, PresenzaRepository presenze, Persone persone, AccessoPiano accesso,
                      AttesaRepository attese, AttesaEventoRepository eventiAttesa, java.time.Clock orologio, Passaggi passaggi, List<PostiTenuti> postiTenuti) {
        this.postiTenuti = postiTenuti;
        this.passaggi = passaggi;
        this.attese = attese;
        this.eventiAttesa = eventiAttesa;
        this.orologio = orologio;
        this.lezioni = lezioni;
        this.iscrizioni = iscrizioni;
        this.presenze = presenze;
        this.persone = persone;
        this.accesso = accesso;
    }

    /** Gli iscritti attivi alla data (oggi se manca), con la presenza segnata in quella data. */
    @Transactional(readOnly = true)
    ElencoIscritti elenco(Utente u, UUID lezioneId, LocalDate data) {
        Lezione l = lezione(lezioneId);
        boolean iscrive = accesso.gestisceIscrizioni(u, impianto(l));
        boolean istruttore = l.tenutoDa(u.personaId());
        boolean coordinatore = accesso.segnaTutteLePresenze(u, impianto(l));
        if (!iscrive && !istruttore && !coordinatore)
            throw new AccessDeniedException("Non puoi vedere gli iscritti: la lista è dell'istruttore del turno e di chi gestisce iscrizioni o presenze.\nChiedi a chi gestisce i ruoli: può darti il permesso «Iscrizioni» o «Presenze di tutti».");
        LocalDate giorno = data != null ? data : LocalDate.now(FUSO);

        List<Iscrizione> attive = iscrizioni.findByLezioneIdOrderByDal(lezioneId).stream().filter(i -> i.attivaIl(giorno)).toList();
        Map<UUID, Persone.PersonaScheda> schede = persone.schede(attive.stream().map(Iscrizione::getPersonaId).toList());
        Map<UUID, Boolean> segnate = presenze.delGiorno(lezioneId, giorno).stream()
            .collect(Collectors.toMap(p -> p.getChiave().personaId(), Presenza::isPresente));
        List<IscrittoDto> elenco = attive.stream().map(i -> {
                Persone.PersonaScheda p = schede.get(i.getPersonaId());
                Integer eta = p.dataNascita() == null ? null : Period.between(p.dataNascita(), giorno).getYears();
                return new IscrittoDto(i.getId(), p.id(), p.nome(), p.cognome(), p.dataNascita(), eta, i.getDal(), i.getAl(), segnate.get(p.id()));
            })
            .sorted(Comparator.comparing(IscrittoDto::cognome).thenComparing(IscrittoDto::nome)).toList();
        boolean siTiene = siTiene(l, giorno);
        boolean segna = siTiene && !giorno.isAfter(LocalDate.now(FUSO)) && (istruttore || coordinatore);
        return new ElencoIscritti(l.getId(), l.getCorso().getId(), l.getCorso().getNome(), l.getGiornoSettimana(), l.getInizio(), l.getFine(),
            giorno, siTiene, l.getPosti(), tenutiDa(lezioneId, giorno, attive.stream().map(Iscrizione::getPersonaId).collect(Collectors.toSet())).size(),
            elenco, segna, iscrive);
    }

    @Transactional
    IscrittoDto iscrivi(Utente u, UUID lezioneId, NuovaIscrizione in) {
        return iscrivi(u, lezioneId, in, null);
    }

    /** Come sopra, con l'ultimo giorno di frequenza già dato alla creazione (non resta mai, nemmeno per un attimo, senza fine). */
    @Transactional
    IscrittoDto iscrivi(Utente u, UUID lezioneId, NuovaIscrizione in, LocalDate al) {
        Lezione l = lezione(lezioneId);
        if (!accesso.gestisceIscrizioni(u, impianto(l))) throw new AccessDeniedException("Non puoi iscrivere: ti manca il permesso «Iscrizioni».\nChiedi a chi gestisce i ruoli: può dartelo.");
        LocalDate dal = in.dal() != null ? in.dal() : LocalDate.now(FUSO);
        if (l.getValidaAl() != null && dal.isAfter(l.getValidaAl())) throw new IllegalArgumentException("Non si può iscrivere da quella data: il turno finisce prima.\nScegli una data in cui il turno è ancora in corso: oppure un altro turno.");
        controllaPosti(l, dal, al, in.forza(), in.personaId());
        Persone.PersonaScheda p;
        if (in.personaId() != null) {
            p = persone.schede(List.of(in.personaId())).get(in.personaId());
            if (p == null) throw new NonTrovato("Non si trova la persona: forse è stata tolta.\nAggiorna la pagina: poi scegline un'altra.");
        } else if (in.nuovaPersona() != null) {
            p = persone.crea(in.nuovaPersona().nome(), in.nuovaPersona().cognome(), in.nuovaPersona().dataNascita());
        } else throw new IllegalArgumentException("Non si può iscrivere: manca la persona.\nScegli chi iscrivere: oppure inserisci nome, cognome e data di nascita.");
        return salva(lezioneId, p, dal, al, u.personaId());
    }

    /**
     * Iscrive senza utente né permesso: per le azioni «del gestionale» (l'acconto di una campagna pagato, ADR 0026 fase 4), con i
     * posti già tenuti da chi ha accettato: il soprannumero sul turno ammesso è sempre permesso. Prende comunque il lock del turno.
     */
    @Transactional
    IscrittoDto iscriviDalGestionale(UUID lezioneId, UUID personaId, LocalDate dal, LocalDate al) {
        Lezione l = lezione(lezioneId);
        if (dal == null) dal = LocalDate.now(FUSO);
        if (l.getValidaAl() != null && dal.isAfter(l.getValidaAl())) throw new IllegalArgumentException("Non si può iscrivere da quella data: il turno finisce prima.\nScegli una data in cui il turno è ancora in corso: oppure un altro turno.");
        controllaPosti(l, dal, al, true, personaId);
        Persone.PersonaScheda p = persone.schede(List.of(personaId)).get(personaId);
        if (p == null) throw new NonTrovato("Non si trova la persona: forse è stata tolta.\nAggiorna la pagina: poi scegline un'altra.");
        return salva(lezioneId, p, dal, al, null);
    }

    private IscrittoDto salva(UUID lezioneId, Persone.PersonaScheda p, LocalDate dal, LocalDate al, UUID da) {
        Iscrizione nuova = new Iscrizione(lezioneId, p.id(), dal);
        if (al != null) nuova.termina(al);
        Iscrizione i = iscrizioni.saveAndFlush(nuova);
        chiudiAttesa(da, lezioneId, p.id(), dal);
        Integer eta = p.dataNascita() == null ? null : Period.between(p.dataNascita(), dal).getYears();
        return new IscrittoDto(i.getId(), p.id(), p.nome(), p.cognome(), p.dataNascita(), eta, i.getDal(), null, null);
    }

    /** Ultimo giorno di frequenza (ritiro, cambio di turno). */
    @Transactional
    void termina(Utente u, UUID iscrizioneId, Termine in) {
        Iscrizione i = iscrizioni.findById(iscrizioneId).orElseThrow(() -> new NonTrovato("Non si trova l'iscrizione: forse è stata tolta.\nAggiorna la pagina: l'elenco è già cambiato."));
        Lezione l = lezione(i.getLezioneId());
        if (!accesso.gestisceIscrizioni(u, impianto(l))) throw new AccessDeniedException("Non puoi iscrivere: ti manca il permesso «Iscrizioni».\nChiedi a chi gestisce i ruoli: può dartelo.");
        i.termina(in.al() != null ? in.al() : LocalDate.now(FUSO));
    }

    /**
     * Toglie un'iscrizione che non è ancora iniziata (la famiglia rinuncia prima dell'inizio): sparisce, il posto si libera.
     * Una già iniziata non si toglie: si termina con l'ultimo giorno di frequenza, così resta nello storico.
     */
    @Transactional
    void togliNonIniziata(Utente u, UUID iscrizioneId) {
        Iscrizione i = iscrizioni.findById(iscrizioneId).orElseThrow(() -> new NonTrovato("Non si trova l'iscrizione: forse è stata tolta.\nAggiorna la pagina: l'elenco è già cambiato."));
        if (!accesso.gestisceIscrizioni(u, impianto(lezione(i.getLezioneId())))) throw new AccessDeniedException("Non puoi togliere l'iscrizione: ti manca il permesso «Iscrizioni».\nChiedi a chi gestisce i ruoli: può dartelo.");
        if (!i.getDal().isAfter(LocalDate.now(orologio)))
            throw new Conflitto("Non si può togliere l'iscrizione: è già iniziata.\nTermina l'iscrizione con l'ultimo giorno di frequenza: così resta nello storico.");
        iscrizioni.delete(i);
        iscrizioni.flush();
    }

    @Transactional
    CambioFatto cambia(Utente u, UUID iscrizioneId, Cambio in) {
        Iscrizione vecchia = iscrizioni.findById(iscrizioneId).orElseThrow(() -> new NonTrovato("Non si trova l'iscrizione: forse è stata tolta.\nAggiorna la pagina: l'elenco è già cambiato."));
        Lezione da = lezione(vecchia.getLezioneId());
        if (in.lezioneId() == null) throw new IllegalArgumentException("Non si può cambiare turno: manca il nuovo turno.\nScegli il turno in cui spostare la persona: poi conferma.");
        if (in.lezioneId().equals(da.getId())) throw new IllegalArgumentException("Non si può cambiare turno: la persona è già iscritta a questo turno.\nScegli un turno diverso: poi conferma.");
        Lezione a = lezione(in.lezioneId());
        if (!accesso.gestisceIscrizioni(u, impianto(da)) || !accesso.gestisceIscrizioni(u, impianto(a)))
            throw new AccessDeniedException("Non puoi cambiare turno: ti manca il permesso «Iscrizioni».\nChiedi a chi gestisce i ruoli: può dartelo.");
        LocalDate dal = in.dal() != null ? in.dal() : LocalDate.now(FUSO);
        if (vecchia.getAl() != null && vecchia.getAl().isBefore(dal)) throw new IllegalArgumentException("Non si può cambiare turno da quella data: l'iscrizione attuale finisce prima.\nScegli una data in cui l'iscrizione è ancora in corso.");
        if (a.getValidaAl() != null && dal.isAfter(a.getValidaAl())) throw new IllegalArgumentException("Non si può cambiare turno da quella data: il nuovo turno finisce prima.\nScegli una data in cui il nuovo turno è ancora in corso: oppure un altro turno.");
        controllaPosti(a, dal, vecchia.getAl(), in.forza(), vecchia.getPersonaId());
        LocalDate fine = vecchia.getAl();
        // non ancora iniziata: si sostituisce; altrimenti l'ultimo giorno nel vecchio turno è il giorno prima
        if (!dal.isAfter(vecchia.getDal())) iscrizioni.delete(vecchia);
        else vecchia.termina(dal.minusDays(1));
        iscrizioni.flush();
        Iscrizione nuova = new Iscrizione(a.getId(), vecchia.getPersonaId(), dal);
        if (fine != null) nuova.termina(fine);
        iscrizioni.saveAndFlush(nuova);
        chiudiAttesa(u.personaId(), a.getId(), vecchia.getPersonaId(), dal);
        Persone.PersonaScheda p = persone.schede(List.of(vecchia.getPersonaId())).get(vecchia.getPersonaId());
        Integer eta = p.dataNascita() == null ? null : Period.between(p.dataNascita(), dal).getYears();
        var dto = new IscrittoDto(nuova.getId(), p.id(), p.nome(), p.cognome(), p.dataNascita(), eta, nuova.getDal(), nuova.getAl(), null);
        return new CambioFatto(dto, da.getCorso().getNome(), a.getCorso().getNome(), !da.getCorso().getId().equals(a.getCorso().getId()));
    }

    /** Chi ha il posto tenuto da una campagna (ADR 0026) e non è già tra gli iscritti del giorno. */
    private Set<UUID> tenutiDa(UUID lezioneId, LocalDate giorno, Set<UUID> iscritti) {
        Set<UUID> out = new java.util.HashSet<>();
        for (PostiTenuti t : postiTenuti) out.addAll(t.tenuti(List.of(lezioneId), giorno).getOrDefault(lezioneId, Set.of()));
        out.removeAll(iscritti);
        return out;
    }

    /**
     * Oltre i posti si iscrive solo confermando il soprannumero (la lista d'attesa è l'alternativa). Gli occupati sono gli
     * iscritti del giorno e chi ha il posto tenuto da una campagna, contati una volta; la persona che si iscrive non conta mai
     * contro di sé (può essere proprio lei ad avere il posto tenuto).
     */
    private void controllaPosti(Lezione l, LocalDate dal, LocalDate al, Boolean forza, UUID persona) {
        // un solo iscritto alla volta occupa l'ultimo posto: il lock sulla riga del turno (le azioni delle campagne prendono lo stesso)
        lezioni.bloccate(List.of(l.getId()));
        if (l.getPosti() == null || Boolean.TRUE.equals(forza)) return;
        List<Iscrizione> tutte = iscrizioni.findByLezioneIdOrderByDal(l.getId());
        // si controlla il primo giorno e il primo giorno di ogni periodo di campagna che cade dentro l'iscrizione (anche senza fine)
        List<LocalDate> giorni = new java.util.ArrayList<>(List.of(dal));
        for (PostiTenuti t : postiTenuti)
            for (LocalDate inizio : t.iniziFuturi(List.of(l.getId()), dal)) if ((al == null || !inizio.isAfter(al)) && !giorni.contains(inizio)) giorni.add(inizio);
        for (LocalDate g : giorni) {
            Set<UUID> occupanti = tutte.stream().filter(i -> i.attivaIl(g)).map(Iscrizione::getPersonaId).collect(Collectors.toCollection(java.util.HashSet::new));
            int iscritti = occupanti.size() - (persona != null && occupanti.contains(persona) ? 1 : 0);
            occupanti.addAll(tenutiDa(l.getId(), g, occupanti));
            if (persona != null) occupanti.remove(persona);
            long occupati = occupanti.size();
            boolean contaTenuti = occupati > iscritti;
            if (occupati >= l.getPosti())
                throw new Conflitto("Il turno è al completo" + (g.equals(dal) ? "" : " dal " + g.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"))) + ": " + occupati
                    + (contaTenuti ? " posti occupati (iscritti e posti tenuti)" : occupati == 1 ? " iscritto" : " iscritti") + " su " + l.getPosti() + ".\n"
                    + "Iscrivi lo stesso: usa il soprannumero, oppure metti la persona in lista d'attesa.", "TURNO_PIENO");
        }
    }

    /** Prende il lock sulle righe dei turni, in ordine di id (stesso ordine per tutti: niente stalli). */
    void blocca(java.util.Collection<UUID> ids) {
        if (!ids.isEmpty()) lezioni.bloccate(ids.stream().distinct().sorted().toList());
    }

    /** Chi viene iscritto esce dalla lista d'attesa di quel turno. */
    private void chiudiAttesa(UUID da, UUID lezioneId, UUID personaId, LocalDate dal) {
        attese.inAttesa(lezioneId, personaId).ifPresent(x -> {
            x.chiudi(Attesa.Stato.ISCRITTA, orologio.instant());
            eventiAttesa.save(new AttesaEvento(x.getId(), AttesaEvento.Tipo.ISCRITTA, orologio.instant(), da));
            // entrato nel livello nuovo: il passaggio è fatto
            if (x.getPassaggioId() != null) passaggi.entrato(x.getPassaggioId(), dal, da);
        });
    }

    @Transactional
    ElencoIscritti segnaPresenze(Utente u, UUID lezioneId, Presenze in) {
        Lezione l = lezione(lezioneId);
        boolean istruttore = l.tenutoDa(u.personaId());
        if (!istruttore && !accesso.segnaTutteLePresenze(u, impianto(l)))
            throw new AccessDeniedException("Non puoi segnare le presenze: le segna l'istruttore del turno o chi ha «Presenze di tutti».\nChiedi a chi gestisce i ruoli: può darti il permesso.");
        LocalDate g = in.data();
        if (g == null) throw new IllegalArgumentException("Non si possono segnare le presenze: manca la data.\nIndica il giorno della lezione: poi segna di nuovo.");
        if (g.isAfter(LocalDate.now(FUSO))) throw new IllegalArgumentException("Non si possono segnare le presenze: il giorno non è ancora arrivato.\nTorna il giorno della lezione: le presenze si segnano da quel giorno in poi.");
        if (!siTiene(l, g)) throw new IllegalArgumentException("Non si possono segnare le presenze: in quella data il turno non si tiene.\nScegli un giorno in cui il turno si tiene: lo vedi nel piano.");
        Set<UUID> iscritti = iscrizioni.findByLezioneIdOrderByDal(lezioneId).stream().filter(i -> i.attivaIl(g)).map(Iscrizione::getPersonaId)
            .collect(Collectors.toSet());
        Map<UUID, Presenza> esistenti = new HashMap<>();
        presenze.delGiorno(lezioneId, g).forEach(p -> esistenti.put(p.getChiave().personaId(), p));
        for (PresenzaInput p : in.presenze() == null ? List.<PresenzaInput>of() : in.presenze()) {
            if (!iscritti.contains(p.personaId())) throw new IllegalArgumentException("Non si possono segnare le presenze: una persona non è iscritta in quella data.\nAggiorna l'elenco: poi segna di nuovo.");
            Presenza riga = esistenti.computeIfAbsent(p.personaId(), k -> new Presenza(new Presenza.Chiave(lezioneId, g, k)));
            riga.segna(p.presente(), u.personaId());
            presenze.save(riga);
        }
        presenze.flush();
        return elenco(u, lezioneId, g);
    }

    /** Il turno si tiene in quella data: è il suo giorno (non saltato né spostato altrove), oppure è stato spostato lì. */
    static boolean siTiene(Lezione l, LocalDate g) {
        boolean spostataQui = l.getEccezioni().stream().anyMatch(e -> e.getTipo() == TipoEccezione.SPOSTATA && g.equals(e.getNuovaData()));
        if (spostataQui) return true;
        return l.cadeIl(g) && l.eccezioneIl(g).isEmpty();
    }

    private Lezione lezione(UUID id) {
        return lezioni.completa(id).orElseThrow(() -> new NonTrovato("Non si trova il turno: forse è stato tolto.\nAggiorna la pagina: poi scegli di nuovo il turno."));
    }

    private static UUID impianto(Lezione l) {
        return l.getCorso().getImpiantoId();
    }
}
