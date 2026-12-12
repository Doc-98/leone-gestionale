package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import java.time.Clock;
import java.time.LocalDate;
import java.time.Period;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Le riconferme (ADR 0026, §7.2): l'anteprima dagli esiti e dai passaggi, la preparazione in blocco (solo prima che il periodo
 * cominci), la riconferma tardiva di una persona e la chiusura delle iscrizioni di provenienza («posti tenuti»).
 */
@Service
class RiconfermeService {

    private final Contesto ctx;
    private final Iscrizioni iscrizioni;
    private final Persone persone;
    private final RichiesteCampagnaRepository richieste;
    private final PropostaRepository proposte;
    private final Storico storico;
    private final RichiesteCampagneService vista;
    private final Clock orologio;

    RiconfermeService(Contesto ctx, Iscrizioni iscrizioni, Persone persone, RichiesteCampagnaRepository richieste, PropostaRepository proposte, Storico storico,
                      RichiesteCampagneService vista, Clock orologio) {
        this.ctx = ctx;
        this.iscrizioni = iscrizioni;
        this.persone = persone;
        this.richieste = richieste;
        this.proposte = proposte;
        this.storico = storico;
        this.vista = vista;
        this.orologio = orologio;
    }

    /** Una riga dell'anteprima con ciò che serve a prepararla. */
    private record Riga(Iscrizioni.IscrizioneAttiva iscrizione, Dto.RigaAnteprima dto, String esito, Iscrizioni.Turno daTurno) {}

    private record Calcolo(List<Riga> righe, Map<UUID, Iscrizioni.CorsoBreve> corsi, Map<UUID, List<Iscrizioni.Turno>> turniPerCorso, Contesto.Finestra f) {}

    // ── Anteprima ───────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    Dto.Anteprima anteprima(Utente u, UUID campagnaId) {
        Campagna c = ctx.campagna(campagnaId);
        ctx.richiediCampagne(u, c.getImpiantoId());
        Contesto.Finestra f = ctx.finestra(c);
        controllaPreparabile(c, f);
        Calcolo k = calcola(c, f);
        List<Dto.RigaAnteprima> righe = k.righe().stream().map(Riga::dto).toList();
        return new Dto.Anteprima(c.getDataRiferimento(), righe, quanti(righe));
    }

    static Dto.Quanti quanti(List<Dto.RigaAnteprima> righe) {
        int senzaEsito = 0, senzaLivello = 0, fuori = 0, passaggi = 0, gia = 0, preparabili = 0;
        for (Dto.RigaAnteprima r : righe) {
            if (r.avvisi().contains(Dto.AvvisoAnteprima.SENZA_ESITO)) senzaEsito++;
            if (r.avvisi().contains(Dto.AvvisoAnteprima.SENZA_LIVELLO_SUCCESSIVO)) senzaLivello++;
            if (r.avvisi().contains(Dto.AvvisoAnteprima.FUORI_CAMPAGNA)) fuori++;
            if (r.avvisi().contains(Dto.AvvisoAnteprima.PASSAGGIO)) passaggi++;
            if (r.avvisi().contains(Dto.AvvisoAnteprima.GIA_PREPARATA)) gia++;
            if (r.preparabile()) preparabili++;
        }
        return new Dto.Quanti(righe.size(), preparabili, senzaEsito, senzaLivello, fuori, passaggi, gia);
    }

    /** La preparazione in blocco vale solo prima che il periodo cominci. */
    private static void controllaPreparabile(Campagna c, Contesto.Finestra f) {
        if (c.getStato() == StatoCampagna.CHIUSA)
            throw new Conflitto("Non si possono preparare le riconferme: la campagna «" + c.getNome() + "» è chiusa.\nUna campagna chiusa resta in sola lettura.", "CAMPAGNA_CHIUSA");
        if (f.iniziata())
            throw new Conflitto("Non si possono preparare le riconferme in blocco: il periodo è già iniziato il " + f.dal() + ".\n"
                + "Per una persona sola usa la riconferma tardiva, con una nota che spiega perché.", "PERIODO_INIZIATO");
    }

    private Calcolo calcola(Campagna c, Contesto.Finestra f) {
        Set<UUID> corsiCampagna = c.getCorsi();
        List<Iscrizioni.IscrizioneAttiva> attive = iscrizioni.iscrizioniAttive(corsiCampagna, c.getDataRiferimento());
        Map<UUID, Persone.PersonaScheda> schede = persone.schede(attive.stream().map(Iscrizioni.IscrizioneAttiva::personaId).distinct().toList());
        // i corsi della campagna e quelli dei livelli successivi
        Set<UUID> corsiIds = new HashSet<>(corsiCampagna);
        iscrizioni.corsi(corsiCampagna).forEach(x -> {
            if (x.livelloSuccessivoId() != null) corsiIds.add(x.livelloSuccessivoId());
        });
        Map<UUID, Iscrizioni.CorsoBreve> corsi = iscrizioni.corsi(corsiIds).stream().collect(Collectors.toMap(Iscrizioni.CorsoBreve::id, x -> x));
        // gli esiti sono quelli della stagione del giorno di riferimento
        Map<String, Iscrizioni.Esito> esiti = new HashMap<>();
        ctx.stagioneIl(c.getDataRiferimento()).ifPresent(s -> iscrizioni.esiti(s, corsiCampagna).forEach(e -> esiti.put(e.personaId() + "|" + e.corsoId(), e.esito())));
        Map<UUID, UUID> passaggi = new HashMap<>();
        iscrizioni.passaggiInAttesa(schede.keySet()).forEach(p -> passaggi.put(p.iscrizioneId(), p.aCorsoId()));
        Map<UUID, Iscrizioni.Turno> daTurni = new HashMap<>();
        iscrizioni.turniPerId(attive.stream().map(Iscrizioni.IscrizioneAttiva::lezioneId).distinct().toList(), c.getDataRiferimento()).forEach(t -> daTurni.put(t.lezioneId(), t));
        Set<UUID> giaPreparate = richieste.riconfermeDi(c.getId(), schede.keySet()).stream().map(Richiesta::getPersonaId).collect(Collectors.toSet());
        Map<UUID, List<Iscrizioni.Turno>> turniPerCorso = new HashMap<>();

        List<Riga> righe = new ArrayList<>();
        for (Iscrizioni.IscrizioneAttiva i : attive) {
            Persone.PersonaScheda p = schede.get(i.personaId());
            if (p == null) continue;
            Iscrizioni.CorsoBreve da = corsi.get(i.corsoId());
            Iscrizioni.Esito esito = esiti.get(i.personaId() + "|" + i.corsoId());
            List<Dto.AvvisoAnteprima> avvisi = new ArrayList<>();
            UUID proposto;
            UUID passaggio = passaggi.get(i.iscrizioneId());
            if (passaggio != null) {
                proposto = passaggio;
                avvisi.add(Dto.AvvisoAnteprima.PASSAGGIO);
            } else if (esito == Iscrizioni.Esito.PASSA) {
                if (da.livelloSuccessivoId() != null) proposto = da.livelloSuccessivoId();
                else {
                    proposto = i.corsoId();
                    avvisi.add(Dto.AvvisoAnteprima.SENZA_LIVELLO_SUCCESSIVO);
                }
            } else if (esito == Iscrizioni.Esito.CONTINUA) proposto = i.corsoId();
            else {
                proposto = i.corsoId();
                avvisi.add(Dto.AvvisoAnteprima.SENZA_ESITO);
            }
            boolean fuori = !corsiCampagna.contains(proposto);
            if (fuori) avvisi.add(Dto.AvvisoAnteprima.FUORI_CAMPAGNA);
            boolean gia = giaPreparate.contains(i.personaId());
            if (gia) avvisi.add(Dto.AvvisoAnteprima.GIA_PREPARATA);
            Iscrizioni.Turno dt = daTurni.get(i.lezioneId());
            UUID turno = turnoProposto(proposto, i.corsoId(), i.lezioneId(), dt, f, turniPerCorso);
            Integer eta = p.dataNascita() == null ? null : Period.between(p.dataNascita(), f.g()).getYears();
            Iscrizioni.CorsoBreve cp = corsi.get(proposto);
            Dto.DaTurno daTurno = dt == null ? null : new Dto.DaTurno(dt.lezioneId(), dt.giornoSettimana(), dt.inizio(), dt.fine());
            Dto.RigaAnteprima dto = new Dto.RigaAnteprima(i.iscrizioneId(), i.personaId(), p.nome(), p.cognome(), eta, i.corsoId(), da.nome(), daTurno,
                esito == null ? null : esito.name(), proposto, cp == null ? null : cp.nome(), turno, List.copyOf(avvisi), !fuori && !gia);
            righe.add(new Riga(i, dto, esito == null ? null : esito.name(), dt));
        }
        righe.sort(Comparator.comparing((Riga r) -> r.dto().daCorso()).thenComparing(r -> r.dto().cognome()).thenComparing(r -> r.dto().nome()));
        return new Calcolo(righe, corsi, turniPerCorso, f);
    }

    /** Nel corso proposto: il turno di provenienza se è dello stesso corso e valido nel periodo, altrimenti quello con lo stesso giorno e ora d'inizio. */
    private UUID turnoProposto(UUID corsoProposto, UUID daCorso, UUID daLezione, Iscrizioni.Turno daTurno, Contesto.Finestra f,
                               Map<UUID, List<Iscrizioni.Turno>> cache) {
        List<Iscrizioni.Turno> validi = cache.computeIfAbsent(corsoProposto, k -> iscrizioni.turniDelCorso(k, f.dal(), f.al(), f.g()));
        if (corsoProposto.equals(daCorso) && validi.stream().anyMatch(t -> t.lezioneId().equals(daLezione))) return daLezione;
        if (daTurno == null) return null;
        return validi.stream().filter(t -> t.giornoSettimana() == daTurno.giornoSettimana() && t.inizio().equals(daTurno.inizio())).map(Iscrizioni.Turno::lezioneId).findFirst().orElse(null);
    }

    // ── Preparazione in blocco ──────────────────────────────────────────────

    @Transactional
    Dto.Preparate prepara(Utente u, UUID campagnaId, Dto.PreparaInput in) {
        Campagna c = ctx.bloccata(campagnaId);
        ctx.richiediCampagne(u, c.getImpiantoId());
        if (c.getStato() == StatoCampagna.APERTA) ctx.richiediIscrizioni(u, c.getImpiantoId());
        Contesto.Finestra f = ctx.finestra(c);
        controllaPreparabile(c, f);
        ctx.bloccaCorsi(c.getCorsi(), f);
        if (in == null || in.voci() == null || in.voci().isEmpty())
            throw new IllegalArgumentException("Non si possono preparare le riconferme: non hai scelto nessuna persona.\nSpunta almeno una riga dell'anteprima: poi prepara di nuovo.");
        Calcolo k = calcola(c, f);
        Map<UUID, Riga> perIscrizione = new HashMap<>();
        k.righe().forEach(r -> perIscrizione.put(r.iscrizione().iscrizioneId(), r));
        // prima si controlla tutto: una voce sbagliata non lascia niente a metà
        for (Dto.Voce v : in.voci()) {
            if (v == null || v.iscrizioneId() == null || v.corsoId() == null)
                throw new IllegalArgumentException("Non si possono preparare le riconferme: una voce non ha l'iscrizione o il corso.\nRicarica l'anteprima: poi scegli di nuovo le persone.");
            if (!c.getCorsi().contains(v.corsoId()))
                throw new IllegalArgumentException("Non si possono preparare le riconferme: un corso scelto non è della campagna.\nScegli un corso tra quelli della campagna: poi prepara di nuovo.");
            if (!perIscrizione.containsKey(v.iscrizioneId()))
                throw new IllegalArgumentException("Non si possono preparare le riconferme: un'iscrizione non è tra quelle dell'anteprima.\nRicarica l'anteprima: l'elenco è cambiato.");
        }
        LocalDate oggi = f.oggi();
        Set<UUID> viste = new HashSet<>(), personeFatte = new HashSet<>();
        List<Dto.Saltata> saltate = new ArrayList<>();
        List<Richiesta> nuove = new ArrayList<>();
        for (Dto.Voce v : in.voci()) {
            Riga r = perIscrizione.get(v.iscrizioneId());
            UUID persona = r.iscrizione().personaId();
            if (!viste.add(v.iscrizioneId())) {
                saltate.add(new Dto.Saltata(v.iscrizioneId(), "Ripetuta: la persona è già nell'elenco di questa preparazione."));
                continue;
            }
            if (r.dto().avvisi().contains(Dto.AvvisoAnteprima.GIA_PREPARATA)) {
                saltate.add(new Dto.Saltata(v.iscrizioneId(), "Già preparata: la persona ha già una riconferma in questa campagna."));
                continue;
            }
            if (r.iscrizione().al() != null && r.iscrizione().al().isBefore(oggi)) {
                saltate.add(new Dto.Saltata(v.iscrizioneId(), "Non più attiva: l'iscrizione è già finita il " + r.iscrizione().al() + "."));
                continue;
            }
            if (!personeFatte.add(persona)) {
                saltate.add(new Dto.Saltata(v.iscrizioneId(), "Ripetuta: la persona ha un'altra iscrizione in questa preparazione, e la riconferma è una sola."));
                continue;
            }
            int volte = (int) k.righe().stream().filter(x -> x.iscrizione().personaId().equals(persona) && x.iscrizione().corsoId().equals(r.iscrizione().corsoId())).count();
            UUID turno = turnoProposto(v.corsoId(), r.iscrizione().corsoId(), r.iscrizione().lezioneId(), r.daTurno(), f, k.turniPerCorso());
            Richiesta q = new Richiesta(c.getId(), TipoRichiesta.RICONFERMA, persona, v.corsoId(), u.personaId(), orologio.instant());
            q.provenienza(r.iscrizione().corsoId(), r.esito(), r.iscrizione().iscrizioneId(), volte, false);
            if (turno != null) q.getPreferenze().add(turno);
            q = richieste.saveAndFlush(q);
            proposte.saveAndFlush(new Proposta(q.getId(), 1, TipoProposta.RICONFERMA, StatoProposta.BOZZA, turno == null ? Set.of() : Set.of(turno), u.personaId(), orologio.instant()));
            storico.scrivi(q.getId(), TipoEvento.PREPARATA, u, null, null, null, false);
            nuove.add(q);
        }
        // già aperta: da qui il posto lo tiene la proposta
        if (c.getStato() == StatoCampagna.APERTA) chiudiProvenienze(u, f, nuove);
        return new Dto.Preparate(nuove.size(), saltate);
    }

    /**
     * Le iscrizioni di provenienza che vanno oltre il giorno di conto finiscono il giorno prima: da lì il posto lo tiene la
     * proposta, così nessuno conta due volte e una riconferma scaduta o rinunciata libera il posto senza toccare le iscrizioni.
     */
    void chiudiProvenienze(Utente u, Contesto.Finestra f, List<Richiesta> riconferme) {
        Set<UUID> ids = riconferme.stream().map(Richiesta::getIscrizioneProvenienzaId).filter(java.util.Objects::nonNull).collect(Collectors.toCollection(LinkedHashSet::new));
        LocalDate ultimo = f.g().minusDays(1);
        for (Iscrizioni.IscrizioneAttiva i : iscrizioni.iscrizioniPerId(ids)) {
            if (i.dal().isAfter(ultimo)) continue; // comincia da G in poi: non c'è un giorno prima da cui finire
            if (i.al() != null && !i.al().isAfter(ultimo)) continue; // finisce già prima
            iscrizioni.terminaIscrizione(u, i.iscrizioneId(), ultimo);
        }
    }

    // ── Riconferma tardiva ──────────────────────────────────────────────────

    @Transactional
    Dto.Richiesta tardiva(Utente u, UUID campagnaId, Dto.TardivaInput in) {
        Campagna c = ctx.bloccata(campagnaId);
        ctx.richiediIscrizioni(u, c.getImpiantoId());
        ctx.richiediAperta(c);
        if (in == null || in.personaId() == null || in.corsoId() == null)
            throw new IllegalArgumentException("Non si può aggiungere la riconferma: mancano la persona o il corso.\nScegli la persona e il corso: poi salva di nuovo.");
        String nota = in.nota() == null ? "" : in.nota().strip();
        if (nota.isEmpty() || nota.length() > 300)
            throw new IllegalArgumentException("Non si può aggiungere la riconferma: la nota è obbligatoria (al massimo 300 caratteri).\nScrivi perché la riconferma arriva a periodo iniziato: poi salva di nuovo.");
        if (!c.getCorsi().contains(in.corsoId()))
            throw new IllegalArgumentException("Non si può aggiungere la riconferma: il corso non è della campagna.\nScegli un corso tra quelli della campagna: poi salva di nuovo.");
        Contesto.Finestra f = ctx.finestra(c);
        Persone.PersonaScheda persona = persone.schede(List.of(in.personaId())).get(in.personaId());
        if (persona == null) throw new NonTrovato("Non si trova la persona: forse è stata tolta.\nAggiorna la pagina: poi scegli di nuovo la persona.");
        Iscrizioni.IscrizioneAttiva prov = null;
        if (in.iscrizioneId() != null) {
            prov = iscrizioni.iscrizioniPerId(List.of(in.iscrizioneId())).stream().findFirst().orElse(null);
            if (prov == null || !prov.personaId().equals(in.personaId()))
                throw new IllegalArgumentException("Non si può aggiungere la riconferma: l'iscrizione indicata non è di questa persona.\nScegli un'iscrizione della persona: oppure lascia vuoto.");
        }
        ctx.bloccaCorso(in.corsoId(), f);
        List<Iscrizioni.Turno> validi = iscrizioni.turniDelCorso(in.corsoId(), f.dal(), f.al(), f.g());
        if (in.lezioneId() != null && validi.stream().noneMatch(t -> t.lezioneId().equals(in.lezioneId())))
            throw new IllegalArgumentException("Non si può aggiungere la riconferma: il turno non è di questo corso, o non vale nel periodo.\nScegli un turno del corso: oppure lascia vuoto per un posto nel livello.");
        if (!richieste.riconfermeDi(c.getId(), List.of(in.personaId())).isEmpty())
            throw new Conflitto("Non si può aggiungere la riconferma: la persona ne ha già una in questa campagna.\nApri la sua richiesta: da lì puoi ripristinarla o cambiarla.", "GIA_PREPARATA");
        // il posto: la persona stessa non conta contro di sé (la sua iscrizione di provenienza sta per finire)
        boolean soprannumero = Boolean.TRUE.equals(in.soprannumero());
        if (!soprannumero) {
            if (in.lezioneId() != null) {
                Contesto.TurnoPosti t = ctx.turniDelCorso(c, in.corsoId(), f).stream().filter(x -> x.lezioneId().equals(in.lezioneId())).findFirst().orElseThrow();
                Integer liberi = t.posti().senza(in.personaId()).liberi();
                if (liberi != null && liberi < 1) throw postoNonLibero("il turno è al completo");
            } else {
                Integer liberi = ctx.liberiDelCorso(c, f, in.corsoId(), in.personaId());
                if (liberi != null && liberi < 1) throw postoNonLibero("il corso è al completo");
            }
        }
        String esito = null;
        int volte = 1;
        if (prov != null) {
            UUID daCorso = prov.corsoId();
            var rif = ctx.stagioneIl(c.getDataRiferimento());
            if (rif.isPresent()) esito = iscrizioni.esiti(rif.get(), List.of(daCorso)).stream().filter(e -> e.personaId().equals(in.personaId())).map(e -> e.esito().name()).findFirst().orElse(null);
            volte = (int) iscrizioni.iscrizioniAttive(List.of(daCorso), f.g()).stream().filter(x -> x.personaId().equals(in.personaId())).count();
        }
        Richiesta q = new Richiesta(c.getId(), TipoRichiesta.RICONFERMA, in.personaId(), in.corsoId(), u.personaId(), orologio.instant());
        q.provenienza(prov == null ? null : prov.corsoId(), esito, prov == null ? null : prov.iscrizioneId(), volte, true);
        if (in.lezioneId() != null) q.getPreferenze().add(in.lezioneId());
        q = richieste.saveAndFlush(q);
        proposte.saveAndFlush(new Proposta(q.getId(), 1, TipoProposta.RICONFERMA, StatoProposta.BOZZA, in.lezioneId() == null ? Set.of() : Set.of(in.lezioneId()), u.personaId(), orologio.instant()));
        storico.scrivi(q.getId(), TipoEvento.PREPARATA, u, null, null, nota, false);
        if (prov != null) chiudiProvenienze(u, f, List.of(q));
        return vista.dettaglio(u, q.getId());
    }

    private static Conflitto postoNonLibero(String perche) {
        return new Conflitto("Non si può aggiungere la riconferma: " + perche + ".\nConferma il soprannumero per aggiungerla lo stesso: oppure scegli un altro turno.", "POSTO_NON_LIBERO");
    }
}
