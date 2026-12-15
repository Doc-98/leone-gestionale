package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.identita.Utente;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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
    private final NuoveRichiesteService nuove;
    private final GraduatoriaService graduatoria;
    private final RicevutaDomandaService ricevute;
    private final AssegnazioneService assegnazione;
    private final ScorrimentoService scorrimento;
    private final AttesaCampagneService attesa;
    private final RinunciaService rinuncia;
    private final ChiusuraService chiusura;

    CampagneController(CampagneService campagne, RiconfermeService riconferme, RichiesteCampagneService richieste, AzioniService azioni,
                       NuoveRichiesteService nuove, GraduatoriaService graduatoria, RicevutaDomandaService ricevute, AssegnazioneService assegnazione,
                       ScorrimentoService scorrimento, AttesaCampagneService attesa, RinunciaService rinuncia, ChiusuraService chiusura) {
        this.scorrimento = scorrimento;
        this.attesa = attesa;
        this.rinuncia = rinuncia;
        this.chiusura = chiusura;
        this.assegnazione = assegnazione;
        this.nuove = nuove;
        this.graduatoria = graduatoria;
        this.ricevute = ricevute;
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

    // ── Fase 2: criteri, richieste nuove, graduatoria, ricevuta, proposta ───

    @GetMapping("/campagne/{id}/criteri")
    List<Dto.Criterio> criteri(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return campagne.criteri(u, id);
    }

    @PutMapping("/campagne/{id}/criteri")
    List<Dto.Criterio> salvaCriteri(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody List<Dto.Criterio> in) {
        return campagne.salvaCriteri(u, id, in);
    }

    @PostMapping("/campagne/{id}/richieste/anteprima")
    Dto.AnteprimaNuova anteprimaNuova(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.NuovaRichiestaInput in) {
        return nuove.anteprima(u, id, in);
    }

    @PostMapping("/campagne/{id}/richieste")
    @ResponseStatus(HttpStatus.CREATED)
    Dto.Richiesta creaNuova(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.NuovaRichiestaInput in) {
        return nuove.crea(u, id, in);
    }

    @PutMapping("/campagne/richieste/{id}")
    Dto.Richiesta modificaNuova(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.ModificaRichiestaInput in) {
        return nuove.modifica(u, id, in);
    }

    @PostMapping("/campagne/richieste/{id}/categoria")
    Dto.Richiesta categoria(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.CategoriaInput in) {
        return nuove.categoria(u, id, in);
    }

    @GetMapping("/campagne/{id}/graduatoria")
    Dto.GraduatoriaDto graduatoria(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestParam(required = false) UUID corso) {
        return graduatoria.graduatoria(u, id, corso);
    }

    @GetMapping("/campagne/richieste")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'ISCRIZIONI', 'CAMPAGNE')")
    List<Dto.RigaRichiesta> perCodice(@AuthenticationPrincipal Utente u, @RequestParam String codice) {
        return nuove.perCodice(u, codice);
    }

    @GetMapping("/campagne/richieste/{id}/ricevuta.pdf")
    ResponseEntity<byte[]> ricevuta(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        RicevutaDomandaService.Pdf pdf = ricevute.pdf(u, id);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF)
            .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename(pdf.nome()).build().toString()).body(pdf.dati());
    }

    @PostMapping("/campagne/richieste/{id}/ricevuta/email")
    Dto.EsitoRicevutaEmail ricevutaEmail(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return ricevute.email(u, id);
    }

    @PostMapping("/campagne/richieste/{id}/proposta")
    Dto.Richiesta proponi(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.PropostaInput in) {
        return azioni.proponi(u, id, in);
    }

    @PostMapping("/campagne/richieste/{id}/rientra-nuova")
    @ResponseStatus(HttpStatus.CREATED)
    Dto.Richiesta rientraNuova(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody(required = false) Dto.RientraInput in) {
        return nuove.rientra(u, id, in);
    }

    // ── Fase 3: griglia di assegnazione, bozze, posti della campagna ────────

    @GetMapping("/campagne/{id}/assegnazione")
    Dto.Assegnazione assegnazione(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestParam(required = false) UUID corso) {
        return assegnazione.leggi(u, id, corso);
    }

    @PutMapping("/campagne/richieste/{id}/bozza")
    Dto.Assegnazione bozza(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.BozzaInput in) {
        return assegnazione.bozza(u, id, in);
    }

    @DeleteMapping("/campagne/richieste/{id}/bozza")
    Dto.Assegnazione togliBozza(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return assegnazione.togliBozza(u, id);
    }

    @PutMapping("/campagne/{id}/turni/{lezioneId}/posti")
    Dto.Assegnazione postiDelTurno(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @PathVariable UUID lezioneId, @RequestBody Dto.PostiTurnoInput in) {
        return assegnazione.posti(u, id, lezioneId, in);
    }

    // ── Fase 4: scorrimento, attesa, rinuncia con recesso, chiusura ─────────

    @GetMapping("/campagne/{id}/scorrimento")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'ISCRIZIONI', 'CAMPAGNE')")
    Dto.Scorrimento scorrimento(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestParam(required = false) UUID corso, @RequestParam(required = false) UUID richiesta) {
        return scorrimento.leggi(u, id, corso, richiesta);
    }

    @PostMapping("/campagne/richieste/{id}/scorrimento/anteprima")
    Dto.AnteprimaScorrimento anteprimaScorrimento(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.AnteprimaScorrimentoInput in) {
        return scorrimento.anteprima(u, id, in);
    }

    @PostMapping("/campagne/richieste/{id}/scorrimento")
    Dto.EsitoScorrimento proponiScorrimento(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.ProponiScorrimento in) {
        return scorrimento.proponi(u, id, in);
    }

    @PostMapping("/campagne/richieste/{id}/salta")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void salta(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody(required = false) Dto.SaltaInput in) {
        scorrimento.salta(u, id, in);
    }

    @PostMapping("/campagne/richieste/{id}/attesa")
    Dto.Richiesta mettiInAttesa(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.AttesaInput in) {
        return attesa.mettiInAttesa(u, id, in);
    }

    @GetMapping("/campagne/richieste/{id}/rinuncia/anteprima")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'ISCRIZIONI', 'CAMPAGNE')")
    Dto.AnteprimaRinuncia anteprimaRinuncia(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestParam(required = false) java.time.LocalDate giorno) {
        return rinuncia.anteprima(u, id, giorno);
    }

    @PostMapping("/campagne/richieste/{id}/rinuncia")
    Dto.Richiesta rinunciaConRimborso(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.RinunciaInput in) {
        return rinuncia.rinuncia(u, id, in);
    }

    @GetMapping("/campagne/{id}/chiusura/anteprima")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'ISCRIZIONI', 'CAMPAGNE')")
    Dto.AnteprimaChiusura anteprimaChiusura(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return chiusura.anteprima(u, id);
    }

    @PostMapping("/campagne/{id}/chiudi")
    Dto.Campagna chiudi(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Dto.ChiudiInput in) {
        return chiusura.chiudi(u, id, in);
    }
}
