package it.leonexiii.gestionale.cassa;

import it.leonexiii.gestionale.condiviso.Importi;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.pagamenti.Pagamenti;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * La cassa (ADR 0018, parte 11). Una sessione conta i soldi passati da una cassa dalla chiusura prima fino alla sua:
 * fondo + contanti entrati − contanti restituiti − versamenti e spese + aggiunte = contanti attesi; alla chiusura si
 * scrivono i contati, si vede la differenza e si dice quanto si lascia per la volta dopo (il resto va in cassaforte).
 * I pagamenti fatti a cassa chiusa finiscono nella sessione dopo. Con la chiusura per turno chi entra apre la cassa;
 * altrimenti (e senza un fondo da contare) la sessione si apre da sola.
 *
 * <p>I controlli, come si usa nel settore: con la conta alla cieca gli attesi di una cassa aperta non si mostrano fino al
 * confronto (che tiene il primo conteggio); oltre la differenza tollerata la nota è obbligatoria e la chiusura può
 * restare «da controllare» finché un responsabile non la segna; i metodi da riscontrare si confrontano con lo scontrino
 * del POS; una cassa aperta da troppe ore fa scattare un avviso.
 */
@Service
public class CassaService {

    static final ZoneId FUSO = ZoneId.of("Europe/Rome");
    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2);
    private static final DateTimeFormatter QUANDO = DateTimeFormatter.ofPattern("dd/MM/yyyy 'alle' HH:mm").withZone(FUSO);

    /**
     * «eliminabile» e «motivoBlocco» (se no, perché: cosa fare, su due righe) li ha solo chi gestisce le impostazioni, e così
     * «sessioni» (le chiusure nello storico, che restano con il nome della cassa se la si elimina).
     */
    public record CassaDto(UUID id, String nome, boolean attiva, boolean principale, int ordine, Boolean eliminabile, String motivoBlocco, Long sessioni) {}

    /** L'ordine voluto delle casse: gli id di tutte, uno per uno. */
    record Ordine(List<UUID> ids) {}

    /** Le scelte della cassa; quelle dalla «cieca» in poi, se vuote in una modifica, restano come sono. */
    public record ImpostazioniDto(String casse, String fondo, BigDecimal importoFondo, String chiusura, Boolean cieca, BigDecimal tolleranza,
                                  String controllo, Boolean spese, Boolean banca, Integer oreAvviso) {}

    record NuovaCassa(String nome) {}

    record ModificaCassa(String nome, Boolean attiva, Boolean principale, Integer ordine) {}

    /**
     * Un'entrata o uscita in contanti della sessione; «aCassaChiusa»: registrata prima che la cassa fosse aperta;
     * «annullatoDopo»: annullata dopo la chiusura, con i contanti restituiti (anche nella sessione riaperta e nella chiusura richiusa), oppure,
     * nell'elenco di una chiusura fatta, annullata dopo quella chiusura, che però la conta com'era;
     * «pagamentoId»: per un'uscita, il pagamento annullato di cui restituisce i contanti (ADR 0031).
     */
    record VoceContanti(UUID id, String tipo, Instant istante, String metodo, BigDecimal importo, String chi, String descrizione, String operatore,
                        boolean aCassaChiusa, boolean annullatoDopo, UUID pagamentoId) {}

    record MovimentoDto(UUID id, String tipo, BigDecimal importo, String descrizione, String registratoDa, Instant registratoIl, boolean annullato) {}

    /** I conti; con la conta alla cieca, finché la cassa è aperta, entrati, usciti, attesi e totali per metodo restano vuoti. */
    record Conti(BigDecimal fondo, BigDecimal entrati, BigDecimal usciti, BigDecimal versamenti, BigDecimal spese, BigDecimal aggiunte, BigDecimal attesi,
                 List<Sessione.TotaleMetodo> perMetodo, int pagamenti, int quanteEntrate, int quanteUscite) {}

    /**
     * Una sessione (aperta, chiusa, o quella che si aprirebbe adesso: id vuoto). «contanti» e «movimenti» ci sono solo
     * nel dettaglio; «nascosti»: conta alla cieca, gli importi si vedono al confronto.
     */
    record SessioneDto(UUID id, UUID cassaId, String cassa, Instant dal, Instant apertaIl, String apertaDa, boolean esplicita, BigDecimal fondo,
                       BigDecimal fondoAtteso, Instant chiusaIl, String chiusaDa, BigDecimal attesi, BigDecimal contati, BigDecimal differenza,
                       BigDecimal lasciato, BigDecimal versato, String note, Conti conti, List<VoceContanti> contanti, List<MovimentoDto> movimenti,
                       boolean nascosti, BigDecimal primoConteggio, List<Sessione.Riscontro> riscontri, boolean daControllare, Instant controllataIl,
                       String controllataDa, String notaControllo, BigDecimal perCassaforte, boolean inBanca) {}

    /** Una cassa adesso: la sessione in corso (o quella che si aprirebbe), l'ultima chiusura, il fondo da cui si parte. */
    record StatoCassa(CassaDto cassa, boolean aperta, boolean apertaDaTroppo, SessioneDto corrente, SessioneDto ultimaChiusa, BigDecimal fondoProposto) {}

    record MetodoBreve(UUID id, String nome) {}

    record Avviso(UUID cassaId, String cassa, Instant apertaIl, String apertaDa) {}

    /** Per il menù e la panoramica: chiusure da controllare, casse aperte da troppo, contanti in cassaforte (se si tiene il conto). */
    record Avvisi(long daControllare, List<Avviso> aperteDaTroppo, BigDecimal inCassaforte) {}

    record Pagina(ImpostazioniDto impostazioni, List<CassaDto> casse, List<StatoCassa> stati, List<MetodoBreve> daRiscontrare, Avvisi avvisi) {}

    record Apertura(BigDecimal fondo) {}

    record RiscontroIn(UUID metodoId, BigDecimal importo) {}

    record Confronto(BigDecimal contati, List<RiscontroIn> riscontri) {}

    /** Il confronto con gli attesi (prima di chiudere): la sessione con i conti in chiaro, la differenza e i riscontri. */
    record EsitoConfronto(SessioneDto sessione, BigDecimal contati, BigDecimal differenza, boolean oltre, BigDecimal primoConteggio,
                          List<Sessione.Riscontro> riscontri, boolean notaObbligatoria, boolean daControllare) {}

    /** «attesiVisti»: i contanti attesi che si avevano davanti; se nel frattempo sono cambiati, non si chiude. */
    record Chiusura(BigDecimal contati, BigDecimal lasciato, String note, BigDecimal attesiVisti, List<RiscontroIn> riscontri) {}

    /** Con {@code forza} un versamento o una spesa oltre i contanti attesi si registra lo stesso (ADR 0035). */
    record NuovoMovimento(String tipo, BigDecimal importo, String descrizione, Boolean forza) {}

    record Motivo(String motivo) {}

    record Controllo(String nota) {}

    private final CassaRepository casse;
    private final ImpostazioniCassaRepository impostazioni;
    private final SessioneRepository sessioni;
    private final MovimentoCassaRepository movimenti;
    private final Pagamenti pagamenti;
    private final Persone persone;
    private final it.leonexiii.gestionale.societa.Societa societa;
    private final Clock orologio;

    CassaService(CassaRepository casse, ImpostazioniCassaRepository impostazioni, SessioneRepository sessioni, MovimentoCassaRepository movimenti,
                 Pagamenti pagamenti, Persone persone, it.leonexiii.gestionale.societa.Societa societa, Clock orologio) {
        this.casse = casse;
        this.impostazioni = impostazioni;
        this.sessioni = sessioni;
        this.movimenti = movimenti;
        this.pagamenti = pagamenti;
        this.persone = persone;
        this.societa = societa;
        this.orologio = orologio;
    }

    // ── Pagina e impostazioni ───────────────────────────────────────────────

    /** La pagina; «conBlocchi»: chi gestisce le impostazioni riceve anche se ogni cassa si può eliminare (e, se no, perché). */
    @Transactional(readOnly = true)
    Pagina pagina(boolean conBlocchi) {
        ImpostazioniCassa imp = imp();
        List<Cassa> tutte = casse.findAllByOrderByOrdineAscNomeAsc();
        List<StatoCassa> stati = tutte.stream().filter(c -> c.isAttiva() && (imp.perPostazione() || c.isPrincipale())).map(c -> stato(c, imp)).toList();
        List<MetodoBreve> riscontrare = pagamenti.elencoMetodi().stream().filter(m -> m.attivo() && m.riscontro()).map(m -> new MetodoBreve(m.id(), m.nome())).toList();
        return new Pagina(imp.dto(), tutte.stream().map(c -> conBlocchi ? conBlocco(c, imp) : c.dto()).toList(), stati, riscontrare, avvisi(imp));
    }

    @Transactional(readOnly = true)
    Avvisi avvisi() {
        return avvisi(imp());
    }

    @Transactional
    ImpostazioniDto modifica(ImpostazioniDto in) {
        ImpostazioniCassa imp = imp();
        boolean cambiaCasse = !Objects.equals(in.casse(), imp.dto().casse());
        if (cambiaCasse && sessioni.existsByChiusaIlIsNull())
            throw new Conflitto("Prima di passare " + ("UNICA".equals(in.casse()) ? "a una cassa sola" : "a una cassa per postazione") + " chiudi le casse aperte.");
        imp.modifica(in, orologio.instant());
        return imp.dto();
    }

    @Transactional
    CassaDto creaCassa(NuovaCassa in) {
        int ordine = casse.findAll().stream().mapToInt(Cassa::getOrdine).max().orElse(0) + 1;
        if (in == null) throw new IllegalArgumentException("Dai un nome alla cassa.");
        controllaNome(in.nome(), null);
        Cassa nuova = casse.saveAndFlush(new Cassa(in.nome(), ordine));
        return nuova.dto(null, 0);
    }

    @Transactional
    CassaDto modificaCassa(UUID id, ModificaCassa in) {
        Cassa c = casse.findById(id).orElseThrow(() -> new NonTrovato("Cassa non trovata."));
        if (in.nome() != null) {
            controllaNome(in.nome(), id);
            c.rinomina(in.nome());
        }
        if (Boolean.TRUE.equals(in.principale()) && !c.isPrincipale()) {
            if (!c.isAttiva() && !Boolean.TRUE.equals(in.attiva())) throw new IllegalArgumentException("Una cassa spenta non può essere la principale.");
            c.accendi(true);
            casse.findByPrincipaleTrue().ifPresent(p -> {
                p.principale(false);
                casse.saveAndFlush(p);
            });
            c.principale(true);
        }
        if (in.attiva() != null && in.attiva() != c.isAttiva()) {
            // la principale non si spegne mai (nemmeno aperta): lo dice accendi(), con il messaggio giusto
            if (!in.attiva() && !c.isPrincipale() && sessioni.findByCassaIdAndChiusaIlIsNull(id).isPresent())
                throw new Conflitto("«" + c.getNome() + "» è aperta: chiudila prima di spegnerla.");
            c.accendi(in.attiva());
        }
        if (in.ordine() != null) c.ordine(in.ordine());
        casse.saveAndFlush(c);
        return conBlocco(c, imp());
    }

    /** Tutte le casse, nell'ordine voluto (una chiamata sola, in una transazione): servono gli id di tutte, ognuno una volta. */
    @Transactional
    List<CassaDto> ordinaCasse(Ordine in) {
        if (in == null || in.ids() == null || in.ids().isEmpty()) throw new IllegalArgumentException("Nessuna cassa da ordinare.");
        if (Set.copyOf(in.ids()).size() != in.ids().size()) throw new IllegalArgumentException("Una cassa compare due volte: ricarica la pagina e riprova.");
        Map<UUID, Cassa> tutte = casse.findAll().stream().collect(Collectors.toMap(Cassa::getId, x -> x));
        if (!tutte.keySet().equals(Set.copyOf(in.ids()))) throw new IllegalArgumentException("L'elenco delle casse è cambiato: ricarica la pagina.");
        for (int i = 0; i < in.ids().size(); i++) tutte.get(in.ids().get(i)).ordine(i + 1);
        casse.flush();
        ImpostazioniCassa imp = imp();
        return casse.findAllByOrderByOrdineAscNomeAsc().stream().map(c -> conBlocco(c, imp)).toList();
    }

    /**
     * Elimina una cassa (ADR 0030): anche se ha sessioni nello storico, che ne tengono il nome; si ferma solo se è la
     * principale o se è in corso (aperta, o con pagamenti e uscite non ancora in una chiusura).
     */
    @Transactional
    void eliminaCassa(UUID id) {
        Cassa c = casse.bloccata(id).orElseThrow(() -> new NonTrovato("Cassa non trovata."));
        String blocco = blocco(c, imp());
        if (blocco != null) throw new Conflitto(blocco);
        sessioni.copiaNomeCassa(c.getId(), c.getNome());
        casse.delete(c);
        casse.flush();
    }

    private CassaDto conBlocco(Cassa c, ImpostazioniCassa imp) {
        return c.dto(blocco(c, imp), sessioni.countByCassaIdAndChiusaIlIsNotNull(c.getId()));
    }

    /**
     * Perché la cassa non si elimina adesso (due righe: cosa è successo, cosa fare), o null se si può. È la principale, è
     * aperta, oppure (con una cassa per postazione) ha pagamenti o uscite non annullati registrati dopo la sua ultima
     * chiusura: soldi che non sono ancora in nessuna chiusura.
     */
    private String blocco(Cassa c, ImpostazioniCassa imp) {
        if (c.isPrincipale())
            return "Non si può eliminare: «" + c.getNome() + "» è la cassa principale.\nPer eliminarla scegli prima un'altra cassa come principale.";
        String storico = "le sessioni chiuse restano nello storico con il suo nome.";
        if (sessioni.findByCassaIdAndChiusaIlIsNull(c.getId()).isPresent())
            return "Non si può eliminare: «" + c.getNome() + "» è aperta.\nChiudila e poi potrai eliminarla: " + storico;
        if (imp.perPostazione()) {
            Pagamenti.RegistratiCassa r = pagamenti.registratiDopo(c.getId(), inizio(c));
            if (r.pagamenti() > 0 || r.uscite() > 0) {
                List<String> parti = new ArrayList<>();
                if (r.pagamenti() > 0) parti.add(numero(r.pagamenti()) + (r.pagamenti() == 1 ? " pagamento" : " pagamenti"));
                if (r.uscite() > 0) parti.add(numero(r.uscite()) + (r.uscite() == 1 ? " uscita" : " uscite"));
                // una cassa spenta non si chiude: prima va riaccesa
                String fare = c.isAttiva() ? "Chiudila e poi potrai eliminarla" : "Riaccendila, chiudila e poi potrai eliminarla";
                return "Non si può eliminare: «" + c.getNome() + "» ha " + String.join(" e ", parti) + " non ancora in una chiusura.\n" + fare + ": " + storico;
            }
        }
        return null;
    }

    private static String numero(long n) {
        return String.format(java.util.Locale.ITALIAN, "%,d", n);
    }

    // ── Aprire, muovere, confrontare, chiudere ──────────────────────────────

    @Transactional
    SessioneDto apri(UUID cassaId, Apertura in, UUID da) {
        ImpostazioniCassa imp = imp();
        Cassa c = cassaUsabile(cassaId, imp);
        sessioni.findByCassaIdAndChiusaIlIsNull(c.getId()).ifPresent(s -> {
            throw new Conflitto("«" + c.getNome() + "» è già aperta" + (s.getApertaDa() != null && s.isEsplicita() ? " (da " + nome(s.getApertaDa()) + ")" : "") + ".");
        });
        BigDecimal proposto = fondoProposto(c, imp);
        BigDecimal fondo = proposto;
        BigDecimal atteso = null;
        if ("CONTATO".equals(imp.getFondo())) {
            if (in == null || in.fondo() == null) throw new IllegalArgumentException("Conta il fondo cassa e scrivi quanto c'è.");
            fondo = euro(in.fondo(), "il fondo cassa");
            atteso = proposto;
        }
        Sessione s = sessioni.saveAndFlush(new Sessione(c.getId(), inizio(c), orologio.instant(), da, true, fondo, atteso));
        return dettaglio(s, c, imp, false);
    }

    @Transactional
    SessioneDto movimento(UUID cassaId, NuovoMovimento in, UUID da) {
        ImpostazioniCassa imp = imp();
        Cassa c = cassaUsabile(cassaId, imp);
        MovimentoCassa.Tipo tipo;
        try {
            tipo = MovimentoCassa.Tipo.valueOf(in.tipo());
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new IllegalArgumentException("Scegli se è un versamento, una spesa o un'aggiunta.");
        }
        if (tipo == MovimentoCassa.Tipo.SPESA && !imp.isSpese())
            throw new IllegalArgumentException("Con la cassa non si pagano spese (impostazioni della cassa): usa la cassa a parte.");
        BigDecimal importo = euro(in.importo(), "l'importo");
        if (importo.signum() == 0) throw new IllegalArgumentException("L'importo deve essere più di zero.");
        String descrizione = in.descrizione() == null || in.descrizione().isBlank()
            ? switch (tipo) { case VERSAMENTO -> "Versamento"; case SPESA -> "Spesa"; case AGGIUNTA -> "Aggiunta"; }
            : in.descrizione().strip();
        if (descrizione.length() > 200) throw new IllegalArgumentException("La descrizione è troppo lunga (al massimo 200 caratteri).");
        Sessione s = inCorso(c, imp, da);
        // alla cieca non si avvisa: la differenza emerge alla chiusura (ADR 0035). Se si avvisa, la transazione si annulla:
        // nemmeno la sessione aperta da inCorso resta salvata.
        if (tipo != MovimentoCassa.Tipo.AGGIUNTA && !imp.isCieca() && !Boolean.TRUE.equals(in.forza())) {
            BigDecimal attesi = conti(s, vociDi(s.getDal(), null, c, imp), movimentiDi(s)).attesi();
            if (importo.compareTo(attesi) > 0) throw oltreAttesi(tipo, importo, attesi);
        }
        movimenti.saveAndFlush(new MovimentoCassa(s.getId(), tipo, importo, descrizione, da, orologio.instant()));
        return dettaglio(s, c, imp, false);
    }

    private static it.leonexiii.gestionale.condiviso.Avviso oltreAttesi(MovimentoCassa.Tipo tipo, BigDecimal importo, BigDecimal attesi) {
        String cosa = tipo == MovimentoCassa.Tipo.SPESA ? "la spesa di " : "il versamento di ";
        String testo = attesi.signum() <= 0
            ? "Nel cassetto non dovrebbero esserci contanti: " + cosa + Importi.colonna(importo) + " è di troppo."
            : "Nel cassetto dovrebbero esserci " + Importi.colonna(attesi) + ": " + cosa + Importi.colonna(importo) + " li supera.";
        return new it.leonexiii.gestionale.condiviso.Avviso(testo + "\nSe lo registri lo stesso, la differenza si vedrà alla chiusura.", "CASSA_OLTRE_ATTESI");
    }

    @Transactional
    SessioneDto annullaMovimento(UUID id) {
        MovimentoCassa m = movimenti.findById(id).orElseThrow(() -> new NonTrovato("Movimento non trovato."));
        Sessione s = sessioni.findById(m.getSessioneId()).orElseThrow();
        if (!s.aperta()) throw new Conflitto("La cassa di quel movimento è già chiusa: riaprila prima di correggere.");
        m.annulla(orologio.instant());
        movimenti.flush();
        return dettaglio(s, cassaDi(s), imp(), false);
    }

    /**
     * Il confronto prima di chiudere (con la conta alla cieca è il momento in cui si vedono gli attesi): differenza,
     * tolleranza, riscontri. La prima volta resta come «primo conteggio», così un riconteggio si vede.
     */
    @Transactional
    EsitoConfronto confronta(UUID cassaId, Confronto in, UUID da) {
        ImpostazioniCassa imp = imp();
        Cassa c = cassaUsabile(cassaId, imp);
        if (in == null || in.contati() == null) throw new IllegalArgumentException("Conta i contanti nel cassetto e scrivi quanto c'è.");
        BigDecimal contati = euro(in.contati(), "i contati");
        Sessione s = inCorso(c, imp, da);
        Instant ora = orologio.instant();
        var voci = vociDi(s.getDal(), ora, c, imp);
        Conti conti = conti(s, voci, movimentiDi(s));
        List<Sessione.Riscontro> riscontri = riscontri(voci, in.riscontri());
        s.confrontato(contati);
        sessioni.saveAndFlush(s);
        BigDecimal diff = contati.subtract(conti.attesi());
        boolean oltre = imp.oltre(diff);
        boolean nonTorna = oltre || riscontri.stream().anyMatch(r -> !r.torna());
        return new EsitoConfronto(dettaglio(s, c, imp, true), contati, diff, oltre, s.getPrimoConteggio(), riscontri, nonTorna, daControllare(imp, nonTorna));
    }

    @Transactional
    SessioneDto chiudi(UUID cassaId, Chiusura in, UUID da) {
        ImpostazioniCassa imp = imp();
        Cassa c = cassaUsabile(cassaId, imp);
        if (in == null || in.contati() == null) throw new IllegalArgumentException("Conta i contanti nel cassetto e scrivi quanto c'è.");
        BigDecimal contati = euro(in.contati(), "i contati");
        Sessione s = inCorso(c, imp, da);
        Instant ora = orologio.instant();
        var voci = vociDi(s.getDal(), ora, c, imp);
        List<MovimentoCassa> mov = movimentiDi(s);
        Conti conti = conti(s, voci, mov);
        if (in.attesiVisti() != null && conti.attesi().compareTo(in.attesiVisti()) != 0)
            throw new Conflitto("Nel frattempo i contanti attesi sono cambiati (ora " + euroTesto(conti.attesi()) + "): ricontrolla prima di chiudere.");
        BigDecimal lasciato = in.lasciato() != null ? euro(in.lasciato(), "il fondo che lasci") : contati.min(imp.getImportoFondo());
        if (lasciato.compareTo(contati) > 0) throw new IllegalArgumentException("Non puoi lasciare più di quello che hai contato (" + euroTesto(contati) + ").");
        if (in.note() != null && in.note().length() > 500) throw new IllegalArgumentException("La nota è troppo lunga (al massimo 500 caratteri).");
        List<Sessione.Riscontro> riscontri = riscontri(voci, in.riscontri());
        boolean nonTorna = imp.oltre(contati.subtract(conti.attesi())) || riscontri.stream().anyMatch(r -> !r.torna());
        if (nonTorna && (in.note() == null || in.note().isBlank()))
            throw new IllegalArgumentException("La cassa non torna oltre la differenza tollerata: scrivi cosa è successo (o riconta).");
        s.chiudi(ora, da, conti.attesi(), contati, lasciato, in.note(),
            new Sessione.Riepilogo(conti.perMetodo(), conti.pagamenti(), conti.entrati(), conti.usciti(), conti.versamenti(), conti.spese(), conti.aggiunte()),
            riscontri.isEmpty() ? null : riscontri, daControllare(imp, nonTorna), conti.versamenti());
        sessioni.saveAndFlush(s);
        return dettaglio(s, c, imp, false);
    }

    /** Riapre l'ultima chiusura di una cassa (es. contati sbagliati), se dopo non si è aperto niente e non è già in banca. */
    @Transactional
    SessioneDto riapri(UUID sessioneId, Motivo in, UUID da) {
        if (in == null || in.motivo() == null || in.motivo().isBlank()) throw new IllegalArgumentException("Scrivi perché riapri la cassa.");
        if (in.motivo().strip().length() > 300) throw new IllegalArgumentException("Il motivo è troppo lungo (al massimo 300 caratteri).");
        Sessione s = sessioni.findById(sessioneId).orElseThrow(() -> new NonTrovato("Chiusura non trovata."));
        Cassa c = casse.bloccata(s.getCassaId()).orElseThrow(() -> new Conflitto("Non si può riaprire: la cassa «" + nomeCassaEliminata(s)
            + "» è stata eliminata.\nLa chiusura resta nello storico com'è."));
        if (s.aperta()) throw new Conflitto("La cassa è già aperta.");
        if (s.getVersamentoId() != null) throw new Conflitto("I contanti di questa chiusura sono già stati portati in banca: annulla prima il versamento.");
        if (sessioni.findByCassaIdAndChiusaIlIsNull(c.getId()).isPresent())
            throw new Conflitto("«" + c.getNome() + "» è già stata riaperta dopo: si riapre solo l'ultima chiusura, a cassa chiusa.");
        Sessione ultima = sessioni.findFirstByCassaIdAndChiusaIlIsNotNullOrderByChiusaIlDesc(c.getId()).orElseThrow();
        if (!ultima.getId().equals(s.getId())) throw new Conflitto("Si riapre solo l'ultima chiusura di «" + c.getNome() + "».");
        // i pagamenti annullati dopo la chiusura con i contanti restituiti restano tra le entrate della sessione riaperta: le uscite non si toccano
        ImpostazioniCassa imp = imp();
        s.riapri(da == null ? null : nome(da), QUANDO.format(orologio.instant()), in.motivo().strip());
        sessioni.saveAndFlush(s);
        return dettaglio(s, c, imp, false);
    }

    /** Un responsabile segna la chiusura come controllata; non chi l'ha chiusa (il controllo lo fa un'altra persona). */
    @Transactional
    SessioneDto controlla(UUID sessioneId, Controllo in, UUID da) {
        Sessione s = sessioni.findById(sessioneId).orElseThrow(() -> new NonTrovato("Chiusura non trovata."));
        if (s.aperta()) throw new Conflitto("La cassa è ancora aperta: si controlla dopo la chiusura.");
        if (s.getControllataIl() != null) throw new Conflitto("Questa chiusura è già stata controllata.");
        if (da != null && da.equals(s.getChiusaDa())) throw new Conflitto("Una chiusura la controlla una persona diversa da chi l'ha chiusa.");
        String nota = in == null ? null : in.nota();
        if (nota != null && nota.strip().length() > 500) throw new IllegalArgumentException("La nota è troppo lunga (al massimo 500 caratteri).");
        s.controlla(orologio.instant(), da, nota);
        sessioni.saveAndFlush(s);
        return dettaglio(s, cassaDi(s), imp(), false);
    }

    // ── Storico ─────────────────────────────────────────────────────────────

    /** Le chiusure fatte tra «da» e «a» (giorni compresi), di tutte le casse o di una. */
    @Transactional(readOnly = true)
    List<SessioneDto> storico(LocalDate da, LocalDate a, UUID cassaId) {
        LocalDate oggi = LocalDate.now(orologio.withZone(FUSO));
        LocalDate inizio = da != null ? da : oggi, fine = a != null ? a : inizio;
        if (fine.isBefore(inizio)) throw new IllegalArgumentException("La data di fine viene prima di quella di inizio.");
        if (ChronoUnit.DAYS.between(inizio, fine) > 366) throw new IllegalArgumentException("Al massimo un anno alla volta.");
        var lista = sessioni.findByChiusaIlGreaterThanEqualAndChiusaIlLessThanOrderByChiusaIlDesc(inizio.atStartOfDay(FUSO).toInstant(),
            fine.plusDays(1).atStartOfDay(FUSO).toInstant()).stream().filter(s -> cassaId == null || cassaId.equals(s.getCassaId())).toList();
        return leggere(lista);
    }

    /** Chiuse, in forma breve (senza elenchi), con i nomi. */
    List<SessioneDto> leggere(List<Sessione> lista) {
        Map<UUID, Cassa> tutte = casse.findAll().stream().collect(Collectors.toMap(Cassa::getId, x -> x));
        Map<UUID, String> nomi = nomi(lista.stream().flatMap(s -> Stream.of(s.getApertaDa(), s.getChiusaDa(), s.getControllataDa())).toList());
        return lista.stream().map(s -> dto(s, tutte.getOrDefault(s.getCassaId(), Cassa.eliminata(s.getCassaId(), s.getCassaNome())),
            contiChiusi(s), nomi, null, null, false)).toList();
    }

    @Transactional(readOnly = true)
    SessioneDto dettaglio(UUID id) {
        Sessione s = sessioni.findById(id).orElseThrow(() -> new NonTrovato("Chiusura non trovata."));
        return dettaglio(s, cassaDi(s), imp(), false);
    }

    /** La cassa di una sessione; se è stata eliminata, una «cassa eliminata» con il vecchio id e il nome copiato nella sessione. */
    private Cassa cassaDi(Sessione s) {
        return casse.findById(s.getCassaId()).orElseGet(() -> Cassa.eliminata(s.getCassaId(), s.getCassaNome()));
    }

    private static String nomeCassaEliminata(Sessione s) {
        return s.getCassaNome() == null ? "?" : s.getCassaNome();
    }

    @Transactional(readOnly = true)
    byte[] pdf(UUID id) {
        SessioneDto s = dettaglio(id);
        if (s.chiusaIl() == null) throw new Conflitto("La cassa è ancora aperta: il riepilogo si stampa dopo la chiusura.");
        return PdfChiusura.crea(s, societa.dati().nome());
    }

    // ── Conti ───────────────────────────────────────────────────────────────

    private StatoCassa stato(Cassa c, ImpostazioniCassa imp) {
        var aperta = sessioni.findByCassaIdAndChiusaIlIsNull(c.getId());
        var ultima = sessioni.findFirstByCassaIdAndChiusaIlIsNotNullOrderByChiusaIlDesc(c.getId());
        BigDecimal proposto = fondoProposto(c, imp);
        SessioneDto corrente;
        if (aperta.isPresent()) corrente = dettaglio(aperta.get(), c, imp, false);
        else {
            // quella che si aprirebbe adesso: per vedere i conti (o, alla cieca, quanti movimenti) anche prima di aprire
            Instant ora = orologio.instant();
            Sessione virtuale = new Sessione(c.getId(), inizio(c), ora, null, false, proposto, null);
            corrente = dettaglioVirtuale(virtuale, c, imp);
        }
        Map<UUID, String> nomi = ultima.map(s -> nomi(Stream.of(s.getApertaDa(), s.getChiusaDa(), s.getControllataDa()).toList())).orElse(Map.of());
        return new StatoCassa(c.dto(), aperta.isPresent(), aperta.map(s -> daTroppo(s, imp)).orElse(false), corrente,
            ultima.map(s -> dto(s, c, contiChiusi(s), nomi, null, null, false)).orElse(null), proposto);
    }

    /** Con «inChiaro» gli importi si vedono anche alla cieca (il confronto). */
    private SessioneDto dettaglio(Sessione s, Cassa c, ImpostazioniCassa imp, boolean inChiaro) {
        List<MovimentoCassa> mov = movimentiDi(s);
        Instant fine = s.aperta() ? null : s.getChiusaIl();
        List<Pagamenti.VoceCassa> voci = vociDi(s.getDal(), fine, c, imp, !s.aperta());
        boolean nascosti = s.aperta() && imp.isCieca() && !inChiaro;
        Conti conti = s.aperta() ? conti(s, voci, mov) : contiChiusi(s);
        Map<UUID, String> nomi = nomi(Stream.concat(Stream.of(s.getApertaDa(), s.getChiusaDa(), s.getControllataDa()), mov.stream().map(MovimentoCassa::getRegistratoDa)).toList());
        return dto(s, c, nascosti ? nascondi(conti) : conti, nomi, nascosti ? null : contanti(s, voci), mov.stream().map(m -> new MovimentoDto(m.getId(),
            m.getTipo().name(), m.getImporto(), m.getDescrizione(), m.getRegistratoDa() == null ? null : nomi.get(m.getRegistratoDa()), m.getRegistratoIl(),
            m.getAnnullatoIl() != null)).toList(), nascosti);
    }

    private SessioneDto dettaglioVirtuale(Sessione s, Cassa c, ImpostazioniCassa imp) {
        List<Pagamenti.VoceCassa> voci = vociDi(s.getDal(), null, c, imp);
        Conti conti = conti(s, voci, List.of());
        boolean nascosti = imp.isCieca();
        return new SessioneDto(null, c.getId(), c.getNome(), s.getDal(), null, null, false, s.getFondo(), null, null, null, null, null, null, null, null, null,
            nascosti ? nascondi(conti) : conti, nascosti ? null : contanti(s, voci), List.of(), nascosti, null, null, false, null, null, null, null, false);
    }

    /**
     * I totali per metodo si raggruppano per metodo (non per nome): una rinomina a cassa aperta non li divide, e un metodo
     * eliminato non si fonde con uno vivo che ha lo stesso nome. Il nome mostrato è quello attuale; per un metodo eliminato
     * (id vuoto) quello della copia, e si raggruppa per nome.
     */
    private Conti conti(Sessione s, List<Pagamenti.VoceCassa> voci, List<MovimentoCassa> mov) {
        Map<UUID, String> attuali = new HashMap<>();
        pagamenti.elencoMetodi().forEach(m -> attuali.put(m.id(), m.nome()));
        Map<String, Sessione.TotaleMetodo> per = new LinkedHashMap<>();
        BigDecimal entrati = ZERO, usciti = ZERO;
        int quanteE = 0, quanteU = 0;
        Set<UUID> pagati = new HashSet<>();
        for (var v : voci) {
            boolean entrata = "ENTRATA".equals(v.tipo());
            if (entrata) pagati.add(v.id());
            String nome = v.metodoId() != null ? attuali.getOrDefault(v.metodoId(), v.metodo()) : v.metodo();
            String chiave = v.metodoId() != null ? v.metodoId().toString() : "eliminato:" + v.metodo().toLowerCase();
            per.merge(chiave, new Sessione.TotaleMetodo(nome, v.contanti(), entrata ? v.importo() : ZERO, entrata ? ZERO : v.importo(), v.metodoId()),
                (x, y) -> new Sessione.TotaleMetodo(x.metodo(), x.contanti(), x.entrate().add(y.entrate()), x.uscite().add(y.uscite()), x.metodoId()));
            if (!v.contanti()) continue;
            if (entrata) {
                entrati = entrati.add(v.importo());
                quanteE++;
            } else {
                usciti = usciti.add(v.importo());
                quanteU++;
            }
        }
        BigDecimal versamenti = somma(mov, MovimentoCassa.Tipo.VERSAMENTO), spese = somma(mov, MovimentoCassa.Tipo.SPESA), aggiunte = somma(mov, MovimentoCassa.Tipo.AGGIUNTA);
        BigDecimal attesi = s.getFondo().add(entrati).subtract(usciti).subtract(versamenti).subtract(spese).add(aggiunte);
        return new Conti(s.getFondo(), entrati, usciti, versamenti, spese, aggiunte, attesi, List.copyOf(per.values()), pagati.size(), quanteE, quanteU);
    }

    /** Alla cieca: restano il fondo, i movimenti a mano (li ha fatti chi è in cassa) e quanti pagamenti, non gli importi. */
    private static Conti nascondi(Conti c) {
        return new Conti(c.fondo(), null, null, c.versamenti(), c.spese(), c.aggiunte(), null, List.of(), c.pagamenti(), c.quanteEntrate(), c.quanteUscite());
    }

    private static Conti contiChiusi(Sessione s) {
        var r = s.getRiepilogo();
        if (r == null) return new Conti(s.getFondo(), ZERO, ZERO, ZERO, ZERO, ZERO, s.getAttesi(), List.of(), 0, 0, 0);
        return new Conti(s.getFondo(), r.entrati(), r.usciti(), r.versamenti(), r.spese(), r.aggiunte(), s.getAttesi(), r.perMetodo(), r.pagamenti(), 0, 0);
    }

    private static BigDecimal somma(List<MovimentoCassa> mov, MovimentoCassa.Tipo tipo) {
        return mov.stream().filter(m -> m.getAnnullatoIl() == null && m.getTipo() == tipo).map(MovimentoCassa::getImporto).reduce(ZERO, BigDecimal::add);
    }

    /** I riscontri con il POS: per ogni metodo da riscontrare, l'atteso (entrate − uscite) e quello scritto, se c'è. */
    private List<Sessione.Riscontro> riscontri(List<Pagamenti.VoceCassa> voci, List<RiscontroIn> scritti) {
        Map<UUID, BigDecimal> dichiarati = new LinkedHashMap<>();
        if (scritti != null) for (RiscontroIn r : scritti) if (r != null && r.metodoId() != null && r.importo() != null)
            dichiarati.put(r.metodoId(), euroConSegno(r.importo()));
        List<Sessione.Riscontro> out = new ArrayList<>();
        for (var m : pagamenti.elencoMetodi()) {
            if (!m.riscontro() || (!m.attivo() && !dichiarati.containsKey(m.id()))) continue;
            BigDecimal atteso = voci.stream().filter(v -> m.id().equals(v.metodoId()))
                .map(v -> "ENTRATA".equals(v.tipo()) ? v.importo() : v.importo().negate()).reduce(ZERO, BigDecimal::add);
            BigDecimal d = dichiarati.get(m.id());
            out.add(new Sessione.Riscontro(m.nome(), atteso, d, d == null ? ZERO : d.subtract(atteso), m.id()));
        }
        // un metodo eliminato dopo i pagamenti (si riapre una cassa già chiusa): c'è ancora, con l'atteso, ma non si può scrivere lo scontrino
        Map<String, BigDecimal> eliminati = new LinkedHashMap<>();
        for (var v : voci) if (v.metodoId() == null && v.riscontro())
            eliminati.merge(v.metodo(), "ENTRATA".equals(v.tipo()) ? v.importo() : v.importo().negate(), BigDecimal::add);
        eliminati.forEach((nome, atteso) -> out.add(new Sessione.Riscontro(nome, atteso, null, ZERO, null)));
        return out;
    }

    private static boolean daControllare(ImpostazioniCassa imp, boolean nonTorna) {
        return switch (imp.getControllo()) {
            case "TUTTE" -> true;
            case "OLTRE" -> nonTorna;
            default -> false;
        };
    }

    private boolean daTroppo(Sessione s, ImpostazioniCassa imp) {
        return imp.getOreAvviso() > 0 && Duration.between(s.getApertaIl(), orologio.instant()).toMinutes() >= imp.getOreAvviso() * 60L;
    }

    private Avvisi avvisi(ImpostazioniCassa imp) {
        Map<UUID, Cassa> tutte = casse.findAll().stream().collect(Collectors.toMap(Cassa::getId, x -> x));
        var aperte = sessioni.findByChiusaIlIsNull().stream().filter(s -> daTroppo(s, imp)).sorted(Comparator.comparing(Sessione::getApertaIl)).toList();
        Map<UUID, String> nomi = nomi(aperte.stream().map(Sessione::getApertaDa).toList());
        List<Avviso> lista = aperte.stream().map(s -> new Avviso(s.getCassaId(), tutte.containsKey(s.getCassaId()) ? tutte.get(s.getCassaId()).getNome() : nomeCassaEliminata(s),
            s.getApertaIl(), s.getApertaDa() == null ? null : nomi.get(s.getApertaDa()))).toList();
        BigDecimal inCassaforte = imp.isBanca() ? inCassaforte(imp).stream().map(Sessione::getPerCassaforte).reduce(ZERO, BigDecimal::add) : null;
        return new Avvisi(sessioni.countByDaControllareTrueAndControllataIlIsNullAndChiusaIlIsNotNull(), lista, inCassaforte);
    }

    /** Una cassa aperta da più ore di quelle scelte: per l'avviso della campanella. */
    record AperturaDaTroppo(UUID sessioneId, String cassa, Instant apertaIl) {}

    /** Le casse aperte da troppo (con le ore dell'impostazione; con 0 ore nessuna). */
    @Transactional(readOnly = true)
    Map.Entry<Integer, List<AperturaDaTroppo>> apertureDaTroppo() {
        ImpostazioniCassa imp = imp();
        Map<UUID, Cassa> tutte = casse.findAll().stream().collect(Collectors.toMap(Cassa::getId, x -> x));
        var aperte = sessioni.findByChiusaIlIsNull().stream().filter(s -> daTroppo(s, imp)).sorted(Comparator.comparing(Sessione::getApertaIl)).toList();
        return Map.entry(imp.getOreAvviso(), aperte.stream().map(s -> new AperturaDaTroppo(s.getId(),
            tutte.containsKey(s.getCassaId()) ? tutte.get(s.getCassaId()).getNome() : nomeCassaEliminata(s), s.getApertaIl())).toList());
    }

    /** Le chiusure con contanti messi in cassaforte e non ancora portati in banca (da quando si tiene il conto). */
    List<Sessione> inCassaforte(ImpostazioniCassa imp) {
        Instant dal = imp.getBancaDal() != null ? imp.getBancaDal() : Instant.EPOCH;
        return sessioni.findByChiusaIlGreaterThanEqualAndVersamentoIdIsNullAndPerCassaforteGreaterThanOrderByChiusaIl(dal, ZERO);
    }

    /**
     * Per ogni metodo con entrate o uscite in una cassa non ancora chiusa (aperta, o che raccoglie già i pagamenti per la
     * prossima chiusura): il nome della prima di queste casse. Finché la cassa non è chiusa il metodo serve ancora al
     * riscontro con il POS e ai conti, quindi non si elimina.
     */
    @Transactional(readOnly = true)
    Map<UUID, String> metodiInCassaNonChiusa() {
        ImpostazioniCassa imp = imp();
        Instant fine = orologio.instant();
        Map<UUID, String> out = new LinkedHashMap<>();
        for (Cassa c : casse.findAllByOrderByOrdineAscNomeAsc()) {
            if (!c.isAttiva() || (!imp.perPostazione() && !c.isPrincipale())) continue;
            Instant dal = sessioni.findByCassaIdAndChiusaIlIsNull(c.getId()).map(Sessione::getDal).orElseGet(() -> inizio(c));
            for (var v : vociDi(dal, fine, c, imp)) if (v.metodoId() != null) out.putIfAbsent(v.metodoId(), c.getNome());
        }
        return out;
    }

    /**
     * La cassa esiste ed è accesa. Con lettura bloccata, nella transazione di chi registra: eliminare la cassa (che la
     * blocca in scrittura) aspetta la registrazione in corso, o viceversa.
     */
    @Transactional
    boolean cassaAccesa(UUID id) {
        return casse.letta(id).map(Cassa::isAttiva).orElse(false);
    }

    /**
     * Un movimento registrato in quell'istante, su quella cassa, sta dentro una chiusura già fatta (ADR 0031)? La cassa vuota è
     * la principale, come con una cassa sola; l'id di una cassa eliminata si cerca nelle sue sessioni, che restano. La cassa si
     * legge con blocco condiviso (se non è una sola lettura): una chiusura in corso (blocco in scrittura) fa aspettare chi annulla, e viceversa.
     */
    @Transactional
    boolean inUnaChiusura(UUID cassaId, Instant registratoIl) {
        UUID id = cassaDiConto(cassaId, imp().perPostazione(), casse.findByPrincipaleTrue().map(Cassa::getId).orElse(null));
        if (id == null) return false;
        // il blocco serve a chi annulla davvero; chi legge soltanto (il conto che dice se si può annullare) non può bloccare
        if (!org.springframework.transaction.support.TransactionSynchronizationManager.isCurrentTransactionReadOnly()) casse.letta(id);
        return sessioni.existsByCassaIdAndDalLessThanAndChiusaIlGreaterThanEqual(id, registratoIl, registratoIl);
    }

    /** La cassa su cui conta un movimento: la sua, con le casse per postazione e se c'è; se no la principale (null se non c'è). */
    private UUID cassaDiConto(UUID cassaId, boolean perPostazione, UUID principale) {
        return cassaId != null && perPostazione ? cassaId : principale;
    }

    /** Come {@link #inUnaChiusura}, per molti movimenti: impostazioni, principale e sessioni si leggono una volta per cassa. */
    @Transactional(readOnly = true)
    java.util.Set<Integer> inChiusura(List<it.leonexiii.gestionale.pagamenti.ChiusureCassa.Movimento> movimenti) {
        java.util.Set<Integer> dentro = new HashSet<>();
        if (movimenti.isEmpty()) return dentro;
        boolean perPostazione = imp().perPostazione();
        UUID principale = casse.findByPrincipaleTrue().map(Cassa::getId).orElse(null);
        Map<UUID, List<Integer>> perCassa = new HashMap<>();
        for (int i = 0; i < movimenti.size(); i++) {
            UUID id = cassaDiConto(movimenti.get(i).cassaId(), perPostazione, principale);
            if (id != null) perCassa.computeIfAbsent(id, k -> new ArrayList<>()).add(i);
        }
        perCassa.forEach((id, indici) -> {
            Instant primo = indici.stream().map(i -> movimenti.get(i).registratoIl()).min(Comparator.naturalOrder()).orElseThrow();
            Instant ultimo = indici.stream().map(i -> movimenti.get(i).registratoIl()).max(Comparator.naturalOrder()).orElseThrow();
            var chiuse = sessioni.findByCassaIdAndDalLessThanAndChiusaIlGreaterThanEqual(id, ultimo, primo);
            for (int i : indici) {
                Instant r = movimenti.get(i).registratoIl();
                if (chiuse.stream().anyMatch(s -> s.getDal().isBefore(r) && !s.getChiusaIl().isBefore(r))) dentro.add(i);
            }
        });
        return dentro;
    }

    /**
     * Blocca, in scrittura e sempre in ordine di id, le casse coinvolte da un annullo con restituzione (l'id vuoto è la
     * principale; con una cassa sola conta solo lei). Una chiusura o riapertura in corso (che blocca la sua cassa) fa
     * aspettare chi annulla, e viceversa: l'uscita non finisce in una sessione che sta chiudendo senza essere contata.
     */
    @Transactional
    void bloccaCasse(java.util.Collection<UUID> coinvolte) {
        boolean perPostazione = imp().perPostazione();
        UUID principale = casse.findByPrincipaleTrue().map(Cassa::getId).orElse(null);
        java.util.TreeSet<UUID> ids = new java.util.TreeSet<>();
        for (UUID id : coinvolte) {
            UUID conto = cassaDiConto(id, perPostazione, principale);
            if (conto != null) ids.add(conto);
            if (id != null && perPostazione) ids.add(id);
        }
        ids.forEach(casse::bloccata);
    }

    /** C'è una sessione di cassa non ancora chiusa (di qualunque cassa). */
    @Transactional(readOnly = true)
    boolean cassaAperta() {
        return sessioni.existsByChiusaIlIsNull();
    }

    /**
     * Le entrate e uscite di quella cassa nella finestra: con una cassa sola tutte; se no le sue, e alla principale quelle
     * senza cassa. Un id che non c'è più è di una cassa eliminata: i movimenti stanno nelle sue sessioni, non nella principale.
     */
    private List<Pagamenti.VoceCassa> vociDi(Instant dal, Instant fine, Cassa c, ImpostazioniCassa imp) {
        return vociDi(dal, fine, c, imp, false);
    }

    /** Con «comeEra» (una sessione chiusa) anche i movimenti annullati dopo la chiusura, segnati: l'elenco com'era alla chiusura. */
    private List<Pagamenti.VoceCassa> vociDi(Instant dal, Instant fine, Cassa c, ImpostazioniCassa imp, boolean comeEra) {
        var voci = pagamenti.vociCassa(dal, fine, comeEra);
        if (!imp.perPostazione()) return voci;
        return voci.stream().filter(v -> staNellaCassa(c, imp, v.cassaId())).toList();
    }

    /** Un movimento con quella cassa (vuota = la principale) è della cassa «c»: con una cassa sola sono tutti suoi. */
    private static boolean staNellaCassa(Cassa c, ImpostazioniCassa imp, UUID cassaDelMovimento) {
        return !imp.perPostazione() || c.getId().equals(cassaDelMovimento) || (c.isPrincipale() && cassaDelMovimento == null);
    }

    /** Solo i contanti, per l'elenco: segnati quelli arrivati a cassa chiusa (prima dell'apertura, o un altro giorno). */
    private static List<VoceContanti> contanti(Sessione s, List<Pagamenti.VoceCassa> voci) {
        Instant soglia = s.isEsplicita() ? s.getApertaIl()
            : LocalDate.ofInstant(s.getChiusaIl() != null ? s.getChiusaIl() : s.getApertaIl(), FUSO).atStartOfDay(FUSO).toInstant();
        return voci.stream().filter(Pagamenti.VoceCassa::contanti).map(v -> new VoceContanti(v.id(), v.tipo(), v.istante(), v.metodo(), v.importo(), v.chi(),
            v.descrizione(), v.operatore(), v.istante().isBefore(soglia), v.annullatoDopo(), v.pagamentoId())).sorted(Comparator.comparing(VoceContanti::istante).reversed()).toList();
    }

    private SessioneDto dto(Sessione s, Cassa c, Conti conti, Map<UUID, String> nomi, List<VoceContanti> contanti, List<MovimentoDto> mov, boolean nascosti) {
        return new SessioneDto(s.getId(), s.getCassaId(), c == null ? "?" : c.getNome(), s.getDal(), s.getApertaIl(),
            s.getApertaDa() == null ? null : nomi.get(s.getApertaDa()), s.isEsplicita(), s.getFondo(), s.getFondoAtteso(), s.getChiusaIl(),
            s.getChiusaDa() == null ? null : nomi.get(s.getChiusaDa()), s.getAttesi(), s.getContati(), s.getDifferenza(), s.getLasciato(), s.getVersato(),
            s.getNote(), conti, contanti, mov, nascosti, s.aperta() && nascosti ? null : s.getPrimoConteggio(), s.getRiscontri(), s.isDaControllare(),
            s.getControllataIl(), s.getControllataDa() == null ? null : nomi.get(s.getControllataDa()), s.getNotaControllo(), s.getPerCassaforte(),
            s.getVersamentoId() != null);
    }

    // ── Aiuti ───────────────────────────────────────────────────────────────

    ImpostazioniCassa imp() {
        return impostazioni.findById((short) 1).orElseThrow();
    }

    /** La cassa, bloccata, se si può usare: accesa e, con una cassa sola, la principale. */
    private Cassa cassaUsabile(UUID id, ImpostazioniCassa imp) {
        Cassa c = casse.bloccata(id).orElseThrow(() -> new NonTrovato("Cassa non trovata."));
        if (!c.isAttiva()) throw new IllegalArgumentException("«" + c.getNome() + "» è spenta.");
        if (!imp.perPostazione() && !c.isPrincipale()) throw new IllegalArgumentException("C'è una cassa sola: «" + c.getNome() + "» non si usa.");
        return c;
    }

    /** La sessione aperta, o una nuova che si apre da sola (non con il fondo da contare: lì qualcuno deve aprire). */
    private Sessione inCorso(Cassa c, ImpostazioniCassa imp, UUID da) {
        var aperta = sessioni.findByCassaIdAndChiusaIlIsNull(c.getId());
        if (aperta.isPresent()) return aperta.get();
        if ("CONTATO".equals(imp.getFondo())) throw new Conflitto("Prima apri «" + c.getNome() + "» contando il fondo cassa.");
        return sessioni.saveAndFlush(new Sessione(c.getId(), inizio(c), orologio.instant(), da, false, fondoProposto(c, imp), null));
    }

    /** Da quando conta la sessione (escluso): dalla chiusura prima, o (la prima volta) dall'inizio del giorno. */
    private Instant inizio(Cassa c) {
        return sessioni.findFirstByCassaIdAndChiusaIlIsNotNullOrderByChiusaIlDesc(c.getId()).map(Sessione::getChiusaIl)
            .orElseGet(() -> LocalDate.now(orologio.withZone(FUSO)).atStartOfDay(FUSO).toInstant().minusNanos(1000));
    }

    /** Il fondo da cui si parte: quello fisso, o quello lasciato alla chiusura prima (la prima volta, quello delle impostazioni). */
    private BigDecimal fondoProposto(Cassa c, ImpostazioniCassa imp) {
        if ("FISSO".equals(imp.getFondo())) return imp.getImportoFondo();
        return sessioni.findFirstByCassaIdAndChiusaIlIsNotNullOrderByChiusaIlDesc(c.getId()).map(Sessione::getLasciato).orElse(imp.getImportoFondo());
    }

    private List<MovimentoCassa> movimentiDi(Sessione s) {
        return movimenti.findBySessioneIdInOrderByRegistratoIl(List.of(s.getId()));
    }

    private void controllaNome(String nome, UUID tranne) {
        if (nome == null) return;
        boolean doppio = casse.findAll().stream().anyMatch(x -> !x.getId().equals(tranne) && x.getNome().equalsIgnoreCase(nome.strip()));
        if (doppio) throw new Conflitto("C'è già una cassa che si chiama «" + nome.strip() + "».");
    }

    Map<UUID, String> nomi(List<UUID> ids) {
        List<UUID> veri = ids.stream().filter(Objects::nonNull).distinct().toList();
        return veri.isEmpty() ? Map.of() : persone.nomiCompleti(veri);
    }

    private String nome(UUID id) {
        return persone.nomiCompleti(List.of(id)).getOrDefault(id, "qualcuno");
    }

    /** Un importo in euro valido: non negativo, al massimo due decimali e sotto il milione. */
    static BigDecimal euro(BigDecimal v, String cosa) {
        if (v == null || v.signum() < 0 || v.stripTrailingZeros().scale() > 2 || v.compareTo(new BigDecimal("1000000")) >= 0)
            throw new IllegalArgumentException("Scrivi " + cosa + " in euro (non negativo, al massimo due decimali).");
        return v.setScale(2);
    }

    /** Lo scontrino del POS può essere negativo (più storni che incassi): al massimo due decimali. */
    private static BigDecimal euroConSegno(BigDecimal v) {
        if (v.stripTrailingZeros().scale() > 2 || v.abs().compareTo(new BigDecimal("1000000")) >= 0)
            throw new IllegalArgumentException("Scrivi il totale del POS in euro (al massimo due decimali).");
        return v.setScale(2);
    }

    static String euroTesto(BigDecimal v) {
        return Importi.testo(v);
    }
}
