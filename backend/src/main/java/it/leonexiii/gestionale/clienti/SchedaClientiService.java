package it.leonexiii.gestionale.clienti;

import it.leonexiii.gestionale.annullamenti.MotiviAnnullamento;
import it.leonexiii.gestionale.condiviso.Importi;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Autorizzazioni;
import it.leonexiii.gestionale.identita.Dispositivi;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.listino.Listino;
import it.leonexiii.gestionale.pagamenti.Pagamenti;
import it.leonexiii.gestionale.pianovasca.Frequenze;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** La scheda cliente per la segreteria: certificati, tesseramenti, abbonamenti, turni frequentati e liste d'attesa. */
@Service
class SchedaClientiService {

    record PersonaDto(UUID id, String nome, String cognome, LocalDate dataNascita, Integer eta) {}

    /**
     * «nonValidoDal» e «nonValidoPerche» (SOSPESO o REVOCATO) se il medico lo ha sospeso o revocato, con chi e quando l'ha
     * segnato. Se lo stato era segnato per errore e si è tolto, restano solo «nonValidoToltoDa» e «nonValidoToltoIl».
     */
    record CertificatoDto(UUID id, String tipo, LocalDate rilasciatoIl, LocalDate scadenza, String note, String firmatoDa, boolean valido,
                          LocalDate nonValidoDal, String nonValidoPerche, String nonValidoSegnatoDa, Instant nonValidoSegnatoIl,
                          String nonValidoToltoDa, Instant nonValidoToltoIl) {}

    /**
     * Una registrazione annullata per errore (certificato, tesseramento o abbonamento), per mostrarla sbiadita nella scheda.
     * tipo: CERTIFICATO, TESSERAMENTO, ABBONAMENTO. dettaglio: il tipo di certificato o di abbonamento, la stagione del
     * tesseramento. «corso» (nome del corso, se l'abbonamento ne ha uno) e «ingressi» (del carnet) sono solo degli
     * abbonamenti, come in {@link AbbonamentoDto}; per certificati e tesseramenti sono {@code null}. «motivoTesto» è solo
     * di tesseramento e abbonamento (mai del certificato). Dal più recente.
     */
    record Annullato(String tipo, UUID id, String dettaglio, String corso, Integer ingressi, LocalDate dal, LocalDate al, Instant annullatoIl,
                     String annullatoDa, String motivoVoce, String motivoTesto) {}

    record TesseramentoDto(UUID id, String stagione, LocalDate dal, LocalDate al, BigDecimal importo, LocalDate pagatoIl, boolean valido) {}

    record AbbonamentoDto(UUID id, String tipo, UUID corsoId, String corso, Integer volteASettimana, Integer ingressi, int usati,
                          Integer residui, Instant ultimoIngresso, LocalDate dal, LocalDate al, LocalDate alEffettivo, List<Clienti.Periodo> sospensioni,
                          boolean sospesoOggi, BigDecimal importo, String note, boolean valido, UUID offertaId, BigDecimal importoListino,
                          String motivoImporto) {}

    record StagioneDto(String stagione, LocalDate dal, LocalDate al, BigDecimal importo) {}

    private static StagioneDto dto(it.leonexiii.gestionale.societa.Societa.Stagione s) {
        return new StagioneDto(s.nome(), s.dal(), s.al(), s.quota());
    }

    record Famiglia(List<Persone.Familiare> tutori, List<Persone.Familiare> assistiti, List<Persone.Familiare> fratelli, List<String> destinatari) {}

    record ConsensoDto(UUID id, String tipo, String firmatoDa, LocalDate datoIl, LocalDate validoFino, boolean email, boolean sms, boolean cartaceo,
                       Instant revocatoIl, boolean valido) {}

    record NuovoConsenso(String tipo, String firmatoDa, LocalDate datoIl, LocalDate validoFino, Boolean email, Boolean sms, Boolean cartaceo) {}

    record ModificaLegame(String relazione, boolean comunicazioni, boolean delegatoRitiro) {}

    record Scheda(PersonaDto persona, Persone.Anagrafica anagrafica, Persone.Contatti contatti, Famiglia famiglia, List<ConsensoDto> consensi,
                  List<CertificatoDto> certificati, List<TesseramentoDto> tesseramenti,
                  List<AbbonamentoDto> abbonamenti, List<Annullato> annullati, List<Frequenze.TurnoFrequentato> turni, List<Frequenze.InAttesa> attesa, StagioneDto stagioneProposta,
                  List<StagioneDto> stagioniTesseramento, List<Clienti.GruppoDi> gruppi,
                  List<it.leonexiii.gestionale.notifiche.Posta.EmailBreve> email) {}

    /** Scheda cliente essenziale di Livello 2 (sola lettura su dispositivo registrato, ADR 0003, ADR 0036). */
    record PersonaEssenziale(UUID id, String nome, String cognome, LocalDate dataNascita, Integer eta, boolean minorenne) {}
    record CertificatoEssenziale(String stato, String tipo, LocalDate scadenza) {}
    record TesseramentoEssenziale(boolean valido, String stagione) {}
    record AbbonamentoEssenziale(UUID id, String tipo, String corso, LocalDate dal, LocalDate al, Integer residui, boolean sospesoOggi) {}
    record TurnoEssenziale(String corso, int giornoSettimana, java.time.LocalTime inizio, java.time.LocalTime fine) {}
    record TutoreEssenziale(String nome, String cognome, String relazione, String telefono, boolean delegatoRitiro) {}
    record SchedaEssenziale(PersonaEssenziale persona, CertificatoEssenziale certificato, TesseramentoEssenziale tesseramento,
                            List<AbbonamentoEssenziale> abbonamenti, List<TurnoEssenziale> turni, List<TutoreEssenziale> tutori) {}

    record ConsultazioneDto(UUID id, UUID personaId, String personaNome, UUID consultataDaId, String consultataDaNome,
                            Instant istante, String livello, UUID dispositivoId, String dispositivoNome) {}

    record NuoviContatti(String email, String telefono) {}

    record NuovoCliente(String nome, String cognome, LocalDate dataNascita) {}

    record NuovoCertificato(String tipo, LocalDate rilasciatoIl, LocalDate scadenza, String note, String firmatoDa) {}

    /**
     * certificato: il certificato medico è arrivato in tempo (lo chiede la regola di sospensione); restituzione: ALLUNGA
     * o BORSELLINO, se la regola lascia scegliere al cliente.
     */
    record NuovaSospensione(LocalDate dal, LocalDate al, String motivo, Boolean certificato, String restituzione) {}

    /** Il corpo, facoltativo, dell'annullo: la voce scelta e, con «Altro», il testo (mai per il certificato). */
    record MotivoAnnullo(UUID motivoId, String testo) {}

    /** {dal, perche}: da quando il certificato non vale più e perché (SOSPESO o REVOCATO). */
    record NonValido(LocalDate dal, String perche) {}

    record NuovoTesseramento(String stagione, LocalDate dal, LocalDate al, BigDecimal importo, LocalDate pagatoIl) {}

    /**
     * Dal listino: offertaId (+ volteASettimana per i corsi, corsoId se l'offerta vale per più corsi), e l'importo solo se
     * diverso da quello proposto (con motivoImporto). Senza offerta: tipo, corso, ingressi e importo scritti a mano.
     */
    record NuovoAbbonamento(String tipo, UUID corsoId, Integer volteASettimana, Integer ingressi, LocalDate dal, LocalDate al, BigDecimal importo, String note,
                            UUID offertaId, String motivoImporto) {}

    /** rimborso: BORSELLINO o DENARO, se la regola di recesso lascia scegliere al cliente. */
    record Termine(LocalDate al, Boolean recesso, String rimborso) {}

    /** Quanto non è più dovuto (rate annullate) e il rimborso accreditato, se c'è. */
    record EsitoTermine(BigDecimal annullato, Listino.Rimborso rimborso) {}

    /** Riga della directory clienti filtrabile (paginata per migliaia di anagrafiche). */
    record VoceElenco(UUID id, String nome, String cognome, LocalDate dataNascita, Integer eta, String email, String telefono,
                      boolean attivo, String certificatoStato, boolean tesserato, BigDecimal debito) {}

    record ElencoClienti(List<VoceElenco> risultati, long totale, int limite, int offset) {}

    private final Persone persone;
    private final Clienti clienti;
    private final Frequenze frequenze;
    private final CertificatoRepository certificati;
    private final TesseramentoRepository tesseramenti;
    private final AbbonamentoRepository abbonamenti;
    private final ConsultazioneRepository consultazioni;
    private final SospensioneRepository sospensioni;
    private final ConsensoRepository consensi;
    private final it.leonexiii.gestionale.notifiche.Posta posta;
    private final Clock orologio;
    private final it.leonexiii.gestionale.societa.Societa societa;
    private final Listino listino;
    private final Autorizzazioni autorizzazioni;
    private final Dispositivi dispositivi;
    private final Pagamenti pagamenti;
    private final MotiviAnnullamento motivi;
    private final it.leonexiii.gestionale.pagamenti.Borsellino borsellino;

    SchedaClientiService(Persone persone, Clienti clienti, Frequenze frequenze, CertificatoRepository certificati, TesseramentoRepository tesseramenti,
                         AbbonamentoRepository abbonamenti, ConsultazioneRepository consultazioni, SospensioneRepository sospensioni,
                         ConsensoRepository consensi, it.leonexiii.gestionale.notifiche.Posta posta, Clock orologio,
                         it.leonexiii.gestionale.societa.Societa societa, Listino listino, Autorizzazioni autorizzazioni, Dispositivi dispositivi,
                         Pagamenti pagamenti, it.leonexiii.gestionale.pagamenti.Borsellino borsellino, MotiviAnnullamento motivi) {
        this.motivi = motivi;
        this.borsellino = borsellino;
        this.pagamenti = pagamenti;
        this.listino = listino;
        this.autorizzazioni = autorizzazioni;
        this.dispositivi = dispositivi;
        this.societa = societa;
        this.consensi = consensi;
        this.posta = posta;
        this.sospensioni = sospensioni;
        this.persone = persone;
        this.clienti = clienti;
        this.frequenze = frequenze;
        this.certificati = certificati;
        this.tesseramenti = tesseramenti;
        this.abbonamenti = abbonamenti;
        this.consultazioni = consultazioni;
        this.orologio = orologio;
    }

    void richiediSchedaCompleta(Utente u) {
        dispositivi.richiediPerSchedaCompleta(u);
    }

    /** Apre la scheda completa e registra chi l'ha aperta (e da quale dispositivo, se registrato). */
    @Transactional
    Scheda scheda(Utente u, UUID personaId) {
        dispositivi.richiediPerSchedaCompleta(u);
        Persone.PersonaScheda p = persona(personaId);
        LocalDate oggi = LocalDate.now(orologio);
        var disp = dispositivi.corrente().orElse(null);
        consultazioni.save(new ConsultazioneScheda(personaId, u.personaId(), orologio.instant(), ConsultazioneScheda.COMPLETA,
            disp == null ? null : disp.id(), disp == null ? null : disp.nome()));
        var tuttiCert = certificati.findByPersonaIdOrderByScadenzaDesc(personaId);
        var tuttiTess = tesseramenti.findByPersonaIdOrderByDalDesc(personaId);
        var tuttiAbb = abbonamenti.findByPersonaIdOrderByDalDesc(personaId);
        var cert = tuttiCert.stream().filter(c -> c.getAnnullatoIl() == null).toList();
        var tess = tuttiTess.stream().filter(t -> t.getAnnullatoIl() == null)
            .map(t -> new TesseramentoDto(t.getId(), t.getStagione(), t.getDal(), t.getAl(), t.getImporto(), t.getPagatoIl(), t.validoIl(oggi))).toList();
        var note = tuttiAbb.stream().filter(a -> a.getAnnullatoIl() == null).toList();
        var abb = clienti.abbonamentiDi(personaId).stream().map(a -> {
            Abbonamento e = note.stream().filter(x -> x.getId().equals(a.id())).findFirst().orElseThrow();
            boolean valido = a.validoIl(oggi) && (!a.carnet() || a.residui() > 0);
            return new AbbonamentoDto(a.id(), a.tipo(), a.corsoId(), a.corso(), a.volteASettimana(), a.ingressi(), a.usati(), a.residui(), a.ultimoIngresso(),
                a.dal(), a.al(), a.alEffettivo(), a.sospensioni(), a.sospesoIl(oggi).isPresent(), e.getImporto(), e.getNote(), valido,
                e.getOffertaId(), e.getImportoListino(), e.getMotivoImporto());
        }).toList();
        // i nomi di chi ha segnato, tolto o annullato, con una sola lettura
        var ids = new java.util.HashSet<UUID>();
        tuttiCert.forEach(c -> { ids.add(c.getAnnullatoDa()); ids.add(c.getNonValidoSegnatoDa()); ids.add(c.getNonValidoToltoDa()); });
        tuttiTess.forEach(t -> ids.add(t.getAnnullatoDa()));
        tuttiAbb.forEach(a -> ids.add(a.getAnnullatoDa()));
        ids.remove(null);
        var nomi = new java.util.HashMap<>(persone.nomiCompleti(ids)); // get(null) con Map.of() darebbe errore
        var certDto = cert.stream().map(c -> new CertificatoDto(c.getId(), c.getTipo(), c.getRilasciatoIl(), c.getScadenza(), c.getNote(), c.getFirmatoDa(),
            c.validoIl(oggi), c.getNonValidoDal(), c.getNonValidoPerche(), nomi.get(c.getNonValidoSegnatoDa()), c.getNonValidoSegnatoIl(),
            nomi.get(c.getNonValidoToltoDa()), c.getNonValidoToltoIl())).toList();
        var annullati = new java.util.ArrayList<Annullato>();
        tuttiCert.stream().filter(c -> c.getAnnullatoIl() != null).forEach(c -> annullati.add(new Annullato("CERTIFICATO", c.getId(), c.getTipo(), null, null,
            c.getRilasciatoIl(), c.getScadenza(), c.getAnnullatoIl(), nomi.get(c.getAnnullatoDa()), c.getMotivoVoce(), null)));
        tuttiTess.stream().filter(t -> t.getAnnullatoIl() != null).forEach(t -> annullati.add(new Annullato("TESSERAMENTO", t.getId(), t.getStagione(), null, null,
            t.getDal(), t.getAl(), t.getAnnullatoIl(), nomi.get(t.getAnnullatoDa()), t.getMotivoVoce(), t.getMotivoTesto())));
        // i nomi dei corsi degli abbonamenti annullati: una sola lettura, la stessa di AbbonamentoDto (nessuna lettura di tabelle altrui)
        var abbAnnullati = tuttiAbb.stream().filter(a -> a.getAnnullatoIl() != null).toList();
        java.util.Map<UUID, String> nomiCorsi = abbAnnullati.stream().anyMatch(a -> a.getCorsoId() != null)
            ? frequenze.corsi().stream().collect(Collectors.toMap(Frequenze.CorsoBreve::id, Frequenze.CorsoBreve::nome)) : java.util.Map.of();
        abbAnnullati.forEach(a -> annullati.add(new Annullato("ABBONAMENTO", a.getId(), a.getTipo(),
            a.getCorsoId() == null ? null : nomiCorsi.get(a.getCorsoId()), a.getIngressi(), a.getDal(), a.getAl(), a.getAnnullatoIl(), nomi.get(a.getAnnullatoDa()), a.getMotivoVoce(), a.getMotivoTesto())));
        annullati.sort(java.util.Comparator.comparing(Annullato::annullatoIl).reversed());
        var daProporre = societa.stagioniDaProporre(oggi).stream().map(SchedaClientiService::dto).toList();
        var proposta = societa.stagioneIl(oggi).map(SchedaClientiService::dto).orElse(daProporre.isEmpty() ? null : daProporre.getFirst());
        Integer eta = p.dataNascita() == null ? null : Period.between(p.dataNascita(), oggi).getYears();
        var famiglia = new Famiglia(persone.tutoriDi(personaId), persone.assistitiDi(personaId), persone.fratelliDi(personaId),
            persone.destinatari(List.of(personaId)).getOrDefault(personaId, List.of()));
        var cons = consensi.findByPersonaIdOrderByDatoIlDesc(personaId).stream().map(c -> new ConsensoDto(c.getId(), c.tipo().name(), c.getFirmatoDa(),
            c.getDatoIl(), c.getValidoFino(), c.isEmail(), c.isSms(), c.isCartaceo(), c.getRevocatoIl(), c.validoIl(oggi))).toList();
        return new Scheda(new PersonaDto(p.id(), p.nome(), p.cognome(), p.dataNascita(), eta), persone.anagrafica(personaId),
            persone.contatti(List.of(personaId)).get(personaId), famiglia, cons,
            certDto, tess, abb, annullati, frequenze.turniDi(personaId, oggi), frequenze.attesaDi(personaId), proposta, daProporre, clienti.gruppiDi(personaId), posta.diPersona(personaId, 10));
    }

    /**
     * Scheda cliente essenziale di Livello 2 (sola lettura su dispositivo registrato, ADR 0003, ADR 0036).
     * Espone solo i dati necessari al banco/atrio: nessun importo, pagamento, codice fiscale o nota sensibile.
     */
    @Transactional
    SchedaEssenziale schedaEssenziale(Utente u, UUID personaId) {
        Dispositivi.DispositivoAttivo disp = dispositivi.richiediPerSchedaEssenziale(u);
        Persone.PersonaScheda p = persona(personaId);
        LocalDate oggi = LocalDate.now(orologio);
        consultazioni.save(new ConsultazioneScheda(personaId, u.personaId(), orologio.instant(), ConsultazioneScheda.ESSENZIALE,
            disp == null ? null : disp.id(), disp == null ? null : disp.nome()));

        Integer eta = p.dataNascita() == null ? null : Period.between(p.dataNascita(), oggi).getYears();
        boolean minorenne = eta != null && eta < 18;
        PersonaEssenziale personaDto = new PersonaEssenziale(p.id(), p.nome(), p.cognome(), p.dataNascita(), eta, minorenne);

        var certAttivi = certificati.findByPersonaIdOrderByScadenzaDesc(personaId).stream()
            .filter(c -> c.getAnnullatoIl() == null).toList();
        CertificatoEssenziale certDto;
        if (certAttivi.isEmpty()) {
            certDto = new CertificatoEssenziale("MANCANTE", null, null);
        } else {
            var valido = certAttivi.stream().filter(c -> c.validoIl(oggi)).findFirst();
            if (valido.isPresent()) {
                var c = valido.get();
                certDto = new CertificatoEssenziale("VALIDO", c.getTipo(), c.getScadenza());
            } else {
                var ultimo = certAttivi.getFirst();
                String stato = ultimo.getNonValidoDal() != null && !oggi.isBefore(ultimo.getNonValidoDal()) ? "NON_VALIDO" : "SCADUTO";
                certDto = new CertificatoEssenziale(stato, ultimo.getTipo(), ultimo.getScadenza());
            }
        }

        var tessAttivi = tesseramenti.findByPersonaIdOrderByDalDesc(personaId).stream()
            .filter(t -> t.getAnnullatoIl() == null).toList();
        var tessValido = tessAttivi.stream().filter(t -> t.validoIl(oggi)).findFirst();
        TesseramentoEssenziale tessDto = tessValido
            .map(t -> new TesseramentoEssenziale(true, t.getStagione()))
            .orElseGet(() -> new TesseramentoEssenziale(false, tessAttivi.isEmpty() ? null : tessAttivi.getFirst().getStagione()));

        List<AbbonamentoEssenziale> abbDto = clienti.abbonamentiDi(personaId).stream()
            .filter(a -> a.validoIl(oggi) && (!a.carnet() || a.residui() > 0))
            .map(a -> new AbbonamentoEssenziale(a.id(), a.tipo(), a.corso(), a.dal(), a.alEffettivo(),
                a.carnet() ? a.residui() : null, a.sospesoIl(oggi).isPresent()))
            .toList();

        List<TurnoEssenziale> turniDto = frequenze.turniDi(personaId, oggi).stream()
            .map(t -> new TurnoEssenziale(t.corso(), t.giornoSettimana(), t.inizio(), t.fine()))
            .toList();

        List<TutoreEssenziale> tutoriDto = persone.tutoriDi(personaId).stream()
            .map(f -> new TutoreEssenziale(f.nome(), f.cognome(), f.relazione(), f.telefono(), f.delegatoRitiro()))
            .toList();

        return new SchedaEssenziale(personaDto, certDto, tessDto, abbDto, turniDto, tutoriDto);
    }

    /** Registro cronologico delle consultazioni delle schede cliente (filtrabile per dispositivo e/o persona). */
    @Transactional(readOnly = true)
    List<ConsultazioneDto> consultazioni(UUID dispositivoId, UUID personaId, int limite) {
        int lim = Math.max(1, Math.min(200, limite));
        var pagina = org.springframework.data.domain.PageRequest.of(0, lim);
        List<ConsultazioneScheda> righe;
        if (dispositivoId != null && personaId != null) {
            righe = consultazioni.findByDispositivoIdAndPersonaIdOrderByIstanteDesc(dispositivoId, personaId, pagina);
        } else if (dispositivoId != null) {
            righe = consultazioni.findByDispositivoIdOrderByIstanteDesc(dispositivoId, pagina);
        } else if (personaId != null) {
            righe = consultazioni.findByPersonaIdOrderByIstanteDesc(personaId, pagina);
        } else {
            righe = consultazioni.findAllByOrderByIstanteDesc(pagina);
        }
        var ids = new java.util.HashSet<UUID>();
        righe.forEach(r -> { ids.add(r.getPersonaId()); ids.add(r.getConsultataDa()); });
        var nomi = new java.util.HashMap<>(persone.nomiCompleti(ids));
        return righe.stream().map(r -> new ConsultazioneDto(
            r.getId(), r.getPersonaId(), nomi.getOrDefault(r.getPersonaId(), "—"),
            r.getConsultataDa(), nomi.getOrDefault(r.getConsultataDa(), "—"),
            r.getIstante(), r.getLivello(), r.getDispositivoId(), r.getDispositivoNome())).toList();
    }

    @Transactional
    Persone.Anagrafica anagrafica(UUID personaId, Persone.ModificaAnagrafica in) {
        return persone.aggiornaAnagrafica(personaId, in);
    }

    @Transactional
    UUID tutore(UUID personaId, Persone.NuovoTutore in) {
        return persone.aggiungiTutore(personaId, in);
    }

    @Transactional
    void modificaLegame(UUID legameId, ModificaLegame in) {
        persone.modificaLegame(legameId, in.relazione(), in.comunicazioni(), in.delegatoRitiro());
    }

    @Transactional
    void chiudiLegame(UUID legameId) {
        persone.chiudiLegame(legameId);
    }

    /** Un consenso firmato (per i minori da un genitore): senza «valido fino» vale finché non si revoca. */
    @Transactional
    UUID consenso(Utente u, UUID personaId, NuovoConsenso in) {
        persona(personaId);
        Consenso.Tipo tipo;
        try {
            tipo = Consenso.Tipo.valueOf(String.valueOf(in.tipo()));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Tipo di consenso non valido: TRATTAMENTO, MARKETING o IMMAGINI.");
        }
        LocalDate dato = in.datoIl() != null ? in.datoIl() : LocalDate.now(orologio);
        return consensi.saveAndFlush(new Consenso(personaId, tipo, in.firmatoDa(), dato, in.validoFino(), Boolean.TRUE.equals(in.email()),
            Boolean.TRUE.equals(in.sms()), Boolean.TRUE.equals(in.cartaceo()), u.personaId(), orologio.instant())).getId();
    }

    @Transactional
    void revocaConsenso(UUID id) {
        consensi.findById(id).orElseThrow(() -> new NonTrovato("Consenso non trovato.")).revoca(orologio.instant());
    }

    @Transactional
    Persone.Contatti contatti(UUID personaId, NuoviContatti in) {
        return persone.aggiornaContatti(personaId, in.email(), in.telefono());
    }

    @Transactional
    PersonaDto nuovoCliente(NuovoCliente in) {
        var p = persone.crea(in.nome(), in.cognome(), in.dataNascita());
        Integer eta = p.dataNascita() == null ? null : Period.between(p.dataNascita(), LocalDate.now(orologio)).getYears();
        return new PersonaDto(p.id(), p.nome(), p.cognome(), p.dataNascita(), eta);
    }

    @Transactional
    UUID nuovoCertificato(Utente u, UUID personaId, NuovoCertificato in) {
        persona(personaId);
        return certificati.saveAndFlush(new CertificatoMedico(personaId, in.tipo() == null ? "NON_AGONISTICO" : in.tipo(), in.rilasciatoIl(), in.scadenza(),
            in.note(), in.firmatoDa(), u.personaId(), orologio.instant())).getId();
    }

    /**
     * Senza stagione si usa quella da proporre oggi (la in corso, o la prossima se manca poco); date e quota vengono dalla
     * stagione impostata dalla società, se non indicate.
     */
    @Transactional
    UUID nuovoTesseramento(Utente u, UUID personaId, NuovoTesseramento in) {
        persona(personaId);
        LocalDate oggi = LocalDate.now(orologio);
        var s = in.stagione() == null || in.stagione().isBlank()
            ? societa.stagioniDaProporre(oggi).stream().findFirst()
            : societa.stagione(in.stagione());
        if (s.isEmpty() && (in.stagione() == null || in.dal() == null || in.al() == null))
            throw new IllegalArgumentException(in.stagione() == null || in.stagione().isBlank()
                ? "Nessuna stagione in corso: aggiungila in «Impostazioni della società»." : "Stagione non trovata: aggiungila in «Impostazioni della società».");
        String nome = s.map(it.leonexiii.gestionale.societa.Societa.Stagione::nome).orElseGet(() -> in.stagione().strip());
        LocalDate dal = in.dal() != null ? in.dal() : s.get().dal();
        LocalDate al = in.al() != null ? in.al() : s.get().al();
        BigDecimal importo = in.importo() != null ? in.importo() : s.map(it.leonexiii.gestionale.societa.Societa.Stagione::quota).orElse(null);
        // con «pagatoIl» è già pagato fuori dal gestionale (es. dati importati); altrimenti la quota diventa un addebito
        UUID id = tesseramenti.saveAndFlush(new Tesseramento(personaId, nome, dal, al, importo, in.pagatoIl(), u.personaId(), orologio.instant())).getId();
        if (in.pagatoIl() == null && importo != null && importo.signum() > 0)
            pagamenti.addebita(List.of(new Pagamenti.NuovoAddebito(personaId, "Quota associativa " + nome, importo, max(dal, oggi),
                Pagamenti.Origine.TESSERAMENTO, id, null, null, null, null)), u.personaId());
        return id;
    }

    @Transactional
    UUID nuovoAbbonamento(Utente u, UUID personaId, NuovoAbbonamento in) {
        return nuovoAbbonamento(u, personaId, in, null);
    }

    /** Come sopra; {@code propostoDalChiamante}: l'importo proposto al posto di quello del listino (solo da altri moduli, mai dal JSON). */
    UUID nuovoAbbonamento(Utente u, UUID personaId, NuovoAbbonamento in, BigDecimal propostoDalChiamante) {
        return nuovoAbbonamento(u, personaId, in, propostoDalChiamante, null, null);
    }

    /**
     * Come sopra; con {@code acconto} la prima rata è l'acconto, con scadenza {@code accontoScadenza} (oggi se è già passata), e le
     * altre rate vengono dalla regola del listino sul residuo (solo da altri moduli, mai dal JSON; solo per le vendite dal listino).
     */
    UUID nuovoAbbonamento(Utente u, UUID personaId, NuovoAbbonamento in, BigDecimal propostoDalChiamante, BigDecimal acconto, LocalDate accontoScadenza) {
        persona(personaId);
        LocalDate dal = in.dal() != null ? in.dal() : LocalDate.now(orologio);
        if (acconto != null && in.offertaId() == null) throw new IllegalArgumentException("L'acconto vale solo per gli abbonamenti venduti dal listino.\nScegli un'offerta del listino: poi vendi di nuovo.");
        if (in.offertaId() != null) return dalListino(u, personaId, dal, in, propostoDalChiamante, acconto, accontoScadenza);
        Abbonamento a;
        if (in.corsoId() != null && frequenze.corsi().stream().noneMatch(c -> c.id().equals(in.corsoId()))) throw new NonTrovato("Corso non trovato.");
        if (Abbonamento.CARNET.equals(in.tipo()))
            a = Abbonamento.carnet(personaId, in.ingressi(), in.corsoId(), dal, in.al(), in.importo(), in.note(), u.personaId(), orologio.instant());
        else if (Abbonamento.CORSO.equals(in.tipo())) {
            a = Abbonamento.corso(personaId, in.corsoId(), in.volteASettimana(), dal, in.al(), in.importo(), in.note(), u.personaId(), orologio.instant());
        } else throw new IllegalArgumentException("Scegli il tipo: abbonamento al corso o carnet.");
        UUID id = abbonamenti.saveAndFlush(a).getId();
        if (in.importo() != null && in.importo().signum() > 0)
            pagamenti.addebita(List.of(new Pagamenti.NuovoAddebito(personaId, descrizione(a, null), in.importo(), dal, Pagamenti.Origine.ABBONAMENTO, id,
                null, null, null, null)), u.personaId());
        return id;
    }

    /** L'importo proposto dal listino per questa persona (con i suoi gruppi) e questa data d'inizio. */
    @Transactional(readOnly = true)
    Listino.Proposta proposta(UUID personaId, UUID offertaId, Integer volte, LocalDate dal) {
        persona(personaId);
        return listino.proponi(offertaId, volte, gruppiDi(personaId), dal != null ? dal : LocalDate.now(orologio));
    }

    /**
     * Venduto dal listino: tipo, corso, ingressi e scadenza vengono dall'offerta. L'importo è quello proposto; se è
     * diverso serve il permesso «Cambiare l'importo proposto» e il motivo.
     */
    private UUID dalListino(Utente u, UUID personaId, LocalDate dal, NuovoAbbonamento in, BigDecimal propostoDalChiamante, BigDecimal acconto, LocalDate accontoScadenza) {
        Listino.Proposta p = listino.proponi(in.offertaId(), in.volteASettimana(), gruppiDi(personaId), dal);
        if (propostoDalChiamante != null)
            p = new Listino.Proposta(p.offertaId(), p.offerta(), p.tipo(), p.volte(), p.listino(), p.prezzoBase(), p.gruppoId(), 0, BigDecimal.ZERO,
                propostoDalChiamante, listino.rate(in.offertaId(), propostoDalChiamante, dal), p.al());
        Listino.OffertaDto o = listino.offerta(in.offertaId());
        BigDecimal importo = in.importo() != null ? in.importo() : p.proposto();
        String motivo = in.motivoImporto() == null || in.motivoImporto().isBlank() ? null : in.motivoImporto().strip();
        if (importo.compareTo(p.proposto()) != 0) {
            if (!autorizzazioni.puo(u, Permesso.SCONTI)) throw new AccessDeniedException("Per cambiare l'importo proposto serve il permesso «Cambiare l'importo proposto».");
            if (motivo == null) throw new IllegalArgumentException("L'importo è diverso da quello proposto (" + Importi.testo(p.proposto()) + "): scrivi il motivo.");
        }
        LocalDate al = in.al() != null ? in.al() : p.al();
        Abbonamento a = switch (o.tipo()) {
            case "CORSO" -> {
                UUID corso = in.corsoId() != null ? in.corsoId() : o.corsi().size() == 1 ? o.corsi().getFirst() : null;
                if (corso == null) throw new IllegalArgumentException("Scegli il corso: l'offerta vale per più corsi.");
                if (!o.corsi().contains(corso)) throw new IllegalArgumentException("Questo corso non è compreso nell'offerta.");
                Integer volte = in.volteASettimana() != null ? in.volteASettimana() : p.volte();
                // prezzo unico → una volta a settimana; «open» → tutti i giorni
                int v = volte == null ? 1 : volte == 0 ? 7 : volte;
                yield Abbonamento.corso(personaId, corso, v, dal, al, importo, in.note(), u.personaId(), orologio.instant());
            }
            case "CARNET" -> Abbonamento.carnet(personaId, o.ingressi(), o.corsoId(), dal, al, importo, in.note(), u.personaId(), orologio.instant());
            default -> throw new IllegalArgumentException("«" + o.nome() + "» non è un abbonamento né un carnet: si addebita con i pagamenti.");
        };
        a.daListino(o.id(), p.proposto(), importo.compareTo(p.proposto()) != 0 ? motivo : null);
        UUID id = abbonamenti.saveAndFlush(a).getId();
        List<Listino.Rata> rate = acconto != null ? listino.rate(o.id(), importo, dal, acconto, accontoScadenza)
            : importo.compareTo(p.proposto()) == 0 ? p.rate() : listino.rate(o.id(), importo, dal);
        addebitaVendita(u, a, id, o.nome(), rate, importo, dal, acconto != null);
        return id;
    }

    /**
     * L'addebito della vendita: in un'unica soluzione all'inizio, o diviso nelle rate del listino. Con l'acconto la rata 1 scade
     * alla data dell'acconto (oggi se è già passata), non all'inizio dell'abbonamento: serve a confermare il posto.
     */
    private void addebitaVendita(Utente u, Abbonamento a, UUID id, String offerta, List<Listino.Rata> rate, BigDecimal importo, LocalDate dal, boolean conAcconto) {
        if (importo.signum() <= 0) return;
        String descr = descrizione(a, offerta);
        LocalDate oggi = LocalDate.now(orologio);
        List<Pagamenti.NuovoAddebito> voci = rate.isEmpty()
            ? List.of(new Pagamenti.NuovoAddebito(a.getPersonaId(), descr, importo, dal, Pagamenti.Origine.ABBONAMENTO, id, a.getOffertaId(), null, null, null))
            : rate.stream().map(r -> new Pagamenti.NuovoAddebito(a.getPersonaId(), descr + " · rata " + r.numero() + " di " + rate.size(), r.importo(),
                conAcconto && r.numero() == 1 ? (r.scadenza() == null ? oggi : max(r.scadenza(), oggi)) : r.scadenza() == null ? dal : max(r.scadenza(), dal),
                Pagamenti.Origine.ABBONAMENTO, id, a.getOffertaId(), r.numero(), rate.size(), null)).toList();
        pagamenti.addebita(voci, u.personaId());
    }

    /** Es. «Delfino Giallo · 2 volte a settimana», «Nuoto libero 10 ingressi · carnet da 10 ingressi». */
    private String descrizione(Abbonamento a, String offerta) {
        String corso = a.getCorsoId() == null ? null
            : frequenze.corsi().stream().filter(c -> c.id().equals(a.getCorsoId())).map(c -> c.nome()).findFirst().orElse(null);
        String cosa = Abbonamento.CARNET.equals(a.getTipo())
            ? "Carnet da " + a.getIngressi() + " ingressi" + (corso == null ? "" : " · " + corso)
            : (corso == null ? "Abbonamento" : corso) + " · " + (a.getVolteASettimana() == 7 ? "open" : a.getVolteASettimana() + (a.getVolteASettimana() == 1 ? " volta" : " volte") + " a settimana");
        String testo = offerta == null || cosa.startsWith(offerta) ? cosa : offerta + " · " + cosa;
        return testo.length() > 200 ? testo.substring(0, 200) : testo;
    }

    private static LocalDate max(LocalDate a, LocalDate b) {
        return a.isAfter(b) ? a : b;
    }

    /** Quanto si rimborserebbe recedendo in quella data, secondo la regola della stagione dell'offerta (vuoto se non c'è). */
    @Transactional(readOnly = true)
    Optional<Listino.Rimborso> recesso(UUID abbonamentoId, LocalDate data) {
        Abbonamento a = abbonamenti.findById(abbonamentoId).orElseThrow(() -> new NonTrovato("Abbonamento non trovato."));
        if (a.getOffertaId() == null) return Optional.empty();
        return listino.recesso(listino.stagioneDi(a.getOffertaId()), pagato(a), data != null ? data : LocalDate.now(orologio));
    }

    /** Quanto è stato pagato: dai pagamenti; per gli abbonamenti di prima dei pagamenti (senza addebiti) l'importo scritto. */
    private BigDecimal pagato(Abbonamento a) {
        if (!pagamenti.haAddebiti(Pagamenti.Origine.ABBONAMENTO, a.getId())) return a.getImporto() == null ? BigDecimal.ZERO : a.getImporto();
        return pagamenti.pagatoPer(Pagamenti.Origine.ABBONAMENTO, a.getId());
    }

    private Set<UUID> gruppiDi(UUID personaId) {
        return clienti.gruppiDi(personaId).stream().filter(Clienti.GruppoDi::verificata).map(Clienti.GruppoDi::gruppoId).collect(Collectors.toSet());
    }

    /**
     * Termina l'abbonamento; con il recesso le rate non ancora pagate non sono più dovute e il rimborso secondo la regola
     * della stagione diventa un credito della persona (andrà nel borsellino). La regola si applica al giorno dell'ultimo giorno.
     */
    @Transactional
    EsitoTermine terminaAbbonamento(Utente u, UUID id, Termine in) {
        return termina(u, id, in.al(), in.al(), Boolean.TRUE.equals(in.recesso()), null, null, in.rimborso());
    }

    /**
     * Il recesso dalle campagne (ADR 0026, fase 4): la regola si applica al {@code giornoRegola}, l'abbonamento finisce
     * all'{@code ultimoGiorno} (anche il giorno prima dell'inizio) e il rimborso può essere corretto con il permesso «Cambiare
     * l'importo proposto» e la nota. Per i valori mancanti vedi {@link #termina}.
     */
    @Transactional
    EsitoTermine recedi(Utente u, UUID id, AbbonamentiListino.Recesso r) {
        return termina(u, id, r.giornoRegola(), r.ultimoGiorno(), true, r.importo(), r.nota(), r.modo());
    }

    /**
     * {@code giornoRegola} e {@code ultimoGiorno} si completano a vicenda; se mancano entrambi vale oggi. Con il recesso un
     * ultimo giorno prima dell'inizio diventa il giorno prima dell'inizio (zero giorni, D7). Tutti i controlli sul rimborso
     * (importo, permesso, nota, dove va) vengono prima di cambiare qualsiasi cosa.
     */
    private EsitoTermine termina(Utente u, UUID id, LocalDate giornoRegola, LocalDate ultimoGiorno, boolean recesso, BigDecimal importoCorretto, String nota,
                                 String modoScelto) {
        Abbonamento a = abbonamenti.findById(id).orElseThrow(() -> new NonTrovato("Abbonamento non trovato."));
        LocalDate oggi = LocalDate.now(orologio);
        LocalDate al = ultimoGiorno != null ? ultimoGiorno : giornoRegola != null ? giornoRegola : oggi;
        LocalDate giorno = giornoRegola != null ? giornoRegola : al;
        if (recesso && al.isBefore(a.getDal())) al = a.getDal().minusDays(1);
        if (!recesso) {
            a.termina(al, false);
            return new EsitoTermine(BigDecimal.ZERO, null);
        }
        BigDecimal pagato = pagato(a);
        Listino.Rimborso r = a.getOffertaId() == null ? null : listino.recesso(listino.stagioneDi(a.getOffertaId()), pagato, giorno).orElse(null);
        BigDecimal proposto = r == null ? BigDecimal.ZERO : r.importo();
        BigDecimal finale = proposto;
        String notaCorrezione = null;
        if (importoCorretto != null && importoCorretto.compareTo(proposto) != 0) {
            if (importoCorretto.scale() > 2) throw new IllegalArgumentException("Il rimborso ha al massimo due decimali.\nScrivi l'importo in euro, con al massimo due decimali.");
            if (importoCorretto.signum() < 0 || importoCorretto.compareTo(pagato) > 0)
                throw new IllegalArgumentException("Il rimborso non può essere più di quanto è stato pagato (" + Importi.testo(pagato) + ") né meno di zero.\nScrivi un importo tra 0 e " + Importi.testo(pagato) + ".");
            if (!autorizzazioni.puo(u, Permesso.SCONTI))
                throw new AccessDeniedException("Per cambiare l'importo del rimborso serve il permesso «Cambiare l'importo proposto».\nChiedi a chi gestisce i ruoli: può dartelo.");
            notaCorrezione = nota == null ? "" : nota.strip();
            if (notaCorrezione.isEmpty()) throw new IllegalArgumentException("Il rimborso è diverso da quello proposto (" + Importi.testo(proposto) + "): scrivi il motivo.\nScrivi la nota: resta nello storico del cliente.");
            if (notaCorrezione.length() > 300) throw new IllegalArgumentException("La nota è troppo lunga.\nAccorciala: al massimo 300 caratteri.");
            finale = importoCorretto;
        }
        String modo = r == null ? Listino.BORSELLINO : r.modo();
        if (Listino.A_SCELTA.equals(modo)) {
            // la regola lascia scegliere al cliente: senza niente da rimborsare non serve chiederlo
            if (finale.signum() > 0 && !(Listino.BORSELLINO.equals(modoScelto) || Listino.DENARO.equals(modoScelto)))
                throw new IllegalArgumentException("Manca dove va il rimborso: la regola lascia scegliere al cliente.\nScegli «Nel borsellino» o «In denaro».");
            modo = finale.signum() > 0 ? modoScelto : Listino.BORSELLINO;
        }
        a.termina(al, true);
        BigDecimal annullato = pagamenti.chiudi(Pagamenti.Origine.ABBONAMENTO, id, "Recesso", "Recesso dal " + data(al.plusDays(1)), u.personaId());
        Listino.Rimborso esito = r == null ? (finale.signum() > 0 ? new Listino.Rimborso(pagato, 0, finale, modo, null) : null) : new Listino.Rimborso(r.base(), r.percentuale(), finale, modo, r.finoAl());
        if (esito == null) return new EsitoTermine(annullato, null);
        String descr = r == null ? "Rimborso per recesso" : "Rimborso per recesso (" + r.percentuale() + "% di " + Importi.testo(r.base()) + ")";
        if (notaCorrezione != null) descr += ": " + Importi.testo(finale) + " invece di " + Importi.testo(proposto) + " · " + notaCorrezione;
        if (descr.length() > 200) descr = descr.substring(0, 200);
        if (finale.signum() > 0 && Listino.BORSELLINO.equals(modo))
            borsellino.accredita(a.getPersonaId(), finale, descr, id, u.personaId());
        else if (finale.signum() > 0)
            pagamenti.addebita(List.of(new Pagamenti.NuovoAddebito(a.getPersonaId(), descr, finale.negate(), al.isBefore(oggi) ? oggi : al, Pagamenti.Origine.RIMBORSO, id,
                a.getOffertaId(), null, null, "Da restituire in denaro")), u.personaId());
        return new EsitoTermine(annullato, esito);
    }

    /** Quanto è stato pagato davvero sull'abbonamento (per il rimborso del recesso). */
    @Transactional(readOnly = true)
    BigDecimal pagatoDi(UUID abbonamentoId) {
        return pagato(abbonamenti.findById(abbonamentoId).orElseThrow(() -> new NonTrovato("Abbonamento non trovato.")));
    }

    /** Il primo giorno di validità dell'abbonamento. */
    @Transactional(readOnly = true)
    LocalDate inizioDi(UUID abbonamentoId) {
        return abbonamenti.findById(abbonamentoId).orElseThrow(() -> new NonTrovato("Abbonamento non trovato.")).getDal();
    }

    /**
     * Annullo a catena fatto dal gestionale, senza utente (es. l'acconto di una campagna non pagato alla scadenza, ADR 0031): l'abbonamento
     * è segnato automatico con la voce di sistema «Acconto non pagato» e il testo, e i suoi addebiti non pagati si annullano con lui.
     * Se ci sono pagamenti non si annulla (409). Già annullato: non cambia niente.
     */
    @Transactional
    void annullaDalGestionale(UUID id, String testo) {
        Abbonamento a = abbonamenti.findById(id).orElseThrow(() -> new NonTrovato("Abbonamento non trovato."));
        if (a.getAnnullatoIl() != null) return;
        var causa = new MotiviAnnullamento.Copia(null, "Acconto non pagato", Testo.breve(testo, 300));
        pagamenti.annullaDi(Pagamenti.Origine.ABBONAMENTO, id, causa, null);
        a.annullaAutomatico(orologio.instant(), causa);
    }

    /**
     * Cosa restituirebbe la regola di sospensione della stagione per uno stop (vuoto se l'abbonamento non viene dal
     * listino, non ha una fine o la regola è spenta: allora si allunga di tutti i giorni sospesi).
     */
    @Transactional(readOnly = true)
    Optional<Listino.Restituzione> restituzione(UUID abbonamentoId, LocalDate dal, LocalDate al, boolean certificato) {
        Abbonamento a = abbonamenti.findById(abbonamentoId).orElseThrow(() -> new NonTrovato("Abbonamento non trovato."));
        if (dal == null || al == null || al.isBefore(dal)) throw new IllegalArgumentException("Indica da quando a quando è sospeso.");
        return restituzione(a, dal, al, certificato);
    }

    private Optional<Listino.Restituzione> restituzione(Abbonamento a, LocalDate dal, LocalDate al, boolean certificato) {
        if (a.getOffertaId() == null || a.getAl() == null) return Optional.empty();
        return listino.sospensione(listino.stagioneDi(a.getOffertaId()), a.getImporto(), a.getDal(), a.getAl(), dal, al, certificato);
    }

    /**
     * Sospende l'abbonamento (es. infortunio): non vale in quei giorni. Quanto si restituisce lo dice la regola di
     * sospensione (giorni in più o credito nel borsellino); senza la regola la scadenza si allunga di tutti i giorni.
     */
    @Transactional
    UUID sospendi(Utente u, UUID abbonamentoId, NuovaSospensione in) {
        Abbonamento a = abbonamenti.findById(abbonamentoId).orElseThrow(() -> new NonTrovato("Abbonamento non trovato."));
        if (a.getAnnullatoIl() != null) throw new IllegalArgumentException("L'abbonamento è annullato.");
        if (in.dal() == null || in.al() == null) throw new IllegalArgumentException("Indica da quando a quando è sospeso.");
        if (in.al().isBefore(in.dal())) throw new IllegalArgumentException("La sospensione finisce prima di iniziare.");
        if (in.dal().isBefore(a.getDal())) throw new IllegalArgumentException("La sospensione inizia prima dell'abbonamento.");
        boolean accavallata = sospensioni.findByAbbonamentoIdInOrderByDal(List.of(abbonamentoId)).stream()
            .anyMatch(x -> x.getAnnullataIl() == null && x.siAccavallaCon(in.dal(), in.al()));
        if (accavallata) throw new it.leonexiii.gestionale.condiviso.Conflitto("Non si può sospendere: c'è già una sospensione in quei giorni.\nScegli altre date: o annulla prima l'altra sospensione.");
        long giorni = java.time.temporal.ChronoUnit.DAYS.between(in.dal(), in.al()) + 1;
        BigDecimal credito = BigDecimal.ZERO;
        Listino.Restituzione r = restituzione(a, in.dal(), in.al(), Boolean.TRUE.equals(in.certificato())).orElse(null);
        if (r != null) {
            String modo = r.modo();
            if (Listino.A_SCELTA.equals(modo)) {
                if (!(Listino.ALLUNGA.equals(in.restituzione()) || Listino.BORSELLINO.equals(in.restituzione())))
                    throw new IllegalArgumentException("Il cliente sceglie come riavere le settimane: allungando l'abbonamento o nel borsellino.");
                modo = in.restituzione();
            }
            giorni = Listino.ALLUNGA.equals(modo) ? r.giorniRestituiti() : 0;
            if (Listino.BORSELLINO.equals(modo)) credito = r.importo();
        }
        Sospensione s = sospensioni.saveAndFlush(new Sospensione(abbonamentoId, in.dal(), in.al(), in.motivo(), u.personaId(), orologio.instant(), giorni, credito));
        if (credito.signum() > 0)
            borsellino.accredita(a.getPersonaId(), credito, "Sospensione dal " + in.dal() + " al " + in.al() + " (" + r.giorniRestituiti() + " giorni)", s.getId(), u.personaId());
        return s.getId();
    }

    /** La sospensione non conta più; il credito che aveva messo nel borsellino si toglie. */
    @Transactional
    void annullaSospensione(Utente u, UUID id) {
        Sospensione s = sospensioni.findById(id).orElseThrow(() -> new NonTrovato("Sospensione non trovata."));
        if (s.getAnnullataIl() != null) return;
        s.annulla(orologio.instant(), u.personaId());
        if (s.getCredito().signum() > 0) {
            Abbonamento a = abbonamenti.findById(s.getAbbonamentoId()).orElseThrow(() -> new NonTrovato("Abbonamento non trovato."));
            borsellino.stornaAccredito(a.getPersonaId(), s.getCredito(), "Sospensione annullata: si toglie il credito", u.personaId());
        }
    }

    /**
     * Per gli errori di inserimento: la riga resta nello storico ma non conta più, con chi l'ha annullata e, se c'è, il
     * motivo (voce facoltativa; il testo libero solo con «Altro», mai per il certificato: potrebbe contenere dati sulla salute).
     * Gli addebiti non pagati di un abbonamento o tesseramento annullato si annullano con lui, col suo motivo.
     */
    @Transactional
    void annulla(Utente u, String cosa, UUID id, MotivoAnnullo motivo) {
        Instant ora = orologio.instant();
        UUID voce = motivo == null ? null : motivo.motivoId();
        String testo = motivo == null ? null : motivo.testo();
        switch (cosa) {
            case "certificati" -> {
                var c = certificati.findById(id).orElseThrow(() -> new NonTrovato("Certificato non trovato."));
                c.annulla(ora, u.personaId(), motivi.scelto(MotiviAnnullamento.Ambito.CERTIFICATO, voce, testo, false));
            }
            case "tesseramenti" -> {
                var t = tesseramenti.findById(id).orElseThrow(() -> new NonTrovato("Tesseramento non trovato."));
                var copia = motivi.scelto(MotiviAnnullamento.Ambito.TESSERAMENTO, voce, testo, false);
                pagamenti.annullaDi(Pagamenti.Origine.TESSERAMENTO, id, copia, u.personaId());
                t.annulla(ora, u.personaId(), copia);
            }
            case "abbonamenti" -> {
                var a = abbonamenti.findById(id).orElseThrow(() -> new NonTrovato("Abbonamento non trovato."));
                var copia = motivi.scelto(MotiviAnnullamento.Ambito.ABBONAMENTO, voce, testo, false);
                pagamenti.annullaDi(Pagamenti.Origine.ABBONAMENTO, id, copia, u.personaId());
                a.annulla(ora, u.personaId(), copia);
            }
            default -> throw new NonTrovato("Non trovato.");
        }
    }

    /**
     * Il medico ha sospeso o revocato il certificato: da {@code dal} non vale più (tornello, scadenze e promemoria lo
     * contano come scaduto) e non torna valido, serve un certificato nuovo. Non è un annullamento: resta nello storico.
     */
    @Transactional
    void segnaNonValido(Utente u, UUID id, NonValido in) {
        var c = certificati.findById(id).orElseThrow(() -> new NonTrovato("Certificato non trovato."));
        if (in == null || in.dal() == null) throw new IllegalArgumentException("Indica da quando il certificato non vale più.");
        if (!CertificatoMedico.SOSPESO.equals(in.perche()) && !CertificatoMedico.REVOCATO.equals(in.perche()))
            throw new IllegalArgumentException("Scegli se il certificato è sospeso o revocato.");
        if (c.getRilasciatoIl() != null && in.dal().isBefore(c.getRilasciatoIl()))
            throw new IllegalArgumentException("La data è prima del rilascio del certificato (" + data(c.getRilasciatoIl()) + "): controllala.");
        if (c.getAnnullatoIl() != null)
            throw new it.leonexiii.gestionale.condiviso.Conflitto("Non si può segnare: il certificato è annullato.\nSegna lo stato su un certificato che non sia annullato.");
        if (c.nonValido())
            throw new it.leonexiii.gestionale.condiviso.Conflitto("Non si può segnare: il certificato non è più valido dal " + data(c.getNonValidoDal()) + ".\nSe lo avevi segnato per errore, toglilo e segnalo di nuovo.");
        c.segnaNonValido(in.dal(), in.perche(), u.personaId(), orologio.instant());
    }

    /** Lo stato «non più valido» era stato segnato per errore: il certificato torna a valere fino alla sua scadenza. Senza stato non fa niente. */
    @Transactional
    void togliNonValido(Utente u, UUID id) {
        certificati.findById(id).orElseThrow(() -> new NonTrovato("Certificato non trovato.")).togliNonValido(u.personaId(), orologio.instant());
    }

    /**
     * Directory clienti filtrabile e paginata (tutti, attivi, debito, certificato scaduto/assente su attivi, minori).
     * Rispetta i confini di Spring Modulith: ogni modulo legge solo le proprie tabelle.
     */
    @Transactional(readOnly = true)
    ElencoClienti elenco(String q, String filtro, int limite, int offset) {
        LocalDate oggi = LocalDate.now(orologio);
        String f = filtro == null ? "tutti" : filtro.strip().toLowerCase(java.util.Locale.ROOT);
        boolean soloMinori = "minori".equals(f);
        java.util.Map<UUID, Pagamenti.Arretrato> arretrati = null;
        java.util.Collection<UUID> soloIds = null;

        switch (f) {
            case "attivi" -> soloIds = abbonamenti.personeAttive(oggi);
            case "debito" -> {
                arretrati = pagamenti.arretrati(oggi);
                soloIds = arretrati.keySet();
            }
            case "certificato" -> {
                Set<UUID> validi = Set.copyOf(certificati.personeConCertificatoValido(oggi));
                soloIds = abbonamenti.personeAttive(oggi).stream().filter(id -> !validi.contains(id)).toList();
            }
            default -> { /* tutti o minori */ }
        }

        Persone.RisultatoRicerca pagina = persone.elencoPaginato(q, soloMinori, soloIds, limite, offset, oggi);
        if (pagina.risultati().isEmpty()) {
            return new ElencoClienti(List.of(), pagina.totale(), pagina.limite(), pagina.offset());
        }

        List<UUID> ids = pagina.risultati().stream().map(Persone.PersonaRicerca::id).toList();
        Set<UUID> attivi = Set.copyOf(abbonamenti.personeAttiveTra(ids, oggi));
        Set<UUID> tesserati = Set.copyOf(tesseramenti.personeTesserateTra(ids, oggi));
        java.util.Map<UUID, List<CertificatoMedico>> certPerPersona = certificati.findByPersonaIdInAndAnnullatoIlIsNull(ids).stream()
            .collect(Collectors.groupingBy(CertificatoMedico::getPersonaId));
        if (arretrati == null) arretrati = pagamenti.arretrati(oggi);
        java.util.Map<UUID, Pagamenti.Arretrato> debiti = arretrati;

        List<VoceElenco> voci = pagina.risultati().stream().map(p -> {
            Integer etaVal = p.dataNascita() == null ? null : Period.between(p.dataNascita(), oggi).getYears();
            List<CertificatoMedico> certs = certPerPersona.getOrDefault(p.id(), List.of());
            String certStato;
            if (certs.isEmpty()) certStato = "ASSENTE";
            else if (certs.stream().anyMatch(c -> !c.getScadenza().isBefore(oggi) && (c.getNonValidoDal() == null || c.getNonValidoDal().isAfter(oggi))))
                certStato = "VALIDO";
            else certStato = "SCADUTO";
            Pagamenti.Arretrato arr = debiti.get(p.id());
            BigDecimal deb = arr == null ? BigDecimal.ZERO : arr.importo();
            return new VoceElenco(p.id(), p.nome(), p.cognome(), p.dataNascita(), etaVal, p.email(), p.telefono(),
                attivi.contains(p.id()), certStato, tesserati.contains(p.id()), deb);
        }).toList();

        return new ElencoClienti(voci, pagina.totale(), pagina.limite(), pagina.offset());
    }

    private static String data(LocalDate d) {
        return d.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"));
    }

    private Persone.PersonaScheda persona(UUID id) {
        var p = persone.schede(List.of(id)).get(id);
        if (p == null) throw new NonTrovato("Persona non trovata.");
        return p;
    }
}
