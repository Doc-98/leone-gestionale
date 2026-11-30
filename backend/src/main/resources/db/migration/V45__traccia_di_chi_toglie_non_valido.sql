-- Annullamenti con motivo (ADR 0031): quando lo stato «non più valido» di un certificato si toglie (era segnato per errore),
-- i campi dello stato tornano vuoti, ma resta la traccia di chi l'ha tolto e quando.
alter table certificato_medico
    add column non_valido_tolto_da uuid references persona (id),
    add column non_valido_tolto_il timestamptz;
