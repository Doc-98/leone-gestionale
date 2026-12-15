package it.leonexiii.gestionale.identita;

import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Ricerca di persone per nome (anche per lo staff con Livello 2 su dispositivo registrato, ADR 0036). */
@RestController
@RequestMapping("/api/persone")
@PreAuthorize("@autorizzazioni.ha(authentication, 'CLIENTI', 'ISCRIZIONI', 'RUOLI', 'CLIENTI_ESSENZIALE')")
class PersoneController {

    private final Persone persone;
    private final Autorizzazioni autorizzazioni;
    private final Dispositivi dispositivi;

    PersoneController(Persone persone, Autorizzazioni autorizzazioni, Dispositivi dispositivi) {
        this.persone = persone;
        this.autorizzazioni = autorizzazioni;
        this.dispositivi = dispositivi;
    }

    @GetMapping
    List<Persone.PersonaScheda> cerca(@AuthenticationPrincipal Utente u, @RequestParam String q) {
        boolean completa = haAccessoCompleto(u);
        if (!completa) dispositivi.richiediPerSchedaEssenziale(u);
        return persone.cerca(q, 20);
    }

    /** Ricerca paginata con conteggio totale e contatti (omessi per chi ha solo «Scheda essenziale»). */
    @GetMapping("/ricerca")
    Persone.RisultatoRicerca cercaPaginata(@AuthenticationPrincipal Utente u,
                                           @RequestParam String q,
                                           @RequestParam(defaultValue = "20") int limite,
                                           @RequestParam(defaultValue = "0") int offset) {
        boolean completa = haAccessoCompleto(u);
        if (!completa) dispositivi.richiediPerSchedaEssenziale(u);
        return persone.cercaPaginata(q, limite, offset, completa);
    }

    private boolean haAccessoCompleto(Utente u) {
        return autorizzazioni.puo(u, Permesso.CLIENTI)
            || autorizzazioni.puo(u, Permesso.ISCRIZIONI)
            || autorizzazioni.puo(u, Permesso.RUOLI);
    }
}
