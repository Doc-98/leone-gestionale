package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.identita.Utente;
import java.time.Clock;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Scrive lo storico delle richieste. Senza utente l'evento è «dal gestionale» (la scadenza automatica). */
@Component
class Storico {

    private final RichiestaEventoRepository eventi;
    private final Clock orologio;

    Storico(RichiestaEventoRepository eventi, Clock orologio) {
        this.eventi = eventi;
        this.orologio = orologio;
    }

    RichiestaEvento scrivi(UUID richiestaId, TipoEvento tipo, Utente u, LocalDate giorno, Canale canale, String nota, boolean perConto) {
        return eventi.saveAndFlush(new RichiestaEvento(richiestaId, tipo, orologio.instant(), u == null ? null : u.personaId(), giorno, canale, nota, perConto));
    }
}
