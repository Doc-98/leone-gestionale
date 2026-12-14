package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.clienti.AbbonamentiListino;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.Importi;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Autorizzazioni;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.listino.Listino;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Rinuncia dopo l'accettazione = recesso (fase 4, R5): le iscrizioni si chiudono o si tolgono, l'abbonamento recede (le rate non pagate
 * non sono più dovute) e il rimborso va dove dice la regola «Recesso». La richiesta diventa «rinunciata» e il posto liberato entra
 * subito nello scorrimento.
 */
@Service
class RinunciaService {

    private final Contesto ctx;
    private final AzioniService azioni;
    private final RichiesteCampagneService vista;
    private final RichiesteCampagnaRepository richieste;
    private final PropostaRepository proposte;
    private final Storico storico;
    private final Iscrizioni iscrizioni;
    private final AbbonamentiListino abbonamenti;
    private final Autorizzazioni autorizzazioni;
    private final Clock orologio;

    RinunciaService(Contesto ctx, AzioniService azioni, RichiesteCampagneService vista, RichiesteCampagnaRepository richieste, PropostaRepository proposte, Storico storico,
                    Iscrizioni iscrizioni, AbbonamentiListino abbonamenti, Autorizzazioni autorizzazioni, Clock orologio) {
        this.ctx = ctx;
        this.azioni = azioni;
        this.vista = vista;
        this.richieste = richieste;
        this.proposte = proposte;
        this.storico = storico;
        this.iscrizioni = iscrizioni;
        this.abbonamenti = abbonamenti;
        this.autorizzazioni = autorizzazioni;
        this.orologio = orologio;
    }

    /** Vale per una richiesta iscritta, o accettata con un abbonamento (acconto). */
    static boolean serveRecesso(Richiesta r) {
        return r.getStato() == StatoRichiesta.ISCRITTA || (r.getStato() == StatoRichiesta.ACCETTATA && r.getAbbonamentoId() != null);
    }

    private static void controllaStato(Richiesta r) {
        if (!serveRecesso(r))
            throw new Conflitto("Non si può rinunciare con rimborso: la richiesta è " + r.getStato().testo() + ".\n"
                + "Il recesso vale per chi è iscritto o ha pagato l'acconto: per le altre registra la rinuncia come risposta della famiglia.", "STATO_NON_VALIDO");
    }

    /** Le iscrizioni della richiesta ancora valide dal giorno indicato: quelle della sua proposta e quella registrata all'iscrizione. */
    private List<Iscrizioni.IscrizioneAttiva> iscrizioniDi(Campagna c, Contesto.Finestra f, Richiesta r, LocalDate giorno) {
        Proposta p = proposte.findByRichiestaIdOrderByNumeroDesc(r.getId()).stream().findFirst().orElse(null);
        Map<UUID, Iscrizioni.IscrizioneAttiva> trovate = new LinkedHashMap<>();
        for (Iscrizioni.IscrizioneAttiva i : iscrizioni.iscrizioniAttive(List.of(r.getCorsoId()), f.g()))
            if (i.personaId().equals(r.getPersonaId()) && p != null && p.getTurni().contains(i.lezioneId())) trovate.put(i.iscrizioneId(), i);
        if (r.getIscrizioneId() != null) iscrizioni.iscrizioniPerId(List.of(r.getIscrizioneId())).forEach(i -> trovate.putIfAbsent(i.iscrizioneId(), i));
        return trovate.values().stream().filter(i -> i.al() == null || !i.al().isBefore(giorno)).toList();
    }

    @Transactional(readOnly = true)
    Dto.AnteprimaRinuncia anteprima(Utente u, UUID richiestaId, LocalDate giorno) {
        Richiesta r = vista.trova(richiestaId);
        Campagna c = ctx.campagna(r.getCampagnaId());
        ctx.leggere(u, c.getImpiantoId());
        controllaStato(r);
        Contesto.Finestra f = ctx.finestra(c);
        LocalDate g = giorno == null ? f.oggi() : giorno;
        AzioniService.giornoValido(g, f.oggi());
        List<Iscrizioni.IscrizioneAttiva> ii = iscrizioniDi(c, f, r, g);
        UUID abbId = r.getAbbonamentoId();
        BigDecimal pagato = abbId == null ? BigDecimal.ZERO : abbonamenti.pagatoDi(abbId);
        Optional<Listino.Rimborso> prop = abbId == null ? Optional.empty() : abbonamenti.rimborsoProposto(abbId, g);
        LocalDate inizio = inizio(abbId, ii);
        boolean iniziata = inizio != null && !inizio.isAfter(g);
        LocalDate ultimo = iniziata || inizio == null ? g : inizio.minusDays(1);
        Listino.Rimborso x = prop.orElse(null);
        return new Dto.AnteprimaRinuncia(abbId, pagato, x == null ? 0 : x.percentuale(), x == null ? null : x.finoAl(), x == null ? BigDecimal.ZERO.setScale(2) : x.importo(),
            x == null ? Listino.BORSELLINO : x.modo(), x != null, iniziata, ultimo, autorizzazioni.puo(u, Permesso.SCONTI));
    }

    private LocalDate inizio(UUID abbonamentoId, List<Iscrizioni.IscrizioneAttiva> ii) {
        LocalDate dalleIscrizioni = ii.stream().map(Iscrizioni.IscrizioneAttiva::dal).min(LocalDate::compareTo).orElse(null);
        if (abbonamentoId == null) return dalleIscrizioni;
        LocalDate dall = abbonamenti.inizioDi(abbonamentoId);
        return dall != null ? dall : dalleIscrizioni;
    }

    @Transactional
    Dto.Richiesta rinuncia(Utente u, UUID richiestaId, Dto.RinunciaInput in) {
        AzioniService.K k = azioni.apri(u, richiestaId, false);
        Campagna c = k.c();
        Richiesta r = k.r();
        controllaStato(r);
        if (in == null || in.canale() == null || in.canale() == Canale.APP)
            throw new IllegalArgumentException("Non si può registrare la rinuncia: manca il canale.\nScegli come ha avvisato la famiglia: sportello, telefono, email o modulo.");
        LocalDate oggi = k.f().oggi();
        AzioniService.giornoValido(in.giorno(), oggi);
        LocalDate giorno = in.giorno() != null ? in.giorno() : oggi;
        String nota = AzioniService.nota(in.nota());
        UUID abbId = r.getAbbonamentoId();
        List<Iscrizioni.IscrizioneAttiva> ii = iscrizioniDi(c, k.f(), r, giorno);
        LocalDate inizio = inizio(abbId, ii);
        boolean iniziata = inizio != null && !inizio.isAfter(giorno);
        LocalDate ultimo = iniziata || inizio == null ? giorno : inizio.minusDays(1);
        Optional<Listino.Rimborso> proposto = abbId == null ? Optional.empty() : abbonamenti.rimborsoProposto(abbId, giorno);
        // prima il recesso: se l'importo o i permessi non vanno, non si è toccato niente (la transazione intera si annulla comunque)
        Listino.Rimborso esito = null;
        if (abbId != null) {
            Dto.RimborsoInput rb = in.rimborso();
            BigDecimal importo = rb == null ? null : rb.importo();
            String notaRimborso = rb == null ? null : rb.nota();
            String modo = rb == null ? null : rb.modo();
            var rec = abbonamenti.recedi(u, c.getImpiantoId(), abbId, new AbbonamentiListino.Recesso(giorno, ultimo, importo, notaRimborso, modo));
            esito = rec.rimborso();
        }
        // le iscrizioni: non iniziate si tolgono, iniziate finiscono il giorno della rinuncia (non prima del loro inizio)
        for (Iscrizioni.IscrizioneAttiva i : ii) {
            // togliere si può solo ciò che non è ancora iniziato davvero (oggi): giorno non è mai dopo oggi, quindi un'iscrizione che inizia
            // tra il giorno della rinuncia e oggi non si toglie ma finisce il suo primo giorno (l'abbonamento invece vale zero giorni)
            if (i.dal().isAfter(oggi)) {
                iscrizioni.togliIscrizioneNonIniziata(u, i.iscrizioneId());
                if (i.iscrizioneId().equals(r.getIscrizioneId())) r.iscritta(null, r.getAbbonamentoId()); // la riga non c'è più: il riferimento si toglie
            }
            else iscrizioni.terminaIscrizione(u, i.iscrizioneId(), giorno.isBefore(i.dal()) ? i.dal() : giorno);
        }
        List<Proposta> tutte = proposte.findByRichiestaIdOrderByNumeroDesc(r.getId());
        if (!tutte.isEmpty() && tutte.getFirst().getStato() == StatoProposta.ACCETTATA) tutte.getFirst().stato(StatoProposta.RIFIUTATA);
        r.passaA(StatoRichiesta.RINUNCIATA, "registrare la rinuncia");
        String testo = null;
        if (abbId != null) {
            List<String> parti = new ArrayList<>();
            BigDecimal fatto = esito == null ? BigDecimal.ZERO : esito.importo();
            String dove = esito == null || fatto.signum() <= 0 ? "" : Listino.DENARO.equals(esito.modo()) ? " da restituire in denaro" : " nel borsellino";
            BigDecimal prop = proposto.map(Listino.Rimborso::importo).orElse(BigDecimal.ZERO);
            String perc = proposto.map(x -> x.percentuale() + "%").orElse(null);
            if (fatto.signum() <= 0) parti.add("Nessun rimborso" + (fatto.compareTo(prop) != 0 ? " (proposto " + Importi.testo(prop) + (perc == null ? "" : ", " + perc) + ")" : ""));
            else if (fatto.compareTo(prop) != 0) parti.add("Rimborso " + Importi.testo(fatto) + dove + " (proposto " + Importi.testo(prop) + (perc == null ? "" : ", " + perc) + ")");
            else parti.add("Rimborso " + Importi.testo(fatto) + dove + (perc == null ? "" : " (" + perc + ")"));
            String n = in.rimborso() == null || in.rimborso().nota() == null || in.rimborso().nota().isBlank() ? null : in.rimborso().nota().strip();
            if (n != null) parti.add(n);
            if (nota != null) parti.add(nota);
            testo = String.join(" · ", parti);
            if (testo.length() > 600) testo = testo.substring(0, 600);
        } else testo = nota;
        storico.scrivi(r.getId(), abbId != null ? TipoEvento.RECESSO : TipoEvento.RINUNCIA, u, giorno, in.canale(), testo, true);
        richieste.flush();
        proposte.flush();
        return azioni.esito(u, k);
    }
}
