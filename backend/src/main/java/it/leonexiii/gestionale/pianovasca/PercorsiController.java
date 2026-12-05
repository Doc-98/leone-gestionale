package it.leonexiii.gestionale.pianovasca;

import it.leonexiii.gestionale.identita.Utente;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Percorsi dei corsi (ADR 0033): salvataggio di più collegamenti tra i livelli. La lettura è {@code GET /api/corsi}. */
@RestController
@RequestMapping("/api/corsi")
class PercorsiController {

    private final PercorsiService percorsi;

    PercorsiController(PercorsiService percorsi) {
        this.percorsi = percorsi;
    }

    @PutMapping("/percorsi")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'PIANO_MODIFICA')")
    PercorsiService.PercorsiDto salva(@AuthenticationPrincipal Utente u, @RequestBody PercorsiService.PercorsiInput in) {
        return percorsi.salva(u, in);
    }
}
