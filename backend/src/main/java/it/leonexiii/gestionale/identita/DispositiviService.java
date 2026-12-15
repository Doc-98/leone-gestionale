package it.leonexiii.gestionale.identita;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.struttura.Impianti;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Gestione amministrativa e abbinamento dei dispositivi registrati della società (ADR 0036). */
@Service
class DispositiviService {

    static class TroppiTentativi extends RuntimeException {
        TroppiTentativi(String messaggio) { super(messaggio); }
    }

    record DispositivoDto(UUID id, String nome, String postazione, UUID impiantoId, String impiantoNome, String stato,
                          Instant codiceScadeIl, Instant creatoIl, Instant abbinatoIl, Instant ultimoUsoIl,
                          Instant revocatoIl, String motivoRevoca, boolean eQuestoDispositivo) {}

    record DispositivoConCodice(DispositivoDto dispositivo, String codice, Instant scadeIl) {}

    record RichiestaDispositivo(String nome, String postazione, UUID impiantoId) {}

    record RichiestaRevoca(String motivo) {}

    record RichiestaAbbina(String codice) {}

    record RichiestaImpostazioni(boolean richiediDispositivoSchedaCompleta, int durataCodiceOre, Integer bloccoInattivitaMinuti) {}

    record RisultatoAbbina(Dispositivi.DispositivoAttivo dispositivo, String tokenCookie) {}

    private static final String ALFABETO = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final int MAX_TENTATIVI = 5;
    private static final Duration FINESTRA_TENTATIVI = Duration.ofMinutes(10);

    private final DispositivoRegistratoRepository repo;
    private final ImpostazioniSicurezzaRepository impostazioniRepo;
    private final Impianti impianti;
    private final Dispositivi dispositivi;
    private final Clock orologio;
    private final SecureRandom random = new SecureRandom();
    private final Map<String, List<Instant>> fallimenti = new ConcurrentHashMap<>();

    DispositiviService(DispositivoRegistratoRepository repo, ImpostazioniSicurezzaRepository impostazioniRepo,
                       Impianti impianti, Dispositivi dispositivi, Clock orologio) {
        this.repo = repo;
        this.impostazioniRepo = impostazioniRepo;
        this.impianti = impianti;
        this.dispositivi = dispositivi;
        this.orologio = orologio;
    }

    @Transactional(readOnly = true)
    List<DispositivoDto> elenco() {
        Map<UUID, String> nomiImpianti = mappaImpianti();
        UUID correnteId = dispositivi.corrente().map(Dispositivi.DispositivoAttivo::id).orElse(null);
        return repo.findAllByOrderByNomeAsc().stream()
            .sorted(Comparator.comparingInt((DispositivoRegistrato d) -> ordineStato(d.getStato()))
                .thenComparing(d -> d.getNome().toLowerCase(Locale.ROOT)))
            .map(d -> dto(d, nomiImpianti, correnteId))
            .toList();
    }

    @Transactional
    DispositivoConCodice crea(Utente u, RichiestaDispositivo in) {
        String nome = obbligatorio(in.nome(), "il nome del dispositivo", 120);
        String postazione = facoltativo(in.postazione(), 160);
        UUID impiantoId = verificaImpianto(in.impiantoId());
        Instant adesso = orologio.instant();
        Instant scadeIl = adesso.plus(Duration.ofHours(dispositivi.impostazioni().durataCodiceOre()));
        String codice = generaCodice();
        DispositivoRegistrato d = repo.save(new DispositivoRegistrato(
            nome, postazione, impiantoId, Dispositivi.sha256(normalizzaCodice(codice)), scadeIl, adesso, u.personaId()));
        UUID correnteId = dispositivi.corrente().map(Dispositivi.DispositivoAttivo::id).orElse(null);
        return new DispositivoConCodice(dto(d, mappaImpianti(), correnteId), codice, scadeIl);
    }

    @Transactional
    DispositivoDto modifica(UUID id, RichiestaDispositivo in) {
        DispositivoRegistrato d = trova(id);
        String nome = obbligatorio(in.nome(), "il nome del dispositivo", 120);
        String postazione = facoltativo(in.postazione(), 160);
        UUID impiantoId = verificaImpianto(in.impiantoId());
        d.modifica(nome, postazione, impiantoId);
        UUID correnteId = dispositivi.corrente().map(Dispositivi.DispositivoAttivo::id).orElse(null);
        return dto(d, mappaImpianti(), correnteId);
    }

    @Transactional
    DispositivoConCodice rigeneraCodice(UUID id) {
        DispositivoRegistrato d = trova(id);
        if (DispositivoRegistrato.ATTIVO.equals(d.getStato())) {
            throw new Conflitto("Prima revoca il dispositivo, poi genera un nuovo codice.");
        }
        Instant adesso = orologio.instant();
        Instant scadeIl = adesso.plus(Duration.ofHours(dispositivi.impostazioni().durataCodiceOre()));
        String codice = generaCodice();
        d.preparaNuovoCodice(Dispositivi.sha256(normalizzaCodice(codice)), scadeIl);
        UUID correnteId = dispositivi.corrente().map(Dispositivi.DispositivoAttivo::id).orElse(null);
        return new DispositivoConCodice(dto(d, mappaImpianti(), correnteId), codice, scadeIl);
    }

    @Transactional
    DispositivoDto revoca(Utente u, UUID id, RichiestaRevoca in) {
        DispositivoRegistrato d = trova(id);
        String motivo = in == null ? null : facoltativo(in.motivo(), 250);
        if (!DispositivoRegistrato.REVOCATO.equals(d.getStato())) {
            d.revoca(orologio.instant(), u.personaId(), motivo);
        }
        UUID correnteId = dispositivi.corrente().map(Dispositivi.DispositivoAttivo::id).orElse(null);
        return dto(d, mappaImpianti(), correnteId);
    }

    @Transactional
    void elimina(UUID id) {
        DispositivoRegistrato d = trova(id);
        repo.delete(d);
    }

    @Transactional
    RisultatoAbbina abbina(String chiaveRateLimit, String codiceIn) {
        Instant adesso = orologio.instant();
        controllaRateLimit(chiaveRateLimit, adesso);
        String norm = normalizzaCodice(codiceIn);
        if (norm.length() != 8) {
            registraFallimento(chiaveRateLimit, adesso);
            throw new IllegalArgumentException("Codice non valido o già usato. Chiedi a un amministratore di generarne uno nuovo.");
        }
        DispositivoRegistrato d = repo.findByCodiceAbbinamentoHash(Dispositivi.sha256(norm)).orElse(null);
        if (d == null || !DispositivoRegistrato.IN_ATTESA.equals(d.getStato())) {
            registraFallimento(chiaveRateLimit, adesso);
            throw new IllegalArgumentException("Codice non valido o già usato. Chiedi a un amministratore di generarne uno nuovo.");
        }
        if (d.getCodiceScadeIl() == null || !d.getCodiceScadeIl().isAfter(adesso)) {
            registraFallimento(chiaveRateLimit, adesso);
            throw new IllegalArgumentException("Il codice è scaduto. Chiedi a un amministratore di generarne uno nuovo.");
        }
        fallimenti.remove(chiaveRateLimit);
        String token = generaToken();
        d.attiva(Dispositivi.sha256(token), adesso);
        return new RisultatoAbbina(new Dispositivi.DispositivoAttivo(d.getId(), d.getNome(), d.getPostazione(), d.getImpiantoId()), token);
    }

    @Transactional(readOnly = true)
    Dispositivi.Impostazioni impostazioni() {
        return dispositivi.impostazioni();
    }

    @Transactional
    Dispositivi.Impostazioni salvaImpostazioni(RichiestaImpostazioni in) {
        if (in == null || in.durataCodiceOre() < 1 || in.durataCodiceOre() > 24) {
            throw new IllegalArgumentException("Il tempo per abbinare il dispositivo deve essere tra 1 e 24 ore.");
        }
        ImpostazioniSicurezza ent = impostazioniRepo.findById(ImpostazioniSicurezza.ID_UNICO)
            .orElseGet(() -> new ImpostazioniSicurezza(false, 1, 10));
        int minuti = in.bloccoInattivitaMinuti() == null ? ent.getBloccoInattivitaMinuti() : in.bloccoInattivitaMinuti();
        if (minuti < 0 || minuti > 60) {
            throw new IllegalArgumentException("Il blocco per inattività deve essere tra 0 e 60 minuti (0 per spegnerlo).");
        }
        ent.aggiorna(in.richiediDispositivoSchedaCompleta(), in.durataCodiceOre(), minuti);
        impostazioniRepo.save(ent);
        dispositivi.invalidaCacheImpostazioni();
        return new Dispositivi.Impostazioni(ent.isRichiediDispositivoSchedaCompleta(), ent.getDurataCodiceOre(), ent.getBloccoInattivitaMinuti());
    }

    private void controllaRateLimit(String chiave, Instant adesso) {
        Instant soglia = adesso.minus(FINESTRA_TENTATIVI);
        List<Instant> lista = fallimenti.get(chiave);
        if (lista == null) return;
        synchronized (lista) {
            lista.removeIf(t -> t.isBefore(soglia));
            if (lista.size() >= MAX_TENTATIVI) {
                throw new TroppiTentativi("Troppi tentativi: riprova tra qualche minuto.");
            }
        }
    }

    private void registraFallimento(String chiave, Instant adesso) {
        Instant soglia = adesso.minus(FINESTRA_TENTATIVI);
        List<Instant> lista = fallimenti.computeIfAbsent(chiave, k -> new ArrayList<>());
        synchronized (lista) {
            lista.removeIf(t -> t.isBefore(soglia));
            lista.add(adesso);
        }
    }

    private String generaCodice() {
        StringBuilder sb = new StringBuilder(9);
        for (int i = 0; i < 8; i++) {
            if (i == 4) sb.append('-');
            sb.append(ALFABETO.charAt(random.nextInt(ALFABETO.length())));
        }
        return sb.toString();
    }

    private String generaToken() {
        byte[] buf = new byte[32];
        random.nextBytes(buf);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(buf);
    }

    private static String normalizzaCodice(String s) {
        if (s == null) return "";
        return s.replaceAll("[\\s-]+", "").toUpperCase(Locale.ROOT);
    }

    private DispositivoRegistrato trova(UUID id) {
        return repo.findById(id).orElseThrow(() -> new NonTrovato("Dispositivo non trovato."));
    }

    private Map<UUID, String> mappaImpianti() {
        return impianti.tutti().stream().collect(Collectors.toMap(Impianti.ImpiantoBreve::id, Impianti.ImpiantoBreve::nome));
    }

    private UUID verificaImpianto(UUID impiantoId) {
        if (impiantoId == null) return null;
        if (!mappaImpianti().containsKey(impiantoId)) {
            throw new IllegalArgumentException("Impianto non trovato.");
        }
        return impiantoId;
    }

    private static int ordineStato(String stato) {
        return switch (stato) {
            case DispositivoRegistrato.ATTIVO -> 0;
            case DispositivoRegistrato.IN_ATTESA -> 1;
            default -> 2;
        };
    }

    private static DispositivoDto dto(DispositivoRegistrato d, Map<UUID, String> impianti, UUID correnteId) {
        return new DispositivoDto(
            d.getId(), d.getNome(), d.getPostazione(), d.getImpiantoId(),
            d.getImpiantoId() == null ? null : impianti.get(d.getImpiantoId()),
            d.getStato(), d.getCodiceScadeIl(), d.getCreatoIl(), d.getAbbinatoIl(),
            d.getUltimoUsoIl(), d.getRevocatoIl(), d.getMotivoRevoca(),
            correnteId != null && correnteId.equals(d.getId()));
    }

    private static String obbligatorio(String s, String cosa, int max) {
        String t = s == null ? "" : s.strip();
        if (t.isEmpty()) throw new IllegalArgumentException("Indica " + cosa + ".");
        if (t.length() > max) throw new IllegalArgumentException("Troppo lungo: " + cosa + ".");
        return t;
    }

    private static String facoltativo(String s, int max) {
        if (s == null || s.isBlank()) return null;
        String t = s.strip();
        if (t.length() > max) throw new IllegalArgumentException("Testo troppo lungo (massimo " + max + " caratteri).");
        return t;
    }
}
