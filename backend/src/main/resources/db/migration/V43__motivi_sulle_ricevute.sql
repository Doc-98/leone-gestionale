-- Annullamenti con motivo (ADR 0031): anche le ricevute tengono la voce scelta, la copia del suo testo e se sono state
-- annullate a catena (con il pagamento).
alter table ricevuta
    add column motivo_id          uuid references motivo_annullamento (id) on delete set null,
    add column motivo_voce        varchar(80),
    add column annullo_automatico boolean not null default false;
