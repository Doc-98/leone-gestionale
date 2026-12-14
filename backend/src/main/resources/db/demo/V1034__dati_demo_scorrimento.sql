-- Campagne di iscrizione, fase 4 (scorrimento, lista d'attesa, rinuncia con recesso): nella campagna «Piscina · 1° periodo» il corso
-- «Stella Marina» ha da mostrare:
--  - una coda per lo scorrimento con due persone in graduatoria: Rita, che aveva scelto solo il turno pieno (testo «turno non scelto»),
--    e Sergio, già saltato una volta (sta in fondo, con il segno);
--  - una proposta di scorrimento aperta che scade oggi (Viola);
--  - una persona in lista d'attesa con la voce collegata alla domanda, il codice e «fino al» (Bruna);
--  - un'iscritta con abbonamento e un pagamento (Alba, sul corso «Delfino Verde»), per provare la rinuncia con recesso.
-- Persone inventate. Idempotente: se Rita esiste già non fa niente. Date relative a current_date.
do $$
declare
    camp    constant uuid := '00000000-0000-0000-0000-000000000a01';
    corso_a constant uuid := '00000000-0000-0000-0000-000000000614';
    corso_v constant uuid := '00000000-0000-0000-0000-000000000616';
    rita    constant uuid := '00000000-0000-0000-0000-0000000f4001';
    sergio  constant uuid := '00000000-0000-0000-0000-0000000f4002';
    viola   constant uuid := '00000000-0000-0000-0000-0000000f4003';
    bruna   constant uuid := '00000000-0000-0000-0000-0000000f4004';
    alba    constant uuid := '00000000-0000-0000-0000-0000000f4005';
    segr    uuid;
    pref    text;
    pieno   uuid;
    libero  uuid;
    libero2 uuid;
    turno_v uuid;
    offerta uuid;
    inizio  date;
    rid     uuid;
    pid     uuid;
    abb     uuid;
    add_id  uuid;
    pag     uuid;
    metodo  uuid;
    isc     uuid;
    cod     text;
begin
    if not exists (select 1 from campagna where id = camp and stato = 'APERTA')
       or exists (select 1 from persona where id = rita)
       or not exists (select 1 from campagna_turno where campagna_id = camp) then
        return;
    end if;
    select persona_id into segr from account where lower(email) = 'segreteria@demo.leone';
    select prefisso into pref from campagna where id = camp;
    select s.dal into inizio from stagione s join campagna c on c.stagione_id = s.id where c.id = camp;

    -- il turno pieno per la campagna (V1033) e un turno del corso con un posto libero senza proposte
    select lezione_id into pieno from campagna_turno where campagna_id = camp limit 1;
    select l.id into libero from lezione l
    where l.corso_id = corso_a and l.posti is not null and l.id <> pieno and (l.valida_al is null or l.valida_al >= current_date)
      and l.posti - (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date))
                  - (select count(*) from proposta_turno pt join proposta p on p.id = pt.proposta_id
                     where pt.lezione_id = l.id and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA')) >= 1
    order by l.giorno_settimana, l.inizio limit 1;
    -- un secondo turno con un posto libero, per la proposta aperta di Viola
    select l.id into libero2 from lezione l
    where l.corso_id = corso_a and l.posti is not null and l.id not in (pieno, libero) and (l.valida_al is null or l.valida_al >= current_date)
      and l.posti - (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date))
                  - (select count(*) from proposta_turno pt join proposta p on p.id = pt.proposta_id
                     where pt.lezione_id = l.id and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA')) >= 1
    order by l.giorno_settimana desc, l.inizio desc limit 1;
    select l.id into turno_v from lezione l
    where l.corso_id = corso_v and l.posti is not null and (l.valida_al is null or l.valida_al >= current_date)
      and l.posti - (select count(*) from iscrizione i where i.lezione_id = l.id and (i.al is null or i.al >= current_date)) >= 1
    order by l.giorno_settimana, l.inizio limit 1;
    select oc.offerta_id into offerta from offerta_corso oc join offerta o on o.id = oc.offerta_id
    join campagna c on c.stagione_id = o.stagione_id where c.id = camp and oc.corso_id = corso_v limit 1;
    select id into metodo from metodo_pagamento where contanti and attivo limit 1;
    if pieno is null or libero is null or libero2 is null or turno_v is null or offerta is null or metodo is null then
        return;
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
    values (abb, alba, 'CORSO', corso_v, 1, inizio, (select s.al from stagione s join campagna c on c.stagione_id = s.id where c.id = camp), 500, 500, offerta, segr, now() - interval '3 days');
    insert into iscrizione (id, lezione_id, persona_id, dal, creata_il) values (isc, turno_v, alba, inizio, now() - interval '3 days');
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
