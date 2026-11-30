package it.leonexiii.gestionale.annullamenti;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Un annullamento, come lo racconta il modulo che lo conosce (ADR 0031).
 *
 * @param id          la registrazione annullata (il pagamento, la ricevuta, l'abbonamento…): gli annulli a catena la citano in {@code causaId}
 * @param quando      quando è stata annullata
 * @param daId        la persona che ha annullato (vuota se non si sa: annulli di prima che si tenesse l'autore)
 * @param tipo        cosa è stato annullato
 * @param descrizione come si riconosce («Ricevuta 2026-0042», «Tesseramento 2026/27»)
 * @param importo     per i soldi, e per l'abbonamento se ha un importo; altrimenti vuoto
 * @param personaId   la persona a cui si riferisce (chi ha pagato, l'intestatario, il cliente)
 * @param motivoVoce  la copia del testo della voce scelta (vuota per gli annulli di prima, che hanno solo il testo libero)
 * @param motivoTesto il testo libero, se c'è (mai per il certificato)
 * @param automatico  annullato a catena, non per una scelta di chi annulla
 * @param causaId     per un annullo automatico, la registrazione che l'ha causato (il pagamento di una ricevuta, l'abbonamento di un addebito)
 * @param restituito  i contanti restituiti dalla cassa di oggi, se il pagamento era già in una chiusura (solo per i pagamenti)
 */
public record RigaAnnullo(UUID id, Instant quando, UUID daId, TipoAnnullo tipo, String descrizione, BigDecimal importo, UUID personaId,
                          String motivoVoce, String motivoTesto, boolean automatico, UUID causaId, BigDecimal restituito) {}
