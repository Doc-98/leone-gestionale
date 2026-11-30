package it.leonexiii.gestionale.ricevute;

import it.leonexiii.gestionale.annullamenti.MotiviAnnullamento;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.notifiche.Posta;
import it.leonexiii.gestionale.pagamenti.Pagamenti;
import it.leonexiii.gestionale.societa.Societa;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Le ricevute dei pagamenti: numerazione, emissione, annullo, PDF ed email; e le loro impostazioni. */
@Service
class RicevuteService {

    static final DateTimeFormatter DATA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    record ImpostazioniDto(String intestata, boolean codiciFiscali, boolean bollo, BigDecimal bolloSoglia, BigDecimal bolloImporto, String dicitura,
                           boolean firma, String dopo, boolean email, String famiglia) {}

    /**
     * Una serie con il suo periodo in corso: quante ricevute ha e quale sarà la prossima. «richiesta»: è l'ultima serie di
     * ricevute accesa, serve al sistema e non si spegne né si elimina. «eliminabile» e «motivoBlocco» (se no, perché: cosa
     * fare, su due righe) li ha solo chi gestisce le impostazioni, gli altri li ricevono vuoti.
     */
    record SerieDto(UUID id, String nome, Serie.Tipo tipo, boolean attiva, String formato, int cifre, Serie.Riparte riparte, Integer prossimoNumero,
                    String periodo, long emesse, String prossima, boolean richiesta, Boolean eliminabile, String motivoBlocco) {}

    /** L'ordine voluto delle serie: gli id di tutte, uno per uno. */
    record Ordine(List<UUID> ids) {}

    record ModificaSerie(String nome, Boolean attiva, String formato, Integer cifre, Serie.Riparte riparte, Integer prossimoNumero) {}

    record NuovaSerie(String nome, Serie.Tipo tipo) {}

    /** La pagina delle impostazioni: le scelte, le serie e cosa manca ai dati della società per l'intestazione. */
    record Pagina(ImpostazioniDto impostazioni, List<SerieDto> serie, List<String> mancaIntestazione) {}

    /** modo: FAMIGLIA (una ricevuta) o PERSONA (una per beneficiario); vuoto = come nelle impostazioni. */
    record Emetti(UUID pagamentoId, String modo, UUID serieId) {}

    /** La voce scelta e, con «Altro», il testo; «motivo» è il corpo vecchio (solo il testo libero: diventa «Altro»). */
    record Annullo(UUID motivoId, String testo, String motivo, Boolean rifai) {}

    record Invio(String email) {}

    record RicevutaDto(UUID id, String numero, UUID serieId, String serie, Serie.Tipo tipo, LocalDate data, UUID pagamentoId, Ricevuta.Soggetto intestatario,
                       List<Ricevuta.Soggetto> beneficiari, List<Ricevuta.Riga> righe, BigDecimal totale, String metodi, BigDecimal bollo,
                       String dicitura, Instant creataIl, Instant annullataIl, String motivoAnnullamento, UUID sostituitaDa, String sostituitaDaNumero,
                       Instant stampataIl, Instant inviataIl, String inviataA, String annullatoDa, String motivoVoce, String motivoTesto,
                       boolean annulloAutomatico) {}

    private final SerieRepository serie;
    private final ImpostazioniRepository impostazioni;
    private final RicevutaRepository ricevute;
    private final Pagamenti pagamenti;
    private final MotiviAnnullamento motivi;
    private final Persone persone;
    private final Societa societa;
    private final Posta posta;
    private final Clock orologio;

    RicevuteService(SerieRepository serie, ImpostazioniRepository impostazioni, RicevutaRepository ricevute, Pagamenti pagamenti, Persone persone,
                    Societa societa, Posta posta, Clock orologio, MotiviAnnullamento motivi) {
        this.motivi = motivi;
        this.serie = serie;
        this.impostazioni = impostazioni;
        this.ricevute = ricevute;
        this.pagamenti = pagamenti;
        this.persone = persone;
        this.societa = societa;
        this.posta = posta;
        this.orologio = orologio;
    }

    // ── Impostazioni ────────────────────────────────────────────────────────

    private Impostazioni imp() {
        return impostazioni.findById((short) 1).orElseThrow();
    }

    /** La pagina; «conBlocchi»: chi gestisce le impostazioni riceve anche se ogni serie si può eliminare (e, se no, perché). */
    @Transactional(readOnly = true)
    Pagina pagina(boolean conBlocchi) {
        return new Pagina(dto(imp()), elencoSerie(conBlocchi), mancaIntestazione());
    }

    private List<SerieDto> elencoSerie(boolean conBlocchi) {
        LocalDate oggi = LocalDate.now(orologio);
        List<Serie> tutte = serie.findAllByOrderByOrdineAscNomeAsc();
        return tutte.stream().map(s -> dto(s, oggi, tutte, conBlocchi)).toList();
    }

    @Transactional
    ImpostazioniDto modifica(ImpostazioniDto in) {
        Impostazioni i = imp();
        i.modifica(in);
        return dto(i);
    }

    @Transactional
    SerieDto modificaSerie(UUID id, ModificaSerie in) {
        impostazioni.bloccata();
        Serie s = serie.bloccata(id).orElseThrow(() -> new NonTrovato("Serie non trovata."));
        LocalDate oggi = LocalDate.now(orologio);
        boolean accesa = !Boolean.FALSE.equals(in.attiva());
        if (s.isAttiva() && !accesa && richiesta(s, serie.findAll()))
            throw new Conflitto("Non si può spegnere: «" + s.getNome() + "» è l'ultima serie di ricevute accesa.\nAccendine prima un'altra: senza una serie accesa non si possono fare ricevute.");
        s.modifica(in.nome(), accesa, in.formato(), in.cifre() == null ? 4 : in.cifre(), in.riparte());
        // il numero di partenza si sceglie solo finché il periodo non ha ricevute: dopo, la numerazione continua da sé
        if (!Objects.equals(in.prossimoNumero(), s.getProssimoNumero())) {
            if (ricevute.countBySerieIdAndPeriodo(s.getId(), periodo(s, oggi)) > 0)
                throw new Conflitto("Il numero di partenza non si cambia: in questo periodo ci sono già ricevute.");
            s.prossimoNumero(in.prossimoNumero());
        }
        serie.flush();
        return dto(s, oggi, serie.findAll(), true);
    }

    @Transactional
    SerieDto creaSerie(NuovaSerie in) {
        if (in.tipo() == null) throw new IllegalArgumentException("Scegli se è una serie di ricevute o di fatture.");
        int ordine = serie.findAll().stream().mapToInt(Serie::getOrdine).max().orElse(0) + 1;
        Serie s = new Serie(in.tipo(), (short) ordine);
        s.modifica(in.nome(), false, in.tipo() == Serie.Tipo.FATTURA ? "F{anno}/{numero}" : "{stagione}-{numero}", 4,
            in.tipo() == Serie.Tipo.FATTURA ? Serie.Riparte.ANNO : Serie.Riparte.STAGIONE);
        serie.saveAndFlush(s);
        return dto(s, LocalDate.now(orologio), serie.findAll(), true);
    }

    /** Tutte le serie, nell'ordine voluto (una chiamata sola, in una transazione): servono gli id di tutte, ognuno una volta. */
    @Transactional
    List<SerieDto> ordinaSerie(Ordine in) {
        if (in == null || in.ids() == null || in.ids().isEmpty()) throw new IllegalArgumentException("Nessuna serie da ordinare.");
        if (Set.copyOf(in.ids()).size() != in.ids().size()) throw new IllegalArgumentException("Una serie compare due volte: ricarica la pagina e riprova.");
        Map<UUID, Serie> tutte = serie.findAll().stream().collect(Collectors.toMap(Serie::getId, x -> x));
        if (!tutte.keySet().equals(Set.copyOf(in.ids()))) throw new IllegalArgumentException("L'elenco delle serie è cambiato: ricarica la pagina.");
        for (int i = 0; i < in.ids().size(); i++) tutte.get(in.ids().get(i)).ordina(i + 1);
        serie.flush();
        return elencoSerie(true);
    }

    /**
     * Elimina una serie, solo se non ha mai emesso una ricevuta (anche annullata: il numero resta usato) e se non è l'ultima
     * serie di ricevute accesa. Una serie che ha emesso si spegne: le ricevute restano con il loro numero.
     */
    @Transactional
    void eliminaSerie(UUID id) {
        impostazioni.bloccata();
        Serie s = serie.bloccata(id).orElseThrow(() -> new NonTrovato("Serie non trovata."));
        String blocco = blocco(s, serie.findAll());
        if (blocco != null) throw new Conflitto(blocco);
        serie.delete(s);
        serie.flush();
    }

    /**
     * Una serie è «richiesta» se è l'ultima accesa tra quelle di ricevute: senza, il pagamento non può fare ricevute
     * (la serie di base è la prima accesa di tipo RICEVUTA). Le serie di fatture non sono mai richieste: si scelgono a mano.
     */
    private static boolean richiesta(Serie s, List<Serie> tutte) {
        return s.isAttiva() && s.getTipo() == Serie.Tipo.RICEVUTA
            && tutte.stream().noneMatch(x -> !x.getId().equals(s.getId()) && x.isAttiva() && x.getTipo() == Serie.Tipo.RICEVUTA);
    }

    /** Perché la serie non si elimina adesso (due righe: cosa è successo, cosa fare), o null se si può. */
    private String blocco(Serie s, List<Serie> tutte) {
        if (richiesta(s, tutte))
            return "Non si può eliminare: «" + s.getNome() + "» è l'ultima serie di ricevute accesa.\nPer eliminarla accendine prima un'altra: senza una serie accesa non si possono fare ricevute.";
        long emesse = ricevute.countBySerieId(s.getId());
        if (emesse == 0) return null;
        boolean fatture = s.getTipo() == Serie.Tipo.FATTURA;
        String cosa = fatture ? (emesse == 1 ? "fattura" : "fatture") : (emesse == 1 ? "ricevuta" : "ricevute");
        String loro = fatture ? "le fatture restano" : "le ricevute restano";
        return "Non si può eliminare: la serie «" + s.getNome() + "» ha emesso " + emesse + " " + cosa + ".\n"
            + (s.isAttiva() ? "Puoi spegnerla: " + loro + " con il loro numero, ma la serie non verrà più usata per le nuove."
                : "È già spenta: " + loro + " con il loro numero e la serie non viene più usata per le nuove.");
    }

    /** Cosa manca ai dati della società perché l'intestazione sia completa. */
    private List<String> mancaIntestazione() {
        Societa.Dati d = societa.dati();
        List<String> manca = new ArrayList<>();
        if (vuoto(d.ragioneSociale()) && vuoto(d.nome())) manca.add("ragione sociale");
        if (vuoto(d.partitaIva()) && vuoto(d.codiceFiscale())) manca.add("partita IVA o codice fiscale");
        if (vuoto(d.indirizzo())) manca.add("indirizzo");
        return manca;
    }

    // ── Numerazione ─────────────────────────────────────────────────────────

    /** Il periodo in cui il numero è unico: la stagione (o l'anno, fuori stagione), l'anno, o sempre lo stesso. */
    String periodo(Serie s, LocalDate data) {
        return switch (s.getRiparte()) {
            case STAGIONE -> societa.stagioneIl(data).map(Societa.Stagione::nome).orElse(String.valueOf(data.getYear()));
            case ANNO -> String.valueOf(data.getYear());
            case MAI -> "";
        };
    }

    static String testo(Serie s, String stagione, LocalDate data, int numero) {
        return s.getFormato().replace("{stagione}", stagione).replace("{anno}", String.valueOf(data.getYear()))
            .replace("{numero}", String.format("%0" + s.getCifre() + "d", numero));
    }

    private int prossimo(Serie s, String periodo) {
        int ultimo = ricevute.ultimoNumero(s.getId(), periodo);
        return ultimo == 0 && s.getProssimoNumero() != null ? s.getProssimoNumero() : ultimo + 1;
    }

    private String stagioneDi(LocalDate data) {
        return societa.stagioneIl(data).map(Societa.Stagione::nome).orElse(String.valueOf(data.getYear()));
    }

    // ── Emissione ───────────────────────────────────────────────────────────

    /**
     * Le ricevute di un pagamento: se ce ne sono già (non annullate) restano quelle; altrimenti una per famiglia o una
     * per persona. Intestate a chi frequenta, sono sempre una per persona.
     */
    @Transactional
    List<RicevutaDto> emetti(Emetti in, UUID da) {
        if (in.pagamentoId() == null) throw new IllegalArgumentException("Di quale pagamento?");
        if (in.modo() != null && !Set.of("FAMIGLIA", "PERSONA").contains(in.modo())) throw new IllegalArgumentException("Scegli una ricevuta per famiglia o una per persona.");
        Pagamenti.PerRicevuta p = pagamenti.perRicevuta(in.pagamentoId()).orElseThrow(() -> new NonTrovato("Pagamento non trovato."));
        if (!p.attivo()) throw new Conflitto("Il pagamento è annullato: non si fanno ricevute.");
        List<Ricevuta> gia = ricevute.findByPagamentoIdOrderByNumeroTestoAsc(p.id()).stream().filter(Ricevuta::attiva).toList();
        if (!gia.isEmpty()) return dto(gia);

        Serie s = serieDaUsare(in.serieId());
        Impostazioni i = imp();
        String modo = in.modo() != null ? in.modo() : "PERSONA".equals(i.getFamiglia()) ? "PERSONA" : "FAMIGLIA";
        Map<UUID, List<Pagamenti.VoceRicevuta>> perPersona = new LinkedHashMap<>();
        p.voci().forEach(v -> perPersona.computeIfAbsent(v.personaId(), k -> new ArrayList<>()).add(v));
        boolean separa = perPersona.size() > 1 && ("PERSONA".equals(modo) || "BENEFICIARIO".equals(i.getIntestata()));
        List<List<Pagamenti.VoceRicevuta>> gruppi = separa ? new ArrayList<>(perPersona.values()) : List.of(p.voci());
        List<Ricevuta> fatte = new ArrayList<>();
        for (var gruppo : gruppi) fatte.add(crea(s, p, gruppo, i, da));
        return dto(fatte);
    }

    private Serie serieDaUsare(UUID id) {
        Serie s = id != null ? serie.bloccata(id).orElseThrow(() -> new NonTrovato("Serie non trovata."))
            : serie.findAllByOrderByOrdineAscNomeAsc().stream().filter(x -> x.isAttiva() && x.getTipo() == Serie.Tipo.RICEVUTA).findFirst()
                .flatMap(x -> serie.bloccata(x.getId()))
                .orElseThrow(() -> new Conflitto("Non c'è una serie di ricevute accesa: accendila nelle impostazioni delle ricevute."));
        if (!s.isAttiva()) throw new Conflitto("La serie «" + s.getNome() + "» è spenta.");
        return s;
    }

    private Ricevuta crea(Serie s, Pagamenti.PerRicevuta p, List<Pagamenti.VoceRicevuta> voci, Impostazioni i, UUID da) {
        List<UUID> idBeneficiari = voci.stream().map(Pagamenti.VoceRicevuta::personaId).distinct().toList();
        Map<UUID, Ricevuta.Soggetto> soggetti = soggetti(Stream.concat(idBeneficiari.stream(), Stream.of(p.paganteId())).collect(Collectors.toSet()),
            i.isCodiciFiscali());
        List<Ricevuta.Soggetto> beneficiari = idBeneficiari.stream().map(soggetti::get).toList();
        Ricevuta.Soggetto intestatario = "BENEFICIARIO".equals(i.getIntestata()) && beneficiari.size() == 1 ? beneficiari.getFirst() : soggetti.get(p.paganteId());
        List<Ricevuta.Riga> righe = voci.stream()
            .map(v -> new Ricevuta.Riga(v.addebitoId(), v.personaId(), v.descrizione(), soggetti.get(v.personaId()).nomeCompleto(), v.importo())).toList();
        BigDecimal totale = righe.stream().map(Ricevuta.Riga::importo).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal bollo = i.isBollo() && totale.compareTo(i.getBolloSoglia()) > 0 ? i.getBolloImporto() : null;
        String dicitura = i.getDicitura() == null ? null : i.getDicitura()
            .replace("{beneficiario}", beneficiari.stream().map(Ricevuta.Soggetto::nomeCompleto).collect(Collectors.joining(" e ")))
            .replace("{nascita}", beneficiari.stream().map(Ricevuta.Soggetto::dataNascita).filter(Objects::nonNull).map(DATA::format).collect(Collectors.joining(" e ")));

        String periodo = periodo(s, p.data());
        int numero = prossimo(s, periodo);
        Ricevuta r = new Ricevuta(s, periodo, numero, testo(s, stagioneDi(p.data()), p.data(), numero), p.id(), p.data(), intestatario, beneficiari, righe,
            String.join(", ", p.metodi()), bollo, dicitura, da, orologio.instant());
        return ricevute.saveAndFlush(r);
    }

    private Map<UUID, Ricevuta.Soggetto> soggetti(Collection<UUID> ids, boolean conCodiceFiscale) {
        Map<UUID, Ricevuta.Soggetto> out = new LinkedHashMap<>();
        for (UUID id : ids) {
            Persone.Anagrafica a = persone.anagrafica(id);
            String indirizzo = Stream.of(a.indirizzo(), Stream.of(a.cap(), a.citta(), vuoto(a.provincia()) ? null : "(" + a.provincia() + ")")
                    .filter(x -> !vuoto(x)).collect(Collectors.joining(" ")))
                .filter(x -> !vuoto(x)).collect(Collectors.joining(" · "));
            out.put(id, new Ricevuta.Soggetto(id, a.nome(), a.cognome(), conCodiceFiscale && !vuoto(a.codiceFiscale()) ? a.codiceFiscale() : null,
                indirizzo.isEmpty() ? null : indirizzo, a.dataNascita(), vuoto(a.email()) ? null : a.email()));
        }
        return out;
    }

    // ── Annullo ─────────────────────────────────────────────────────────────

    /** Il numero della ricevuta che ha sostituito questa (annullata e rifatta), o null. */
    private String numeroSostitutiva(Ricevuta r) {
        return r.getSostituitaDa() == null ? null : ricevute.findById(r.getSostituitaDa()).map(Ricevuta::getNumeroTesto).orElse(null);
    }

    /** Annulla una ricevuta (il numero resta usato); con «rifai» ne fa una nuova per le stesse righe, con i dati di adesso. */
    @Transactional
    List<RicevutaDto> annulla(UUID id, Annullo in, UUID da) {
        MotiviAnnullamento.Copia motivo = in == null ? motivi.scelto(MotiviAnnullamento.Ambito.RICEVUTA, null, null, true)
            : in.motivoId() == null && !vuoto(in.motivo()) ? motivi.daTestoLibero(MotiviAnnullamento.Ambito.RICEVUTA, in.motivo()) // passaggio: togliere con F2
            : motivi.scelto(MotiviAnnullamento.Ambito.RICEVUTA, in.motivoId(), in.testo(), true);
        Ricevuta r = ricevute.findById(id).orElseThrow(() -> new NonTrovato("Ricevuta non trovata."));
        r.annulla(motivo, false, da, orologio.instant());
        if (!Boolean.TRUE.equals(in.rifai())) return List.of();
        Pagamenti.PerRicevuta p = pagamenti.perRicevuta(r.getPagamentoId()).orElseThrow();
        if (!p.attivo()) throw new Conflitto("Il pagamento è annullato: la ricevuta non si rifà.");
        Set<UUID> suoi = r.getRighe().stream().map(Ricevuta.Riga::addebitoId).collect(Collectors.toSet());
        Serie s = serie.bloccata(r.getSerieId()).orElseThrow();
        if (!s.isAttiva()) throw new Conflitto("La serie «" + s.getNome() + "» è spenta: accendila per rifare la ricevuta.");
        Ricevuta nuova = crea(s, p, p.voci().stream().filter(v -> suoi.contains(v.addebitoId())).toList(), imp(), da);
        r.sostituitaDa(nuova.getId());
        return dto(List.of(nuova));
    }

    /** Annullato il pagamento, si annullano le sue ricevute: automatiche, voce «Pagamento annullato», come testo il motivo del pagamento. */
    @EventListener
    void pagamentoAnnullato(Pagamenti.PagamentoAnnullato e) {
        var causa = new MotiviAnnullamento.Copia(null, "Pagamento annullato", e.testo() != null ? e.testo() : e.voce());
        ricevute.findByPagamentoIdOrderByNumeroTestoAsc(e.pagamentoId()).stream().filter(Ricevuta::attiva)
            .forEach(r -> r.annulla(causa, true, e.da(), orologio.instant()));
    }

    // ── Consegna ────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    byte[] pdf(UUID id) {
        Ricevuta r = ricevute.findById(id).orElseThrow(() -> new NonTrovato("Ricevuta non trovata."));
        Serie s = serie.findById(r.getSerieId()).orElseThrow();
        return PdfRicevuta.crea(r, s.getTipo(), societa.dati(), imp().isFirma(), numeroSostitutiva(r));
    }

    @Transactional
    RicevutaDto stampata(UUID id) {
        Ricevuta r = ricevute.findById(id).orElseThrow(() -> new NonTrovato("Ricevuta non trovata."));
        r.stampata(orologio.instant());
        return dto(List.of(r)).getFirst();
    }

    /** Manda il PDF per email (di base a chi è intestata). */
    @Transactional
    Map<String, Object> invia(UUID id, Invio in, UUID da) {
        Ricevuta r = ricevute.findById(id).orElseThrow(() -> new NonTrovato("Ricevuta non trovata."));
        if (!r.attiva()) throw new Conflitto("La ricevuta è annullata.");
        String a = in != null && !vuoto(in.email()) ? in.email().strip() : r.getIntestatario().email();
        if (a != null && (a.length() > 320 || !a.contains("@"))) throw new IllegalArgumentException("L'indirizzo email non è valido.");
        Serie s = serie.findById(r.getSerieId()).orElseThrow();
        String chi = s.getTipo() == Serie.Tipo.FATTURA ? "Fattura" : "Ricevuta";
        String nomeSocieta = societa.nome();
        Posta.Esito esito = posta.invia(r.getIntestatario().id(), a, chi + " n. " + r.getNumeroTesto() + " · " + nomeSocieta,
            "Buongiorno,\n\nin allegato la " + chi.toLowerCase() + " n. " + r.getNumeroTesto() + " del " + DATA.format(r.getData()) + " ("
                + PdfRicevuta.euro(r.getTotale()) + ").\n\nGrazie,\n" + nomeSocieta, da,
            new Posta.Allegato(chi.toLowerCase() + "-" + r.getNumeroTesto().replaceAll("[^A-Za-z0-9-]", "-") + ".pdf", "application/pdf",
                PdfRicevuta.crea(r, s.getTipo(), societa.dati(), imp().isFirma(), numeroSostitutiva(r))));
        if (esito.stato() == Posta.Stato.INVIATA) r.inviata(a, orologio.instant());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("stato", esito.stato());
        out.put("errore", esito.errore());
        out.put("ricevuta", dto(List.of(r)).getFirst());
        return out;
    }

    // ── Elenchi ─────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    List<RicevutaDto> diPagamento(UUID pagamentoId) {
        return dto(ricevute.findByPagamentoIdOrderByNumeroTestoAsc(pagamentoId));
    }

    @Transactional(readOnly = true)
    List<RicevutaDto> diPersona(UUID personaId) {
        return dto(ricevute.diPersona(personaId, "[{\"id\":\"" + personaId + "\"}]", 200));
    }

    // ── Conversioni ─────────────────────────────────────────────────────────

    private List<RicevutaDto> dto(List<Ricevuta> rr) {
        Map<UUID, Serie> perId = serie.findAll().stream().collect(Collectors.toMap(Serie::getId, x -> x));
        Map<UUID, String> numeri = ricevute.findAllById(rr.stream().map(Ricevuta::getSostituitaDa).filter(Objects::nonNull).toList()).stream()
            .collect(Collectors.toMap(Ricevuta::getId, Ricevuta::getNumeroTesto));
        Map<UUID, String> chi = persone.nomiCompleti(rr.stream().map(Ricevuta::getAnnullataDa).filter(Objects::nonNull).collect(Collectors.toSet()));
        return rr.stream().map(r -> {
            Serie s = perId.get(r.getSerieId());
            return new RicevutaDto(r.getId(), r.getNumeroTesto(), s.getId(), s.getNome(), s.getTipo(), r.getData(), r.getPagamentoId(), r.getIntestatario(),
                r.getBeneficiari(), r.getRighe(), r.getTotale(), r.getMetodi(), r.getBollo(), r.getDicitura(), r.getCreataIl(), r.getAnnullataIl(), r.getMotivoAnnullamento(),
                r.getSostituitaDa(), numeri.get(r.getSostituitaDa()), r.getStampataIl(), r.getInviataIl(), r.getInviataA(),
                r.getAnnullataDa() == null ? null : chi.get(r.getAnnullataDa()), r.getMotivoVoce(), r.getMotivoAnnullamento(), r.isAnnulloAutomatico());
        }).toList();
    }

    private static ImpostazioniDto dto(Impostazioni i) {
        return new ImpostazioniDto(i.getIntestata(), i.isCodiciFiscali(), i.isBollo(), i.getBolloSoglia(), i.getBolloImporto(), i.getDicitura(), i.isFirma(),
            i.getDopo(), i.isEmail(), i.getFamiglia());
    }

    private SerieDto dto(Serie s, LocalDate oggi, List<Serie> tutte, boolean conBlocchi) {
        String periodo = periodo(s, oggi);
        String blocco = conBlocchi ? blocco(s, tutte) : null;
        return new SerieDto(s.getId(), s.getNome(), s.getTipo(), s.isAttiva(), s.getFormato(), s.getCifre(), s.getRiparte(), s.getProssimoNumero(), periodo,
            ricevute.countBySerieIdAndPeriodo(s.getId(), periodo), testo(s, stagioneDi(oggi), oggi, prossimo(s, periodo)), richiesta(s, tutte),
            conBlocchi ? blocco == null : null, blocco);
    }

    private static boolean vuoto(String s) {
        return s == null || s.isBlank();
    }
}
