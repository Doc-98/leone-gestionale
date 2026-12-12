package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.notifiche.Posta;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import it.leonexiii.gestionale.societa.Societa;
import java.time.DayOfWeek;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** La ricevuta della domanda: il PDF con il codice (scaricabile e per email), per le richieste nuove (ADR 0026, §6). */
@Service
class RicevutaDomandaService {

    static final DateTimeFormatter DATA = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DATA_ORA = DateTimeFormatter.ofPattern("dd/MM/yyyy 'alle' HH:mm");

    record Pdf(String nome, byte[] dati) {}

    private final Contesto ctx;
    private final RichiesteCampagneService vista;
    private final RichiesteCampagnaRepository richieste;
    private final GraduatoriaService graduatoria;
    private final Persone persone;
    private final Iscrizioni iscrizioni;
    private final Societa societa;
    private final Posta posta;
    private final Storico storico;
    private final it.leonexiii.gestionale.struttura.Impianti impianti;

    RicevutaDomandaService(Contesto ctx, RichiesteCampagneService vista, RichiesteCampagnaRepository richieste, GraduatoriaService graduatoria, Persone persone,
                           Iscrizioni iscrizioni, Societa societa, Posta posta, Storico storico, it.leonexiii.gestionale.struttura.Impianti impianti) {
        this.impianti = impianti;
        this.ctx = ctx;
        this.vista = vista;
        this.richieste = richieste;
        this.graduatoria = graduatoria;
        this.persone = persone;
        this.iscrizioni = iscrizioni;
        this.societa = societa;
        this.posta = posta;
        this.storico = storico;
    }

    private Richiesta nuova(Utente u, UUID id, Campagna[] campagna) {
        Richiesta r = vista.trova(id);
        Campagna c = ctx.campagna(r.getCampagnaId());
        ctx.richiediIscrizioni(u, c.getImpiantoId());
        if (r.getTipo() != TipoRichiesta.NUOVA)
            throw new it.leonexiii.gestionale.condiviso.Conflitto("Non si può fare la ricevuta: è una riconferma e non ha un codice di domanda.\nLa ricevuta c'è solo per le richieste nuove.", "NESSUNA_RICEVUTA");
        campagna[0] = c;
        return r;
    }

    @Transactional(readOnly = true)
    Pdf pdf(Utente u, UUID id) {
        Campagna[] cc = new Campagna[1];
        Richiesta r = nuova(u, id, cc);
        return new Pdf("ricevuta-" + r.getCodice() + ".pdf", PdfRicevutaDomanda.crea(dati(cc[0], r)));
    }

    private PdfRicevutaDomanda.Dati dati(Campagna c, Richiesta r) {
        Contesto.Finestra f = ctx.finestra(c);
        GraduatoriaService.Calcolo k = graduatoria.calcola(c, f, r.getCorsoId());
        int n = k.criteri().size();
        Graduatoria.Posizionata p = k.esito().di(r.getId());
        Persone.PersonaScheda persona = persone.schede(List.of(r.getPersonaId())).get(r.getPersonaId());
        Iscrizioni.CorsoBreve corso = iscrizioni.corsi(List.of(r.getCorsoId())).stream().findFirst().orElseThrow(() -> new NonTrovato("Non si trova il corso: forse è stato tolto.\nAggiorna la pagina: poi riprova."));
        Societa.Dati s = societa.dati();
        String indirizzo = java.util.stream.Stream.of(s.indirizzo(), java.util.stream.Stream.of(s.cap(), s.citta()).filter(x -> x != null && !x.isBlank()).collect(Collectors.joining(" ")))
            .filter(x -> x != null && !x.isBlank()).collect(Collectors.joining(" · "));
        Map<UUID, Contesto.TurnoPosti> turni = ctx.turniPerId(c, r.getPreferenze(), f.g());
        List<String> turniTesto = new ArrayList<>();
        int i = 0;
        for (UUID l : r.getPreferenze()) {
            Contesto.TurnoPosti t = turni.get(l);
            if (t == null) continue;
            turniTesto.add(++i + "ª scelta: " + DayOfWeek.of(t.turno().giornoSettimana()).getDisplayName(TextStyle.FULL, Locale.ITALIAN) + " alle " + t.turno().inizio());
        }
        int indice = p != null ? p.categoria() : k.riga(r.getId()) == null ? n + 1 : Graduatoria.categoria(k.riga(r.getId()), n, c.getChiusuraPrecedenze(), k.fotografata());
        String categoria = graduatoria.categoria(k, indice, null, false).nome();
        String posizione = null;
        if (p != null && p.posizione() != null) {
            if (Graduatoria.dopoChiusura(r.getArrivataIl(), c.getChiusuraPrecedenze())) posizione = "in fondo, in ordine di arrivo";
            else if (k.fotografata()) posizione = p.posizione() + "ª";
            else posizione = p.posizione() + "ª, indicativa" + (c.getChiusuraPrecedenze() == null ? "" : " fino al " + DATA.format(c.getChiusuraPrecedenze()));
        }
        List<String> criteri = new ArrayList<>();
        for (int j = 1; j <= n + 1; j++) criteri.add(graduatoria.categoria(k, j, null, false).nome());
        String frase = c.getChiusuraPrecedenze() == null ? "Dentro ogni categoria si va in ordine di arrivo della richiesta."
            : "Le richieste arrivate dopo il " + DATA.format(c.getChiusuraPrecedenze()) + " vanno in fondo, in ordine di arrivo.";
        String volte = r.getVolte() == 1 ? "una volta a settimana" : r.getVolte() + " volte a settimana";
        String arrivata = DATA_ORA.format(r.getArrivataIl().atZone(Graduatoria.ROMA)) + (r.getCanale() == null ? "" : " · " + canale(r.getCanale()));
        Map<UUID, List<String>> dv = graduatoria.daVerificare(c, List.of(r));
        return new PdfRicevutaDomanda.Dati(s.nome(), indirizzo, impianti.tutti().stream().filter(im -> im.id().equals(c.getImpiantoId())).map(it.leonexiii.gestionale.struttura.Impianti.ImpiantoBreve::nome).findFirst().orElse("?"), c.getNome(), ctx.oggi(), r.getCodice(), persona.nomeCompleto(), corso.nome(), volte,
            turniTesto, categoria, dv.getOrDefault(r.getId(), List.of()), arrivata, posizione, criteri, frase, c.getDurataNuova());
    }

    private static String canale(Canale c) {
        return switch (c) {
            case SPORTELLO -> "allo sportello";
            case TELEFONO -> "per telefono";
            case EMAIL -> "per email";
            case MODULO -> "con il modulo";
            case APP -> "dall'app";
        };
    }

    @Transactional
    Dto.EsitoRicevutaEmail email(Utente u, UUID id) {
        Campagna[] cc = new Campagna[1];
        Richiesta r = nuova(u, id, cc);
        List<String> dest = persone.destinatari(List.of(r.getPersonaId())).getOrDefault(r.getPersonaId(), List.of());
        Persone.PersonaScheda persona = persone.schede(List.of(r.getPersonaId())).get(r.getPersonaId());
        byte[] pdf = PdfRicevutaDomanda.crea(dati(cc[0], r));
        String oggetto = "La domanda di " + persona.nome() + ": codice " + r.getCodice();
        String testo = "Buongiorno,\n\nabbiamo registrato la domanda di iscrizione di " + persona.nome() + ".\nIl codice di domanda è " + r.getCodice()
            + ": tienilo, serve per sapere a che punto è la richiesta. In allegato la ricevuta.\n\nA presto,\n" + societa.nome();
        Posta.Esito e = posta.invia(r.getPersonaId(), String.join(", ", dest), oggetto, testo, u.personaId(), new Posta.Allegato("ricevuta-" + r.getCodice() + ".pdf", "application/pdf", pdf));
        if (e.stato() == Posta.Stato.INVIATA || e.stato() == Posta.Stato.NON_INVIATA)
            storico.scrivi(r.getId(), TipoEvento.RICEVUTA, u, ctx.oggi(), Canale.EMAIL, null, false);
        return new Dto.EsitoRicevutaEmail(e.stato().name(), dest);
    }
}
