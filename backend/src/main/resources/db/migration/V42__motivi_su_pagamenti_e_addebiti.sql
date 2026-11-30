-- Annullamenti con motivo (ADR 0031): pagamenti e addebiti tengono la voce scelta (con la copia del testo, ADR 0030) e
-- sanno se sono stati annullati a catena. «motivo_annullamento» resta il testo libero (di «Altro»); i vecchi annulli
-- hanno solo quello, con la voce vuota.
alter table pagamento
    add column motivo_id          uuid references motivo_annullamento (id) on delete set null,
    add column motivo_voce        varchar(80),
    add column annullo_automatico boolean not null default false;

alter table addebito
    add column motivo_id          uuid references motivo_annullamento (id) on delete set null,
    add column motivo_voce        varchar(80),
    add column annullo_automatico boolean not null default false;

-- Il pagamento che ha causato questa uscita: i contanti restituiti di un pagamento annullato dopo la chiusura della cassa.
alter table uscita add column pagamento_id uuid references pagamento (id);
create index uscita_pagamento on uscita (pagamento_id) where pagamento_id is not null;
