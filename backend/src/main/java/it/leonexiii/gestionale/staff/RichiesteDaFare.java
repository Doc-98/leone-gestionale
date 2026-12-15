package it.leonexiii.gestionale.staff;

import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.notifiche.FonteDaFare;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** «Da fare» per chi approva: richieste in attesa di approvazione e sostituzioni aperte a tutti, negli impianti dove ha «Approvazioni». */
@Component
class RichiesteDaFare implements FonteDaFare {

    private final RichiestaRepository richieste;
    private final Permessi permessi;

    RichiesteDaFare(RichiestaRepository richieste, Permessi permessi) {
        this.richieste = richieste;
        this.permessi = permessi;
    }

    @Override
    @Transactional(readOnly = true)
    public List<VoceDaFare> voci(Utente utente) {
        Set<UUID> impianti = permessi.impianti(utente, Permesso.APPROVAZIONI);
        if (impianti.isEmpty()) return List.of();
        return List.of(new VoceDaFare("RICHIESTE_TURNI", "Richieste turni", (int) richieste.contaDaGestire(impianti), "approva", "Da gestire"));
    }
}
