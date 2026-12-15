package it.leonexiii.gestionale.pianovasca;

import it.leonexiii.gestionale.identita.Utente;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * API pubblica del modulo per le campagne di iscrizione (ADR 0026): turni di un corso con i posti, esiti di fine stagione,
 * livello successivo, passaggi di livello in attesa, e le azioni che cambiano le iscrizioni e le liste d'attesa.
 *
 * È solo una facciata: le regole (posti, soprannumero, uscita dalla lista d'attesa, passaggi) restano in
 * {@code IscrizioniService} e {@code AttesaService}. Le azioni chiedono l'utente e i permessi sono quelli di sempre
 * («Iscrizioni» nell'impianto del corso); le letture non li controllano, li controlla il modulo che le usa.
 *
 * Attenzione: se un'azione lancia un'eccezione (es. {@code Conflitto} «turno pieno») la transazione del chiamante è già
 * segnata da annullare: chi la intercetta e prosegue riceve poi {@code UnexpectedRollbackException} al commit.
 * Controlla prima (posti, {@link #turniDelCorso}) o usa una transazione separata.
 */
@Service
public class Iscrizioni {

    /** L'esito di fine stagione: passa al livello successivo o continua nello stesso (mai «bocciato»). */
    public enum Esito { PASSA, CONTINUA }

    /**
     * Un turno valido nel periodo, con i posti (null = senza limite). {@code iscritti} sono le persone iscritte nel giorno
     * chiesto, {@code occupati} quanti sono, {@code liberi} i posti meno gli occupati (negativo se in soprannumero).
     */
    public record Turno(UUID lezioneId, UUID corsoId, int giornoSettimana, LocalTime inizio, LocalTime fine, LocalDate validaDal,
                        LocalDate validaAl, Integer posti, List<UUID> iscritti, int occupati, Integer liberi) {}

    public record EsitoDato(UUID personaId, UUID corsoId, Esito esito) {}

    /** Un passaggio di livello durante l'anno ancora in attesa di un posto nel corso nuovo. */
    public record PassaggioInAttesa(UUID passaggioId, UUID personaId, UUID iscrizioneId, UUID daCorsoId, UUID aCorsoId) {}

    public record IscrizioneFatta(UUID iscrizioneId, UUID lezioneId, UUID personaId, LocalDate dal) {}

    /** Un corso, quanto serve alle campagne. */
    public record CorsoBreve(UUID id, String nome, UUID impiantoId, String colore, Integer etaDa, Integer etaA, UUID livelloSuccessivoId, boolean attivo) {}

    /** Un'iscrizione (di qualsiasi data) con il suo turno e il corso. {@code al} null = senza fine. */
    public record IscrizioneAttiva(UUID iscrizioneId, UUID lezioneId, UUID corsoId, UUID personaId, LocalDate dal, LocalDate al) {}

    /** Una persona iscritta a un turno di un corso dell'impianto. */
    public record PersonaInCorso(UUID personaId, UUID corsoId) {}

    /** Un turno a cui una persona è iscritta: dove e quando, con il corso. */
    public record TurnoDiPersona(UUID personaId, UUID lezioneId, UUID corsoId, String corso, int giornoSettimana, LocalTime inizio, LocalTime fine) {}

    /** L'ultimo esito di fine stagione di una persona in un corso dell'impianto. */
    public record EsitoDiPersona(UUID personaId, UUID corsoId, Esito esito) {}

    public record VoceInAttesa(UUID attesaId, UUID lezioneId, UUID personaId, int posizione) {}

    /**
     * Da dove arriva una voce di lista d'attesa che nasce da una campagna (ADR 0026, fase 4): la richiesta, il suo codice di
     * domanda, la posizione in graduatoria al momento del passaggio e «aspetta fino al» (null = finché non la si toglie).
     */
    public record OrigineCampagna(UUID richiestaId, String codice, int ordine, LocalDate finoAl) {}

    private final LezioneRepository lezioni;
    private final CorsoRepository corsi;
    private final IscrizioneRepository iscrizioni;
    private final EsitoLivelloRepository esiti;
    private final PassaggioLivelloRepository passaggi;
    private final IscrizioniService iscrizioniService;
    private final AttesaService attesaService;

    Iscrizioni(LezioneRepository lezioni, CorsoRepository corsi, IscrizioneRepository iscrizioni, EsitoLivelloRepository esiti,
               PassaggioLivelloRepository passaggi, IscrizioniService iscrizioniService, AttesaService attesaService) {
        this.lezioni = lezioni;
        this.corsi = corsi;
        this.iscrizioni = iscrizioni;
        this.esiti = esiti;
        this.passaggi = passaggi;
        this.iscrizioniService = iscrizioniService;
        this.attesaService = attesaService;
    }

    /**
     * I turni del corso validi in almeno un giorno del periodo {@code dal}..{@code al}, con gli iscritti nel {@code giorno}
     * e i posti: in ordine di giorno della settimana e ora. Un corso spento non ha turni. Le date saltate di un turno sono
     * eccezioni di un singolo giorno (il turno resta valido e i posti non cambiano): non si scartano.
     */
    @Transactional(readOnly = true)
    public List<Turno> turniDelCorso(UUID corsoId, LocalDate dal, LocalDate al, LocalDate giorno) {
        List<Lezione> validi = lezioni.deiCorsi(List.of(corsoId)).stream().filter(l -> l.getCorso().isAttivo())
            .filter(l -> !l.getValidaDal().isAfter(al) && (l.getValidaAl() == null || !l.getValidaAl().isBefore(dal))).toList();
        if (validi.isEmpty()) return List.of();
        Map<UUID, List<UUID>> presenti = iscrizioni.nelPeriodo(validi.stream().map(Lezione::getId).toList(), giorno, giorno).stream()
            .collect(Collectors.groupingBy(Iscrizione::getLezioneId, Collectors.mapping(Iscrizione::getPersonaId, Collectors.toList())));
        return validi.stream().map(l -> {
                List<UUID> iscritti = presenti.getOrDefault(l.getId(), List.of());
                Integer posti = l.getPosti();
                return new Turno(l.getId(), l.getCorso().getId(), l.getGiornoSettimana(), l.getInizio(), l.getFine(), l.getValidaDal(), l.getValidaAl(),
                    posti, iscritti, iscritti.size(), posti == null ? null : posti - iscritti.size());
            })
            .sorted(Comparator.comparingInt(Turno::giornoSettimana).thenComparing(Turno::inizio)).toList();
    }

    /** I turni indicati (anche di corsi spenti) con gli iscritti nel giorno e i posti; in ordine di giorno della settimana e ora. */
    @Transactional(readOnly = true)
    public List<Turno> turniPerId(Collection<UUID> lezioniIds, LocalDate giorno) {
        if (lezioniIds.isEmpty()) return List.of();
        List<Lezione> trovati = lezioni.findAllById(lezioniIds).stream().toList();
        Map<UUID, List<UUID>> presenti = iscrizioni.nelPeriodo(trovati.stream().map(Lezione::getId).toList(), giorno, giorno).stream()
            .collect(Collectors.groupingBy(Iscrizione::getLezioneId, Collectors.mapping(Iscrizione::getPersonaId, Collectors.toList())));
        return trovati.stream().map(l -> {
                List<UUID> iscritti = presenti.getOrDefault(l.getId(), List.of());
                Integer posti = l.getPosti();
                return new Turno(l.getId(), l.getCorso().getId(), l.getGiornoSettimana(), l.getInizio(), l.getFine(), l.getValidaDal(), l.getValidaAl(),
                    posti, iscritti, iscritti.size(), posti == null ? null : posti - iscritti.size());
            })
            .sorted(Comparator.comparingInt(Turno::giornoSettimana).thenComparing(Turno::inizio)).toList();
    }

    /** I corsi indicati; chi non esiste non compare. */
    @Transactional(readOnly = true)
    public List<CorsoBreve> corsi(Collection<UUID> corsiIds) {
        if (corsiIds.isEmpty()) return List.of();
        return corsi.findAllById(corsiIds).stream().map(c -> new CorsoBreve(c.getId(), c.getNome(), c.getImpiantoId(), c.getColore(),
            c.getEtaDa(), c.getEtaA(), c.getLivelloSuccessivoId(), c.isAttivo())).toList();
    }

    /** Le iscrizioni ai turni dei corsi indicati attive nel giorno. */
    @Transactional(readOnly = true)
    public List<IscrizioneAttiva> iscrizioniAttive(Collection<UUID> corsiIds, LocalDate giorno) {
        if (corsiIds.isEmpty()) return List.of();
        Map<UUID, UUID> corsoDelTurno = new HashMap<>();
        lezioni.deiCorsi(corsiIds).forEach(l -> corsoDelTurno.put(l.getId(), l.getCorso().getId()));
        if (corsoDelTurno.isEmpty()) return List.of();
        return iscrizioni.nelPeriodo(corsoDelTurno.keySet(), giorno, giorno).stream()
            .map(i -> new IscrizioneAttiva(i.getId(), i.getLezioneId(), corsoDelTurno.get(i.getLezioneId()), i.getPersonaId(), i.getDal(), i.getAl())).toList();
    }

    /** Le iscrizioni indicate, di qualsiasi data; chi non esiste non compare. */
    @Transactional(readOnly = true)
    public List<IscrizioneAttiva> iscrizioniPerId(Collection<UUID> ids) {
        if (ids.isEmpty()) return List.of();
        List<Iscrizione> trovate = iscrizioni.findAllById(ids);
        Map<UUID, UUID> corsoDelTurno = new HashMap<>();
        lezioni.findAllById(trovate.stream().map(Iscrizione::getLezioneId).distinct().toList()).forEach(l -> corsoDelTurno.put(l.getId(), l.getCorso().getId()));
        return trovate.stream()
            .map(i -> new IscrizioneAttiva(i.getId(), i.getLezioneId(), corsoDelTurno.get(i.getLezioneId()), i.getPersonaId(), i.getDal(), i.getAl())).toList();
    }

    /** Gli esiti di fine stagione dati nei corsi indicati. */
    @Transactional(readOnly = true)
    public List<EsitoDato> esiti(UUID stagioneId, Collection<UUID> corsiIds) {
        if (corsiIds.isEmpty()) return List.of();
        return esiti.findByStagioneIdAndCorsoIdIn(stagioneId, corsiIds).stream()
            .map(e -> new EsitoDato(e.getPersonaId(), e.getCorsoId(), Esito.valueOf(e.getEsito().name()))).toList();
    }

    /** Per ogni corso indicato che ne ha uno, il corso del livello successivo. */
    @Transactional(readOnly = true)
    public Map<UUID, UUID> livelliSuccessivi(Collection<UUID> corsiIds) {
        Map<UUID, UUID> out = new HashMap<>();
        if (corsiIds.isEmpty()) return out;
        corsi.findAllById(corsiIds).forEach(c -> {
            if (c.getLivelloSuccessivoId() != null) out.put(c.getId(), c.getLivelloSuccessivoId());
        });
        return out;
    }

    /** I passaggi di livello ancora in attesa di posto, per le persone indicate. */
    @Transactional(readOnly = true)
    public List<PassaggioInAttesa> passaggiInAttesa(Collection<UUID> personeIds) {
        if (personeIds.isEmpty()) return List.of();
        List<UUID> sue = iscrizioni.findByPersonaIdIn(personeIds).stream().map(Iscrizione::getId).toList();
        if (sue.isEmpty()) return List.of();
        return passaggi.aperti(sue).stream()
            .map(p -> new PassaggioInAttesa(p.getId(), p.getPersonaId(), p.getIscrizioneId(), p.getDaCorsoId(), p.getACorsoId())).toList();
    }

    /**
     * Iscrive la persona al turno dal giorno indicato (oggi se manca). Se i posti sono finiti serve {@code soprannumero}
     * confermato, altrimenti 409 «turno pieno»; la persona esce dalla lista d'attesa del turno e chiude un passaggio di livello.
     */
    @Transactional
    public IscrizioneFatta iscrivi(Utente u, UUID lezioneId, UUID personaId, LocalDate dal, boolean soprannumero) {
        return iscrivi(u, lezioneId, personaId, dal, null, soprannumero);
    }

    /** Come sopra, con l'ultimo giorno di frequenza (null = senza fine). */
    @Transactional
    public IscrizioneFatta iscrivi(Utente u, UUID lezioneId, UUID personaId, LocalDate dal, LocalDate al, boolean soprannumero) {
        var i = iscrizioniService.iscrivi(u, lezioneId, new IscrizioniService.NuovaIscrizione(personaId, null, dal, soprannumero), al);
        return new IscrizioneFatta(i.iscrizioneId(), lezioneId, i.personaId(), i.dal());
    }

    /**
     * Prende il lock sulle righe dei turni (in ordine di id): chi occupa un posto, dalla scheda o da una campagna, lo fa uno alla
     * volta. Da chiamare prima di contare i posti, dentro la transazione dell'azione.
     */
    @Transactional
    public void bloccaTurni(java.util.Collection<UUID> lezioni) {
        iscrizioniService.blocca(lezioni);
    }

    /** Ultimo giorno di frequenza di un'iscrizione (permesso «Iscrizioni» nell'impianto del turno). */
    @Transactional
    public void terminaIscrizione(Utente u, UUID iscrizioneId, LocalDate ultimoGiorno) {
        iscrizioniService.termina(u, iscrizioneId, new IscrizioniService.Termine(ultimoGiorno));
    }

    /** Toglie un'iscrizione non ancora iniziata (il posto si libera); se è già iniziata 409. */
    @Transactional
    public void togliIscrizioneNonIniziata(Utente u, UUID iscrizioneId) {
        iscrizioniService.togliNonIniziata(u, iscrizioneId);
    }

    /** Mette la persona in lista d'attesa del turno, in coda per ordine di arrivo (come si fa dalla pagina delle liste). */
    @Transactional
    public VoceInAttesa aggiungiInAttesa(Utente u, UUID personaId, UUID lezioneId, String nota) {
        return aggiungiInAttesa(u, personaId, lezioneId, nota, null);
    }

    /**
     * Mette la persona in lista d'attesa del turno per una richiesta di campagna: la voce tiene richiesta, codice, posizione in
     * graduatoria e «fino al», e nella lista sta dopo i passaggi di livello e prima delle voci senza campagna (ordine D6). Se la
     * persona è già in lista per quel turno la voce esistente non si duplica: prende i dati della campagna. Permesso «Iscrizioni».
     */
    @Transactional
    public VoceInAttesa aggiungiInAttesa(Utente u, UUID personaId, UUID lezioneId, String nota, OrigineCampagna origine) {
        var v = attesaService.aggiungi(u, lezioneId, new AttesaService.NuovaAttesa(personaId, null, nota), origine);
        return new VoceInAttesa(v.id(), lezioneId, v.personaId(), v.posizione());
    }

    /**
     * Iscrive la persona al turno senza utente né permesso (le azioni «del gestionale»: oggi solo l'acconto di una campagna pagato).
     * I posti sono già tenuti da chi ha accettato: il soprannumero sul turno ammesso è permesso. La persona esce dalla lista
     * d'attesa del turno. Da {@code dal} (oggi se manca) a {@code al} (null = senza fine).
     */
    @Transactional
    public IscrizioneFatta iscriviDalGestionale(UUID lezioneId, UUID personaId, LocalDate dal, LocalDate al) {
        var i = iscrizioniService.iscriviDalGestionale(lezioneId, personaId, dal, al);
        return new IscrizioneFatta(i.iscrizioneId(), lezioneId, i.personaId(), i.dal());
    }

    /** Le iscrizioni (persona e corso) a turni di corsi dell'impianto che si accavallano con {@code dal}..{@code al}, per le persone indicate. */
    @Transactional(readOnly = true)
    public List<PersonaInCorso> iscrizioniNellImpianto(UUID impiantoId, LocalDate dal, LocalDate al, Collection<UUID> persone) {
        if (persone.isEmpty()) return List.of();
        return iscrizioni.nellImpianto(impiantoId, persone, dal, al).stream().map(r -> new PersonaInCorso((UUID) r[0], (UUID) r[1])).toList();
    }

    /** Le persone (tra quelle indicate) iscritte a un turno di un corso dell'impianto in un giorno qualsiasi di {@code dal}..{@code al}. */
    @Transactional(readOnly = true)
    public java.util.Set<UUID> personeIscritteNellImpianto(UUID impiantoId, LocalDate dal, LocalDate al, Collection<UUID> persone) {
        return iscrizioniNellImpianto(impiantoId, dal, al, persone).stream().map(PersonaInCorso::personaId).collect(Collectors.toSet());
    }

    /**
     * I turni a cui le persone indicate sono iscritte (corsi dell'impianto), in un giorno qualsiasi di {@code dal}..{@code al}: per ogni
     * iscrizione persona, turno, corso, giorno della settimana e orario. Una sola query per tutte le persone.
     */
    @Transactional(readOnly = true)
    public List<TurnoDiPersona> turniDellePersone(UUID impiantoId, LocalDate dal, LocalDate al, Collection<UUID> persone) {
        if (persone.isEmpty()) return List.of();
        return iscrizioni.turniNellImpianto(impiantoId, persone, dal, al).stream()
            .map(r -> new TurnoDiPersona((UUID) r[0], (UUID) r[1], (UUID) r[2], (String) r[3], ((Number) r[4]).intValue(), (LocalTime) r[5], (LocalTime) r[6])).toList();
    }

    /**
     * Per ogni persona che ne ha uno, l'ultimo esito di fine stagione dato nella stagione indicata in un corso dell'impianto
     * (se ne ha più d'uno vale l'ultimo deciso). Una sola query per tutte le persone.
     */
    @Transactional(readOnly = true)
    public List<EsitoDiPersona> esitiDellePersone(UUID impiantoId, UUID stagioneId, Collection<UUID> persone) {
        if (persone.isEmpty() || stagioneId == null) return List.of();
        List<EsitoLivello> trovati = esiti.findByStagioneIdAndPersonaIdIn(stagioneId, persone);
        if (trovati.isEmpty()) return List.of();
        Map<UUID, UUID> impiantoDelCorso = new HashMap<>();
        corsi.findAllById(trovati.stream().map(EsitoLivello::getCorsoId).distinct().toList()).forEach(c -> impiantoDelCorso.put(c.getId(), c.getImpiantoId()));
        Map<UUID, EsitoLivello> ultimo = new HashMap<>();
        for (EsitoLivello e : trovati) {
            if (!impiantoId.equals(impiantoDelCorso.get(e.getCorsoId()))) continue;
            ultimo.merge(e.getPersonaId(), e, (a, b) -> b.getDecisoIl().isAfter(a.getDecisoIl()) ? b : a);
        }
        return ultimo.values().stream().map(e -> new EsitoDiPersona(e.getPersonaId(), e.getCorsoId(), Esito.valueOf(e.getEsito().name()))).toList();
    }
}
