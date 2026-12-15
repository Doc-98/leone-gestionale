package it.leonexiii.gestionale.pagamenti;

import it.leonexiii.gestionale.annullamenti.MotiviAnnullamento;
import it.leonexiii.gestionale.condiviso.Importi;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Persone;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Addebiti e pagamenti. Gli altri moduli creano gli addebiti (vendita di un abbonamento, tesseramento), chiedono
 * quanto è stato pagato e chiudono gli addebiti (recesso, annullamento); il resto lo fa la segreteria dalla scheda.
 */
@Service
public class Pagamenti {

    private static final ZoneId FUSO = ZoneId.of("Europe/Rome");
    private static final DateTimeFormatter GIORNO_MESE = DateTimeFormatter.ofPattern("dd/MM");

    public enum Origine { ABBONAMENTO, TESSERAMENTO, ALTRO, RIMBORSO, CAUZIONE, RICARICA }

    /** Un addebito da creare; importo negativo = credito. Per le rate: rata «numero» di «rate». */
    public record NuovoAddebito(UUID personaId, String descrizione, BigDecimal importo, LocalDate scadenza, Origine origine, UUID riferimentoId,
                                UUID offertaId, Integer rata, Integer rate, String note) {}

    /** Evento: gli addebiti di un tesseramento (o altro riferimento) risultano tutti pagati il «saldatoIl», o non più (null). */
    public record Saldato(Origine origine, UUID riferimentoId, LocalDate saldatoIl) {}

    /**
     * Evento: un addebito con il numero di rata (es. l'acconto di una campagna, rata 1) risulta pagato del tutto, con la data
     * del pagamento che lo ha completato. Si pubblica dentro la transazione del pagamento: chi deve fare altro lo ascolta con
     * {@code @TransactionalEventListener(AFTER_COMMIT)} e agisce in una transazione sua, così un pagamento non fallisce mai per
     * colpa di chi lo ascolta.
     */
    public record RataPagata(Origine origine, UUID riferimentoId, int rata, LocalDate pagataIl) {}

    /** Lo stato di una rata: niente pagato (o rata annullata o inesistente), pagata in parte, pagata del tutto. */
    public enum StatoRata { NON_PAGATA, IN_PARTE, PAGATA }

    /**
     * Quanto una persona deve di già scaduto (per «chi non paga», ADR 0018 parte 6): il totale ancora da pagare degli
     * addebiti scaduti, la scadenza più vecchia, l'addebito più vecchio (cambia quando lo si paga) e quante voci sono.
     */
    public record Arretrato(UUID personaId, BigDecimal importo, LocalDate primaScadenza, UUID primoAddebitoId, int voci) {
        /** Giorni passati dalla scadenza più vecchia. */
        public long giorniDi(LocalDate oggi) {
            return java.time.temporal.ChronoUnit.DAYS.between(primaScadenza, oggi);
        }
    }

    /** Quello che serve per fare la ricevuta di un pagamento (modulo ricevute): chi paga, quando, come, cosa. */
    public record PerRicevuta(UUID id, UUID paganteId, LocalDate data, BigDecimal importo, boolean attivo, List<String> metodi, List<VoceRicevuta> voci) {}

    /** Una riga della ricevuta: cosa si è pagato, per chi (il beneficiario) e quanto. */
    public record VoceRicevuta(UUID addebitoId, UUID personaId, String descrizione, BigDecimal importo, Origine origine) {}

    /** Un pagamento è stato annullato (le sue ricevute si annullano con lui): porta la copia del motivo scelto (voce e testo). */
    public record PagamentoAnnullato(UUID pagamentoId, String voce, String testo, UUID da) {}

    public record Metodo(UUID id, String nome, boolean daIncassare, boolean contanti, boolean riscontro, boolean attivo, int ordine, boolean borsellino) {}

    /**
     * Un metodo per l'elenco della società: se si può eliminare adesso e, se no, perché (cosa manca da fare). I due campi
     * sono vuoti (null) per chi non ha il permesso «Impostazioni», che non ne ha bisogno.
     */
    record MetodoDto(UUID id, String nome, boolean daIncassare, boolean contanti, boolean riscontro, boolean attivo, int ordine, boolean borsellino,
                     Boolean eliminabile, String motivoBlocco) {}

    /** L'ordine voluto dei metodi: gli id di tutti, uno per uno. */
    record Ordine(List<UUID> ids) {}

    /**
     * Un'entrata o un'uscita vista dalla cassa (modulo cassa): un metodo usato in un pagamento (tipo ENTRATA) o dei soldi
     * restituiti (USCITA), con la cassa da cui sono passati (vuoto = la principale), se il metodo finisce nel cassetto o
     * si riscontra con il POS, e chi l'ha registrato al banco (operatore). «annullatoDopo»: un pagamento annullato dopo la
     * chiusura della sua cassa, con i contanti restituiti (resta tra le entrate; l'uscita lo compensa), oppure, nell'elenco di
     * una chiusura già fatta, annullato dopo quella chiusura (c'era, quindi i totali fotografati combaciano). Vale anche nella
     * sessione riaperta e nella chiusura richiusa. Di un pagamento misto annullato con restituzione restano solo le righe in
     * contanti: la parte su carta o bancomat è stornata sul POS ed esce dai conti. «pagamentoId»: per un'uscita, il
     * pagamento annullato di cui restituisce i contanti (ADR 0031); vuoto per tutto il resto.
     */
    public record VoceCassa(UUID id, String tipo, Instant istante, UUID cassaId, UUID metodoId, String metodo, boolean contanti, boolean riscontro,
                            boolean daIncassare, BigDecimal importo, String chi, String descrizione, String operatore, boolean annullatoDopo,
                            UUID pagamentoId) {}

    record PagamentoDiAddebito(UUID pagamentoId, LocalDate data, BigDecimal importo) {}

    record AddebitoDto(UUID id, UUID personaId, String persona, String descrizione, BigDecimal importo, BigDecimal pagato, BigDecimal residuo,
                       LocalDate scadenza, String stato, Origine origine, UUID riferimentoId, Integer rata, Integer rate, String note,
                       Instant annullatoIl, String motivoAnnullamento, List<PagamentoDiAddebito> pagamenti,
                       String annullatoDa, String motivoVoce, String motivoTesto, boolean annulloAutomatico,
                       Boolean annullabile, String bloccoAnnullo) {

        AddebitoDto conAnnullo(Boolean annullabile, String bloccoAnnullo) {
            return new AddebitoDto(id, personaId, persona, descrizione, importo, pagato, residuo, scadenza, stato, origine, riferimentoId, rata, rate, note,
                annullatoIl, motivoAnnullamento, pagamenti, annullatoDa, motivoVoce, motivoTesto, annulloAutomatico, annullabile, bloccoAnnullo);
        }
    }

    record MetodoUsato(UUID id, UUID metodoId, String metodo, BigDecimal importo, boolean daIncassare, boolean contanti, LocalDate incassatoIl, String riferimento) {}

    record VocePagata(UUID addebitoId, String descrizione, UUID personaId, String persona, BigDecimal importo) {}

    record PagamentoDto(UUID id, LocalDate data, BigDecimal importo, UUID paganteId, String pagante, List<MetodoUsato> metodi, List<VocePagata> voci,
                        String note, String registratoDa, Instant registratoIl, Instant annullatoIl, String motivoAnnullamento,
                        String annullatoDa, String motivoVoce, String motivoTesto, boolean annulloAutomatico,
                        Boolean annullabile, String bloccoAnnullo, boolean annullatoDopo, BigDecimal importoOriginale) {

        PagamentoDto conAnnullo(Boolean annullabile, String bloccoAnnullo) {
            return new PagamentoDto(id, data, importo, paganteId, pagante, metodi, voci, note, registratoDa, registratoIl, annullatoIl, motivoAnnullamento,
                annullatoDa, motivoVoce, motivoTesto, annulloAutomatico, annullabile, bloccoAnnullo, annullatoDopo, importoOriginale);
        }

        /**
         * Il pagamento annullato con i contanti restituiti, com'è negli Incassi: «importo» e «metodi» ridotti alla sola parte
         * in contanti (la parte su carta o bancomat è stornata sul POS e non conta), «importoOriginale» l'importo pagato davvero.
         */
        PagamentoDto annullatoConRestituzione() {
            List<MetodoUsato> contanti = metodi.stream().filter(MetodoUsato::contanti).toList();
            BigDecimal soloContanti = contanti.stream().map(MetodoUsato::importo).reduce(ZERO, BigDecimal::add);
            return new PagamentoDto(id, data, soloContanti, paganteId, pagante, contanti, voci, note, registratoDa, registratoIl, annullatoIl, motivoAnnullamento,
                annullatoDa, motivoVoce, motivoTesto, annulloAutomatico, annullabile, bloccoAnnullo, true, importo);
        }
    }

    /** Chi guarda il conto: se può annullare, e se può farlo anche oltre il limite di tempo. */
    record PoteriAnnullo(boolean puo, boolean senzaLimite) {}

    record Totali(BigDecimal daPagare, BigDecimal scaduto, BigDecimal credito, BigDecimal daIncassare) {}

    /** Una lista di familiari con il legame che la definisce (ASSISTITO = persona di cui il titolare del conto è tutore). */
    private record LegameLista(String legame, List<Persone.Familiare> persone) {}

    /** Un familiare con quello che ha da pagare (per pagare tutto insieme) e il legame con chi guarda il conto. */
    record Familiare(UUID personaId, String nome, String relazione, String legame, Totali totali, List<AddebitoDto> aperti) {}

    record Pagante(UUID personaId, String nome, String relazione) {}

    /** Il borsellino di chi può pagare: euro disponibili (per pagare con il metodo «Borsellino») e crediti dei servizi. */
    record BorsellinoDi(UUID personaId, BigDecimal euro, int crediti) {}

    record Conto(UUID personaId, Totali totali, List<AddebitoDto> addebiti, List<PagamentoDto> pagamenti, List<Familiare> famiglia,
                 List<Pagante> paganti, List<BorsellinoDi> borsellini) {}

    record NuovoAddebitoManuale(UUID personaId, String descrizione, BigDecimal importo, LocalDate scadenza, UUID offertaId, String note) {}

    public record MetodoIn(UUID metodoId, BigDecimal importo, String riferimento) {}

    /** Gli addebiti nell'ordine in cui pagarli (di base: prima quelli che scadono prima); importo vuoto = somma dei metodi. */
    /**
     * «separati»: con addebiti di più persone, un pagamento per persona invece di uno unico (conta solo se la società
     * lascia scegliere: impostazione «pagamenti di famiglia»).
     */
    record NuovoPagamento(UUID paganteId, LocalDate data, BigDecimal importo, List<UUID> addebiti, List<MetodoIn> metodi, String note, Boolean separati) {}

    /** Il motivo scelto per annullare: la voce e, con «Altro», il testo. */
    record Annullo(UUID motivoId, String testo) {}

    record Incasso(LocalDate il) {}

    /** Per metodo: incassato, di cui da incassare, e uscito (soldi restituiti). */
    /** «importo»: entrate (anche dei pagamenti annullati con i contanti restituiti), «uscite»: restituzioni; il netto è importo − uscite. «contanti»: il metodo finisce nel cassetto (letto dalla copia se il metodo è stato eliminato). */
    record TotaleMetodo(UUID metodoId, String metodo, BigDecimal importo, BigDecimal daIncassare, BigDecimal uscite, boolean contanti) {}

    record UscitaDto(UUID id, LocalDate data, UUID personaId, String persona, UUID metodoId, String metodo, boolean contanti, BigDecimal importo, String descrizione, String registratoDa, Instant registratoIl,
                     UUID pagamentoId) {}

    record Incassi(LocalDate da, LocalDate a, BigDecimal totale, List<TotaleMetodo> perMetodo, List<PagamentoDto> pagamenti, List<UscitaDto> uscite) {}

    record DaIncassare(UUID id, UUID pagamentoId, LocalDate data, UUID paganteId, String pagante, String metodo, BigDecimal importo, String riferimento,
                       List<String> per) {}

    record NuovoMetodo(String nome, Boolean daIncassare, Boolean contanti, Boolean riscontro, Boolean attivo, Integer ordine) {}

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2);

    private final AddebitoRepository addebiti;
    private final PagamentoRepository pagamenti;
    private final MetodoRepository metodi;
    private final Persone persone;
    private final ApplicationEventPublisher eventi;
    private final Clock orologio;
    private final it.leonexiii.gestionale.societa.Societa societa;
    private final Movimenti movimenti;
    private final UscitaRepository uscite;
    private final ObjectProvider<ControlloMetodi> controlli;
    private final MotiviAnnullamento motivi;
    private final ObjectProvider<ChiusureCassa> chiusure;

    Pagamenti(AddebitoRepository addebiti, PagamentoRepository pagamenti, MetodoRepository metodi, Persone persone,
              ApplicationEventPublisher eventi, Clock orologio, it.leonexiii.gestionale.societa.Societa societa, Movimenti movimenti,
              UscitaRepository uscite, ObjectProvider<ControlloMetodi> controlli, MotiviAnnullamento motivi, ObjectProvider<ChiusureCassa> chiusure) {
        this.chiusure = chiusure;
        this.motivi = motivi;
        this.controlli = controlli;
        this.movimenti = movimenti;
        this.uscite = uscite;
        this.societa = societa;
        this.addebiti = addebiti;
        this.pagamenti = pagamenti;
        this.metodi = metodi;
        this.persone = persone;
        this.eventi = eventi;
        this.orologio = orologio;
    }

    // ── Per gli altri moduli ────────────────────────────────────────────────

    @Transactional
    public List<UUID> addebita(List<NuovoAddebito> nuovi, UUID da) {
        Instant ora = orologio.instant();
        return addebiti.saveAllAndFlush(nuovi.stream().map(n -> new Addebito(n, da, ora)).toList()).stream().map(Addebito::getId).toList();
    }

    /** Gli arretrati di tutti, per persona: solo chi ha qualcosa di scaduto e non ancora pagato. */
    @Transactional(readOnly = true)
    public Map<UUID, Arretrato> arretrati(LocalDate oggi) {
        return arretratiDi(addebiti.scadutiPrima(oggi));
    }

    /** Gli arretrati di una persona, se ne ha. */
    @Transactional(readOnly = true)
    public Optional<Arretrato> arretratoDi(UUID personaId, LocalDate oggi) {
        return Optional.ofNullable(arretratiDi(addebiti.scadutiDiPrima(personaId, oggi)).get(personaId));
    }

    private Map<UUID, Arretrato> arretratiDi(List<Addebito> scaduti) {
        Map<UUID, BigDecimal> pagato = pagatoPerAddebito(scaduti.stream().map(Addebito::getId).toList());
        Map<UUID, Arretrato> per = new HashMap<>();
        scaduti.stream().sorted(Comparator.comparing(Addebito::getScadenza).thenComparing(Addebito::getCreatoIl)).forEach(a -> {
            BigDecimal resta = a.getImporto().subtract(pagato.getOrDefault(a.getId(), ZERO));
            if (resta.signum() <= 0) return;
            per.merge(a.getPersonaId(), new Arretrato(a.getPersonaId(), resta, a.getScadenza(), a.getId(), 1),
                (prima, nuovo) -> new Arretrato(prima.personaId(), prima.importo().add(resta), prima.primaScadenza(), prima.primoAddebitoId(), prima.voci() + 1));
        });
        return per;
    }

    /** Se quell'abbonamento o tesseramento ha addebiti (quelli registrati prima dei pagamenti non ne hanno). */
    @Transactional(readOnly = true)
    public boolean haAddebiti(Origine origine, UUID riferimentoId) {
        return addebiti.findByOrigineAndRiferimentoId(origine, riferimentoId).stream().anyMatch(a -> a.attivo() && !a.credito());
    }

    /** Quanto è stato pagato (pagamenti non annullati) per gli addebiti di quell'abbonamento o tesseramento. */
    @Transactional(readOnly = true)
    public BigDecimal pagatoPer(Origine origine, UUID riferimentoId) {
        var suoi = addebiti.findByOrigineAndRiferimentoId(origine, riferimentoId).stream().filter(Addebito::attivo).toList();
        Map<UUID, BigDecimal> pagato = pagatoPerAddebito(suoi.stream().map(Addebito::getId).toList());
        return suoi.stream().map(a -> pagato.getOrDefault(a.getId(), ZERO)).reduce(ZERO, BigDecimal::add);
    }

    /** Lo stato della rata «rata» (non annullata) degli addebiti di quel riferimento; senza quella rata, {@code NON_PAGATA}. */
    @Transactional(readOnly = true)
    public StatoRata statoRata(Origine origine, UUID riferimentoId, int rata) {
        var sue = addebiti.findByOrigineAndRiferimentoId(origine, riferimentoId).stream()
            .filter(a -> a.attivo() && !a.credito() && a.getRata() != null && a.getRata() == rata).toList();
        if (sue.isEmpty()) return StatoRata.NON_PAGATA;
        Map<UUID, BigDecimal> pagato = pagatoPerAddebito(sue.stream().map(Addebito::getId).toList());
        BigDecimal dovuto = sue.stream().map(Addebito::getImporto).reduce(ZERO, BigDecimal::add);
        BigDecimal versato = sue.stream().map(a -> pagato.getOrDefault(a.getId(), ZERO)).reduce(ZERO, BigDecimal::add);
        if (versato.signum() <= 0) return StatoRata.NON_PAGATA;
        return versato.compareTo(dovuto) >= 0 ? StatoRata.PAGATA : StatoRata.IN_PARTE;
    }

    /**
     * Chiude gli addebiti di un abbonamento o tesseramento (es. recesso): quelli non pagati si annullano, quelli pagati in
     * parte scendono al pagato. Restituisce quanto non è più dovuto. Gli addebiti annullati sono segnati automatici, con la
     * voce di sistema («Recesso», «Braccialetto riconsegnato») e il testo della causa, se c'è.
     */
    @Transactional
    public BigDecimal chiudi(Origine origine, UUID riferimentoId, String voce, String testo, UUID da) {
        var suoi = addebiti.bloccati(addebiti.findByOrigineAndRiferimentoId(origine, riferimentoId).stream()
            .filter(a -> a.attivo() && !a.credito()).map(Addebito::getId).toList());
        Map<UUID, BigDecimal> pagato = pagatoPerAddebito(suoi.stream().map(Addebito::getId).toList());
        BigDecimal tolto = ZERO;
        for (Addebito a : suoi) {
            BigDecimal p = pagato.getOrDefault(a.getId(), ZERO);
            if (p.compareTo(a.getImporto()) >= 0) continue;
            tolto = tolto.add(a.getImporto().subtract(p));
            if (p.signum() == 0) a.annulla(new MotiviAnnullamento.Copia(null, voce, testo), true, da, orologio.instant());
            else a.riduciA(p, testo != null ? testo : voce);
        }
        if (origine == Origine.TESSERAMENTO) pubblicaSaldato(origine, riferimentoId);
        return tolto;
    }

    /**
     * Annulla tutti gli addebiti di un abbonamento o tesseramento registrato per errore; se ci sono pagamenti no. Gli addebiti
     * sono segnati automatici, con la voce di sistema («Abbonamento annullato», «Tesseramento annullato») e, come testo, il
     * motivo della registrazione che li ha causati (il testo libero, o la voce).
     */
    @Transactional
    public void annullaDi(Origine origine, UUID riferimentoId, MotiviAnnullamento.Copia causa, UUID da) {
        var suoi = addebiti.findByOrigineAndRiferimentoId(origine, riferimentoId).stream().filter(Addebito::attivo).toList();
        if (pagatoPerAddebito(suoi.stream().map(Addebito::getId).toList()).values().stream().anyMatch(v -> v.signum() > 0))
            throw new Conflitto("Non si può annullare: ci sono pagamenti registrati.\nAnnulla prima i pagamenti: dalla scheda, «Pagamenti e borsellino».");
        Instant ora = orologio.instant();
        String voce = origine == Origine.TESSERAMENTO ? "Tesseramento annullato" : "Abbonamento annullato";
        String testo = causa == null ? null : causa.testo() != null ? causa.testo() : causa.voce();
        suoi.forEach(a -> a.annulla(new MotiviAnnullamento.Copia(null, voce, testo), true, da, ora));
    }

    // ── Conto di una persona ────────────────────────────────────────────────

    /**
     * Il conto. «poteri»: chi ha «Annullare pagamenti» riceve su pagamenti e addebiti anche {@code annullabile} e
     * {@code bloccoAnnullo} (perché no, su due righe); per gli altri restano vuoti.
     */
    @Transactional(readOnly = true)
    Conto conto(UUID personaId, PoteriAnnullo poteri) {
        LocalDate oggi = LocalDate.now(orologio);
        MotiviAnnullamento.Limite limite = poteri.puo() ? motivi.limitePagamenti() : MotiviAnnullamento.Limite.SEMPRE;
        // con «fino alla chiusura della cassa» si chiede alla cassa una volta sola per tutti i pagamenti del conto, non uno per uno
        boolean chiedeAllaCassa = poteri.puo() && !poteri.senzaLimite() && limite == MotiviAnnullamento.Limite.CHIUSURA_CASSA;
        if (persone.nomiCompleti(List.of(personaId)).isEmpty()) throw new NonTrovato("Persona non trovata.");
        var tutori = persone.tutoriDi(personaId);
        Map<UUID, Persone.Familiare> famiglia = new LinkedHashMap<>();
        Map<UUID, String> legami = new HashMap<>();
        // l'ordine delle liste decide il legame di chi sta in più d'una: TUTORE, ASSISTITO, FRATELLO
        List.of(new LegameLista("TUTORE", tutori), new LegameLista("ASSISTITO", persone.assistitiDi(personaId)),
                new LegameLista("FRATELLO", persone.fratelliDi(personaId))).forEach(l -> l.persone().stream()
            .filter(f -> !f.personaId().equals(personaId))
            .forEach(f -> {
                if (famiglia.putIfAbsent(f.personaId(), f) == null) legami.put(f.personaId(), l.legame());
            }));

        Set<UUID> tutti = new LinkedHashSet<>();
        tutti.add(personaId);
        tutti.addAll(famiglia.keySet());
        List<Addebito> suoi = addebiti.findByPersonaIdInOrderByScadenzaAscCreatoIlAsc(tutti);
        List<Pagamento> deiSuoi = pagamenti.diAddebiti(suoi.stream().map(Addebito::getId).toList());
        Map<UUID, List<PagamentoDiAddebito>> perAddebito = perAddebito(deiSuoi);
        Map<UUID, String> nomi = nomi(suoi, deiSuoi);
        Function<Addebito, AddebitoDto> dto = a -> conAnnullo(dto(a, perAddebito.getOrDefault(a.getId(), List.of()), nomi, oggi), a, poteri, limite);

        List<AddebitoDto> propri = suoi.stream().filter(a -> a.getPersonaId().equals(personaId)).map(dto).toList();
        var fam = famiglia.values().stream().map(f -> {
            var aperti = suoi.stream().filter(a -> a.getPersonaId().equals(f.personaId())).map(dto)
                .filter(a -> a.stato().equals("DA_PAGARE") || a.stato().equals("SCADUTO")).toList();
            return new Familiare(f.personaId(), (f.nome() + " " + f.cognome()).strip(), f.relazione(), legami.get(f.personaId()), totali(aperti, List.of()), aperti);
        }).toList();

        // i pagamenti dei suoi addebiti e quelli fatti da lui (anche per i figli)
        Map<UUID, Pagamento> visti = new LinkedHashMap<>();
        deiSuoi.stream().filter(p -> p.getVoci().stream().anyMatch(v -> propri.stream().anyMatch(a -> a.id().equals(v.getAddebitoId()))))
            .forEach(p -> visti.put(p.getId(), p));
        pagamenti.findByPaganteId(personaId).forEach(p -> visti.putIfAbsent(p.getId(), p));
        Predicate<Pagamento> inChiusura = chiedeAllaCassa ? inChiusuraDi(visti.values()) : this::inUnaChiusura;
        List<PagamentoDto> storico = dtoPagamenti(visti.values()).stream().map(d -> conAnnullo(d, visti.get(d.id()), poteri, limite, inChiusura))
            .sorted(Comparator.comparing(PagamentoDto::data).thenComparing(PagamentoDto::registratoIl).reversed()).toList();

        List<Pagante> paganti = new ArrayList<>();
        paganti.add(new Pagante(personaId, nomi.getOrDefault(personaId, persone.nomiCompleti(List.of(personaId)).get(personaId)), null));
        tutori.forEach(t -> paganti.add(new Pagante(t.personaId(), (t.nome() + " " + t.cognome()).strip(), t.relazione())));
        var borsellini = paganti.stream().map(p -> new BorsellinoDi(p.personaId(), movimenti.euro(p.personaId()), movimenti.crediti(p.personaId()))).toList();
        return new Conto(personaId, totali(propri, storico.stream().filter(p -> p.annullatoIl() == null).toList()), propri, storico, fam, paganti, borsellini);
    }

    private static Totali totali(List<AddebitoDto> lista, List<PagamentoDto> pagati) {
        BigDecimal daPagare = ZERO, scaduto = ZERO, credito = ZERO;
        for (AddebitoDto a : lista) {
            if (a.annullatoIl() != null) continue;
            if (a.importo().signum() < 0) credito = credito.add(a.importo().negate());
            else {
                daPagare = daPagare.add(a.residuo());
                if (a.stato().equals("SCADUTO")) scaduto = scaduto.add(a.residuo());
            }
        }
        BigDecimal daIncassare = pagati.stream().flatMap(p -> p.metodi().stream()).filter(m -> m.incassatoIl() == null)
            .map(MetodoUsato::importo).reduce(ZERO, BigDecimal::add);
        return new Totali(daPagare, scaduto, credito, daIncassare);
    }

    private AddebitoDto dto(Addebito a, List<PagamentoDiAddebito> pagati, Map<UUID, String> nomi, LocalDate oggi) {
        BigDecimal pagato = pagati.stream().map(PagamentoDiAddebito::importo).reduce(ZERO, BigDecimal::add);
        BigDecimal residuo = a.credito() || !a.attivo() ? ZERO : a.getImporto().subtract(pagato).max(ZERO);
        String stato = !a.attivo() ? "ANNULLATO" : a.credito() ? "CREDITO" : residuo.signum() == 0 ? "PAGATO"
            : a.getScadenza().isBefore(oggi) ? "SCADUTO" : "DA_PAGARE";
        return new AddebitoDto(a.getId(), a.getPersonaId(), nomi.get(a.getPersonaId()), a.getDescrizione(), a.getImporto(), pagato, residuo, a.getScadenza(),
            stato, a.getOrigine(), a.getRiferimentoId(), a.getRata(), a.getRate(), a.getNote(), a.getAnnullatoIl(), a.getMotivoAnnullamento(), pagati,
            a.getAnnullatoDa() == null ? null : nomi.get(a.getAnnullatoDa()), a.getMotivoVoce(), a.getMotivoAnnullamento(), a.isAnnulloAutomatico(), null, null);
    }

    /** Aggiunge al pagamento se si può annullare adesso e, se no, perché (solo per chi può annullare). */
    private PagamentoDto conAnnullo(PagamentoDto d, Pagamento p, PoteriAnnullo poteri, MotiviAnnullamento.Limite limite, Predicate<Pagamento> inChiusura) {
        if (!poteri.puo()) return d;
        if (!p.attivo()) return d.conAnnullo(false, null);
        String blocco = poteri.senzaLimite() ? null : bloccoLimite(p, limite, inChiusura);
        return d.conAnnullo(blocco == null, blocco);
    }

    /** Idem per l'addebito: non si annulla se è già pagato, almeno in parte, né oltre il limite di tempo. */
    private AddebitoDto conAnnullo(AddebitoDto d, Addebito a, PoteriAnnullo poteri, MotiviAnnullamento.Limite limite) {
        if (!poteri.puo()) return d;
        if (!a.attivo()) return d.conAnnullo(false, null);
        if (d.pagato().signum() > 0) return d.conAnnullo(false, BLOCCO_ADDEBITO_PAGATO);
        String blocco = poteri.senzaLimite() ? null : bloccoLimite(a, limite);
        return d.conAnnullo(blocco == null, blocco);
    }

    private static final String BLOCCO_ADDEBITO_PAGATO =
        "Non si può annullare: l'addebito è già stato pagato, almeno in parte.\nAnnulla prima il pagamento: poi potrai annullare l'addebito.";

    /** Il messaggio di blocco (due righe) per il limite di tempo, o null se il pagamento si può ancora annullare. */
    private String bloccoLimite(Pagamento p, MotiviAnnullamento.Limite limite, Predicate<Pagamento> inChiusura) {
        return switch (limite) {
            case SEMPRE -> null;
            case GIORNATA -> diAltroGiorno(p.getRegistratoIl()) ? oltreIlLimite("il pagamento è di un altro giorno.") : null;
            case CHIUSURA_CASSA -> inChiusura.test(p) ? oltreIlLimite("il pagamento è in una cassa già chiusa.") : null;
        };
    }

    /** Un addebito non sta in una cassa: con «fino alla chiusura della cassa» vale «in giornata». */
    private String bloccoLimite(Addebito a, MotiviAnnullamento.Limite limite) {
        return limite != MotiviAnnullamento.Limite.SEMPRE && diAltroGiorno(a.getCreatoIl()) ? oltreIlLimite("l'addebito è di un altro giorno.") : null;
    }

    private static String oltreIlLimite(String perche) {
        return "Non si può più annullare: " + perche + "\nChiedi a chi può annullare senza limite di tempo: di solito la direzione.";
    }

    private boolean diAltroGiorno(Instant registratoIl) {
        return !LocalDate.ofInstant(registratoIl, FUSO).equals(LocalDate.now(orologio.withZone(FUSO)));
    }

    /** Quali di questi pagamenti (non annullati) stanno in una chiusura, chiesto alla cassa in un colpo solo. */
    private Predicate<Pagamento> inChiusuraDi(Collection<Pagamento> lista) {
        ChiusureCassa c = chiusure.getIfAvailable();
        List<Pagamento> attivi = lista.stream().filter(Pagamento::attivo).toList();
        if (c == null || attivi.isEmpty()) return p -> false;
        Set<Integer> dentro = c.inChiusura(attivi.stream().map(p -> new ChiusureCassa.Movimento(p.getCassaId(), p.getRegistratoIl())).toList());
        Set<UUID> ids = new HashSet<>();
        dentro.forEach(i -> ids.add(attivi.get(i).getId()));
        return p -> ids.contains(p.getId());
    }

    private boolean inUnaChiusura(Pagamento p) {
        ChiusureCassa c = chiusure.getIfAvailable();
        return c != null && c.inUnaChiusura(p.getCassaId(), p.getRegistratoIl());
    }

    private static Map<UUID, List<PagamentoDiAddebito>> perAddebito(Collection<Pagamento> lista) {
        Map<UUID, List<PagamentoDiAddebito>> m = new HashMap<>();
        lista.stream().filter(Pagamento::attivo).forEach(p -> p.getVoci().forEach(v ->
            m.computeIfAbsent(v.getAddebitoId(), k -> new ArrayList<>()).add(new PagamentoDiAddebito(p.getId(), p.getData(), v.getImporto()))));
        return m;
    }

    private Map<UUID, BigDecimal> pagatoPerAddebito(Collection<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        Map<UUID, BigDecimal> m = new HashMap<>();
        pagamenti.diAddebiti(ids).stream().filter(Pagamento::attivo).forEach(p -> p.getVoci().forEach(v -> m.merge(v.getAddebitoId(), v.getImporto(), BigDecimal::add)));
        return m;
    }

    private Map<UUID, String> nomi(Collection<Addebito> a, Collection<Pagamento> p) {
        Set<UUID> ids = new HashSet<>();
        a.forEach(x -> {
            ids.add(x.getPersonaId());
            if (x.getAnnullatoDa() != null) ids.add(x.getAnnullatoDa());
        });
        p.forEach(x -> {
            ids.add(x.getPaganteId());
            if (x.getRegistratoDa() != null) ids.add(x.getRegistratoDa());
            if (x.getAnnullatoDa() != null) ids.add(x.getAnnullatoDa());
        });
        return ids.isEmpty() ? Map.of() : persone.nomiCompleti(ids);
    }

    private List<PagamentoDto> dtoPagamenti(Collection<Pagamento> lista) {
        if (lista.isEmpty()) return List.of();
        Map<UUID, Addebito> voci = addebiti.findAllById(lista.stream().flatMap(p -> p.getVoci().stream()).map(Pagamento.Voce::getAddebitoId)
            .collect(Collectors.toSet())).stream().collect(Collectors.toMap(Addebito::getId, x -> x));
        Map<UUID, String> nomi = nomi(voci.values(), lista);
        return lista.stream().map(p -> new PagamentoDto(p.getId(), p.getData(), p.getImporto(), p.getPaganteId(), nomi.get(p.getPaganteId()),
            p.getMetodi().stream().map(m -> new MetodoUsato(m.getId(), m.getMetodoId(), m.getCopia().getNome(), m.getImporto(), m.getCopia().isDaIncassare(),
                m.getCopia().isContanti(), m.getIncassatoIl(), m.getRiferimento())).toList(),
            p.getVoci().stream().map(v -> {
                Addebito a = voci.get(v.getAddebitoId());
                return new VocePagata(v.getAddebitoId(), a == null ? "?" : a.getDescrizione(), a == null ? null : a.getPersonaId(),
                    a == null ? null : nomi.get(a.getPersonaId()), v.getImporto());
            }).toList(),
            p.getNote(), p.getRegistratoDa() == null ? null : nomi.get(p.getRegistratoDa()), p.getRegistratoIl(), p.getAnnullatoIl(),
            p.getMotivoAnnullamento(), p.getAnnullatoDa() == null ? null : nomi.get(p.getAnnullatoDa()), p.getMotivoVoce(), p.getMotivoAnnullamento(),
            p.isAnnulloAutomatico(), null, null, false, null)).toList();
    }

    // ── Addebiti scritti a mano ─────────────────────────────────────────────

    @Transactional
    UUID addebitoManuale(NuovoAddebitoManuale in, UUID da) {
        if (in.personaId() == null || persone.nomiCompleti(List.of(in.personaId())).isEmpty()) throw new NonTrovato("Persona non trovata.");
        if (in.importo() == null || in.importo().signum() <= 0) throw new IllegalArgumentException("L'importo dell'addebito è maggiore di zero.");
        LocalDate scadenza = in.scadenza() != null ? in.scadenza() : LocalDate.now(orologio);
        return addebita(List.of(new NuovoAddebito(in.personaId(), in.descrizione(), in.importo(), scadenza, Origine.ALTRO, null, in.offertaId(), null, null,
            in.note())), da).getFirst();
    }

    @Transactional
    void annullaAddebito(UUID id, Annullo in, UUID da, boolean senzaLimite) {
        MotiviAnnullamento.Copia motivo = scelta(MotiviAnnullamento.Ambito.ADDEBITO, in);
        Addebito a = addebiti.bloccati(List.of(id)).stream().findFirst().orElseThrow(() -> new NonTrovato("Addebito non trovato."));
        if (pagatoPerAddebito(List.of(id)).getOrDefault(id, ZERO).signum() > 0)
            throw new Conflitto("Non si può annullare: l'addebito è già stato pagato, almeno in parte.\nAnnulla prima il pagamento: poi potrai annullare l'addebito.");
        if (a.attivo() && !senzaLimite) {
            String blocco = bloccoLimite(a, motivi.limitePagamenti());
            if (blocco != null) throw new Conflitto(blocco);
        }
        a.annulla(motivo, false, da, orologio.instant());
        if (a.getOrigine() == Origine.TESSERAMENTO && a.getRiferimentoId() != null) pubblicaSaldato(a.getOrigine(), a.getRiferimentoId());
    }

    // ── Pagamenti ───────────────────────────────────────────────────────────

    @Transactional
    List<UUID> registra(NuovoPagamento in, UUID da, boolean flessibile) {
        LocalDate oggi = LocalDate.now(orologio);
        LocalDate data = in.data() != null ? in.data() : oggi;
        if (data.isAfter(oggi)) throw new IllegalArgumentException("Il pagamento non può essere nel futuro.");
        if (in.addebiti() == null || in.addebiti().isEmpty()) throw new IllegalArgumentException("Scegli cosa si paga.");
        if (in.metodi() == null || in.metodi().isEmpty()) throw new IllegalArgumentException("Scegli come si paga.");
        if (in.note() != null && in.note().length() > 300) throw new IllegalArgumentException("Le note sono troppo lunghe (al massimo 300 caratteri).");

        Map<UUID, MetodoPagamento> met = metodi.findAll().stream().collect(Collectors.toMap(MetodoPagamento::getId, x -> x));
        BigDecimal somma = ZERO;
        for (MetodoIn m : in.metodi()) {
            MetodoPagamento mp = met.get(m.metodoId());
            if (mp == null || !mp.isAttivo()) throw new IllegalArgumentException("Metodo di pagamento non valido.");
            if (m.importo() == null || m.importo().signum() <= 0 || m.importo().scale() > 2)
                throw new IllegalArgumentException("Scrivi quanto si paga con " + mp.getNome() + " (in euro, al massimo due decimali).");
            if (m.riferimento() != null && m.riferimento().length() > 120) throw new IllegalArgumentException("Il riferimento è troppo lungo.");
            somma = somma.add(m.importo());
        }
        BigDecimal importo = in.importo() != null ? in.importo() : somma;
        if (importo.scale() > 2) throw new IllegalArgumentException("L'importo del pagamento ha al massimo due decimali.");
        if (importo.compareTo(somma) != 0)
            throw new IllegalArgumentException("I metodi fanno " + Importi.testo(somma) + ", ma il pagamento è di " + Importi.testo(importo) + ".");

        List<UUID> ordine = in.addebiti().stream().distinct().toList();
        Map<UUID, Addebito> bloccati = addebiti.bloccati(ordine).stream().collect(Collectors.toMap(Addebito::getId, x -> x));
        Map<UUID, BigDecimal> pagato = pagatoPerAddebito(ordine);
        List<Addebito> daPagare = new ArrayList<>();
        for (UUID id : ordine) {
            Addebito a = bloccati.get(id);
            if (a == null) throw new NonTrovato("Addebito non trovato.");
            if (!a.attivo()) throw new IllegalArgumentException("«" + a.getDescrizione() + "» è annullato.");
            if (a.credito()) throw new IllegalArgumentException("«" + a.getDescrizione() + "» è un credito, non si paga.");
            if (a.getImporto().subtract(pagato.getOrDefault(id, ZERO)).signum() <= 0)
                throw new Conflitto("«" + a.getDescrizione() + "» è già pagato.");
            daPagare.add(a);
        }
        BigDecimal residuo = daPagare.stream().map(a -> a.getImporto().subtract(pagato.getOrDefault(a.getId(), ZERO))).reduce(ZERO, BigDecimal::add);
        if (importo.compareTo(residuo) > 0)
            throw new IllegalArgumentException("Il pagamento (" + Importi.testo(importo) + ") supera quanto c'è da pagare (" + Importi.testo(residuo) + ").");
        if (!flessibile && (in.metodi().size() > 1 || importo.compareTo(residuo) < 0))
            throw new org.springframework.security.access.AccessDeniedException(
                "Acconti e pagamenti divisi tra più metodi richiedono il permesso «Acconti e pagamenti misti»: si paga per intero (" + Importi.testo(residuo) + ") con un solo metodo.");

        UUID pagante = in.paganteId() != null ? in.paganteId() : daPagare.getFirst().getPersonaId();
        if (persone.nomiCompleti(List.of(pagante)).isEmpty()) throw new NonTrovato("Chi paga non è tra le persone registrate.");

        // si salda nell'ordine scelto: il primo addebito per intero, poi il successivo, fino a esaurire l'importo
        Map<UUID, BigDecimal> quote = new LinkedHashMap<>();
        BigDecimal resto = importo;
        for (Addebito a : daPagare) {
            if (resto.signum() == 0) break;
            BigDecimal quota = a.getImporto().subtract(pagato.getOrDefault(a.getId(), ZERO)).min(resto);
            quote.put(a.getId(), quota);
            resto = resto.subtract(quota);
        }
        // un pagamento unico, o uno per ogni persona (impostazione della società, o scelta di chi registra)
        Map<UUID, List<Addebito>> perPersona = new LinkedHashMap<>();
        daPagare.stream().filter(a -> quote.containsKey(a.getId())).forEach(a -> perPersona.computeIfAbsent(a.getPersonaId(), k -> new ArrayList<>()).add(a));
        String modo = societa.dati().pagamentiFamiglia();
        boolean separa = perPersona.size() > 1 && ("PER_PERSONA".equals(modo) || ("A_SCELTA".equals(modo) && Boolean.TRUE.equals(in.separati())));
        List<List<Addebito>> gruppi = separa ? new ArrayList<>(perPersona.values())
            : List.of(daPagare.stream().filter(a -> quote.containsKey(a.getId())).toList());

        // i metodi si consumano in ordine: il primo copre il primo pagamento, poi il resto passa al successivo
        List<BigDecimal> restiMetodi = new ArrayList<>(in.metodi().stream().map(MetodoIn::importo).toList());
        List<UUID> ids = new ArrayList<>();
        for (List<Addebito> gruppo : gruppi) {
            BigDecimal totale = gruppo.stream().map(a -> quote.get(a.getId())).reduce(ZERO, BigDecimal::add);
            Pagamento p = new Pagamento(pagante, data, totale, in.note(), da, orologio.instant(), cassaDellaRichiesta());
            BigDecimal manca = totale;
            for (int i = 0; i < in.metodi().size() && manca.signum() > 0; i++) {
                BigDecimal parte = restiMetodi.get(i).min(manca);
                if (parte.signum() == 0) continue;
                MetodoIn m = in.metodi().get(i);
                MetodoPagamento mp = met.get(m.metodoId());
                p.aggiungiMetodo(new PagamentoMetodo(mp, parte, mp.isDaIncassare() ? null : data, m.riferimento()));
                restiMetodi.set(i, restiMetodi.get(i).subtract(parte));
                manca = manca.subtract(parte);
            }
            gruppo.forEach(a -> p.aggiungiVoce(a.getId(), quote.get(a.getId())));
            pagamenti.saveAndFlush(p);
            ids.add(p.getId());
            // con il borsellino si spende il credito in euro di chi paga
            for (PagamentoMetodo pm : p.getMetodi())
                if (pm.getCopia().isBorsellino())
                    movimenti.togliEuro(pagante, pm.getImporto(), MovimentoBorsellino.Causale.PAGAMENTO,
                        "Pagamento: " + gruppo.getFirst().getDescrizione() + (gruppo.size() > 1 ? " e altro" : ""), p.getId(), da);
        }
        pagamenti.flush();
        daPagare.stream().filter(a -> a.getOrigine() == Origine.TESSERAMENTO && a.getRiferimentoId() != null)
            .map(Addebito::getRiferimentoId).distinct().forEach(r -> pubblicaSaldato(Origine.TESSERAMENTO, r));
        // una rata che con questo pagamento è saldata del tutto: lo si dice (es. l'acconto di una campagna)
        for (Addebito a : daPagare) {
            BigDecimal quota = quote.get(a.getId());
            if (quota == null || a.getRata() == null || a.getRiferimentoId() == null) continue;
            if (pagato.getOrDefault(a.getId(), ZERO).add(quota).compareTo(a.getImporto()) >= 0)
                eventi.publishEvent(new RataPagata(a.getOrigine(), a.getRiferimentoId(), a.getRata(), data));
        }
        return ids;
    }

    /**
     * Le entrate e le uscite registrate dopo «da» e fino ad «a» compreso (vuoto = fino a adesso), per la cassa: i
     * pagamenti annullati e le uscite annullate non ci sono.
     */
    @Transactional(readOnly = true)
    public List<VoceCassa> vociCassa(Instant da, Instant a) {
        return vociCassa(da, a, false);
    }

    /**
     * Come sopra; con «comeEra» (l'elenco di una chiusura già fatta, «a» = la chiusura) i pagamenti e le uscite annullati
     * dopo «a» ci sono, segnati {@code annullatoDopo}: l'elenco mostra la chiusura com'era e combacia con i totali fotografati.
     */
    @Transactional(readOnly = true)
    public List<VoceCassa> vociCassa(Instant da, Instant a, boolean comeEra) {
        Instant fine = a != null ? a : orologio.instant();
        Predicate<Instant> contaAncora = annullatoIl -> annullatoIl == null || (comeEra && annullatoIl.isAfter(fine));
        var registrati = pagamenti.findByRegistratoIlGreaterThanAndRegistratoIlLessThanEqualOrderByRegistratoIl(da, fine);
        // un pagamento annullato con i contanti restituiti da un'uscita resta tra le entrate: l'uscita lo compensa nella cassa e nel giorno dell'annullo
        Set<UUID> conRestituzione = conRestituzione(registrati);
        var pag = registrati.stream().filter(p -> contaAncora.test(p.getAnnullatoIl()) || conRestituzione.contains(p.getId())).toList();
        var out = uscite.findByRegistratoIlGreaterThanAndRegistratoIlLessThanEqualOrderByRegistratoIl(da, fine).stream().filter(u -> contaAncora.test(u.getAnnullatoIl())).toList();
        Set<UUID> ids = new HashSet<>();
        pag.forEach(p -> { ids.add(p.getPaganteId()); if (p.getRegistratoDa() != null) ids.add(p.getRegistratoDa()); });
        out.forEach(u -> { ids.add(u.getPersonaId()); if (u.getRegistratoDa() != null) ids.add(u.getRegistratoDa()); });
        Map<UUID, String> nomi = ids.isEmpty() ? Map.of() : persone.nomiCompleti(ids);
        Map<UUID, Addebito> voci = addebiti.findAllById(pag.stream().flatMap(p -> p.getVoci().stream()).map(Pagamento.Voce::getAddebitoId)
            .collect(Collectors.toSet())).stream().collect(Collectors.toMap(Addebito::getId, x -> x));
        List<VoceCassa> lista = new ArrayList<>();
        for (Pagamento p : pag) {
            // annullato con i contanti restituiti (e non l'elenco com'era alla chiusura): resta solo la parte in contanti
            boolean soloContanti = !p.attivo() && conRestituzione.contains(p.getId()) && !(comeEra && p.getAnnullatoIl().isAfter(fine));
            String per = p.getVoci().stream().map(v -> voci.containsKey(v.getAddebitoId()) ? voci.get(v.getAddebitoId()).getDescrizione() : "?")
                .distinct().collect(Collectors.joining(" · "));
            for (PagamentoMetodo m : p.getMetodi()) {
                CopiaMetodo mp = m.getCopia();
                if (soloContanti && !mp.isContanti()) continue;
                lista.add(new VoceCassa(p.getId(), "ENTRATA", p.getRegistratoIl(), p.getCassaId(), m.getMetodoId(), mp.getNome(),
                    mp.isContanti(), mp.isRiscontro(), mp.isDaIncassare(), m.getImporto(), nomi.get(p.getPaganteId()), per,
                    p.getRegistratoDa() == null ? null : nomi.get(p.getRegistratoDa()), !p.attivo() && (conRestituzione.contains(p.getId()) || (comeEra && p.getAnnullatoIl().isAfter(fine))), null));
            }
        }
        for (Uscita u : out) {
            CopiaMetodo mp = u.getCopia();
            lista.add(new VoceCassa(u.getId(), "USCITA", u.getRegistratoIl(), u.getCassaId(), u.getMetodoId(), mp.getNome(),
                mp.isContanti(), mp.isRiscontro(), false, u.getImporto(), nomi.get(u.getPersonaId()), u.getDescrizione(),
                u.getRegistratoDa() == null ? null : nomi.get(u.getRegistratoDa()), u.getAnnullatoIl() != null, u.getPagamentoId()));
        }
        lista.sort(Comparator.comparing(VoceCassa::istante));
        return lista;
    }

    /** I pagamenti annullati, tra questi, che hanno ancora un'uscita di restituzione attiva (ADR 0031). */
    private Set<UUID> conRestituzione(Collection<Pagamento> lista) {
        List<UUID> annullati = lista.stream().filter(p -> !p.attivo()).map(Pagamento::getId).toList();
        if (annullati.isEmpty()) return Set.of();
        return uscite.findByPagamentoIdInAndAnnullatoIlIsNull(annullati).stream().map(Uscita::getPagamentoId).collect(Collectors.toSet());
    }

    /** Quanti pagamenti e quante uscite sono stati registrati su una cassa: quelli che entrano nei conti, cioè non annullati. */
    public record RegistratiCassa(long pagamenti, long uscite) {}

    /**
     * Quanti pagamenti e quante uscite (non annullati) sono stati registrati su una cassa dopo «dal»: i soldi che non sono
     * ancora in nessuna chiusura. Serve alla cassa per sapere se si può eliminare.
     */
    @Transactional(readOnly = true)
    public RegistratiCassa registratiDopo(UUID cassaId, Instant dal) {
        return new RegistratiCassa(pagamenti.countByCassaIdAndRegistratoIlGreaterThanAndAnnullatoIlIsNull(cassaId, dal),
            uscite.countByCassaIdAndRegistratoIlGreaterThanAndAnnullatoIlIsNull(cassaId, dal));
    }

    /**
     * La cassa su cui registrare un movimento nuovo: quella che il computer ha scelto, se esiste ed è accesa; altrimenti
     * vuota, cioè la principale (come per una cassa spenta o eliminata). Le sessioni già chiuse non cambiano.
     */
    UUID cassaDellaRichiesta() {
        UUID id = CassaDellaRichiesta.id();
        if (id == null) return null;
        var controllori = controlli.orderedStream().toList();
        return controllori.isEmpty() || controllori.stream().allMatch(c -> c.cassaAccesa(id)) ? id : null;
    }

    /** I metodi di pagamento, nell'ordine della società (per i totali della cassa). */
    @Transactional(readOnly = true)
    public List<Metodo> elencoMetodi() {
        return metodiSemplici();
    }

    /** Il pagamento visto da una ricevuta. */
    @Transactional(readOnly = true)
    public Optional<PerRicevuta> perRicevuta(UUID pagamentoId) {
        return pagamenti.findById(pagamentoId).map(p -> {
            Map<UUID, Addebito> suoi = addebiti.findAllById(p.getVoci().stream().map(Pagamento.Voce::getAddebitoId).toList()).stream()
                .collect(Collectors.toMap(Addebito::getId, a -> a));
            List<VoceRicevuta> voci = p.getVoci().stream().map(v -> {
                Addebito a = suoi.get(v.getAddebitoId());
                return new VoceRicevuta(v.getAddebitoId(), a.getPersonaId(), a.getDescrizione(), v.getImporto(), a.getOrigine());
            }).toList();
            return new PerRicevuta(p.getId(), p.getPaganteId(), p.getData(), p.getImporto(), p.attivo(),
                p.getMetodi().stream().map(m -> m.getCopia().getNome()).distinct().toList(), voci);
        });
    }

    /**
     * Annulla un pagamento. Oltre il limite di tempo scelto nelle impostazioni (409) solo con «senzaLimite» (permesso
     * «Annullare senza limite di tempo»). Se era in contanti e sta già dentro una chiusura di cassa, i contanti escono dalla
     * cassa di oggi come uscita (la chiusura fatta non cambia); se è ancora nella sessione aperta basta che esca dagli attesi.
     */
    @Transactional
    void annullaPagamento(UUID id, Annullo in, UUID da, boolean senzaLimite) {
        MotiviAnnullamento.Copia motivo = scelta(MotiviAnnullamento.Ambito.PAGAMENTO, in);
        // il pagamento bloccato: due annulli insieme non fanno due restituzioni, due storni del borsellino e due eventi
        Pagamento p = pagamenti.bloccato(id).orElseThrow(() -> new NonTrovato("Pagamento non trovato."));
        if (!p.attivo()) throw new IllegalArgumentException("Il pagamento è già annullato.");
        // con contanti da restituire si bloccano le casse prima di leggere l'ora e di decidere (vedi ChiusureCassa.bloccaCasse)
        boolean conContanti = p.getMetodi().stream().anyMatch(m -> m.getCopia().isContanti());
        ChiusureCassa cassa = chiusure.getIfAvailable();
        if (conContanti && cassa != null) {
            List<UUID> coinvolte = new ArrayList<>();
            coinvolte.add(p.getCassaId());
            coinvolte.add(CassaDellaRichiesta.id());
            cassa.bloccaCasse(coinvolte);
        }
        if (!senzaLimite) {
            String blocco = bloccoLimite(p, motivi.limitePagamenti(), this::inUnaChiusura);
            if (blocco != null) throw new Conflitto(blocco);
        }
        p.annulla(motivo, da, orologio.instant());
        pagamenti.flush();
        restituisciContanti(p, da);
        movimenti.annullaPagamento(id, da);
        eventi.publishEvent(new PagamentoAnnullato(id, motivo.voce(), motivo.testo(), da));
        addebiti.findAllById(p.getVoci().stream().map(Pagamento.Voce::getAddebitoId).toList()).stream()
            .filter(a -> a.getOrigine() == Origine.TESSERAMENTO && a.getRiferimentoId() != null)
            .map(Addebito::getRiferimentoId).distinct().forEach(r -> pubblicaSaldato(Origine.TESSERAMENTO, r));
    }

    /**
     * Un pagamento annullato che stava già in una chiusura di cassa: per ogni parte in contanti (dalla copia del metodo,
     * che può essere stato eliminato) un'uscita di oggi nella cassa da cui si annulla (ripiego: la principale). Carte,
     * bancomat e borsellino non muovono il cassetto: nessuna uscita.
     */
    private void restituisciContanti(Pagamento p, UUID da) {
        if (p.getMetodi().stream().noneMatch(m -> m.getCopia().isContanti()) || !inUnaChiusura(p)) return;
        Instant ora = orologio.instant();
        LocalDate oggi = LocalDate.ofInstant(ora, FUSO);
        UUID cassa = cassaDellaRichiesta();
        String descrizione = "Contanti restituiti · pagamento del " + GIORNO_MESE.format(p.getData()) + " annullato";
        for (PagamentoMetodo m : p.getMetodi())
            if (m.getCopia().isContanti() && m.getImporto().signum() > 0)
                uscite.save(new Uscita(p.getPaganteId(), oggi, m.getImporto(), m.getMetodoId(), m.getCopia(), descrizione, da, ora, cassa, p.getId()));
        uscite.flush();
    }

    /** Il bonifico (o altro metodo «da incassare») è arrivato sul conto. */
    @Transactional
    void incassa(UUID metodoUsatoId, Incasso in, UUID da) {
        Pagamento p = pagamenti.conMetodoUsato(metodoUsatoId).orElseThrow(() -> new NonTrovato("Pagamento non trovato."));
        if (!p.attivo()) throw new IllegalArgumentException("Il pagamento è annullato.");
        LocalDate il = in != null && in.il() != null ? in.il() : LocalDate.now(orologio);
        if (il.isAfter(LocalDate.now(orologio))) throw new IllegalArgumentException("La data dell'incasso non può essere nel futuro.");
        if (il.isBefore(p.getData())) throw new IllegalArgumentException("L'incasso non può essere prima del pagamento.");
        p.getMetodi().stream().filter(m -> m.getId().equals(metodoUsatoId)).findFirst().orElseThrow().incassa(il, da);
    }

    @Transactional(readOnly = true)
    Incassi incassi(LocalDate da, LocalDate a) {
        LocalDate oggi = LocalDate.now(orologio);
        LocalDate inizio = da != null ? da : oggi, fine = a != null ? a : inizio;
        if (fine.isBefore(inizio)) throw new IllegalArgumentException("La data di fine viene prima di quella di inizio.");
        if (ChronoUnit.DAYS.between(inizio, fine) > 92) throw new IllegalArgumentException("Al massimo tre mesi alla volta.");
        var registrati = pagamenti.findByDataBetweenOrderByDataDescRegistratoIlDesc(inizio, fine);
        // un pagamento annullato con i contanti restituiti resta nei totali del suo giorno: l'uscita lo compensa nel giorno dell'annullo
        // ma solo per la parte in contanti (carta e bancomat sono stornati sul POS), così i totali per metodo tornano a zero sul periodo;
        // una sola lettura delle uscite per tutta la richiesta; nell'elenco porta «annullatoDopo» e l'importo ridotto
        Set<UUID> conRestituzione = conRestituzione(registrati);
        var lista = dtoPagamenti(registrati).stream().map(d -> conRestituzione.contains(d.id()) ? d.annullatoConRestituzione() : d).toList();
        var out = uscite.findByDataBetweenOrderByDataDescRegistratoIlDesc(inizio, fine).stream().filter(u -> u.getAnnullatoIl() == null).toList();
        Set<UUID> ids = new HashSet<>();
        out.forEach(u -> {
            ids.add(u.getPersonaId());
            if (u.getRegistratoDa() != null) ids.add(u.getRegistratoDa());
        });
        Map<UUID, String> nomi = ids.isEmpty() ? Map.of() : persone.nomiCompleti(ids);
        // un totale per metodo: prima quelli dell'elenco (nel suo ordine), poi, in coda, quelli eliminati (si riconoscono dal nome della copia)
        Map<String, TotaleMetodo> tot = new LinkedHashMap<>();
        metodi.findAllByOrderByOrdineAscNomeAsc().forEach(m -> tot.put(chiaveMetodo(m.getId(), m.getNome()), new TotaleMetodo(m.getId(), m.getNome(), ZERO, ZERO, ZERO, m.isContanti())));
        lista.stream().filter(p -> p.annullatoIl() == null || conRestituzione.contains(p.id())).flatMap(p -> p.metodi().stream()).forEach(m -> tot.compute(chiaveMetodo(m.metodoId(), m.metodo()), (k, t) -> {
            TotaleMetodo x = t != null ? t : new TotaleMetodo(m.metodoId(), m.metodo(), ZERO, ZERO, ZERO, m.contanti());
            return new TotaleMetodo(x.metodoId(), x.metodo(), x.importo().add(m.importo()), m.incassatoIl() == null ? x.daIncassare().add(m.importo()) : x.daIncassare(), x.uscite(), x.contanti());
        }));
        out.forEach(u -> tot.compute(chiaveMetodo(u.getMetodoId(), u.getCopia().getNome()), (k, t) -> {
            TotaleMetodo x = t != null ? t : new TotaleMetodo(u.getMetodoId(), u.getCopia().getNome(), ZERO, ZERO, ZERO, u.getCopia().isContanti());
            return new TotaleMetodo(x.metodoId(), x.metodo(), x.importo(), x.daIncassare(), x.uscite().add(u.getImporto()), x.contanti());
        }));
        BigDecimal totale = tot.values().stream().map(TotaleMetodo::importo).reduce(ZERO, BigDecimal::add);
        var usciteDto = out.stream().map(u -> new UscitaDto(u.getId(), u.getData(), u.getPersonaId(), nomi.get(u.getPersonaId()), u.getMetodoId(),
            u.getCopia().getNome(), u.getCopia().isContanti(), u.getImporto(), u.getDescrizione(),
            u.getRegistratoDa() == null ? null : nomi.get(u.getRegistratoDa()), u.getRegistratoIl(), u.getPagamentoId())).toList();
        return new Incassi(inizio, fine, totale, tot.values().stream().filter(t -> t.importo().signum() > 0 || t.uscite().signum() > 0).toList(), lista, usciteDto);
    }

    @Transactional(readOnly = true)
    List<DaIncassare> daIncassare() {
        return dtoPagamenti(pagamenti.conDaIncassare()).stream()
            .flatMap(p -> p.metodi().stream().filter(m -> m.incassatoIl() == null).map(m -> new DaIncassare(m.id(), p.id(), p.data(), p.paganteId(),
                p.pagante(), m.metodo(), m.importo(), m.riferimento(), p.voci().stream().map(v -> v.persona() + " · " + v.descrizione()).toList())))
            .sorted(Comparator.comparing(DaIncassare::data)).toList();
    }

    // ── Metodi di pagamento ─────────────────────────────────────────────────

    /** I metodi per l'elenco della società, con se si possono eliminare adesso (e, se no, perché). */
    @Transactional(readOnly = true)
    List<MetodoDto> metodi(boolean conBlocchi) {
        if (!conBlocchi) return metodi.findAllByOrderByOrdineAscNomeAsc().stream().map(m -> m.dto()).map(Pagamenti::senzaBlocchi).toList();
        var blocchi = blocchiEliminazione();
        return metodi.findAllByOrderByOrdineAscNomeAsc().stream().map(m -> m.dto(blocchi.get(m.getId()))).toList();
    }

    private static MetodoDto senzaBlocchi(Metodo m) {
        return new MetodoDto(m.id(), m.nome(), m.daIncassare(), m.contanti(), m.riscontro(), m.attivo(), m.ordine(), m.borsellino(), null, null);
    }

    /** I metodi senza i blocchi: per gli altri moduli (cassa), che non ne hanno bisogno. */
    private List<Metodo> metodiSemplici() {
        return metodi.findAllByOrderByOrdineAscNomeAsc().stream().map(MetodoPagamento::dto).toList();
    }

    @Transactional
    MetodoDto creaMetodo(NuovoMetodo in) {
        int ordine = in.ordine() != null ? in.ordine() : metodi.findAll().stream().mapToInt(MetodoPagamento::getOrdine).max().orElse(0) + 1;
        boolean attivo = in.attivo() == null || in.attivo();
        MetodoPagamento m = new MetodoPagamento(in.nome(), Boolean.TRUE.equals(in.daIncassare()), Boolean.TRUE.equals(in.contanti()), attivo, ordine);
        if (Boolean.TRUE.equals(in.riscontro())) m.riscontro(true);
        return metodi.saveAndFlush(m).dto(blocchiEliminazione().get(m.getId()));
    }

    @Transactional
    MetodoDto modificaMetodo(UUID id, NuovoMetodo in) {
        MetodoPagamento m = metodi.findById(id).orElseThrow(() -> new NonTrovato("Metodo di pagamento non trovato."));
        boolean contanti = in.contanti() != null ? in.contanti() : m.isContanti();
        // il tipo si cambia (vale dal pagamento successivo: lo storico tiene la sua copia), ma con una cassa aperta
        // un metodo non entra né esce dal cassetto: i contanti attesi della cassa cambierebbero a metà sessione
        if (contanti != m.isContanti() && controlli.orderedStream().anyMatch(ControlloMetodi::cassaAperta))
            throw new Conflitto("Non si può cambiare adesso: c'è una cassa aperta.\nChiudi la cassa: poi potrai spostare «" + m.getNome() + "» da o verso «Nel cassetto».");
        m.modifica(in.nome(), in.daIncassare() != null ? in.daIncassare() : m.isDaIncassare(), contanti, in.attivo() != null ? in.attivo() : m.isAttivo(),
            in.ordine() != null ? in.ordine() : m.getOrdine());
        if (in.riscontro() != null) m.riscontro(in.riscontro());
        metodi.saveAndFlush(m);
        // la copia nei pagamenti e nelle uscite già fatti non cambia: un documento passato mostra il nome di allora
        return m.dto(blocchiEliminazione().get(id));
    }

    /** Tutti i metodi, nell'ordine voluto (una chiamata sola, in una transazione): servono gli id di tutti, ognuno una volta. */
    @Transactional
    List<MetodoDto> ordinaMetodi(Ordine in) {
        if (in == null || in.ids() == null || in.ids().isEmpty()) throw new IllegalArgumentException("Nessun metodo da ordinare.");
        if (Set.copyOf(in.ids()).size() != in.ids().size()) throw new IllegalArgumentException("Un metodo compare due volte: ricarica la pagina e riprova.");
        Map<UUID, MetodoPagamento> tutti = metodi.findAll().stream().collect(Collectors.toMap(MetodoPagamento::getId, x -> x));
        if (!tutti.keySet().equals(Set.copyOf(in.ids()))) throw new IllegalArgumentException("L'elenco dei metodi è cambiato: ricarica la pagina.");
        for (int i = 0; i < in.ids().size(); i++) tutti.get(in.ids().get(i)).ordina(i + 1);
        metodi.flush();
        return metodi(true);
    }

    /**
     * Elimina un metodo. Anche se è stato usato: i pagamenti e le uscite già fatti ne conservano una copia. Non si elimina
     * il borsellino, né un metodo con qualcosa ancora aperto (pagamenti da incassare, una cassa non ancora chiusa).
     */
    @Transactional
    void eliminaMetodo(UUID id) {
        MetodoPagamento m = metodi.bloccato(id).orElseThrow(() -> new NonTrovato("Metodo di pagamento non trovato."));
        String blocco = blocchiEliminazione().get(id);
        if (blocco != null) throw new Conflitto(blocco);
        metodi.delete(m);
        metodi.flush();
    }

    /** Per ogni metodo che oggi non si può eliminare: il motivo, che dice cosa fare. */
    private Map<UUID, String> blocchiEliminazione() {
        Map<UUID, Long> daIncassare = new HashMap<>();
        pagamenti.daIncassarePerMetodo().forEach(r -> daIncassare.put((UUID) r[0], (Long) r[1]));
        Map<UUID, String> inCassa = new HashMap<>();
        controlli.orderedStream().forEach(c -> c.metodiInCassaNonChiusa().forEach(inCassa::putIfAbsent));
        Map<UUID, String> blocchi = new HashMap<>();
        for (MetodoPagamento m : metodi.findAll()) {
            String nome = "«" + m.getNome() + "»";
            if (m.isBorsellino())
                blocchi.put(m.getId(), "Non si può eliminare: il borsellino è il credito in euro delle persone.\nPuoi spegnerlo: non verrà più proposto per i nuovi pagamenti.");
            else if (daIncassare.containsKey(m.getId())) {
                long n = daIncassare.get(m.getId());
                blocchi.put(m.getId(), "Non si può eliminare: " + nome + " ha ancora " + n + (n == 1 ? " pagamento" : " pagamenti") + " da incassare.\n"
                    + "Puoi spegnerlo: " + (n == 1 ? "quel pagamento resta da incassare" : "quei pagamenti restano da incassare") + " come prima, ma il metodo non verrà più proposto per i nuovi pagamenti.");
            } else if (inCassa.containsKey(m.getId()))
                blocchi.put(m.getId(), "Non si può eliminare: " + nome + " è in una cassa non ancora chiusa («" + inCassa.get(m.getId()) + "»).\nChiudi la cassa: poi potrai eliminarlo.");
        }
        return blocchi;
    }

    private static String chiaveMetodo(UUID id, String nome) {
        return id != null ? id.toString() : "eliminato:" + nome.toLowerCase();
    }

    // ── Aiuti ───────────────────────────────────────────────────────────────

    /** Il motivo scelto da chi annulla, controllato. */
    private MotiviAnnullamento.Copia scelta(MotiviAnnullamento.Ambito ambito, Annullo in) {
        if (in == null) return motivi.scelto(ambito, null, null, true);
        return motivi.scelto(ambito, in.motivoId(), in.testo(), true);
    }

    /** Dice agli altri moduli se gli addebiti di quel riferimento sono tutti pagati, e da quando. */
    private void pubblicaSaldato(Origine origine, UUID riferimentoId) {
        var suoi = addebiti.findByOrigineAndRiferimentoId(origine, riferimentoId).stream().filter(a -> a.attivo() && !a.credito()).toList();
        if (suoi.isEmpty()) {
            eventi.publishEvent(new Saldato(origine, riferimentoId, null));
            return;
        }
        var pag = pagamenti.diAddebiti(suoi.stream().map(Addebito::getId).toList()).stream().filter(Pagamento::attivo).toList();
        Map<UUID, BigDecimal> pagato = new HashMap<>();
        pag.forEach(p -> p.getVoci().forEach(v -> pagato.merge(v.getAddebitoId(), v.getImporto(), BigDecimal::add)));
        boolean tutto = suoi.stream().allMatch(a -> pagato.getOrDefault(a.getId(), ZERO).compareTo(a.getImporto()) >= 0);
        LocalDate il = tutto ? pag.stream().map(Pagamento::getData).max(Comparator.naturalOrder()).orElse(null) : null;
        eventi.publishEvent(new Saldato(origine, riferimentoId, il));
    }
}
