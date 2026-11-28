package it.leonexiii.gestionale.identita;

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

/** Ruoli e permessi: solo con il permesso RUOLI (di base, gli admin). */
@RestController
@RequestMapping("/api")
@PreAuthorize("@autorizzazioni.ha(authentication, 'RUOLI')")
class RuoliController {

    private final RuoliService service;

    RuoliController(RuoliService service) {
        this.service = service;
    }

    @GetMapping("/ruoli")
    RuoliService.Pagina pagina() {
        return service.pagina();
    }

    /** {"nome", "descrizione", "copiaDa": "STAFF"} */
    @PostMapping("/ruoli")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, String> crea(@RequestBody RuoliService.NuovoRuolo in) {
        return Map.of("codice", service.crea(in));
    }

    @PutMapping("/ruoli/{codice}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void modifica(@AuthenticationPrincipal Utente u, @PathVariable String codice, @RequestBody RuoliService.ModificaRuolo in) {
        service.modifica(u, codice, in);
    }

    /** Cosa succede eliminando il ruolo, con il ruolo da dare al suo posto (facoltativo): per la finestra di conferma. */
    @GetMapping("/ruoli/{codice}/eliminazione")
    RuoliService.Eliminazione eliminazione(@AuthenticationPrincipal Utente u, @PathVariable String codice, @RequestParam(required = false) String sostituto) {
        return service.eliminazione(u, codice, sostituto);
    }

    /**
     * Elimina un ruolo, anche se è stato assegnato (le assegnazioni passate tengono il nome). Con persone serve
     * {@code pesante=true}; {@code sostituto} (facoltativo) è il ruolo che chi lo ha riceve al suo posto, tutto in una transazione.
     */
    @DeleteMapping("/ruoli/{codice}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void elimina(@AuthenticationPrincipal Utente u, @PathVariable String codice, @RequestParam(required = false) String sostituto,
                 @RequestParam(defaultValue = "false") boolean pesante) {
        service.elimina(u, codice, sostituto, pesante);
    }

    /** {"accountId", "impiantoId": null = tutta la società} */
    @PostMapping("/ruoli/{codice}/assegnazioni")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> assegna(@AuthenticationPrincipal Utente u, @PathVariable String codice, @RequestBody RuoliService.NuovaAssegnazione in) {
        return Map.of("id", service.assegna(u, codice, in));
    }

    @DeleteMapping("/assegnazioni/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void togli(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        service.togli(u, id);
    }
}
