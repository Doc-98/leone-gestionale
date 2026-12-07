-- Campagne di iscrizione, fase 2 (ADR 0026): nella campagna «Piscina · 1° periodo» la raccolta è aperta da cinque giorni, le
-- precedenze chiudono tra dieci (le posizioni sono ancora indicative) e ci sono dodici richieste nuove di persone inventate su due
-- corsi, con categorie, canali e stati diversi. Idempotente: se la campagna ha già richieste nuove non fa niente.
do $$
declare
    camp  constant uuid := '00000000-0000-0000-0000-000000000a01';
    istituto constant uuid := '00000000-0000-0000-0000-000000000901';
    corso_a constant uuid := '00000000-0000-0000-0000-000000000614';
    corso_b constant uuid := '00000000-0000-0000-0000-000000000615';
    segr  uuid;
    pref  text;
    lez_a uuid[];
    lez_b uuid[];
    tutore uuid;
    fratello uuid;
    scaduta record;
    r     record;
    rid   uuid;
    pid   uuid;
    n     int := 0;
begin
    if not exists (select 1 from campagna where id = camp) or exists (select 1 from richiesta where campagna_id = camp and tipo = 'NUOVA') then
        return;
    end if;
    select persona_id into segr from account where lower(email) = 'segreteria@demo.leone';
    select prefisso into pref from campagna where id = camp;

    update campagna set raccolta_dal = current_date - 5, chiusura_precedenze = current_date + 10 where id = camp;

    -- i turni dei due corsi, prima quelli con un posto libero
    select array_agg(id order by pieno, giorno_settimana, inizio) into lez_a from (
        select l.id, l.giorno_settimana, l.inizio,
               (l.posti is not null and l.posti <= (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date))) as pieno
        from lezione l where l.corso_id = corso_a and (l.valida_al is null or l.valida_al >= current_date)) x;
    select array_agg(id order by pieno, giorno_settimana, inizio) into lez_b from (
        select l.id, l.giorno_settimana, l.inizio,
               (l.posti is not null and l.posti <= (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date))) as pieno
        from lezione l where l.corso_id = corso_b and (l.valida_al is null or l.valida_al >= current_date)) x;
    if lez_a is null or lez_b is null then
        return;
    end if;

    -- le persone inventate (nomi chiaramente finti)
    insert into persona (id, nome, cognome, data_nascita) values
        ('00000000-0000-0000-0000-0000000f2001', 'Marco',   'Prova',      (current_date - interval '5 years 2 months')::date),
        ('00000000-0000-0000-0000-0000000f2002', 'Emma',    'Esempio',    (current_date - interval '5 years 5 months')::date),
        ('00000000-0000-0000-0000-0000000f2003', 'Luca',    'Fittizio',   (current_date - interval '5 years 7 months')::date),
        ('00000000-0000-0000-0000-0000000f2004', 'Sofia',   'Demo',       (current_date - interval '5 years 9 months')::date),
        ('00000000-0000-0000-0000-0000000f2005', 'Pietro',  'Immaginario', (current_date - interval '5 years 3 months')::date),
        ('00000000-0000-0000-0000-0000000f2006', 'Anna',    'Inventata',  (current_date - interval '6 years 1 months')::date),
        ('00000000-0000-0000-0000-0000000f2007', 'Davide',  'Finto',      (current_date - interval '6 years 4 months')::date),
        ('00000000-0000-0000-0000-0000000f2008', 'Giulia',  'Simulata',   (current_date - interval '6 years 6 months')::date),
        ('00000000-0000-0000-0000-0000000f2009', 'Tommaso', 'Provino',    (current_date - interval '6 years 8 months')::date),
        ('00000000-0000-0000-0000-0000000f2010', 'Irene',   'Esempio',    (current_date - interval '6 years 10 months')::date),
        ('00000000-0000-0000-0000-0000000f2011', 'Leo',     'Prototipo',  (current_date - interval '6 years 2 months')::date)
    on conflict do nothing;

    -- Marco Prova è fratello di chi ha già la riconferma iscritta: stesso tutore
    select persona_id into fratello from richiesta where campagna_id = camp and tipo = 'RICONFERMA' and stato = 'ISCRITTA' limit 1;
    if fratello is not null then
        select tutore_id into tutore from legame where persona_id = fratello and al is null limit 1;
        if tutore is null then
            tutore := '00000000-0000-0000-0000-0000000f2100';
            insert into persona (id, nome, cognome, email) values (tutore, 'Tutore', 'Prova', 'tutore.prova@example.org') on conflict do nothing;
            insert into legame (persona_id, tutore_id, relazione) values (fratello, tutore, 'MADRE');
        end if;
        insert into legame (persona_id, tutore_id, relazione) values ('00000000-0000-0000-0000-0000000f2001', tutore, 'MADRE');
    end if;

    -- gruppo «Alunni dell'Istituto»: Emma verificato, Luca dichiarato e da verificare
    if exists (select 1 from gruppo_clienti where id = istituto) then
        insert into appartenenza_gruppo (gruppo_id, persona_id, dal, verificata, verificata_il, verificata_da)
        values (istituto, '00000000-0000-0000-0000-0000000f2002', current_date - 20, true, now() - interval '4 days', segr);
        insert into appartenenza_gruppo (gruppo_id, persona_id, dal, verificata)
        values (istituto, '00000000-0000-0000-0000-0000000f2003', current_date - 3, false);
    end if;

    -- le richieste: persona, corso, stato, canale, giorni fa, ore fa, volte, nota
    for r in
        select * from (values
            (1,  '00000000-0000-0000-0000-0000000f2001'::uuid, corso_a, 'IN_GRADUATORIA', 'SPORTELLO', 4, 5, 1, null::text, 'K7QH4M'),
            (2,  '00000000-0000-0000-0000-0000000f2002'::uuid, corso_a, 'IN_GRADUATORIA', 'TELEFONO',  4, 3, 1, null, 'M3XN8R'),
            (3,  '00000000-0000-0000-0000-0000000f2003'::uuid, corso_a, 'IN_GRADUATORIA', 'EMAIL',     3, 6, 1, null, 'P5TC2W'),
            (4,  '00000000-0000-0000-0000-0000000f2004'::uuid, corso_a, 'IN_GRADUATORIA', 'EMAIL',     1, 2, 1, 'Email letta il giorno dopo: arrivata ieri.', 'H9ZD6F'),
            (5,  '00000000-0000-0000-0000-0000000f2005'::uuid, corso_a, 'PROPOSTA',       'MODULO',    3, 2, 1, null, 'R2VB7J'),
            (6,  '00000000-0000-0000-0000-0000000f2006'::uuid, corso_b, 'ACCETTATA',      'SPORTELLO', 4, 1, 1, null, 'D8KG4N'),
            (7,  '00000000-0000-0000-0000-0000000f2007'::uuid, corso_b, 'RINUNCIATA',     'TELEFONO',  4, 4, 1, null, 'W6SY3E'),
            (8,  '00000000-0000-0000-0000-0000000f2008'::uuid, corso_b, 'ANNULLATA',      'SPORTELLO', 3, 4, 1, null, 'T4NA9X'),
            (9,  '00000000-0000-0000-0000-0000000f2009'::uuid, corso_b, 'IN_GRADUATORIA', 'SPORTELLO', 2, 5, 1, null, 'B7RM5Q'),
            (10, '00000000-0000-0000-0000-0000000f2010'::uuid, corso_b, 'IN_GRADUATORIA', 'MODULO',    2, 1, 1, null, 'F3HE8U'),
            (11, '00000000-0000-0000-0000-0000000f2011'::uuid, corso_b, 'IN_GRADUATORIA', 'TELEFONO',  1, 6, 2, null, 'X5JP2C')
        ) v(n, persona, corso, stato, canale, giorni, ore, volte, nota, suffisso)
    loop
        rid := gen_random_uuid();
        insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, codice, arrivata_il, canale, nota, tardiva,
                               motivo_annullo, categoria_manuale, categoria_corretta_da, categoria_corretta_il, categoria_nota, creata_il, creata_da)
        values (rid, camp, 'NUOVA', r.stato, r.persona, r.corso, r.volte, false, false, pref || '-' || r.suffisso,
                now() - make_interval(days => r.giorni) - make_interval(hours => r.ore), r.canale, r.nota, false,
                case when r.n = 8 then 'Registrata due volte: resta quella del giorno dopo.' else null end,
                case when r.n = 9 then 1 else null end, case when r.n = 9 then segr else null end,
                case when r.n = 9 then now() - interval '1 day' else null end,
                case when r.n = 9 then 'Ha frequentato la piscina fino a giugno, ma allora era iscritto con un altro cognome.' else null end,
                now() - make_interval(days => r.giorni) - make_interval(hours => r.ore), segr);
        insert into richiesta_preferenza (richiesta_id, posizione, lezione_id)
        select rid, (o - 1)::int, l from unnest(case when r.corso = corso_a then lez_a else lez_b end) with ordinality t(l, o)
        where o <= r.volte + (case when r.n in (1, 2) then 1 else 0 end);
        insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, nota, per_conto)
        values (rid, 'RICHIESTA', now() - make_interval(days => r.giorni) - make_interval(hours => r.ore), segr,
                (now() - make_interval(days => r.giorni) - make_interval(hours => r.ore))::date, r.canale, r.nota, true);

        if r.n = 5 or r.n = 6 then
            pid := gen_random_uuid();
            insert into proposta (id, richiesta_id, numero, tipo, stato, inviata_il, scade_il, avvisata_il, avvisata_come, creata_il, creata_da)
            values (pid, rid, 1, 'NUOVA', case when r.n = 5 then 'APERTA' else 'ACCETTATA' end, now() - interval '1 day',
                    current_date + case when r.n = 5 then 2 else 1 end, null, null, now() - interval '1 day', segr);
            insert into proposta_turno (proposta_id, lezione_id) values (pid, case when r.n = 5 then lez_a[1] else lez_b[1] end);
            insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
            values (rid, 'INVIATA', now() - interval '1 day', segr, current_date - 1, 'EMAIL', false);
        end if;
        if r.n = 6 then
            insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
            values (rid, 'CONFERMA', now() - interval '10 hours', segr, current_date, 'SPORTELLO', true);
        end if;
        if r.n = 7 then
            insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, nota, per_conto)
            values (rid, 'RINUNCIA', now() - interval '2 days', segr, current_date - 2, 'TELEFONO', 'Ha trovato posto in un''altra piscina.', true);
        end if;
        if r.n = 8 then
            insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, nota, per_conto)
            values (rid, 'ANNULLATA', now() - interval '2 days', segr, current_date - 2, 'Registrata due volte: resta quella del giorno dopo.', false);
        end if;
        if r.n = 9 then
            insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, nota, per_conto)
            values (rid, 'CATEGORIA', now() - interval '1 day', segr, 'da 4 · Ordine di arrivo a 1 · Frequentava prima: Ha frequentato la piscina fino a giugno, ma allora era iscritto con un altro cognome.', false);
        end if;
    end loop;

    -- una riconferma con la proposta aperta che scade senza risposta e poi rientra tra le nuove: la proposta e la riconferma scadono, la riconferma
    -- si chiude e nasce una richiesta nuova collegata, con le stesse preferenze (la scaduta della demo resta com'è)
    select r2.id, r2.persona_id, r2.corso_id, r2.volte, r2.qualsiasi_turno into scaduta
    from richiesta r2 join proposta p2 on p2.richiesta_id = r2.id and p2.stato = 'APERTA'
    where r2.campagna_id = camp and r2.tipo = 'RICONFERMA' and r2.stato = 'PROPOSTA' and p2.avvisata_il is null
    order by r2.id limit 1;
    if scaduta.id is not null then
        rid := gen_random_uuid();
        update proposta set stato = 'SCADUTA', scade_il = current_date - 2 where richiesta_id = scaduta.id and stato = 'APERTA';
        update richiesta set stato = 'CHIUSA' where id = scaduta.id;
        insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno)
        values (scaduta.id, 'SCADUTA', now() - interval '1 day', null, current_date - 1);
        insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, codice, arrivata_il, canale, nota, tardiva,
                               da_richiesta_id, creata_il, creata_da)
        values (rid, camp, 'NUOVA', 'IN_GRADUATORIA', scaduta.persona_id, scaduta.corso_id, scaduta.volte, scaduta.qualsiasi_turno, false, pref || '-N9CQ6D', now() - interval '6 hours', 'SPORTELLO',
                'Ha risposto allo sportello dopo la scadenza: rientra tra le nuove.', false, scaduta.id, now() - interval '6 hours', segr);
        insert into richiesta_preferenza (richiesta_id, posizione, lezione_id)
        select rid, posizione, lezione_id from richiesta_preferenza where richiesta_id = scaduta.id;
        insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, nota, per_conto)
        values (rid, 'RICHIESTA', now() - interval '6 hours', segr, current_date, 'SPORTELLO', 'Ha risposto allo sportello dopo la scadenza: rientra tra le nuove.', true);
        insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, nota, per_conto)
        values (scaduta.id, 'RIENTRATA', now() - interval '6 hours', segr, current_date, 'SPORTELLO', 'Rientrata tra le richieste nuove con il codice ' || pref || '-N9CQ6D', false);
    end if;
end $$;
