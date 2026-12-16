package it.leonexiii.gestionale.staff;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.PersonaBreve;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.struttura.Impianti;
import java.math.BigDecimal;
import java.text.Normalizer;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Ciò che oggi sono le sezioni e le righe dell'Excel dei turni: mansioni, postazioni e le tariffe orarie.
 * Lo gestiscono coordinatori (del loro impianto) e admin. Postazioni e mansioni si eliminano sempre (ADR 0030):
 * lo storico dei turni ne tiene la copia, si ferma solo ciò che è ancora in corso (turni da adesso in poi, richieste
 * aperte, settimane tipo) e l'utente lo conferma nella finestra delle conseguenze. Le tariffe non si eliminano:
 * si chiudono con una data di fine o si correggono.
 */
@Service
class AnagraficheService {

    record ImpiantoDto(UUID id, String nome) {}

    record SpazioDto(UUID id, UUID impiantoId, String nome, String tipo) {}

    /**
     * oreSettimanali: quante ore a settimana va coperta (null = non indicato). I campi dell'eliminazione sono null
     * dove l'utente non può modificare: eliminabile è sempre true (si elimina sempre), eliminazionePesante dice se serve
     * la finestra con le conseguenze, turni sono quelli che restano nello storico, turniFuturi quelli da adesso in poi.
     */
    record PostazioneGestioneDto(UUID id, UUID mansioneId, String nome, UUID spazioId, int ordine, boolean attiva, String soloSesso, BigDecimal oreSettimanali,
                                 Boolean eliminabile, String motivoBlocco, Boolean eliminazionePesante, Long turni, Long turniFuturi) {}

    /** coordinatori: chi coordina il gruppo di staff e ne vede le ore (ADR 0022). I campi dell'eliminazione come per la postazione. */
    record MansioneDto(UUID id, UUID impiantoId, String codice, String nome, String voceFoglioOre, List<PostazioneGestioneDto> postazioni,
                       List<PersonaBreve> coordinatori, Boolean eliminabile, String motivoBlocco, Boolean eliminazionePesante, Long turni) {}

    /** Cosa succede eliminando una postazione (GET …/eliminazione). */
    record EliminazionePostazione(String nome, boolean pesante, boolean bloccata, String motivoBlocco, long turniPassati, long turniFuturi,
                                  long turniFuturiAssegnati, long richiesteAperte, long righeSettimaneTipo, List<String> conseguenze) {}

    /** Cosa succede eliminando una mansione (GET …/eliminazione). */
    record EliminazioneMansione(String nome, boolean pesante, boolean bloccata, String motivoBlocco, int postazioni, List<String> nomiPostazioni,
                                long turniPassati, long turniFuturi, long turniFuturiAssegnati, long richiesteAperte, long righeSettimaneTipo,
                                int tariffe, int coordinatori, List<String> conseguenze, List<String> coordinatoriSenzaGruppi) {}

    /** coordinatori null = non cambiano. */
    record MansioneInput(UUID impiantoId, String nome, String voceFoglioOre, List<UUID> coordinatori) {}

    /** soloSesso: «M», «F» o null (chiunque); oreSettimanali: null = non indicato. */
    record PostazioneInput(String nome, UUID spazioId, Boolean attiva, String soloSesso, BigDecimal oreSettimanali) {}

    /** Esito di una modifica alla postazione: quanti turni futuri restano su una postazione disattivata. */
    record EsitoPostazione(PostazioneGestioneDto postazione, long turniFuturi) {}

    record TariffaDto(UUID id, UUID mansioneId, String mansione, PersonaBreve persona, BigDecimal euroOra, LocalDate dal, LocalDate al) {}

    record NuovaTariffa(UUID mansioneId, UUID personaId, BigDecimal euroOra, LocalDate dal) {}

    record CorrezioneTariffa(BigDecimal euroOra, LocalDate al) {}

    private final MansioneRepository mansioni;
    private final PostazioneRepository postazioni;
    private final TariffaRepository tariffe;
    private final TurnoRepository turni;
    private final Impianti impianti;
    private final Persone persone;
    private final Permessi permessi;
    private final ModelloFoglioOre foglioOre;
    private final RichiestaRepository richieste;
    private final ModelloRepository modelli;
    private final Clock orologio;
    private final CoordinatoreSenzaGruppiRepository senzaGruppi;
    private final AvvisiRichieste avvisiRichieste;

    AnagraficheService(MansioneRepository mansioni, PostazioneRepository postazioni, TariffaRepository tariffe, TurnoRepository turni,
                       Impianti impianti, Persone persone, Permessi permessi, ModelloFoglioOre foglioOre, RichiestaRepository richieste,
                       ModelloRepository modelli, Clock orologio, CoordinatoreSenzaGruppiRepository senzaGruppi, AvvisiRichieste avvisiRichieste) {
        this.avvisiRichieste = avvisiRichieste;
        this.senzaGruppi = senzaGruppi;
        this.richieste = richieste;
        this.modelli = modelli;
        this.orologio = orologio;
        this.foglioOre = foglioOre;
        this.mansioni = mansioni;
        this.postazioni = postazioni;
        this.tariffe = tariffe;
        this.turni = turni;
        this.impianti = impianti;
        this.persone = persone;
        this.permessi = permessi;
    }

    @Transactional(readOnly = true)
    List<ImpiantoDto> impianti(Utente u) {
        Set<UUID> gestiti = permessi.impianti(u, Permesso.PIANIFICAZIONE, Permesso.ANAGRAFICHE_STAFF);
        return impianti.tutti().stream().filter(i -> gestiti.contains(i.id())).map(i -> new ImpiantoDto(i.id(), i.nome())).toList();
    }

    @Transactional(readOnly = true)
    List<SpazioDto> spazi(Utente u) {
        return impianti.spazi(permessi.impianti(u, Permesso.PIANIFICAZIONE, Permesso.ANAGRAFICHE_STAFF)).stream()
            .map(s -> new SpazioDto(s.id(), s.impiantoId(), s.nome(), s.tipo())).toList();
    }

    // ── Mansioni e postazioni ───────────────────────────────────────────────

    private List<PersonaBreve> coordinatori(Mansione m) {
        if (m.getCoordinatori().isEmpty()) return List.of();
        Map<UUID, String> nomi = persone.nomiCompleti(m.getCoordinatori());
        return m.getCoordinatori().stream().map(id -> new PersonaBreve(id, nomi.getOrDefault(id, "?")))
            .sorted(java.util.Comparator.comparing(PersonaBreve::nome)).toList();
    }

    private java.util.Set<UUID> coordinatoriValidi(List<UUID> ids) {
        java.util.Set<UUID> scelti = new java.util.HashSet<>(ids);
        if (scelti.size() > 10) throw new IllegalArgumentException("Al massimo 10 coordinatori per gruppo.");
        Map<UUID, String> nomi = persone.nomiCompleti(scelti);
        if (!nomi.keySet().containsAll(scelti)) throw new IllegalArgumentException("Coordinatore non trovato.");
        return scelti;
    }

    /** I numeri di una postazione che servono all'eliminazione (ADR 0030). */
    private record ContiPostazione(long turni, long futuri, long futuriAssegnati, long richieste, long righe, long passati) {
        static final ContiPostazione VUOTI = new ContiPostazione(0, 0, 0, 0, 0, 0);

        /** I turni che restano nello storico: tutti tranne quelli futuri pianificati. */
        long storico() { return turni - futuri; }

        /** C'è qualcosa «in corso»: serve la finestra con le conseguenze. */
        boolean pesante() { return futuri > 0 || richieste > 0 || righe > 0; }
    }

    private LocalDateTime adesso() {
        return LocalDateTime.now(orologio);
    }

    /** I numeri delle postazioni indicate, con query raggruppate (niente N+1). */
    private Map<UUID, ContiPostazione> conti(Collection<UUID> ids) {
        Map<UUID, ContiPostazione> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        LocalDateTime ora = adesso();
        Map<UUID, long[]> perTurni = new HashMap<>();
        for (Object[] r : turni.contiPerPostazione(ids, ora.toLocalDate(), ora.toLocalTime()))
            perTurni.put((UUID) r[0], new long[] {((Number) r[1]).longValue(), ((Number) r[2]).longValue(), ((Number) r[3]).longValue(), ((Number) r[4]).longValue()});
        Map<UUID, Set<UUID>> perRichieste = new HashMap<>();
        for (Object[] r : richieste.apertePerTurno(ids, StatoRichiesta.APERTE)) perRichieste.computeIfAbsent((UUID) r[0], k -> new HashSet<>()).add((UUID) r[1]);
        for (Object[] r : richieste.apertePerTurnoCollega(ids, StatoRichiesta.APERTE)) perRichieste.computeIfAbsent((UUID) r[0], k -> new HashSet<>()).add((UUID) r[1]);
        Map<UUID, Long> perRighe = new HashMap<>();
        for (Object[] r : modelli.righePerPostazione(ids)) perRighe.put((UUID) r[0], ((Number) r[1]).longValue());
        for (UUID id : ids) {
            long[] t = perTurni.getOrDefault(id, new long[4]);
            out.put(id, new ContiPostazione(t[0], t[1], t[2], perRichieste.getOrDefault(id, Set.of()).size(), perRighe.getOrDefault(id, 0L), t[3]));
        }
        return out;
    }

    /** Per mansione: [tutti i turni, quelli futuri pianificati, quelli già passati]. */
    private Map<UUID, long[]> contiMansioni(Collection<UUID> ids) {
        Map<UUID, long[]> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        LocalDateTime ora = adesso();
        for (Object[] r : turni.contiPerMansione(ids, ora.toLocalDate(), ora.toLocalTime()))
            out.put((UUID) r[0], new long[] {((Number) r[1]).longValue(), ((Number) r[2]).longValue(), ((Number) r[3]).longValue()});
        return out;
    }

    @Transactional(readOnly = true)
    List<MansioneDto> mansioni(Utente u) {
        Set<UUID> gestiti = permessi.impianti(u, Permesso.PIANIFICAZIONE, Permesso.ANAGRAFICHE_STAFF);
        if (gestiti.isEmpty()) return List.of();
        Set<UUID> modificabili = permessi.impianti(u, Permesso.ANAGRAFICHE_STAFF);
        List<Postazione> tutte = postazioni.diImpianti(gestiti);
        List<Mansione> elenco = mansioni.findByImpiantoIdInOrderByNome(gestiti);
        Map<UUID, ContiPostazione> conti = conti(tutte.stream().filter(p -> modificabili.contains(p.getMansione().getImpiantoId())).map(Postazione::getId).toList());
        Map<UUID, long[]> perMansione = contiMansioni(elenco.stream().filter(m -> modificabili.contains(m.getImpiantoId())).map(Mansione::getId).toList());
        var postazioniDi = tutte.stream().collect(java.util.stream.Collectors.groupingBy(p -> p.getMansione().getId()));
        return elenco.stream().map(m -> mansioneDto(m, postazioniDi.getOrDefault(m.getId(), List.of()), modificabili.contains(m.getImpiantoId()), conti, perMansione)).toList();
    }

    private MansioneDto mansioneDto(Mansione m, List<Postazione> sue, boolean modifica, Map<UUID, ContiPostazione> conti, Map<UUID, long[]> perMansione) {
        long[] t = perMansione.getOrDefault(m.getId(), new long[3]);
        return new MansioneDto(m.getId(), m.getImpiantoId(), m.getCodice(), m.getNome(), m.getVoceFoglioOre(),
            sue.stream().map(p -> dto(p, modifica ? conti.getOrDefault(p.getId(), ContiPostazione.VUOTI) : null)).toList(), coordinatori(m),
            modifica ? Boolean.TRUE : null, null, modifica ? !sue.isEmpty() || t[0] > 0 : null, modifica ? t[0] - t[1] : null);
    }

    /** La mansione com'è adesso, per chi può modificarla (risposta di creazione e modifica). */
    private MansioneDto mansioneCompleta(Mansione m) {
        List<Postazione> sue = postazioni.diImpianti(Set.of(m.getImpiantoId())).stream().filter(p -> p.getMansione().getId().equals(m.getId())).toList();
        return mansioneDto(m, sue, true, conti(sue.stream().map(Postazione::getId).toList()), contiMansioni(List.of(m.getId())));
    }

    @Transactional
    MansioneDto creaMansione(Utente u, MansioneInput in) {
        if (in.impiantoId() == null) throw new IllegalArgumentException("Scegli l'impianto.");
        permessi.richiedi(u, Permesso.ANAGRAFICHE_STAFF, in.impiantoId());
        String nome = Testi.obbligatorio(in.nome(), "il nome della mansione", 120);
        String codice = codiceLibero(in.impiantoId(), codice(nome));
        Mansione nuova = new Mansione(in.impiantoId(), codice, nome);
        nuova.voceFoglioOre(foglioOre.voceValida(in.voceFoglioOre()));
        if (in.coordinatori() != null) nuova.coordinatori(coordinatoriValidi(in.coordinatori()));
        Mansione salvata = mansioni.saveAndFlush(nuova);
        tornanoCoordinatori(salvata.getImpiantoId(), salvata.getCoordinatori());
        return mansioneCompleta(salvata);
    }

    @Transactional
    MansioneDto rinominaMansione(Utente u, UUID id, MansioneInput in) {
        Mansione m = mansione(u, id);
        m.rinomina(in.nome());
        m.voceFoglioOre(foglioOre.voceValida(in.voceFoglioOre()));
        if (in.coordinatori() != null) {
            Set<UUID> prima = m.getCoordinatori();
            m.coordinatori(coordinatoriValidi(in.coordinatori()));
            Set<UUID> tolti = new HashSet<>(prima);
            tolti.removeAll(m.getCoordinatori());
            tornanoCoordinatori(m.getImpiantoId(), m.getCoordinatori());
            restanoSenzaGruppi(m.getImpiantoId(), tolti, m.getId());
        }
        return mansioneCompleta(m);
    }

    @Transactional
    PostazioneGestioneDto creaPostazione(Utente u, UUID mansioneId, PostazioneInput in) {
        Mansione m = mansione(u, mansioneId);
        controllaSpazio(in.spazioId(), m.getImpiantoId());
        Postazione p = new Postazione(m, in.nome(), in.spazioId(), postazioni.ultimoOrdine(m.getImpiantoId()) + 1);
        p.riservaA(in.soloSesso());
        p.oreSettimanali(in.oreSettimanali());
        return dto(postazioni.saveAndFlush(p), ContiPostazione.VUOTI);
    }

    @Transactional
    EsitoPostazione modificaPostazione(Utente u, UUID id, PostazioneInput in) {
        Postazione p = postazione(u, id);
        controllaSpazio(in.spazioId(), p.getMansione().getImpiantoId());
        boolean attiva = in.attiva() == null ? p.isAttiva() : in.attiva();
        p.modifica(in.nome(), in.spazioId(), attiva);
        p.riservaA(in.soloSesso());
        p.oreSettimanali(in.oreSettimanali());
        long futuri = attiva ? 0 : turni.futuriSuPostazione(id, LocalDate.now(orologio));
        return new EsitoPostazione(dto(p, conti(List.of(id)).getOrDefault(id, ContiPostazione.VUOTI)), futuri);
    }

    /**
     * Nuovo ordine delle postazioni (è l'ordine delle righe nella pianificazione): deve contenere, una volta sola, tutte
     * le postazioni dell'impianto della prima, così l'ordine si salva in un colpo solo e resta coerente.
     */
    @Transactional
    List<MansioneDto> ordinaPostazioni(Utente u, List<UUID> ids) {
        String errore = "L'ordine deve contenere, una volta sola, tutte le postazioni dell'impianto.";
        if (ids == null || ids.isEmpty()) throw new IllegalArgumentException(errore);
        List<Postazione> elenco = postazioni.findAllById(ids);
        if (elenco.size() != Set.copyOf(ids).size()) throw new NonTrovato("Postazione non trovata.");
        Postazione prima = elenco.stream().filter(p -> p.getId().equals(ids.getFirst())).findFirst().orElseThrow();
        UUID impianto = prima.getMansione().getImpiantoId();
        permessi.richiedi(u, Permesso.ANAGRAFICHE_STAFF, impianto);
        Set<UUID> dellImpianto = postazioni.diImpianti(Set.of(impianto)).stream().map(Postazione::getId).collect(java.util.stream.Collectors.toSet());
        if (ids.size() != Set.copyOf(ids).size() || !dellImpianto.equals(Set.copyOf(ids))) throw new IllegalArgumentException(errore);
        Map<UUID, Postazione> perId = new HashMap<>();
        elenco.forEach(p -> perId.put(p.getId(), p));
        for (int i = 0; i < ids.size(); i++) perId.get(ids.get(i)).ordina(i + 1);
        postazioni.flush();
        return mansioni(u);
    }

    // ── Eliminazione (ADR 0030) ─────────────────────────────────────────────

    @Transactional(readOnly = true)
    EliminazionePostazione eliminazionePostazione(Utente u, UUID id) {
        Postazione p = postazione(u, id);
        ContiPostazione c = conti(List.of(id)).getOrDefault(id, ContiPostazione.VUOTI);
        return new EliminazionePostazione(p.getNome(), c.pesante(), false, null, c.passati(), c.futuri(), c.futuriAssegnati(), c.richieste(), c.righe(),
            conseguenze(c.futuri(), c.futuriAssegnati(), c.richieste(), c.righe(), List.of(), 0, 0, c.passati(), p.getNome()));
    }

    /**
     * Elimina la postazione. Se c'è qualcosa in corso serve {@code pesante}; allora, in una transazione, annulla i turni da
     * adesso in poi, chiude le richieste aperte e toglie le righe delle settimane tipo. I turni passati restano, con il
     * nome della postazione.
     */
    @Transactional
    void eliminaPostazione(Utente u, UUID id, boolean pesante) {
        // bloccata prima di contare: un turno o una riga creati nel frattempo aspettano la fine e poi falliscono in modo pulito
        Postazione p = postazione(u, id, true);
        ContiPostazione c = conti(List.of(id)).getOrDefault(id, ContiPostazione.VUOTI);
        if (c.pesante() && !pesante) {
            List<String> parti = new ArrayList<>();
            if (c.futuri() > 0) parti.add(n(c.futuri()) + (c.futuri() == 1 ? " turno" : " turni") + " da adesso in poi");
            if (c.richieste() > 0) parti.add(n(c.richieste()) + (c.richieste() == 1 ? " richiesta aperta" : " richieste aperte"));
            if (c.righe() > 0) parti.add(n(c.righe()) + (c.righe() == 1 ? " riga" : " righe") + " nelle settimane tipo");
            throw bloccoPesante(p.getNome(), unisci(parti));
        }
        rimuovi(p);
    }

    @Transactional(readOnly = true)
    EliminazioneMansione eliminazioneMansione(Utente u, UUID id) {
        Mansione m = mansione(u, id);
        List<Postazione> sue = postazioniDi(m);
        List<UUID> ids = sue.stream().map(Postazione::getId).toList();
        Map<UUID, ContiPostazione> conti = conti(ids);
        long futuri = 0, assegnati = 0, righe = 0;
        for (ContiPostazione c : conti.values()) {
            futuri += c.futuri();
            assegnati += c.futuriAssegnati();
            righe += c.righe();
        }
        // una richiesta di scambio può toccare due postazioni della stessa mansione: si conta una volta sola
        long aperte = ids.isEmpty() ? 0 : richieste.apertePerPostazioni(ids, StatoRichiesta.APERTE).size();
        long[] t = contiMansioni(List.of(id)).getOrDefault(id, new long[3]);
        long passati = t[2];
        int nTariffe = tariffe.findByMansioneIdIn(List.of(id)).size();
        int nCoordinatori = m.getCoordinatori().size();
        List<String> nomi = sue.stream().map(Postazione::getNome).toList();
        boolean pesante = !sue.isEmpty() || t[0] > 0;
        List<String> senza = senzaGruppiDopo(m);
        return new EliminazioneMansione(m.getNome(), pesante, false, null, sue.size(), nomi, passati, futuri, assegnati, aperte, righe, nTariffe, nCoordinatori,
            conseguenze(futuri, assegnati, aperte, righe, nomi, nCoordinatori, nTariffe, passati, m.getNome()), senza);
    }

    /** I nomi dei coordinatori della mansione che, senza di lei, non coordinerebbero più niente nell'impianto. */
    private List<String> senzaGruppiDopo(Mansione m) {
        Set<UUID> ids = soloQui(m.getImpiantoId(), m.getCoordinatori(), m.getId());
        if (ids.isEmpty()) return List.of();
        Map<UUID, String> nomi = persone.nomiCompleti(ids);
        return ids.stream().map(id -> nomi.getOrDefault(id, "?")).sorted().toList();
    }

    /** Fra le persone indicate, quelle che nell'impianto non coordinano nessuna mansione oltre a {@code tranne}. */
    private Set<UUID> soloQui(UUID impianto, Collection<UUID> persone, UUID tranne) {
        if (persone.isEmpty()) return Set.of();
        Set<UUID> restano = new HashSet<>(persone);
        for (Mansione altra : mansioni.findByImpiantoIdInOrderByNome(Set.of(impianto)))
            if (!altra.getId().equals(tranne)) restano.removeAll(altra.getCoordinatori());
        // la direzione (chi ha «Ruoli e permessi», admin compresi) non resta mai senza gruppi
        restano.removeIf(id -> this.persone.puo(id, Permesso.RUOLI, impianto));
        return restano;
    }

    /** Le persone che non coordinano più nessuna mansione dell'impianto non diventano «direzione» (ADR 0022). */
    private void restanoSenzaGruppi(UUID impianto, Collection<UUID> persone, UUID tranne) {
        Set<UUID> senza = soloQui(impianto, persone, tranne);
        if (senza.isEmpty()) return;
        Set<UUID> gia = senzaGruppi.findByImpiantoIdAndPersonaIdIn(impianto, senza).stream()
            .map(CoordinatoreSenzaGruppi::getPersonaId).collect(java.util.stream.Collectors.toSet());
        senza.stream().filter(p -> !gia.contains(p)).forEach(p -> senzaGruppi.save(new CoordinatoreSenzaGruppi(impianto, p)));
        senzaGruppi.flush();
    }

    /** Chi torna a coordinare una mansione dell'impianto non è più «senza gruppi». */
    private void tornanoCoordinatori(UUID impianto, Collection<UUID> persone) {
        if (persone.isEmpty()) return;
        senzaGruppi.deleteAll(senzaGruppi.findByImpiantoIdAndPersonaIdIn(impianto, persone));
        senzaGruppi.flush();
    }

    /**
     * Elimina la mansione, sempre. Con postazioni o turni serve {@code pesante}: le sue postazioni si eliminano con lei (con
     * le stesse regole), i turni passati tengono nome e colonna del foglio ore, le tariffe restano nello storico (ore e
     * compensi dei mesi passati non cambiano) e i coordinatori non coordinano più il gruppo.
     */
    @Transactional
    void eliminaMansione(Utente u, UUID id, boolean pesante) {
        // la mansione e le sue postazioni si bloccano prima di contare (postazioni, turni e righe nuovi aspettano)
        Mansione m = mansione(u, id, true);
        List<Postazione> sue = postazioniDi(m);
        sue.forEach(p -> postazioni.bloccata(p.getId()));
        long[] t = contiMansioni(List.of(id)).getOrDefault(id, new long[3]);
        if ((!sue.isEmpty() || t[0] > 0) && !pesante)
            throw bloccoPesante(m.getNome(), sue.isEmpty() ? n(t[0]) + (t[0] == 1 ? " turno" : " turni") + " nello storico"
                : n(sue.size()) + (sue.size() == 1 ? " postazione" : " postazioni"));
        String nome = m.getNome();
        String voce = m.getVoceFoglioOre() != null ? m.getVoceFoglioOre() : nome;
        restanoSenzaGruppi(m.getImpiantoId(), m.getCoordinatori(), m.getId());
        for (Postazione p : sue) rimuovi(p);
        turni.copiaMansione(id, nome, voce);
        tariffe.copiaNomeMansione(id, nome);
        mansioni.deleteById(id);
        mansioni.flush();
    }

    private List<Postazione> postazioniDi(Mansione m) {
        return postazioni.diImpianti(Set.of(m.getImpiantoId())).stream().filter(p -> p.getMansione().getId().equals(m.getId())).toList();
    }

    /** I passi dell'eliminazione di una postazione (ADR 0030): in corso → annullato o tolto; passato → resta con il nome. */
    private void rimuovi(Postazione p) {
        UUID id = p.getId();
        String nome = p.getNome();
        LocalDateTime ora = adesso();
        for (Turno t : turni.futuriPianificati(id, ora.toLocalDate(), ora.toLocalTime())) {
            t.annulla();
            avvisiRichieste.ritiraScoperto(t);
        }
        for (RichiestaTurno r : richieste.apertePerPostazioni(List.of(id), StatoRichiesta.APERTE)) {
            r.chiudiDaSistema("La postazione «" + nome + "» è stata eliminata.");
            avvisiRichieste.ritiraTutti(r);
        }
        modelli.eliminaRighe(List.of(id));
        turni.copiaNomePostazione(id, nome);
        postazioni.deleteById(id);
        postazioni.flush();
    }

    private static Conflitto bloccoPesante(String nome, String cosa) {
        return new Conflitto("Non si può eliminare così: «" + nome + "» ha " + cosa + ".\nUsa di nuovo il cestino: si apre la finestra con le conseguenze.");
    }

    // ── Testi delle conseguenze ─────────────────────────────────────────────

    /** Un numero con il punto delle migliaia. */
    private static String n(long numero) {
        return String.format(Locale.ITALIAN, "%,d", numero);
    }

    /** «a», «a e b», «a, b e c». */
    private static String unisci(List<String> parti) {
        if (parti.size() <= 1) return String.join("", parti);
        return String.join(", ", parti.subList(0, parti.size() - 1)) + " e " + parti.getLast();
    }

    /** I primi tre nomi e «e altre N»: «A, B, C e altre 8». */
    private static String elencoNomi(List<String> nomi) {
        if (nomi.size() <= 3) return unisci(nomi);
        int resto = nomi.size() - 3;
        return String.join(", ", nomi.subList(0, 3)) + " e " + (resto == 1 ? "un'altra" : "altre " + n(resto));
    }

    /**
     * Le righe della finestra di eliminazione, in quest'ordine: postazioni (solo per la mansione), turni da adesso in poi,
     * richieste, settimane tipo, coordinatori, tariffe, turni passati. Le righe con 0 mancano.
     */
    private static List<String> conseguenze(long futuri, long assegnati, long richieste, long righe, List<String> postazioni, int coordinatori,
                                            int tariffe, long passati, String nome) {
        List<String> out = new ArrayList<>();
        if (!postazioni.isEmpty())
            out.add(postazioni.size() == 1 ? "1 postazione si elimina (" + postazioni.getFirst() + ")"
                : n(postazioni.size()) + " postazioni si eliminano (" + elencoNomi(postazioni) + ")");
        if (futuri > 0) {
            long scoperti = futuri - assegnati;
            if (futuri == 1) out.add(assegnati == 1 ? "1 turno assegnato da oggi in poi verrà annullato" : "1 turno scoperto da oggi in poi verrà annullato");
            else out.add(n(futuri) + " turni da oggi in poi verranno annullati: " + (assegnati == futuri ? "tutti assegnati"
                : scoperti == futuri ? "tutti scoperti" : n(assegnati) + " assegnati e " + n(scoperti) + " scoperti"));
        }
        if (richieste > 0) out.add(richieste == 1 ? "1 richiesta aperta verrà chiusa" : n(richieste) + " richieste aperte verranno chiuse");
        if (righe > 0) out.add(righe == 1 ? "1 riga delle settimane tipo sparisce" : n(righe) + " righe delle settimane tipo spariscono");
        if (coordinatori > 0) out.add(coordinatori == 1 ? "1 coordinatore non coordina più il gruppo" : n(coordinatori) + " coordinatori non coordinano più il gruppo");
        if (tariffe > 0)
            out.add((tariffe == 1 ? "1 tariffa resta" : n(tariffe) + " tariffe restano") + " nello storico: ore e compensi dei mesi passati non cambiano");
        if (passati > 0)
            out.add((passati == 1 ? "1 turno passato resta" : n(passati) + " turni passati restano") + " nello storico con il nome «" + nome + "»");
        return out;
    }

    // ── Tariffe ─────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    List<TariffaDto> tariffe(Utente u) {
        Set<UUID> gestiti = permessi.impianti(u, Permesso.PIANIFICAZIONE, Permesso.ANAGRAFICHE_STAFF);
        if (gestiti.isEmpty()) return List.of();
        Map<UUID, Mansione> perId = new java.util.HashMap<>();
        mansioni.findByImpiantoIdInOrderByNome(gestiti).forEach(m -> perId.put(m.getId(), m));
        if (perId.isEmpty()) return List.of();
        // le tariffe per persona (compensi individuali) le vede solo chi ha «Anagrafiche staff» o «Ore dello staff» nell'impianto
        Set<UUID> conCompensi = permessi.impianti(u, Permesso.ANAGRAFICHE_STAFF, Permesso.ORE_STAFF);
        List<Tariffa> elenco = tariffe.findByMansioneIdIn(perId.keySet()).stream()
            .filter(t -> t.getPersonaId() == null || conCompensi.contains(perId.get(t.getMansioneId()).getImpiantoId())).toList();
        Map<UUID, String> nomi = persone.nomiCompleti(elenco.stream().map(Tariffa::getPersonaId).filter(Objects::nonNull).distinct().toList());
        return elenco.stream()
            .sorted(Comparator.comparing((Tariffa t) -> perId.get(t.getMansioneId()).getNome())
                .thenComparing(t -> t.getPersonaId() == null ? "" : nomi.getOrDefault(t.getPersonaId(), "?"))
                .thenComparing(Tariffa::getDal, Comparator.reverseOrder()))
            .map(t -> dto(t, perId.get(t.getMansioneId()), nomi))
            .toList();
    }

    /**
     * Una nuova tariffa dalla data indicata. La tariffa precedente per la stessa mansione (e la stessa persona,
     * per le eccezioni) si chiude il giorno prima; se ne esiste già una che parte dallo stesso giorno, si
     * corregge l'importo di quella.
     */
    @Transactional
    TariffaDto nuovaTariffa(Utente u, NuovaTariffa in) {
        if (in.mansioneId() == null) throw new IllegalArgumentException("Scegli la mansione.");
        if (in.dal() == null) throw new IllegalArgumentException("Indica da quando vale la tariffa.");
        Mansione m = mansione(u, in.mansioneId());
        if (in.personaId() != null && !persone.haPermesso(in.personaId(), Permesso.TURNI, m.getImpiantoId()))
            throw new IllegalArgumentException("Questa persona non fa parte dello staff dell'impianto.");

        List<Tariffa> stesse = tariffe.findByMansioneIdIn(List.of(m.getId())).stream()
            .filter(t -> Objects.equals(t.getPersonaId(), in.personaId())).toList();
        Tariffa risultato = null;
        for (Tariffa t : stesse) {
            if (t.getDal().equals(in.dal())) {
                t.correggi(in.euroOra(), t.getAl());
                risultato = t;
            } else if (t.getDal().isAfter(in.dal())) {
                throw new Conflitto("Esiste già una tariffa che parte dopo il " + in.dal() + ": correggi quella.");
            } else if (t.getAl() == null || !t.getAl().isBefore(in.dal())) {
                t.correggi(t.getEuroOra(), in.dal().minusDays(1));
            }
        }
        if (risultato == null) risultato = tariffe.save(new Tariffa(m.getId(), in.personaId(), in.euroOra(), in.dal()));
        tariffe.flush();
        return dto(risultato, m, persone.nomiCompleti(in.personaId() == null ? List.of() : List.of(in.personaId())));
    }

    @Transactional
    TariffaDto correggiTariffa(Utente u, UUID id, CorrezioneTariffa in) {
        Tariffa t = tariffe.findById(id).orElseThrow(() -> new NonTrovato("Tariffa non trovata."));
        Mansione m = mansione(u, t.getMansioneId());
        t.correggi(in.euroOra(), in.al());
        return dto(t, m, persone.nomiCompleti(t.getPersonaId() == null ? List.of() : List.of(t.getPersonaId())));
    }

    // ── Supporto ────────────────────────────────────────────────────────────

    private Postazione postazione(Utente u, UUID id) {
        return postazione(u, id, false);
    }

    private Postazione postazione(Utente u, UUID id, boolean blocca) {
        Postazione p = (blocca ? postazioni.bloccata(id) : postazioni.findById(id)).orElseThrow(() -> new NonTrovato("Postazione non trovata."));
        permessi.richiedi(u, Permesso.ANAGRAFICHE_STAFF, p.getMansione().getImpiantoId());
        return p;
    }

    private Mansione mansione(Utente u, UUID id) {
        return mansione(u, id, false);
    }

    private Mansione mansione(Utente u, UUID id, boolean blocca) {
        Mansione m = (blocca ? mansioni.bloccata(id) : mansioni.findById(id)).orElseThrow(() -> new NonTrovato("Mansione non trovata."));
        permessi.richiedi(u, Permesso.ANAGRAFICHE_STAFF, m.getImpiantoId());
        return m;
    }

    private void controllaSpazio(UUID spazioId, UUID impiantoId) {
        if (spazioId != null && !impianti.spazioDi(spazioId, impiantoId)) throw new IllegalArgumentException("Lo spazio non appartiene all'impianto.");
    }

    /** «Assistente spogliatoio» → «ASSISTENTE_SPOGLIATOIO». */
    static String codice(String nome) {
        String senzaAccenti = Normalizer.normalize(nome, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        String c = senzaAccenti.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+", "_").replaceAll("^_|_$", "");
        if (c.isEmpty()) c = "MANSIONE";
        return c.length() > 36 ? c.substring(0, 36) : c;
    }

    private String codiceLibero(UUID impiantoId, String base) {
        String c = base;
        for (int i = 2; mansioni.existsByImpiantoIdAndCodice(impiantoId, c); i++) c = base + "_" + i;
        return c;
    }

    /** conti null = l'utente non può modificare: i campi dell'eliminazione restano null. */
    private static PostazioneGestioneDto dto(Postazione p, ContiPostazione conti) {
        return new PostazioneGestioneDto(p.getId(), p.getMansione().getId(), p.getNome(), p.getSpazioId(), p.getOrdine(), p.isAttiva(), p.getSoloSesso(), p.getOreSettimanali(),
            conti == null ? null : Boolean.TRUE, null, conti == null ? null : conti.pesante(), conti == null ? null : conti.storico(), conti == null ? null : conti.futuri());
    }

    private static TariffaDto dto(Tariffa t, Mansione m, Map<UUID, String> nomi) {
        return new TariffaDto(t.getId(), m.getId(), m.getNome(),
            t.getPersonaId() == null ? null : new PersonaBreve(t.getPersonaId(), nomi.getOrDefault(t.getPersonaId(), "?")),
            t.getEuroOra(), t.getDal(), t.getAl());
    }
}
