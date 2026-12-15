package it.leonexiii.gestionale.identita;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Cambio operatore rapido con PIN personale (4–6 cifre) sui dispositivi registrati attivi (ADR 0040).
 */
@Service
class OperatoriPinService {

    static class PinNonValido extends RuntimeException {
        PinNonValido(String messaggio) { super(messaggio); }
    }

    static class TroppiTentativiPin extends RuntimeException {
        TroppiTentativiPin(String messaggio) { super(messaggio); }
    }

    /** Profilo sintetico esposto sui dispositivi registrati: mai email né altri dati sensibili. */
    record OperatoreDto(UUID accountId, String nome, String cognome, String iniziali, String ruolo) {}

    record ElencoOperatori(Dispositivi.DispositivoAttivo dispositivo, int bloccoInattivitaMinuti, List<OperatoreDto> operatori) {}

    record RichiestaCambioOperatore(UUID accountId, String pin) {}

    private static final int MAX_TENTATIVI_PIN = 5;
    private static final Duration FINESTRA_TENTATIVI_PIN = Duration.ofMinutes(10);

    private final AccountRepository account;
    private final AssegnazioneRuoloRepository assegnazioni;
    private final RuoloDefinitoRepository ruoliDefiniti;
    private final Dispositivi dispositivi;
    private final PasswordEncoder encoder;
    private final Clock orologio;
    private final Map<UUID, List<Instant>> fallimenti = new ConcurrentHashMap<>();

    OperatoriPinService(AccountRepository account, AssegnazioneRuoloRepository assegnazioni,
                        RuoloDefinitoRepository ruoliDefiniti, Dispositivi dispositivi,
                        PasswordEncoder encoder, Clock orologio) {
        this.account = account;
        this.assegnazioni = assegnazioni;
        this.ruoliDefiniti = ruoliDefiniti;
        this.dispositivi = dispositivi;
        this.encoder = encoder;
        this.orologio = orologio;
    }

    /** Operatori con PIN attivo abilitati su questo dispositivo registrato (filtrati per impianto se limitato). */
    @Transactional(readOnly = true)
    ElencoOperatori elencoOperatori() {
        Dispositivi.DispositivoAttivo d = dispositivi.corrente()
            .orElseThrow(() -> new AccessDeniedException("Per il cambio operatore rapido serve un dispositivo registrato attivo."));
        LocalDate oggi = LocalDate.now(orologio);
        Map<UUID, List<AssegnazioneRuolo>> perAccount = assegnazioni.tuttiValidi(oggi).stream()
            .collect(Collectors.groupingBy(AssegnazioneRuolo::getAccountId));
        Map<String, String> nomiRuoli = ruoliDefiniti.findAll().stream()
            .collect(Collectors.toMap(RuoloDefinito::getCodice, RuoloDefinito::getNome));

        List<OperatoreDto> lista = new ArrayList<>();
        for (Account a : account.tuttiConPersona()) {
            if (!a.isAttivo() || !a.haPin() || a.isDeveCambiarePassword()) continue;
            List<AssegnazioneRuolo> ruoliCompatibili = perAccount.getOrDefault(a.getId(), List.of()).stream()
                .filter(r -> compatibileConImpianto(r, d.impiantoId()))
                .toList();
            if (ruoliCompatibili.isEmpty()) continue;
            Persona p = a.getPersona();
            String ruoloNome = nomiRuoli.getOrDefault(ruoliCompatibili.getFirst().getRuolo(), ruoliCompatibili.getFirst().getRuolo());
            lista.add(new OperatoreDto(a.getId(), p.getNome(), p.getCognome(), iniziali(p.getNome(), p.getCognome()), ruoloNome));
        }
        return new ElencoOperatori(d, dispositivi.bloccoInattivitaMinuti(), lista);
    }

    /** Verifica il PIN di un operatore su un dispositivo registrato attivo, con rate limit dedicato per account. */
    @Transactional
    Utente verificaCambioOperatore(RichiestaCambioOperatore in) {
        Dispositivi.DispositivoAttivo d = dispositivi.corrente()
            .orElseThrow(() -> new AccessDeniedException("Per il cambio operatore rapido serve un dispositivo registrato attivo."));
        if (in == null || in.accountId() == null || in.pin() == null || in.pin().isBlank()) {
            throw new PinNonValido("PIN non valido.");
        }
        UUID accountId = in.accountId();
        Instant adesso = orologio.instant();
        controllaRateLimit(accountId, adesso);

        Account a = account.trovaConPersona(accountId).orElse(null);
        if (a == null || !a.isAttivo() || !a.haPin() || a.isDeveCambiarePassword()) {
            registraFallimento(accountId, adesso);
            throw new PinNonValido("PIN non valido.");
        }
        LocalDate oggi = LocalDate.now(orologio);
        boolean ruoloValido = assegnazioni.validi(a.getId(), oggi).stream()
            .anyMatch(r -> compatibileConImpianto(r, d.impiantoId()));
        if (!ruoloValido || !encoder.matches(in.pin().strip(), a.getPinHash())) {
            registraFallimento(accountId, adesso);
            throw new PinNonValido("PIN non valido.");
        }

        fallimenti.remove(accountId);
        a.registraAccesso(adesso);
        Persona p = a.getPersona();
        return new Utente(a.getId(), p.getId(), a.getEmail(), a.getPasswordHash(), p.getNome(), p.getCognome(), a.isAttivo());
    }

    void azzeraTentativi(UUID accountId) {
        if (accountId != null) fallimenti.remove(accountId);
    }

    private void controllaRateLimit(UUID accountId, Instant adesso) {
        Instant soglia = adesso.minus(FINESTRA_TENTATIVI_PIN);
        List<Instant> lista = fallimenti.get(accountId);
        if (lista == null) return;
        synchronized (lista) {
            lista.removeIf(t -> t.isBefore(soglia));
            if (lista.size() >= MAX_TENTATIVI_PIN) {
                throw new TroppiTentativiPin("Troppi tentativi di PIN: riprova tra qualche minuto o accedi con email e password.");
            }
        }
    }

    private void registraFallimento(UUID accountId, Instant adesso) {
        Instant soglia = adesso.minus(FINESTRA_TENTATIVI_PIN);
        List<Instant> lista = fallimenti.computeIfAbsent(accountId, k -> new ArrayList<>());
        synchronized (lista) {
            lista.removeIf(t -> t.isBefore(soglia));
            lista.add(adesso);
        }
    }

    private static boolean compatibileConImpianto(AssegnazioneRuolo r, UUID impiantoDispositivo) {
        return impiantoDispositivo == null || r.getImpiantoId() == null || impiantoDispositivo.equals(r.getImpiantoId());
    }

    private static String iniziali(String nome, String cognome) {
        String n = nome == null || nome.isBlank() ? "" : nome.strip().substring(0, 1);
        String c = cognome == null || cognome.isBlank() ? "" : cognome.strip().substring(0, 1);
        return (n + c).toUpperCase(java.util.Locale.ROOT);
    }
}
