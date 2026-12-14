/**
 * Modulo pagamenti (ADR 0018, parte 5): gli addebiti (cosa una persona deve, con la scadenza, anche a rate), i
 * pagamenti (chi paga, anche un genitore per più figli, con più metodi insieme) e i metodi di pagamento modificabili.
 * Il bonifico si registra «da incassare» e si segna incassato a mano. Gli altri moduli usano
 * {@link it.leonexiii.gestionale.pagamenti.Pagamenti}; quando un tesseramento risulta pagato, o non più pagato, il
 * modulo pubblica {@link it.leonexiii.gestionale.pagamenti.Pagamenti.Saldato}; quando una rata (es. l'acconto di una campagna)
 * risulta pagata del tutto pubblica {@link it.leonexiii.gestionale.pagamenti.Pagamenti.RataPagata}, e
 * {@link it.leonexiii.gestionale.pagamenti.Pagamenti#statoRata} dice a che punto è. Un pagamento in contanti annullato dopo la
 * chiusura della sua cassa esce dalla cassa di oggi come uscita (ADR 0031): lo chiede alla cassa con
 * {@link it.leonexiii.gestionale.pagamenti.ChiusureCassa}, che non conosce le sessioni.
 */
package it.leonexiii.gestionale.pagamenti;
