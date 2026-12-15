package it.leonexiii.gestionale.importazione;

import it.leonexiii.gestionale.condiviso.NomeFile;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.societa.Societa;
import java.time.Clock;
import java.time.LocalDate;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Importazione guidata CSV: modello, anteprima a secco ed esecuzione (ADR 0038). Solo chi ha «Impostazioni della società». */
@RestController
@RequestMapping("/api/importazione")
@PreAuthorize("@autorizzazioni.ha(authentication, 'IMPOSTAZIONI')")
class ImportazioneController {

    private final ImportazioneService service;
    private final Societa societa;
    private final Clock orologio;

    ImportazioneController(ImportazioneService service, Societa societa, Clock orologio) {
        this.service = service;
        this.societa = societa;
        this.orologio = orologio;
    }

    @GetMapping(value = "/modello", produces = "text/csv; charset=utf-8")
    ResponseEntity<byte[]> modello() {
        String nome = NomeFile.di(societa.prefissoFile(), "importazione-modello", LocalDate.now(orologio).toString(), "csv");
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(nome).build().toString())
            .contentType(MediaType.parseMediaType("text/csv; charset=utf-8"))
            .body(CampiImportazione.modelloCsv());
    }

    @PostMapping("/anteprima")
    ImportazioneService.EsitoImportazione anteprima(@RequestBody ImportazioneService.RichiestaImportazione in) {
        return service.anteprima(in);
    }

    @PostMapping("/esegui")
    ImportazioneService.EsitoImportazione esegui(@RequestBody ImportazioneService.RichiestaImportazione in,
                                                 @AuthenticationPrincipal Utente u) {
        return service.esegui(in, u.personaId());
    }
}
