-- Campagna «Piscina · 1° periodo»: la demo ha sempre da essere completa (griglia di assegnazione e scorrimento).
-- Perché esiste: V1033 (assegnazione) e V1034 (scorrimento) cercano nel corso «Stella Marina» un turno con due posti liberi e senza
-- proposte, più altri turni con posti liberi. Le iscrizioni e gli id delle lezioni nascono casuali (V1004, V1005, V1015) e in un
-- database su sei-otto quei turni non ci sono: i due script uscivano in silenzio e la campagna restava con le sole richieste di V1032
-- (quattro nuove senza proposta, nessuna bozza, nessun avviso, nessuno scorrimento).
-- Cosa fa: se la campagna non ha lo scenario di V1033 (nessun turno con posti propri e nessuna bozza) o quello di V1034 (manca Rita),
-- prima rende vere le condizioni regolando i posti delle lezioni del corso (mai togliendo iscrizioni), poi crea lo stesso scenario.
-- Se lo scenario c'è già (caso normale) non cambia niente. Se mancano i dati di partenza (turni, richieste di V1032, offerta, metodo di
-- pagamento) si ferma con un errore che dice cosa manca: non salta in silenzio.
-- Persone inventate. Idempotente. Date relative a current_date.
do $$
declare
    camp    constant uuid := '00000000-0000-0000-0000-000000000a01';
    corso_a constant uuid := '00000000-0000-0000-0000-000000000614';
    corso_v constant uuid := '00000000-0000-0000-0000-000000000616';
    marco   constant uuid := '00000000-0000-0000-0000-0000000f2001';
    emma    constant uuid := '00000000-0000-0000-0000-0000000f2002';
    sofia   constant uuid := '00000000-0000-0000-0000-0000000f2004';
    gaia    constant uuid := '00000000-0000-0000-0000-0000000f3001';
    chiara  constant uuid := '00000000-0000-0000-0000-0000000f3002';
    nora    constant uuid := '00000000-0000-0000-0000-0000000f3003';
    ivo     constant uuid := '00000000-0000-0000-0000-0000000f3004';
    rita    constant uuid := '00000000-0000-0000-0000-0000000f4001';
    sergio  constant uuid := '00000000-0000-0000-0000-0000000f4002';
    viola   constant uuid := '00000000-0000-0000-0000-0000000f4003';
    bruna   constant uuid := '00000000-0000-0000-0000-0000000f4004';
    alba    constant uuid := '00000000-0000-0000-0000-0000000f4005';
    segr    uuid;
    pref    text;
    stato_campagna text;
    inizio_stagione date;
    f1      uuid;
    f2      uuid;
    pieno   uuid;
    pieno_iscritti int;
    primo   uuid;
    secondo uuid;
    libero  uuid;
    libero2 uuid;
    turno_v uuid;
    offerta uuid;
    metodo  uuid;
    n       int;
    r       record;
    rid     uuid;
    pid     uuid;
    abb     uuid;
    add_id  uuid;
    pag     uuid;
    isc     uuid;
    cod     text;
begin
    select stato into stato_campagna from campagna where id = camp;
    if stato_campagna is null then
        raise notice 'V1038: la campagna demo % non c''è (database senza i dati demo delle campagne): niente da completare.', camp;
        return;
    end if;
    select persona_id into segr from account where lower(email) = 'segreteria@demo.leone';
    select prefisso into pref from campagna where id = camp;
    select s.dal into inizio_stagione from stagione s join campagna c on c.stagione_id = s.id where c.id = camp;

    -- ===== Scenario di V1033: griglia di assegnazione =====
    if not exists (select 1 from campagna_turno where campagna_id = camp)
       and not exists (select 1 from proposta p join richiesta q on q.id = p.richiesta_id where q.campagna_id = camp and p.stato = 'BOZZA') then

        if not exists (select 1 from persona where id = marco) or not exists (select 1 from persona where id = emma)
           or not exists (select 1 from persona where id = sofia) then
            raise exception 'V1038: mancano le richieste di Marco, Emma e Sofia (V1032) nella campagna demo: riparti da un database demo nuovo.';
        end if;

        -- i turni del corso: iscritti oggi e proposte che occupano un posto
        create temporary table turni_1038 on commit drop as
        select l.id, l.giorno_settimana, l.inizio, l.posti,
               (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date))::int as iscritti,
               (select count(*) from proposta_turno pt join proposta p on p.id = pt.proposta_id
                where pt.lezione_id = l.id and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA'))::int as proposte
        from lezione l where l.corso_id = corso_a and l.posti is not null and (l.valida_al is null or l.valida_al >= current_date);
        select count(*) into n from turni_1038;
        if n < 3 then
            raise exception 'V1038: il corso «Stella Marina» ha solo % turni con i posti: ne servono almeno tre. Riparti da un database demo nuovo.', n;
        end if;

        -- il primo e il secondo turno chiesti da Emma (Sofia sceglie il secondo: scavalcamento)
        select rp.lezione_id into primo from richiesta q join richiesta_preferenza rp on rp.richiesta_id = q.id and rp.posizione = 0
        where q.campagna_id = camp and q.persona_id = emma and q.tipo = 'NUOVA' limit 1;
        select rp.lezione_id into secondo from richiesta q join richiesta_preferenza rp on rp.richiesta_id = q.id and rp.posizione = 1
        where q.campagna_id = camp and q.persona_id = emma and q.tipo = 'NUOVA' limit 1;
        if primo is null or secondo is null then
            raise exception 'V1038: la richiesta di Emma non ha due turni indicati (V1032): riparti da un database demo nuovo.';
        end if;

        -- il turno pieno per la campagna: senza proposte, con due posti in più degli iscritti (si porta lì regolando i posti);
        -- il limite è il numero degli iscritti, quindi nessuno è in soprannumero e restano due posti tenuti per i passaggi
        select id, iscritti into pieno, pieno_iscritti from turni_1038
        where proposte = 0 and id is distinct from primo and id is distinct from secondo
        order by (posti - iscritti = 2) desc, giorno_settimana desc, inizio desc limit 1;
        if pieno is null then
            raise exception 'V1038: nel corso «Stella Marina» tutti i turni hanno già proposte o sono chiesti da Emma: riparti da un database demo nuovo.';
        end if;
        update lezione set posti = pieno_iscritti + 2 where id = pieno and posti is distinct from pieno_iscritti + 2;
        update turni_1038 set posti = pieno_iscritti + 2 where id = pieno;

        -- f1 ha due posti liberi (Marco e Gaia), f2 ne ha uno (Chiara): se non li hanno, si alzano i posti
        select id into f1 from turni_1038 where id <> pieno order by (posti - iscritti - proposte >= 2) desc, giorno_settimana, inizio limit 1;
        update lezione l set posti = t.iscritti + t.proposte + 2 from turni_1038 t where t.id = f1 and l.id = f1 and t.posti - t.iscritti - t.proposte < 2;
        select id into f2 from turni_1038 where id <> pieno and id <> f1 order by (posti - iscritti - proposte >= 1) desc, giorno_settimana, inizio limit 1;
        update lezione l set posti = t.iscritti + t.proposte + 1 from turni_1038 t where t.id = f2 and l.id = f2 and t.posti - t.iscritti - t.proposte < 1;

        insert into campagna_turno (campagna_id, lezione_id, posti, cambiato_da, cambiato_il)
        values (camp, pieno, pieno_iscritti, segr, now() - interval '2 hours');

        insert into persona (id, nome, cognome, data_nascita) values
            (gaia,   'Gaia',   'Immaginaria', (current_date - interval '5 years 4 months')::date),
            (chiara, 'Chiara', 'Sbagliata',   (current_date - interval '7 years 3 months')::date),
            (nora,   'Nora',   'Provvista',   (current_date - interval '5 years 6 months')::date),
            (ivo,    'Ivo',    'Confermato',  (current_date - interval '5 years 8 months')::date)
        on conflict do nothing;

        -- Marco ha indicato anche un terzo orario (f1) e Sofia anche il secondo turno di Emma
        insert into richiesta_preferenza (richiesta_id, posizione, lezione_id)
        select q.id, 2, f1 from richiesta q where q.campagna_id = camp and q.persona_id = marco and q.tipo = 'NUOVA' and q.stato = 'IN_GRADUATORIA'
          and not exists (select 1 from richiesta_preferenza x where x.richiesta_id = q.id and (x.posizione = 2 or x.lezione_id = f1));
        insert into richiesta_preferenza (richiesta_id, posizione, lezione_id)
        select q.id, 1, secondo from richiesta q where q.campagna_id = camp and q.persona_id = sofia and q.tipo = 'NUOVA' and q.stato = 'IN_GRADUATORIA'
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

        -- le bozze di Marco (turno f1, orario diverso da quello del fratello)
        for rid in select q.id from richiesta q where q.campagna_id = camp and q.persona_id = marco and q.tipo = 'NUOVA' and q.stato = 'IN_GRADUATORIA' loop
            pid := gen_random_uuid();
            insert into proposta (id, richiesta_id, numero, tipo, stato, creata_il, creata_da) values (pid, rid, 1, 'NUOVA', 'BOZZA', now() - interval '3 hours', segr);
            insert into proposta_turno (proposta_id, lezione_id) values (pid, f1);
        end loop;

        -- la bozza di Sofia sul secondo turno chiesto anche da Emma: se i posti sono finiti se ne aggiunge uno
        select (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date))
             + (select count(*) from proposta_turno pt join proposta p on p.id = pt.proposta_id where pt.lezione_id = l.id and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA'))
             + 1
        into n from lezione l where l.id = secondo;
        update lezione set posti = n where id = secondo and posti < n;
        for rid in select q.id from richiesta q where q.campagna_id = camp and q.persona_id = sofia and q.tipo = 'NUOVA' and q.stato = 'IN_GRADUATORIA' loop
            pid := gen_random_uuid();
            insert into proposta (id, richiesta_id, numero, tipo, stato, creata_il, creata_da) values (pid, rid, 1, 'NUOVA', 'BOZZA', now() - interval '2 hours', segr);
            insert into proposta_turno (proposta_id, lezione_id) values (pid, secondo);
        end loop;

        -- altre tre richieste nuove, ancora senza turno, sul turno più chiesto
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
        drop table turni_1038;
    end if;

    -- ===== Scenario di V1034: scorrimento, lista d'attesa, rinuncia con recesso =====
    if exists (select 1 from persona where id = rita) then
        return;
    end if;
    if stato_campagna <> 'APERTA' then
        raise notice 'V1038: la campagna demo non è aperta (stato %): lo scenario dello scorrimento non si crea.', stato_campagna;
        return;
    end if;
    select lezione_id into pieno from campagna_turno where campagna_id = camp limit 1;
    if pieno is null then
        raise notice 'V1038: la campagna demo ha una bozza ma nessun turno con posti propri: lo scenario dello scorrimento non si crea.';
        return;
    end if;

    -- i turni del corso, aggiornati (le bozze occupano posti)
    create temporary table turni_1038 on commit drop as
    select l.id, l.giorno_settimana, l.inizio, l.posti,
           (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date))::int as iscritti,
           (select count(*) from proposta_turno pt join proposta p on p.id = pt.proposta_id
            where pt.lezione_id = l.id and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA'))::int as proposte
    from lezione l where l.corso_id = corso_a and l.posti is not null and (l.valida_al is null or l.valida_al >= current_date);
    -- un turno del corso con un posto libero senza proposte (Sergio) e un secondo (la proposta aperta di Viola): si alzano i posti se serve
    select id into libero from turni_1038 where id <> pieno order by (posti - iscritti - proposte >= 1) desc, giorno_settimana, inizio limit 1;
    select id into libero2 from turni_1038 where id <> pieno and id is distinct from libero order by (posti - iscritti - proposte >= 1) desc, giorno_settimana desc, inizio desc limit 1;
    if libero is null or libero2 is null then
        raise exception 'V1038: il corso «Stella Marina» ha meno di tre turni con i posti: riparti da un database demo nuovo.';
    end if;
    update lezione l set posti = t.iscritti + t.proposte + 1 from turni_1038 t where t.id in (libero, libero2) and l.id = t.id and t.posti - t.iscritti - t.proposte < 1;
    drop table turni_1038;

    -- un turno di «Delfino Verde» con un posto libero per Alba
    select l.id into turno_v from lezione l
    where l.corso_id = corso_v and l.posti is not null and (l.valida_al is null or l.valida_al >= current_date)
    order by (l.posti - (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date)) >= 1) desc, l.giorno_settimana, l.inizio limit 1;
    if turno_v is null then
        raise exception 'V1038: il corso «Delfino Verde» (%) non ha turni con i posti: riparti da un database demo nuovo.', corso_v;
    end if;
    update lezione l set posti = (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date)) + 1
    where l.id = turno_v and l.posti - (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date)) < 1;

    select oc.offerta_id into offerta from offerta_corso oc join offerta o on o.id = oc.offerta_id
    join campagna c on c.stagione_id = o.stagione_id where c.id = camp and oc.corso_id = corso_v limit 1;
    if offerta is null then
        raise exception 'V1038: la stagione della campagna non ha un''offerta per il corso «Delfino Verde» (V1015): riparti da un database demo nuovo.';
    end if;
    select id into metodo from metodo_pagamento where contanti and attivo limit 1;
    if metodo is null then
        raise exception 'V1038: manca un metodo di pagamento in contanti attivo: riparti da un database demo nuovo.';
    end if;

    insert into persona (id, nome, cognome, data_nascita) values
        (rita,   'Rita',   'Pienotto',  (current_date - interval '5 years 2 months')::date),
        (sergio, 'Sergio', 'Saltato',   (current_date - interval '5 years 5 months')::date),
        (viola,  'Viola',  'Scadenza',  (current_date - interval '5 years 7 months')::date),
        (bruna,  'Bruna',  'Paziente',  (current_date - interval '5 years 9 months')::date),
        (alba,   'Alba',   'Rinunciataria', (current_date - interval '6 years 1 months')::date)
    on conflict do nothing;

    -- Rita: nuova domanda, ha scelto solo il turno pieno; Sergio: nuova domanda sul turno libero, già saltato ieri
    rid := gen_random_uuid(); cod := pref || '-R4TA1P';
    insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, codice, arrivata_il, canale, tardiva, creata_il, creata_da)
    values (rid, camp, 'NUOVA', 'IN_GRADUATORIA', rita, corso_a, 1, false, false, cod, now() - interval '30 hours', 'SPORTELLO', false, now() - interval '30 hours', segr);
    insert into richiesta_preferenza (richiesta_id, posizione, lezione_id) values (rid, 0, pieno);
    insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
    values (rid, 'RICHIESTA', now() - interval '30 hours', segr, current_date - 1, 'SPORTELLO', true);

    rid := gen_random_uuid(); cod := pref || '-S3RG9J';
    insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, codice, arrivata_il, canale, tardiva, creata_il, creata_da, saltata_il)
    values (rid, camp, 'NUOVA', 'IN_GRADUATORIA', sergio, corso_a, 1, false, false, cod, now() - interval '28 hours', 'TELEFONO', false, now() - interval '28 hours', segr, now() - interval '20 hours');
    insert into richiesta_preferenza (richiesta_id, posizione, lezione_id) values (rid, 0, libero);
    insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
    values (rid, 'RICHIESTA', now() - interval '28 hours', segr, current_date - 1, 'TELEFONO', true);
    insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, nota, per_conto)
    values (rid, 'SALTATA', now() - interval '20 hours', segr, current_date - 1, null, 'Non risponde al telefono', false);

    -- Viola: proposta di scorrimento aperta, scade oggi
    rid := gen_random_uuid(); cod := pref || '-V1OL4D';
    insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, codice, arrivata_il, canale, tardiva, creata_il, creata_da)
    values (rid, camp, 'NUOVA', 'PROPOSTA', viola, corso_a, 1, true, false, cod, now() - interval '5 days', 'SPORTELLO', false, now() - interval '5 days', segr);
    insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
    values (rid, 'RICHIESTA', now() - interval '5 days', segr, current_date - 5, 'SPORTELLO', true);
    pid := gen_random_uuid();
    insert into proposta (id, richiesta_id, numero, tipo, stato, inviata_il, scade_il, avvisata_il, avvisata_come, creata_il, creata_da)
    values (pid, rid, 1, 'SCORRIMENTO', 'APERTA', now() - interval '2 days', current_date, now() - interval '2 days', 'A_VOCE', now() - interval '2 days', segr);
    insert into proposta_turno (proposta_id, lezione_id) values (pid, libero2);
    insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
    values (rid, 'AVVISATA', now() - interval '2 days', segr, current_date - 2, 'TELEFONO', true);

    -- Bruna: in lista d'attesa sul turno pieno, voce collegata alla domanda, con il codice e «fino al»
    rid := gen_random_uuid(); cod := pref || '-B7UN5A';
    insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, codice, arrivata_il, canale, tardiva, creata_il, creata_da, aspetta_fino_al)
    values (rid, camp, 'NUOVA', 'IN_ATTESA', bruna, corso_a, 1, false, false, cod, now() - interval '4 days', 'SPORTELLO', false, now() - interval '4 days', segr, current_date + 30);
    insert into richiesta_preferenza (richiesta_id, posizione, lezione_id) values (rid, 0, pieno);
    insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
    values (rid, 'RICHIESTA', now() - interval '4 days', segr, current_date - 4, 'SPORTELLO', true);
    insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, nota, per_conto)
    values (rid, 'IN_ATTESA', now() - interval '3 days', segr, current_date - 3, null, 'Aspetta fino al ' || to_char(current_date + 30, 'DD/MM/YYYY'), false);
    insert into attesa (lezione_id, persona_id, aggiunta_il, aggiunta_da, stato, richiesta_id, codice_domanda, ordine_campagna, fino_al)
    values (pieno, bruna, now() - interval '3 days', segr, 'IN_ATTESA', rid, cod, 1, current_date + 30);

    -- Alba: iscritta dal primo giorno della stagione con l'abbonamento e un pagamento (si prova la rinuncia con recesso)
    abb := gen_random_uuid(); isc := gen_random_uuid(); add_id := gen_random_uuid(); pag := gen_random_uuid();
    insert into abbonamento (id, persona_id, tipo, corso_id, volte_a_settimana, dal, al, importo, importo_listino, offerta_id, registrato_da, registrato_il)
    values (abb, alba, 'CORSO', corso_v, 1, inizio_stagione, (select s.al from stagione s join campagna c on c.stagione_id = s.id where c.id = camp), 500, 500, offerta, segr, now() - interval '3 days');
    insert into iscrizione (id, lezione_id, persona_id, dal, creata_il) values (isc, turno_v, alba, inizio_stagione, now() - interval '3 days');
    insert into addebito (id, persona_id, descrizione, importo, scadenza, origine, riferimento_id, offerta_id, creato_da, creato_il)
    values (add_id, alba, 'Corso, 1 volta a settimana', 500, current_date + 10, 'ABBONAMENTO', abb, offerta, segr, now() - interval '3 days');
    insert into pagamento (id, pagante_id, data, importo, registrato_da, registrato_il) values (pag, alba, current_date - 3, 500, segr, now() - interval '3 days');
    insert into pagamento_addebito (pagamento_id, addebito_id, importo) values (pag, add_id, 500);
    insert into pagamento_metodo (pagamento_id, metodo_id, importo, incassato_il, incassato_da) values (pag, metodo, 500, current_date - 3, segr);
    rid := gen_random_uuid(); cod := pref || '-A9LB2X';
    insert into richiesta (id, campagna_id, tipo, stato, persona_id, corso_id, volte, qualsiasi_turno, stesso_turno, codice, arrivata_il, canale, tardiva, creata_il, creata_da, iscrizione_id, abbonamento_id)
    values (rid, camp, 'NUOVA', 'ISCRITTA', alba, corso_v, 1, true, false, cod, now() - interval '6 days', 'SPORTELLO', false, now() - interval '6 days', segr, isc, abb);
    insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
    values (rid, 'RICHIESTA', now() - interval '6 days', segr, current_date - 6, 'SPORTELLO', true);
    insert into richiesta_evento (richiesta_id, tipo, registrato_il, registrato_da, giorno, canale, per_conto)
    values (rid, 'ISCRITTA', now() - interval '3 days', segr, current_date - 3, 'SPORTELLO', false);
end $$;
