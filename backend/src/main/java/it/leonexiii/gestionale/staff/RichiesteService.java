package it.leonexiii.gestionale.staff;

import it.leonexiii.gestionale.condiviso.Avviso;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.PersonaBreve;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Cambi orario, sostituzioni e scambi. Percorso: chi chiede → (collega accetta) → coordinatore approva.
 * Gli effetti sui turni si applicano solo all'approvazione, in un'unica transazione.
 */
@Service
class RichiesteService {

    private static final ZoneId FUSO = ZoneId.of("Europe/Rome");

    record NuovaRichiesta(TipoRichiesta tipo, UUID turnoId, UUID collegaId, UUID turnoCollegaId,
                          LocalTime nuovoInizio, LocalTime nuovoFine, String messaggio) {}

    private final RichiestaRepository richieste;
    private final TurnoRepository turni;
    private final Persone persone;
    private final Permessi permessi;
    private final AvvisiRichieste avvisi;

    RichiesteService(RichiestaRepository richieste, TurnoRepository turni, Persone persone, Permessi permessi, AvvisiRichieste avvisi) {
        this.avvisi = avvisi;
        this.richieste = richieste;
        this.turni = turni;
        this.persone = persone;
        this.permessi = permessi;
    }

    @Transactional
    RichiestaDto crea(Utente u, NuovaRichiesta in) {
        if (in.tipo() == null) throw new IllegalArgumentException("Non si può inviare: manca il tipo di richiesta.\nScegli cambio orario, sostituzione o scambio: poi invia di nuovo.");
        Turno t = turno(in.turnoId());
        if (!u.personaId().equals(t.getPersonaId())) throw new AccessDeniedException("Non puoi chiedere: questo turno non è tuo.\nScegli uno dei tuoi turni: le richieste si fanno solo sui propri.");
        PianificazioneService.controllaPostazioneViva(t, "chiedere");
        controllaFuturo(t);
        RichiestaTurno r = switch (in.tipo()) {
            case CAMBIO_ORARIO -> RichiestaTurno.cambioOrario(t, u.personaId(), in.nuovoInizio(), in.nuovoFine(), in.messaggio());
            case SOSTITUZIONE -> {
                if (in.collegaId() != null) controllaCollega(in.collegaId(), u.personaId(), t);
                yield RichiestaTurno.sostituzione(t, u.personaId(), in.collegaId(), in.messaggio());
            }
            case SCAMBIO -> {
                if (in.turnoCollegaId() == null) throw new IllegalArgumentException("Non si può chiedere lo scambio: manca il turno del collega.\nScegli il turno del collega: è quello con cui vuoi scambiare.");
                Turno tc = turno(in.turnoCollegaId());
                if (tc.getPersonaId() == null || tc.getPersonaId().equals(u.personaId())) throw new IllegalArgumentException("Non si può chiedere lo scambio: serve il turno di un collega.\nScegli il turno di un altro collega: non il tuo e non uno scoperto.");
                if (!tc.impiantoId().equals(t.impiantoId())) throw new IllegalArgumentException("Non si può scambiare: i due turni sono di impianti diversi.\nScegli un turno dello stesso impianto: gli scambi valgono dentro un impianto.");
                PianificazioneService.controllaPostazioneViva(tc, "chiedere");
                controllaFuturo(tc);
                var sessi = persone.sessi(List.of(u.personaId(), tc.getPersonaId()));
                if (!tc.ammette(sessi.get(u.personaId())) || !t.ammette(sessi.get(tc.getPersonaId())))
                    throw new IllegalArgumentException("Non si può scambiare: una delle due postazioni è riservata all'altro sesso.\nScegli il turno di un'altra persona: lo scambio vale solo se entrambi possono lavorare sulla postazione dell'altro.");
                yield RichiestaTurno.scambio(t, u.personaId(), tc, in.messaggio());
            }
        };
        RichiestaTurno salvata = richieste.saveAndFlush(r);
        avvisi.nuova(salvata);
        return dto(salvata);
    }

    /** Le mie richieste e quelle in cui sono indicato come collega. */
    @Transactional(readOnly = true)
    List<RichiestaDto> mie(Utente u) {
        return dto(richieste.diPersona(u.personaId()));
    }

    /** Sostituzioni aperte a chiunque dello staff, esclusi i miei turni. */
    @Transactional(readOnly = true)
    List<RichiestaDto> aperte(Utente u) {
        Set<UUID> impianti = permessi.impiantiStaff(u);
        if (impianti.isEmpty()) return List.of();
        return dto(richieste.sostituzioniAperte(impianti).stream().filter(r -> !r.getRichiedenteId().equals(u.personaId())).toList());
    }

    /** Per coordinatori: le richieste negli stati indicati (default: da approvare) degli impianti gestiti. */
    @Transactional(readOnly = true)
    List<RichiestaDto> perStato(Utente u, Collection<StatoRichiesta> stati) {
        Set<UUID> impianti = permessi.impianti(u, Permesso.APPROVAZIONI);
        if (impianti.isEmpty()) return List.of();
        return dto(richieste.perStato(stati, impianti));
    }

    @Transactional
    RichiestaDto accetta(Utente u, UUID id) {
        RichiestaTurno r = richiesta(id);
        UUID io = u.personaId();
        switch (r.getTipo()) {
            case SOSTITUZIONE -> {
                if (r.getCollegaId() == null) controllaCollega(io, r.getRichiedenteId(), r.getTurno());
                else if (!r.getCollegaId().equals(io)) throw new AccessDeniedException("Non puoi accettare: la richiesta è rivolta a un altro collega.\nLascia che risponda lui: nessuno può accettare al posto di un altro.");
                Turno t = r.getTurno();
                // se l'ha proposta il coordinatore, un eventuale accavallamento l'ha già visto e confermato
                if (r.getPropostaDa() == null && turni.sovrapposto(io, t.getData(), t.getInizio(), t.getFine(), TurnoRepository.NESSUNO))
                    throw new Conflitto("Non puoi accettare: hai già un turno in quell'orario.\nPuoi rifiutare la richiesta: il turno resta a chi l'ha chiesta.");
            }
            case SCAMBIO -> {
                if (!io.equals(r.getCollegaId())) throw new AccessDeniedException("Non puoi accettare: la richiesta è rivolta a un altro collega.\nLascia che risponda lui: nessuno può accettare al posto di un altro.");
            }
            case CAMBIO_ORARIO -> throw new Conflitto("Non puoi accettare: un cambio orario non lo accetta un collega.\nAspetta l'approvazione: la decide il coordinatore.");
        }
        r.accettaDa(io);
        // proposta dal coordinatore: accettandola è già approvata
        if (r.getTipo() == TipoRichiesta.SOSTITUZIONE && r.getPropostaDa() != null) {
            applica(r, r.getPropostaDa(), null);
            avvisi.approvata(r);
        } else avvisi.accettata(r);
        return dto(r);
    }

    /** A chi si può proporre una sostituzione, con il turno che ha già in quell'orario (occupato = null se è libero). */
    record Candidato(PersonaBreve persona, String occupato) {}

    /** Lo staff dell'impianto tranne chi è assente: prima i liberi in quell'orario, poi chi è già in turno. */
    @Transactional(readOnly = true)
    List<Candidato> candidati(Utente u, UUID id) {
        RichiestaTurno r = richiesta(id);
        Turno t = r.getTurno();
        permessi.richiedi(u, Permesso.APPROVAZIONI, t.impiantoId());
        var staff = persone.conPermesso(Permesso.TURNI, t.impiantoId());
        var sessi = persone.sessi(staff.stream().map(PersonaBreve::id).toList());
        return staff.stream()
            .filter(p -> !p.id().equals(r.getRichiedenteId()) && t.ammette(sessi.get(p.id())))
            .map(p -> new Candidato(p, turni.diPersona(p.id(), t.getData(), t.getData()).stream()
                .filter(x -> x.pianificato() && x.getInizio().isBefore(t.getFine()) && x.getFine().isAfter(t.getInizio()))
                .findFirst().map(x -> x.getInizio() + "–" + x.getFine() + " · " + x.nomePostazione()).orElse(null)))
            .sorted(java.util.Comparator.comparing((Candidato c) -> c.occupato() != null).thenComparing(c -> c.persona().nome()))
            .toList();
    }

    /** Il coordinatore propone la sostituzione a un collega preciso; se è già in turno serve la conferma (forza). */
    @Transactional
    RichiestaDto proponi(Utente u, UUID id, UUID collegaId, boolean forza) {
        RichiestaTurno r = richiesta(id);
        permessi.richiedi(u, Permesso.APPROVAZIONI, r.getTurno().impiantoId());
        if (collegaId == null) throw new IllegalArgumentException("Non si può proporre: manca il collega.\nScegli a chi proporla: l'elenco mostra chi è libero in quell'orario.");
        Turno t = r.getTurno();
        controllaCollega(collegaId, r.getRichiedenteId(), t);
        if (!forza && turni.sovrapposto(collegaId, t.getData(), t.getInizio(), t.getFine(), TurnoRepository.NESSUNO))
            throw new Avviso("Attenzione: " + persone.nomiCompleti(List.of(collegaId)).getOrDefault(collegaId, "Il collega")
                + " ha già un turno in quell'orario.\nPuoi proporglielo lo stesso: se accetta, avrà due turni che si accavallano.");
        r.proponiA(collegaId, u.personaId());
        avvisi.proposta(r);
        return dto(r);
    }

    /** Nessuno può sostituire: la richiesta si chiude e il turno resta da assegnare (scoperto). */
    @Transactional
    RichiestaDto senzaSostituto(Utente u, UUID id, String nota) {
        RichiestaTurno r = richiesta(id);
        permessi.richiedi(u, Permesso.APPROVAZIONI, r.getTurno().impiantoId());
        Turno t = r.getTurno();
        if (t.pianificato() && r.getRichiedenteId().equals(t.getPersonaId())) t.assegna(null);
        r.lasciaScoperto(u.personaId(), nota == null || nota.isBlank() ? "Nessun sostituto: il turno resta da assegnare." : nota);
        turni.flush();
        avvisi.senzaSostituto(r);
        return dto(r);
    }

    @Transactional
    RichiestaDto rifiuta(Utente u, UUID id) {
        RichiestaTurno r = richiesta(id);
        if (r.getCollegaId() == null || !r.getCollegaId().equals(u.personaId())) throw new AccessDeniedException("Non puoi rifiutare: la richiesta non è rivolta a te.\nLascia che risponda il collega indicato: tu non c'entri con questa richiesta.");
        r.rifiutaDalCollega(u.personaId());
        avvisi.rifiutata(r);
        return dto(r);
    }

    @Transactional
    RichiestaDto annulla(Utente u, UUID id) {
        RichiestaTurno r = richiesta(id);
        if (!r.getRichiedenteId().equals(u.personaId())) throw new AccessDeniedException("Non puoi annullare: la richiesta l'ha fatta un'altra persona.\nChiedi a chi l'ha fatta di annullarla: solo lei può farlo.");
        r.annulla();
        avvisi.ritiraTutti(r);
        return dto(r);
    }

    /** copriBuco (solo cambio orario): l'orario lasciato libero diventa un turno scoperto da assegnare. */
    @Transactional
    RichiestaDto approva(Utente u, UUID id, String nota, boolean copriBuco) {
        RichiestaTurno r = richiesta(id);
        permessi.richiedi(u, Permesso.APPROVAZIONI, r.getTurno().impiantoId());
        if (r.getStato() != StatoRichiesta.IN_ATTESA_APPROVAZIONE) throw new Conflitto("Non si può approvare: la richiesta non è in attesa di approvazione.\nAggiorna l'elenco: potrebbe averla già gestita un altro coordinatore o averla annullata chi l'ha fatta.");
        Turno t = r.getTurno();
        LocalTime vecchioInizio = t.getInizio(), vecchiaFine = t.getFine();
        applica(r, u.personaId(), nota);
        if (copriBuco && r.getTipo() == TipoRichiesta.CAMBIO_ORARIO) {
            String nome = persone.nomiCompleti(List.of(r.getRichiedenteId())).getOrDefault(r.getRichiedenteId(), "?");
            for (LocalTime[] b : buchi(vecchioInizio, vecchiaFine, r.getNuovoInizio(), r.getNuovoFine()))
                if (turni.sullaPostazione(t.getPostazione().getId(), t.getData(), b[0], b[1], t.getId()).isEmpty())
                    turni.save(new Turno(t.getPostazione(), t.getData(), b[0], b[1], null, "Lasciato libero dal cambio orario di " + nome + ".", null));
            turni.flush();
        }
        avvisi.approvata(r);
        return dto(r);
    }

    /** Le parti del vecchio orario che il nuovo non copre più (prima e/o dopo). */
    static List<LocalTime[]> buchi(LocalTime vi, LocalTime vf, LocalTime ni, LocalTime nf) {
        List<LocalTime[]> out = new java.util.ArrayList<>();
        if (ni.isAfter(vi)) out.add(new LocalTime[] {vi, ni.isBefore(vf) ? ni : vf});
        if (nf.isBefore(vf)) out.add(new LocalTime[] {nf.isAfter(vi) ? nf : vi, vf});
        return out.stream().filter(b -> b[1].isAfter(b[0])).toList();
    }

    /** Applica la richiesta ai turni e la chiude come approvata. */
    private void applica(RichiestaTurno r, UUID decisore, String nota) {
        Turno t = r.getTurno();
        if (!t.pianificato() || !r.getRichiedenteId().equals(t.getPersonaId()))
            throw new Conflitto("Non si può applicare: il turno è cambiato dopo la richiesta.\nChi l'ha fatta può annullarla: potrà rifarla sul turno com'è adesso.");
        switch (r.getTipo()) {
            case CAMBIO_ORARIO -> {
                if (turni.sovrapposto(t.getPersonaId(), t.getData(), r.getNuovoInizio(), r.getNuovoFine(), t.getId()))
                    throw new Conflitto("Non si può approvare: con il nuovo orario si accavalla con un altro turno della stessa persona.\nChiedi a chi l'ha fatta di annullarla: potrà chiedere un orario diverso.");
                if (!turni.sullaPostazione(t.getPostazione().getId(), t.getData(), r.getNuovoInizio(), r.getNuovoFine(), t.getId()).isEmpty())
                    throw new Conflitto("Non si può approvare: con il nuovo orario si accavalla con un altro turno sulla stessa postazione.\nChiedi a chi l'ha fatta di annullarla: potrà chiedere un orario diverso.");
                t.cambiaOrario(r.getNuovoInizio(), r.getNuovoFine());
            }
            case SOSTITUZIONE -> {
                if (r.getPropostaDa() == null && turni.sovrapposto(r.getCollegaId(), t.getData(), t.getInizio(), t.getFine(), TurnoRepository.NESSUNO))
                    throw new Conflitto("Non si può approvare: il collega ha già un turno in quell'orario.\nChiedi a chi l'ha fatta di annullarla: potrà rivolgersi a un altro collega.");
                t.assegna(r.getCollegaId());
            }
            case SCAMBIO -> {
                Turno tc = r.getTurnoCollega();
                if (!tc.pianificato() || !r.getCollegaId().equals(tc.getPersonaId()))
                    throw new Conflitto("Non si può applicare: il turno del collega è cambiato dopo la richiesta.\nChiedi a chi l'ha fatta di annullarla: potrà proporre un nuovo scambio.");
                if (turni.sovrapposto(r.getRichiedenteId(), tc.getData(), tc.getInizio(), tc.getFine(), t.getId())
                    || turni.sovrapposto(r.getCollegaId(), t.getData(), t.getInizio(), t.getFine(), tc.getId()))
                    throw new Conflitto("Non si può approvare: dopo lo scambio qualcuno avrebbe due turni sovrapposti.\nChiedi a chi l'ha fatta di annullarla: potrà proporre un altro scambio.");
                tc.assegna(r.getRichiedenteId());
                t.assegna(r.getCollegaId());
            }
        }
        r.approva(decisore, nota);
        turni.flush();
    }

    @Transactional
    RichiestaDto respingi(Utente u, UUID id, String nota) {
        RichiestaTurno r = richiesta(id);
        permessi.richiedi(u, Permesso.APPROVAZIONI, r.getTurno().impiantoId());
        r.respingi(u.personaId(), nota);
        return dto(r);
    }

    // ── Supporto ────────────────────────────────────────────────────────────

    private void controllaCollega(UUID collega, UUID richiedente, Turno t) {
        if (collega.equals(richiedente)) throw new IllegalArgumentException("Non si può scegliere: il collega sei tu.\nScegli un collega diverso da te: oppure lascia la richiesta aperta a tutti.");
        if (!persone.haPermesso(collega, Permesso.TURNI, t.impiantoId())) throw new IllegalArgumentException("Non si può scegliere: il collega non fa parte dello staff dell'impianto.\nScegli una persona dello staff: l'elenco dei colleghi mostra chi può.");
        if (!t.getPostazione().ammette(persone.sessi(List.of(collega)).get(collega)))
            throw new IllegalArgumentException("Non si può assegnare: " + t.getPostazione().getNome() + " è " + PianificazioneService.riservata(t.getPostazione()) + ".\nScegli un altro collega: per quella postazione serve una persona che possa lavorarci.");
    }

    private static void controllaFuturo(Turno t) {
        if (!t.pianificato()) throw new Conflitto("Non si può chiedere: il turno è annullato.\nScegli un altro turno: le richieste valgono solo per i turni in programma.");
        if (t.getData().isBefore(LocalDate.now(FUSO))) throw new Conflitto("Non si può chiedere: il turno è già passato.\nScegli un turno futuro: le richieste valgono solo da oggi in poi.");
    }

    private Turno turno(UUID id) {
        if (id == null) throw new IllegalArgumentException("Non si può chiedere: manca il turno.\nScegli il turno: la richiesta riguarda un turno preciso.");
        return turni.findById(id).orElseThrow(() -> new NonTrovato("Turno non trovato."));
    }

    private RichiestaTurno richiesta(UUID id) {
        return richieste.conTurni(id).orElseThrow(() -> new NonTrovato("Richiesta non trovata."));
    }

    private RichiestaDto dto(RichiestaTurno r) {
        return dto(List.of(r)).getFirst();
    }

    private List<RichiestaDto> dto(List<RichiestaTurno> elenco) {
        Map<UUID, String> nomi = persone.nomiCompleti(elenco.stream()
            .flatMap(r -> Stream.of(r.getRichiedenteId(), r.getCollegaId(), r.getPropostaDa(), r.getTurno().getPersonaId(),
                r.getTurnoCollega() == null ? null : r.getTurnoCollega().getPersonaId()))
            .filter(Objects::nonNull).distinct().toList());
        return elenco.stream().map(r -> RichiestaDto.da(r, nomi)).toList();
    }
}
