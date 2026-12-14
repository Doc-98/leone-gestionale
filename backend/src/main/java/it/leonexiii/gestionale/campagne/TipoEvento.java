package it.leonexiii.gestionale.campagne;

enum TipoEvento {
    PREPARATA, CORSO_CAMBIATO, INVIATA, AVVISATA, CONFERMA, RINUNCIA, ISCRITTA, SCADUTA, RIPRISTINATA, NOTA, ANNULLATA,
    RICHIESTA, MODIFICATA, CATEGORIA, RIFIUTO_TURNO, RIENTRATA, RICEVUTA,
    // fase 4: scorrimento (passa alla prossima), lista d'attesa, chiusura della campagna, rinuncia con recesso
    SALTATA, IN_ATTESA, CHIUSA, RECESSO
}
