package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.clienti.Clienti;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import java.time.Clock;
import java.time.LocalDate;
import java.time.Period;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * La graduatoria dei corsi di una campagna (ADR 0026, §5 e 6a): carica le richieste nuove, calcola le categorie con
 * {@link CategorieCampagna}, ordina con la classe pura {@link Graduatoria} e compone ciò che serve all'API. Qui vive anche la
 * fotografia delle precedenze e il controllo di chi peggiora dopo una modifica.
 */
@Service
class GraduatoriaService {

    private static final DateTimeFormatter GG_MM = DateTimeFormatter.ofPattern("dd/MM");
    static final Set<StatoRichiesta> IN_GRADUATORIA = EnumSet.of(StatoRichiesta.IN_GRADUATORIA, StatoRichiesta.PROPOSTA, StatoRichiesta.ACCETTATA,
        StatoRichiesta.ISCRITTA, StatoRichiesta.SCADUTA, StatoRichiesta.IN_ATTESA);

    private final Contesto ctx;
    private final RichiesteCampagnaRepository richieste;
    private final PropostaRepository proposte;
    private final CriterioGraduatoriaRepository criteriRepo;
    private final CategorieCampagna categorie;
    private final Persone persone;
    private final Iscrizioni iscrizioni;
    private final Clienti clienti;
    private final Clock orologio;

    GraduatoriaService(Contesto ctx, RichiesteCampagnaRepository richieste, PropostaRepository proposte, CriterioGraduatoriaRepository criteriRepo,
                       CategorieCampagna categorie, Persone persone, Iscrizioni iscrizioni, Clienti clienti, Clock orologio) {
        this.ctx = ctx;
        this.richieste = richieste;
        this.proposte = proposte;
        this.criteriRepo = criteriRepo;
        this.categorie = categorie;
        this.persone = persone;
        this.iscrizioni = iscrizioni;
        this.clienti = clienti;
        this.orologio = orologio;
    }

    List<CriterioGraduatoria> criteri(UUID campagnaId) {
        return criteriRepo.findByCampagnaIdOrderByPosizione(campagnaId);
    }

    /** Il corso di una graduatoria con tutto ciò che si è calcolato. */
    record Calcolo(Campagna c, Contesto.Finestra f, UUID corsoId, List<CriterioGraduatoria> criteri, Map<UUID, String> nomiGruppi, List<Richiesta> richieste,
                   Map<UUID, CategorieCampagna.Risultato> risultati, List<Graduatoria.Riga> righe, Graduatoria.Esito esito, Integer postiPerINuovi, boolean fotografata) {

        Graduatoria.Riga riga(UUID id) { return righe.stream().filter(r -> r.id().equals(id)).findFirst().orElse(null); }
    }

    Calcolo calcola(Campagna c, Contesto.Finestra f, UUID corsoId) {
        return calcola(c, f, corsoId, richieste.nuoveDelCorso(c.getId(), corsoId));
    }

    Calcolo calcola(Campagna c, Contesto.Finestra f, UUID corsoId, List<Richiesta> rs) {
        List<CriterioGraduatoria> cr = criteri(c.getId());
        Map<UUID, String> nomi = clienti.nomiGruppi(cr.stream().map(CriterioGraduatoria::getGruppoId).filter(java.util.Objects::nonNull).toList());
        List<CategorieCampagna.Risultato> ris = categorie.calcola(c, f, cr, rs.stream().map(r -> CategorieCampagna.Esame.di(r.getPersonaId())).toList());
        Map<UUID, CategorieCampagna.Risultato> perId = new HashMap<>();
        List<Graduatoria.Riga> righe = new ArrayList<>();
        for (int i = 0; i < rs.size(); i++) {
            Richiesta r = rs.get(i);
            perId.put(r.getId(), ris.get(i));
            righe.add(riga(r, ris.get(i).indice()));
        }
        boolean fotografata = c.getPrecedenzeFotografateIl() != null;
        Integer posti = postiPerINuovi(c, f, corsoId);
        Graduatoria.Esito esito = Graduatoria.ordina(righe, cr.size(), c.getChiusuraPrecedenze(), fotografata, posti);
        return new Calcolo(c, f, corsoId, cr, nomi, rs, perId, righe, esito, posti, fotografata);
    }

    static Graduatoria.Riga riga(Richiesta r, int categoriaCalcolata) {
        return new Graduatoria.Riga(r.getId(), r.getArrivataIl(), r.getCodice(), categoriaCalcolata, r.getCategoriaManuale(), r.getCategoriaFoto(), r.getPosizioneFoto(),
            r.getVolte(), r.getStato() == StatoRichiesta.SCADUTA, IN_GRADUATORIA.contains(r.getStato()), r.getStato() == StatoRichiesta.ISCRITTA);
    }

    /**
     * I posti per i nuovi del corso: la somma, sui turni validi nel periodo, dei posti della campagna (il limite di {@code campagna_turno},
     * o i posti del turno) meno chi continua (iscritti nel giorno di conto e
     * persone con una proposta di riconferma), meno le riconferme senza turno; mai meno di 0; null se un turno è senza limite.
     */
    Integer postiPerINuovi(Campagna c, Contesto.Finestra f, UUID corsoId) {
        List<Contesto.TurnoPosti> turni = ctx.turniDelCorso(c, corsoId, f);
        int somma = 0;
        Map<UUID, Set<UUID>> riconf = new HashMap<>();
        if (!turni.isEmpty())
            for (Object[] r : proposte.riconfermeSuiTurni(c.getId(), turni.stream().map(Contesto.TurnoPosti::lezioneId).toList()))
                riconf.computeIfAbsent((UUID) r[0], k -> new HashSet<>()).add((UUID) r[1]);
        for (Contesto.TurnoPosti t : turni) {
            Integer posti = t.posti().posti();
            if (posti == null) return null;
            Set<UUID> continuano = new HashSet<>(t.turno().iscritti());
            continuano.addAll(riconf.getOrDefault(t.lezioneId(), Set.of()));
            somma += posti - continuano.size();
        }
        Set<UUID> senzaTurno = new HashSet<>();
        for (Object[] r : proposte.riconfermeSenzaTurno(c.getId())) if (corsoId.equals(r[0])) senzaTurno.add((UUID) r[1]);
        return Math.max(0, somma - senzaTurno.size());
    }

    // ── Categorie per l'API ─────────────────────────────────────────────────

    Dto.Categoria categoria(Calcolo k, int indice, String motivo, boolean corretta) {
        return categoria(k.criteri(), k.nomiGruppi(), k.c().getChiusuraPrecedenze(), indice, motivo, corretta);
    }

    Dto.Categoria categoria(List<CriterioGraduatoria> criteri, Map<UUID, String> nomiGruppi, LocalDate chiusura, int indice, String motivo, boolean corretta) {
        int n = criteri.size();
        if (indice > n + 1)
            return new Dto.Categoria(indice, TipoCategoria.DOPO_CHIUSURA, "Arrivate dopo il " + (chiusura == null ? "?" : chiusura.format(GG_MM)), motivo, corretta);
        if (indice == n + 1) return new Dto.Categoria(indice, TipoCategoria.ARRIVO, "Ordine di arrivo", motivo, corretta);
        CriterioGraduatoria x = criteri.get(indice - 1);
        return switch (x.getTipo()) {
            case FREQUENTAVA -> new Dto.Categoria(indice, TipoCategoria.FREQUENTAVA, "Frequentava prima", motivo, corretta);
            case FRATELLO -> new Dto.Categoria(indice, TipoCategoria.FRATELLO, "Fratello o sorella", motivo, corretta);
            case GRUPPO -> new Dto.Categoria(indice, TipoCategoria.GRUPPO, nomeGruppo(x, nomiGruppi), motivo, corretta);
        };
    }

    static String nomeGruppo(CriterioGraduatoria x, Map<UUID, String> nomiGruppi) {
        return x.getGruppoId() != null ? nomiGruppi.getOrDefault(x.getGruppoId(), x.getGruppoNome()) : x.getGruppoNome();
    }

    /** La categoria che conta per la richiesta, con il motivo (per lo staff). */
    Dto.Categoria categoriaDi(Calcolo k, Richiesta r) {
        if (k.riga(r.getId()) == null) return null; // annullata: fuori dal calcolo, non ha categoria
        Graduatoria.Posizionata p = k.esito().di(r.getId());
        int indice = p != null ? p.categoria() : Graduatoria.categoria(k.riga(r.getId()), k.criteri().size(), k.c().getChiusuraPrecedenze(), k.fotografata());
        CategorieCampagna.Risultato ris = k.risultati().get(r.getId());
        boolean corretta = r.getCategoriaManuale() != null && indice == r.getCategoriaManuale();
        String motivo = corretta ? "corretta a mano: " + r.getCategoriaNota() : ris != null && ris.indice() == indice ? ris.motivo() : null;
        return categoria(k, indice, motivo, corretta);
    }

    /** Dove andrebbe la richiesta se i gruppi da verificare lo fossero (solo prima della fotografia e senza correzione a mano). */
    Dto.SeVerificato seVerificato(Calcolo k, Richiesta r) {
        CategorieCampagna.Risultato ris = k.risultati().get(r.getId());
        if (ris == null || ris.indiceSeVerificato() == null || k.fotografata() || r.getCategoriaManuale() != null) return null;
        Graduatoria.Riga riga = k.riga(r.getId());
        if (riga == null || !riga.inGraduatoria() || Graduatoria.dopoChiusura(r.getArrivataIl(), k.c().getChiusuraPrecedenze())) return null;
        List<Graduatoria.Riga> ipotesi = k.righe().stream().map(x -> x.id().equals(r.getId()) ? x.conCategoriaCalcolata(ris.indiceSeVerificato()) : x).toList();
        Graduatoria.Esito e = Graduatoria.ordina(ipotesi, k.criteri().size(), k.c().getChiusuraPrecedenze(), false, k.postiPerINuovi());
        Graduatoria.Posizionata p = e.di(r.getId());
        return new Dto.SeVerificato(categoria(k, ris.indiceSeVerificato(), ris.motivoSeVerificato(), false), p.posizione());
    }

    List<Dto.BandoCategoria> bandi(Calcolo k) {
        int n = k.criteri().size();
        Map<Integer, Long> quante = k.esito().righe().stream().collect(Collectors.groupingBy(Graduatoria.Posizionata::categoria, Collectors.counting()));
        List<Dto.BandoCategoria> out = new ArrayList<>();
        for (int i = 1; i <= n + 1; i++) {
            Dto.Categoria c = categoria(k, i, null, false);
            out.add(new Dto.BandoCategoria(i, c.tipo(), c.nome(), quante.getOrDefault(i, 0L).intValue()));
        }
        if (k.c().getChiusuraPrecedenze() != null) {
            Dto.Categoria c = categoria(k, n + 2, null, false);
            out.add(new Dto.BandoCategoria(n + 2, c.tipo(), c.nome(), quante.getOrDefault(n + 2, 0L).intValue()));
        }
        return out;
    }

    // ── L'elenco della graduatoria ──────────────────────────────────────────

    @Transactional(readOnly = true)
    Dto.GraduatoriaDto graduatoria(Utente u, UUID campagnaId, UUID corsoId) {
        Campagna c = ctx.campagna(campagnaId);
        ctx.leggere(u, c.getImpiantoId());
        if (corsoId == null || !c.getCorsi().contains(corsoId))
            throw new IllegalArgumentException("Non si può leggere la graduatoria: il corso non è tra quelli della campagna.\nScegli un corso della campagna: poi riprova.");
        Contesto.Finestra f = ctx.finestra(c);
        Calcolo k = calcola(c, f, corsoId);
        Map<UUID, Richiesta> perId = k.richieste().stream().collect(Collectors.toMap(Richiesta::getId, r -> r));
        Map<UUID, Persone.PersonaScheda> schede = persone.schede(k.richieste().stream().map(Richiesta::getPersonaId).collect(Collectors.toSet()));
        Set<UUID> lezioni = new HashSet<>();
        k.richieste().forEach(r -> lezioni.addAll(r.getPreferenze()));
        Map<UUID, Contesto.TurnoPosti> turni = ctx.turniPerId(c, lezioni, f.g());
        Map<UUID, Proposta> corrente = new HashMap<>();
        proposte.findByRichiestaIdInOrderByNumeroDesc(perId.keySet()).forEach(p -> corrente.putIfAbsent(p.getRichiestaId(), p));
        Map<UUID, List<String>> daVerificare = daVerificare(c, k.richieste());
        List<Dto.RigaGraduatoria> righe = k.esito().righe().stream().map(p -> rigaDto(k, p, perId.get(p.id()), schede, turni, corrente, daVerificare)).toList();
        List<Dto.RigaGraduatoria> fuori = k.esito().fuori().stream().map(p -> rigaDto(k, p, perId.get(p.id()), schede, turni, corrente, daVerificare)).toList();
        String nomeCorso = iscrizioni.corsi(List.of(corsoId)).stream().map(Iscrizioni.CorsoBreve::nome).findFirst().orElse("?");
        return new Dto.GraduatoriaDto(c.getId(), corsoId, nomeCorso, c.getChiusuraPrecedenze(), c.getPrecedenzeFotografateIl(), k.fotografata(), k.postiPerINuovi(),
            righe.size(), bandi(k), righe, fuori);
    }

    /** I nomi dei gruppi dichiarati e non ancora verificati, per richiesta. */
    Map<UUID, List<String>> daVerificare(Campagna c, List<Richiesta> rs) {
        Map<UUID, List<String>> out = new HashMap<>();
        Map<UUID, UUID> personaDi = new HashMap<>();
        rs.forEach(r -> personaDi.put(r.getId(), r.getPersonaId()));
        Map<UUID, List<String>> perPersona = new HashMap<>();
        clienti.appartenenzeDi(personaDi.values()).stream().filter(a -> !a.verificata() && a.dichiarabile())
            .forEach(a -> perPersona.computeIfAbsent(a.personaId(), x -> new ArrayList<>()).add(a.nome()));
        rs.forEach(r -> out.put(r.getId(), perPersona.getOrDefault(r.getPersonaId(), List.of()).stream().sorted().toList()));
        return out;
    }

    private Dto.RigaGraduatoria rigaDto(Calcolo k, Graduatoria.Posizionata p, Richiesta r, Map<UUID, Persone.PersonaScheda> schede, Map<UUID, Contesto.TurnoPosti> turni,
                                        Map<UUID, Proposta> corrente, Map<UUID, List<String>> daVerificare) {
        Persone.PersonaScheda s = schede.get(r.getPersonaId());
        Integer eta = s == null || s.dataNascita() == null ? null : Period.between(s.dataNascita(), k.f().g()).getYears();
        List<Dto.TurnoBreve> pref = r.getPreferenze().stream().map(turni::get).filter(java.util.Objects::nonNull).map(t -> ctx.vista(t, r.getPersonaId(), null, r.getPreferenze())).toList();
        Proposta pr = corrente.get(r.getId());
        LocalDate scade = pr != null && (pr.getStato() == StatoProposta.APERTA || pr.getStato() == StatoProposta.SCADUTA) ? pr.getScadeIl() : null;
        return new Dto.RigaGraduatoria(r.getId(), p.posizione(), categoriaDi(k, r), r.getCodice(), r.getPersonaId(), s == null ? "?" : s.nome(), s == null ? "?" : s.cognome(), eta,
            r.getArrivataIl(), r.getCanale(), r.getVolte(), pref, r.isQualsiasiTurno(), r.getStato(), scade, p.entroIPosti(), daVerificare.getOrDefault(r.getId(), List.of()));
    }

    // ── Fotografia e posizioni che peggiorano ───────────────────────────────

    /**
     * Fotografa le precedenze della campagna se la chiusura è passata e non l'ha ancora fatto nessuno: per ogni richiesta nuova arrivata
     * entro la chiusura salva categoria e posizione. Senza utente (la fa il lavoro notturno). Restituisce se ha fotografato.
     */
    @Transactional
    boolean fotografa(UUID campagnaId) {
        Campagna c = ctx.bloccata(campagnaId);
        LocalDate oggi = ctx.oggi();
        if (c.getStato() != StatoCampagna.APERTA || c.getChiusuraPrecedenze() == null || !oggi.isAfter(c.getChiusuraPrecedenze()) || c.getPrecedenzeFotografateIl() != null)
            return false;
        Contesto.Finestra f = ctx.finestra(c);
        for (UUID corso : c.getCorsi()) {
            Calcolo k = calcola(c, f, corso);
            applicaFoto(k, Graduatoria.fotografa(k.righe(), k.criteri().size(), c.getChiusuraPrecedenze()));
        }
        c.fotografata(orologio.instant());
        richieste.flush();
        return true;
    }

    private void applicaFoto(Calcolo k, Map<UUID, Graduatoria.Foto> foto) {
        for (Richiesta r : k.richieste()) {
            Graduatoria.Foto x = foto.get(r.getId());
            if (x != null) r.foto(x.categoria(), x.posizione());
        }
    }

    /**
     * Dopo una modifica già applicata alle richieste del corso (nuova richiesta entro la chiusura, categoria o «arrivata il» corretti):
     * a precedenze fotografate rifà le posizioni fotografate con le categorie fotografate (o corrette) e conta quante richieste
     * scendono rispetto a {@code prima}. Se scendono, serve il permesso «Campagne» e la conferma: altrimenti l'eccezione annulla tutto.
     * Prima della fotografia non fa niente.
     */
    void dopoModifica(Utente u, Campagna c, Contesto.Finestra f, UUID corsoId, UUID modificata, Graduatoria.Esito prima, Boolean conferma) {
        if (c.getPrecedenzeFotografateIl() == null) return;
        richieste.flush();
        Calcolo k = calcola(c, f, corsoId);
        Map<UUID, Graduatoria.Foto> foto = Graduatoria.fotografa(k.righe(), k.criteri().size(), c.getChiusuraPrecedenze());
        List<Graduatoria.Riga> nuove = Graduatoria.conFoto(k.righe(), foto);
        Graduatoria.Esito dopo = Graduatoria.ordina(nuove, k.criteri().size(), c.getChiusuraPrecedenze(), true, k.postiPerINuovi());
        int peggiorano = Graduatoria.peggiorano(prima, dopo, modificata);
        if (peggiorano > 0) {
            if (u == null || !ctx.puo(u, Permesso.CAMPAGNE, c.getImpiantoId()))
                throw new AccessDeniedException("Non puoi farlo: " + scenderebbero(peggiorano) + " e per cambiare le posizioni dopo la chiusura serve il permesso «Campagne».\nChiedi a chi gestisce le campagne: può farlo lui.");
            if (!Boolean.TRUE.equals(conferma))
                throw new Conflitto("Non si può farlo senza conferma: " + scenderebbero(peggiorano) + ".\nControlla l'elenco: se vuoi procedere, conferma di nuovo.", "POSIZIONI_PEGGIORANO",
                    Map.of("peggiorano", peggiorano));
        }
        applicaFoto(k, foto);
        richieste.flush();
    }

    private static String scenderebbero(int n) {
        return n == 1 ? "1 posizione scenderebbe" : n + " posizioni scenderebbero";
    }
}
