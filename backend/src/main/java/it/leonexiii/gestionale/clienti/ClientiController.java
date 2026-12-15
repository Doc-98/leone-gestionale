package it.leonexiii.gestionale.clienti;

import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.identita.Utente;
import java.util.Map;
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

/** Scheda cliente: segreteria, coordinatori e admin. La ricerca delle persone è in /api/persone. */
@RestController
@RequestMapping("/api/clienti")
@PreAuthorize("@autorizzazioni.ha(authentication, 'CLIENTI')")
class ClientiController {

    private final SchedaClientiService schede;

    ClientiController(SchedaClientiService schede) {
        this.schede = schede;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    SchedaClientiService.PersonaDto nuovo(@AuthenticationPrincipal Utente u, @RequestBody SchedaClientiService.NuovoCliente in) {
        schede.richiediSchedaCompleta(u);
        return schede.nuovoCliente(in);
    }

    /** Directory paginata e filtrabile (tutti, attivi, debito, certificato, minori). */
    @GetMapping("/elenco")
    SchedaClientiService.ElencoClienti elenco(@AuthenticationPrincipal Utente u,
                                              @RequestParam(defaultValue = "") String q,
                                              @RequestParam(defaultValue = "tutti") String filtro,
                                              @RequestParam(defaultValue = "25") int limite,
                                              @RequestParam(defaultValue = "0") int offset) {
        schede.richiediSchedaCompleta(u);
        return schede.elenco(q, filtro, limite, offset);
    }

    @GetMapping("/{id}")
    SchedaClientiService.Scheda scheda(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return schede.scheda(u, id);
    }

    @PutMapping("/{id}/anagrafica")
    Persone.Anagrafica anagrafica(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Persone.ModificaAnagrafica in) {
        schede.richiediSchedaCompleta(u);
        return schede.anagrafica(id, in);
    }

    /** {"tutoreId"} oppure {"nome", "cognome", "codiceFiscale", "email", "telefono"}, con "relazione", "comunicazioni", "delegatoRitiro". */
    @PostMapping("/{id}/tutori")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> tutore(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody Persone.NuovoTutore in) {
        schede.richiediSchedaCompleta(u);
        return Map.of("id", schede.tutore(id, in));
    }

    @PutMapping("/legami/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void modificaLegame(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody SchedaClientiService.ModificaLegame in) {
        schede.richiediSchedaCompleta(u);
        schede.modificaLegame(id, in);
    }

    @PostMapping("/legami/{id}/chiudi")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void chiudiLegame(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        schede.richiediSchedaCompleta(u);
        schede.chiudiLegame(id);
    }

    @PostMapping("/{id}/consensi")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> consenso(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody SchedaClientiService.NuovoConsenso in) {
        schede.richiediSchedaCompleta(u);
        return Map.of("id", schede.consenso(u, id, in));
    }

    @PostMapping("/consensi/{id}/revoca")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void revocaConsenso(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        schede.richiediSchedaCompleta(u);
        schede.revocaConsenso(id);
    }

    @PutMapping("/{id}/contatti")
    Persone.Contatti contatti(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody SchedaClientiService.NuoviContatti in) {
        schede.richiediSchedaCompleta(u);
        return schede.contatti(id, in);
    }

    @PostMapping("/{id}/certificati")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> certificato(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody SchedaClientiService.NuovoCertificato in) {
        schede.richiediSchedaCompleta(u);
        return Map.of("id", schede.nuovoCertificato(u, id, in));
    }

    /** Senza date: la stagione in corso e la quota di base. */
    @PostMapping("/{id}/tesseramenti")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> tesseramento(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody SchedaClientiService.NuovoTesseramento in) {
        schede.richiediSchedaCompleta(u);
        return Map.of("id", schede.nuovoTesseramento(u, id, in));
    }

    /** {"tipo": "CORSO", "corsoId", "volteASettimana": 2, "dal", "al"} oppure {"tipo": "CARNET", "ingressi": 10, …} */
    @PostMapping("/{id}/abbonamenti")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> abbonamento(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody SchedaClientiService.NuovoAbbonamento in) {
        schede.richiediSchedaCompleta(u);
        return Map.of("id", schede.nuovoAbbonamento(u, id, in));
    }

    @GetMapping("/{id}/proposta")
    it.leonexiii.gestionale.listino.Listino.Proposta proposta(@PathVariable UUID id, @RequestParam UUID offertaId,
                                                              @RequestParam(required = false) Integer volte,
                                                              @RequestParam(required = false) java.time.LocalDate dal) {
        return schede.proposta(id, offertaId, volte, dal);
    }

    /** Il rimborso secondo la regola di recesso della stagione; 204 se l'abbonamento non viene dal listino o la regola è spenta. */
    @GetMapping("/abbonamenti/{id}/recesso")
    org.springframework.http.ResponseEntity<it.leonexiii.gestionale.listino.Listino.Rimborso> recesso(@PathVariable UUID id,
                                                                                                    @RequestParam(required = false) java.time.LocalDate data) {
        return schede.recesso(id, data).map(org.springframework.http.ResponseEntity::ok)
            .orElseGet(() -> org.springframework.http.ResponseEntity.noContent().build());
    }

    /**
     * {"al", "recesso", "rimborso"}: con il recesso le rate non pagate si annullano e il rimborso della regola va nel
     * borsellino o si restituisce in denaro (se la regola lascia scegliere, «rimborso» dice cosa ha scelto il cliente).
     */
    @PostMapping("/abbonamenti/{id}/termina")
    SchedaClientiService.EsitoTermine termina(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody SchedaClientiService.Termine in) {
        schede.richiediSchedaCompleta(u);
        return schede.terminaAbbonamento(u, id, in);
    }

    /** Cosa restituirebbe la regola di sospensione per quello stop; 204 se non si applica (si allungano tutti i giorni). */
    @GetMapping("/abbonamenti/{id}/restituzione")
    org.springframework.http.ResponseEntity<it.leonexiii.gestionale.listino.Listino.Restituzione> restituzione(@PathVariable UUID id,
            @RequestParam java.time.LocalDate dal, @RequestParam java.time.LocalDate al, @RequestParam(defaultValue = "false") boolean certificato) {
        return schede.restituzione(id, dal, al, certificato).map(org.springframework.http.ResponseEntity::ok)
            .orElseGet(() -> org.springframework.http.ResponseEntity.noContent().build());
    }

    /**
     * {"dal", "al", "motivo", "certificato", "restituzione"}: l'abbonamento non vale in quei giorni; si restituisce quanto
     * dice la regola di sospensione (senza regola la scadenza si allunga di tutti i giorni).
     */
    @PostMapping("/abbonamenti/{id}/sospensioni")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> sospendi(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody SchedaClientiService.NuovaSospensione in) {
        schede.richiediSchedaCompleta(u);
        return Map.of("id", schede.sospendi(u, id, in));
    }

    @PostMapping("/sospensioni/{id}/annulla")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void annullaSospensione(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        schede.richiediSchedaCompleta(u);
        schede.annullaSospensione(u, id);
    }

    /**
     * cosa: certificati, tesseramenti, abbonamenti. Corpo facoltativo {"motivoId", "testo"}: la voce scelta e, con «Altro», il
     * testo; per i certificati un testo dà 400 (potrebbe contenere dati sulla salute).
     */
    @PostMapping("/{cosa}/{id}/annulla")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void annulla(@AuthenticationPrincipal Utente u, @PathVariable String cosa, @PathVariable UUID id,
                 @RequestBody(required = false) SchedaClientiService.MotivoAnnullo motivo) {
        schede.richiediSchedaCompleta(u);
        schede.annulla(u, cosa, id, motivo);
    }

    /** {"dal", "perche"}: il medico ha sospeso (SOSPESO) o revocato (REVOCATO) il certificato; da quel giorno non vale più. */
    @PostMapping("/certificati/{id}/non-valido")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void segnaNonValido(@AuthenticationPrincipal Utente u, @PathVariable UUID id, @RequestBody SchedaClientiService.NonValido in) {
        schede.richiediSchedaCompleta(u);
        schede.segnaNonValido(u, id, in);
    }

    /** Lo stato «non più valido» era segnato per errore. */
    @DeleteMapping("/certificati/{id}/non-valido")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void togliNonValido(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        schede.richiediSchedaCompleta(u);
        schede.togliNonValido(u, id);
    }
}
