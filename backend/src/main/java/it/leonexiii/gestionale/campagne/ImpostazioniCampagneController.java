package it.leonexiii.gestionale.campagne;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Impostazioni › Campagne: le legge chi gestisce le impostazioni o le campagne di un impianto, le cambia chi ha «Impostazioni della società». */
@RestController
@RequestMapping("/api/impostazioni/campagne")
class ImpostazioniCampagneController {

    private final ImpostazioniCampagneService servizio;

    ImpostazioniCampagneController(ImpostazioniCampagneService servizio) {
        this.servizio = servizio;
    }

    @GetMapping
    @PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI', 'CAMPAGNE', 'ISCRIZIONI')")
    Dto.Impostazioni leggi() {
        return servizio.leggi();
    }

    @PutMapping
    @PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI')")
    Dto.Impostazioni salva(@RequestBody Dto.Impostazioni in) {
        return servizio.salva(in);
    }
}
