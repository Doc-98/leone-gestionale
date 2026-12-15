package it.leonexiii.gestionale.clienti;

import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.notifiche.Posta;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * I promemoria via email delle scadenze (ADR 0013): regole modificabili con il testo, un giro automatico ogni mattina
 * e l'invio a mano dalla pagina delle scadenze. Ogni invio si registra, così lo stesso promemoria non parte due volte.
 */
@Service
class PromemoriaService {

    private static final Logger log = LoggerFactory.getLogger(PromemoriaService.class);
    private static final DateTimeFormatter DATA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    record RegolaDto(UUID id, Promemoria.Tipo tipo, int giorni, Integer maxInvii, boolean attivo, String oggetto, String testo) {}

    record ModificaRegola(int giorni, Integer maxInvii, boolean attivo, String oggetto, String testo) {}

    record NuovaRegola(Promemoria.Tipo tipo) {}

    record AccensioneTipo(Boolean attivo) {}

    /** «modificabile»: chi legge ha anche «Promemoria email» (può cambiare i testi e mandare i promemoria). */
    record Pagina(List<RegolaDto> regole, List<Posta.EmailBreve> ultimeEmail, boolean postaConfigurata, String orario, boolean modificabile) {}

    record Resoconto(int email, int inviate, int nonInviate, int senzaEmail, int errori) {}

    record InvioManuale(UUID personaId, String tipo, String riferimento) {}

    record ResocontoBatch(int inviati, int registrati, int senzaEmail, int falliti) {}

    private final PromemoriaRepository regole;
    private final InvioPromemoriaRepository invii;
    private final ScadenzeService scadenze;
    private final Posta posta;
    private final Clock orologio;
    private final it.leonexiii.gestionale.societa.Societa societa;
    private final String orario;

    PromemoriaService(PromemoriaRepository regole, InvioPromemoriaRepository invii, ScadenzeService scadenze, Posta posta, Clock orologio,
                      it.leonexiii.gestionale.societa.Societa societa,
                      @Value("${gestionale.promemoria.cron:0 0 9 * * *}") String orario) {
        this.regole = regole;
        this.invii = invii;
        this.scadenze = scadenze;
        this.posta = posta;
        this.orologio = orologio;
        this.societa = societa;
        this.orario = orario;
    }

    /** Il tipo di regola che copre una voce delle scadenze. */
    static Promemoria.Tipo tipoPromemoria(String tipoVoce) {
        return switch (tipoVoce) {
            case "CERTIFICATO", "CERTIFICATO_MANCANTE" -> Promemoria.Tipo.CERTIFICATO;
            case "ABBONAMENTO", "CARNET" -> Promemoria.Tipo.ABBONAMENTO;
            case "TESSERAMENTO" -> Promemoria.Tipo.TESSERAMENTO;
            case "PAGAMENTO" -> Promemoria.Tipo.PAGAMENTO;
            default -> Promemoria.Tipo.TESSERAMENTO_MANCANTE;
        };
    }

    @Transactional(readOnly = true)
    Pagina pagina(boolean modificabile, boolean conEmail) {
        List<RegolaDto> r = tutteLeRegole();
        String ora = orario.matches("0 0 \\d{1,2} \\* \\* \\*") ? "ogni giorno alle " + orario.split(" ")[2] + ":00" : orario.equals("-") ? "spento" : orario;
        return new Pagina(r, conEmail ? posta.ultime(50) : List.of(), posta.configurata(), ora, modificabile);
    }

    /** Nell'ordine della pagina: per tipo, poi dai giorni più lontani ai più vicini. */
    private List<RegolaDto> tutteLeRegole() {
        return regole.findAll().stream()
            .sorted(Comparator.comparing((Promemoria p) -> p.tipo().ordinal()).thenComparing(Comparator.comparingInt(Promemoria::getGiorni).reversed()))
            .map(PromemoriaService::dto).toList();
    }

    private static RegolaDto dto(Promemoria p) {
        return new RegolaDto(p.getId(), p.tipo(), p.getGiorni(), p.getMaxInvii(), p.isAttivo(), p.getOggetto(), p.getTesto());
    }

    @Transactional
    RegolaDto crea(NuovaRegola in) {
        if (in.tipo() == null) throw new IllegalArgumentException("Scegli il tipo di promemoria.");
        Promemoria p = new Promemoria(in.tipo());
        p.modifica(7, in.tipo().ripetuto() ? 3 : null, false, "Promemoria per {nome}", "Buongiorno,\n\n...\n\n{societa}");
        return dto(regole.saveAndFlush(p));
    }

    @Transactional
    RegolaDto modifica(UUID id, ModificaRegola in) {
        Promemoria p = regole.findById(id).orElseThrow(() -> new NonTrovato("Promemoria non trovato."));
        p.modifica(in.giorni(), in.maxInvii(), in.attivo(), in.oggetto(), in.testo());
        return dto(p);
    }

    /** Accende o spegne tutte le regole di un tipo, in una volta sola, senza toccare giorni e testi. Risponde con tutte le regole. */
    @Transactional
    List<RegolaDto> accendiTipo(String tipo, Boolean attivo) {
        Promemoria.Tipo t;
        try {
            t = Promemoria.Tipo.valueOf(String.valueOf(tipo));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Tipo di promemoria non valido: scegli uno di quelli della pagina.");
        }
        if (attivo == null) throw new IllegalArgumentException("Dì se il promemoria va acceso o spento.");
        List<Promemoria> sue = regole.findAll().stream().filter(p -> p.tipo() == t).toList();
        if (sue.isEmpty()) throw new NonTrovato("Nessun promemoria di questo tipo.");
        sue.forEach(p -> p.acceso(attivo));
        regole.flush();
        return tutteLeRegole();
    }

    @Transactional
    void elimina(UUID id) {
        regole.delete(regole.findById(id).orElseThrow(() -> new NonTrovato("Promemoria non trovato.")));
    }

    /** Ogni mattina (orario configurabile; «-» per spegnere). */
    @Scheduled(cron = "${gestionale.promemoria.cron:0 0 9 * * *}", zone = "Europe/Rome")
    @Transactional
    void giroAutomatico() {
        try {
            Resoconto r = esegui();
            log.info("Promemoria del giorno: {} email ({} inviate, {} non inviate, {} senza indirizzo, {} errori)", r.email(), r.inviate(), r.nonInviate(),
                r.senzaEmail(), r.errori());
        } catch (RuntimeException e) {
            log.error("Promemoria del giorno non riusciti", e);
        }
    }

    /** Manda i promemoria dovuti oggi. Una sola email per cosa da sistemare, anche se più regole sono nella finestra. */
    @Transactional
    Resoconto esegui() {
        LocalDate oggi = LocalDate.now(orologio);
        List<Promemoria> attive = regole.findAll().stream().filter(Promemoria::isAttivo).toList();
        if (attive.isEmpty()) return new Resoconto(0, 0, 0, 0, 0);
        List<ScadenzeService.Voce> voci = scadenze.voci(oggi, 366);
        Map<UUID, List<InvioPromemoria>> giaInviati = new java.util.HashMap<>();
        for (Promemoria p : attive) giaInviati.put(p.getId(), invii.findByPromemoriaId(p.getId()));

        // per ogni voce, le regole del suo tipo che la coprono oggi e non sono già state usate
        Map<ScadenzeService.Voce, List<Promemoria>> daMandare = new LinkedHashMap<>();
        for (ScadenzeService.Voce v : voci) {
            Promemoria.Tipo tipo = tipoPromemoria(v.tipo());
            for (Promemoria p : attive) {
                if (p.tipo() != tipo || !dovuto(p, v, giaInviati.get(p.getId()))) continue;
                daMandare.computeIfAbsent(v, k -> new ArrayList<>()).add(p);
            }
        }
        int[] conti = new int[5];
        for (var e : daMandare.entrySet()) {
            Promemoria scelta = e.getValue().stream().min(Comparator.comparingInt(Promemoria::getGiorni)).orElseThrow();
            Posta.Esito esito = manda(e.getKey(), scelta, null);
            for (Promemoria p : e.getValue())
                invii.save(new InvioPromemoria(p.getId(), p.tipo().name(), e.getKey().personaId(), e.getKey().riferimento(), e.getKey().scadenza(), esito.emailId(), false, orologio.instant()));
            conti[0]++;
            conti[1 + esito.stato().ordinal()]++; // l'ordine di Posta.Stato: INVIATA, NON_INVIATA, SENZA_EMAIL, ERRORE
        }
        invii.flush();
        // conti: [totale, INVIATA, NON_INVIATA, SENZA_EMAIL, ERRORE]
        return new Resoconto(conti[0], conti[1], conti[2], conti[3], conti[4]);
    }

    private boolean dovuto(Promemoria p, ScadenzeService.Voce v, List<InvioPromemoria> inviati) {
        if (p.tipo() == Promemoria.Tipo.PAGAMENTO) {
            // il primo dopo N giorni dalla scadenza, poi ogni N giorni, al massimo M volte per lo stesso arretrato
            if (!v.tipo().equals("PAGAMENTO") || v.giorni() == null || -v.giorni() < p.getGiorni()) return false;
            List<InvioPromemoria> suoi = inviati.stream().filter(i -> i.getPersonaId().equals(v.personaId()) && i.getRiferimento().equals(v.riferimento())).toList();
            if (suoi.size() >= p.getMaxInvii()) return false;
            return suoi.stream().allMatch(i -> Duration.between(i.getCreatoIl(), orologio.instant()).toDays() >= p.getGiorni());
        }
        if (v.tipo().equals("PAGAMENTO")) return false;
        if (p.tipo() == Promemoria.Tipo.TESSERAMENTO_MANCANTE) {
            if (!v.tipo().equals("TESSERAMENTO_MANCANTE")) return false;
            List<InvioPromemoria> suoi = inviati.stream().filter(i -> i.getPersonaId().equals(v.personaId()) && i.getRiferimento().equals(v.riferimento())).toList();
            if (suoi.size() >= p.getMaxInvii()) return false;
            return suoi.stream().allMatch(i -> Duration.between(i.getCreatoIl(), orologio.instant()).toDays() >= p.getGiorni());
        }
        // «in scadenza»: dentro la finestra di N giorni prima, non ancora scaduto, non già mandato per questa scadenza
        if (v.giorni() == null || v.giorni() < 0 || v.giorni() > p.getGiorni()) return false;
        if (v.tipo().equals("CARNET") || v.tipo().equals("CERTIFICATO_MANCANTE")) return false;
        return inviati.stream().noneMatch(i -> i.getRiferimento().equals(v.riferimento()));
    }

    /** A mano, dalla pagina delle scadenze: con il testo della regola del tipo (attiva, la più vicina alla scadenza). */
    @Transactional
    Posta.Esito inviaOra(Utente u, InvioManuale in) {
        LocalDate oggi = LocalDate.now(orologio);
        ScadenzeService.Voce v = scadenze.voci(oggi, 366).stream()
            .filter(x -> x.personaId().equals(in.personaId()) && x.tipo().equals(in.tipo()) && x.riferimento().equals(in.riferimento())).findFirst()
            .orElseThrow(() -> new NonTrovato("Questa scadenza non c'è più (forse è già stata sistemata)."));
        Promemoria.Tipo tipo = tipoPromemoria(v.tipo());
        Promemoria regola = regole.findAll().stream().filter(p -> p.tipo() == tipo)
            .min(Comparator.comparing((Promemoria p) -> !p.isAttivo()).thenComparingInt(Promemoria::getGiorni))
            .orElseThrow(() -> new IllegalArgumentException("Manca un testo per questo tipo di promemoria: aggiungilo nei promemoria."));
        Posta.Esito esito = manda(v, regola, u.personaId());
        invii.saveAndFlush(new InvioPromemoria(regola.getId(), tipo.name(), v.personaId(), v.riferimento(), v.scadenza(), esito.emailId(), true, orologio.instant()));
        return esito;
    }

    /**
     * Invio multiplo in una sola richiesta: calcola le scadenze e le regole una volta sola, invia ogni voce richiesta e
     * restituisce il riepilogo (inviati, registrati con posta spenta, senza email, falliti/non più presenti).
     */
    @Transactional
    ResocontoBatch inviaBatch(Utente u, List<InvioManuale> richieste) {
        if (richieste == null || richieste.isEmpty()) throw new IllegalArgumentException("Scegli almeno una scadenza a cui mandare il promemoria.");
        if (richieste.size() > 200) throw new IllegalArgumentException("Puoi mandare al massimo 200 promemoria alla volta.");
        LocalDate oggi = LocalDate.now(orologio);
        Map<String, ScadenzeService.Voce> perChiave = new java.util.HashMap<>();
        for (ScadenzeService.Voce v : scadenze.voci(oggi, 366)) {
            perChiave.putIfAbsent(v.personaId() + "|" + v.tipo() + "|" + v.riferimento(), v);
        }
        Map<Promemoria.Tipo, Promemoria> regolaPerTipo = new java.util.EnumMap<>(Promemoria.Tipo.class);
        for (Promemoria p : regole.findAll()) {
            regolaPerTipo.merge(p.tipo(), p, (a, b) -> {
                if (a.isAttivo() != b.isAttivo()) return a.isAttivo() ? a : b;
                return a.getGiorni() <= b.getGiorni() ? a : b;
            });
        }
        int inviati = 0, registrati = 0, senzaEmail = 0, falliti = 0;
        java.util.Set<String> visti = new java.util.HashSet<>();
        for (InvioManuale in : richieste) {
            if (in == null || in.personaId() == null || in.tipo() == null || in.riferimento() == null) {
                falliti++;
                continue;
            }
            String k = in.personaId() + "|" + in.tipo() + "|" + in.riferimento();
            if (!visti.add(k)) continue;
            ScadenzeService.Voce v = perChiave.get(k);
            if (v == null) {
                falliti++;
                continue;
            }
            Promemoria.Tipo tipo = tipoPromemoria(v.tipo());
            Promemoria regola = regolaPerTipo.get(tipo);
            if (regola == null) {
                falliti++;
                continue;
            }
            Posta.Esito esito = manda(v, regola, u.personaId());
            invii.save(new InvioPromemoria(regola.getId(), tipo.name(), v.personaId(), v.riferimento(), v.scadenza(), esito.emailId(), true, orologio.instant()));
            switch (esito.stato()) {
                case INVIATA -> inviati++;
                case NON_INVIATA -> registrati++;
                case SENZA_EMAIL -> senzaEmail++;
                case ERRORE -> falliti++;
            }
        }
        invii.flush();
        return new ResocontoBatch(inviati, registrati, senzaEmail, falliti);
    }

    private Posta.Esito manda(ScadenzeService.Voce v, Promemoria p, UUID da) {
        return posta.invia(v.personaId(), v.email(), riempi(p.getOggetto(), v), riempi(p.getTesto(), v), da);
    }

    /** I segnaposto dei testi: {nome}, {cognome}, {scadenza}, {giorni}, {corso}, {stagione}, {importo}, {societa}. */
    String riempi(String modello, ScadenzeService.Voce v) {
        return modello
            .replace("{nome}", v.nome())
            .replace("{cognome}", v.cognome())
            .replace("{scadenza}", v.scadenza() == null ? "" : v.scadenza().format(DATA))
            .replace("{giorni}", v.giorni() == null ? "" : String.valueOf(Math.max(0, v.giorni())))
            .replace("{corso}", v.corso() == null ? "" : v.corso())
            .replace("{stagione}", v.stagione() == null ? "" : v.stagione())
            .replace("{importo}", v.importo() == null ? "" : ScadenzeService.euro(v.importo()))
            .replace("{societa}", societa.nome());
    }
}
