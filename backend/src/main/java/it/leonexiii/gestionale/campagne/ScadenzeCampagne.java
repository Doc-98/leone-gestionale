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
    private final GraduatoriaService graduatoria;
    private final AccontoCampagne acconto;

    ScadenzeCampagne(CampagnaRepository campagne, PropostaRepository proposte, RichiesteCampagnaRepository richieste, Storico storico, TransactionTemplate transazione,
                     Clock orologio, GraduatoriaService graduatoria, AccontoCampagne acconto, @Value("${gestionale.campagne.cron:0 5 0 * * *}") String cron) {
        this.graduatoria = graduatoria;
        this.acconto = acconto;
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
        try {
            int a = ritentaAcconti();
            if (a > 0) log.info("Acconti pagati ({}): {} iscrizioni recuperate", quando, a);
        } catch (RuntimeException e) {
            log.error("Iscrizione per acconto pagato non riuscita ({})", quando, e);
        }
        try {
            int f = fotografaPrecedenze();
            if (f > 0) log.info("Precedenze delle campagne ({}): {} campagne fotografate", quando, f);
        } catch (RuntimeException e) {
            log.error("Fotografia delle precedenze non riuscita ({})", quando, e);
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
            if (c.isScadenzaAutomatica()) totale += scadiAcconti(c, oggi);
        }
        return totale;
    }

    /**
     * Chi ha pagato l'acconto ma non risulta iscritto (l'iscrizione non era riuscita) si riprova, campagna per campagna. Ripeterlo non cambia niente.
     *
     * @return quante richieste sono diventate iscritte ora
     */
    public int ritentaAcconti() {
        int totale = 0;
        for (Campagna c : campagne.findAll()) {
            if (c.getStato() != StatoCampagna.APERTA) continue;
            try {
                totale += acconto.ritenta(c.getId());
            } catch (RuntimeException e) {
                log.error("Acconti della campagna {} non riprovati", c.getId(), e);
            }
        }
        return totale;
    }

    /**
     * Fotografa le precedenze: per ogni campagna aperta con la chiusura passata (oggi dopo il giorno di chiusura) e non ancora
     * fotografata, salva categoria e posizione delle richieste arrivate entro la chiusura. Senza utente; ripeterla non cambia niente.
     * Una campagna alla volta, ognuna in una transazione con la riga bloccata.
     *
     * @return quante campagne ha fotografato ora
     */
    public int fotografaPrecedenze() {
        LocalDate oggi = LocalDate.now(orologio);
        int totale = 0;
        for (Campagna c : campagne.findAll()) {
            if (c.getStato() != StatoCampagna.APERTA || c.getChiusuraPrecedenze() == null || !oggi.isAfter(c.getChiusuraPrecedenze()) || c.getPrecedenzeFotografateIl() != null) continue;
            try {
                Boolean fatta = transazione.execute(t -> graduatoria.fotografa(c.getId()));
                if (Boolean.TRUE.equals(fatta)) totale++;
            } catch (RuntimeException e) {
                log.error("Fotografia delle precedenze della campagna {} non riuscita", c.getId(), e);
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

    /**
     * L'acconto non pagato: la proposta accettata con l'abbonamento, scaduta prima di oggi, scade senza che sia stato pagato niente.
     * Una richiesta alla volta, ognuna nella sua transazione: se una non si può fare (es. ci sono pagamenti registrati) resta alla
     * segreteria e il giro continua con le altre.
     */
    private int scadiAcconti(Campagna campagna, LocalDate oggi) {
        int n = 0;
        for (Richiesta candidata : richieste.accettateConAbbonamento(campagna.getId())) {
            UUID richiestaId = candidata.getId();
            try {
                Boolean fatta = transazione.execute(t -> scadiAcconto(campagna.getId(), richiestaId, oggi));
                if (Boolean.TRUE.equals(fatta)) n++;
            } catch (RuntimeException e) {
                log.error("Scadenza per acconto della richiesta {} non riuscita: resta alla segreteria", richiestaId, e);
            }
        }
        return n;
    }

    private boolean scadiAcconto(UUID campagnaId, UUID richiestaId, LocalDate oggi) {
        Campagna c = campagne.bloccata(campagnaId).orElse(null);
        if (c == null || c.getStato() != StatoCampagna.APERTA || !c.isScadenzaAutomatica()) return false;
        Richiesta r = richieste.findById(richiestaId).orElse(null);
        if (r == null || r.getStato() != StatoRichiesta.ACCETTATA || r.getAbbonamentoId() == null) return false;
        Proposta p = proposte.findByRichiestaIdOrderByNumeroDesc(r.getId()).stream().findFirst().orElse(null);
        if (p == null || p.getStato() != StatoProposta.ACCETTATA || p.getScadeIl() == null || !p.getScadeIl().isBefore(oggi)) return false;
        boolean fatta = acconto.scadutoPerAcconto(r, p, null, oggi);
        proposte.flush();
        return fatta;
    }
}
