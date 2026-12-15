package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * «Metti in lista d'attesa…» (fase 4, R3): una richiesta nuova in graduatoria o scaduta entra nelle liste d'attesa dei turni scelti,
 * con codice, posizione in graduatoria e «aspetta fino al», e la richiesta passa a «in attesa». Tutto o niente. La stessa operazione
 * serve alla chiusura della campagna per le richieste rimaste.
 */
@Service
class AttesaCampagneService {

    private final Contesto ctx;
    private final AzioniService azioni;
    private final RichiesteCampagnaRepository richieste;
    private final GraduatoriaService graduatoria;
    private final Iscrizioni iscrizioni;
    private final Storico storico;
    private final Clock orologio;

    AttesaCampagneService(Contesto ctx, AzioniService azioni, RichiesteCampagnaRepository richieste, GraduatoriaService graduatoria, Iscrizioni iscrizioni, Storico storico,
                          Clock orologio) {
        this.ctx = ctx;
        this.azioni = azioni;
        this.richieste = richieste;
        this.graduatoria = graduatoria;
        this.iscrizioni = iscrizioni;
        this.storico = storico;
        this.orologio = orologio;
    }

    @Transactional
    Dto.Richiesta mettiInAttesa(Utente u, UUID richiestaId, Dto.AttesaInput in) {
        AzioniService.K k = azioni.apri(u, richiestaId, false);
        Richiesta r = k.r();
        if (r.getTipo() != TipoRichiesta.NUOVA || (r.getStato() != StatoRichiesta.IN_GRADUATORIA && r.getStato() != StatoRichiesta.SCADUTA))
            throw new Conflitto("Non si può mettere in lista d'attesa: la richiesta è " + (r.getTipo() == TipoRichiesta.NUOVA ? r.getStato().testo() : "una riconferma") + ".\n"
                + "In lista d'attesa va solo una richiesta nuova in graduatoria o scaduta: aggiorna la pagina se è cambiato.", "STATO_NON_VALIDO");
        if (in == null) throw new IllegalArgumentException("Non si può mettere in lista d'attesa: manca il contenuto.\nRicarica la pagina: poi riprova.");
        LocalDate oggi = k.f().oggi();
        if (in.finoAl() != null && in.finoAl().isBefore(oggi))
            throw new IllegalArgumentException("Non si può mettere in lista d'attesa: «aspetta fino al» è già passato.\nScegli un giorno da oggi in poi: oppure lascialo vuoto.");
        String nota = AzioniService.nota(in.nota());
        List<Contesto.TurnoPosti> validi = ctx.turniDelCorso(k.c(), r.getCorsoId(), k.f());
        List<UUID> turni = in.turni();
        if (turni == null || turni.isEmpty())
            throw new IllegalArgumentException("Non si può mettere in lista d'attesa: non hai scelto nessun turno.\nScegli almeno un turno: poi riprova.");
        AzioniService.validaTurni(turni, validi);
        GraduatoriaService.Calcolo calcolo = graduatoria.calcola(k.c(), k.f(), r.getCorsoId());
        metti(u, k.c(), k.f(), r, validi, turni, in.finoAl(), nota, ordine(calcolo, r));
        richieste.flush();
        return azioni.esito(u, k);
    }

    /** La posizione in graduatoria della richiesta (almeno 1), per l'ordine nelle liste. */
    static int ordine(GraduatoriaService.Calcolo calcolo, Richiesta r) {
        Graduatoria.Posizionata p = calcolo == null ? null : calcolo.esito().di(r.getId());
        return p == null || p.posizione() == null ? 1 : Math.max(1, p.posizione());
    }

    /** I turni da mettere in lista di base: le preferenze non rifiutate, o tutti i turni del corso con «qualsiasi turno». */
    static List<UUID> turniDiBase(Richiesta r, List<Contesto.TurnoPosti> validi) {
        List<UUID> tutti = validi.stream().map(Contesto.TurnoPosti::lezioneId).toList();
        if (r.isQualsiasiTurno() || r.getPreferenze().isEmpty()) return tutti.stream().filter(l -> !r.getTurniEsclusi().contains(l)).toList();
        return r.getPreferenze().stream().filter(tutti::contains).filter(l -> !r.getTurniEsclusi().contains(l)).toList();
    }

    /** L'operazione vera: la bozza sparisce, una voce per turno, lo stato e lo storico. Il chiamante ha già bloccato la campagna. */
    void metti(Utente u, Campagna c, Contesto.Finestra f, Richiesta r, List<Contesto.TurnoPosti> validi, List<UUID> turni, LocalDate finoAl, String nota, int ordine) {
        azioni.togliBozzaDiNuova(r);
        for (UUID l : new LinkedHashSet<>(turni))
            iscrizioni.aggiungiInAttesa(u, r.getPersonaId(), l, nota, new Iscrizioni.OrigineCampagna(r.getId(), r.getCodice(), ordine, finoAl));
        r.passaA(StatoRichiesta.IN_ATTESA, "mettere in lista d'attesa");
        r.aspettaFinoAl(finoAl);
        Map<UUID, Contesto.TurnoPosti> perId = validi.stream().collect(Collectors.toMap(Contesto.TurnoPosti::lezioneId, t -> t));
        List<String> nomi = new ArrayList<>();
        for (UUID l : new LinkedHashSet<>(turni)) {
            Contesto.TurnoPosti t = perId.get(l);
            if (t != null) nomi.add(t.turno().giornoSettimana() >= 1 ? java.time.DayOfWeek.of(t.turno().giornoSettimana()).getDisplayName(TextStyle.SHORT, Locale.ITALIAN) + " " + t.turno().inizio() : "?");
        }
        String testo = "Liste d'attesa: " + String.join(", ", nomi) + (finoAl == null ? "" : " · fino al " + finoAl.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy")))
            + (nota == null ? "" : " · " + nota);
        storico.scrivi(r.getId(), TipoEvento.IN_ATTESA, u, f.oggi(), null, testo.length() > 600 ? testo.substring(0, 600) : testo, false);
    }
}
