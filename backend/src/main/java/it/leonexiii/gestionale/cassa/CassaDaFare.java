package it.leonexiii.gestionale.cassa;

import it.leonexiii.gestionale.identita.Autorizzazioni;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.notifiche.FonteDaFare;
import java.util.List;
import org.springframework.stereotype.Component;

/** «Da fare» della cassa: chiusure da controllare (per chi può annullare pagamenti) e casse aperte da troppo; solo con «Pagamenti». */
@Component
class CassaDaFare implements FonteDaFare {

    private final CassaService cassa;
    private final Autorizzazioni autorizzazioni;

    CassaDaFare(CassaService cassa, Autorizzazioni autorizzazioni) {
        this.cassa = cassa;
        this.autorizzazioni = autorizzazioni;
    }

    @Override
    public List<VoceDaFare> voci(Utente utente) {
        if (!autorizzazioni.puo(utente, Permesso.PAGAMENTI)) return List.of();
        CassaService.Avvisi a = cassa.avvisi();
        long n = (autorizzazioni.puo(utente, Permesso.PAGAMENTI_ANNULLA) ? a.daControllare() : 0) + a.aperteDaTroppo().size();
        return List.of(new VoceDaFare("CASSA", "Cassa", (int) n, "incassi", "Vai alla cassa"));
    }
}
