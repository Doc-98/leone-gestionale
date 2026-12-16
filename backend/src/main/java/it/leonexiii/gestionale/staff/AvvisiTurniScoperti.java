package it.leonexiii.gestionale.staff;

import it.leonexiii.gestionale.notifiche.Avvisi;
import it.leonexiii.gestionale.notifiche.Avvisi.Collegamento;
import it.leonexiii.gestionale.notifiche.Avvisi.NuovoAvviso;
import it.leonexiii.gestionale.notifiche.TipoAvviso;
import it.leonexiii.gestionale.struttura.Impianti;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Turni scoperti nei prossimi giorni (ADR 0039, S2): ogni ora ({@code gestionale.avvisi.turni-scoperti.cron}, «-» la spegne)
 * e all'avvio allinea gli avvisi: crea quelli che mancano e ritira quelli dei turni assegnati, annullati o passati.
 */
@Service
public class AvvisiTurniScoperti {

    private static final Logger log = LoggerFactory.getLogger(AvvisiTurniScoperti.class);
    private static final ZoneId FUSO = ZoneId.of("Europe/Rome");

    private final TurnoRepository turni;
    private final Avvisi avvisi;
    private final Impianti impianti;
    private final TransactionTemplate transazione;
    private final Clock orologio;
    private final String cron;

    AvvisiTurniScoperti(TurnoRepository turni, Avvisi avvisi, Impianti impianti, TransactionTemplate transazione, Clock orologio,
                        @Value("${gestionale.avvisi.turni-scoperti.cron:0 5 * * * *}") String cron) {
        this.turni = turni;
        this.avvisi = avvisi;
        this.impianti = impianti;
        this.transazione = transazione;
        this.orologio = orologio;
        this.cron = cron;
    }

    @Scheduled(cron = "${gestionale.avvisi.turni-scoperti.cron:0 5 * * * *}", zone = "Europe/Rome")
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
            log.error("Avvisi dei turni scoperti non riusciti", e);
        }
    }

    /** Allinea gli avvisi ai turni scoperti da oggi a oggi + giorni (compresi) non ancora finiti. */
    public void controlla() {
        if (!avvisi.acceso(TipoAvviso.TURNO_SCOPERTO)) return;
        LocalDateTime ora = LocalDateTime.now(orologio);
        LocalDate oggi = ora.toLocalDate();
        int giorni = avvisi.giorni(TipoAvviso.TURNO_SCOPERTO);
        Map<java.util.UUID, String> luoghi = impianti.tutti().stream().collect(Collectors.toMap(Impianti.ImpiantoBreve::id, Impianti.ImpiantoBreve::nome));
        List<NuovoAvviso> attuali = transazione.execute(s -> turni.scopertiTra(oggi, oggi.plusDays(giorni)).stream()
            .filter(t -> t.getData().atTime(t.getFine()).isAfter(ora))
            .map(t -> {
                Instant scade = t.getData().atTime(t.getFine()).atZone(FUSO).toInstant();
                return new NuovoAvviso("TURNO_SCOPERTO:" + t.getId(), t.getId(), "Turno scoperto " + AvvisiRichieste.giorno(t.getData()),
                    t.getInizio().format(java.time.format.DateTimeFormatter.ofPattern("HH:mm")) + "–" + t.getFine().format(java.time.format.DateTimeFormatter.ofPattern("HH:mm")) + " · " + t.nomePostazione(),
                    luoghi.get(t.impiantoId()), new Collegamento("pianifica", t.getData().toString()), t.impiantoId(), null, null, scade);
            }).toList());
        avvisi.allinea(TipoAvviso.TURNO_SCOPERTO, attuali == null ? List.of() : attuali);
    }
}
