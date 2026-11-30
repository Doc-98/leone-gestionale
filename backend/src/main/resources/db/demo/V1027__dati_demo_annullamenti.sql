-- Dati demo: qualche annullo con la voce scelta (ADR 0031), a nome del coordinatore demo, su tre persone inventate e
-- dedicate (così non cambiano il conto delle persone usate negli altri scenari della demo). Tre addebiti annullati con voci
-- diverse (uno con «Altro» e il suo testo) e un pagamento in contanti annullato perché registrato col metodo sbagliato
-- (l'addebito resta da pagare, con scadenza lontana: non finisce tra gli arretrati).
-- La copia della voce (motivo_voce) è quella del momento: se la voce si rinomina dopo, questi annulli non cambiano.

insert into persona (id, nome, cognome, data_nascita) values
    ('00000000-0000-0000-0000-00000000e101', 'Irene', 'Santoro', '1984-05-17'),
    ('00000000-0000-0000-0000-00000000e102', 'Gianni', 'Moro', '1977-11-02'),
    ('00000000-0000-0000-0000-00000000e103', 'Livia', 'Basso', '1990-02-26');

insert into addebito (id, persona_id, descrizione, importo, scadenza, origine, creato_da, creato_il,
                      annullato_il, annullato_da, motivo_id, motivo_voce, motivo_annullamento)
select gen_random_uuid(), d.persona_id::uuid, d.descrizione, d.importo, current_date - d.giorni, 'ALTRO', '00000000-0000-0000-0000-000000000102',
       (current_date - d.giorni)::timestamptz + interval '10 hours',
       (current_date - d.giorni)::timestamptz + interval '10 hours 20 minutes', '00000000-0000-0000-0000-000000000102',
       (select m.id from motivo_annullamento m where m.testo = d.voce and (d.voce <> 'Altro' or m.di_sistema)), d.voce, d.testo
from (values
    ('00000000-0000-0000-0000-00000000e101', 'Cuffia inserita due volte', 5.00, 14, 'Registrato due volte', null),
    ('00000000-0000-0000-0000-00000000e102', 'Ingresso singolo', 8.00, 10, 'Il cliente ha rinunciato', null),
    ('00000000-0000-0000-0000-00000000e101', 'Lezione di prova', 15.00, 6, 'Altro', 'Cambiato il giorno con la segreteria: rifatto sul turno del giovedì')
) as d (persona_id, descrizione, importo, giorni, voce, testo);

-- Un pagamento in contanti registrato col metodo sbagliato, annullato subito.
create temporary table pagamento_annullato_demo as
select gen_random_uuid() as pagamento_id, gen_random_uuid() as addebito_id, '00000000-0000-0000-0000-00000000e103'::uuid as persona_id;

insert into addebito (id, persona_id, descrizione, importo, scadenza, origine, creato_da, creato_il)
select addebito_id, persona_id, 'Ingresso singolo', 8.00, current_date + 365, 'ALTRO', '00000000-0000-0000-0000-000000000102',
       (current_date - 9)::timestamptz + interval '9 hours'
from pagamento_annullato_demo;

insert into pagamento (id, pagante_id, data, importo, registrato_da, registrato_il,
                       annullato_il, annullato_da, motivo_id, motivo_voce)
select pagamento_id, persona_id, current_date - 9, 8.00, '00000000-0000-0000-0000-000000000102',
       (current_date - 9)::timestamptz + interval '9 hours 5 minutes',
       (current_date - 9)::timestamptz + interval '9 hours 12 minutes', '00000000-0000-0000-0000-000000000102',
       (select id from motivo_annullamento where testo = 'Metodo di pagamento sbagliato'), 'Metodo di pagamento sbagliato'
from pagamento_annullato_demo;

insert into pagamento_addebito (pagamento_id, addebito_id, importo)
select pagamento_id, addebito_id, 8.00 from pagamento_annullato_demo;

insert into pagamento_metodo (pagamento_id, metodo_id, importo, incassato_il)
select pagamento_id, (select id from metodo_pagamento where nome = 'Contanti'), 8.00, current_date - 9 from pagamento_annullato_demo;

drop table pagamento_annullato_demo;
