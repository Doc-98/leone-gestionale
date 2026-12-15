package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.clienti.AbbonamentiListino;
import it.leonexiii.gestionale.clienti.Clienti;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Autorizzazioni;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.listino.Listino;
import it.leonexiii.gestionale.notifiche.Posta;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import it.leonexiii.gestionale.societa.Societa;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Le azioni sulle richieste (ADR 0026, §7): invio delle proposte, avviso, risposta della famiglia registrata dalla segreteria,
 * iscrizione, ripristino, scadenza a mano, cambio del corso, note e annullo. Ogni azione blocca prima la campagna, poi rilegge la
 * richiesta e conta i posti: due persone sull'ultimo posto si mettono in fila. Una che fallisce non salva niente.
 */
@Service
class AzioniService {

    private static final DateTimeFormatter DATA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final Contesto ctx;
    private final RichiesteCampagneService vista;
    private final RichiesteCampagnaRepository richieste;
    private final PropostaRepository proposte;
    private final Storico storico;
    private final Iscrizioni iscrizioni;
    private final AbbonamentiListino abbonamenti;
    private final Listino listino;
    private final Clienti clienti;
    private final Persone persone;
    private final Posta posta;
    private final Societa societa;
    private final Autorizzazioni autorizzazioni;
    private final Clock orologio;
    private final TransactionTemplate transazione;
    private final ImpostazioniCampagneService impostazioni;
    private final AccontoCampagne acconto;

    AzioniService(Contesto ctx, RichiesteCampagneService vista, RichiesteCampagnaRepository richieste, PropostaRepository proposte, Storico storico, Iscrizioni iscrizioni,
                  AbbonamentiListino abbonamenti, Listino listino, Clienti clienti, Persone persone, Posta posta, Societa societa,
                  Autorizzazioni autorizzazioni, Clock orologio, TransactionTemplate transazione, ImpostazioniCampagneService impostazioni, AccontoCampagne acconto) {
        this.acconto = acconto;
        this.transazione = transazione;
        this.impostazioni = impostazioni;
        this.ctx = ctx;
        this.vista = vista;
        this.richieste = richieste;
        this.proposte = proposte;
        this.storico = storico;
        this.iscrizioni = iscrizioni;
        this.abbonamenti = abbonamenti;
        this.listino = listino;
        this.clienti = clienti;
        this.persone = persone;
        this.posta = posta;
        this.societa = societa;
        this.autorizzazioni = autorizzazioni;
        this.orologio = orologio;
    }

    /** La richiesta, la sua campagna (bloccata) e le date. */
    record K(Campagna c, Richiesta r, Contesto.Finestra f) {}

    /** Blocca la campagna, poi rilegge la richiesta: lo stato che si vede è quello vero. {@code ancheInBozza}: nota e annullo valgono pure in bozza. */
    K apri(Utente u, UUID richiestaId, boolean ancheInBozza) {
        UUID campagnaId = richieste.campagnaDi(richiestaId).orElseThrow(() -> new NonTrovato("Non si trova la richiesta: forse è stata tolta.\nAggiorna la pagina: l'elenco è già cambiato."));
        Campagna c = ctx.bloccata(campagnaId);
        Richiesta r = vista.trova(richiestaId);
        ctx.richiediIscrizioni(u, c.getImpiantoId());
        if (!(ancheInBozza && c.getStato() != StatoCampagna.CHIUSA)) ctx.richiediAperta(c);
        Contesto.Finestra f = ctx.finestra(c);
        // le azioni che occupano un posto lo fanno uno alla volta, come l'iscrizione dalla scheda: lock sui turni del corso
        if (!ancheInBozza) ctx.bloccaCorso(r.getCorsoId(), f);
        return new K(c, r, f);
    }

    Proposta corrente(Richiesta r) {
        return proposte.findByRichiestaIdOrderByNumeroDesc(r.getId()).stream().findFirst().orElseThrow(() -> new IllegalStateException("La richiesta non ha proposte."));
    }

    Proposta correnteONull(Richiesta r) {
        return proposte.findByRichiestaIdOrderByNumeroDesc(r.getId()).stream().findFirst().orElse(null);
    }

    Dto.Richiesta esito(Utente u, K k) {
        return vista.dettaglio(u, k.r().getId());
    }

    // ── Invio ───────────────────────────────────────────────────────────────

    /** Un'email da spedire dopo il commit: le richieste sono già in «proposta», la posta parte solo se il salvataggio è andato. */
    record DaInviare(UUID richiestaId, UUID personaId, String destinatari, String oggetto, String testo, String nome) {}

    private record InvioPreparato(List<DaInviare> email, int aVoce, List<Dto.DaChiamare> daChiamare) {}

    /**
     * Invia le proposte. Le modifiche (richieste in «proposta», eventi) si salvano in una transazione; le email partono dopo il
     * commit, una per una: se il salvataggio fallisce non parte niente, e un'email che non parte non annulla il resto (la richiesta
     * resta «proposta» con una nota e finisce nell'elenco di chi va chiamato).
     */
    Dto.EsitoInvio invio(Utente u, UUID campagnaId, Dto.InvioInput in) {
        InvioPreparato fase = transazione.execute(st -> preparaInvio(u, campagnaId, in));
        int inviate = 0, nonInviate = 0;
        List<Dto.DaChiamare> daChiamare = new ArrayList<>(fase.daChiamare());
        List<DaInviare> fallite = new ArrayList<>();
        for (DaInviare d : fase.email()) {
            Posta.Esito e = posta.invia(d.personaId(), d.destinatari(), d.oggetto(), d.testo(), u.personaId());
            if (e.stato() == Posta.Stato.INVIATA) inviate++;
            else if (e.stato() == Posta.Stato.NON_INVIATA) nonInviate++;
            else {
                fallite.add(d);
                daChiamare.add(new Dto.DaChiamare(d.richiestaId(), d.nome()));
            }
        }
        if (!fallite.isEmpty())
            transazione.executeWithoutResult(st -> fallite.forEach(d -> storico.scrivi(d.richiestaId(), TipoEvento.NOTA, u, null, Canale.EMAIL,
                "L'email non è partita: avvisa la famiglia a voce o per telefono.", false)));
        return new Dto.EsitoInvio(inviate, fase.aVoce(), nonInviate, daChiamare);
    }

    private InvioPreparato preparaInvio(Utente u, UUID campagnaId, Dto.InvioInput in) {
        Campagna c = ctx.bloccata(campagnaId);
        ctx.richiediIscrizioni(u, c.getImpiantoId());
        ctx.richiediAperta(c);
        LocalDate oggi = ctx.oggi();
        if (in == null || in.richieste() == null || in.richieste().isEmpty())
            throw new IllegalArgumentException("Non si possono inviare le proposte: non hai scelto nessuna richiesta.\nSpunta almeno una richiesta da proporre: poi invia di nuovo.");
        boolean email = "EMAIL".equals(in.modo());
        if (!email && !"A_VOCE".equals(in.modo()))
            throw new IllegalArgumentException("Non si possono inviare le proposte: manca il modo.\nScegli «email» oppure «a voce»: poi invia di nuovo.");
        if (in.scadeIl() != null && in.scadeIl().isBefore(oggi))
            throw new IllegalArgumentException("Non si possono inviare le proposte: la scadenza è già passata.\nScegli una scadenza da oggi in poi: poi invia di nuovo.");
        // senza testo scritto (oggetto e testo entrambi vuoti) vale il testo di partenza del tipo; scritto, uno solo dei due non basta
        boolean testoSuo = in.oggetto() != null || in.testo() != null;
        if (email && testoSuo && (in.oggetto() == null || in.oggetto().isBlank() || in.testo() == null || in.testo().isBlank()))
            throw new IllegalArgumentException("Non si può inviare l'email: l'oggetto o il testo è vuoto.\nScrivili entrambi: oppure lasciali vuoti entrambi per usare il testo di partenza.");
        Canale canale = in.canale();
        if (!email) {
            if (canale != Canale.TELEFONO && canale != Canale.SPORTELLO)
                throw new IllegalArgumentException("Non si può registrare l'avviso a voce: manca il canale.\nScegli «telefono» o «sportello»: poi registra di nuovo.");
            giornoValido(in.giorno(), oggi);
        }
        List<Richiesta> rs = new ArrayList<>();
        for (UUID id : new LinkedHashSet<>(in.richieste())) {
            Richiesta r = richieste.findById(id).orElse(null);
            if (r == null || !r.getCampagnaId().equals(c.getId()))
                throw new IllegalArgumentException("Non si possono inviare le proposte: una richiesta non è di questa campagna.\nAggiorna l'elenco: poi scegli di nuovo le richieste.");
            // una nuova in graduatoria si invia dalla sua bozza (fase 3); le altre devono essere «da proporre»
            if (r.getTipo() == TipoRichiesta.NUOVA && r.getStato() == StatoRichiesta.IN_GRADUATORIA) {
                rs.add(r);
                continue;
            }
            r.getStato().controllaPassaggio(StatoRichiesta.PROPOSTA, "inviare la proposta");
            if (r.getStato() != StatoRichiesta.DA_PROPORRE)
                throw new Conflitto("Non si può inviare la proposta: la richiesta è " + r.getStato().testo() + ".\nInvia solo richieste «da proporre» o nuove con una bozza: aggiorna l'elenco.", "STATO_NON_VALIDO");
            rs.add(r);
        }
        Map<UUID, Persone.PersonaScheda> schede = persone.schede(rs.stream().map(Richiesta::getPersonaId).collect(Collectors.toSet()));
        Map<UUID, List<String>> dest = email ? persone.destinatari(schede.keySet()) : Map.of();
        Map<UUID, Iscrizioni.CorsoBreve> corsi = iscrizioni.corsi(rs.stream().map(Richiesta::getCorsoId).collect(Collectors.toSet())).stream().collect(Collectors.toMap(Iscrizioni.CorsoBreve::id, x -> x));
        // prima di toccare qualcosa: ogni richiesta ha la sua bozza, e la bozza è completa (una che non lo è ferma tutto, senza salvare niente)
        Map<UUID, Proposta> bozze = new HashMap<>();
        for (Richiesta r : rs) {
            Proposta b = proposte.findByRichiestaIdOrderByNumeroDesc(r.getId()).stream().filter(x -> x.getStato() == StatoProposta.BOZZA).findFirst().orElse(null);
            Persone.PersonaScheda persona = schede.get(r.getPersonaId());
            String nome = persona == null ? "una persona" : persona.nomeCompleto();
            if (b == null && r.getTipo() == TipoRichiesta.NUOVA)
                throw new Conflitto("Non si può inviare la proposta a " + nome + ": la richiesta non ha una bozza.\nAssegna i turni dalla griglia di assegnazione: poi invia di nuovo.", "STATO_NON_VALIDO");
            if (b == null) b = corrente(r);
            boolean completa = r.getTipo() == TipoRichiesta.NUOVA ? b.getTurni().size() == r.getVolte() : b.getTurni().isEmpty() || b.getTurni().size() == r.getVolte();
            if (!completa)
                throw new Conflitto("Non si può inviare la proposta a " + nome + ": la bozza ha " + b.getTurni().size() + " di " + r.getVolte() + " turni.\n"
                    + "Completa i turni dalla griglia di assegnazione: poi invia di nuovo.", "BOZZA_INCOMPLETA");
            bozze.put(r.getId(), b);
        }
        int aVoce = 0;
        List<Dto.DaChiamare> daChiamare = new ArrayList<>();
        List<DaInviare> daSpedire = new ArrayList<>();
        ImpostazioniCampagne modelli = email && !testoSuo ? impostazioni.riga() : null;
        for (Richiesta r : rs) {
            Proposta p = bozze.get(r.getId());
            Persone.PersonaScheda persona = schede.get(r.getPersonaId());
            LocalDate scade = in.scadeIl() != null ? in.scadeIl() : scadenzaDiBase(c, r, oggi);
            if (email) {
                List<String> a = dest.getOrDefault(r.getPersonaId(), List.of());
                String[] modello = modelli == null ? new String[] {in.oggetto(), in.testo()} : r.getTipo() == TipoRichiesta.RICONFERMA ? modelli.riconferma() : modelli.proposta();
                String testo = segnaposto(modello[1], persona, corsi.get(r.getCorsoId()), p, scade, ctx, r.getCodice(), null);
                String oggetto = segnaposto(modello[0], persona, corsi.get(r.getCorsoId()), p, scade, ctx, r.getCodice(), null);
                if (!a.isEmpty()) {
                    p.apri(scade, orologio.instant());
                    r.passaA(StatoRichiesta.PROPOSTA, "inviare la proposta");
                    storico.scrivi(r.getId(), TipoEvento.INVIATA, u, oggi, Canale.EMAIL, null, false);
                    daSpedire.add(new DaInviare(r.getId(), r.getPersonaId(), String.join(", ", a), oggetto, testo, persona.nomeCompleto()));
                } else {
                    // senza indirizzo non c'è niente da spedire: resta da chiamare; il tentativo si registra nel registro delle email
                    posta.invia(r.getPersonaId(), null, oggetto, testo, u.personaId());
                    daChiamare.add(new Dto.DaChiamare(r.getId(), persona.nomeCompleto()));
                }
            } else {
                p.apri(scade, orologio.instant());
                p.avvisata(orologio.instant(), "A_VOCE");
                r.passaA(StatoRichiesta.PROPOSTA, "inviare la proposta");
                storico.scrivi(r.getId(), TipoEvento.AVVISATA, u, in.giorno() != null ? in.giorno() : oggi, canale, null, false);
                aVoce++;
            }
        }
        proposte.flush();
        return new InvioPreparato(daSpedire, aVoce, daChiamare);
    }

    /** Oggi più la durata della campagna per il tipo, allungata dai «giorni per rispondere» del gruppo (vale il più lungo, non si sommano). */
    LocalDate scadenzaDiBase(Campagna c, Richiesta r, LocalDate oggi) {
        int base = r.getTipo() == TipoRichiesta.RICONFERMA ? c.getDurataRiconferma() : c.getDurataNuova();
        Integer gruppo = clienti.vantaggi(r.getPersonaId(), oggi).giorniPerRispondere();
        return oggi.plusDays(gruppo != null && gruppo > base ? gruppo : base);
    }

    static void giornoValido(LocalDate giorno, LocalDate oggi) {
        if (giorno != null && giorno.isAfter(oggi))
            throw new IllegalArgumentException("Non si può registrare: il giorno indicato non è ancora arrivato.\nScegli oggi o un giorno passato: poi registra di nuovo.");
    }

    /** {nome} {corso} {turno} {scadenza} {societa} {codice} {motivo}: il codice è vuoto per le riconferme, il motivo solo nello scorrimento su un turno non scelto. */
    String segnaposto(String modello, Persone.PersonaScheda p, Iscrizioni.CorsoBreve corso, Proposta proposta, LocalDate scade, Contesto contesto, String codice, String motivo) {
        String turno = "turno da assegnare";
        if (!proposta.getTurni().isEmpty()) {
            String elenco = iscrizioni.turniPerId(proposta.getTurni(), contesto.oggi()).stream()
                .map(t -> DayOfWeek.of(t.giornoSettimana()).getDisplayName(TextStyle.FULL, Locale.ITALIAN) + " alle " + t.inizio()).collect(Collectors.joining(" e "));
            if (!elenco.isEmpty()) turno = elenco;
        }
        return modello.replace("{nome}", p.nome()).replace("{corso}", corso == null ? "" : corso.nome()).replace("{turno}", turno)
            .replace("{scadenza}", scade.format(DATA)).replace("{societa}", societa.nome())
            .replace("{codice}", codice == null ? "" : codice).replace("{motivo}", motivo == null ? "" : motivo);
    }

    // ── Avvisata ────────────────────────────────────────────────────────────

    @Transactional
    Dto.Richiesta avvisata(Utente u, UUID id, Dto.AvvisataInput in) {
        K k = apri(u, id, false);
        LocalDate oggi = k.f().oggi();
        if (in == null || in.canale() == null || in.canale() == Canale.APP || in.canale() == Canale.MODULO)
            throw new IllegalArgumentException("Non si può registrare l'avviso: manca il canale.\nScegli «telefono», «sportello» o «email»: poi registra di nuovo.");
        giornoValido(in.giorno(), oggi);
        String nota = nota(in.nota());
        if (in.scadeIl() != null && in.scadeIl().isBefore(oggi))
            throw new IllegalArgumentException("Non si può registrare l'avviso: la scadenza è già passata.\nScegli una scadenza da oggi in poi: poi registra di nuovo.");
        Richiesta r = k.r();
        Proposta p = corrente(r);
        String come = in.canale() == Canale.EMAIL ? "EMAIL" : "A_VOCE";
        if (r.getStato() == StatoRichiesta.DA_PROPORRE) {
            p.apri(in.scadeIl() != null ? in.scadeIl() : scadenzaDiBase(k.c(), r, oggi), orologio.instant());
            r.passaA(StatoRichiesta.PROPOSTA, "segnare l'avviso");
        } else if (r.getStato() == StatoRichiesta.PROPOSTA) {
            if (in.scadeIl() != null) p.scadenza(in.scadeIl());
        } else r.getStato().controllaPassaggio(StatoRichiesta.PROPOSTA, "segnare l'avviso");
        p.avvisata(orologio.instant(), come);
        storico.scrivi(r.getId(), TipoEvento.AVVISATA, u, in.giorno() != null ? in.giorno() : oggi, in.canale(), nota, false);
        proposte.flush();
        return esito(u, k);
    }

    // ── Risposta ────────────────────────────────────────────────────────────

    @Transactional
    Dto.Richiesta risposta(Utente u, UUID id, Dto.RispostaInput in) {
        K k = apri(u, id, false);
        Campagna c = k.c();
        Richiesta r = k.r();
        LocalDate oggi = k.f().oggi();
        if (in == null || (!"CONFERMA".equals(in.esito()) && !"RINUNCIA".equals(in.esito()) && !"RIFIUTA_TURNO".equals(in.esito())))
            throw new IllegalArgumentException("Non si può registrare la risposta: manca l'esito.\nScegli «conferma», «rinuncia» o «rifiuta il turno»: poi registra di nuovo.");
        boolean rifiuta = "RIFIUTA_TURNO".equals(in.esito());
        if (rifiuta && r.getTipo() != TipoRichiesta.NUOVA)
            throw new IllegalArgumentException("Non si può registrare il rifiuto del turno: una riconferma non ha un turno da rifiutare.\nPer lasciare il posto registra la rinuncia.");
        boolean conferma = "CONFERMA".equals(in.esito());
        if (in.canale() == null || in.canale() == Canale.APP)
            throw new IllegalArgumentException("Non si può registrare la risposta: manca il canale.\nScegli come ha risposto la famiglia: sportello, telefono, email o modulo.");
        giornoValido(in.giorno(), oggi);
        LocalDate giorno = in.giorno() != null ? in.giorno() : oggi;
        String nota = nota(in.nota());
        if (rifiuta) return rifiutaTurno(u, k, in, giorno, nota);
        if (!conferma && RinunciaService.serveRecesso(r))
            throw new Conflitto("Non si può registrare la rinuncia così: la richiesta è " + r.getStato().testo() + (r.getAbbonamentoId() != null ? " e ha già un abbonamento" : "") + ".\n"
                + "Usa «Rinuncia con rimborso»: chiude l'iscrizione e calcola il rimborso.", "SERVE_RECESSO");
        if (in.iscrivi() != null && !conferma)
            throw new IllegalArgumentException("Non si può iscrivere con una rinuncia.\nScegli «conferma»: oppure togli l'iscrizione dal foglio.");
        List<Contesto.TurnoPosti> validi = ctx.turniDelCorso(k.c(), r.getCorsoId(), k.f());
        if (in.turni() != null) validaTurni(in.turni(), validi);
        Proposta p = correnteONull(r);
        StatoRichiesta stato = r.getStato();
        if (stato == StatoRichiesta.SCADUTA) {
            if (p.getScadeIl() == null || giorno.isAfter(p.getScadeIl()))
                throw new Conflitto("Non si può registrare la risposta: la proposta è scaduta il " + (p.getScadeIl() == null ? "?" : p.getScadeIl().format(DATA)) + " e la risposta è arrivata dopo.\n"
                    + "Se la famiglia vuole ancora il posto, ripristina la richiesta: dopo aver guardato che il posto ci sia.", "SCADUTA");
            if (conferma) {
                // il turno della proposta può essere stato riempito nel frattempo: come nel ripristino, il turno pieno si toglie
                // dalla proposta (resta il posto nel corso, se c'è); mai un soprannumero implicito
                Map<UUID, Contesto.TurnoPosti> turniDellaProposta = ctx.turniPerId(k.c(), p.getTurni(), k.f().g());
                p.getTurni().removeIf(l -> {
                    var t = turniDellaProposta.get(l);
                    if (t == null) return false;
                    Integer lib = t.posti().senza(r.getPersonaId()).liberi();
                    return lib != null && lib < 1;
                });
                Integer liberi = ctx.liberiDelCorso(c, k.f(), r.getCorsoId(), r.getPersonaId());
                if (liberi != null && liberi < 1)
                    throw new Conflitto("Non si può registrare la conferma: la proposta è scaduta e il posto è già stato dato ad altri.\nGuarda se un altro turno ha posto: oppure metti la persona tra le richieste nuove.", "SCADUTA");
            }
            r.passaA(StatoRichiesta.PROPOSTA, "registrare la risposta");
            p.stato(StatoProposta.APERTA); // la risposta arrivata in tempo rende valida la proposta
        } else if (stato != StatoRichiesta.DA_PROPORRE && stato != StatoRichiesta.PROPOSTA && !(stato == StatoRichiesta.ACCETTATA && !conferma)
            && !(stato == StatoRichiesta.IN_GRADUATORIA && !conferma))
            throw new Conflitto("Non si può registrare " + (conferma ? "la conferma" : "la rinuncia") + ": la richiesta è " + stato.testo() + ".\n"
                + (stato == StatoRichiesta.ACCETTATA ? "È già confermata: per iscrivere usa «Iscrivi»." : "Controlla lo stato nella scheda della richiesta: aggiorna la pagina se è cambiato."), "STATO_NON_VALIDO");
        if (in.turni() != null) {
            r.getPreferenze().clear();
            richieste.saveAndFlush(r);
            r.getPreferenze().addAll(in.turni());
        }
        if (in.stessoTurno() != null) r.stessoTurno(in.stessoTurno());
        if (conferma) {
            storico.scrivi(r.getId(), TipoEvento.CONFERMA, u, giorno, in.canale(), nota, true);
            if (c.isAcconto()) confermaConAcconto(u, k, p, in, validi);
            else if (in.iscrivi() != null) eseguiIscrizione(u, k, p, in.iscrivi(), validi);
            else {
                r.passaA(StatoRichiesta.ACCETTATA, "registrare la conferma");
                p.stato(StatoProposta.ACCETTATA);
            }
        } else {
            r.passaA(StatoRichiesta.RINUNCIATA, "registrare la rinuncia");
            if (r.getTipo() == TipoRichiesta.NUOVA && p != null && p.getStato() == StatoProposta.BOZZA) togliBozzaDiNuova(r); // la bozza non è mai stata inviata: sparisce
            else if (p != null && p.getStato() != StatoProposta.RIFIUTATA && p.getStato() != StatoProposta.RITIRATA) p.stato(StatoProposta.RIFIUTATA);
            storico.scrivi(r.getId(), TipoEvento.RINUNCIA, u, giorno, in.canale(), nota, true);
        }
        richieste.flush();
        proposte.flush();
        return esito(u, k);
    }

    /**
     * Una richiesta nuova rifiuta il turno proposto (non la domanda). Con «resta in graduatoria» (impostazione della campagna) torna in
     * graduatoria e quei turni non le si propongono più; con «esce» diventa rinunciata.
     */
    private Dto.Richiesta rifiutaTurno(Utente u, K k, Dto.RispostaInput in, LocalDate giorno, String nota) {
        Richiesta r = k.r();
        if (in.iscrivi() != null)
            throw new IllegalArgumentException("Non si può iscrivere rifiutando il turno.\nScegli «conferma»: oppure togli l'iscrizione dal foglio.");
        if (r.getStato() != StatoRichiesta.PROPOSTA)
            throw new Conflitto("Non si può registrare il rifiuto del turno: la richiesta è " + r.getStato().testo() + ".\nSi rifiuta un turno solo quando c'è una proposta aperta: aggiorna la pagina se è cambiato.", "STATO_NON_VALIDO");
        Proposta p = corrente(r);
        if (p.getStato() != StatoProposta.APERTA)
            throw new Conflitto("Non si può registrare il rifiuto del turno: la proposta non è aperta.\nControlla lo stato nella scheda della richiesta: aggiorna la pagina se è cambiato.", "STATO_NON_VALIDO");
        p.stato(StatoProposta.RIFIUTATA);
        if (k.c().getRifiutoTurno() == RifiutoTurno.RESTA) {
            r.getTurniEsclusi().addAll(p.getTurni());
            List<UUID> restano = r.getPreferenze().stream().filter(l -> !p.getTurni().contains(l)).toList();
            r.getPreferenze().clear();
            richieste.saveAndFlush(r);
            r.getPreferenze().addAll(restano);
            r.passaA(StatoRichiesta.IN_GRADUATORIA, "registrare il rifiuto del turno");
        } else r.passaA(StatoRichiesta.RINUNCIATA, "registrare il rifiuto del turno");
        storico.scrivi(r.getId(), TipoEvento.RIFIUTO_TURNO, u, giorno, in.canale(), nota, true);
        richieste.flush();
        proposte.flush();
        return esito(u, k);
    }

    // ── Proposta di un turno a una richiesta nuova ──────────────────────────

    /**
     * Propone uno o più turni (tanti quante le volte) a una richiesta nuova in graduatoria: la proposta nasce aperta, senza bozza. Per email
     * o a voce. Si salva in una transazione; l'email parte dopo il commit (come per l'invio delle riconferme): se non c'è un indirizzo si risponde
     * prima 409 {@code SENZA_EMAIL} senza salvare niente, e se la posta poi non parte la proposta resta, con una nota nello storico.
     */
    Dto.Richiesta proponi(Utente u, UUID id, Dto.PropostaInput in) {
        PropostaPreparata fase = transazione.execute(st -> preparaProposta(u, id, in));
        if (fase.email() != null) {
            DaInviare d = fase.email();
            Posta.Esito e = posta.invia(d.personaId(), d.destinatari(), d.oggetto(), d.testo(), u.personaId());
            if (e.stato() != Posta.Stato.INVIATA && e.stato() != Posta.Stato.NON_INVIATA)
                transazione.executeWithoutResult(st -> storico.scrivi(d.richiestaId(), TipoEvento.NOTA, u, null, Canale.EMAIL,
                    "L'email non è partita: avvisa la famiglia a voce o per telefono.", false));
        }
        return transazione.execute(st -> vista.dettaglio(u, id));
    }

    private record PropostaPreparata(Dto.Richiesta richiesta, DaInviare email) {}

    private PropostaPreparata preparaProposta(Utente u, UUID id, Dto.PropostaInput in) {
        DaInviare daInviare = null;
        K k = apri(u, id, false);
        Campagna c = k.c();
        Richiesta r = k.r();
        LocalDate oggi = k.f().oggi();
        if (r.getTipo() != TipoRichiesta.NUOVA || r.getStato() != StatoRichiesta.IN_GRADUATORIA)
            throw new Conflitto("Non si può proporre un turno: la richiesta è " + (r.getTipo() == TipoRichiesta.NUOVA ? r.getStato().testo() : "una riconferma") + ".\n"
                + "Si propone un turno solo a una richiesta nuova in graduatoria: aggiorna la pagina se è cambiato.", "STATO_NON_VALIDO");
        if (in == null) throw new IllegalArgumentException("Non si può proporre il turno: manca il contenuto.\nRicarica la pagina: poi riprova.");
        boolean email = "EMAIL".equals(in.modo());
        if (!email && !"A_VOCE".equals(in.modo()))
            throw new IllegalArgumentException("Non si può proporre il turno: manca il modo.\nScegli «email» oppure «a voce»: poi riprova.");
        List<UUID> turni = in.turni() == null ? List.of() : in.turni();
        if (turni.size() != r.getVolte() || new HashSet<>(turni).size() != turni.size())
            throw new IllegalArgumentException("Non si può proporre il turno: i turni devono essere " + r.getVolte() + (r.getVolte() == 1 ? " (una volta a settimana)" : " (le volte a settimana)") + ", tutti diversi.\nScegli i turni giusti: poi riprova.");
        List<Contesto.TurnoPosti> validi = ctx.turniDelCorso(k.c(), r.getCorsoId(), k.f());
        validaTurni(turni, validi);
        if (in.scadeIl() != null && in.scadeIl().isBefore(oggi))
            throw new IllegalArgumentException("Non si può proporre il turno: la scadenza è già passata.\nScegli una scadenza da oggi in poi: poi riprova.");
        if (email && in.oggetto() != null && in.testo() != null && (in.oggetto().isBlank() || in.testo().isBlank()))
            throw new IllegalArgumentException("Non si può inviare l'email: l'oggetto o il testo è vuoto.\nScrivili entrambi: oppure lascia vuoti entrambi per usare il testo di partenza.");
        Canale canale = in.canale();
        if (!email) {
            if (canale != Canale.TELEFONO && canale != Canale.SPORTELLO)
                throw new IllegalArgumentException("Non si può registrare l'avviso a voce: manca il canale.\nScegli «telefono» o «sportello»: poi riprova.");
            giornoValido(in.giorno(), oggi);
        }
        for (UUID l : turni)
            if (r.getTurniEsclusi().contains(l))
                throw new Conflitto("Non si può proporre il turno " + validi.stream().filter(v -> v.lezioneId().equals(l)).findFirst().map(AzioniService::descrizione).orElse("scelto") + ": la famiglia lo ha già rifiutato.\nScegli un altro turno: oppure rimettilo tra le preferenze dalla modifica della richiesta.", "TURNO_ESCLUSO", Map.of("lezioneId", l));
        boolean sopra = Boolean.TRUE.equals(in.soprannumero());
        Map<UUID, Contesto.TurnoPosti> perId = validi.stream().collect(Collectors.toMap(Contesto.TurnoPosti::lezioneId, t -> t));
        for (UUID l : turni) {
            PostiCampagna.Turno t = perId.get(l).posti().senza(r.getPersonaId());
            if (!sopra && t.liberi() != null && t.liberi() < 1)
                throw new Conflitto("Non si può proporre: il turno " + descrizione(perId.get(l)) + " è al completo.\nScegli un altro turno: oppure conferma il soprannumero.", "TURNO_PIENO", Map.of("lezioneId", l));
        }
        Persone.PersonaScheda persona = persone.schede(List.of(r.getPersonaId())).get(r.getPersonaId());
        List<String> dest = email ? persone.destinatari(List.of(r.getPersonaId())).getOrDefault(r.getPersonaId(), List.of()) : List.of();
        if (email && dest.isEmpty())
            throw new Conflitto("Non si può inviare l'email: " + persona.nomeCompleto() + " non ha un indirizzo email.\nAvvisa la famiglia a voce o per telefono: poi scegli «a voce».", "SENZA_EMAIL");
        LocalDate scade = in.scadeIl() != null ? in.scadeIl() : scadenzaDiBase(c, r, oggi);
        // la proposta sostituisce la bozza (fase 3): una richiesta ha al più una proposta che occupa
        List<Proposta> prima = proposte.findByRichiestaIdOrderByNumeroDesc(r.getId());
        togliBozzaDiNuova(r);
        Proposta p = new Proposta(r.getId(), prima.isEmpty() ? 1 : prima.getFirst().getNumero() + 1, TipoProposta.NUOVA, StatoProposta.BOZZA, new LinkedHashSet<>(turni), u.personaId(), orologio.instant());
        p.apri(scade, orologio.instant());
        proposte.saveAndFlush(p);
        r.passaA(StatoRichiesta.PROPOSTA, "proporre il turno");
        if (email) {
            String[] modello = impostazioni.riga().proposta();
            boolean suo = in.oggetto() != null && in.testo() != null;
            Iscrizioni.CorsoBreve corso = iscrizioni.corsi(List.of(r.getCorsoId())).stream().findFirst().orElse(null);
            String oggetto = segnaposto(suo ? in.oggetto() : modello[0], persona, corso, p, scade, ctx, r.getCodice(), null);
            String testo = segnaposto(suo ? in.testo() : modello[1], persona, corso, p, scade, ctx, r.getCodice(), null);
            daInviare = new DaInviare(r.getId(), r.getPersonaId(), String.join(", ", dest), oggetto, testo, persona.nomeCompleto());
            storico.scrivi(r.getId(), TipoEvento.INVIATA, u, oggi, Canale.EMAIL, null, false);
        } else {
            p.avvisata(orologio.instant(), "A_VOCE");
            storico.scrivi(r.getId(), TipoEvento.AVVISATA, u, in.giorno() != null ? in.giorno() : oggi, canale, null, false);
        }
        richieste.flush();
        proposte.flush();
        return new PropostaPreparata(esito(u, k), daInviare);
    }

    /** Una richiesta nuova non ha più bisogno della bozza (proposta fatta, rinuncia, annullo): la riga sparisce, senza storico. */
    void togliBozzaDiNuova(Richiesta r) {
        if (r.getTipo() != TipoRichiesta.NUOVA) return;
        List<Proposta> bozze = proposte.findByRichiestaIdOrderByNumeroDesc(r.getId()).stream().filter(x -> x.getStato() == StatoProposta.BOZZA).toList();
        if (bozze.isEmpty()) return;
        proposte.deleteAll(bozze);
        proposte.flush();
    }

    static void validaTurni(List<UUID> turni, List<Contesto.TurnoPosti> validi) {
        Set<UUID> ammessi = validi.stream().map(Contesto.TurnoPosti::lezioneId).collect(Collectors.toSet());
        if (!ammessi.containsAll(turni) || new HashSet<>(turni).size() != turni.size())
            throw new IllegalArgumentException("Non si possono scegliere questi turni: uno non è del corso, non vale nel periodo, o è ripetuto.\nScegli turni diversi tra quelli del corso.");
    }

    static String nota(String nota) {
        if (nota == null || nota.isBlank()) return null;
        if (nota.strip().length() > 300) throw new IllegalArgumentException("La nota è troppo lunga: al massimo 300 caratteri.\nAccorciala: poi salva di nuovo.");
        return nota.strip();
    }

    // ── Iscrizione ──────────────────────────────────────────────────────────

    @Transactional
    Dto.Richiesta iscrivi(Utente u, UUID id, Dto.Iscrivi in) {
        K k = apri(u, id, false);
        k.r().getStato().controllaPassaggio(StatoRichiesta.ISCRITTA, "iscrivere");
        if (k.r().getStato() != StatoRichiesta.ACCETTATA)
            throw new Conflitto("Non si può iscrivere così: la richiesta è " + k.r().getStato().testo() + ".\nPer una richiesta da proporre o proposta registra prima la risposta della famiglia.", "STATO_NON_VALIDO");
        eseguiIscrizione(u, k, corrente(k.r()), in, ctx.turniDelCorso(k.c(), k.r().getCorsoId(), k.f()));
        richieste.flush();
        return esito(u, k);
    }

    /**
     * Iscrive ai turni dal giorno di conto all'ultimo giorno del periodo (o della stagione) e, se serve, vende l'abbonamento.
     * Prima controlla tutto ciò che può fallire (turni, posti, importo): se qualcosa non va, niente è salvato.
     */
    private void eseguiIscrizione(Utente u, K k, Proposta p, Dto.Iscrivi in, List<Contesto.TurnoPosti> validi) {
        Campagna c = k.c();
        Richiesta r = k.r();
        Contesto.Finestra f = k.f();
        if (in == null || in.turni() == null || in.turni().size() != r.getVolte())
            throw new IllegalArgumentException("Non si può iscrivere: i turni scelti devono essere " + r.getVolte() + (r.getVolte() == 1 ? " (una volta a settimana)" : " (le volte a settimana)") + ".\nScegli i turni giusti: poi iscrivi di nuovo.");
        Map<UUID, Contesto.TurnoPosti> perId = controllaTurni(r, in.turni(), Boolean.TRUE.equals(in.soprannumero()), validi);
        boolean sopra = Boolean.TRUE.equals(in.soprannumero());
        AbbonamentiListino.Vendita vendita = in.abbonamento() == null ? null : vendita(u, c, f, r, in.abbonamento(), null, null);
        UUID prima = null;
        for (UUID l : in.turni()) {
            // il soprannumero confermato è oltre il limite della campagna; a pianovasca si passa solo se si superano i posti del turno
            PostiCampagna.Turno t = perId.get(l).posti().senza(r.getPersonaId());
            boolean oltreIPostiDelTurno = sopra && t.postiTurno() != null && t.occupati() >= t.postiTurno();
            var fatta = iscrizioni.iscrivi(u, l, r.getPersonaId(), f.g(), f.al(), oltreIPostiDelTurno);
            if (prima == null) prima = fatta.iscrizioneId();
        }
        UUID abbonamentoId = vendita == null ? null : abbonamenti.vendi(u, c.getImpiantoId(), r.getPersonaId(), vendita);
        r.iscritta(prima, vendita == null ? r.getAbbonamentoId() : abbonamentoId); // con l'acconto l'abbonamento c'è già: non si vende un secondo
        r.passaA(StatoRichiesta.ISCRITTA, "iscrivere");
        p.stato(StatoProposta.ACCETTATA);
        p.turni(new LinkedHashSet<>(in.turni()));
        storico.scrivi(r.getId(), TipoEvento.ISCRITTA, u, f.oggi(), null, null, false);
    }

    /** I turni scelti per iscrivere o confermare: quanti, dove, con posto (salvo soprannumero). Restituisce i turni del corso per id. */
    private Map<UUID, Contesto.TurnoPosti> controllaTurni(Richiesta r, List<UUID> turni, boolean sopra, List<Contesto.TurnoPosti> validi) {
        validaTurni(turni, validi);
        Map<UUID, Contesto.TurnoPosti> perId = validi.stream().collect(Collectors.toMap(Contesto.TurnoPosti::lezioneId, t -> t));
        for (UUID l : turni) {
            PostiCampagna.Turno t = perId.get(l).posti().senza(r.getPersonaId());
            if (!sopra && t.liberi() != null && t.liberi() < 1)
                throw new Conflitto("Non si può iscrivere: il turno " + descrizione(perId.get(l)) + " è al completo.\n"
                    + "Scegli un altro turno: oppure conferma il soprannumero.", "TURNO_PIENO", Map.of("lezioneId", l));
        }
        return perId;
    }

    /** L'abbonamento da vendere: controlla offerta e importo (con il permesso se cambia). Con {@code acconto}, la rata 1 è l'acconto. */
    private AbbonamentiListino.Vendita vendita(Utente u, Campagna c, Contesto.Finestra f, Richiesta r, Dto.AbbonamentoIscrivi ab, BigDecimal acconto, LocalDate accontoScadenza) {
        if (ab.offertaId() == null) throw new IllegalArgumentException("Non si può vendere l'abbonamento: manca l'offerta.\nScegli l'offerta del listino: oppure salta l'abbonamento.");
        if (!c.getStagioneId().equals(listino.stagioneDi(ab.offertaId())))
            throw new IllegalArgumentException("Non si può vendere l'abbonamento: l'offerta non è del listino di questa stagione.\nScegli un'offerta della stagione della campagna: poi iscrivi di nuovo.");
        int volte = ab.volteASettimana() != null ? ab.volteASettimana() : r.getVolte();
        Dto.AbbonamentoProposto prop = proponiAbbonamento(c, f, r, ab.offertaId(), volte);
        BigDecimal importo = ab.importo();
        String motivo = ab.motivoImporto() == null || ab.motivoImporto().isBlank() ? null : ab.motivoImporto().strip();
        if (importo != null && importo.compareTo(prop.proposto()) != 0) {
            if (!autorizzazioni.puo(u, Permesso.SCONTI)) throw new AccessDeniedException("Per cambiare l'importo proposto serve il permesso «Cambiare l'importo proposto».\nChiedi a chi gestisce i ruoli: può dartelo.");
            if (motivo == null) throw new IllegalArgumentException("Non si può cambiare l'importo: manca il motivo.\nScrivi perché l'importo è diverso da quello proposto: poi iscrivi di nuovo.");
        } else importo = null;
        String nota = c.getPeriodoId() == null ? null : f.periodoNome() + ": " + prop.percentualePeriodo() + "% della stagione";
        return new AbbonamentiListino.Vendita(ab.offertaId(), r.getCorsoId(), volte, f.g(), c.getPeriodoId() == null ? null : f.al(), importo, importo == null ? null : motivo,
            nota, c.getPeriodoId() == null ? null : prop.proposto(), acconto, accontoScadenza);
    }

    /**
     * Conferma con l'acconto («Pagare per confermare»): nasce l'abbonamento con la rata 1 = acconto, la proposta resta accettata (tiene il posto) e la
     * richiesta aspetta il pagamento. L'iscrizione arriva a rata pagata ({@link AccontoCampagne}). I turni di {@code iscrivi}, se dati, sostituiscono quelli della proposta.
     */
    private void confermaConAcconto(Utente u, K k, Proposta p, Dto.RispostaInput in, List<Contesto.TurnoPosti> validi) {
        Campagna c = k.c();
        Richiesta r = k.r();
        Dto.AbbonamentoIscrivi ab = in.iscrivi() != null && in.iscrivi().abbonamento() != null ? in.iscrivi().abbonamento() : in.abbonamento();
        if (ab == null)
            throw new IllegalArgumentException("Non si può confermare: la campagna chiede un acconto e manca l'abbonamento.\nScegli l'offerta del listino: poi conferma di nuovo.");
        if (r.getAbbonamentoId() != null)
            throw new Conflitto("Non si può confermare di nuovo: la richiesta ha già un abbonamento con l'acconto.\nControlla il pagamento nella scheda del cliente.", "STATO_NON_VALIDO");
        if (in.iscrivi() != null) {
            if (in.iscrivi().turni() == null || in.iscrivi().turni().size() != r.getVolte())
                throw new IllegalArgumentException("Non si può confermare: i turni scelti devono essere " + r.getVolte() + (r.getVolte() == 1 ? " (una volta a settimana)" : " (le volte a settimana)") + ".\nScegli i turni giusti: poi conferma di nuovo.");
            controllaTurni(r, in.iscrivi().turni(), Boolean.TRUE.equals(in.iscrivi().soprannumero()), validi);
        }
        LocalDate oggi = k.f().oggi();
        LocalDate scadenza = p != null && p.getScadeIl() != null && !p.getScadeIl().isBefore(oggi) ? p.getScadeIl() : oggi;
        AbbonamentiListino.Vendita v = vendita(u, c, k.f(), r, ab, c.getAccontoImporto(), scadenza);
        UUID abbonamentoId = abbonamenti.vendi(u, c.getImpiantoId(), r.getPersonaId(), v);
        r.abbonamento(abbonamentoId);
        r.passaA(StatoRichiesta.ACCETTATA, "registrare la conferma");
        if (p != null) {
            p.stato(StatoProposta.ACCETTATA);
            if (in.iscrivi() != null) p.turni(new LinkedHashSet<>(in.iscrivi().turni()));
        }
    }

    static String descrizione(Contesto.TurnoPosti t) {
        return AvvisiAssegnazione.etichetta(t.turno().giornoSettimana(), t.turno().inizio());
    }

    // ── Dati del foglio «Conferma e iscrivi» ────────────────────────────────

    @Transactional(readOnly = true)
    Dto.DatiIscrizione datiIscrizione(Utente u, UUID id, UUID offertaId) {
        Richiesta r = vista.trova(id);
        Campagna c = ctx.campagna(r.getCampagnaId());
        ctx.leggere(u, c.getImpiantoId());
        Contesto.Finestra f = ctx.finestra(c);
        Iscrizioni.Turno rif = null;
        if (r.getIscrizioneProvenienzaId() != null) {
            var prov = iscrizioni.iscrizioniPerId(List.of(r.getIscrizioneProvenienzaId())).stream().findFirst().orElse(null);
            if (prov != null) rif = iscrizioni.turniPerId(List.of(prov.lezioneId()), f.g()).stream().findFirst().orElse(null);
        }
        final Iscrizioni.Turno riferimento = rif;
        List<Dto.TurnoBreve> turni = ctx.turniDelCorso(c, r.getCorsoId(), f).stream().map(t -> ctx.vista(t, r.getPersonaId(), riferimento, r.getPreferenze())).toList();
        List<Listino.OffertaDto> offerte = listino.pagina(c.getStagioneId()).offerte().stream()
            .filter(Listino.OffertaDto::attiva)
            .filter(o -> r.getCorsoId().equals(o.corsoId()) || (o.corsi() != null && o.corsi().contains(r.getCorsoId()))).toList();
        Dto.AbbonamentoProposto proposta = null;
        if (!offerte.isEmpty()) {
            UUID scelta = offertaId != null ? offertaId : offerte.getFirst().id();
            if (offerte.stream().noneMatch(o -> o.id().equals(scelta)))
                throw new IllegalArgumentException("Non si può proporre l'abbonamento: l'offerta non è tra quelle di questo corso.\nScegli un'offerta dell'elenco.");
            try {
                proposta = proponiAbbonamento(c, f, r, scelta, r.getVolte());
            } catch (IllegalArgumentException e) {
                proposta = null; // nel listino non c'è un prezzo per questa frequenza: la segreteria sceglie un'altra offerta o salta
            }
        }
        return new Dto.DatiIscrizione(f.g(), f.al(), r.getVolte(), turni,
            new Dto.AbbonamentoIscrizione(offerte.stream().map(o -> new Dto.Offerta(o.id(), o.nome())).toList(), proposta));
    }

    /**
     * Campagna con periodo: il prezzo della stagione (listino per la persona, gruppi compresi, con inizio al primo giorno della
     * stagione: niente riduzione tardiva) in proporzione alle settimane del periodo. Senza periodo: il listino com'è.
     */
    private Dto.AbbonamentoProposto proponiAbbonamento(Campagna c, Contesto.Finestra f, Richiesta r, UUID offertaId, int volte) {
        if (c.getPeriodoId() == null) {
            Listino.Proposta p = abbonamenti.proponi(r.getPersonaId(), offertaId, volte, f.g());
            return new Dto.AbbonamentoProposto(offertaId, p.offerta(), p.volte(), p.listino(), p.listino(), null, null, null, p.proposto(), p.riduzionePercentuale(), rate(p.rate()), f.al());
        }
        Listino.Proposta base = abbonamenti.proponi(r.getPersonaId(), offertaId, volte, f.stagione().dal());
        PrezzoProporzionale.Risultato x = PrezzoProporzionale.calcola(base.proposto(), f.g(), f.al(), f.stagione().dal(), f.stagione().al());
        return new Dto.AbbonamentoProposto(offertaId, base.offerta(), base.volte(), base.listino(), base.proposto(), x.percentuale(), x.settimane(), x.settimaneStagione(),
            x.proposto(), 0, rate(listino.rate(offertaId, x.proposto(), f.g())), f.al());
    }

    private static List<Dto.Rata> rate(List<Listino.Rata> rr) {
        return rr.stream().map(x -> new Dto.Rata(x.numero(), x.scadenza(), x.importo())).toList();
    }

    // ── Ripristino, scadenza a mano ─────────────────────────────────────────

    @Transactional
    Dto.Richiesta ripristina(Utente u, UUID id, Dto.RipristinaInput in) {
        K k = apri(u, id, false);
        Campagna c = k.c();
        Richiesta r = k.r();
        LocalDate oggi = k.f().oggi();
        if (in != null && in.scadeIl() != null && in.scadeIl().isBefore(oggi))
            throw new IllegalArgumentException("Non si può ripristinare: la scadenza è già passata.\nScegli una scadenza da oggi in poi: poi ripristina di nuovo.");
        r.getStato().controllaPassaggio(StatoRichiesta.PROPOSTA, "ripristinare");
        if (r.getStato() != StatoRichiesta.SCADUTA)
            throw new Conflitto("Non si può ripristinare: la richiesta è " + r.getStato().testo() + ".\nSi ripristinano solo le richieste scadute.", "STATO_NON_VALIDO");
        Integer liberi = ctx.liberiDelCorso(c, k.f(), r.getCorsoId(), r.getPersonaId());
        if (liberi != null && liberi < 1)
            throw new Conflitto("Non si può ripristinare: nel corso non c'è più un posto libero.\nAspetta che si liberi un posto: oppure metti la persona tra le richieste nuove.", "POSTO_NON_LIBERO");
        List<Proposta> tutte = proposte.findByRichiestaIdOrderByNumeroDesc(r.getId());
        Proposta scaduta = tutte.getFirst();
        // il turno di prima, se ha ancora un posto libero (senza contare questa persona)
        Map<UUID, Contesto.TurnoPosti> turni = ctx.turniPerId(c, scaduta.getTurni(), k.f().g());
        Set<UUID> tenuti = scaduta.getTurni().stream().filter(l -> {
            var t = turni.get(l);
            return t != null && (t.posti().senza(r.getPersonaId()).liberi() == null || t.posti().senza(r.getPersonaId()).liberi() >= 1);
        }).collect(Collectors.toCollection(LinkedHashSet::new));
        Proposta nuova = new Proposta(r.getId(), tutte.getFirst().getNumero() + 1, r.getTipo() == TipoRichiesta.RICONFERMA ? TipoProposta.RICONFERMA : TipoProposta.NUOVA,
            StatoProposta.BOZZA, tenuti, u.personaId(), orologio.instant());
        nuova.apri(in != null && in.scadeIl() != null ? in.scadeIl() : scadenzaDiBase(c, r, oggi), orologio.instant());
        proposte.saveAndFlush(nuova);
        r.passaA(StatoRichiesta.PROPOSTA, "ripristinare");
        storico.scrivi(r.getId(), TipoEvento.RIPRISTINATA, u, oggi, null, null, false);
        richieste.flush();
        return esito(u, k);
    }

    @Transactional
    Dto.Richiesta segnaScaduta(Utente u, UUID id) {
        K k = apri(u, id, false);
        Richiesta r = k.r();
        r.getStato().controllaPassaggio(StatoRichiesta.SCADUTA, "segnare la scadenza");
        Proposta p = corrente(r);
        if (r.getStato() == StatoRichiesta.ACCETTATA) {
            // la conferma con l'acconto: scade solo se la proposta è oltre la data e dell'acconto non è stato pagato niente
            if (r.getAbbonamentoId() == null || p.getStato() != StatoProposta.ACCETTATA || p.getScadeIl() == null || !p.getScadeIl().isBefore(k.f().oggi()))
                throw new Conflitto("Non si può segnare scaduta: " + (r.getAbbonamentoId() == null ? "la richiesta è già confermata" : "l'acconto scade il " + (p.getScadeIl() == null ? "?" : p.getScadeIl().format(DATA)) + " e la data non è ancora passata")
                    + ".\nAspetta il giorno dopo la scadenza dell'acconto: poi segnala che è scaduto.", "STATO_NON_VALIDO");
            if (!acconto.scadutoPerAcconto(r, p, u, k.f().oggi()))
                throw new Conflitto("Non si può segnare scaduta: l'acconto è già stato pagato, in parte o del tutto.\nSe la famiglia rinuncia usa «Rinuncia con rimborso»: calcola quanto restituire.", "ACCONTO_PAGATO");
            richieste.flush();
            proposte.flush();
            return esito(u, k);
        }
        if (p.getStato() != StatoProposta.APERTA || p.getScadeIl() == null || !p.getScadeIl().isBefore(k.f().oggi()))
            throw new Conflitto("Non si può segnare scaduta: la proposta scade il " + (p.getScadeIl() == null ? "?" : p.getScadeIl().format(DATA)) + " e non è ancora passata.\nAspetta il giorno dopo la scadenza: poi segnala che è scaduta.", "STATO_NON_VALIDO");
        p.stato(StatoProposta.SCADUTA);
        r.passaA(StatoRichiesta.SCADUTA, "segnare la scadenza");
        storico.scrivi(r.getId(), TipoEvento.SCADUTA, u, k.f().oggi(), null, null, false);
        richieste.flush();
        return esito(u, k);
    }

    // ── Corso, nota, annullo ────────────────────────────────────────────────

    @Transactional
    Dto.Richiesta cambiaCorso(Utente u, UUID id, Dto.CorsoInput in) {
        K k = apri(u, id, false);
        Richiesta r = k.r();
        if (in == null || in.corsoId() == null || !k.c().getCorsi().contains(in.corsoId()))
            throw new IllegalArgumentException("Non si può cambiare il corso: non è tra quelli della campagna.\nScegli un corso della campagna: poi salva di nuovo.");
        if (r.getStato() != StatoRichiesta.DA_PROPORRE)
            throw new Conflitto("Non si può cambiare il corso: la richiesta è " + r.getStato().testo() + ".\nIl corso si cambia solo prima di inviare la proposta.", "STATO_NON_VALIDO");
        if (in.corsoId().equals(r.getCorsoId())) return esito(u, k);
        ctx.bloccaCorso(in.corsoId(), k.f());
        Proposta p = corrente(r);
        // il riferimento: il turno della bozza, o quello di provenienza
        UUID da = p.getTurni().stream().findFirst().orElse(null);
        if (da == null && r.getIscrizioneProvenienzaId() != null)
            da = iscrizioni.iscrizioniPerId(List.of(r.getIscrizioneProvenienzaId())).stream().map(Iscrizioni.IscrizioneAttiva::lezioneId).findFirst().orElse(null);
        Iscrizioni.Turno rif = da == null ? null : iscrizioni.turniPerId(List.of(da), k.f().g()).stream().findFirst().orElse(null);
        UUID nuovo = rif == null ? null : iscrizioni.turniDelCorso(in.corsoId(), k.f().dal(), k.f().al(), k.f().g()).stream()
            .filter(t -> t.giornoSettimana() == rif.giornoSettimana() && t.inizio().equals(rif.inizio())).map(Iscrizioni.Turno::lezioneId).findFirst().orElse(null);
        Map<UUID, Iscrizioni.CorsoBreve> nomi = iscrizioni.corsi(List.of(r.getCorsoId(), in.corsoId())).stream().collect(Collectors.toMap(Iscrizioni.CorsoBreve::id, x -> x));
        String nota = "Da " + nomi.get(r.getCorsoId()).nome() + " a " + nomi.get(in.corsoId()).nome();
        r.corso(in.corsoId());
        r.getPreferenze().clear();
        richieste.saveAndFlush(r);
        if (nuovo != null) r.getPreferenze().add(nuovo);
        p.turni(nuovo == null ? Set.of() : Set.of(nuovo));
        storico.scrivi(r.getId(), TipoEvento.CORSO_CAMBIATO, u, null, null, nota, false);
        richieste.flush();
        proposte.flush();
        return esito(u, k);
    }

    @Transactional
    Dto.Evento nota(Utente u, UUID id, Dto.NotaInput in) {
        K k = apri(u, id, true);
        String nota = in == null || in.nota() == null ? "" : in.nota().strip();
        if (nota.isEmpty() || nota.length() > 300)
            throw new IllegalArgumentException("Non si può salvare la nota: è vuota o più lunga di 300 caratteri.\nScrivila in poche righe: poi salva di nuovo.");
        if (in.canale() == Canale.APP) throw new IllegalArgumentException("Non si può salvare la nota: il canale «app» è per l'app delle famiglie.\nScegli sportello, telefono, email o modulo: oppure lascia vuoto.");
        giornoValido(in.giorno(), k.f().oggi());
        RichiestaEvento e = storico.scrivi(k.r().getId(), TipoEvento.NOTA, u, in.giorno(), in.canale(), nota, Boolean.TRUE.equals(in.perContoDellaFamiglia()));
        return new Dto.Evento(e.getId(), e.getTipo(), e.getRegistratoIl(), new Dto.Persona(u.personaId(), persone.nomiCompleti(List.of(u.personaId())).getOrDefault(u.personaId(), "?")),
            e.getGiorno(), e.getCanale(), e.getNota(), e.isPerConto());
    }

    @Transactional
    Dto.Richiesta annulla(Utente u, UUID id, Dto.AnnullaInput in) {
        K k = apri(u, id, true);
        Richiesta r = k.r();
        if (RinunciaService.serveRecesso(r))
            throw new Conflitto("Non si può annullare: la richiesta è " + r.getStato().testo() + (r.getAbbonamentoId() != null ? " e ha un abbonamento" : "") + ".\n"
                + "Usa «Rinuncia con rimborso»: chiude l'iscrizione e calcola il rimborso.", "SERVE_RECESSO");
        String motivo = nota(in == null ? null : in.motivo());
        r.passaA(StatoRichiesta.ANNULLATA, "annullare");
        togliBozzaDiNuova(r);
        for (Proposta p : proposte.findByRichiestaIdOrderByNumeroDesc(r.getId()))
            if (p.getStato().occupa()) p.stato(StatoProposta.RITIRATA);
        r.annullata(motivo);
        storico.scrivi(r.getId(), TipoEvento.ANNULLATA, u, null, null, motivo, false);
        richieste.flush();
        proposte.flush();
        return esito(u, k);
    }
}
