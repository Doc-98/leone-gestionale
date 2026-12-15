package it.leonexiii.gestionale.clienti;

import it.leonexiii.gestionale.identita.Autorizzazioni;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.notifiche.Posta;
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
 * Scadenze e promemoria email: chi ha il permesso «Clienti» le legge (la pagina dei promemoria anche chi ha «Promemoria email»); cambiare i testi e i giorni dei promemoria e mandare
 * quelli di oggi chiede «Promemoria email».
 */
@RestController
@RequestMapping("/api")
@PreAuthorize("@autorizzazioni.ha(authentication, 'CLIENTI')")
class ScadenzeController {

    private final ScadenzeService scadenze;
    private final PromemoriaService promemoria;
    private final Autorizzazioni autorizzazioni;

    ScadenzeController(ScadenzeService scadenze, PromemoriaService promemoria, Autorizzazioni autorizzazioni) {
        this.scadenze = scadenze;
        this.promemoria = promemoria;
        this.autorizzazioni = autorizzazioni;
    }

    @GetMapping("/scadenze")
    ScadenzeService.Scadenze scadenze(@RequestParam(defaultValue = "30") int entro,
                                      @RequestParam(required = false) Integer limite) {
        return scadenze.scadenze(entro, limite);
    }

    /** {"personaId", "tipo", "riferimento"} (da una voce delle scadenze). */
    @PostMapping("/scadenze/promemoria")
    Posta.Esito invia(@AuthenticationPrincipal Utente u, @RequestBody PromemoriaService.InvioManuale in) {
        return promemoria.inviaOra(u, in);
    }

    /** Invio multiplo di promemoria selezionati in una sola richiesta (max 200 voci). */
    @PostMapping("/scadenze/promemoria/batch")
    PromemoriaService.ResocontoBatch inviaBatch(@AuthenticationPrincipal Utente u,
                                                @RequestBody List<PromemoriaService.InvioManuale> richieste) {
        return promemoria.inviaBatch(u, richieste);
    }

    @GetMapping("/promemoria")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'CLIENTI', 'PROMEMORIA')")
    PromemoriaService.Pagina pagina(@AuthenticationPrincipal Utente u) {
        // le ultime email (destinatari, oggetti) sono dati dei clienti: le manda solo a chi ha «Clienti»
        return promemoria.pagina(autorizzazioni.puo(u, Permesso.PROMEMORIA), autorizzazioni.puo(u, Permesso.CLIENTI));
    }

    @PostMapping("/promemoria")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("@autorizzazioni.ha(authentication, 'PROMEMORIA')")
    PromemoriaService.RegolaDto crea(@RequestBody PromemoriaService.NuovaRegola in) {
        return promemoria.crea(in);
    }

    @PutMapping("/promemoria/{id}")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'PROMEMORIA')")
    PromemoriaService.RegolaDto modifica(@PathVariable UUID id, @RequestBody PromemoriaService.ModificaRegola in) {
        return promemoria.modifica(id, in);
    }

    /** {"attivo": true|false}: accende o spegne tutte le regole del tipo. Risponde con l'elenco di tutte le regole. */
    @PutMapping("/promemoria/tipi/{tipo}")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'PROMEMORIA')")
    List<PromemoriaService.RegolaDto> accendiTipo(@PathVariable String tipo, @RequestBody PromemoriaService.AccensioneTipo in) {
        return promemoria.accendiTipo(tipo, in == null ? null : in.attivo());
    }

    @DeleteMapping("/promemoria/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("@autorizzazioni.ha(authentication, 'PROMEMORIA')")
    void elimina(@PathVariable UUID id) {
        promemoria.elimina(id);
    }

    /** Il giro dei promemoria adesso, senza aspettare domattina. */
    @PostMapping("/promemoria/esegui")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'PROMEMORIA')")
    PromemoriaService.Resoconto esegui() {
        return promemoria.esegui();
    }
}
