package it.leonexiii.gestionale.identita;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * API pubblica del modulo {@code identita} per i dispositivi registrati (ADR 0003, ADR 0036).
 * Riconosce il dispositivo della richiesta corrente dal cookie {@code LEONE_DISPOSITIVO} e applica
 * le regole di accesso di Livello 2 (scheda essenziale) e il vincolo opzionale sulla scheda completa.
 */
@Service
public class Dispositivi {

    public static final String COOKIE_NOME = "LEONE_DISPOSITIVO";
    private static final Duration INTERVALLO_ULTIMO_USO = Duration.ofMinutes(5);
    private static final ThreadLocal<DispositivoAttivo> CORRENTE = new ThreadLocal<>();

    public record DispositivoAttivo(UUID id, String nome, String postazione, UUID impiantoId) {}

    public record Impostazioni(boolean richiediDispositivoSchedaCompleta, int durataCodiceOre, int bloccoInattivitaMinuti) {}

    private final DispositivoRegistratoRepository repo;
    private final ImpostazioniSicurezzaRepository impostazioniRepo;
    private final Autorizzazioni autorizzazioni;
    private final Clock orologio;
    private volatile Impostazioni cacheImpostazioni;

    Dispositivi(DispositivoRegistratoRepository repo, ImpostazioniSicurezzaRepository impostazioniRepo,
                Autorizzazioni autorizzazioni, Clock orologio) {
        this.repo = repo;
        this.impostazioniRepo = impostazioniRepo;
        this.autorizzazioni = autorizzazioni;
        this.orologio = orologio;
    }

    public Optional<DispositivoAttivo> corrente() {
        return Optional.ofNullable(CORRENTE.get());
    }

    public void impostaCorrente(DispositivoAttivo d) {
        if (d == null) CORRENTE.remove();
        else CORRENTE.set(d);
    }

    public void pulisciCorrente() {
        CORRENTE.remove();
    }

    /** Risolve il cookie del dispositivo dal database: la revoca ha effetto immediato alla richiesta successiva. */
    @Transactional
    public Optional<DispositivoAttivo> risolviDaToken(String tokenInChiaro) {
        if (tokenInChiaro == null || tokenInChiaro.isBlank()) return Optional.empty();
        String hash = sha256(tokenInChiaro.strip());
        return repo.findByTokenHashAndStato(hash, DispositivoRegistrato.ATTIVO).map(d -> {
            Instant adesso = orologio.instant();
            if (d.getUltimoUsoIl() == null || Duration.between(d.getUltimoUsoIl(), adesso).compareTo(INTERVALLO_ULTIMO_USO) >= 0) {
                d.segnaUso(adesso);
            }
            return new DispositivoAttivo(d.getId(), d.getNome(), d.getPostazione(), d.getImpiantoId());
        });
    }

    @Transactional(readOnly = true)
    public Impostazioni impostazioni() {
        Impostazioni c = cacheImpostazioni;
        if (c != null) return c;
        Impostazioni caricate = impostazioniRepo.findById(ImpostazioniSicurezza.ID_UNICO)
            .map(i -> new Impostazioni(i.isRichiediDispositivoSchedaCompleta(), i.getDurataCodiceOre(), i.getBloccoInattivitaMinuti()))
            .orElse(new Impostazioni(false, 1, 10));
        cacheImpostazioni = caricate;
        return caricate;
    }

    public boolean richiediDispositivoSchedaCompleta() {
        return impostazioni().richiediDispositivoSchedaCompleta();
    }

    public int bloccoInattivitaMinuti() {
        return impostazioni().bloccoInattivitaMinuti();
    }

    void invalidaCacheImpostazioni() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {
                    cacheImpostazioni = null;
                }
            });
        } else {
            cacheImpostazioni = null;
        }
    }

    /**
     * Controlla il vincolo opzionale sulla scheda cliente completa: se attivo, richiede un dispositivo registrato
     * tranne per gli admin e chi ha il permesso «Dispositivi registrati» (così nessuno può chiudersi fuori).
     */
    public void richiediPerSchedaCompleta(Utente u) {
        if (!richiediDispositivoSchedaCompleta()) return;
        if (autorizzazioni.admin(u) || autorizzazioni.puo(u, Permesso.DISPOSITIVI)) return;
        if (corrente().isEmpty()) {
            throw new AccessDeniedException(
                "La società consente la scheda cliente completa solo dai dispositivi registrati. Usa un computer della segreteria o chiedi a un amministratore di registrare questo dispositivo.");
        }
    }

    /**
     * Controlla l'accesso alla scheda essenziale (Livello 2): chi ha «Clienti» segue le regole della scheda completa;
     * chi ha solo «Scheda essenziale al banco» deve operare da un dispositivo registrato attivo.
     */
    public DispositivoAttivo richiediPerSchedaEssenziale(Utente u) {
        if (autorizzazioni.puo(u, Permesso.CLIENTI)) {
            richiediPerSchedaCompleta(u);
            return corrente().orElse(null);
        }
        if (!autorizzazioni.puo(u, Permesso.CLIENTI_ESSENZIALE)) {
            throw new AccessDeniedException("Permesso mancante: " + Permesso.CLIENTI_ESSENZIALE.nome() + ".");
        }
        DispositivoAttivo d = corrente().orElseThrow(() ->
            new AccessDeniedException("Per aprire la scheda essenziale serve un dispositivo registrato della società."));
        if (d.impiantoId() != null && !autorizzazioni.puo(u, Permesso.CLIENTI_ESSENZIALE, d.impiantoId())) {
            throw new AccessDeniedException("Non hai il permesso di consultare i clienti su questo impianto.");
        }
        return d;
    }

    static String sha256(String testo) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(testo.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("Algoritmo SHA-256 non disponibile.", e);
        }
    }
}
