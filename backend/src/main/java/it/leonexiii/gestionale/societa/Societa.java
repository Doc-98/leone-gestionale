package it.leonexiii.gestionale.societa;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NomeFile;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * API pubblica del modulo: i dati della società e le stagioni sportive (ADR 0018). Le stagioni sono decise dalla
 * società (date e quota): niente più «da settembre a luglio» scritto nel codice.
 */
@Service
public class Societa {

    public record Dati(String nome, String ragioneSociale, String partitaIva, String codiceFiscale, String indirizzo, String cap, String citta,
                       String provincia, String email, String telefono, int giorniAnticipo, String pagamentiFamiglia, Integer giorniRispostaAttesa) {

        /** Pagamenti di più familiari insieme: un pagamento unico, uno per persona, o si sceglie ogni volta. */
        public static final java.util.Set<String> PAGAMENTI_FAMIGLIA = java.util.Set.of("INSIEME", "PER_PERSONA", "A_SCELTA");
    }

    public record Stagione(UUID id, String nome, LocalDate dal, LocalDate al, BigDecimal quota, boolean quotaRimborsabile) {
        public boolean contiene(LocalDate g) {
            return !g.isBefore(dal) && !g.isAfter(al);
        }
    }

    /** Un periodo della stagione (ADR 0026): dentro la stagione, senza accavallarsi con gli altri. */
    public record Periodo(UUID id, UUID stagioneId, String nome, LocalDate dal, LocalDate al) {}

    /** Un periodo con quante campagne lo usano e se si può eliminare (se no, perché: due righe). */
    public record PeriodoConUsi(Periodo periodo, int campagne, boolean eliminabile, String motivoBlocco) {}

    public record NuovoPeriodo(String nome, LocalDate dal, LocalDate al) {}

    public record NuovaStagione(String nome, LocalDate dal, LocalDate al, BigDecimal quota, Boolean quotaRimborsabile) {}

    private final DatiSocietaRepository dati;
    private final StagioneRepository stagioni;
    private final List<UsiStagione> usi;
    private final PeriodoRepository periodi;
    private final List<UsiPeriodo> usiPeriodi;

    Societa(DatiSocietaRepository dati, StagioneRepository stagioni, List<UsiStagione> usi, PeriodoRepository periodi, List<UsiPeriodo> usiPeriodi) {
        this.dati = dati;
        this.stagioni = stagioni;
        this.usi = usi;
        this.periodi = periodi;
        this.usiPeriodi = usiPeriodi;
    }

    @Transactional(readOnly = true)
    public Dati dati() {
        return riga().dati();
    }

    /** Il nome della società, come compare nelle email e nelle pagine. */
    @Transactional(readOnly = true)
    public String nome() {
        return riga().dati().nome();
    }

    /** Il prefisso dei nomi dei file scaricati (ADR 0034): la prima parola del nome, minuscola e senza accenti. */
    @Transactional(readOnly = true)
    public String prefissoFile() {
        return NomeFile.prefisso(nome());
    }

    @Transactional
    public Dati modifica(Dati d) {
        DatiSocieta r = riga();
        r.modifica(d);
        return r.dati();
    }

    /** Tutte le stagioni, dalla più recente. */
    @Transactional(readOnly = true)
    public List<Stagione> stagioni() {
        return stagioni.findAllByOrderByDalDesc().stream().map(StagioneSportiva::dto).toList();
    }

    /** La stagione in corso in quella data, se c'è. */
    @Transactional(readOnly = true)
    public Optional<Stagione> stagioneIl(LocalDate g) {
        return stagioni().stream().filter(s -> s.contiene(g)).findFirst();
    }

    @Transactional(readOnly = true)
    public Optional<Stagione> stagione(UUID id) {
        return id == null ? Optional.empty() : stagioni.findById(id).map(StagioneSportiva::dto);
    }

    @Transactional(readOnly = true)
    public Optional<Stagione> stagione(String nome) {
        return nome == null ? Optional.empty() : stagioni.findByNome(nome.strip()).map(StagioneSportiva::dto);
    }

    /**
     * Le stagioni per cui ha senso registrare il tesseramento in quella data: quella in corso e, se manca poco al suo
     * inizio (i giorni di anticipo della società), la successiva. Prima la più vicina nel tempo.
     */
    @Transactional(readOnly = true)
    public List<Stagione> stagioniDaProporre(LocalDate g) {
        int anticipo = riga().dati().giorniAnticipo();
        List<Stagione> out = new ArrayList<>();
        stagioneIl(g).ifPresent(out::add);
        stagioni().stream().filter(s -> s.dal().isAfter(g) && !s.dal().isAfter(g.plusDays(anticipo)))
            .min(Comparator.comparing(Stagione::dal)).ifPresent(out::add);
        return out;
    }

    @Transactional
    public Stagione creaStagione(NuovaStagione in) {
        return stagioni.saveAndFlush(new StagioneSportiva(in)).dto();
    }

    @Transactional
    public Stagione modificaStagione(UUID id, NuovaStagione in) {
        StagioneSportiva s = stagioni.findById(id).orElseThrow(() -> new NonTrovato("Stagione non trovata."));
        Stagione prima = s.dto();
        if (in.nome() != null && !in.nome().strip().equals(prima.nome())) {
            List<String> testi = usi.stream().flatMap(u -> u.usiDelNome(prima).stream()).map(UsiStagione.Uso::testo).toList();
            if (!testi.isEmpty()) {
                String elenco = testi.size() == 1 ? testi.getFirst() : String.join(", ", testi.subList(0, testi.size() - 1)) + " e " + testi.getLast();
                throw new Conflitto("Non si può rinominare: " + elenco + (testi.size() == 1 && elenco.startsWith("1 ") ? " usa" : " usano")
                    + " il nome «" + prima.nome() + "».\nIl nome resta: le date e la quota si possono cambiare.");
            }
        }
        s.modifica(in);
        for (PeriodoStagione p : periodi.findByStagioneIdOrderByDal(id))
            if (p.getDal().isBefore(s.getDal()) || p.getAl().isAfter(s.getAl()))
                throw new Conflitto("Non si può cambiare la stagione: il periodo «" + p.dto().nome() + "» resterebbe fuori dalle nuove date.\n"
                    + "Cambia prima le date del periodo: oppure scegli date che lo comprendono.", "PERIODI_FUORI_STAGIONE");
        stagioni.flush();
        return s.dto();
    }

    /**
     * Elimina una stagione che nessuno usa (ADR 0029). Se qualcosa la usa, 409 con cosa è e cosa fare. Le regole di prezzo
     * della stagione se ne vanno con lei: sono sue impostazioni.
     */
    @Transactional
    public void eliminaStagione(UUID id) {
        StagioneSportiva s = stagioni.findById(id).orElseThrow(() -> new NonTrovato("Stagione non trovata."));
        Optional<String> blocco = motivoBlocco(s.dto());
        if (blocco.isPresent()) throw new Conflitto(blocco.get());
        // i periodi sono impostazioni della stagione: se ne vanno con lei (una campagna che li usa blocca già la stagione)
        periodi.deleteAll(periodi.findByStagioneIdOrderByDal(id));
        periodi.flush();
        stagioni.delete(s);
        stagioni.flush();
    }

    // ── Periodi della stagione ─────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<Periodo> periodi(UUID stagioneId) {
        return periodi.findByStagioneIdOrderByDal(stagioneId).stream().map(PeriodoStagione::dto).toList();
    }

    @Transactional(readOnly = true)
    public Optional<Periodo> periodo(UUID id) {
        return id == null ? Optional.empty() : periodi.findById(id).map(PeriodoStagione::dto);
    }

    /** I periodi della stagione con l'uso che ne fanno le campagne. */
    @Transactional(readOnly = true)
    public List<PeriodoConUsi> periodiConUsi(UUID stagioneId) {
        stagioneSola(stagioneId);
        return periodi(stagioneId).stream().map(this::conUsi).toList();
    }

    public PeriodoConUsi conUsi(Periodo p) {
        int campagne = usiPeriodi.stream().mapToInt(u -> u.campagne(p.id())).sum();
        String blocco = campagne == 0 ? null : "Non si può eliminare: il periodo «" + p.nome() + "» è usato da "
            + (campagne == 1 ? "1 campagna di iscrizione" : campagne + " campagne di iscrizione") + ".\nResta com'è: un periodo già usato non si elimina.";
        return new PeriodoConUsi(p, campagne, campagne == 0, blocco);
    }

    @Transactional
    public PeriodoConUsi creaPeriodo(UUID stagioneId, NuovoPeriodo in) {
        Stagione s = stagioneSola(stagioneId);
        controllaPeriodo(s, in, null);
        PeriodoStagione p = new PeriodoStagione(stagioneId);
        p.modifica(in.nome().strip(), in.dal(), in.al());
        return conUsi(periodi.saveAndFlush(p).dto());
    }

    @Transactional
    public PeriodoConUsi modificaPeriodo(UUID stagioneId, UUID periodoId, NuovoPeriodo in) {
        Stagione s = stagioneSola(stagioneId);
        PeriodoStagione p = periodoDi(stagioneId, periodoId);
        controllaPeriodo(s, in, periodoId);
        boolean cambiaDate = !in.dal().equals(p.getDal()) || !in.al().equals(p.getAl());
        if (cambiaDate && usiPeriodi.stream().mapToInt(u -> u.campagneAperteOChiuse(periodoId)).sum() > 0)
            throw new Conflitto("Non si possono cambiare le date: una campagna già aperta usa il periodo «" + p.dto().nome() + "».\n"
                + "Il nome si può cambiare: per le date serve un altro periodo.", "PERIODO_USATO");
        p.modifica(in.nome().strip(), in.dal(), in.al());
        periodi.flush();
        return conUsi(p.dto());
    }

    @Transactional
    public void eliminaPeriodo(UUID stagioneId, UUID periodoId) {
        stagioneSola(stagioneId);
        PeriodoStagione p = periodoDi(stagioneId, periodoId);
        PeriodoConUsi u = conUsi(p.dto());
        if (!u.eliminabile()) throw new Conflitto(u.motivoBlocco(), "PERIODO_USATO");
        periodi.delete(p);
        periodi.flush();
    }

    private Stagione stagioneSola(UUID id) {
        return stagione(id).orElseThrow(() -> new NonTrovato("Non si trova la stagione: forse è stata eliminata.\nAggiorna la pagina: poi scegli di nuovo la stagione."));
    }

    private PeriodoStagione periodoDi(UUID stagioneId, UUID periodoId) {
        return periodi.findById(periodoId).filter(p -> p.getStagioneId().equals(stagioneId))
            .orElseThrow(() -> new NonTrovato("Non si trova il periodo: forse è stato eliminato.\nAggiorna la pagina: l'elenco è già cambiato."));
    }

    private void controllaPeriodo(Stagione s, NuovoPeriodo in, UUID escludi) {
        if (in == null || in.nome() == null || in.nome().isBlank() || in.nome().strip().length() > 60)
            throw new IllegalArgumentException("Non si può salvare il periodo: manca il nome, o è più lungo di 60 caratteri.\nScrivi un nome breve (es. «1° periodo»): poi salva di nuovo.");
        if (in.dal() == null || in.al() == null || in.dal().isAfter(in.al()))
            throw new IllegalArgumentException("Non si può salvare il periodo: la fine è prima dell'inizio.\nControlla le date: l'ultimo giorno è uguale o dopo il primo.");
        if (in.dal().isBefore(s.dal()) || in.al().isAfter(s.al()))
            throw new IllegalArgumentException("Non si può salvare il periodo: esce dalla stagione " + s.nome() + ".\nScegli date comprese tra il " + s.dal() + " e il " + s.al() + ".");
        for (PeriodoStagione x : periodi.findByStagioneIdOrderByDal(s.id())) {
            if (x.getId().equals(escludi)) continue;
            if (!in.dal().isAfter(x.getAl()) && !in.al().isBefore(x.getDal()))
                throw new Conflitto("Non si può salvare il periodo: si accavalla con «" + x.dto().nome() + "».\nCambia le date: due periodi della stessa stagione non si accavallano.", "PERIODI_ACCAVALLATI");
        }
    }

    /** Perché la stagione non si elimina adesso (due righe: cosa la usa, cosa fare), o vuoto se si può. */
    @Transactional(readOnly = true)
    public Optional<String> motivoBlocco(Stagione stagione) {
        // prima ciò che si può togliere, poi lo storico; a parità, nell'ordine dei moduli
        List<UsiStagione.Uso> tutti = usi.stream().flatMap(u -> u.usi(stagione).stream())
            .sorted(Comparator.comparing(UsiStagione.Uso::storico)).toList();
        if (tutti.isEmpty()) return Optional.empty();
        List<String> testi = tutti.stream().map(UsiStagione.Uso::testo).toList();
        String elenco = testi.size() == 1 ? testi.getFirst()
            : String.join(", ", testi.subList(0, testi.size() - 1)) + " e " + testi.getLast();
        boolean storico = tutti.stream().anyMatch(UsiStagione.Uso::storico);
        return Optional.of("Non si può eliminare: la stagione " + stagione.nome() + " ha " + elenco + ".\n"
            + (storico ? "Resta nello storico: una stagione già usata non si elimina."
                : "Svuota prima il listino: poi potrai eliminare la stagione."));
    }

    private DatiSocieta riga() {
        return dati.findById((short) 1).orElseThrow(() -> new IllegalStateException("Manca la riga della società (migrazione V13)."));
    }
}
