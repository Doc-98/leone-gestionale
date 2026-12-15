-- Dati demo per i dispositivi registrati e il registro consultazioni (ADR 0036). Solo persone e dispositivi inventati.

insert into dispositivo_registrato (id, nome, postazione, impianto_id, stato, token_hash, creato_il, creato_da, abbinato_il, ultimo_uso_il)
select '00000000-0000-0000-0000-000000000d01'::uuid,
       'Tablet atrio tornelli',
       'Atrio · tornello ingresso',
       (select id from impianto where id = '00000000-0000-0000-0000-0000000000b1'::uuid),
       'ATTIVO',
       'demo_token_hash_tablet_atrio_00000000000000000000000000000000001',
       now() - interval '14 days',
       (select persona_id from account where email = 'admin@demo.leone'),
       now() - interval '14 days' + interval '5 minutes',
       now() - interval '25 minutes'
where not exists (select 1 from dispositivo_registrato where id = '00000000-0000-0000-0000-000000000d01'::uuid);

insert into dispositivo_registrato (id, nome, postazione, impianto_id, stato, token_hash, creato_il, creato_da, abbinato_il, ultimo_uso_il)
select '00000000-0000-0000-0000-000000000d02'::uuid,
       'PC segreteria 1',
       'Segreteria · banco 1',
       null,
       'ATTIVO',
       'demo_token_hash_pc_segreteria_0000000000000000000000000000000002',
       now() - interval '30 days',
       (select persona_id from account where email = 'admin@demo.leone'),
       now() - interval '30 days' + interval '3 minutes',
       now() - interval '1 hour'
where not exists (select 1 from dispositivo_registrato where id = '00000000-0000-0000-0000-000000000d02'::uuid);

insert into dispositivo_registrato (id, nome, postazione, impianto_id, stato, creato_il, creato_da, abbinato_il, ultimo_uso_il, revocato_il, revocato_da, motivo_revoca)
select '00000000-0000-0000-0000-000000000d03'::uuid,
       'Tablet vecchio spogliatoi',
       'Spogliatoio piccoli',
       (select id from impianto where id = '00000000-0000-0000-0000-0000000000b1'::uuid),
       'REVOCATO',
       now() - interval '60 days',
       (select persona_id from account where email = 'admin@demo.leone'),
       now() - interval '60 days' + interval '10 minutes',
       now() - interval '15 days',
       now() - interval '14 days',
       (select persona_id from account where email = 'admin@demo.leone'),
       'Sostituito con nuovo tablet'
where not exists (select 1 from dispositivo_registrato where id = '00000000-0000-0000-0000-000000000d03'::uuid);

-- Alcune consultazioni demo (essenziali e complete) collegate ai dispositivi registrati.
insert into consultazione_scheda (id, persona_id, consultata_da, istante, dispositivo_id, dispositivo_nome, livello)
select '00000000-0000-0000-0000-000000000d11'::uuid,
       (select persona_id from braccialetto where codice = 'D0000001' limit 1),
       (select persona_id from account where email = 'staff@demo.leone'),
       now() - interval '25 minutes',
       '00000000-0000-0000-0000-000000000d01'::uuid,
       'Tablet atrio tornelli',
       'ESSENZIALE'
where exists (select 1 from braccialetto where codice = 'D0000001')
  and exists (select 1 from account where email = 'staff@demo.leone')
  and not exists (select 1 from consultazione_scheda where id = '00000000-0000-0000-0000-000000000d11'::uuid);

insert into consultazione_scheda (id, persona_id, consultata_da, istante, dispositivo_id, dispositivo_nome, livello)
select '00000000-0000-0000-0000-000000000d12'::uuid,
       (select persona_id from braccialetto where codice = 'D0000002' limit 1),
       (select persona_id from account where email = 'segreteria@demo.leone'),
       now() - interval '1 hour',
       '00000000-0000-0000-0000-000000000d02'::uuid,
       'PC segreteria 1',
       'COMPLETA'
where exists (select 1 from braccialetto where codice = 'D0000002')
  and exists (select 1 from account where email = 'segreteria@demo.leone')
  and not exists (select 1 from consultazione_scheda where id = '00000000-0000-0000-0000-000000000d12'::uuid);

insert into consultazione_scheda (id, persona_id, consultata_da, istante, dispositivo_id, dispositivo_nome, livello)
select '00000000-0000-0000-0000-000000000d13'::uuid,
       (select persona_id from braccialetto where codice = 'D0000003' limit 1),
       (select persona_id from account where email = 'coordinatore@demo.leone'),
       now() - interval '15 days',
       '00000000-0000-0000-0000-000000000d03'::uuid,
       'Tablet vecchio spogliatoi',
       'ESSENZIALE'
where exists (select 1 from braccialetto where codice = 'D0000003')
  and exists (select 1 from account where email = 'coordinatore@demo.leone')
  and not exists (select 1 from consultazione_scheda where id = '00000000-0000-0000-0000-000000000d13'::uuid);
