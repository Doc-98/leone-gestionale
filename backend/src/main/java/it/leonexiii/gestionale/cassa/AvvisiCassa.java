package it.leonexiii.gestionale.cassa;

import it.leonexiii.gestionale.notifiche.Avvisi;
import it.leonexiii.gestionale.notifiche.Avvisi.Collegamento;
import it.leonexiii.gestionale.notifiche.Avvisi.NuovoAvviso;
import it.leonexiii.gestionale.notifiche.TipoAvviso;
import java.time.format.DateTimeFormatter;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Cassa aperta da troppo (ADR 0039, S4): ogni 10 minuti ({@code gestionale.avvisi.cassa.cron}, «-» la spegne) e all'avvio
 * allinea gli avvisi alle casse aperte da almeno le ore scelte nelle impostazioni (0 = mai). Chiusa la cassa, l'avviso sparisce.
 */
@Service
public class AvvisiCassa {

    private static final Logger log = LoggerFactory.getLogger(AvvisiCassa.class);
    private static final String[] GIORNI = {"lun", "mar", "mer", "gio", "ven", "sab", "dom"};

    private final CassaService cassa;
    private final Avvisi avvisi;
    private final String cron;

    AvvisiCassa(CassaService cassa, Avvisi avvisi, @Value("${gestionale.avvisi.cassa.cron:0 */10 * * * *}") String cron) {
        this.cassa = cassa;
        this.avvisi = avvisi;
        this.cron = cron;
    }

    @Scheduled(cron = "${gestionale.avvisi.cassa.cron:0 */10 * * * *}", zone = "Europe/Rome")
    void giro() {
        provaAControllare();
    }

    @EventListener(ApplicationReadyEvent.class)
    void alVia() {
        if (!"-".equals(cron.strip())) provaAControllare();
    }

    private void provaAControllare() {
        try {
            controlla();
        } catch (RuntimeException e) {
            log.error("Avvisi della cassa non riusciti", e);
        }
    }

    public void controlla() {
        if (!avvisi.acceso(TipoAvviso.CASSA_APERTA_DA_TROPPO)) return;
        var da = cassa.apertureDaTroppo();
        int ore = da.getKey();
        List<NuovoAvviso> attuali = da.getValue().stream().map(a -> {
            var apertaIl = a.apertaIl().atZone(CassaService.FUSO);
            String quando = GIORNI[apertaIl.getDayOfWeek().getValue() - 1] + " " + apertaIl.format(DateTimeFormatter.ofPattern("dd/MM"))
                + " alle " + apertaIl.format(DateTimeFormatter.ofPattern("HH:mm"));
            return new NuovoAvviso("CASSA_APERTA_DA_TROPPO:" + a.sessioneId(), a.sessioneId(),
                "Cassa aperta da più di " + (ore == 1 ? "1 ora" : ore + " ore"), "«" + a.cassa() + "» · aperta " + quando, null,
                new Collegamento("incassi", null), null, null, null, null);
        }).toList();
        avvisi.allinea(TipoAvviso.CASSA_APERTA_DA_TROPPO, attuali);
    }
}
