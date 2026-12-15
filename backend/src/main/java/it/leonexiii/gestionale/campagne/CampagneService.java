package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.clienti.Clienti;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.identita.Autorizzazioni;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import it.leonexiii.gestionale.societa.Societa;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Le campagne di iscrizione (ADR 0026, §3): elenco, scheda con i numeri, creazione, modifica, eliminazione in bozza, apertura. */
@Service
class CampagneService {

    private final Contesto ctx;
    private final CampagnaRepository campagne;
    private final CriterioGraduatoriaRepository criteri;
    private final CriterioPredefinitoRepository criteriPredefiniti;
    private final ImpostazioniCampagneService impostazioni;
    private final RichiesteCampagnaRepository richieste;
    private final PropostaRepository proposte;
    private final RiconfermeService riconferme;
    private final Iscrizioni iscrizioni;
    private final Societa societa;
    private final Persone persone;
    private final Clienti clienti;
    private final Autorizzazioni autorizzazioni;
    private final Clock orologio;
    private final GraduatoriaService graduatoria;
    private final ScorrimentoService scorrimento;

    CampagneService(Contesto ctx, CampagnaRepository campagne, CriterioGraduatoriaRepository criteri, CriterioPredefinitoRepository criteriPredefiniti,
                    ImpostazioniCampagneService impostazioni, RichiesteCampagnaRepository richieste, PropostaRepository proposte, RiconfermeService riconferme,
                    Iscrizioni iscrizioni, Societa societa, Persone persone, Clienti clienti, Autorizzazioni autorizzazioni, Clock orologio, GraduatoriaService graduatoria,
                    ScorrimentoService scorrimento) {
        this.graduatoria = graduatoria;
        this.scorrimento = scorrimento;
        this.ctx = ctx;
        this.campagne = campagne;
        this.criteri = criteri;
        this.criteriPredefiniti = criteriPredefiniti;
        this.impostazioni = impostazioni;
        this.richieste = richieste;
        this.proposte = proposte;
        this.riconferme = riconferme;
        this.iscrizioni = iscrizioni;
        this.societa = societa;
        this.persone = persone;
        this.clienti = clienti;
        this.autorizzazioni = autorizzazioni;
        this.orologio = orologio;
    }

    // ── Letture ─────────────────────────────────────────────────────────────

    /** Solo le campagne degli impianti dove l'utente ha «Iscrizioni» o «Campagne» (nessuna: elenco vuoto). */
    @Transactional(readOnly = true)
    List<Dto.CampagnaBreve> elenco(Utente u, UUID stagioneId) {
        Autorizzazioni.Ambito a = autorizzazioni.ambito(u, Permesso.ISCRIZIONI), b = autorizzazioni.ambito(u, Permesso.CAMPAGNE);
        List<Campagna> tutte = stagioneId == null ? campagne.findAllByOrderByCreataIlDesc() : campagne.findByStagioneIdOrderByCreataIlDesc(stagioneId);
        return tutte.stream().filter(c -> a.comprende(c.getImpiantoId()) || b.comprende(c.getImpiantoId())).map(this::breve).toList();
    }

    /** I turni del corso validi nel periodo della campagna, con i posti (iscritti e posti tenuti contati una volta). */
    @Transactional(readOnly = true)
    List<Dto.TurnoPosti> posti(Utente u, UUID id, UUID corsoId) {
        Campagna c = ctx.campagna(id);
        ctx.leggere(u, c.getImpiantoId());
        if (corsoId == null || !c.getCorsi().contains(corsoId))
            throw new IllegalArgumentException("Non si possono leggere i posti: il corso non è tra quelli della campagna.\nScegli un corso della campagna: poi riprova.");
        Contesto.Finestra f = ctx.finestra(c);
        return ctx.turniDelCorso(c, corsoId, f).stream().map(t -> {
            int iscritti = t.turno().iscritti().size();
            return new Dto.TurnoPosti(t.lezioneId(), t.turno().giornoSettimana(), t.turno().inizio(), t.turno().fine(), t.posti().posti(),
                iscritti, t.posti().occupati() - iscritti, t.posti().liberi(), t.posti().postiTurno());
        }).toList();
    }

    @Transactional(readOnly = true)
    Dto.Campagna dettaglio(Utente u, UUID id) {
        Campagna c = ctx.campagna(id);
        ctx.leggere(u, c.getImpiantoId());
        return completa(u, c);
    }

    private Dto.CampagnaBreve breve(Campagna c) {
        Contesto.Finestra f = ctx.finestra(c);
        return new Dto.CampagnaBreve(c.getId(), c.getNome(), c.getImpiantoId(), c.getStagioneId(), c.getPeriodoId(), f.periodoNome(), f.dal(), f.al(), c.getStato(),
            c.getCorsi().size(), c.getApertaIl(), c.getChiusaIl(), contatori(c.getId()), contatoriNuove(c.getId()), c.getPrecedenzeFotografateIl(),
            richieste.nuoveNonAnnullate(c.getId()) > 0);
    }

    Dto.Contatori contatori(UUID campagnaId) {
        Map<StatoRichiesta, Integer> n = new HashMap<>();
        int totale = 0;
        for (Object[] r : richieste.contaPerStato(campagnaId)) {
            int q = ((Number) r[1]).intValue();
            n.put((StatoRichiesta) r[0], q);
            totale += q;
        }
        // da chiamare: da proporre e senza nessun indirizzo email (né dei tutori che ricevono le comunicazioni, né della persona)
        int daChiamare = 0;
        if (n.getOrDefault(StatoRichiesta.DA_PROPORRE, 0) > 0) {
            List<UUID> ids = richieste.findByCampagnaId(campagnaId).stream().filter(r -> r.getStato() == StatoRichiesta.DA_PROPORRE).map(Richiesta::getPersonaId).distinct().toList();
            Map<UUID, List<String>> dest = persone.destinatari(ids);
            Set<UUID> senza = ids.stream().filter(p -> dest.getOrDefault(p, List.of()).isEmpty()).collect(Collectors.toSet());
            daChiamare = (int) richieste.findByCampagnaId(campagnaId).stream().filter(r -> r.getStato() == StatoRichiesta.DA_PROPORRE && senza.contains(r.getPersonaId())).count();
        }
        return new Dto.Contatori(totale, n.getOrDefault(StatoRichiesta.DA_PROPORRE, 0), daChiamare, n.getOrDefault(StatoRichiesta.PROPOSTA, 0),
            n.getOrDefault(StatoRichiesta.SCADUTA, 0), n.getOrDefault(StatoRichiesta.ACCETTATA, 0), n.getOrDefault(StatoRichiesta.ISCRITTA, 0),
            n.getOrDefault(StatoRichiesta.RINUNCIATA, 0), n.getOrDefault(StatoRichiesta.ANNULLATA, 0));
    }

    Dto.NuoveContatori contatoriNuove(UUID campagnaId) {
        Map<StatoRichiesta, Integer> n = new HashMap<>();
        for (Object[] r : richieste.nuoveContaPerStato(campagnaId)) n.put((StatoRichiesta) r[0], ((Number) r[1]).intValue());
        int totale = n.entrySet().stream().filter(e -> e.getKey() != StatoRichiesta.ANNULLATA).mapToInt(Map.Entry::getValue).sum();
        return new Dto.NuoveContatori(totale, n.getOrDefault(StatoRichiesta.IN_GRADUATORIA, 0), n.getOrDefault(StatoRichiesta.PROPOSTA, 0), n.getOrDefault(StatoRichiesta.ACCETTATA, 0),
            n.getOrDefault(StatoRichiesta.ISCRITTA, 0), n.getOrDefault(StatoRichiesta.SCADUTA, 0), n.getOrDefault(StatoRichiesta.RINUNCIATA, 0));
    }

    Dto.Campagna completa(Utente u, Campagna c) {
        Contesto.Finestra f = ctx.finestra(c);
        Dto.CampagnaBreve b = breve(c);
        List<Dto.Criterio> cr = criteri.findByCampagnaIdOrderByPosizione(c.getId()).stream().map(x -> new Dto.Criterio(x.getTipo(), x.getGruppoId(), x.getGruppoNome())).toList();
        Map<UUID, String> nomiGruppi = clienti.nomiGruppi(cr.stream().map(Dto.Criterio::gruppoId).filter(java.util.Objects::nonNull).toList());
        cr = cr.stream().map(x -> x.gruppoId() == null ? x : new Dto.Criterio(x.tipo(), x.gruppoId(), nomiGruppi.getOrDefault(x.gruppoId(), x.gruppoNome()))).toList();
        // prossima scadenza: la prima tra le proposte aperte, da oggi
        LocalDate oggi = f.oggi();
        Map<LocalDate, Integer> scadenze = new java.util.TreeMap<>();
        Set<UUID> ids = richieste.findByCampagnaId(c.getId()).stream().map(Richiesta::getId).collect(Collectors.toSet());
        proposte.findByRichiestaIdInOrderByNumeroDesc(ids).stream().filter(p -> p.getStato() == StatoProposta.APERTA && p.getScadeIl() != null && !p.getScadeIl().isBefore(oggi))
            .forEach(p -> scadenze.merge(p.getScadeIl(), 1, Integer::sum));
        LocalDate prossima = scadenze.isEmpty() ? null : scadenze.keySet().iterator().next();
        boolean conRiconferme = richieste.nonAnnullate(c.getId()) > 0;
        boolean campagneP = ctx.puo(u, Permesso.CAMPAGNE, c.getImpiantoId()), iscr = ctx.puo(u, Permesso.ISCRIZIONI, c.getImpiantoId());
        Dto.Azioni azioni = new Dto.Azioni(campagneP && c.getStato() != StatoCampagna.CHIUSA, campagneP && c.getStato() == StatoCampagna.BOZZA,
            campagneP && c.getStato() == StatoCampagna.BOZZA && (!conRiconferme || iscr),
            campagneP && c.getStato() != StatoCampagna.CHIUSA && !f.iniziata() && (c.getStato() == StatoCampagna.BOZZA || iscr),
            iscr && c.getStato() == StatoCampagna.APERTA, iscr && c.getStato() == StatoCampagna.APERTA,
            campagneP && c.getStato() != StatoCampagna.CHIUSA && !b.criteriBloccati(), iscr && c.getStato() == StatoCampagna.APERTA,
            iscr && c.getStato() == StatoCampagna.APERTA && scorrimento.qualcunoInCoda(c, f), campagneP && c.getStato() == StatoCampagna.APERTA);
        return new Dto.Campagna(b.id(), b.nome(), b.impiantoId(), b.stagioneId(), b.periodoId(), b.periodoNome(), b.dal(), b.al(), b.stato(), b.apertaIl(), b.chiusaIl(),
            b.contatori(), b.contatoriNuove(), b.precedenzeFotografateIl(), b.criteriBloccati(), f.stagione().nome(), c.getDataRiferimento(), c.getDurataRiconferma(), c.getDurataNuova(), c.getDurataScorrimento(), c.isScadenzaAutomatica(),
            c.getRifiutoTurno(), c.isFratelliStessoTurno(), c.getPrefisso(), c.getRaccoltaDal(), c.getChiusuraPrecedenze(), cr, righeCorsi(c, f),
            prossima, prossima == null ? 0 : scadenze.get(prossima), azioni, c.isAcconto(), c.getAccontoImporto());
    }

    private List<Dto.RigaCorso> righeCorsi(Campagna c, Contesto.Finestra f) {
        Map<UUID, Iscrizioni.CorsoBreve> corsi = iscrizioni.corsi(c.getCorsi()).stream().collect(Collectors.toMap(Iscrizioni.CorsoBreve::id, x -> x));
        Map<UUID, Set<UUID>> iscritti = new HashMap<>();
        iscrizioni.iscrizioniAttive(c.getCorsi(), c.getDataRiferimento()).forEach(i -> iscritti.computeIfAbsent(i.corsoId(), k -> new HashSet<>()).add(i.personaId()));
        Map<UUID, Map<StatoRichiesta, Integer>> perCorso = new HashMap<>();
        for (Object[] r : richieste.contaPerCorsoEStato(c.getId()))
            perCorso.computeIfAbsent((UUID) r[0], k -> new HashMap<>()).put((StatoRichiesta) r[1], ((Number) r[2]).intValue());
        Map<UUID, Set<UUID>> senzaTurno = ctx.senzaTurno(c.getId());
        Map<UUID, Integer> nuove = new HashMap<>();
        for (Object[] r : richieste.nuovePerCorso(c.getId())) nuove.put((UUID) r[0], ((Number) r[1]).intValue());
        Map<UUID, Integer> bozze = new HashMap<>();
        for (Object[] r : proposte.richiesteConBozzaPerCorso(c.getId())) bozze.put((UUID) r[0], ((Number) r[1]).intValue());
        List<Dto.RigaCorso> out = new ArrayList<>();
        for (UUID id : c.getCorsi()) {
            Iscrizioni.CorsoBreve co = corsi.get(id);
            if (co == null) continue;
            List<PostiCampagna.Turno> turni = ctx.turniDelCorso(c, id, f).stream().map(Contesto.TurnoPosti::posti).toList();
            int senza = senzaTurno.getOrDefault(id, Set.of()).size();
            Integer posti = PostiCampagna.postiDelCorso(turni), liberi = PostiCampagna.liberiDelCorso(turni, senza);
            int occupati = posti != null ? posti - liberi : turni.stream().mapToInt(PostiCampagna.Turno::occupati).sum() + senza;
            Map<StatoRichiesta, Integer> n = perCorso.getOrDefault(id, Map.of());
            out.add(new Dto.RigaCorso(id, co.nome(), co.colore(), iscritti.getOrDefault(id, Set.of()).size(),
                n.getOrDefault(StatoRichiesta.ACCETTATA, 0) + n.getOrDefault(StatoRichiesta.ISCRITTA, 0), n.getOrDefault(StatoRichiesta.RINUNCIATA, 0),
                n.getOrDefault(StatoRichiesta.DA_PROPORRE, 0), posti, occupati, liberi, nuove.getOrDefault(id, 0), graduatoria.postiPerINuovi(c, f, id), bozze.getOrDefault(id, 0)));
        }
        out.sort(Comparator.comparing(Dto.RigaCorso::nome));
        return out;
    }

    // ── Creazione e modifica ────────────────────────────────────────────────

    @Transactional
    Dto.Campagna crea(Utente u, Dto.CampagnaInput in) {
        if (in == null || in.impiantoId() == null)
            throw new IllegalArgumentException("Non si può creare la campagna: manca l'impianto.\nScegli l'impianto: poi salva di nuovo.");
        ctx.richiediCampagne(u, in.impiantoId());
        ImpostazioniCampagne i = impostazioni.riga();
        Campagna c = new Campagna(u.personaId(), orologio.instant());
        Societa.Stagione s = valida(c, in, true);
        c.dati(nome(in.nome()), in.impiantoId(), in.stagioneId(), in.periodoId(), in.dataRiferimento() != null ? in.dataRiferimento() : ctx.oggi(), in.raccoltaDal(), in.chiusuraPrecedenze());
        String prefisso = in.prefisso() != null ? ImpostazioniCampagneService.prefisso(in.prefisso())
            : (i.getPrefisso().length() > 6 ? i.getPrefisso().substring(0, 6) : i.getPrefisso()) + String.format("%02d", s.dal().getYear() % 100);
        c.impostazioni(durata(in.durataRiconferma(), i.getDurataRiconferma(), "della riconferma"), durata(in.durataNuova(), i.getDurataNuova(), "di una richiesta nuova"),
            durata(in.durataScorrimento(), i.getDurataScorrimento(), "dello scorrimento"), in.scadenzaAutomatica() != null ? in.scadenzaAutomatica() : i.isScadenzaAutomatica(),
            in.rifiutoTurno() != null ? ImpostazioniCampagneService.rifiuto(in.rifiutoTurno()) : i.getRifiutoTurno(),
            in.fratelliStessoTurno() != null ? in.fratelliStessoTurno() : i.isFratelliStessoTurno(), prefisso);
        boolean acconto = in.acconto() != null ? in.acconto() : i.isAcconto();
        c.acconto(acconto, acconto ? ImpostazioniCampagneService.validaAcconto(in.acconto() != null || in.accontoImporto() != null ? in.accontoImporto() : i.getAccontoImporto()) : null);
        c.getCorsi().addAll(new LinkedHashSet<>(in.corsi()));
        c = campagne.saveAndFlush(c);
        for (CriterioPredefinito p : criteriPredefiniti.findAllByOrderByPosizione()) criteri.save(new CriterioGraduatoria(c.getId(), p));
        criteri.flush();
        return completa(u, c);
    }

    @Transactional
    Dto.Campagna modifica(Utente u, UUID id, Dto.CampagnaInput in) {
        Campagna c = ctx.bloccata(id);
        ctx.richiediCampagne(u, c.getImpiantoId());
        if (c.getStato() == StatoCampagna.CHIUSA)
            throw new Conflitto("Non si può modificare la campagna «" + c.getNome() + "»: è chiusa.\nUna campagna chiusa resta in sola lettura.", "CAMPAGNA_CHIUSA");
        if (in == null) throw new IllegalArgumentException("Non si può salvare la campagna: manca il contenuto.\nRicarica la pagina: poi salva di nuovo.");
        boolean bozza = c.getStato() == StatoCampagna.BOZZA;
        if (!bozza && (!c.getImpiantoId().equals(in.impiantoId()) || !c.getStagioneId().equals(in.stagioneId()) || !java.util.Objects.equals(c.getPeriodoId(), in.periodoId())))
            throw new IllegalArgumentException("Non si possono cambiare impianto, stagione o periodo: la campagna è già aperta.\nTutto il resto si può cambiare: per questi serve una campagna nuova.");
        if (bozza && in.impiantoId() != null && !in.impiantoId().equals(c.getImpiantoId())) ctx.richiediCampagne(u, in.impiantoId());
        if (c.getPrecedenzeFotografateIl() != null && in.chiusuraPrecedenze() != null && !in.chiusuraPrecedenze().equals(c.getChiusuraPrecedenze()))
            throw new Conflitto("Non si può cambiare la chiusura delle precedenze: le posizioni sono già state fotografate.\nLa data resta com'è: per ordinare diversamente correggi le singole richieste.", "PRECEDENZE_FOTOGRAFATE");
        valida(c, in, false);
        Set<UUID> nuovi = new LinkedHashSet<>(in.corsi());
        for (UUID corso : c.getCorsi())
            if (!nuovi.contains(corso) && richieste.nonAnnullatePerCorso(c.getId(), corso) > 0) {
                String nome = iscrizioni.corsi(List.of(corso)).stream().map(Iscrizioni.CorsoBreve::nome).findFirst().orElse("?");
                throw new Conflitto("Non si può togliere il corso «" + nome + "»: ha già richieste in questa campagna.\nAnnulla prima le sue richieste: poi potrai toglierlo.", "CORSO_CON_RICHIESTE");
            }
        Set<UUID> aggiunti = new LinkedHashSet<>(nuovi);
        aggiunti.removeAll(c.getCorsi());
        c.dati(nome(in.nome()), in.impiantoId(), in.stagioneId(), in.periodoId(), in.dataRiferimento() != null ? in.dataRiferimento() : c.getDataRiferimento(),
            in.raccoltaDal() != null ? in.raccoltaDal() : c.getRaccoltaDal(), in.chiusuraPrecedenze() != null ? in.chiusuraPrecedenze() : c.getChiusuraPrecedenze());
        c.impostazioni(durata(in.durataRiconferma(), c.getDurataRiconferma(), "della riconferma"), durata(in.durataNuova(), c.getDurataNuova(), "di una richiesta nuova"),
            durata(in.durataScorrimento(), c.getDurataScorrimento(), "dello scorrimento"), in.scadenzaAutomatica() != null ? in.scadenzaAutomatica() : c.isScadenzaAutomatica(),
            in.rifiutoTurno() != null ? ImpostazioniCampagneService.rifiuto(in.rifiutoTurno()) : c.getRifiutoTurno(),
            in.fratelliStessoTurno() != null ? in.fratelliStessoTurno() : c.isFratelliStessoTurno(),
            in.prefisso() != null ? ImpostazioniCampagneService.prefisso(in.prefisso()) : c.getPrefisso());
        // l'acconto vale per le conferme da qui in poi; vuoto = com'era
        boolean acconto = in.acconto() != null ? in.acconto() : c.isAcconto();
        c.acconto(acconto, acconto ? ImpostazioniCampagneService.validaAcconto(in.acconto() != null || in.accontoImporto() != null ? in.accontoImporto() : c.getAccontoImporto()) : null);
        c.getCorsi().retainAll(nuovi);
        c.getCorsi().addAll(nuovi);
        if (!bozza && !aggiunti.isEmpty()) controllaAltreCampagne(c, aggiunti);
        campagne.flush();
        return completa(u, c);
    }

    @Transactional
    void elimina(Utente u, UUID id) {
        Campagna c = ctx.bloccata(id);
        ctx.richiediCampagne(u, c.getImpiantoId());
        if (c.getStato() != StatoCampagna.BOZZA)
            throw new Conflitto("Non si può eliminare la campagna «" + c.getNome() + "»: non è più in bozza.\nUna campagna aperta si chiude: non si elimina.", "CAMPAGNA_NON_IN_BOZZA");
        campagne.delete(c);
        campagne.flush();
    }

    @Transactional
    Dto.Campagna apri(Utente u, UUID id) {
        Campagna c = ctx.bloccata(id);
        ctx.richiediCampagne(u, c.getImpiantoId());
        if (c.getStato() != StatoCampagna.BOZZA)
            throw new Conflitto("Non si può aprire la campagna «" + c.getNome() + "»: non è in bozza.\nUna campagna si apre una volta sola.", "CAMPAGNA_NON_IN_BOZZA");
        boolean conRiconferme = richieste.nonAnnullate(c.getId()) > 0;
        if (conRiconferme) ctx.richiediIscrizioni(u, c.getImpiantoId());
        controllaAltreCampagne(c, c.getCorsi());
        Contesto.Finestra f = ctx.finestra(c);
        // da qui il posto delle riconferme lo tiene la proposta: le iscrizioni di provenienza finiscono il giorno prima
        riconferme.chiudiProvenienze(u, f, richieste.conProvenienza(c.getId()));
        c.apri(u.personaId(), orologio.instant());
        campagne.flush();
        return completa(u, c);
    }

    // ── Criteri della campagna ──────────────────────────────────────────────

    @Transactional(readOnly = true)
    List<Dto.Criterio> criteri(Utente u, UUID id) {
        Campagna c = ctx.campagna(id);
        ctx.leggere(u, c.getImpiantoId());
        return criteriDto(c.getId());
    }

    private List<Dto.Criterio> criteriDto(UUID campagnaId) {
        List<CriterioGraduatoria> cr = criteri.findByCampagnaIdOrderByPosizione(campagnaId);
        Map<UUID, String> nomi = clienti.nomiGruppi(cr.stream().map(CriterioGraduatoria::getGruppoId).filter(java.util.Objects::nonNull).toList());
        return cr.stream().map(x -> new Dto.Criterio(x.getTipo(), x.getGruppoId(), x.getGruppoId() == null ? x.getGruppoNome() : nomi.getOrDefault(x.getGruppoId(), x.getGruppoNome()))).toList();
    }

    /** I criteri si cambiano finché la campagna non è chiusa e non c'è una richiesta nuova non annullata. */
    @Transactional
    List<Dto.Criterio> salvaCriteri(Utente u, UUID id, List<Dto.Criterio> in) {
        Campagna c = ctx.bloccata(id);
        ctx.richiediCampagne(u, c.getImpiantoId());
        if (c.getStato() == StatoCampagna.CHIUSA)
            throw new Conflitto("Non si possono cambiare i criteri: la campagna «" + c.getNome() + "» è chiusa.\nUna campagna chiusa resta in sola lettura.", "CAMPAGNA_CHIUSA");
        if (richieste.nuoveNonAnnullate(c.getId()) > 0)
            throw new Conflitto("Non si possono cambiare i criteri: la campagna ha già richieste nuove.\nI criteri restano come sono: sono già stati dati alle famiglie.", "CRITERI_BLOCCATI");
        List<CriterioPredefinito> nuovi = impostazioni.controllaCriteri(in == null ? List.of() : in);
        criteri.deleteAll(criteri.findByCampagnaIdOrderByPosizione(c.getId()));
        criteri.flush();
        for (CriterioPredefinito p : nuovi) criteri.save(new CriterioGraduatoria(c.getId(), p));
        criteri.flush();
        return criteriDto(c.getId());
    }

    // ── Controlli ───────────────────────────────────────────────────────────

    /** Controlla i dati della campagna (stagione, periodo, corsi, nome, date): 400 con cosa correggere. Restituisce la stagione. */
    private Societa.Stagione valida(Campagna c, Dto.CampagnaInput in, boolean nuova) {
        nome(in.nome());
        if (in.impiantoId() == null || in.stagioneId() == null)
            throw new IllegalArgumentException("Non si può salvare la campagna: manca l'impianto o la stagione.\nScegli impianto e stagione: poi salva di nuovo.");
        Societa.Stagione s = societa.stagione(in.stagioneId()).orElseThrow(() -> new IllegalArgumentException("Non si può salvare la campagna: la stagione non esiste.\nScegli una stagione dall'elenco: poi salva di nuovo."));
        if (in.periodoId() != null) {
            Societa.Periodo p = societa.periodo(in.periodoId()).orElse(null);
            if (p == null || !p.stagioneId().equals(s.id()))
                throw new IllegalArgumentException("Non si può salvare la campagna: il periodo non è della stagione scelta.\nScegli un periodo di " + s.nome() + ": oppure nessuno, per tutta la stagione.");
        }
        if (in.corsi() == null || in.corsi().isEmpty())
            throw new IllegalArgumentException("Non si può salvare la campagna: non ha corsi.\nScegli almeno un corso: poi salva di nuovo.");
        Set<UUID> ids = new LinkedHashSet<>(in.corsi());
        Map<UUID, Iscrizioni.CorsoBreve> corsi = iscrizioni.corsi(ids).stream().collect(Collectors.toMap(Iscrizioni.CorsoBreve::id, x -> x));
        for (UUID id : ids) {
            Iscrizioni.CorsoBreve co = corsi.get(id);
            if (co == null || !co.impiantoId().equals(in.impiantoId()))
                throw new IllegalArgumentException("Non si può salvare la campagna: un corso non è di questo impianto.\nScegli solo corsi dell'impianto della campagna: poi salva di nuovo.");
            // un corso già nella campagna può essere stato spento dopo: resta; uno nuovo deve essere attivo
            if (!co.attivo() && (nuova || !c.getCorsi().contains(id)))
                throw new IllegalArgumentException("Non si può salvare la campagna: il corso «" + co.nome() + "» è spento.\nRiaccendilo nel piano vasca: oppure scegli un altro corso.");
        }
        if (in.raccoltaDal() != null && in.chiusuraPrecedenze() != null && in.chiusuraPrecedenze().isBefore(in.raccoltaDal()))
            throw new IllegalArgumentException("Non si può salvare la campagna: la chiusura delle precedenze è prima dell'apertura della raccolta.\nControlla le due date: la chiusura viene dopo.");
        return s;
    }

    private static String nome(String nome) {
        if (nome == null || nome.isBlank() || nome.strip().length() > 80)
            throw new IllegalArgumentException("Non si può salvare la campagna: manca il nome, o è più lungo di 80 caratteri.\nScrivi un nome breve (es. «Piscina · 1° periodo»): poi salva di nuovo.");
        return nome.strip();
    }

    private static int durata(Integer v, int predefinita, String di) {
        return v == null ? predefinita : ImpostazioniCampagneService.durata(v, di);
    }

    /** Un corso non sta in due campagne aperte della stessa stagione con date che si accavallano (senza periodo = tutta la stagione). */
    private void controllaAltreCampagne(Campagna c, Set<UUID> corsi) {
        Contesto.Finestra mia = ctx.finestra(c);
        for (Campagna altra : campagne.apertePerCorsi(corsi, c.getStagioneId(), c.getId())) {
            Contesto.Finestra f = ctx.finestra(altra);
            if (f.dal().isAfter(mia.al()) || f.al().isBefore(mia.dal())) continue;
            UUID comune = altra.getCorsi().stream().filter(corsi::contains).findFirst().orElseThrow();
            String nome = iscrizioni.corsi(List.of(comune)).stream().map(Iscrizioni.CorsoBreve::nome).findFirst().orElse("?");
            throw new Conflitto("Non si può aprire: il corso «" + nome + "» è già nella campagna aperta «" + altra.getNome() + "» per le stesse date.\n"
                + "Togli il corso da una delle due: oppure chiudi l'altra campagna.", "CORSO_IN_ALTRA_CAMPAGNA");
        }
    }
}
