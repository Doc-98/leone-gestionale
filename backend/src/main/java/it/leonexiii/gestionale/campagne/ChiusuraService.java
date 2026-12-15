package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.identita.Utente;
import java.time.Clock;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Chiusura della campagna (fase 4, R7): finito il lavoro delle proposte, le bozze si tolgono e le richieste rimaste vanno in lista
 * d'attesa (le nuove) o si chiudono. Tutto in una transazione con la riga della campagna e i turni bloccati.
 */
@Service
class ChiusuraService {

    private final Contesto ctx;
    private final RichiesteCampagnaRepository richieste;
    private final PropostaRepository proposte;
    private final RichiesteCampagneService vista;
    private final AttesaCampagneService attesa;
    private final AzioniService azioni;
    private final GraduatoriaService graduatoria;
    private final Storico storico;
    private final CampagneService campagne;
    private final Clock orologio;

    ChiusuraService(Contesto ctx, RichiesteCampagnaRepository richieste, PropostaRepository proposte, RichiesteCampagneService vista, AttesaCampagneService attesa,
                    AzioniService azioni, GraduatoriaService graduatoria, Storico storico, CampagneService campagne, Clock orologio) {
        this.ctx = ctx;
        this.richieste = richieste;
        this.proposte = proposte;
        this.vista = vista;
        this.attesa = attesa;
        this.azioni = azioni;
        this.graduatoria = graduatoria;
        this.storico = storico;
        this.campagne = campagne;
        this.orologio = orologio;
    }

    private static boolean rimasta(Richiesta r) {
        return r.getStato() == StatoRichiesta.IN_GRADUATORIA || r.getStato() == StatoRichiesta.SCADUTA || r.getStato() == StatoRichiesta.DA_PROPORRE;
    }

    private static boolean aperta(Richiesta r) {
        return r.getStato() == StatoRichiesta.PROPOSTA || r.getStato() == StatoRichiesta.ACCETTATA;
    }

    @Transactional(readOnly = true)
    Dto.AnteprimaChiusura anteprima(Utente u, UUID campagnaId) {
        Campagna c = ctx.campagna(campagnaId);
        ctx.leggere(u, c.getImpiantoId());
        Contesto.Finestra f = ctx.finestra(c);
        List<Richiesta> tutte = richieste.findByCampagnaId(campagnaId);
        List<Richiesta> aperte = tutte.stream().filter(ChiusuraService::aperta).toList();
        int bozze = 0;
        for (Object[] o : proposte.richiesteConBozzaPerCorso(campagnaId)) bozze += ((Number) o[1]).intValue();
        int nuoveGr = 0, nuoveSc = 0, riconf = 0;
        for (Richiesta r : tutte) {
            if (!rimasta(r)) continue;
            if (r.getTipo() == TipoRichiesta.NUOVA) {
                if (r.getStato() == StatoRichiesta.IN_GRADUATORIA) nuoveGr++;
                else if (r.getStato() == StatoRichiesta.SCADUTA) nuoveSc++;
            } else riconf++;
        }
        return new Dto.AnteprimaChiusura(vista.righe(aperte), bozze, new Dto.Rimaste(nuoveGr, nuoveSc, riconf), f.al());
    }

    @Transactional
    Dto.Campagna chiudi(Utente u, UUID campagnaId, Dto.ChiudiInput in) {
        Campagna c = ctx.bloccata(campagnaId);
        ctx.richiediCampagne(u, c.getImpiantoId());
        ctx.richiediAperta(c);
        if (in == null || (!"ATTESA".equals(in.rimaste()) && !"CHIUDI".equals(in.rimaste())))
            throw new IllegalArgumentException("Non si può chiudere la campagna: manca cosa fare delle richieste rimaste.\nScegli «lista d'attesa» oppure «chiudi»: poi chiudi di nuovo.");
        Contesto.Finestra f = ctx.finestra(c);
        if (in.finoAl() != null && in.finoAl().isBefore(f.oggi()))
            throw new IllegalArgumentException("Non si può chiudere la campagna: «aspetta fino al» è già passato.\nScegli un giorno da oggi in poi: oppure lascialo vuoto.");
        ctx.bloccaCorsi(c.getCorsi(), f);
        List<Richiesta> tutte = richieste.findByCampagnaId(campagnaId);
        long aperte = tutte.stream().filter(ChiusuraService::aperta).count();
        if (aperte > 0)
            throw new Conflitto("Non si può chiudere la campagna: " + aperte + (aperte == 1 ? " richiesta aspetta ancora una risposta o un acconto" : " richieste aspettano ancora una risposta o un acconto") + ".\n"
                + "Registra la risposta, fai scadere la proposta o annullala: poi chiudi la campagna.", "PROPOSTE_APERTE", Map.<String, Object>of("quante", aperte));
        boolean inAttesa = "ATTESA".equals(in.rimaste());
        Map<UUID, List<Contesto.TurnoPosti>> turniPerCorso = new HashMap<>();
        // mettere in lista d'attesa vuol dire iscrivere: serve «Iscrizioni», e si controlla prima di toccare bozze e richieste
        if (inAttesa) {
            boolean serveIscrizioni = false;
            for (Richiesta r : tutte) {
                if (!rimasta(r) || r.getTipo() != TipoRichiesta.NUOVA || (r.getStato() != StatoRichiesta.IN_GRADUATORIA && r.getStato() != StatoRichiesta.SCADUTA)) continue;
                List<Contesto.TurnoPosti> validi = turniPerCorso.computeIfAbsent(r.getCorsoId(), k -> ctx.turniDelCorso(c, k, f));
                if (!AttesaCampagneService.turniDiBase(r, validi).isEmpty()) { serveIscrizioni = true; break; }
            }
            if (serveIscrizioni) ctx.richiediIscrizioni(u, c.getImpiantoId());
        }
        // le bozze della griglia: le nuove spariscono, quelle delle riconferme restano nello storico come ritirate
        for (Richiesta r : tutte) {
            for (Proposta p : proposte.findByRichiestaIdOrderByNumeroDesc(r.getId())) {
                if (p.getStato() != StatoProposta.BOZZA) continue;
                if (r.getTipo() == TipoRichiesta.NUOVA) azioni.togliBozzaDiNuova(r);
                else p.stato(StatoProposta.RITIRATA);
            }
        }
        proposte.flush();
        Map<UUID, GraduatoriaService.Calcolo> calcoli = new HashMap<>();
        for (Richiesta r : tutte) {
            if (!rimasta(r)) continue;
            boolean paAttesa = inAttesa && r.getTipo() == TipoRichiesta.NUOVA && (r.getStato() == StatoRichiesta.IN_GRADUATORIA || r.getStato() == StatoRichiesta.SCADUTA);
            List<UUID> turni = List.of();
            List<Contesto.TurnoPosti> validi = List.of();
            if (paAttesa) {
                validi = turniPerCorso.computeIfAbsent(r.getCorsoId(), k -> ctx.turniDelCorso(c, k, f));
                turni = AttesaCampagneService.turniDiBase(r, validi);
            }
            if (paAttesa && !turni.isEmpty()) {
                GraduatoriaService.Calcolo k = calcoli.computeIfAbsent(r.getCorsoId(), x -> graduatoria.calcola(c, f, x));
                attesa.metti(u, c, f, r, validi, turni, in.finoAl(), null, AttesaCampagneService.ordine(k, r));
            } else {
                azioni.togliBozzaDiNuova(r);
                r.passaA(StatoRichiesta.CHIUSA, "chiudere la richiesta");
                storico.scrivi(r.getId(), TipoEvento.CHIUSA, u, f.oggi(), null, "Campagna chiusa", false);
            }
        }
        richieste.flush();
        c.chiudi(u.personaId(), orologio.instant());
        return campagne.completa(u, c);
    }
}
