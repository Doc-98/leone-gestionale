package it.leonexiii.gestionale.clienti;

import it.leonexiii.gestionale.identita.Utente;
import java.util.List;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Scheda cliente essenziale di Livello 2 (su dispositivo registrato) e registro cronologico delle consultazioni
 * (ADR 0003, ADR 0036). Separato da {@link ClientiController} così i permessi della scheda completa restano invariati.
 */
@RestController
@RequestMapping("/api/clienti")
class SchedaEssenzialeController {

    private final SchedaClientiService schede;

    SchedaEssenzialeController(SchedaClientiService schede) {
        this.schede = schede;
    }

    @GetMapping("/{id}/essenziale")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'CLIENTI_ESSENZIALE', 'CLIENTI')")
    SchedaClientiService.SchedaEssenziale essenziale(@AuthenticationPrincipal Utente u, @PathVariable UUID id) {
        return schede.schedaEssenziale(u, id);
    }

    @GetMapping("/consultazioni")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'DISPOSITIVI', 'CLIENTI')")
    List<SchedaClientiService.ConsultazioneDto> consultazioni(
            @RequestParam(required = false) UUID dispositivoId,
            @RequestParam(required = false) UUID personaId,
            @RequestParam(defaultValue = "50") int limite) {
        return schede.consultazioni(dispositivoId, personaId, limite);
    }
}
