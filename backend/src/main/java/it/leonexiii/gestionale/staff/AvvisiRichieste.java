package it.leonexiii.gestionale.staff;

import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.notifiche.Avvisi;
import it.leonexiii.gestionale.notifiche.Avvisi.Collegamento;
import it.leonexiii.gestionale.notifiche.Avvisi.NuovoAvviso;
import it.leonexiii.gestionale.notifiche.TipoAvviso;
import it.leonexiii.gestionale.struttura.Impianti;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Gli avvisi della campanella per le richieste dei turni (ADR 0039, brief §3.2 S1). Si chiama dentro la transazione
 * della richiesta: gli avvisi nascono e si ritirano dopo il commit, e un errore non fa mai fallire la richiesta.
 */
@Component
class AvvisiRichieste {

    private static final String[] GIORNI = {"lun", "mar", "mer", "gio", "ven", "sab", "dom"};
    private static final DateTimeFormatter ORA = DateTimeFormatter.ofPattern("HH:mm");
    private static final DateTimeFormatter GIORNO_MESE = DateTimeFormatter.ofPattern("dd/MM");

    private final Avvisi avvisi;
    private final Persone persone;
    private final Impianti impianti;

    AvvisiRichieste(Avvisi avvisi, Persone persone, Impianti impianti) {
        this.avvisi = avvisi;
        this.persone = persone;
        this.impianti = impianti;
    }

    /** «gio 17/12» */
    static String giorno(LocalDate d) {
        return GIORNI[d.getDayOfWeek().getValue() - 1] + " " + d.format(GIORNO_MESE);
    }

    /** «gio 17/12 · 17:00–20:00 · Piscina grande» */
    static String turno(Turno t) {
        return giorno(t.getData()) + " · " + t.getInizio().format(ORA) + "–" + t.getFine().format(ORA) + " · " + t.nomePostazione();
    }

    String luogo(UUID impiantoId) {
        return impianti.tutti().stream().filter(i -> i.id().equals(impiantoId)).map(Impianti.ImpiantoBreve::nome).findFirst().orElse(null);
    }

    private String nome(UUID personaId) {
        return persone.nomiCompleti(List.of(personaId)).getOrDefault(personaId, "Un collega");
    }

    void nuova(RichiestaTurno r) {
        switch (r.getTipo()) {
            case CAMBIO_ORARIO -> daGestire(r, "APPROVARE", nome(r.getRichiedenteId()) + " chiede un cambio orario",
                turno(r.getTurno()) + " · nuovo orario " + r.getNuovoInizio().format(ORA) + "–" + r.getNuovoFine().format(ORA));
            case SOSTITUZIONE -> {
                if (r.getCollegaId() == null) daGestire(r, "APERTA", nome(r.getRichiedenteId()) + " cerca un sostituto", turno(r.getTurno()));
                else perTe(r, r.getCollegaId(), nome(r.getRichiedenteId()) + " ti chiede una sostituzione");
            }
            case SCAMBIO -> perTe(r, r.getCollegaId(), nome(r.getRichiedenteId()) + " ti propone uno scambio");
        }
    }

    /** Il collega ha accettato: sostituzione e scambio passano all'approvazione (o, se l'ha proposta il coordinatore, sono già approvate). */
    void accettata(RichiestaTurno r) {
        ritiraTutti(r);
        String richiedente = nome(r.getRichiedenteId());
        String collega = nome(r.getCollegaId());
        String titolo = r.getTipo() == TipoRichiesta.SCAMBIO ? richiedente + " e " + collega + " chiedono uno scambio" : collega + " prende il turno di " + richiedente;
        daGestire(r, "APPROVARE", titolo, turno(r.getTurno()));
    }

    /** Il coordinatore propone la sostituzione a un collega: la richiesta torna in attesa del collega. */
    void proposta(RichiestaTurno r) {
        ritiraTutti(r);
        perTe(r, r.getCollegaId(), "Ti è proposta una sostituzione");
    }

    void approvata(RichiestaTurno r) {
        ritiraTutti(r);
        decisa(r, "La tua richiesta è stata approvata");
    }

    void senzaSostituto(RichiestaTurno r) {
        ritiraTutti(r);
        decisa(r, "Nessun sostituto: il turno resta da assegnare");
    }

    /** Il collega rifiuta: lo scambio si chiude; la sostituzione torna aperta a tutti. */
    void rifiutata(RichiestaTurno r) {
        ritiraTutti(r);
        if (r.getStato() == StatoRichiesta.RESPINTA) decisa(r, nome(r.getCollegaId()) + " ha rifiutato lo scambio");
        else daGestire(r, "APERTA", nome(r.getRichiedenteId()) + " cerca un sostituto", turno(r.getTurno()));
    }

    /** La richiesta non è più da gestire né da rispondere (annullata, chiusa dal programma, decisa). */
    /** Il turno non è più scoperto (assegnato, annullato, modificato o con la postazione eliminata): l'avviso sparisce subito. */
    void ritiraScoperto(Turno t) {
        avvisi.ritira(TipoAvviso.TURNO_SCOPERTO, t.getId());
    }

    void ritiraTutti(RichiestaTurno r) {
        avvisi.ritira(TipoAvviso.RICHIESTA_DA_GESTIRE, r.getId());
        avvisi.ritira(TipoAvviso.RICHIESTA_PER_TE, r.getId());
    }

    private void daGestire(RichiestaTurno r, String fase, String titolo, String testo) {
        Turno t = r.getTurno();
        avvisi.crea(TipoAvviso.RICHIESTA_DA_GESTIRE, new NuovoAvviso("RICHIESTA_DA_GESTIRE:" + r.getId() + ":" + fase, r.getId(), titolo, testo,
            luogo(t.impiantoId()), new Collegamento("approva", r.getId().toString()), t.impiantoId(), null, r.getRichiedenteId(), null));
    }

    private void perTe(RichiestaTurno r, UUID collega, String titolo) {
        avvisi.crea(TipoAvviso.RICHIESTA_PER_TE, new NuovoAvviso("RICHIESTA_PER_TE:" + r.getId() + ":" + collega, r.getId(), titolo, turno(r.getTurno()),
            luogo(r.getTurno().impiantoId()), new Collegamento("richieste", r.getId().toString()), null, collega, null, null));
    }

    private void decisa(RichiestaTurno r, String titolo) {
        avvisi.crea(TipoAvviso.RICHIESTA_DECISA, new NuovoAvviso("RICHIESTA_DECISA:" + r.getId(), r.getId(), titolo, turno(r.getTurno()),
            luogo(r.getTurno().impiantoId()), new Collegamento("richieste", r.getId().toString()), null, r.getRichiedenteId(), null, null));
    }
}
