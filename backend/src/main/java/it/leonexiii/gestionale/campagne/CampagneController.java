package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.identita.Utente;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Campagne di iscrizione, riconferme, richieste e azioni (ADR 0026). I permessi («Iscrizioni», «Campagne») si controllano
 * nei servizi, impianto per impianto: qui non basta un'annotazione.
 */
@RestController
@RequestMapping("/api")
class CampagneController {

    private final CampagneService campagne;
    private final RiconfermeService riconferme;
    private final RichiesteCampagneService richieste;
    private final AzioniService azioni;

    CampagneController(CampagneService campagne, RiconfermeService riconferme, RichiesteCampagneService richieste, AzioniService azioni) {
        this.campagne = campagne;
        this.riconferme = riconferme;
        this.richieste = richieste;
        this.azioni = azioni;
    }

    // ── Campagne ────────────────────────────────────────────────────────────

    @GetMapping("/campagne")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'ISCRIZIONI', 'CAMPAGNE')")
    List<Dto.CampagnaBreve> elenco(@AuthenticationPrincipal Utente u, @RequestParam(required = false) UUID stagione) {
        return campagne.elenco(u, stagione);
    }

    @PostMapping("/campagne")
    @ResponseStatus(HttpStatus.CREATED)
    Dto.Campagna crea(@AuthenticationPrincipal Utente u, @RequestBody Dto.CampagnaInput in) {
        return campagne.crea(u, in);
    }

    @GetMapping("/campagne/{id}")
    Dto.Campagna dettaglio(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return campagne.dettaglio(u, id);
    }

    @GetMapping("/campagne/{id}/posti")
    List<Dto.TurnoPosti> posti(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestParam UUID corsoId) {
        return campagne.posti(u, id, corsoId);
    }

    @PutMapping("/campagne/{id}")
    Dto.Campagna modifica(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.CampagnaInput in) {
        return campagne.modifica(u, id, in);
    }

    @DeleteMapping("/campagne/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void elimina(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        campagne.elimina(u, id);
    }

    @PostMapping("/campagne/{id}/apri")
    Dto.Campagna apri(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return campagne.apri(u, id);
    }

    // ── Riconferme ──────────────────────────────────────────────────────────

    @GetMapping("/campagne/{id}/riconferme/anteprima")
    Dto.Anteprima anteprima(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return riconferme.anteprima(u, id);
    }

    @PostMapping("/campagne/{id}/riconferme")
    Dto.Preparate prepara(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.PreparaInput in) {
        return riconferme.prepara(u, id, in);
    }

    @PostMapping("/campagne/{id}/riconferme/tardiva")
    @ResponseStatus(HttpStatus.CREATED)
    Dto.Richiesta tardiva(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.TardivaInput in) {
        return riconferme.tardiva(u, id, in);
    }

    // ── Richieste ───────────────────────────────────────────────────────────

    @GetMapping("/campagne/{id}/richieste")
    List<Dto.RigaRichiesta> richieste(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestParam(required = false) TipoRichiesta tipo,
                                      @RequestParam(required = false) List<StatoRichiesta> stato, @RequestParam(required = false) UUID corso) {
        return richieste.elenco(u, id, tipo, stato, corso);
    }

    @GetMapping("/campagne/richieste/{id}")
    Dto.Richiesta richiesta(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return richieste.consulta(u, id);
    }

    @GetMapping("/persone/{id}/richieste-campagne")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'ISCRIZIONI', 'CAMPAGNE')")
    List<Dto.RigaRichiesta> richiesteDiPersona(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return richieste.diPersona(u, id);
    }

    // ── Azioni ──────────────────────────────────────────────────────────────

    @PostMapping("/campagne/{id}/proposte/invio")
    Dto.EsitoInvio invio(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.InvioInput in) {
        return azioni.invio(u, id, in);
    }

    @PostMapping("/campagne/richieste/{id}/avvisata")
    Dto.Richiesta avvisata(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.AvvisataInput in) {
        return azioni.avvisata(u, id, in);
    }

    @PostMapping("/campagne/richieste/{id}/risposta")
    Dto.Richiesta risposta(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.RispostaInput in) {
        return azioni.risposta(u, id, in);
    }

    @GetMapping("/campagne/richieste/{id}/iscrizione")
    Dto.DatiIscrizione datiIscrizione(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestParam(required = false) UUID offerta) {
        return azioni.datiIscrizione(u, id, offerta);
    }

    @PostMapping("/campagne/richieste/{id}/iscrivi")
    Dto.Richiesta iscrivi(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.Iscrivi in) {
        return azioni.iscrivi(u, id, in);
    }

    @PostMapping("/campagne/richieste/{id}/ripristina")
    Dto.Richiesta ripristina(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody(required = false) Dto.RipristinaInput in) {
        return azioni.ripristina(u, id, in);
    }

    @PostMapping("/campagne/richieste/{id}/segna-scaduta")
    Dto.Richiesta segnaScaduta(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return azioni.segnaScaduta(u, id);
    }

    @PutMapping("/campagne/richieste/{id}/corso")
    Dto.Richiesta cambiaCorso(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.CorsoInput in) {
        return azioni.cambiaCorso(u, id, in);
    }

    @PostMapping("/campagne/richieste/{id}/nota")
    @ResponseStatus(HttpStatus.CREATED)
    Dto.Evento nota(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.NotaInput in) {
        return azioni.nota(u, id, in);
    }

    @PostMapping("/campagne/richieste/{id}/annulla")
    Dto.Richiesta annulla(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody(required = false) Dto.AnnullaInput in) {
        return azioni.annulla(u, id, in);
    }
}
