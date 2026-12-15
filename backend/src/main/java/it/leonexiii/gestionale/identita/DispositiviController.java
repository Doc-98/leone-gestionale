package it.leonexiii.gestionale.identita;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseCookie;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Gestione e abbinamento dei dispositivi registrati della società (ADR 0036). */
@RestController
@RequestMapping("/api/dispositivi-registrati")
class DispositiviController {

    private final DispositiviService service;
    private final OperatoriPinService operatoriPin;
    private final AuthController authController;
    private final boolean cookieSecure;

    DispositiviController(DispositiviService service,
                          OperatoriPinService operatoriPin,
                          AuthController authController,
                          @Value("${server.servlet.session.cookie.secure:false}") boolean cookieSecure) {
        this.service = service;
        this.operatoriPin = operatoriPin;
        this.authController = authController;
        this.cookieSecure = cookieSecure;
    }

    @GetMapping
    @PreAuthorize("@autorizzazioni.ha(authentication, 'DISPOSITIVI')")
    List<DispositiviService.DispositivoDto> elenco() {
        return service.elenco();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("@autorizzazioni.ha(authentication, 'DISPOSITIVI')")
    DispositiviService.DispositivoConCodice crea(@AuthenticationPrincipal Utente u, @RequestBody DispositiviService.RichiestaDispositivo in) {
        return service.crea(u, in);
    }

    @PutMapping("/{id}")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'DISPOSITIVI')")
    DispositiviService.DispositivoDto modifica(@PathVariable UUID id, @RequestBody DispositiviService.RichiestaDispositivo in) {
        return service.modifica(id, in);
    }

    @PostMapping("/{id}/rigenera-codice")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'DISPOSITIVI')")
    DispositiviService.DispositivoConCodice rigeneraCodice(@PathVariable UUID id) {
        return service.rigeneraCodice(id);
    }

    @PostMapping("/{id}/revoca")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'DISPOSITIVI')")
    DispositiviService.DispositivoDto revoca(@AuthenticationPrincipal Utente u, @PathVariable UUID id,
                                             @RequestBody(required = false) DispositiviService.RichiestaRevoca in) {
        return service.revoca(u, id, in);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("@autorizzazioni.ha(authentication, 'DISPOSITIVI')")
    void elimina(@PathVariable UUID id) {
        service.elimina(id);
    }

    @PostMapping("/abbina")
    Dispositivi.DispositivoAttivo abbina(@AuthenticationPrincipal Utente u, @RequestBody DispositiviService.RichiestaAbbina in,
                                         HttpServletResponse res) {
        DispositiviService.RisultatoAbbina esito = service.abbina(u.accountId().toString(), in == null ? null : in.codice());
        ResponseCookie cookie = ResponseCookie.from(Dispositivi.COOKIE_NOME, esito.tokenCookie())
            .httpOnly(true)
            .secure(cookieSecure)
            .sameSite("Lax")
            .path("/api")
            .maxAge(Duration.ofDays(365))
            .build();
        res.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        return esito.dispositivo();
    }

    @PostMapping("/scollega-questo")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void scollegaQuesto(HttpServletResponse res) {
        ResponseCookie cookie = ResponseCookie.from(Dispositivi.COOKIE_NOME, "")
            .httpOnly(true)
            .secure(cookieSecure)
            .sameSite("Lax")
            .path("/api")
            .maxAge(Duration.ZERO)
            .build();
        res.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    @GetMapping("/operatori")
    OperatoriPinService.ElencoOperatori operatori() {
        return operatoriPin.elencoOperatori();
    }

    @PostMapping("/cambia-operatore")
    AuthController.Me cambiaOperatore(@RequestBody OperatoriPinService.RichiestaCambioOperatore in,
                                      HttpServletRequest req, HttpServletResponse res) {
        Utente nuovo = operatoriPin.verificaCambioOperatore(in);
        return authController.attivaSessione(nuovo, req, res);
    }

    @GetMapping("/impostazioni")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'DISPOSITIVI')")
    Dispositivi.Impostazioni impostazioni() {
        return service.impostazioni();
    }

    @PutMapping("/impostazioni")
    @PreAuthorize("@autorizzazioni.ha(authentication, 'DISPOSITIVI')")
    Dispositivi.Impostazioni salvaImpostazioni(@RequestBody DispositiviService.RichiestaImpostazioni in) {
        return service.salvaImpostazioni(in);
    }

    @ExceptionHandler(DispositiviService.TroppiTentativi.class)
    ProblemDetail troppi(DispositiviService.TroppiTentativi e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.TOO_MANY_REQUESTS, e.getMessage());
    }

    @ExceptionHandler(OperatoriPinService.TroppiTentativiPin.class)
    ProblemDetail troppiPin(OperatoriPinService.TroppiTentativiPin e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.TOO_MANY_REQUESTS, e.getMessage());
    }

    @ExceptionHandler(OperatoriPinService.PinNonValido.class)
    ProblemDetail pinNonValido(OperatoriPinService.PinNonValido e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, e.getMessage());
    }
}
