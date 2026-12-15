package it.leonexiii.gestionale.clienti;

import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.pianovasca.Frequenze;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * API pubblica del modulo per gli altri moduli (es. il tornello): la situazione di un cliente — certificati,
 * tesseramenti, abbonamenti con gli ingressi usati — e lo scalare un ingresso da un carnet.
 */
@Service
public class Clienti {

    /**
     * Per i provvisori conta anche quando è stata firmata la dichiarazione (vale al massimo N giorni). Se il medico lo ha
     * sospeso o revocato, {@code nonValidoDal} è il primo giorno in cui non vale più (ADR 0031): il perché non esce dal
     * modulo, il tornello non lo dice.
     */
    public record Certificato(UUID id, String tipo, LocalDate rilasciatoIl, LocalDate scadenza, LocalDate nonValidoDal) {
        public boolean provvisorio() { return "PROVVISORIO".equals(tipo); }

        /** La fine senza contare lo stato «non più valido»: la scadenza, e per un provvisorio non oltre N giorni dalla firma. */
        private LocalDate fineNaturale(int giorniMaxProvvisorio) {
            if (!provvisorio() || rilasciatoIl == null) return scadenza;
            LocalDate limite = rilasciatoIl.plusDays(giorniMaxProvvisorio - 1L);
            return limite.isBefore(scadenza) ? limite : scadenza;
        }

        /** Ultimo giorno di validità: la scadenza (per un provvisorio non oltre N giorni dalla firma), o il giorno prima di «non più valido». */
        public LocalDate validoFino(int giorniMaxProvvisorio) {
            LocalDate fine = fineNaturale(giorniMaxProvvisorio);
            return nonValidoDal != null && nonValidoDal.minusDays(1).isBefore(fine) ? nonValidoDal.minusDays(1) : fine;
        }

        /** Smette di valere perché «non più valido», e non per la scadenza: serve un certificato nuovo. */
        public boolean fermatoDalMedico(int giorniMaxProvvisorio) {
            return nonValidoDal != null && nonValidoDal.minusDays(1).isBefore(fineNaturale(giorniMaxProvvisorio));
        }
    }

    /** Una sospensione: i giorni di cui allunga l'abbonamento e il credito messo nel borsellino (ADR 0024). */
    public record Periodo(UUID id, LocalDate dal, LocalDate al, String motivo, long giorniAllungati, java.math.BigDecimal credito) {}

    public record TesseramentoBreve(UUID id, String stagione, LocalDate dal, LocalDate al) {}

    /** Abbonamento non annullato; per i carnet gli ingressi usati e l'ultimo scalato. */
    public record AbbonamentoBreve(UUID id, String tipo, UUID corsoId, String corso, Integer volteASettimana, Integer ingressi,
                                   int usati, Instant ultimoIngresso, LocalDate dal, LocalDate al, List<Periodo> sospensioni) {

        /** La fine allungata dei giorni di sospensione (null = senza fine). */
        public LocalDate alEffettivo() {
            if (al == null) return null;
            long giorni = sospensioni.stream().mapToLong(Periodo::giorniAllungati).sum();
            return al.plusDays(giorni);
        }

        public java.util.Optional<Periodo> sospesoIl(LocalDate g) {
            return sospensioni.stream().filter(s -> !g.isBefore(s.dal()) && !g.isAfter(s.al())).findFirst();
        }

        public boolean carnet() { return Abbonamento.CARNET.equals(tipo); }

        /** Un carnet con un corso vale solo negli orari dei turni di quel corso; senza, a entrata libera. */
        public boolean aOrario() { return carnet() && corsoId != null; }

        /** Nel periodo (allungato delle sospensioni) e non sospeso quel giorno. */
        public boolean validoIl(LocalDate g) { return nelPeriodo(g) && sospesoIl(g).isEmpty(); }

        public boolean nelPeriodo(LocalDate g) {
            LocalDate fine = alEffettivo();
            return !g.isBefore(dal) && (fine == null || !g.isAfter(fine));
        }

        public Integer residui() { return ingressi == null ? null : Math.max(0, ingressi - usati); }

        /** Un passaggio a quest'ora è un rientro (non scala) se l'ultimo ingresso è di meno di N minuti fa. */
        public boolean rientroAlle(Instant istante, int minutiRientro) {
            return ultimoIngresso != null && !istante.isBefore(ultimoIngresso) && Duration.between(ultimoIngresso, istante).toMinutes() < minutiRientro;
        }
    }

    /** Certificati, tesseramenti e abbonamenti validi (non annullati), dal più recente. */
    public record Situazione(UUID personaId, List<Certificato> certificati, List<TesseramentoBreve> tesseramenti, List<AbbonamentoBreve> abbonamenti) {}

    public enum EsitoCarnet { SCALATO, RIENTRO, ESAURITO }

    public record IngressoScalato(EsitoCarnet esito, int usati, int ingressi) {}

    /** Un gruppo di clienti di cui la persona fa parte (es. per prezzi diversi o la precedenza nei rinnovi). */
    public record GruppoDi(UUID appartenenzaId, UUID gruppoId, String nome, LocalDate dal, boolean verificata) {}

    /**
     * I vantaggi di una persona nelle campagne (ADR 0026), dai gruppi verificati attivi quel giorno: i «giorni per rispondere»
     * più generosi (null = quelli di base) e il nome del gruppo che li dà. La precedenza non è più del gruppo: sta nei criteri.
     */
    public record Vantaggi(Integer giorniPerRispondere, String gruppo) {
        public static final Vantaggi NESSUNO = new Vantaggi(null, null);
    }

    /** Un gruppo dichiarabile dalle famiglie, con la frase che vedono. */
    public record GruppoDichiarabile(UUID gruppoId, String nome, String frase) {}

    /** Un'appartenenza attiva di una persona a un gruppo; {@code verificataIl} è vuoto se nata già verificata dalla segreteria. */
    public record AppartenenzaDi(UUID appartenenzaId, UUID personaId, UUID gruppoId, String nome, LocalDate dal, boolean verificata,
                                 LocalDate verificataIl, boolean dichiarabile) {}

    private final CertificatoRepository certificati;
    private final TesseramentoRepository tesseramenti;
    private final AbbonamentoRepository abbonamenti;
    private final IngressoCarnetRepository ingressi;
    private final SospensioneRepository sospensioni;
    private final Frequenze frequenze;
    private final GruppoClientiRepository gruppi;
    private final AppartenenzaGruppoRepository appartenenze;
    private final ConsultazioneRepository consultazioni;
    private final java.time.Clock orologio;
    private final GruppiService gruppiService;

    Clienti(CertificatoRepository certificati, TesseramentoRepository tesseramenti, AbbonamentoRepository abbonamenti,
            IngressoCarnetRepository ingressi, SospensioneRepository sospensioni, Frequenze frequenze,
            GruppoClientiRepository gruppi, AppartenenzaGruppoRepository appartenenze, ConsultazioneRepository consultazioni, java.time.Clock orologio, GruppiService gruppiService) {
        this.gruppiService = gruppiService;
        this.consultazioni = consultazioni;
        this.orologio = orologio;
        this.gruppi = gruppi;
        this.appartenenze = appartenenze;
        this.sospensioni = sospensioni;
        this.certificati = certificati;
        this.tesseramenti = tesseramenti;
        this.abbonamenti = abbonamenti;
        this.ingressi = ingressi;
        this.frequenze = frequenze;
    }

    /**
     * Registra che {@code daPersonaId} ha consultato i dati personali della persona (come fa l'apertura della scheda cliente,
     * ADR 0003 e 0014): lo usa chi mostra altrove i contatti di una famiglia, per esempio la scheda di una richiesta di campagna.
     */
    @Transactional
    public void registraConsultazione(UUID personaId, UUID daPersonaId) {
        consultazioni.save(new ConsultazioneScheda(personaId, daPersonaId, orologio.instant()));
    }

    /** I gruppi di clienti di cui la persona fa parte oggi. */
    @Transactional(readOnly = true)
    public List<GruppoDi> gruppiDi(UUID personaId) {
        var nomi = new java.util.HashMap<UUID, String>();
        gruppi.findAll().forEach(g -> nomi.put(g.getId(), g.getNome()));
        return appartenenze.attiveDi(personaId).stream()
            .map(a -> new GruppoDi(a.getId(), a.getGruppoId(), nomi.get(a.getGruppoId()), a.getDal(), a.isVerificata())).toList();
    }

    /** I gruppi che le famiglie possono dichiarare (attivi e dichiarabili), nell'ordine dell'elenco. */
    @Transactional(readOnly = true)
    public List<GruppoDichiarabile> gruppiDichiarabili() {
        return gruppiService.dichiarabili().stream().map(d -> new GruppoDichiarabile(d.gruppoId(), d.nome(), d.frase())).toList();
    }

    /**
     * La persona fa parte del gruppo dichiarabile: da verificare, o già verificata da {@code daPersonaId}. Se ne fa già parte non
     * si duplica. Restituisce l'id dell'appartenenza.
     */
    @Transactional
    public UUID dichiaraGruppo(UUID personaId, UUID gruppoId, boolean verificata, UUID daPersonaId) {
        return gruppiService.dichiara(personaId, gruppoId, verificata, daPersonaId);
    }

    /** Le appartenenze attive (oggi o da domani, non chiuse) delle persone indicate, in una volta sola. */
    @Transactional(readOnly = true)
    public List<AppartenenzaDi> appartenenzeDi(java.util.Collection<UUID> persone) {
        Map<UUID, GruppoClienti> perId = gruppiService.gruppiPerId();
        java.time.ZoneId roma = java.time.ZoneId.of("Europe/Rome");
        return gruppiService.attiveDiTutti(persone).stream().filter(a -> a.getGruppoId() != null && perId.containsKey(a.getGruppoId())).map(a -> {
            GruppoClienti g = perId.get(a.getGruppoId());
            return new AppartenenzaDi(a.getId(), a.getPersonaId(), g.getId(), g.getNome(), a.getDal(), a.isVerificata(),
                a.getVerificataIl() == null ? null : a.getVerificataIl().atZone(roma).toLocalDate(), g.isDichiarabile());
        }).toList();
    }

    /** Vedi {@link Vantaggi}. */
    @Transactional(readOnly = true)
    public Vantaggi vantaggi(UUID personaId, LocalDate giorno) {
        Map<UUID, GruppoClienti> perId = new java.util.HashMap<>();
        gruppi.findAll().forEach(g -> perId.put(g.getId(), g));
        Integer giorni = null;
        String nome = null;
        for (AppartenenzaGruppo a : appartenenze.findAll()) {
            if (!a.getPersonaId().equals(personaId) || !a.isVerificata() || !a.attivaIl(giorno)) continue;
            if (a.getGruppoId() == null) continue; // gruppo eliminato: nello storico resta solo il nome
            GruppoClienti g = perId.get(a.getGruppoId());
            if (g == null || !g.isAttivo()) continue;
            if (g.getGiorniPerRispondere() != null && (giorni == null || g.getGiorniPerRispondere() > giorni)) {
                giorni = g.getGiorniPerRispondere();
                nome = g.getNome();
            }
        }
        return giorni == null ? Vantaggi.NESSUNO : new Vantaggi(giorni, nome);
    }

    /** I nomi dei gruppi indicati; chi non esiste (più) non compare. Serve per scrivere e controllare i criteri delle campagne. */
    @Transactional(readOnly = true)
    public Map<UUID, String> nomiGruppi(java.util.Collection<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        return gruppi.findAllById(ids).stream().collect(Collectors.toMap(GruppoClienti::getId, GruppoClienti::getNome));
    }

    /** Mappa nome in minuscolo → id di tutti i gruppi clienti attivi (per l'importazione CSV, ADR 0038). */
    @Transactional(readOnly = true)
    public Map<String, UUID> gruppiAttiviPerNome() {
        Map<String, UUID> out = new java.util.HashMap<>();
        for (GruppoClienti g : gruppi.findAllByOrderByOrdineAscNomeAsc()) {
            if (g.isAttivo()) out.putIfAbsent(g.getNome().strip().toLowerCase(java.util.Locale.ROOT), g.getId());
        }
        return out;
    }

    /** Aggiunge la persona a un gruppo già esistente e attivo (verificato); restituisce {@code false} se ne fa già parte. */
    @Transactional
    public boolean aggiungiAGruppoImportato(UUID personaId, UUID gruppoId) {
        if (appartenenze.attiveDi(personaId).stream().anyMatch(a -> gruppoId.equals(a.getGruppoId()))) return false;
        appartenenze.saveAndFlush(new AppartenenzaGruppo(gruppoId, personaId, LocalDate.now(orologio)));
        return true;
    }

    /** Registra un certificato importato (solo tipo e scadenza, zero note sanitarie); restituisce {@code false} se identico già presente. */
    @Transactional
    public boolean registraCertificatoImportato(UUID personaId, String tipo, LocalDate scadenza, UUID registratoDa) {
        boolean esiste = certificati.findByPersonaIdOrderByScadenzaDesc(personaId).stream()
            .anyMatch(c -> c.getAnnullatoIl() == null && tipo.equals(c.getTipo()) && scadenza.equals(c.getScadenza()));
        if (esiste) return false;
        LocalDate oggi = LocalDate.now(orologio);
        LocalDate rilasciato = "PROVVISORIO".equals(tipo) ? (scadenza.isBefore(oggi) ? scadenza : oggi) : null;
        String firmatoDa = "PROVVISORIO".equals(tipo) ? "Importato da CSV" : null;
        certificati.saveAndFlush(new CertificatoMedico(personaId, tipo, rilasciato, scadenza, null, firmatoDa, registratoDa, orologio.instant()));
        return true;
    }

    /** Registra un tesseramento importato per la stagione indicata; restituisce {@code false} se la persona ce l'ha già per quella stagione. */
    @Transactional
    public boolean registraTesseramentoImportato(UUID personaId, String stagione, LocalDate dal, LocalDate al,
                                                 java.math.BigDecimal importo, LocalDate pagatoIl, UUID registratoDa) {
        boolean esiste = tesseramenti.findByPersonaIdOrderByDalDesc(personaId).stream()
            .anyMatch(t -> t.getAnnullatoIl() == null && stagione.equals(t.getStagione()));
        if (esiste) return false;
        tesseramenti.saveAndFlush(new Tesseramento(personaId, stagione, dal, al, importo, pagatoIl, registratoDa, orologio.instant()));
        return true;
    }

    @Transactional(readOnly = true)
    public Situazione situazione(UUID personaId) {
        var cert = certificati.findByPersonaIdOrderByScadenzaDesc(personaId).stream().filter(c -> c.getAnnullatoIl() == null)
            .map(c -> new Certificato(c.getId(), c.getTipo(), c.getRilasciatoIl(), c.getScadenza(), c.getNonValidoDal())).toList();
        var tess = tesseramenti.findByPersonaIdOrderByDalDesc(personaId).stream().filter(t -> t.getAnnullatoIl() == null)
            .map(t -> new TesseramentoBreve(t.getId(), t.getStagione(), t.getDal(), t.getAl())).toList();
        return new Situazione(personaId, cert, tess, abbonamentiDi(personaId));
    }

    /** Gli abbonamenti non annullati di tutti, per persona (per le scadenze e i promemoria): poche query in tutto. */
    Map<UUID, List<AbbonamentoBreve>> abbonamentiDiTutti() {
        List<Abbonamento> tutti = abbonamenti.findAll().stream().filter(a -> a.getAnnullatoIl() == null)
            .sorted(java.util.Comparator.comparing(Abbonamento::getDal).reversed()).toList();
        Map<UUID, long[]> conteggi = new java.util.HashMap<>();
        Map<UUID, Instant> ultimi = new java.util.HashMap<>();
        for (Object[] r : ingressi.riepilogo()) {
            conteggi.put((UUID) r[0], new long[] {((Number) r[1]).longValue()});
            ultimi.put((UUID) r[0], (Instant) r[2]);
        }
        Map<UUID, String> nomiCorsi = frequenze.corsi().stream().collect(Collectors.toMap(Frequenze.CorsoBreve::id, Frequenze.CorsoBreve::nome));
        Map<UUID, List<Periodo>> sospesi = sospensioni.findAll().stream().filter(s -> s.getAnnullataIl() == null)
            .collect(Collectors.groupingBy(Sospensione::getAbbonamentoId, Collectors.mapping(s -> new Periodo(s.getId(), s.getDal(), s.getAl(), s.getMotivo(), s.giorniAllungati(), s.getCredito()), Collectors.toList())));
        Map<UUID, List<AbbonamentoBreve>> out = new java.util.HashMap<>();
        for (Abbonamento a : tutti) {
            long usati = conteggi.containsKey(a.getId()) ? conteggi.get(a.getId())[0] : 0;
            out.computeIfAbsent(a.getPersonaId(), k -> new ArrayList<>()).add(new AbbonamentoBreve(a.getId(), a.getTipo(), a.getCorsoId(),
                a.getCorsoId() == null ? null : nomiCorsi.get(a.getCorsoId()), a.getVolteASettimana(), a.getIngressi(), (int) usati, ultimi.get(a.getId()),
                a.getDal(), a.getAl(), sospesi.getOrDefault(a.getId(), List.of())));
        }
        return out;
    }

    List<AbbonamentoBreve> abbonamentiDi(UUID personaId) {
        List<Abbonamento> suoi = abbonamenti.findByPersonaIdOrderByDalDesc(personaId).stream().filter(a -> a.getAnnullatoIl() == null).toList();
        List<UUID> carnet = suoi.stream().filter(Abbonamento::isCarnet).map(Abbonamento::getId).toList();
        Map<UUID, List<IngressoCarnet>> usati = carnet.isEmpty() ? Map.of()
            : ingressi.findByAbbonamentoIdInOrderByIstanteDesc(carnet).stream().collect(Collectors.groupingBy(IngressoCarnet::getAbbonamentoId));
        Map<UUID, String> nomiCorsi = suoi.stream().anyMatch(a -> a.getCorsoId() != null)
            ? frequenze.corsi().stream().collect(Collectors.toMap(Frequenze.CorsoBreve::id, Frequenze.CorsoBreve::nome)) : Map.of();
        Map<UUID, List<Periodo>> sospesi = suoi.isEmpty() ? Map.of()
            : sospensioni.findByAbbonamentoIdInOrderByDal(suoi.stream().map(Abbonamento::getId).toList()).stream().filter(s -> s.getAnnullataIl() == null)
                .collect(Collectors.groupingBy(Sospensione::getAbbonamentoId, Collectors.mapping(s -> new Periodo(s.getId(), s.getDal(), s.getAl(), s.getMotivo(), s.giorniAllungati(), s.getCredito()), Collectors.toList())));
        List<AbbonamentoBreve> out = new ArrayList<>();
        for (Abbonamento a : suoi) {
            List<IngressoCarnet> u = usati.getOrDefault(a.getId(), List.of());
            out.add(new AbbonamentoBreve(a.getId(), a.getTipo(), a.getCorsoId(), a.getCorsoId() == null ? null : nomiCorsi.get(a.getCorsoId()),
                a.getVolteASettimana(), a.getIngressi(), u.size(), u.isEmpty() ? null : u.getFirst().getIstante(), a.getDal(), a.getAl(),
                sospesi.getOrDefault(a.getId(), List.of())));
        }
        return out;
    }

    /**
     * Scala un ingresso dal carnet, salvo rientro (l'ultimo ingresso è di meno di {@code minutiRientro} fa).
     * L'abbonamento si blocca in scrittura: due passaggi simultanei non scalano due volte.
     */
    @Transactional
    public IngressoScalato usaCarnet(UUID abbonamentoId, Instant istante, int minutiRientro, UUID passaggioId) {
        Abbonamento a = abbonamenti.bloccato(abbonamentoId).orElseThrow(() -> new NonTrovato("Carnet non trovato."));
        if (!a.isCarnet()) throw new IllegalArgumentException("Non è un carnet.");
        List<IngressoCarnet> usati = ingressi.findByAbbonamentoIdInOrderByIstanteDesc(List.of(abbonamentoId));
        int totale = a.getIngressi();
        if (!usati.isEmpty() && Duration.between(usati.getFirst().getIstante(), istante).toMinutes() < minutiRientro)
            return new IngressoScalato(EsitoCarnet.RIENTRO, usati.size(), totale);
        if (usati.size() >= totale) return new IngressoScalato(EsitoCarnet.ESAURITO, usati.size(), totale);
        ingressi.saveAndFlush(new IngressoCarnet(abbonamentoId, istante, passaggioId));
        return new IngressoScalato(EsitoCarnet.SCALATO, usati.size() + 1, totale);
    }

}
