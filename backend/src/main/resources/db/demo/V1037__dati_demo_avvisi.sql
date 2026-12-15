-- La campanella dello staff (ADR 0039, fase 1): avvisi di esempio, solo con persone inventate.
-- Le chiavi sono quelle delle sorgenti, così i lavori pianificati (turni scoperti, cassa) non li duplicano.
-- Istanti relativi a now(): la demo si vede uguale in qualsiasi giorno.
--   coordinatore@ : richiesta da gestire, turno scoperto, un avviso già letto, «Da fare» con richieste
--   segreteria@   : passaggio sotto controllo (urgente), cassa aperta da troppo, «Da fare» con la cassa
--   staff@        : una richiesta decisa (già letta) e una rivolta a lui; staff senza permessi: «Da fare» vuoto
--   admin@        : vede tutto ciò che è a permesso; sara@, davide@… (solo «Fa i turni»): stato vuoto

-- ── Richieste dei turni ancora da gestire (quelle già nei dati demo) ─────────
insert into avviso_staff (tipo, categoria, chiave, oggetto_id, titolo, testo, luogo, collegamento_sezione, collegamento_rif,
                          per_permesso, ambito_impianto_id, autore_persona_id, creato_il)
select 'RICHIESTA_DA_GESTIRE', 'SERVIZIO', 'RICHIESTA_DA_GESTIRE:' || r.id || ':APPROVARE', r.id,
       pr.nome || ' ' || pr.cognome || ' chiede un cambio orario',
       (array['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'])[extract(isodow from t.data)::int] || ' ' || to_char(t.data, 'DD/MM') || ' · '
           || to_char(t.inizio, 'HH24:MI') || '–' || to_char(t.fine, 'HH24:MI') || ' · ' || po.nome
           || ' · nuovo orario ' || to_char(r.nuovo_inizio, 'HH24:MI') || '–' || to_char(r.nuovo_fine, 'HH24:MI'),
       i.nome, 'approva', r.id::text, 'APPROVAZIONI', t.impianto_id, r.richiedente_id, now() - interval '3 hours'
from richiesta_turno r
join turno t on t.id = r.turno_id
join persona pr on pr.id = r.richiedente_id
join postazione po on po.id = t.postazione_id
join impianto i on i.id = t.impianto_id
where r.tipo = 'CAMBIO_ORARIO' and r.stato = 'IN_ATTESA_APPROVAZIONE';

insert into avviso_staff (tipo, categoria, chiave, oggetto_id, titolo, testo, luogo, collegamento_sezione, collegamento_rif,
                          per_permesso, ambito_impianto_id, autore_persona_id, creato_il)
select 'RICHIESTA_DA_GESTIRE', 'SERVIZIO', 'RICHIESTA_DA_GESTIRE:' || r.id || ':APERTA', r.id,
       pr.nome || ' ' || pr.cognome || ' cerca un sostituto',
       (array['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'])[extract(isodow from t.data)::int] || ' ' || to_char(t.data, 'DD/MM') || ' · '
           || to_char(t.inizio, 'HH24:MI') || '–' || to_char(t.fine, 'HH24:MI') || ' · ' || po.nome,
       i.nome, 'approva', r.id::text, 'APPROVAZIONI', t.impianto_id, r.richiedente_id, now() - interval '26 hours'
from richiesta_turno r
join turno t on t.id = r.turno_id
join persona pr on pr.id = r.richiedente_id
join postazione po on po.id = t.postazione_id
join impianto i on i.id = t.impianto_id
where r.tipo = 'SOSTITUZIONE' and r.stato = 'IN_ATTESA_COLLEGA' and r.collega_id is null;

-- ── Un turno scoperto entro i prossimi giorni (serale, da coprire) ───────────
with p as (
    select po.id as postazione_id, po.nome
    from postazione po join mansione m on m.id = po.mansione_id
    where m.impianto_id = '00000000-0000-0000-0000-0000000000b1' and po.attiva
    order by po.ordine, po.nome limit 1
), t as (
    insert into turno (persona_id, postazione_id, data, inizio, fine, note)
    select null, p.postazione_id, current_date + 1, '20:30', '21:30', 'Serata da coprire'
    from p
    returning id, postazione_id, impianto_id, data, inizio, fine
)
insert into avviso_staff (tipo, categoria, chiave, oggetto_id, titolo, testo, luogo, collegamento_sezione, collegamento_rif,
                          per_permesso, ambito_impianto_id, creato_il, scade_il)
select 'TURNO_SCOPERTO', 'SERVIZIO', 'TURNO_SCOPERTO:' || t.id, t.id,
       'Turno scoperto ' || (array['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'])[extract(isodow from t.data)::int] || ' ' || to_char(t.data, 'DD/MM'),
       to_char(t.inizio, 'HH24:MI') || '–' || to_char(t.fine, 'HH24:MI') || ' · ' || po.nome,
       i.nome, 'pianifica', t.data::text, 'PIANIFICAZIONE', t.impianto_id, now() - interval '1 hour',
       (t.data + t.fine) at time zone 'Europe/Rome'
from t join postazione po on po.id = t.postazione_id join impianto i on i.id = t.impianto_id;

-- ── Persone sotto controllo (il blocco dei dati demo su Sofia): oggi, e ieri già letto dal coordinatore ──
insert into avviso_staff (tipo, categoria, chiave, titolo, testo, collegamento_sezione, collegamento_rif, per_permesso, creato_il)
select 'PERSONA_SOTTO_CONTROLLO', 'URGENTE', 'PERSONA_SOTTO_CONTROLLO:' || gen_random_uuid(),
       p.nome || ' ' || p.cognome || ' · entrata', 'Sotto controllo: ' || b.motivo, 'clienti', p.id::text, 'CLIENTI', now() - interval '5 minutes'
from blocco b join persona p on p.id = b.persona_id
where b.tipo = 'SORVEGLIANZA' and b.persona_id = '00000000-0000-0000-0000-000000000501' and b.revocato_il is null;

insert into avviso_staff (tipo, categoria, chiave, titolo, testo, collegamento_sezione, collegamento_rif, per_permesso, creato_il)
select 'PERSONA_SOTTO_CONTROLLO', 'URGENTE', 'PERSONA_SOTTO_CONTROLLO:' || gen_random_uuid(),
       p.nome || ' ' || p.cognome || ' · uscita', 'Sotto controllo: ' || b.motivo, 'clienti', p.id::text, 'CLIENTI', now() - interval '1 day'
from blocco b join persona p on p.id = b.persona_id
where b.tipo = 'SORVEGLIANZA' and b.persona_id = '00000000-0000-0000-0000-000000000501' and b.revocato_il is null;

insert into avviso_staff_lettura (avviso_id, account_id, letto_il)
select a.id, '00000000-0000-0000-0000-000000000202', now() - interval '20 hours'
from avviso_staff a where a.tipo = 'PERSONA_SOTTO_CONTROLLO' and a.creato_il < now() - interval '12 hours';

-- ── Una cassa aperta da troppo (ieri sera non è stata chiusa) ────────────────
insert into sessione_cassa (id, cassa_id, dal, aperta_il, aperta_da, esplicita, fondo)
select gen_random_uuid(), '00000000-0000-0000-0000-00000000ca01',
       coalesce((select max(chiusa_il) from sessione_cassa where cassa_id = '00000000-0000-0000-0000-00000000ca01'), now() - interval '2 days'),
       now() - interval '20 hours', '00000000-0000-0000-0000-000000000110', true, 100
where not exists (select 1 from sessione_cassa where cassa_id = '00000000-0000-0000-0000-00000000ca01' and chiusa_il is null);

insert into avviso_staff (tipo, categoria, chiave, oggetto_id, titolo, testo, collegamento_sezione, per_permesso, creato_il)
select 'CASSA_APERTA_DA_TROPPO', 'SERVIZIO', 'CASSA_APERTA_DA_TROPPO:' || s.id, s.id,
       'Cassa aperta da più di ' || ia.ore_avviso || ' ore',
       '«' || c.nome || '» · aperta ' || (array['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'])[extract(isodow from s.aperta_il at time zone 'Europe/Rome')::int]
           || ' ' || to_char(s.aperta_il at time zone 'Europe/Rome', 'DD/MM') || ' alle ' || to_char(s.aperta_il at time zone 'Europe/Rome', 'HH24:MI'),
       'incassi', 'PAGAMENTI', now() - interval '2 hours'
from sessione_cassa s join cassa c on c.id = s.cassa_id cross join impostazioni_cassa ia
where s.chiusa_il is null and ia.ore_avviso > 0 and s.aperta_il <= now() - make_interval(hours => ia.ore_avviso);

-- ── Luca (staff@): una richiesta decisa, già letta, e una rivolta a lui ──────
insert into avviso_staff (tipo, categoria, chiave, titolo, testo, collegamento_sezione, per_persona_id, creato_il)
values ('RICHIESTA_DECISA', 'SERVIZIO', 'RICHIESTA_DECISA:' || gen_random_uuid(), 'La tua richiesta è stata approvata',
        'Cambio orario concordato con il coordinatore', 'richieste', '00000000-0000-0000-0000-000000000103', now() - interval '2 days'),
       ('RICHIESTA_PER_TE', 'SERVIZIO', 'RICHIESTA_PER_TE:' || gen_random_uuid(), 'Marta Ricci ti propone uno scambio',
        'Scambio di un turno del pomeriggio', 'richieste', '00000000-0000-0000-0000-000000000103', now() - interval '40 minutes');

insert into avviso_staff_lettura (avviso_id, account_id, letto_il)
select a.id, '00000000-0000-0000-0000-000000000203', now() - interval '1 day'
from avviso_staff a where a.tipo = 'RICHIESTA_DECISA' and a.per_persona_id = '00000000-0000-0000-0000-000000000103';
