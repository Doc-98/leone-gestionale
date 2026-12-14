package it.leonexiii.gestionale.config;

import it.leonexiii.gestionale.identita.Dispositivi;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Riconosce a ogni richiesta /api/** l'eventuale dispositivo registrato dal cookie HttpOnly LEONE_DISPOSITIVO
 * (ADR 0036). La revoca del dispositivo vale dalla richiesta successiva.
 */
class DispositivoFilter extends OncePerRequestFilter {

    private final Dispositivi dispositivi;

    DispositivoFilter(Dispositivi dispositivi) {
        this.dispositivi = dispositivi;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws ServletException, IOException {
        try {
            if (req.getRequestURI().startsWith("/api/")) {
                String token = leggiCookie(req, Dispositivi.COOKIE_NOME);
                if (token != null) {
                    dispositivi.risolviDaToken(token).ifPresent(dispositivi::impostaCorrente);
                }
            }
            chain.doFilter(req, res);
        } finally {
            dispositivi.pulisciCorrente();
        }
    }

    private static String leggiCookie(HttpServletRequest req, String nome) {
        Cookie[] cookies = req.getCookies();
        if (cookies == null) return null;
        for (Cookie c : cookies) {
            if (nome.equals(c.getName())) return c.getValue();
        }
        return null;
    }
}
