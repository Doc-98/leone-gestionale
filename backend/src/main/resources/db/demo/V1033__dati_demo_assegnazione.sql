-- Campagne di iscrizione, fase 3 (ADR 0026, §7b): nel corso «Stella Marina» della campagna «Piscina · 1° periodo» la griglia di
-- assegnazione ha da mostrare almeno cinque richieste nuove ancora da assegnare e quattro bozze, senza mai oltrepassare i posti:
--  - una bozza «1 di 2» (Gaia chiede due volte e ha un solo turno);
--  - un turno pieno per la campagna con due posti tenuti per i passaggi (limite uguale agli iscritti, posti del turno meno 2);
--  - una coppia di fratelli: Marco ha la bozza in un orario diverso da quello del fratello già iscritto (avviso dei fratelli);
--  - un livello sbagliato: Chiara ha 7 anni e il corso è per i 5 anni;
--  - uno scavalcamento: Sofia ha la bozza sul turno che aveva chiesto anche Emma, che la precede e resta senza posto;
--  - una riconferma da proporre e una accettata, tutte e due senza turno.
-- Persone inventate. Idempotente: se la campagna ha già una bozza o posti propri non fa niente. Date relative a current_date.
do $$
declare
    camp    constant uuid := '00000000-0000-0000-0000-000000000a01';
    corso_a constant uuid := '00000000-0000-0000-0000-000000000614';
    marco   constant uuid := '00000000-0000-0000-0000-0000000f2001';
    emma    constant uuid := '00000000-0000-0000-0000-0000000f2002';
    sofia   constant uuid := '00000000-0000-0000-0000-0000000f2004';
    gaia    constant uuid := '00000000-0000-0000-0000-0000000f3001';
    chiara  constant uuid := '00000000-0000-0000-0000-0000000f3002';
    nora    constant uuid := '00000000-0000-0000-0000-0000000f3003';
    ivo     constant uuid := '00000000-0000-0000-0000-0000000f3004';
    segr    uuid;
    pref    text;
    f1      uuid;
    f2      uuid;
    pieno   uuid;
    pieno_posti int;
    pieno_iscritti int;
    secondo uuid;
    primo   uuid;
    r       record;
    rid     uuid;
    pid     uuid;
begin
    if not exists (select 1 from campagna where id = camp)
       or exists (select 1 from campagna_turno where campagna_id = camp)
       or exists (select 1 from proposta p join richiesta q on q.id = p.richiesta_id where q.campagna_id = camp and p.stato = 'BOZZA')
       or not exists (select 1 from persona where id in (marco, emma, sofia)) then
        return;
    end if;
    select persona_id into segr from account where lower(email) = 'segreteria@demo.leone';
    select prefisso into pref from campagna where id = camp;

    -- i posti dei turni del corso (le iscrizioni della demo cambiano da una installazione all'altra): iscritti oggi e proposte che occupano
    create temporary table turni_f3 on commit drop as
    select l.id, l.giorno_settimana, l.inizio, l.posti,
           (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date)) as iscritti,
           (select count(*) from proposta_turno pt join proposta p on p.id = pt.proposta_id
            where pt.lezione_id = l.id and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA')) as proposte
    from lezione l where l.corso_id = corso_a and l.posti is not null and (l.valida_al is null or l.valida_al >= current_date);

    -- il turno pieno per la campagna: senza proposte, con due posti in più degli iscritti; il limite è il numero degli iscritti,
    -- quindi nessuno è in soprannumero e restano due posti tenuti per i passaggi
    select id, posti, iscritti into pieno, pieno_posti, pieno_iscritti from turni_f3
    where proposte = 0 and posti - iscritti = 2 order by giorno_settimana desc, inizio desc limit 1;
    -- f1 ha due posti liberi (Marco e Gaia), f2 ne ha uno (Chiara)
    select id into f1 from turni_f3 where id is distinct from pieno and posti - iscritti - proposte >= 2 order by giorno_settimana, inizio limit 1;
    select id into f2 from turni_f3 where id is distinct from pieno and id is distinct from f1 and posti - iscritti - proposte >= 1 order by giorno_settimana, inizio limit 1;
    if pieno is null or f1 is null or f2 is null then
        return;
    end if;
    insert into campagna_turno (campagna_id, lezione_id, posti, cambiato_da, cambiato_il)
    values (camp, pieno, pieno_iscritti, segr, now() - interval '2 hours');

    insert into persona (id, nome, cognome, data_nascita) values
        (gaia,   'Gaia',   'Immaginaria', (current_date - interval '5 years 4 months')::date),
        (chiara, 'Chiara', 'Sbagliata',   (current_date - interval '7 years 3 months')::date),
        (nora,   'Nora',   'Provvista',   (current_date - interval '5 years 6 months')::date),
        (ivo,    'Ivo',    'Confermato',  (current_date - interval '5 years 8 months')::date)
    on conflict do nothing;

    -- Marco ha indicato anche un terzo orario (f1) e Sofia anche il secondo turno di Emma
    select rp.lezione_id into primo from richiesta q join richiesta_preferenza rp on rp.richiesta_id = q.id and rp.posizione = 0
    where q.campagna_id = camp and q.persona_id = emma and q.tipo = 'NUOVA' limit 1;
    select rp.lezione_id into secondo from richiesta q join richiesta_preferenza rp on rp.richiesta_id = q.id and rp.posizione = 1
    where q.campagna_id = camp and q.persona_id = emma and q.tipo = 'NUOVA' limit 1;
    insert into richiesta_preferenza (richiesta_id, posizione, lezione_id)
    select q.id, 2, f1 from richiesta q where q.campagna_id = camp and q.persona_id = marco and q.tipo = 'NUOVA' and q.stato = 'IN_GRADUATORIA'
      and not exists (select 1 from richiesta_preferenza x where x.richiesta_id = q.id and (x.posizione = 2 or x.lezione_id = f1));
    insert into richiesta_preferenza (richiesta_id, posizione, lezione_id)
    select q.id, 1, secondo from richiesta q where q.campagna_id = camp and q.persona_id = sofia and q.tipo = 'NUOVA' and q.stato = 'IN_GRADUATORIA' and secondo is not null
      and not exists (select 1 from richiesta_preferenza x where x.richiesta_id = q.id and (x.posizione = 1 or x.lezione_id = secondo));

    -- due richieste nuove: Gaia (due volte a settimana) e Chiara (età fuori dal corso)
    rid := gen_random_uuid();
    insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, codice, arrivata_il, canale, tardiva, creata_il, creata_da)
    values (rid, camp, 'NUOVA', 'IN_GRADUATORIA', gaia, corso_a, 2, false, false, pref || '-Q4LB7S', now() - interval '5 hours', 'SPORTELLO', false, now() - interval '5 hours', segr);
    insert into richiesta_preferenza (richiesta_id, posizione, lezione_id) values (rid, 0, f1), (rid, 1, f2);
    insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
    values (rid, 'RICHIESTA', now() - interval '5 hours', segr, current_date, 'SPORTELLO', true);
    pid := gen_random_uuid();
    insert into proposta (id, richiesta_id, numero, tipo, stato, creata_il, creata_da) values (pid, rid, 1, 'NUOVA', 'BOZZA', now() - interval '3 hours', segr);
    insert into proposta_turno (proposta_id, lezione_id) values (pid, f1);

    rid := gen_random_uuid();
    insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, codice, arrivata_il, canale, tardiva, creata_il, creata_da)
    values (rid, camp, 'NUOVA', 'IN_GRADUATORIA', chiara, corso_a, 1, false, false, pref || '-V8DN3K', now() - interval '4 hours', 'TELEFONO', false, now() - interval '4 hours', segr);
    insert into richiesta_preferenza (richiesta_id, posizione, lezione_id) values (rid, 0, f2);
    insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
    values (rid, 'RICHIESTA', now() - interval '4 hours', segr, current_date, 'TELEFONO', true);
    pid := gen_random_uuid();
    insert into proposta (id, richiesta_id, numero, tipo, stato, creata_il, creata_da) values (pid, rid, 1, 'NUOVA', 'BOZZA', now() - interval '3 hours', segr);
    insert into proposta_turno (proposta_id, lezione_id) values (pid, f2);

    -- le bozze di Marco (turno f1, orario diverso da quello del fratello) e di Sofia (secondo turno chiesto anche da Emma)
    for rid in select q.id from richiesta q where q.campagna_id = camp and q.persona_id = marco and q.tipo = 'NUOVA' and q.stato = 'IN_GRADUATORIA' loop
        pid := gen_random_uuid();
        insert into proposta (id, richiesta_id, numero, tipo, stato, creata_il, creata_da) values (pid, rid, 1, 'NUOVA', 'BOZZA', now() - interval '3 hours', segr);
        insert into proposta_turno (proposta_id, lezione_id) values (pid, f1);
    end loop;
    if secondo is not null and (
        select l.posti - (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date))
               - (select count(*) from proposta_turno pt join proposta p on p.id = pt.proposta_id where pt.lezione_id = l.id and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA'))
        from lezione l where l.id = secondo) >= 1 then
        for rid in select q.id from richiesta q where q.campagna_id = camp and q.persona_id = sofia and q.tipo = 'NUOVA' and q.stato = 'IN_GRADUATORIA' loop
            pid := gen_random_uuid();
            insert into proposta (id, richiesta_id, numero, tipo, stato, creata_il, creata_da) values (pid, rid, 1, 'NUOVA', 'BOZZA', now() - interval '2 hours', segr);
            insert into proposta_turno (proposta_id, lezione_id) values (pid, secondo);
        end loop;
    end if;

    -- altre tre richieste nuove, ancora senza turno, sul turno più chiesto (Emma ha messo quello pieno al primo posto)
    insert into persona (id, nome, cognome, data_nascita) values
        ('00000000-0000-0000-0000-0000000f3005', 'Elio', 'Fantasia', (current_date - interval '5 years 1 months')::date),
        ('00000000-0000-0000-0000-0000000f3006', 'Ada',  'Finzione', (current_date - interval '5 years 3 months')::date),
        ('00000000-0000-0000-0000-0000000f3007', 'Teo',  'Racconto', (current_date - interval '5 years 10 months')::date)
    on conflict do nothing;
    for r in
        select * from (values (1, '00000000-0000-0000-0000-0000000f3005'::uuid, 'H3KP9T', 3), (2, '00000000-0000-0000-0000-0000000f3006'::uuid, 'J6WM2A', 2),
                              (3, '00000000-0000-0000-0000-0000000f3007'::uuid, 'L8RC5Y', 1)) v(n, persona, suffisso, ore)
    loop
        rid := gen_random_uuid();
        insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, codice, arrivata_il, canale, tardiva, creata_il, creata_da)
        values (rid, camp, 'NUOVA', 'IN_GRADUATORIA', r.persona, corso_a, 1, r.n = 3, false, pref || '-' || r.suffisso, now() - make_interval(hours => r.ore), 'SPORTELLO', false,
                now() - make_interval(hours => r.ore), segr);
        if r.n < 3 then
            insert into richiesta_preferenza (richiesta_id, posizione, lezione_id) values (rid, 0, primo);
        end if;
        insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
        values (rid, 'RICHIESTA', now() - make_interval(hours => r.ore), segr, current_date, 'SPORTELLO', true);
    end loop;

    -- due riconferme senza turno: Nora è da proporre (e vorrebbe f2), Ivo ha accettato un posto nel livello
    rid := gen_random_uuid();
    insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, arrivata_il, tardiva, creata_il, creata_da)
    values (rid, camp, 'RICONFERMA', 'DA_PROPORRE', nora, corso_a, 1, false, false, now() - interval '6 days', false, now() - interval '6 days', segr);
    insert into richiesta_preferenza (richiesta_id, posizione, lezione_id) values (rid, 0, f2);

    rid := gen_random_uuid();
    insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, arrivata_il, tardiva, creata_il, creata_da)
    values (rid, camp, 'RICONFERMA', 'ACCETTATA', ivo, corso_a, 1, false, false, now() - interval '6 days', false, now() - interval '6 days', segr);
    pid := gen_random_uuid();
    insert into proposta (id, richiesta_id, numero, tipo, stato, inviata_il, scade_il, creata_il, creata_da)
    values (pid, rid, 1, 'RICONFERMA', 'ACCETTATA', now() - interval '3 days', current_date + 4, now() - interval '3 days', segr);
end $$;
