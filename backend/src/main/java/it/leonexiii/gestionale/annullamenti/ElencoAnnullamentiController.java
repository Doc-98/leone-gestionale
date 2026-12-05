package it.leonexiii.gestionale.annullamenti;

import it.leonexiii.gestionale.identita.Autorizzazioni;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.societa.Societa;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * L'elenco «Annullamenti» (vista di Incassi) e il suo CSV, per chi ha «Vedere gli annullamenti». Le righe della scheda
 * (abbonamenti, tesseramenti, certificati, sospensioni) solo a chi ha anche «Clienti». Aprire l'elenco non si registra come
 * consultazione.
 */
@RestController
class ElencoAnnullamentiController {

    private final ElencoAnnullamenti elenco;
    private final Autorizzazioni autorizzazioni;
    private final Societa societa;

    ElencoAnnullamentiController(ElencoAnnullamenti elenco, Autorizzazioni autorizzazioni, Societa societa) {
        this.elenco = elenco;
        this.autorizzazioni = autorizzazioni;
        this.societa = societa;
    }

    /** Senza date, oggi. «operatore» è l'id della persona che ha annullato; «tipo» il tipo della riga (non delle sue righe a catena). */
    @GetMapping("/api/annullamenti")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'ANNULLAMENTI_ELENCO')")
    ElencoAnnullamenti.Elenco annullamenti(@AuthenticationPrincipal Utente u, @RequestParam(required = false) LocalDate dal,
                                           @RequestParam(required = false) LocalDate al, @RequestParam(required = false) UUID operatore,
                                           @RequestParam(required = false) TipoAnnullo tipo) {
        return elenco.elenco(dal, al, operatore, tipo, autorizzazioni.puo(u, Permesso.CLIENTI));
    }

    /** Le stesse righe e gli stessi filtri, per il foglio di calcolo. */
    @GetMapping("/api/annullamenti.csv")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'ANNULLAMENTI_ELENCO')")
    ResponseEntity<byte[]> csv(@AuthenticationPrincipal Utente u, @RequestParam(required = false) LocalDate dal, @RequestParam(required = false) LocalDate al,
                               @RequestParam(required = false) UUID operatore, @RequestParam(required = false) TipoAnnullo tipo) {
        var e = elenco.elenco(dal, al, operatore, tipo, autorizzazioni.puo(u, Permesso.CLIENTI));
        return ResponseEntity.ok()
            .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
            .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                .filename(ElencoAnnullamenti.nomeFile(societa.prefissoFile(), e), StandardCharsets.UTF_8).build().toString())
            .body(ElencoAnnullamenti.csv(e).getBytes(StandardCharsets.UTF_8));
    }
}
