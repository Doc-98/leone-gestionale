package it.leonexiii.gestionale.pagamenti;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Chi conosce le sessioni di cassa dice ai pagamenti se un movimento sta già dentro una chiusura (ADR 0031): serve a
 * sapere se un pagamento in contanti annullato esce dai conti di oggi come contanti restituiti, e a far rispettare il
 * limite «fino alla chiusura della cassa». Lo implementa la cassa (il modulo pagamenti non conosce le sessioni).
 */
public interface ChiusureCassa {

    /** Un movimento: la cassa su cui è passato (vuota = la principale) e quando è stato registrato. */
    record Movimento(UUID cassaId, Instant registratoIl) {}

    /**
     * Esiste una sessione chiusa di quella cassa che contiene l'istante (dal &lt; istante &le; chiusa il). Cassa vuota =
     * la principale (come anche con una cassa sola); l'id di una cassa eliminata si cerca nelle sue sessioni, che restano.
     * Un movimento ancora nella sessione aperta, o in quella che si aprirebbe adesso, non è in una chiusura.
     */
    boolean inUnaChiusura(UUID cassaId, Instant registratoIl);

    /**
     * Come {@link #inUnaChiusura} per molti movimenti insieme (il conto di una persona): le impostazioni, la cassa principale
     * e le sessioni si leggono una volta sola. Restituisce gli indici (nella lista data) dei movimenti dentro una chiusura.
     */
    Set<Integer> inChiusura(List<Movimento> movimenti);

    /**
     * Blocca le casse coinvolte da un annullo con restituzione (quella del pagamento, quella da cui si annulla e la principale
     * dove serve), sempre nello stesso ordine: chi chiude o riapre una di queste casse aspetta, e un'uscita non finisce in una
     * sessione che si sta chiudendo senza essere contata. Da chiamare prima di leggere l'ora e di decidere.
     */
    void bloccaCasse(Collection<UUID> casseCoinvolte);
}
