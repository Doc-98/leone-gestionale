-- Annullamenti con motivo (ADR 0031): le voci dei motivi, il limite di tempo per annullare un pagamento e i due permessi nuovi.

-- Le voci tra cui si sceglie il motivo. Una voce vale per uno o più ambiti. «con_testo» è la voce «Altro»: chiede di scrivere
-- il motivo (non ammessa per il certificato: un testo libero potrebbe contenere dati sulla salute). «di_sistema» è l'«Altro»
-- di pagamento, addebito e ricevuta: serve al sistema, non si elimina e non si spegne.
create table motivo_annullamento (
    id          uuid primary key default gen_random_uuid(),
    testo       varchar(80) not null check (length(btrim(testo)) > 0),
    ambiti      varchar(20)[] not null
                check (cardinality(ambiti) > 0
                       and ambiti <@ array['PAGAMENTO', 'ADDEBITO', 'RICEVUTA', 'ABBONAMENTO', 'TESSERAMENTO', 'CERTIFICATO']::varchar[]),
    con_testo   boolean not null default false,
    di_sistema  boolean not null default false,
    ordine      int not null,
    attivo      boolean not null default true,
    check (not (con_testo and 'CERTIFICATO' = any (ambiti)))
);

-- Le voci di partenza (tabella dell'ADR 0031). Le due «Altro» sono righe distinte: quella degli ambiti facoltativi si
-- elimina senza toccare l'altra.
insert into motivo_annullamento (testo, ambiti, con_testo, di_sistema, ordine) values
    ('Registrato due volte',            array['PAGAMENTO', 'ADDEBITO', 'RICEVUTA', 'ABBONAMENTO', 'TESSERAMENTO', 'CERTIFICATO'], false, false, 1),
    ('Importo sbagliato',               array['PAGAMENTO', 'ADDEBITO', 'RICEVUTA'], false, false, 2),
    ('Persona sbagliata',               array['PAGAMENTO', 'ADDEBITO', 'RICEVUTA', 'ABBONAMENTO', 'TESSERAMENTO', 'CERTIFICATO'], false, false, 3),
    ('Metodo di pagamento sbagliato',   array['PAGAMENTO'], false, false, 4),
    ('Il cliente ha rinunciato',        array['PAGAMENTO', 'ADDEBITO'], false, false, 5),
    ('Intestata alla persona sbagliata', array['RICEVUTA'], false, false, 6),
    ('Dati sbagliati',                  array['RICEVUTA'], false, false, 7),
    ('Date sbagliate',                  array['ABBONAMENTO', 'TESSERAMENTO', 'CERTIFICATO'], false, false, 8),
    ('Tipo sbagliato',                  array['CERTIFICATO'], false, false, 9),
    ('Altro',                           array['PAGAMENTO', 'ADDEBITO', 'RICEVUTA'], true, true, 10),
    ('Altro',                           array['ABBONAMENTO', 'TESSERAMENTO'], true, false, 11);

-- Fino a quando si può annullare un pagamento (una riga sola); di partenza senza limite.
create table impostazioni_annullamenti (
    id               smallint primary key check (id = 1),
    limite_pagamenti varchar(20) not null check (limite_pagamenti in ('SEMPRE', 'GIORNATA', 'CHIUSURA_CASSA'))
);
insert into impostazioni_annullamenti values (1, 'SEMPRE');

-- Permessi nuovi. L'admin non ha righe in ruolo_permesso: ha già tutti i poteri.
-- «Annullare senza limite di tempo»: a chi ha «Ruoli e permessi» (la direzione).
insert into ruolo_permesso (ruolo, permesso)
select distinct ruolo, 'ANNULLA_SENZA_LIMITE' from ruolo_permesso where permesso = 'RUOLI'
on conflict do nothing;
-- «Vedere gli annullamenti»: a chi ha «Ruoli e permessi» e ai coordinatori.
insert into ruolo_permesso (ruolo, permesso)
select distinct ruolo, 'ANNULLAMENTI_ELENCO' from ruolo_permesso where permesso = 'RUOLI'
on conflict do nothing;
insert into ruolo_permesso (ruolo, permesso) values ('COORDINATORE', 'ANNULLAMENTI_ELENCO')
on conflict do nothing;
