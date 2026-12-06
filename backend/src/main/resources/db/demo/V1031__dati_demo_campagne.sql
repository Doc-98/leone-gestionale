-- Campagne di iscrizione, fase 1 (ADR 0026): la prossima stagione divisa in due periodi, i criteri predefiniti della
-- graduatoria e una campagna di riconferme già aperta, con richieste in tutti gli stati. Persone: quelle già nella demo.

-- Due periodi nella stagione prossima: 1° da settembre a gennaio, 2° da febbraio ad agosto.
insert into periodo (stagione_id, nome, dal, al)
select s.id, '1° periodo', s.dal, make_date(extract(year from s.dal)::int + 1, 1, 31)
from stagione s
where s.dal > current_date and not exists (select 1 from periodo p where p.stagione_id = s.id);

insert into periodo (stagione_id, nome, dal, al)
select s.id, '2° periodo', make_date(extract(year from s.dal)::int + 1, 2, 1), s.al
from stagione s
where s.dal > current_date and not exists (select 1 from periodo p where p.stagione_id = s.id and p.nome = '2° periodo');

-- Gli alunni dell'Istituto hanno 7 giorni per rispondere.
update gruppo_clienti set giorni_per_rispondere = 7 where id = '00000000-0000-0000-0000-000000000901'::uuid;

-- Criteri predefiniti: prima chi frequentava, poi i fratelli, poi gli alunni dell'Istituto.
delete from criterio_predefinito;
insert into criterio_predefinito (posizione, tipo) values (1, 'FREQUENTAVA'), (2, 'FRATELLO');
insert into criterio_predefinito (posizione, tipo, gruppo_id, gruppo_nome)
select 3, 'GRUPPO', g.id, g.nome from gruppo_clienti g where g.id = '00000000-0000-0000-0000-000000000901'::uuid;

-- La campagna del 1° periodo (aperta) e quella del 2° (in bozza, senza richieste).
insert into campagna (id, nome, impianto_id, stagione_id, periodo_id, stato, data_riferimento, durata_riconferma, durata_nuova,
                      durata_scorrimento, scadenza_automatica, rifiuto_turno, fratelli_stesso_turno, prefisso, creata_il, aperta_il)
select '00000000-0000-0000-0000-000000000a01'::uuid, 'Piscina · 1° periodo', '00000000-0000-0000-0000-0000000000b1'::uuid, p.stagione_id, p.id,
       'APERTA', current_date - 1, i.durata_riconferma, i.durata_nuova, i.durata_scorrimento, i.scadenza_automatica, i.rifiuto_turno,
       i.fratelli_stesso_turno, i.prefisso, now() - interval '3 days', now() - interval '2 days'
from periodo p, impostazioni_campagne i
where p.nome = '1° periodo' and p.dal > current_date
  and exists (select 1 from impianto where id = '00000000-0000-0000-0000-0000000000b1'::uuid)
  and not exists (select 1 from campagna where id = '00000000-0000-0000-0000-000000000a01'::uuid)
order by p.dal limit 1;

insert into campagna (id, nome, impianto_id, stagione_id, periodo_id, stato, data_riferimento, durata_riconferma, durata_nuova,
                      durata_scorrimento, scadenza_automatica, rifiuto_turno, fratelli_stesso_turno, prefisso, creata_il)
select '00000000-0000-0000-0000-000000000a02'::uuid, 'Piscina · 2° periodo', '00000000-0000-0000-0000-0000000000b1'::uuid, p.stagione_id, p.id,
       'BOZZA', current_date - 1, i.durata_riconferma, i.durata_nuova, i.durata_scorrimento, i.scadenza_automatica, i.rifiuto_turno,
       i.fratelli_stesso_turno, i.prefisso, now() - interval '1 day'
from periodo p, impostazioni_campagne i
where p.nome = '2° periodo' and p.stagione_id = (select stagione_id from campagna where id = '00000000-0000-0000-0000-000000000a01'::uuid)
  and not exists (select 1 from campagna where id = '00000000-0000-0000-0000-000000000a02'::uuid);

insert into campagna_corso (campagna_id, corso_id)
select c.id, k.id from campagna c, corso k
where c.id in ('00000000-0000-0000-0000-000000000a01'::uuid, '00000000-0000-0000-0000-000000000a02'::uuid)
  and k.id in ('00000000-0000-0000-0000-000000000614'::uuid, '00000000-0000-0000-0000-000000000615'::uuid,
               '00000000-0000-0000-0000-000000000616'::uuid, '00000000-0000-0000-0000-000000000617'::uuid)
on conflict do nothing;

insert into criterio_graduatoria (campagna_id, posizione, tipo, gruppo_id, gruppo_nome)
select c.id, p.posizione, p.tipo, p.gruppo_id, p.gruppo_nome
from campagna c, criterio_predefinito p
where c.id in ('00000000-0000-0000-0000-000000000a01'::uuid, '00000000-0000-0000-0000-000000000a02'::uuid)
  and not exists (select 1 from criterio_graduatoria g where g.campagna_id = c.id);

-- Le riconferme: chi frequenta oggi i corsi della campagna, una richiesta a testa, negli stati più diversi.
do $$
declare
    camp  constant uuid := '00000000-0000-0000-0000-000000000a01';
    dal_p date;
    r     record;
    rid   uuid;
    pid   uuid;
    isc   uuid;
    n     int := 0;
    segr  uuid;
begin
    if not exists (select 1 from campagna where id = camp) or exists (select 1 from richiesta where campagna_id = camp) then
        return;
    end if;
    select persona_id into segr from account where lower(email) = 'segreteria@demo.leone';
    select p.dal into dal_p from campagna c join periodo p on p.id = c.periodo_id where c.id = camp;

    for r in
        select distinct on (i.persona_id) i.id as iscrizione_id, i.persona_id, i.lezione_id, l.corso_id
        from iscrizione i
        join lezione l on l.id = i.lezione_id
        where l.corso_id in ('00000000-0000-0000-0000-000000000614'::uuid, '00000000-0000-0000-0000-000000000615'::uuid,
                             '00000000-0000-0000-0000-000000000616'::uuid, '00000000-0000-0000-0000-000000000617'::uuid)
          and i.dal <= current_date and (i.al is null or i.al >= current_date)
        order by i.persona_id, i.dal
    loop
        n := n + 1;
        exit when n > 10;
        rid := gen_random_uuid();
        -- la frequenza del periodo che finisce si chiude il giorno prima dell'inizio del nuovo
        update iscrizione set al = dal_p - 1 where id = r.iscrizione_id and (al is null or al >= dal_p) and dal < dal_p;

        insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno,
                               arrivata_il, canale, nota, tardiva, iscrizione_provenienza_id, motivo_annullo, creata_il)
        values (rid, camp, 'RICONFERMA',
                case n when 1 then 'DA_PROPORRE' when 2 then 'DA_PROPORRE' when 3 then 'DA_PROPORRE' when 4 then 'PROPOSTA'
                       when 5 then 'PROPOSTA' when 6 then 'PROPOSTA' when 7 then 'ACCETTATA' when 8 then 'ISCRITTA'
                       when 9 then 'SCADUTA' else 'RINUNCIATA' end,
                r.persona_id, r.corso_id, 1, false, true, now() - interval '2 days', null,
                case when n = 10 then 'Ha telefonato: cambia orario con la scuola, ci pensa.' else null end,
                false, r.iscrizione_id, null, now() - interval '2 days');
        insert into richiesta_preferenza (richiesta_id, posizione, lezione_id) values (rid, 0, r.lezione_id);
        insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno)
        values (rid, 'PREPARATA', now() - interval '2 days', segr, current_date - 2);

        if n between 4 and 10 then
            pid := gen_random_uuid();
            insert into proposta (id, richiesta_id, numero, tipo, stato, inviata_il, scade_il, avvisata_il, avvisata_come, creata_il)
            values (pid, rid, 1, 'RICONFERMA',
                    case when n between 4 and 6 then 'APERTA' when n in (7, 8) then 'ACCETTATA' when n = 9 then 'SCADUTA' else 'RIFIUTATA' end,
                    now() - interval '1 day',
                    case n when 4 then current_date + 2 when 5 then current_date + 9 when 6 then current_date + 9
                           when 9 then current_date - 1 else current_date + 5 end,
                    case when n = 5 then now() - interval '1 day' when n = 4 then now() - interval '1 day' else null end,
                    case when n = 5 then 'A_VOCE' when n = 4 then 'EMAIL' else null end,
                    now() - interval '1 day');
            insert into proposta_turno (proposta_id, lezione_id) values (pid, r.lezione_id);
            insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale)
            values (rid, 'INVIATA', now() - interval '1 day', segr, current_date - 1, case when n = 5 then 'TELEFONO' else 'EMAIL' end);
        end if;

        if n in (7, 8) then
            insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
            values (rid, 'CONFERMA', now() - interval '12 hours', segr, current_date, 'SPORTELLO', true);
        end if;
        if n = 8 then
            isc := gen_random_uuid();
            insert into iscrizione (id, lezione_id, persona_id, dal, creata_il) values (isc, r.lezione_id, r.persona_id, dal_p, now() - interval '6 hours');
            update richiesta set iscrizione_id = isc where id = rid;
            insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno)
            values (rid, 'ISCRITTA', now() - interval '6 hours', segr, current_date);
        end if;
        if n = 9 then
            -- scaduta da sola: nessun autore
            insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno)
            values (rid, 'SCADUTA', now() - interval '1 hour', null, current_date - 1);
        end if;
        if n = 10 then
            insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, nota, per_conto)
            values (rid, 'RINUNCIA', now() - interval '3 hours', segr, current_date, 'TELEFONO', 'Cambia orario con la scuola.', true);
        end if;
    end loop;
end $$;
