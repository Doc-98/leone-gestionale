package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.clienti.Clienti;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Le richieste nuove (ADR 0026, §4 e 6a): anteprima, registrazione per conto della famiglia con il codice di domanda, modifica,
 * correzione della categoria e rientro di una riconferma scaduta. Ogni azione blocca prima la campagna (le posizioni e i codici si
 * danno uno alla volta); una che fallisce non salva niente.
 */
@Service
class NuoveRichiesteService {

    private final Contesto ctx;
    private final RichiesteCampagneService vista;
    private final RichiesteCampagnaRepository richieste;
    private final PropostaRepository proposte;
    private final Storico storico;
    private final GraduatoriaService graduatoria;
    private final CategorieCampagna categorie;
    private final Persone persone;
    private final Clienti clienti;
    private final Iscrizioni iscrizioni;
    private final Clock orologio;

    NuoveRichiesteService(Contesto ctx, RichiesteCampagneService vista, RichiesteCampagnaRepository richieste, PropostaRepository proposte, Storico storico, GraduatoriaService graduatoria,
                          CategorieCampagna categorie, Persone persone, Clienti clienti, Iscrizioni iscrizioni, Clock orologio) {
        this.proposte = proposte;
        this.ctx = ctx;
        this.vista = vista;
        this.richieste = richieste;
        this.storico = storico;
        this.graduatoria = graduatoria;
        this.categorie = categorie;
        this.persone = persone;
        this.clienti = clienti;
        this.iscrizioni = iscrizioni;
        this.orologio = orologio;
    }

    // ── Controlli comuni ────────────────────────────────────────────────────

    /** Ciò che la famiglia sceglie, già controllato. */
    private record Scelte(int volte, List<UUID> preferenze, boolean qualsiasi, UUID stessoTurnoDi, UUID richiedenteId, List<Dto.GruppoInput> gruppi) {}

    private static IllegalArgumentException errore(String cosa, String fare) {
        return new IllegalArgumentException("Non si può registrare la richiesta: " + cosa + ".\n" + fare);
    }

    private static String nota(String nota) {
        if (nota == null || nota.isBlank()) return null;
        if (nota.strip().length() > 300) throw new IllegalArgumentException("La nota è troppo lunga: al massimo 300 caratteri.\nAccorciala: poi salva di nuovo.");
        return nota.strip();
    }

    private static int volte(Integer v) {
        int x = v == null ? 1 : v;
        if (x < 1 || x > 7) throw errore("le volte a settimana vanno da 1 a 7", "Scegli quante volte a settimana: poi salva di nuovo.");
        return x;
    }

    /** I turni scelti: del corso, validi nel periodo, tutti diversi; «qualsiasi turno» esclude le preferenze, altrimenti almeno una per volta. */
    private static List<UUID> preferenze(List<UUID> pref, boolean qualsiasi, int volte, List<Contesto.TurnoPosti> validi, boolean contaLeVolte) {
        List<UUID> p = pref == null ? List.of() : pref;
        Set<UUID> ammessi = validi.stream().map(Contesto.TurnoPosti::lezioneId).collect(Collectors.toSet());
        if (!ammessi.containsAll(p) || new HashSet<>(p).size() != p.size())
            throw errore("un turno scelto non è del corso, non vale nel periodo o è ripetuto", "Scegli turni diversi tra quelli del corso.");
        if (contaLeVolte) {
            if (qualsiasi && !p.isEmpty()) throw errore("hai scelto «qualsiasi turno» e anche dei turni", "Togli i turni oppure togli «qualsiasi turno»: poi salva di nuovo.");
            if (!qualsiasi && p.size() < volte)
                throw errore("i turni scelti sono meno delle volte a settimana", "Scegli almeno " + volte + (volte == 1 ? " turno" : " turni") + ": oppure «qualsiasi turno».");
        }
        return p;
    }

    private UUID stessoTurnoDi(Campagna c, UUID personaId, UUID richiestaFratello) {
        if (richiestaFratello == null) return null;
        Richiesta altra = richieste.findById(richiestaFratello).orElse(null);
        boolean ok = c.isFratelliStessoTurno() && personaId != null && altra != null && altra.getCampagnaId().equals(c.getId()) && altra.getStato() != StatoRichiesta.ANNULLATA
            && persone.fratelliDiTutti(List.of(personaId)).getOrDefault(personaId, Set.of()).contains(altra.getPersonaId());
        if (!ok)
            throw errore("«nello stesso turno di» non è la richiesta di un fratello o una sorella in questa campagna, oppure la campagna non lo permette", "Scegli una richiesta dall'elenco dei fratelli: oppure togli la scelta.");
        return altra.getId();
    }

    private UUID richiedente(UUID personaId, UUID richiedenteId) {
        if (richiedenteId == null) return null;
        if (personaId == null || persone.tutoriDi(personaId).stream().noneMatch(t -> t.personaId().equals(richiedenteId)))
            throw errore("chi chiede non è un tutore della persona", "Scegli uno dei tutori della scheda: oppure toglilo.");
        return richiedenteId;
    }

    private List<Dto.GruppoInput> gruppi(List<Dto.GruppoInput> in) {
        if (in == null || in.isEmpty()) return List.of();
        Set<UUID> ammessi = clienti.gruppiDichiarabili().stream().map(Clienti.GruppoDichiarabile::gruppoId).collect(Collectors.toSet());
        Map<UUID, Dto.GruppoInput> out = new java.util.LinkedHashMap<>();
        for (Dto.GruppoInput g : in) {
            if (g == null || g.gruppoId() == null || !ammessi.contains(g.gruppoId()))
                throw errore("un gruppo non si può dichiarare o non esiste più", "Scegli i gruppi tra quelli dell'elenco: poi salva di nuovo.");
            out.merge(g.gruppoId(), g, (a, b) -> new Dto.GruppoInput(a.gruppoId(), a.verificato() || b.verificato()));
        }
        return new ArrayList<>(out.values());
    }

    private void dichiara(Utente u, Campagna c, UUID personaId, List<Dto.GruppoInput> gruppi) {
        for (Dto.GruppoInput g : gruppi) {
            if (g.verificato() && !ctx.puo(u, Permesso.CLIENTI, c.getImpiantoId()))
                throw new AccessDeniedException("Non puoi segnare un gruppo come già verificato: ti manca il permesso «Clienti».\nRegistralo da verificare: la verifica la fa chi ha il permesso.");
        }
        for (Dto.GruppoInput g : gruppi) clienti.dichiaraGruppo(personaId, g.gruppoId(), g.verificato(), u.personaId());
    }

    private Instant arrivataIl(Campagna c, Instant dato, String nota) {
        Instant ora = orologio.instant();
        if (dato == null) return ora;
        if (dato.isAfter(ora.plusSeconds(60))) throw errore("«arrivata il» è nel futuro", "Scegli adesso o un momento passato: poi salva di nuovo.");
        if (dato.isBefore(ora.minusSeconds(600)) && nota == null)
            throw errore("«arrivata il» è nel passato e manca la nota", "Scrivi nella nota perché la richiesta è arrivata prima (es. «email letta il giorno dopo»).");
        if (c.getRaccoltaDal() != null && Graduatoria.giorno(dato).isBefore(c.getRaccoltaDal()))
            throw errore("«arrivata il» è prima dell'apertura della raccolta (" + c.getRaccoltaDal() + ")", "Scegli un momento dall'apertura della raccolta in poi.");
        return dato;
    }

    private Canale canale(Canale canale) {
        if (canale == null || canale == Canale.APP)
            throw errore("manca il canale", "Scegli come è arrivata la richiesta: sportello, telefono, email o modulo.");
        return canale;
    }

    private void chiusa(Campagna c) {
        ctx.richiediAperta(c);
    }

    // ── Anteprima ───────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    Dto.AnteprimaNuova anteprima(Utente u, UUID campagnaId, Dto.NuovaRichiestaInput in) {
        Campagna c = ctx.campagna(campagnaId);
        ctx.richiediIscrizioni(u, c.getImpiantoId());
        chiusa(c);
        if (in == null || in.corsoId() == null || !c.getCorsi().contains(in.corsoId()))
            throw errore("il corso non è tra quelli della campagna", "Scegli un corso della campagna: poi riprova.");
        Contesto.Finestra f = ctx.finestra(c);
        List<UUID> pref = preferenze(in.preferenze(), false, 1, ctx.turniDelCorso(c, in.corsoId(), f), false);
        UUID personaId = in.persona() == null ? null : in.persona().personaId();
        if (personaId != null && persone.schede(List.of(personaId)).isEmpty()) throw new NonTrovato("Non si trova la persona: forse è stata tolta.\nCercala di nuovo: poi riprova.");
        List<Dto.GruppoInput> gr = gruppi(in.gruppi());
        Set<UUID> ver = gr.stream().filter(Dto.GruppoInput::verificato).map(Dto.GruppoInput::gruppoId).collect(Collectors.toSet());
        Set<UUID> daVer = gr.stream().filter(g -> !g.verificato()).map(Dto.GruppoInput::gruppoId).collect(Collectors.toSet());
        Instant arrivo = in.arrivataIl() != null ? in.arrivataIl() : orologio.instant();
        int volte = volte(in.volte());

        GraduatoriaService.Calcolo k = graduatoria.calcola(c, f, in.corsoId());
        CategorieCampagna.Risultato ris = categorie.calcola(c, f, k.criteri(), List.of(new CategorieCampagna.Esame(personaId, ver, daVer))).getFirst();
        UUID idFinto = UUID.randomUUID();
        Graduatoria.Riga ipotetica = new Graduatoria.Riga(idFinto, arrivo, "~", ris.indice(), null, null, null, volte, false, true);
        int n = k.criteri().size();
        Graduatoria.Esito e = simula(k, ipotetica);
        Graduatoria.Posizionata p = e.di(idFinto);
        Dto.Categoria cat = graduatoria.categoria(k, p.categoria(), p.categoria() == ris.indice() ? ris.motivo() : null, false);
        Dto.SeVerificato se = null;
        if (ris.indiceSeVerificato() != null && !k.fotografata() && !Graduatoria.dopoChiusura(arrivo, c.getChiusuraPrecedenze())) {
            Graduatoria.Posizionata q = simula(k, ipotetica.conCategoriaCalcolata(ris.indiceSeVerificato())).di(idFinto);
            se = new Dto.SeVerificato(graduatoria.categoria(k, ris.indiceSeVerificato(), ris.motivoSeVerificato(), false), q.posizione());
        }
        LocalDate oggi = f.oggi();
        List<Dto.AvvisoNuova> avvisi = new ArrayList<>();
        if (personaId != null && !richieste.nuoveAttiveDi(c.getId(), personaId).isEmpty()) avvisi.add(Dto.AvvisoNuova.GIA_RICHIESTA);
        if (personaId != null && !richieste.riconfermeValideDi(c.getId(), personaId).isEmpty()) avvisi.add(Dto.AvvisoNuova.HA_RICONFERMA);
        if (c.getRaccoltaDal() != null && oggi.isBefore(c.getRaccoltaDal())) avvisi.add(Dto.AvvisoNuova.RACCOLTA_NON_APERTA);
        if (Graduatoria.dopoChiusura(arrivo, c.getChiusuraPrecedenze())) avvisi.add(Dto.AvvisoNuova.PRECEDENZE_CHIUSE);

        List<Dto.FratelloRichiesta> fratelli = List.of();
        if (c.isFratelliStessoTurno() && personaId != null) {
            Set<UUID> fr = persone.fratelliDiTutti(List.of(personaId)).getOrDefault(personaId, Set.of());
            List<Richiesta> rs = fr.isEmpty() ? List.of() : richieste.diPersone(c.getId(), fr).stream()
                .filter(r -> r.getStato() != StatoRichiesta.RINUNCIATA && r.getStato() != StatoRichiesta.CHIUSA).toList();
            fratelli = vista.righe(rs).stream().map(r -> new Dto.FratelloRichiesta(r.id(), r.personaId(), r.nome() + " " + r.cognome(), r.corso(), r.turno())).toList();
        }
        Map<UUID, Clienti.AppartenenzaDi> sue = new java.util.HashMap<>();
        if (personaId != null) clienti.appartenenzeDi(List.of(personaId)).forEach(a -> sue.put(a.gruppoId(), a));
        List<Dto.GruppoDichiarabile> dichiarabili = clienti.gruppiDichiarabili().stream().map(g -> {
            Clienti.AppartenenzaDi a = sue.get(g.gruppoId());
            return new Dto.GruppoDichiarabile(g.gruppoId(), g.nome(), g.frase(), a == null ? null : new Dto.GruppoDichiarato(a.appartenenzaId(), a.gruppoId(), a.nome(), a.verificata()));
        }).toList();
        int totale = (int) k.righe().stream().filter(Graduatoria.Riga::inGraduatoria).count() + 1;
        return new Dto.AnteprimaNuova(cat, p.posizione(), totale, k.postiPerINuovi(), se, fratelli, dichiarabili, avvisi);
    }

    /** Il corso con una riga in più: la posizione che avrebbe. A precedenze fotografate la fotografia si rifà con la riga dentro. */
    private Graduatoria.Esito simula(GraduatoriaService.Calcolo k, Graduatoria.Riga nuova) {
        List<Graduatoria.Riga> righe = new ArrayList<>(k.righe());
        righe.add(nuova);
        int n = k.criteri().size();
        if (k.fotografata()) righe = new ArrayList<>(Graduatoria.conFoto(righe, Graduatoria.fotografa(righe, n, k.c().getChiusuraPrecedenze())));
        return Graduatoria.ordina(righe, n, k.c().getChiusuraPrecedenze(), k.fotografata(), k.postiPerINuovi());
    }

    // ── Registrazione ───────────────────────────────────────────────────────

    @Transactional
    Dto.Richiesta crea(Utente u, UUID campagnaId, Dto.NuovaRichiestaInput in) {
        Campagna c = ctx.bloccata(campagnaId);
        ctx.richiediIscrizioni(u, c.getImpiantoId());
        chiusa(c);
        Contesto.Finestra f = ctx.finestra(c);
        if (c.getRaccoltaDal() != null && f.oggi().isBefore(c.getRaccoltaDal()))
            throw new Conflitto("Non si può registrare la richiesta: la raccolta apre il " + c.getRaccoltaDal() + ".\nAspetta quel giorno: poi registra la richiesta.", "RACCOLTA_NON_APERTA");
        if (in == null || in.persona() == null || (in.persona().personaId() == null && in.persona().nuovaPersona() == null))
            throw errore("manca la persona", "Cerca la persona tra i clienti oppure inserisci nome e cognome.");
        if (in.corsoId() == null || !c.getCorsi().contains(in.corsoId()))
            throw errore("il corso non è tra quelli della campagna", "Scegli un corso della campagna: poi salva di nuovo.");
        UUID personaId = in.persona().personaId();
        Dto.NuovaPersona nuovaPersona = personaId == null ? in.persona().nuovaPersona() : null;
        if (personaId != null && persone.schede(List.of(personaId)).isEmpty()) throw new NonTrovato("Non si trova la persona: forse è stata tolta.\nCercala di nuovo: poi riprova.");
        if (nuovaPersona != null) {
            String nome = nuovaPersona.nome() == null ? "" : nuovaPersona.nome().strip(), cognome = nuovaPersona.cognome() == null ? "" : nuovaPersona.cognome().strip();
            if (nome.isEmpty() || cognome.isEmpty() || nome.length() > 80 || cognome.length() > 80)
                throw errore("nome o cognome mancano o sono troppo lunghi", "Scrivi nome e cognome (al massimo 80 caratteri ognuno).");
            if (nuovaPersona.dataNascita() != null && nuovaPersona.dataNascita().isAfter(f.oggi()))
                throw errore("la data di nascita è nel futuro", "Controlla la data di nascita: poi salva di nuovo.");
        }
        int volte = volte(in.volte());
        boolean qualsiasi = Boolean.TRUE.equals(in.qualsiasiTurno());
        List<UUID> pref = preferenze(in.preferenze(), qualsiasi, volte, ctx.turniDelCorso(c, in.corsoId(), f), true);
        UUID stesso = stessoTurnoDi(c, personaId, in.stessoTurnoDi());
        if (in.stessoTurnoDi() != null && personaId == null) throw errore("una persona nuova non ha fratelli registrati", "Registra prima la persona: poi scegli lo stesso turno del fratello.");
        UUID richiedente = richiedente(personaId, in.richiedenteId());
        if (in.richiedenteId() != null && personaId == null) throw errore("una persona nuova non ha tutori registrati", "Registra la persona e i tutori dalla scheda: poi chi chiede.");
        List<Dto.GruppoInput> gr = gruppi(in.gruppi());
        Canale canale = canale(in.canale());
        String nota = nota(in.nota());
        Instant arrivo = arrivataIl(c, in.arrivataIl(), nota);
        if (personaId != null) {
            if (!richieste.nuoveAttiveDi(c.getId(), personaId).isEmpty())
                throw new Conflitto("Non si può registrare la richiesta: la persona ne ha già una in questa campagna.\nApri quella che c'è: oppure annullala e registra di nuovo.", "GIA_RICHIESTA");
            if (!richieste.riconfermeValideDi(c.getId(), personaId).isEmpty())
                throw new Conflitto("Non si può registrare la richiesta: la persona ha già una riconferma in questa campagna.\nUsa la riconferma: per cambiare corso o turno si modifica quella.", "HA_RICONFERMA");
        }
        for (Dto.GruppoInput g : gr)
            if (g.verificato() && !ctx.puo(u, Permesso.CLIENTI, c.getImpiantoId()))
                throw new AccessDeniedException("Non puoi segnare un gruppo come già verificato: ti manca il permesso «Clienti».\nRegistralo da verificare: la verifica la fa chi ha il permesso.");

        if (nuovaPersona != null) personaId = persone.crea(nuovaPersona.nome().strip(), nuovaPersona.cognome().strip(), nuovaPersona.dataNascita()).id();
        dichiara(u, c, personaId, gr);
        boolean entro = !Graduatoria.dopoChiusura(arrivo, c.getChiusuraPrecedenze());
        boolean serveFoto = c.getPrecedenzeFotografateIl() != null && entro;
        Graduatoria.Esito prima = serveFoto ? graduatoria.calcola(c, f, in.corsoId()).esito() : null;

        String codice = CodiceDomanda.genera(c.getPrefisso(), CodiceDomanda::seiCaratteri, richieste::existsByCodice);
        Richiesta r = Richiesta.nuova(c.getId(), personaId, in.corsoId(), codice, arrivo, canale, u.personaId(), orologio.instant());
        r.scelte(volte, qualsiasi, richiedente, stesso);
        r.stessoTurno(stesso != null);
        r.nota(nota);
        r.getPreferenze().addAll(pref);
        richieste.saveAndFlush(r);
        storico.scrivi(r.getId(), TipoEvento.RICHIESTA, u, Graduatoria.giorno(arrivo), canale, nota, true);
        if (serveFoto) graduatoria.dopoModifica(u, c, f, in.corsoId(), r.getId(), prima, in.confermaPeggiorano());
        return vista.dettaglio(u, r.getId());
    }

    // ── Modifica ────────────────────────────────────────────────────────────

    @Transactional
    Dto.Richiesta modifica(Utente u, UUID id, Dto.ModificaRichiestaInput in) {
        UUID campagnaId = richieste.campagnaDi(id).orElseThrow(() -> new NonTrovato("Non si trova la richiesta: forse è stata tolta.\nAggiorna la pagina: l'elenco è già cambiato."));
        Campagna c = ctx.bloccata(campagnaId);
        Richiesta r = vista.trova(id);
        ctx.richiediIscrizioni(u, c.getImpiantoId());
        chiusa(c);
        if (r.getTipo() != TipoRichiesta.NUOVA || !(r.getStato() == StatoRichiesta.IN_GRADUATORIA || r.getStato() == StatoRichiesta.PROPOSTA || r.getStato() == StatoRichiesta.SCADUTA))
            throw new Conflitto("Non si può modificare la richiesta: " + (r.getTipo() == TipoRichiesta.NUOVA ? "è " + r.getStato().testo() : "è una riconferma") + ".\n"
                + "Si modificano solo le richieste nuove in graduatoria, proposte o scadute: aggiorna la pagina se è cambiato.", "STATO_NON_VALIDO");
        if (in == null) throw new IllegalArgumentException("Non si può salvare la richiesta: manca il contenuto.\nRicarica la pagina: poi salva di nuovo.");
        Contesto.Finestra f = ctx.finestra(c);
        boolean cambiaArrivo = in.arrivataIl() != null && !in.arrivataIl().equals(r.getArrivataIl());
        String nota = nota(in.nota());
        if (cambiaArrivo) {
            if (!ctx.puo(u, Permesso.CAMPAGNE, c.getImpiantoId()))
                throw new AccessDeniedException("Non puoi cambiare «arrivata il»: ti manca il permesso «Campagne».\nChiedi a chi gestisce le campagne: può farlo lui.");
            if (nota == null) throw errore("manca la nota che spiega perché «arrivata il» cambia", "Scrivi la nota: resta nello storico della richiesta.");
        }
        int volte = in.volte() != null ? volte(in.volte()) : r.getVolte();
        // la bozza di assegnazione (fase 3) non può avere più turni delle volte a settimana
        int turniInBozza = proposte.findByRichiestaIdOrderByNumeroDesc(r.getId()).stream().filter(x -> x.getStato() == StatoProposta.BOZZA).mapToInt(x -> x.getTurni().size()).max().orElse(0);
        if (volte < turniInBozza)
            throw errore("le volte a settimana (" + volte + ") sono meno dei turni della bozza (" + turniInBozza + ")", "Togli un turno dalla bozza nella griglia di assegnazione: poi cambia le volte.");
        boolean qualsiasi = in.qualsiasiTurno() != null ? in.qualsiasiTurno() : r.isQualsiasiTurno();
        List<UUID> pref = in.preferenze() != null ? in.preferenze() : (qualsiasi ? List.of() : r.getPreferenze());
        pref = preferenze(pref, qualsiasi, volte, ctx.turniDelCorso(c, r.getCorsoId(), f), true);
        // null = non cambia; per toglierli c'è il campo esplicito «togliStessoTurnoDi» / «togliRichiedente»
        boolean togliStesso = Boolean.TRUE.equals(in.togliStessoTurnoDi()), togliRichiedente = Boolean.TRUE.equals(in.togliRichiedente());
        if ((togliStesso && in.stessoTurnoDi() != null) || (togliRichiedente && in.richiedenteId() != null))
            throw errore("si chiede insieme di scegliere e di togliere «nello stesso turno di» o «chi chiede»", "Scegli una cosa sola: poi salva di nuovo.");
        UUID stesso = togliStesso ? null : in.stessoTurnoDi() != null ? stessoTurnoDi(c, r.getPersonaId(), in.stessoTurnoDi()) : r.getStessoTurnoDi();
        UUID richiedente = togliRichiedente ? null : in.richiedenteId() != null ? richiedente(r.getPersonaId(), in.richiedenteId()) : r.getRichiedenteId();
        List<Dto.GruppoInput> gr = gruppi(in.gruppi());
        Instant arrivo = r.getArrivataIl();
        if (cambiaArrivo) {
            arrivo = arrivataIl(c, in.arrivataIl(), nota);
        }
        for (Dto.GruppoInput g : gr)
            if (g.verificato() && !ctx.puo(u, Permesso.CLIENTI, c.getImpiantoId()))
                throw new AccessDeniedException("Non puoi segnare un gruppo come già verificato: ti manca il permesso «Clienti».\nRegistralo da verificare: la verifica la fa chi ha il permesso.");

        boolean serveFoto = cambiaArrivo && c.getPrecedenzeFotografateIl() != null;
        Graduatoria.Esito prima = serveFoto ? graduatoria.calcola(c, f, r.getCorsoId()).esito() : null;
        dichiara(u, c, r.getPersonaId(), gr);
        r.scelte(volte, qualsiasi, richiedente, stesso);
        r.stessoTurno(stesso != null);
        if (cambiaArrivo) r.arrivataIl(arrivo);
        List<UUID> nuovePref = new ArrayList<>(pref);
        r.getPreferenze().clear();
        richieste.saveAndFlush(r);
        r.getPreferenze().addAll(nuovePref);
        r.getTurniEsclusi().removeAll(nuovePref);
        richieste.saveAndFlush(r);
        storico.scrivi(r.getId(), TipoEvento.MODIFICATA, u, null, null, nota, false);
        if (serveFoto) graduatoria.dopoModifica(u, c, f, r.getCorsoId(), r.getId(), prima, in.confermaPeggiorano());
        return vista.dettaglio(u, r.getId());
    }

    // ── Correzione della categoria ──────────────────────────────────────────

    @Transactional
    Dto.Richiesta categoria(Utente u, UUID id, Dto.CategoriaInput in) {
        UUID campagnaId = richieste.campagnaDi(id).orElseThrow(() -> new NonTrovato("Non si trova la richiesta: forse è stata tolta.\nAggiorna la pagina: l'elenco è già cambiato."));
        Campagna c = ctx.bloccata(campagnaId);
        Richiesta r = vista.trova(id);
        ctx.richiediCampagne(u, c.getImpiantoId());
        chiusa(c);
        if (r.getTipo() != TipoRichiesta.NUOVA || r.getStato() == StatoRichiesta.ANNULLATA)
            throw new Conflitto("Non si può correggere la categoria: " + (r.getTipo() == TipoRichiesta.NUOVA ? "la richiesta è annullata" : "una riconferma non ha categoria") + ".\nLa categoria si corregge solo per le richieste nuove non annullate.", "STATO_NON_VALIDO");
        if (Graduatoria.dopoChiusura(r.getArrivataIl(), c.getChiusuraPrecedenze()))
            throw new Conflitto("Non si può correggere la categoria: la richiesta è arrivata dopo la chiusura delle precedenze.\nLe richieste arrivate dopo stanno in fondo, in ordine di arrivo.", "ARRIVATA_DOPO_CHIUSURA");
        if (in == null || in.nota() == null || in.nota().isBlank() || in.nota().strip().length() > 300)
            throw new IllegalArgumentException("Non si può correggere la categoria: manca la nota, o è più lunga di 300 caratteri.\nScrivi perché la categoria cambia: resta nello storico.");
        Contesto.Finestra f = ctx.finestra(c);
        List<CriterioGraduatoria> cr = graduatoria.criteri(c.getId());
        if (in.indice() != null && (in.indice() < 1 || in.indice() > cr.size() + 1))
            throw new IllegalArgumentException("Non si può correggere la categoria: quella scelta non esiste.\nScegli una categoria dell'elenco: poi salva di nuovo.");
        GraduatoriaService.Calcolo prima = graduatoria.calcola(c, f, r.getCorsoId());
        Dto.Categoria vecchia = graduatoria.categoriaDi(prima, r);
        String nota = in.nota().strip();
        r.categoriaCorretta(in.indice(), u.personaId(), orologio.instant(), nota);
        richieste.saveAndFlush(r);
        graduatoria.dopoModifica(u, c, f, r.getCorsoId(), r.getId(), prima.esito(), in.confermaPeggiorano());
        GraduatoriaService.Calcolo dopo = graduatoria.calcola(c, f, r.getCorsoId());
        Dto.Categoria nuova = graduatoria.categoriaDi(dopo, r);
        storico.scrivi(r.getId(), TipoEvento.CATEGORIA, u, null, null, "da " + vecchia.indice() + " · " + vecchia.nome() + " a " + nuova.indice() + " · " + nuova.nome() + ": " + nota, false);
        return vista.dettaglio(u, r.getId());
    }

    // ── Rientra tra le nuove ────────────────────────────────────────────────

    @Transactional
    Dto.Richiesta rientra(Utente u, UUID id, Dto.RientraInput in) {
        UUID campagnaId = richieste.campagnaDi(id).orElseThrow(() -> new NonTrovato("Non si trova la richiesta: forse è stata tolta.\nAggiorna la pagina: l'elenco è già cambiato."));
        Campagna c = ctx.bloccata(campagnaId);
        Richiesta r = vista.trova(id);
        ctx.richiediIscrizioni(u, c.getImpiantoId());
        chiusa(c);
        if (r.getTipo() != TipoRichiesta.RICONFERMA || r.getStato() != StatoRichiesta.SCADUTA)
            throw new Conflitto("Non si può far rientrare tra le nuove: la richiesta " + (r.getTipo() == TipoRichiesta.RICONFERMA ? "è " + r.getStato().testo() : "non è una riconferma") + ".\n"
                + "Rientra solo una riconferma scaduta: aggiorna la pagina se è cambiato.", "STATO_NON_VALIDO");
        Canale canale = in == null || in.canale() == null ? Canale.SPORTELLO : in.canale();
        if (canale == Canale.APP) throw new IllegalArgumentException("Non si può far rientrare tra le nuove: il canale «app» è per l'app delle famiglie.\nScegli sportello, telefono, email o modulo.");
        String nota = nota(in == null ? null : in.nota());
        if (!richieste.nuoveAttiveDi(c.getId(), r.getPersonaId()).isEmpty())
            throw new Conflitto("Non si può far rientrare tra le nuove: la persona ha già una richiesta nuova in questa campagna.\nApri quella che c'è: oppure annullala e riprova.", "GIA_RICHIESTA");
        Contesto.Finestra f = ctx.finestra(c);
        Set<UUID> validi = ctx.turniDelCorso(c, r.getCorsoId(), f).stream().map(Contesto.TurnoPosti::lezioneId).collect(Collectors.toSet());
        List<UUID> valide = r.getPreferenze().stream().filter(validi::contains).toList();
        // come alla creazione: o ci sono almeno tante preferenze quante «volte», o la richiesta è «qualsiasi turno» e senza preferenze
        boolean qualsiasi = valide.size() < r.getVolte();
        List<UUID> pref = qualsiasi ? List.of() : valide;
        Instant ora = orologio.instant();
        String codice = CodiceDomanda.genera(c.getPrefisso(), CodiceDomanda::seiCaratteri, richieste::existsByCodice);
        Richiesta n = Richiesta.nuova(c.getId(), r.getPersonaId(), r.getCorsoId(), codice, ora, canale, u.personaId(), ora);
        n.scelte(r.getVolte(), qualsiasi, r.getRichiedenteId(), null);
        n.daRichiesta(r.getId());
        n.nota(nota);
        n.getPreferenze().addAll(pref);
        richieste.saveAndFlush(n);
        r.passaA(StatoRichiesta.CHIUSA, "far rientrare tra le nuove");
        LocalDate oggi = f.oggi();
        storico.scrivi(r.getId(), TipoEvento.RIENTRATA, u, oggi, canale, "Rientrata tra le richieste nuove con il codice " + codice + (nota == null ? "" : ": " + nota), false);
        storico.scrivi(n.getId(), TipoEvento.RICHIESTA, u, oggi, canale, nota, true);
        richieste.flush();
        return vista.dettaglio(u, n.getId());
    }

    // ── Ricerca per codice ──────────────────────────────────────────────────

    @Transactional(readOnly = true)
    List<Dto.RigaRichiesta> perCodice(Utente u, String codice) {
        String n = CodiceDomanda.normalizza(codice);
        if (n.isEmpty()) throw new IllegalArgumentException("Non si può cercare: manca il codice.\nScrivi il codice di domanda (o almeno gli ultimi caratteri): poi cerca di nuovo.");
        List<Richiesta> trovate = CodiceDomanda.conPrefisso(n) ? richieste.findByCodice(n) : richieste.conFinale(n);
        Map<UUID, Campagna> cc = new java.util.HashMap<>();
        List<Richiesta> visibili = trovate.stream().filter(r -> {
            Campagna c = cc.computeIfAbsent(r.getCampagnaId(), ctx::campagna);
            return ctx.puo(u, Permesso.ISCRIZIONI, c.getImpiantoId()) || ctx.puo(u, Permesso.CAMPAGNE, c.getImpiantoId());
        }).toList();
        return vista.righe(visibili);
    }
}
