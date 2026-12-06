package it.leonexiii.gestionale.campagne;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * La scadenza automatica delle proposte (ADR 0026, §8): un'azione «del gestionale», senza utente. Non c'è un utente di sistema
 * (sarebbe un account con un ruolo): l'evento nello storico ha {@code registrato_da} vuoto. Pochi minuti dopo la mezzanotte
 * (Europe/Rome; {@code gestionale.campagne.cron}, «-» la spegne) e all'avvio del server, per recuperare una notte persa:
 * ripeterla lo stesso giorno non cambia niente. Fa solo ciò che l'impostazione accesa permette e non chiama altri moduli.
 */
@Service
public class ScadenzeCampagne {

    private static final Logger log = LoggerFactory.getLogger(ScadenzeCampagne.class);

    private final CampagnaRepository campagne;
    private final PropostaRepository proposte;
    private final RichiesteCampagnaRepository richieste;
    private final Storico storico;
    private final TransactionTemplate transazione;
    private final Clock orologio;
    private final String cron;

    ScadenzeCampagne(CampagnaRepository campagne, PropostaRepository proposte, RichiesteCampagnaRepository richieste, Storico storico, TransactionTemplate transazione,
                     Clock orologio, @Value("${gestionale.campagne.cron:0 5 0 * * *}") String cron) {
        this.campagne = campagne;
        this.proposte = proposte;
        this.richieste = richieste;
        this.storico = storico;
        this.transazione = transazione;
        this.orologio = orologio;
        this.cron = cron;
    }

    @Scheduled(cron = "${gestionale.campagne.cron:0 5 0 * * *}", zone = "Europe/Rome")
    void giroPianificato() {
        esegui("giro di mezzanotte");
    }

    /** All'avvio: se il server era spento a mezzanotte, le scadenze di ieri si recuperano adesso. */
    @EventListener(ApplicationReadyEvent.class)
    void alVia() {
        if ("-".equals(cron.strip())) return;
        esegui("avvio");
    }

    private void esegui(String quando) {
        try {
            int n = scadiOggi();
            if (n > 0) log.info("Scadenze delle campagne ({}): {} proposte scadute", quando, n);
        } catch (RuntimeException e) {
            log.error("Scadenze delle campagne non riuscite ({})", quando, e);
        }
    }

    /**
     * Per ogni campagna aperta con la scadenza automatica accesa, le proposte aperte con la scadenza passata (scade a fine
     * giornata: il giorno dopo è «oltre») diventano scadute e le loro richieste «proposta» diventano scadute. Una campagna alla
     * volta, ognuna in una transazione con la riga bloccata: un errore su una non ferma le altre.
     *
     * @return quante proposte ha fatto scadere ora
     */
    public int scadiOggi() {
        LocalDate oggi = LocalDate.now(orologio);
        int totale = 0;
        for (Campagna c : campagne.findByStatoAndScadenzaAutomaticaTrue(StatoCampagna.APERTA)) {
            try {
                Integer n = transazione.execute(t -> scadiCampagna(c.getId(), oggi));
                totale += n == null ? 0 : n;
            } catch (RuntimeException e) {
                log.error("Scadenze della campagna {} non riuscite", c.getId(), e);
            }
        }
        return totale;
    }

    private int scadiCampagna(UUID campagnaId, LocalDate oggi) {
        Campagna c = campagne.bloccata(campagnaId).orElse(null);
        if (c == null || c.getStato() != StatoCampagna.APERTA || !c.isScadenzaAutomatica()) return 0;
        List<Proposta> scadute = proposte.scaduteDa(campagnaId, oggi);
        for (Proposta p : scadute) {
            p.stato(StatoProposta.SCADUTA);
            Richiesta r = richieste.findById(p.getRichiestaId()).orElseThrow();
            if (r.getStato() == StatoRichiesta.PROPOSTA) {
                r.passaA(StatoRichiesta.SCADUTA, "far scadere la proposta");
                storico.scrivi(r.getId(), TipoEvento.SCADUTA, null, oggi, null, null, false);
            }
        }
        proposte.flush();
        return scadute.size();
    }
}
