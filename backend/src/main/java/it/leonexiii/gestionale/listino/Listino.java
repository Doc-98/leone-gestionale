package it.leonexiii.gestionale.listino;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.societa.Societa;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Period;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Il listino e le regole di prezzo di ogni stagione (ADR 0018, parti 3 e 4). Calcola l'importo da proporre a chi
 * vende (prezzo per frequenza e gruppo, riduzione per iscrizione a stagione iniziata, rate) e il rimborso in caso di
 * recesso. Non decide: propone, e chi ha il permesso cambia l'importo scrivendo il motivo.
 */
@Service
public class Listino {

    public static final List<String> REGOLE = List.of("RIDUZIONE_TARDIVA", "RATE", "RECESSO", "SOSPENSIONE");

    public record Prezzo(Integer volte, UUID gruppoId, BigDecimal importo) {}

    public record OffertaDto(UUID id, UUID stagioneId, String nome, String tipo, String descrizione, Integer ingressi, Integer validitaMesi,
                             Integer validitaGiorni, UUID corsoId, List<UUID> corsi, boolean riduzioneTardiva, boolean attiva, int ordine,
                             List<Prezzo> prezzi, Boolean eliminabile, String motivoBlocco) {
        /**
         * «eliminabile» e «motivoBlocco» (se no, perché: cosa fare, su due righe) li ha solo chi gestisce le impostazioni:
         * per gli altri sono vuoti.
         */
        OffertaDto conBlocco(Boolean eliminabile, String motivoBlocco) {
            return new OffertaDto(id, stagioneId, nome, tipo, descrizione, ingressi, validitaMesi, validitaGiorni, corsoId, corsi,
                riduzioneTardiva, attiva, ordine, prezzi, eliminabile, motivoBlocco);
        }
    }

    /** Quante offerte si sono copiate e i nomi di quelle saltate perché senza prezzi. */
    record EsitoCopia(int offerte, List<String> saltate) {}

    /** I prezzi del listino riservati a un gruppo di clienti (in tutte le stagioni) e i nomi distinti delle offerte che li hanno. */
    public record PrezziDelGruppo(int prezzi, List<String> offerte, List<String> senzaPrezzi) {}

    public record NuovaOfferta(UUID stagioneId, String nome, String tipo, String descrizione, Integer ingressi, Integer validitaMesi,
                               Integer validitaGiorni, UUID corsoId, List<UUID> corsi, Boolean riduzioneTardiva, Boolean attiva, Integer ordine,
                               List<Prezzo> prezzi) {}

    public record Regola(String tipo, boolean attiva, Map<String, Object> parametri) {}

    public record PaginaListino(Societa.Stagione stagione, List<OffertaDto> offerte, List<Regola> regole) {}

    /** Una rata: la prima (numero 1) si paga all'iscrizione; le altre alla scadenza (null = da concordare). */
    public record Rata(int numero, LocalDate scadenza, BigDecimal importo) {}

    /**
     * L'importo proposto: il prezzo del listino (per il gruppo, se più basso di quello di base), meno la riduzione per
     * l'iscrizione a stagione iniziata; diviso in rate se la regola è accesa. «al» è la fine naturale (stagione o validità).
     */
    public record Proposta(UUID offertaId, String offerta, String tipo, Integer volte, BigDecimal listino, BigDecimal prezzoBase, UUID gruppoId,
                           int riduzionePercentuale, BigDecimal riduzione, BigDecimal proposto, List<Rata> rate, LocalDate al) {}

    /** Dove va il rimborso per recesso, e come si restituiscono le settimane di una sospensione. */
    public static final String BORSELLINO = "BORSELLINO", DENARO = "DENARO", ALLUNGA = "ALLUNGA", A_SCELTA = "A_SCELTA", NESSUNA = "NESSUNA";

    /**
     * Il rimborso secondo la regola di recesso: percentuale di quanto pagato e dove va (BORSELLINO, DENARO, oppure
     * A_SCELTA: lo sceglie il cliente al banco).
     */
    public record Rimborso(BigDecimal base, int percentuale, BigDecimal importo, String modo, LocalDate finoAl) {
        public Rimborso conModo(String m) { return new Rimborso(base, percentuale, importo, m, finoAl); }
    }

    /**
     * Cosa dà la regola di sospensione per uno stop (ADR 0024): i giorni restituiti e quanto valgono in euro (sul prezzo
     * dell'abbonamento, a giorni). modo: ALLUNGA (l'abbonamento si allunga), BORSELLINO (credito), A_SCELTA (lo sceglie
     * il cliente al banco) o NESSUNA (non si restituisce niente, il perché è scritto).
     */
    public record Restituzione(long giorniStop, long giorniRestituiti, BigDecimal importo, String modo, String perche,
                               int settimaneMinime, int settimaneCertificato) {}

    private final OffertaRepository offerte;
    private final RegolaPrezzoRepository regole;
    private final Societa societa;
    private final List<VenditeOfferte> vendite;

    Listino(OffertaRepository offerte, RegolaPrezzoRepository regole, Societa societa, List<VenditeOfferte> vendite) {
        this.offerte = offerte;
        this.regole = regole;
        this.societa = societa;
        this.vendite = vendite;
    }

    // ── Lettura e proposta ─────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public PaginaListino pagina(UUID stagioneId) {
        return pagina(stagioneId, false);
    }

    /** La pagina; «conBlocchi»: chi gestisce le impostazioni riceve anche se ogni offerta si può eliminare (e, se no, perché). */
    @Transactional(readOnly = true)
    public PaginaListino pagina(UUID stagioneId, boolean conBlocchi) {
        Societa.Stagione s = societa.stagione(stagioneId).orElseThrow(() -> new NonTrovato("Stagione non trovata."));
        Map<String, RegolaPrezzo> perTipo = new HashMap<>();
        regole.findByChiaveStagioneId(stagioneId).forEach(r -> perTipo.put(r.getChiave().tipo(), r));
        List<Regola> rr = REGOLE.stream().map(t -> perTipo.containsKey(t)
            ? new Regola(t, perTipo.get(t).isAttiva(), perTipo.get(t).getParametri()) : new Regola(t, false, Map.of())).toList();
        return new PaginaListino(s, conBlocchi(offerte.findByStagioneIdOrderByOrdineAscNomeAsc(stagioneId), conBlocchi), rr);
    }

    @Transactional(readOnly = true)
    public OffertaDto offerta(UUID id) {
        return trova(id).dto();
    }

    @Transactional(readOnly = true)
    public Proposta proponi(UUID offertaId, Integer volte, Set<UUID> gruppi, LocalDate dal) {
        Offerta o = trova(offertaId);
        if (!o.isAttiva()) throw new IllegalArgumentException("L'offerta «" + o.getNome() + "» non è più attiva.");
        Societa.Stagione s = societa.stagione(o.getStagioneId()).orElseThrow(() -> new NonTrovato("Stagione non trovata."));
        Offerta.Scelta scelta = o.prezzoPer(Offerta.CORSO.equals(o.getTipo()) ? volte : null, gruppi == null ? Set.of() : gruppi)
            .orElseThrow(() -> new IllegalArgumentException("Nel listino non c'è un prezzo per questa frequenza."));
        BigDecimal listino = scelta.prezzo().importo();
        int perc = 0;
        if (o.isRiduzioneTardiva()) perc = regola(o.getStagioneId(), "RIDUZIONE_TARDIVA").map(r -> percentualeRiduzione(r, dal)).orElse(0);
        BigDecimal riduzione = listino.multiply(BigDecimal.valueOf(perc)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        BigDecimal proposto = listino.subtract(riduzione);
        List<Rata> rate = regola(o.getStagioneId(), "RATE").map(r -> rate(r, proposto, dal)).orElse(List.of());
        LocalDate al = o.getValiditaMesi() != null ? dal.plusMonths(o.getValiditaMesi()).minusDays(1)
            : o.getValiditaGiorni() != null ? dal.plusDays(o.getValiditaGiorni() - 1L)
            : Offerta.CARNET.equals(o.getTipo()) ? null : s.al();
        return new Proposta(o.getId(), o.getNome(), o.getTipo(), scelta.prezzo().volte(), listino, scelta.base(), scelta.prezzo().gruppoId(), perc,
            riduzione, proposto, rate, al);
    }

    /** Le rate di un importo diverso da quello proposto (es. scontato), con la regola della stagione dell'offerta. */
    @Transactional(readOnly = true)
    public List<Rata> rate(UUID offertaId, BigDecimal totale, LocalDate dal) {
        Offerta o = trova(offertaId);
        return regola(o.getStagioneId(), "RATE").map(r -> rate(r, totale, dal)).orElse(List.of());
    }

    /**
     * Le rate quando la prima è un acconto (ADR 0026, fase 4, D3): la rata 1 è l'{@code acconto} (al massimo il totale) con la
     * scadenza {@code accontoScadenza}. Se l'acconto copre il totale c'è una rata sola. Altrimenti le altre rate sono quelle
     * della regola «Rate» della stagione, con le loro scadenze, sul residuo diviso in parti uguali (l'ultima prende i centesimi);
     * senza la regola, o spenta, c'è una seconda rata con il residuo che scade il primo giorno dell'abbonamento ({@code dal}).
     * Con {@code acconto} null valgono le rate di sempre, come {@link #rate(UUID, BigDecimal, LocalDate)}.
     */
    @Transactional(readOnly = true)
    public List<Rata> rate(UUID offertaId, BigDecimal totale, LocalDate dal, BigDecimal acconto, LocalDate accontoScadenza) {
        if (acconto == null) return rate(offertaId, totale, dal);
        if (acconto.signum() <= 0) throw new IllegalArgumentException("L'acconto deve essere maggiore di zero.\nScrivi l'importo dell'acconto: in euro, più di zero.");
        Offerta o = trova(offertaId);
        return rateConAcconto(regola(o.getStagioneId(), "RATE").orElse(null), totale, dal, acconto, accontoScadenza);
    }

    static List<Rata> rateConAcconto(RegolaPrezzo r, BigDecimal totale, LocalDate dal, BigDecimal acconto, LocalDate accontoScadenza) {
        BigDecimal primo = acconto.min(totale);
        if (primo.compareTo(totale) >= 0) return List.of(new Rata(1, accontoScadenza, totale));
        BigDecimal resto = totale.subtract(primo);
        int numero = r == null ? 0 : intero(r.getParametri().get("numero"));
        if (numero < 2) return List.of(new Rata(1, accontoScadenza, primo), new Rata(2, dal, resto));
        @SuppressWarnings("unchecked")
        List<Object> scad = (List<Object>) r.getParametri().getOrDefault("scadenze", List.of());
        BigDecimal parte = resto.divide(BigDecimal.valueOf(numero - 1), 2, RoundingMode.DOWN);
        List<Rata> out = new ArrayList<>();
        out.add(new Rata(1, accontoScadenza, primo));
        for (int i = 2; i <= numero; i++) {
            BigDecimal imp = i == numero ? resto.subtract(parte.multiply(BigDecimal.valueOf(numero - 2))) : parte;
            LocalDate s = scad.size() >= i - 1 && scad.get(i - 2) != null ? data(scad.get(i - 2)) : null;
            out.add(new Rata(i, s, imp));
        }
        return out;
    }

    /** Quanto si rimborsa recedendo in quella data (null se la regola di recesso della stagione è spenta). */
    @Transactional(readOnly = true)
    public Optional<Rimborso> recesso(UUID stagioneId, BigDecimal pagato, LocalDate data) {
        return regola(stagioneId, "RECESSO").map(r -> {
            List<Map<String, Object>> sc = scaglioni(r.getParametri(), "finoAl");
            int perc = 0;
            LocalDate fino = null;
            for (Map<String, Object> x : sc) {
                LocalDate f = data(x.get("finoAl"));
                if (!data.isAfter(f)) {
                    perc = intero(x.get("percentuale"));
                    fino = f;
                    break;
                }
            }
            BigDecimal base = pagato == null ? BigDecimal.ZERO : pagato;
            BigDecimal importo = base.multiply(BigDecimal.valueOf(perc)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            return new Rimborso(base, perc, importo, modoRimborso(r.getParametri()), fino);
        });
    }

    /** Il rimborso: «rimborso»; nelle regole salvate prima dell'ADR 0024 c'era solo «nelBorsellino». */
    private static String modoRimborso(Map<String, Object> p) {
        Object m = p.get("rimborso");
        if (m != null) return String.valueOf(m);
        return Boolean.TRUE.equals(p.get("nelBorsellino")) ? BORSELLINO : DENARO;
    }

    /**
     * Cosa restituisce la regola di sospensione della stagione per uno stop dal-al di un abbonamento che va da abbDal ad
     * abbAl e costa prezzo (vuoto se la regola è spenta). Si conta a giorni: le settimane della regola sono 7 giorni.
     */
    @Transactional(readOnly = true)
    public Optional<Restituzione> sospensione(UUID stagioneId, BigDecimal prezzo, LocalDate abbDal, LocalDate abbAl, LocalDate dal, LocalDate al,
                                              boolean certificatoInTempo) {
        return regola(stagioneId, "SOSPENSIONE").map(r -> {
            Map<String, Object> p = r.getParametri();
            int min = intero(p.getOrDefault("settimaneMinime", 6));
            int cert = intero(p.getOrDefault("settimaneCertificato", 4));
            long stop = java.time.temporal.ChronoUnit.DAYS.between(dal, al) + 1;
            if (stop <= min * 7L)
                return new Restituzione(stop, 0, BigDecimal.ZERO, NESSUNA, "Lo stop deve durare più di " + settimane(min) + ": non si restituisce niente.", min, cert);
            if (!certificatoInTempo)
                return new Restituzione(stop, 0, BigDecimal.ZERO, NESSUNA,
                    "Senza il certificato medico entro " + settimane(cert) + " dall'inizio dello stop non si restituisce niente.", min, cert);
            long giorni = "OLTRE_SOGLIA".equals(p.get("settimaneRestituite")) ? stop - min * 7L : stop;
            long durata = java.time.temporal.ChronoUnit.DAYS.between(abbDal, abbAl) + 1;
            BigDecimal base = prezzo == null ? BigDecimal.ZERO : prezzo;
            BigDecimal importo = base.multiply(BigDecimal.valueOf(giorni)).divide(BigDecimal.valueOf(Math.max(1, durata)), 2, RoundingMode.HALF_UP).min(base);
            return new Restituzione(stop, giorni, importo, String.valueOf(p.getOrDefault("restituzione", ALLUNGA)), null, min, cert);
        });
    }

    private static String settimane(int n) {
        return n == 1 ? "una settimana" : n + " settimane";
    }

    /** La stagione a cui appartiene un'offerta. */
    @Transactional(readOnly = true)
    public UUID stagioneDi(UUID offertaId) {
        return trova(offertaId).getStagioneId();
    }

    // ── Gestione (permesso «Impostazioni della società») ──────────────────

    @Transactional
    OffertaDto crea(NuovaOfferta in) {
        if (in.stagioneId() == null || societa.stagione(in.stagioneId()).isEmpty()) throw new IllegalArgumentException("Scegli la stagione.");
        return conBlocchi(List.of(offerte.saveAndFlush(new Offerta(in.stagioneId(), in))), true).getFirst();
    }

    @Transactional
    OffertaDto modifica(UUID id, NuovaOfferta in) {
        Offerta o = trova(id);
        o.modifica(in);
        offerte.flush();
        return conBlocchi(List.of(o), true).getFirst();
    }

    /**
     * Elimina un'offerta mai venduta. Una venduta (abbonamenti o addebiti, anche annullati) non si elimina: chi l'ha
     * comprata ne tiene l'importo, e l'offerta si spegne (ADR 0029).
     */
    @Transactional
    void elimina(UUID id) {
        Offerta o = trova(id);
        String blocco = blocco(o, venduteVolte(List.of(o)).getOrDefault(o.getId(), 0L));
        if (blocco != null) throw new Conflitto(blocco);
        offerte.delete(o);
        offerte.flush();
    }

    /** Quante volte è stata venduta ognuna delle offerte (le assenti, mai). */
    private Map<UUID, Long> venduteVolte(List<Offerta> elenco) {
        List<UUID> ids = elenco.stream().map(Offerta::getId).toList();
        Map<UUID, Long> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        for (VenditeOfferte v : vendite) v.vendite(ids).forEach((k, n) -> out.merge(k, n, Long::sum));
        return out;
    }

    /** Perché l'offerta non si elimina adesso (due righe: cosa è successo, cosa fare), o null se si può. */
    private static String blocco(Offerta o, long vendute) {
        if (vendute == 0) return null;
        return "Non si può eliminare: «" + o.getNome() + "» è stata venduta " + (vendute == 1 ? "1 volta" : vendute + " volte") + ".\n"
            + (o.isAttiva() ? "Puoi spegnerla: chi l'ha comprata la tiene com'è, ma non si vende più."
                : "È già spenta: chi l'ha comprata la tiene com'è e non si vende più.");
    }

    private List<OffertaDto> conBlocchi(List<Offerta> elenco, boolean conBlocchi) {
        if (!conBlocchi) return elenco.stream().map(Offerta::dto).toList();
        Map<UUID, Long> vendute = venduteVolte(elenco);
        return elenco.stream().map(o -> {
            String b = blocco(o, vendute.getOrDefault(o.getId(), 0L));
            return o.dto().conBlocco(b == null, b);
        }).toList();
    }

    // ── Prezzi per i gruppi (li usa clienti quando un gruppo si elimina) ───

    /** I prezzi del listino riservati al gruppo, in tutte le stagioni, e i nomi (distinti, nell'ordine del listino) delle offerte che li hanno;
     * «senzaPrezzi»: quelle tra loro che hanno solo prezzi di quel gruppo e, tolti, resterebbero senza prezzi. */
    @Transactional(readOnly = true)
    public PrezziDelGruppo prezziDelGruppo(UUID gruppoId) {
        List<Offerta> con = offerte.conPrezziDelGruppo(gruppoId);
        int prezzi = con.stream().mapToInt(o -> o.prezziDelGruppo(gruppoId)).sum();
        List<String> nomi = con.stream().map(Offerta::getNome).distinct().toList();
        List<String> senza = con.stream().filter(o -> o.soloPrezziDelGruppo(gruppoId)).map(Offerta::getNome).distinct().toList();
        return new PrezziDelGruppo(prezzi, nomi, senza);
    }

    /** Toglie dal listino (tutte le stagioni) i prezzi riservati al gruppo; quanti erano. */
    @Transactional
    public int eliminaPrezziDelGruppo(UUID gruppoId) {
        int tolti = 0;
        for (Offerta o : offerte.conPrezziDelGruppo(gruppoId)) {
            tolti += o.togliPrezziDelGruppo(gruppoId);
            if (o.senzaPrezzi()) o.spegni(); // senza prezzi non si vende: si spegne, e si riaccende quando ha un prezzo
        }
        offerte.flush();
        return tolti;
    }

    @Transactional
    Regola modificaRegola(UUID stagioneId, String tipo, boolean attiva, Map<String, Object> parametri) {
        if (!REGOLE.contains(tipo)) throw new IllegalArgumentException("Regola sconosciuta: " + tipo);
        societa.stagione(stagioneId).orElseThrow(() -> new NonTrovato("Stagione non trovata."));
        Map<String, Object> puliti = valida(tipo, parametri == null ? Map.of() : parametri);
        RegolaPrezzo r = regole.findById(new RegolaPrezzo.Chiave(stagioneId, tipo)).orElseGet(() -> new RegolaPrezzo(stagioneId, tipo));
        r.modifica(attiva, puliti);
        regole.saveAndFlush(r);
        return new Regola(tipo, attiva, puliti);
    }

    /**
     * Copia offerte e regole da una stagione all'altra: i prezzi aumentano della percentuale (arrotondati al centesimo),
     * le date delle regole si spostano della distanza tra le due stagioni. Le offerte già presenti nella stagione nuova restano.
     */
    @Transactional
    EsitoCopia copia(UUID da, UUID a, BigDecimal aumentoPercentuale) {
        Societa.Stagione sDa = societa.stagione(da).orElseThrow(() -> new NonTrovato("Stagione di partenza non trovata."));
        Societa.Stagione sA = societa.stagione(a).orElseThrow(() -> new NonTrovato("Stagione di arrivo non trovata."));
        if (da.equals(a)) throw new IllegalArgumentException("Scegli due stagioni diverse.");
        BigDecimal fattore = BigDecimal.ONE.add((aumentoPercentuale == null ? BigDecimal.ZERO : aumentoPercentuale).divide(BigDecimal.valueOf(100)));
        if (fattore.signum() <= 0) throw new IllegalArgumentException("Aumento non valido.");
        Period salto = Period.between(sDa.dal(), sA.dal());
        int n = 0;
        List<String> saltate = new ArrayList<>();
        for (Offerta o : offerte.findByStagioneIdOrderByOrdineAscNomeAsc(da)) {
            if (o.senzaPrezzi()) { // spenta e senza prezzi: non c'è niente da copiare
                saltate.add(o.getNome());
                continue;
            }
            OffertaDto d = o.dto();
            List<Prezzo> prezzi = d.prezzi().stream().map(p -> new Prezzo(p.volte(), p.gruppoId(), p.importo().multiply(fattore).setScale(2, RoundingMode.HALF_UP))).toList();
            offerte.save(new Offerta(a, new NuovaOfferta(a, d.nome(), d.tipo(), d.descrizione(), d.ingressi(), d.validitaMesi(), d.validitaGiorni(),
                d.corsoId(), d.corsi(), d.riduzioneTardiva(), d.attiva(), d.ordine(), prezzi)));
            n++;
        }
        for (RegolaPrezzo r : regole.findByChiaveStagioneId(da)) {
            Map<String, Object> p = sposta(r.getParametri(), salto);
            RegolaPrezzo nuova = regole.findById(new RegolaPrezzo.Chiave(a, r.getChiave().tipo())).orElseGet(() -> new RegolaPrezzo(a, r.getChiave().tipo()));
            nuova.modifica(r.isAttiva(), p);
            regole.save(nuova);
        }
        offerte.flush();
        return new EsitoCopia(n, saltate);
    }

    // ── Regole ────────────────────────────────────────────────────────────

    private Optional<RegolaPrezzo> regola(UUID stagioneId, String tipo) {
        return regole.findById(new RegolaPrezzo.Chiave(stagioneId, tipo)).filter(RegolaPrezzo::isAttiva);
    }

    /** La percentuale dell'ultimo scaglione iniziato entro la data d'inizio. */
    static int percentualeRiduzione(RegolaPrezzo r, LocalDate dal) {
        int perc = 0;
        for (Map<String, Object> x : scaglioni(r.getParametri(), "dal"))
            if (!dal.isBefore(data(x.get("dal")))) perc = intero(x.get("percentuale"));
        return perc;
    }

    /**
     * La prima rata è la percentuale indicata (all'iscrizione); il resto in parti uguali, l'ultima prende i centesimi. Le
     * rate con la scadenza già passata alla data d'inizio si pagano subito, con la prima; se restano tutte lì, niente rate.
     */
    static List<Rata> rate(RegolaPrezzo r, BigDecimal totale, LocalDate dal) {
        int numero = intero(r.getParametri().get("numero"));
        if (numero < 2) return List.of();
        int primaPerc = intero(r.getParametri().get("primaPercentuale"));
        @SuppressWarnings("unchecked")
        List<Object> scad = (List<Object>) r.getParametri().getOrDefault("scadenze", List.of());
        BigDecimal prima = totale.multiply(BigDecimal.valueOf(primaPerc)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        BigDecimal resto = totale.subtract(prima);
        BigDecimal parte = resto.divide(BigDecimal.valueOf(numero - 1), 2, RoundingMode.DOWN);
        List<Rata> out = new ArrayList<>();
        out.add(new Rata(1, null, prima));
        for (int i = 2; i <= numero; i++) {
            BigDecimal imp = i == numero ? resto.subtract(parte.multiply(BigDecimal.valueOf(numero - 2))) : parte;
            LocalDate s = scad.size() >= i - 1 && scad.get(i - 2) != null ? data(scad.get(i - 2)) : null;
            out.add(new Rata(i, s, imp));
        }
        BigDecimal subito = out.stream().filter(x -> x.numero() == 1 || (x.scadenza() != null && x.scadenza().isBefore(dal))).map(Rata::importo)
            .reduce(BigDecimal.ZERO, BigDecimal::add);
        List<Rata> dopo = out.stream().filter(x -> x.numero() > 1 && (x.scadenza() == null || !x.scadenza().isBefore(dal))).toList();
        if (dopo.isEmpty()) return List.of();
        List<Rata> finali = new ArrayList<>();
        finali.add(new Rata(1, null, subito));
        for (int i = 0; i < dopo.size(); i++) finali.add(new Rata(i + 2, dopo.get(i).scadenza(), dopo.get(i).importo()));
        return finali;
    }

    /** Controlla i parametri di una regola e li rimette in ordine (scaglioni per data). */
    static Map<String, Object> valida(String tipo, Map<String, Object> p) {
        Map<String, Object> out = new LinkedHashMap<>();
        switch (tipo) {
            case "RIDUZIONE_TARDIVA" -> out.put("scaglioni", pulisciScaglioni(p, "dal"));
            case "RECESSO" -> {
                out.put("scaglioni", pulisciScaglioni(p, "finoAl"));
                // dove va il rimborso (ADR 0024); le regole di prima avevano solo «nelBorsellino»
                String modo = modoRimborso(p);
                if (!List.of(BORSELLINO, DENARO, A_SCELTA).contains(modo)) throw new IllegalArgumentException("Rimborso: BORSELLINO, DENARO o A_SCELTA.");
                out.put("rimborso", modo);
            }
            case "RATE" -> {
                int numero = intero(p.getOrDefault("numero", 2));
                int prima = intero(p.getOrDefault("primaPercentuale", 50));
                if (numero < 2 || numero > 12) throw new IllegalArgumentException("Le rate vanno da 2 a 12.");
                if (prima < 1 || prima > 99) throw new IllegalArgumentException("La prima rata è una percentuale tra 1 e 99.");
                @SuppressWarnings("unchecked")
                List<Object> scad = (List<Object>) p.getOrDefault("scadenze", List.of());
                if (scad.size() > numero - 1) throw new IllegalArgumentException("Ci sono più scadenze che rate.");
                List<String> date = scad.stream().map(x -> x == null || String.valueOf(x).isBlank() ? null : data(x).toString()).toList();
                out.put("numero", numero);
                out.put("primaPercentuale", prima);
                out.put("scadenze", date);
            }
            case "SOSPENSIONE" -> {
                int min = intero(p.getOrDefault("settimaneMinime", 6));
                int cert = intero(p.getOrDefault("settimaneCertificato", 4));
                if (min < 0 || min > 52 || cert < 0 || cert > 52) throw new IllegalArgumentException("Le settimane vanno da 0 a 52.");
                out.put("settimaneMinime", min);
                out.put("settimaneCertificato", cert);
                // quali settimane si restituiscono e come (ADR 0024): ogni società decide la sua politica
                String quali = String.valueOf(p.getOrDefault("settimaneRestituite", "TUTTE"));
                String come = String.valueOf(p.getOrDefault("restituzione", "ALLUNGA"));
                if (!List.of("TUTTE", "OLTRE_SOGLIA").contains(quali)) throw new IllegalArgumentException("Settimane restituite: TUTTE o OLTRE_SOGLIA.");
                if (!List.of("BORSELLINO", "ALLUNGA", "A_SCELTA").contains(come)) throw new IllegalArgumentException("Restituzione: BORSELLINO, ALLUNGA o A_SCELTA.");
                out.put("settimaneRestituite", quali);
                out.put("restituzione", come);
            }
            default -> throw new IllegalArgumentException("Regola sconosciuta: " + tipo);
        }
        return out;
    }

    private static List<Map<String, Object>> pulisciScaglioni(Map<String, Object> p, String campo) {
        List<Map<String, Object>> sc = scaglioni(p, campo);
        if (sc.size() > 24) throw new IllegalArgumentException("Al massimo 24 scaglioni.");
        List<Map<String, Object>> out = new ArrayList<>();
        LocalDate prima = null;
        for (Map<String, Object> x : sc) {
            LocalDate d = data(x.get(campo));
            int perc = intero(x.get("percentuale"));
            if (perc < 0 || perc > 100) throw new IllegalArgumentException("Le percentuali vanno da 0 a 100.");
            if (d.equals(prima)) throw new IllegalArgumentException("Due scaglioni con la stessa data.");
            prima = d;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put(campo, d.toString());
            m.put("percentuale", perc);
            out.add(m);
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> scaglioni(Map<String, Object> p, String campo) {
        Object v = p.get("scaglioni");
        if (v == null) return List.of();
        if (!(v instanceof List<?> l)) throw new IllegalArgumentException("Gli scaglioni sono un elenco.");
        return l.stream().map(x -> {
                if (!(x instanceof Map<?, ?> m)) throw new IllegalArgumentException("Scaglione non valido.");
                return (Map<String, Object>) m;
            })
            .sorted(Comparator.comparing(m -> data(m.get(campo)))).toList();
    }

    private static Map<String, Object> sposta(Map<String, Object> p, Period salto) {
        Map<String, Object> out = new LinkedHashMap<>();
        p.forEach((k, v) -> {
            if (v instanceof List<?> l) out.put(k, l.stream().map(x -> {
                if (x instanceof Map<?, ?> m) {
                    Map<String, Object> mm = new LinkedHashMap<>();
                    m.forEach((kk, vv) -> mm.put(String.valueOf(kk), ("dal".equals(kk) || "finoAl".equals(kk)) && vv != null ? data(vv).plus(salto).toString() : vv));
                    return mm;
                }
                return x == null ? null : data(x).plus(salto).toString();
            }).toList());
            else out.put(k, v);
        });
        return out;
    }

    private static LocalDate data(Object v) {
        try {
            return LocalDate.parse(String.valueOf(v));
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("Data non valida: " + v + " (formato 2026-11-01).");
        }
    }

    private static int intero(Object v) {
        if (v instanceof Number n) return n.intValue();
        try {
            return Integer.parseInt(String.valueOf(v).strip());
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("Numero non valido: " + v);
        }
    }

    private Offerta trova(UUID id) {
        return offerte.findById(id).orElseThrow(() -> new NonTrovato("Offerta non trovata."));
    }
}
