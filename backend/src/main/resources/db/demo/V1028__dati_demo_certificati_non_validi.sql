-- Dati demo (ADR 0031), con due persone inventate dedicate (id fissi), ciascuna con un carnet e il tesseramento:
-- - Lorenzo Ventura: il certificato è stato revocato dal medico 10 giorni fa. Non è un annullamento: resta nello storico,
--   vale fino al giorno prima, e al tornello conta come scaduto (senza dire perché).
-- - Chiara Sartori: un certificato registrato per errore (date sbagliate) e annullato con la voce «Date sbagliate», a nome
--   del coordinatore demo; il certificato giusto è quello valido.
-- Nessun dato sanitario.
insert into persona (id, nome, cognome, data_nascita) values
    ('00000000-0000-0000-0000-000000000560', 'Lorenzo', 'Ventura', '1987-10-02'),
    ('00000000-0000-0000-0000-000000000561', 'Chiara', 'Sartori', '1992-07-19');

insert into abbonamento (id, persona_id, tipo, ingressi, dal, importo) values
    ('00000000-0000-0000-0000-000000000860', '00000000-0000-0000-0000-000000000560', 'CARNET', 10, current_date - 30, 70.00),
    ('00000000-0000-0000-0000-000000000861', '00000000-0000-0000-0000-000000000561', 'CARNET', 10, current_date - 30, 70.00);

insert into tesseramento (persona_id, stagione, dal, al, importo, pagato_il)
select p.id::uuid, s.stagione, s.dal, s.al, 35, s.dal + 14
from (values ('00000000-0000-0000-0000-000000000560'), ('00000000-0000-0000-0000-000000000561')) p (id),
     lateral (select a || '/' || lpad(((a + 1) % 100)::text, 2, '0') as stagione, make_date(a, 9, 1) as dal, make_date(a + 1, 7, 31) as al
              from (select case when extract(month from current_date) >= 8 then extract(year from current_date)::int
                                else extract(year from current_date)::int - 1 end as a) x) s;

-- Lorenzo: certificato lungo, revocato dal medico 10 giorni fa.
insert into certificato_medico (persona_id, tipo, rilasciato_il, scadenza, registrato_da, registrato_il,
                                non_valido_dal, non_valido_perche, non_valido_segnato_da, non_valido_segnato_il)
values ('00000000-0000-0000-0000-000000000560', 'NON_AGONISTICO', current_date - 90, current_date + 270, '00000000-0000-0000-0000-000000000102',
        (current_date - 90)::timestamptz + interval '10 hours',
        current_date - 10, 'REVOCATO', '00000000-0000-0000-0000-000000000102', (current_date - 10)::timestamptz + interval '9 hours 30 minutes');

-- Chiara: il certificato con le date sbagliate, annullato subito con la voce scelta; poi quello giusto.
insert into certificato_medico (persona_id, tipo, rilasciato_il, scadenza, registrato_da, registrato_il,
                                annullato_il, annullato_da, motivo_id, motivo_voce)
values ('00000000-0000-0000-0000-000000000561', 'NON_AGONISTICO', current_date - 7, current_date + 358, '00000000-0000-0000-0000-000000000102',
        (current_date - 7)::timestamptz + interval '10 hours',
        (current_date - 7)::timestamptz + interval '10 hours 15 minutes', '00000000-0000-0000-0000-000000000102',
        (select id from motivo_annullamento where testo = 'Date sbagliate' and 'CERTIFICATO' = any (ambiti)), 'Date sbagliate');
insert into certificato_medico (persona_id, tipo, rilasciato_il, scadenza, registrato_da, registrato_il)
values ('00000000-0000-0000-0000-000000000561', 'NON_AGONISTICO', current_date - 7, current_date + 358, '00000000-0000-0000-0000-000000000102',
        (current_date - 7)::timestamptz + interval '10 hours 20 minutes');
