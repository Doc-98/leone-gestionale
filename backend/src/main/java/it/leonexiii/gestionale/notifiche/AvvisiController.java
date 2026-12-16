package it.leonexiii.gestionale.notifiche;

import it.leonexiii.gestionale.identita.Utente;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** La campanella dello staff: riepilogo, elenco, letture e impostazioni (ADR 0039). */
@RestController
@RequestMapping("/api/avvisi")
class AvvisiController {

    record Letti(Instant fino) {}

    private final AvvisiService service;

    AvvisiController(AvvisiService service) {
        this.service = service;
    }

    @GetMapping("/riepilogo")
    AvvisiService.Riepilogo riepilogo(@AuthenticationPrincipal Utente u, @RequestParam(required = false) Instant dopo) {
        return service.riepilogo(u, dopo);
    }

    @GetMapping
    AvvisiService.Elenco elenco(@AuthenticationPrincipal Utente u) {
        return service.elenco(u);
    }

    @PostMapping("/{id}/letto")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void letto(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        service.segnaLetto(u, id);
    }

    @PostMapping("/letti")
    AvvisiService.Segnati letti(@AuthenticationPrincipal Utente u, @RequestBody(required = false) Letti in) {
        return service.segnaTutti(u, in == null ? null : in.fino());
    }

    @GetMapping("/impostazioni")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI')")
    AvvisiService.ImpostazioniDto impostazioni() {
        return service.impostazioni();
    }

    @PutMapping("/impostazioni")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI')")
    AvvisiService.ImpostazioniDto salva(@RequestBody AvvisiService.ImpostazioniDto in) {
        return service.salva(in);
    }
}
