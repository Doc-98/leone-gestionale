package it.leonexiii.gestionale.notifiche;

import it.leonexiii.gestionale.identita.Permesso;
import jakarta.persistence.EntityManager;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * API pubblica degli avvisi per lo staff (ADR 0039). Le sorgenti degli altri moduli creano e ritirano avvisi da qui.
 * Dentro una transazione l'avviso si scrive <b>dopo il commit</b>, in una transazione propria: se l'operazione fallisce
 * l'avviso non nasce; se è il salvataggio dell'avviso a fallire, l'errore va nel log e l'operazione resta riuscita.
 * Una stessa chiave non crea mai un secondo avviso. Un tipo spento non crea avvisi nuovi.
 */
@Service
public class Avvisi {

    private static final Logger log = LoggerFactory.getLogger(Avvisi.class);

    public record Collegamento(String sezione, String rif) {}

    /**
     * Per un tipo a permesso conta {@code ambitoImpiantoId} (null = tutta la società) e il permesso si prende dalle
     * impostazioni; per un tipo a persona conta {@code perPersonaId} (obbligatorio).
     */
    public record NuovoAvviso(String chiave, UUID oggettoId, String titolo, String testo, String luogo, Collegamento collegamento,
                              UUID ambitoImpiantoId, UUID perPersonaId, UUID autorePersonaId, Instant scadeIl) {}

    private final EntityManager em;
    private final ImpostazioneAvvisoRepository impostazioni;
    private final ImpostazioniAvvisiRepository generali;
    private final TransactionTemplate nuovaTransazione;
    private final Clock orologio;

    Avvisi(EntityManager em, ImpostazioneAvvisoRepository impostazioni, ImpostazioniAvvisiRepository generali,
           PlatformTransactionManager tm, Clock orologio) {
        this.em = em;
        this.impostazioni = impostazioni;
        this.generali = generali;
        this.nuovaTransazione = new TransactionTemplate(tm);
        this.nuovaTransazione.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.orologio = orologio;
    }

    /** Crea l'avviso (R10, R11, R14). Il permesso destinatario lo prende dalle impostazioni del tipo. */
    public void crea(TipoAvviso tipo, NuovoAvviso a) {
        String cosa = "creare l'avviso " + (a == null ? "?" : a.chiave());
        dopoIlCommit(cosa, () -> {
            controlla(tipo, a);
            inTransazione(cosa, () -> inserisci(tipo, a));
        });
    }

    /** Ritira (cancella, per tutti) gli avvisi del tipo che si riferiscono a quell'oggetto (R12). */
    public void ritira(TipoAvviso tipo, UUID oggettoId) {
        String cosa = "ritirare gli avvisi " + tipo + " di " + oggettoId;
        dopoIlCommit(cosa, () -> inTransazione(cosa, () ->
            em.createQuery("delete from AvvisoStaff a where a.tipo = :t and a.oggettoId = :o").setParameter("t", tipo.name()).setParameter("o", oggettoId).executeUpdate()));
    }

    public void ritira(TipoAvviso tipo, String chiave) {
        String cosa = "ritirare l'avviso " + chiave;
        dopoIlCommit(cosa, () -> inTransazione(cosa, () ->
            em.createQuery("delete from AvvisoStaff a where a.tipo = :t and a.chiave = :c").setParameter("t", tipo.name()).setParameter("c", chiave).executeUpdate()));
    }

    /** Crea i mancanti e ritira gli altri del tipo (per i controlli periodici). Con il tipo spento non fa niente. */
    public void allinea(TipoAvviso tipo, List<NuovoAvviso> attuali) {
        String cosa = "allineare gli avvisi " + tipo;
        dopoIlCommit(cosa, () -> {
            if (!acceso(tipo)) return;
            Set<String> chiavi = new HashSet<>();
            attuali.forEach(a -> chiavi.add(a.chiave()));
            inTransazione(cosa, () -> {
                if (chiavi.isEmpty()) em.createQuery("delete from AvvisoStaff a where a.tipo = :t").setParameter("t", tipo.name()).executeUpdate();
                else em.createQuery("delete from AvvisoStaff a where a.tipo = :t and a.chiave not in :k").setParameter("t", tipo.name()).setParameter("k", chiavi).executeUpdate();
            });
            // una transazione per avviso: un doppione o un dato sbagliato non ferma gli altri
            for (NuovoAvviso a : attuali) {
                try {
                    controlla(tipo, a);
                } catch (RuntimeException e) {
                    log.error("Avvisi: avviso non valido ({})", a.chiave(), e);
                    continue;
                }
                inTransazione("creare l'avviso " + a.chiave(), () -> inserisci(tipo, a));
            }
        });
    }

    public boolean acceso(TipoAvviso tipo) {
        return impostazioni.findById(tipo.name()).map(ImpostazioneAvviso::isAcceso).orElse(true);
    }

    /** I giorni prima del turno scoperto (1–14, di partenza 3). */
    public int giorni(TipoAvviso tipo) {
        return impostazioni.findById(tipo.name()).map(ImpostazioneAvviso::getGiorni).orElse(3);
    }

    /** Cancella gli avvisi più vecchi della conservazione scelta, con le loro letture (R16). Restituisce quanti. */
    public int pulisci() {
        Integer n = nuovaTransazione.execute(s -> {
            int giorni = generali.findById(1).map(ImpostazioniAvvisi::getConservazioneGiorni).orElse(90);
            Instant limite = orologio.instant().minus(giorni, ChronoUnit.DAYS);
            return em.createQuery("delete from AvvisoStaff a where a.creatoIl < :l").setParameter("l", limite).executeUpdate();
        });
        return n == null ? 0 : n;
    }

    // ── Dentro ──────────────────────────────────────────────────────────────

    /** Il permesso destinatario di un tipo a permesso, come impostato adesso. */
    String permessoDi(TipoAvviso tipo) {
        return impostazioni.findById(tipo.name()).map(ImpostazioneAvviso::getPermesso).filter(p -> p != null && !p.isBlank())
            .orElse(tipo.permessoDiPartenza() == null ? null : tipo.permessoDiPartenza().name());
    }

    private void inserisci(TipoAvviso tipo, NuovoAvviso a) {
        if (!acceso(tipo)) return;
        boolean esiste = !em.createQuery("select a.id from AvvisoStaff a where a.chiave = :c").setParameter("c", a.chiave()).setMaxResults(1).getResultList().isEmpty();
        if (esiste) return;
        Instant ora = orologio.instant().truncatedTo(ChronoUnit.MICROS);
        em.persist(new AvvisoStaff(tipo, a, permessoDi(tipo), ora));
        em.flush();
    }

    private static void controlla(TipoAvviso tipo, NuovoAvviso a) {
        if (a.chiave() == null || a.titolo() == null) throw new IllegalArgumentException("Un avviso ha sempre una chiave e un titolo.");
        if (tipo.destinatario() == TipoAvviso.Destinatario.PERSONA && a.perPersonaId() == null)
            throw new IllegalArgumentException("L'avviso «" + tipo.nome() + "» va a una persona: indica per chi.");
    }

    /** Una transazione propria: un errore (o un doppione) si registra nel log e non risale a chi ha chiamato. */
    private void inTransazione(String cosa, Runnable lavoro) {
        try {
            nuovaTransazione.executeWithoutResult(s -> lavoro.run());
        } catch (DataIntegrityViolationException e) {
            log.debug("Avviso già presente ({})", cosa);
        } catch (RuntimeException e) {
            log.error("Avvisi: non è riuscito a {}", cosa, e);
        }
    }

    private void dopoIlCommit(String cosa, Runnable lavoro) {
        Runnable sicuro = () -> {
            try {
                lavoro.run();
            } catch (RuntimeException e) {
                log.error("Avvisi: non è riuscito a {}", cosa, e);
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    sicuro.run();
                }
            });
        } else {
            sicuro.run();
        }
    }

    /** Per i permessi ammessi nelle impostazioni. */
    static boolean ammesso(TipoAvviso tipo, Permesso p) {
        return tipo.permessiAmmessi().contains(p);
    }
}
