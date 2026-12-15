package it.leonexiii.gestionale.pianovasca;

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
 * L'uscita alla data delle liste d'attesa (ADR 0026, fase 4): una voce con «aspetta fino al» esce il giorno dopo quella data
 * (la data vale fino a fine giornata): stato {@code USCITA}, giorno di chiusura e un evento «uscita» senza autore («dal
 * gestionale»). Una voce senza «fino al» non esce da sola. La richiesta della campagna, che sta in un altro modulo, non cambia.
 *
 * Gira pochi minuti dopo la mezzanotte (Europe/Rome; {@code gestionale.attesa.cron}, «-» la spegne) e all'avvio del server, per
 * recuperare una notte persa: ripeterla lo stesso giorno non cambia niente. Una voce alla volta, ognuna nella sua transazione.
 */
@Service
public class UsciteAttesa {

    private static final Logger log = LoggerFactory.getLogger(UsciteAttesa.class);

    private final AttesaRepository attese;
    private final AttesaEventoRepository eventi;
    private final TransactionTemplate transazione;
    private final Clock orologio;
    private final String cron;

    UsciteAttesa(AttesaRepository attese, AttesaEventoRepository eventi, TransactionTemplate transazione, Clock orologio,
                 @Value("${gestionale.attesa.cron:0 10 0 * * *}") String cron) {
        this.attese = attese;
        this.eventi = eventi;
        this.transazione = transazione;
        this.orologio = orologio;
        this.cron = cron;
    }

    @Scheduled(cron = "${gestionale.attesa.cron:0 10 0 * * *}", zone = "Europe/Rome")
    void giroPianificato() {
        esegui("giro di mezzanotte");
    }

    /** All'avvio: se il server era spento a mezzanotte, le uscite di ieri si recuperano adesso. */
    @EventListener(ApplicationReadyEvent.class)
    void alVia() {
        if ("-".equals(cron.strip())) return;
        esegui("avvio");
    }

    private void esegui(String quando) {
        try {
            int n = chiudiScadute();
            if (n > 0) log.info("Liste d'attesa ({}): {} voci uscite alla data", quando, n);
        } catch (RuntimeException e) {
            log.error("Uscita alla data delle liste d'attesa non riuscita ({})", quando, e);
        }
    }

    /**
     * Chiude le voci in attesa con «fino al» prima di oggi.
     *
     * @return quante voci ha chiuso ora
     */
    public int chiudiScadute() {
        LocalDate oggi = LocalDate.now(orologio);
        List<UUID> ids = attese.scadute(oggi);
        int chiuse = 0;
        for (UUID id : ids) {
            try {
                Boolean fatta = transazione.execute(t -> chiudi(id, oggi));
                if (Boolean.TRUE.equals(fatta)) chiuse++;
            } catch (RuntimeException e) {
                log.error("Uscita alla data della voce {} non riuscita", id, e);
            }
        }
        return chiuse;
    }

    private boolean chiudi(UUID id, LocalDate oggi) {
        Attesa a = attese.findById(id).orElse(null);
        // riletta nella sua transazione: nel frattempo può essere stata iscritta, tolta o cambiata
        if (a == null || !a.inAttesa() || a.getFinoAl() == null || !a.getFinoAl().isBefore(oggi)) return false;
        var adesso = orologio.instant();
        a.chiudi(Attesa.Stato.USCITA, adesso);
        eventi.save(new AttesaEvento(a.getId(), AttesaEvento.Tipo.USCITA, adesso, null));
        return true;
    }
}
