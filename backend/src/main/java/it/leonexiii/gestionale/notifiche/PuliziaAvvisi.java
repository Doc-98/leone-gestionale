package it.leonexiii.gestionale.notifiche;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Ogni notte cancella gli avvisi più vecchi della conservazione scelta ({@code gestionale.avvisi.pulizia.cron}, «-» la spegne). */
@Component
class PuliziaAvvisi {

    private static final Logger log = LoggerFactory.getLogger(PuliziaAvvisi.class);

    private final Avvisi avvisi;
    private final String cron;

    PuliziaAvvisi(Avvisi avvisi, @Value("${gestionale.avvisi.pulizia.cron:0 20 3 * * *}") String cron) {
        this.avvisi = avvisi;
        this.cron = cron;
    }

    @Scheduled(cron = "${gestionale.avvisi.pulizia.cron:0 20 3 * * *}", zone = "Europe/Rome")
    void giro() {
        esegui();
    }

    @EventListener(ApplicationReadyEvent.class)
    void alVia() {
        if (!"-".equals(cron.strip())) esegui();
    }

    private void esegui() {
        try {
            int n = avvisi.pulisci();
            if (n > 0) log.info("Avvisi: cancellati {} avvisi oltre la conservazione", n);
        } catch (RuntimeException e) {
            log.error("Pulizia degli avvisi non riuscita", e);
        }
    }
}
