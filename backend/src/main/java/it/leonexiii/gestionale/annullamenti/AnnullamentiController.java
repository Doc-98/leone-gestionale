package it.leonexiii.gestionale.annullamenti;

import it.leonexiii.gestionale.identita.Autorizzazioni;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Le voci dei motivi: per chi annulla (chi può annullare pagamenti per gli ambiti dei soldi, chi gestisce i clienti per
 * quelli della scheda) e per le impostazioni («Impostazioni della società»).
 */
@RestController
class AnnullamentiController {

    private final MotiviAnnullamento motivi;
    private final Autorizzazioni autorizzazioni;

    AnnullamentiController(MotiviAnnullamento motivi, Autorizzazioni autorizzazioni) {
        this.motivi = motivi;
        this.autorizzazioni = autorizzazioni;
    }

    /** Le voci attive di un ambito, nell'ordine voluto: per scegliere il motivo nel foglio «Annulla…». */
    @GetMapping("/api/annullamenti/motivi")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'PAGAMENTI_ANNULLA', 'CLIENTI')")
    List<MotiviAnnullamento.VoceScelta> perAmbito(@AuthenticationPrincipal Utente u, @RequestParam MotiviAnnullamento.Ambito ambito) {
        Permesso serve = switch (ambito) {
            case PAGAMENTO, ADDEBITO, RICEVUTA -> Permesso.PAGAMENTI_ANNULLA;
            case ABBONAMENTO, TESSERAMENTO, CERTIFICATO -> Permesso.CLIENTI;
        };
        if (!autorizzazioni.puo(u, serve)) throw new AccessDeniedException("Permesso mancante: " + serve.nome());
        return motivi.perAmbito(ambito);
    }

    @GetMapping("/api/impostazioni/motivi-annullamento")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI')")
    List<MotiviAnnullamento.VoceDto> voci() {
        return motivi.voci();
    }

    @PostMapping("/api/impostazioni/motivi-annullamento")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI')")
    MotiviAnnullamento.VoceDto crea(@RequestBody MotiviAnnullamento.NuovaVoce in) {
        return motivi.crea(in);
    }

    /** {"ids": [...]}: tutte le voci, nell'ordine voluto. Risponde con l'elenco aggiornato. */
    @PutMapping("/api/impostazioni/motivi-annullamento/ordine")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI')")
    List<MotiviAnnullamento.VoceDto> ordina(@RequestBody MotiviAnnullamento.Ordine in) {
        return motivi.ordina(in);
    }

    @PutMapping("/api/impostazioni/motivi-annullamento/{id}")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI')")
    MotiviAnnullamento.VoceDto modifica(@PathVariable UUID id, @RequestBody MotiviAnnullamento.NuovaVoce in) {
        return motivi.modifica(id, in);
    }

    /** Elimina la voce (gli annulli passati tengono la copia); 409 su due righe se non si può. */
    @DeleteMapping("/api/impostazioni/motivi-annullamento/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI')")
    void elimina(@PathVariable UUID id) {
        motivi.elimina(id);
    }

    @GetMapping("/api/impostazioni/annullamenti")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI')")
    MotiviAnnullamento.ImpostazioniDto impostazioni() {
        return motivi.impostazioni();
    }

    @PutMapping("/api/impostazioni/annullamenti")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI')")
    MotiviAnnullamento.ImpostazioniDto cambia(@RequestBody MotiviAnnullamento.ImpostazioniDto in) {
        return motivi.cambiaImpostazioni(in);
    }
}
