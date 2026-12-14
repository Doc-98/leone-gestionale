package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.clienti.AbbonamentiListino;
import it.leonexiii.gestionale.pagamenti.Pagamenti;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * L'acconto della conferma (fase 4, R6). Quando la rata 1 dell'abbonamento risulta pagata del tutto, dopo il commit del pagamento e in
 * una transazione sua, la richiesta accettata si iscrive ai turni della proposta (dal giorno di conto alla fine del periodo) senza
 * utente («dal gestionale»). Se l'iscrizione non riesce il pagamento resta: la richiesta resta accettata con una nota nello storico e
 * il giro notturno ritenta. L'acconto non pagato alla scadenza annulla l'abbonamento a catena (solo se non è stato pagato niente).
 */
@Component
class AccontoCampagne {

    private static final Logger log = LoggerFactory.getLogger(AccontoCampagne.class);
    private static final DateTimeFormatter GIORNO_MESE = DateTimeFormatter.ofPattern("dd/MM");
    private static final DateTimeFormatter DATA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final Contesto ctx;
    private final RichiesteCampagnaRepository richieste;
    private final PropostaRepository proposte;
    private final Storico storico;
    private final Iscrizioni iscrizioni;
    private final AbbonamentiListino abbonamenti;
    private final Pagamenti pagamenti;
    private final Clock orologio;
    private final TransactionTemplate nuova;

    AccontoCampagne(Contesto ctx, RichiesteCampagnaRepository richieste, PropostaRepository proposte, Storico storico, Iscrizioni iscrizioni, AbbonamentiListino abbonamenti,
                    Pagamenti pagamenti, Clock orologio, PlatformTransactionManager tm) {
        this.ctx = ctx;
        this.richieste = richieste;
        this.proposte = proposte;
        this.storico = storico;
        this.iscrizioni = iscrizioni;
        this.abbonamenti = abbonamenti;
        this.pagamenti = pagamenti;
        this.orologio = orologio;
        this.nuova = new TransactionTemplate(tm);
        this.nuova.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** La rata 1 di un abbonamento è pagata del tutto: se è l'acconto di una conferma, iscrive. Mai un'eccezione verso il pagamento. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void rataPagata(Pagamenti.RataPagata e) {
        if (e.origine() != Pagamenti.Origine.ABBONAMENTO || e.rata() != 1) return;
        try {
            List<UUID> candidate = nuova.execute(st -> richieste.findByAbbonamentoId(e.riferimentoId()).stream()
                .filter(r -> r.getStato() == StatoRichiesta.ACCETTATA).map(Richiesta::getId).toList());
            if (candidate == null) return;
            for (UUID id : candidate) iscriviPerAcconto(id, e.pagataIl());
        } catch (RuntimeException ex) {
            log.error("Acconto pagato: iscrizione non riuscita per l'abbonamento {}", e.riferimentoId(), ex);
        }
    }

    /**
     * Iscrive una richiesta accettata il cui acconto è pagato. Una transazione sua, con la campagna bloccata. Se non riesce, il motivo va
     * nello storico (in un'altra transazione) e si riprova la notte dopo.
     *
     * @return {@code true} se la richiesta è diventata iscritta
     */
    boolean iscriviPerAcconto(UUID richiestaId, LocalDate pagataIl) {
        try {
            Boolean fatta = nuova.execute(st -> iscrivi(richiestaId, pagataIl));
            return Boolean.TRUE.equals(fatta);
        } catch (RuntimeException ex) {
            log.warn("Acconto pagato: iscrizione della richiesta {} non riuscita: {}", richiestaId, ex.getMessage());
            String perche = ex.getMessage() == null ? "errore sconosciuto" : ex.getMessage().split("\n")[0];
            nuova.executeWithoutResult(st -> storico.scrivi(richiestaId, TipoEvento.NOTA, null, null, null,
                tronca("L'acconto è pagato ma l'iscrizione non è riuscita: " + perche + " Iscrivi a mano dalla griglia; il gestionale riprova ogni notte."), false));
            return false;
        }
    }

    private boolean iscrivi(UUID richiestaId, LocalDate pagataIl) {
        UUID campagnaId = richieste.campagnaDi(richiestaId).orElse(null);
        if (campagnaId == null) return false;
        Campagna c = ctx.bloccata(campagnaId);
        Richiesta r = richieste.findById(richiestaId).orElse(null);
        if (r == null || r.getStato() != StatoRichiesta.ACCETTATA || r.getAbbonamentoId() == null) return false;
        Proposta p = proposte.findByRichiestaIdOrderByNumeroDesc(r.getId()).stream().findFirst().orElse(null);
        if (p == null || p.getTurni().isEmpty()) return false; // posto nel livello, senza turni: resta accettata, con l'acconto pagato
        Contesto.Finestra f = ctx.finestra(c);
        ctx.bloccaCorso(r.getCorsoId(), f);
        UUID prima = null;
        for (UUID l : p.getTurni()) {
            var fatta = iscrizioni.iscriviDalGestionale(l, r.getPersonaId(), f.g(), f.al());
            if (prima == null) prima = fatta.iscrizioneId();
        }
        r.iscritta(prima, r.getAbbonamentoId());
        r.passaA(StatoRichiesta.ISCRITTA, "iscrivere");
        p.stato(StatoProposta.ACCETTATA);
        LocalDate giorno = pagataIl != null ? pagataIl : f.oggi();
        storico.scrivi(r.getId(), TipoEvento.ISCRITTA, null, f.oggi(), null, "Acconto pagato il " + giorno.format(GIORNO_MESE), false);
        richieste.flush();
        return true;
    }

    /** Il giro notturno: chi ha pagato l'acconto e non è ancora iscritto (l'iscrizione non era riuscita) si riprova. */
    int ritenta(UUID campagnaId) {
        int n = 0;
        List<Richiesta> candidate = richieste.accettateConAbbonamento(campagnaId);
        for (Richiesta r : candidate)
            if (pagamenti.statoRata(Pagamenti.Origine.ABBONAMENTO, r.getAbbonamentoId(), 1) == Pagamenti.StatoRata.PAGATA && iscriviPerAcconto(r.getId(), null)) n++;
        return n;
    }

    /** Lo stato dell'acconto di una richiesta con abbonamento, per l'API: DA_PAGARE, IN_PARTE o PAGATO. */
    String stato(Richiesta r) {
        Pagamenti.StatoRata s = pagamenti.statoRata(Pagamenti.Origine.ABBONAMENTO, r.getAbbonamentoId(), 1);
        return s == Pagamenti.StatoRata.PAGATA ? "PAGATO" : s == Pagamenti.StatoRata.IN_PARTE ? "IN_PARTE" : "DA_PAGARE";
    }

    /**
     * La proposta con l'acconto è scaduta: se non è stato pagato niente, l'abbonamento si annulla a catena e la richiesta diventa scaduta.
     * Senza utente = il giro di mezzanotte; con un utente è la segreteria. Pagato in parte o del tutto: non si fa niente da soli.
     *
     * @return {@code true} se la richiesta è diventata scaduta
     */
    boolean scadutoPerAcconto(Richiesta r, Proposta p, it.leonexiii.gestionale.identita.Utente u, LocalDate oggi) {
        if (pagamenti.statoRata(Pagamenti.Origine.ABBONAMENTO, r.getAbbonamentoId(), 1) != Pagamenti.StatoRata.NON_PAGATA) return false;
        LocalDate scade = p.getScadeIl();
        abbonamenti.annullaDalGestionale(r.getAbbonamentoId(), "Proposta scaduta il " + (scade == null ? oggi : scade).format(DATA));
        p.stato(StatoProposta.SCADUTA);
        r.passaA(StatoRichiesta.SCADUTA, "far scadere la proposta");
        r.abbonamento(null); // l'abbonamento è annullato: un'eventuale nuova conferma ne farà un altro
        storico.scrivi(r.getId(), TipoEvento.SCADUTA, u, oggi, null, "Acconto non pagato", false);
        return true;
    }

    private static String tronca(String s) {
        return s.length() > 600 ? s.substring(0, 600) : s;
    }
}
