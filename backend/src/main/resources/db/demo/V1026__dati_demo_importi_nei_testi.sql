-- Dati demo: gli importi nei testi, nel formato di oggi (stessa riscrittura della V40).
-- Il dato demo della V1018 («Ricarica di 5.00 €») viene dopo la V40 su un database nuovo: qui lo si porta a «5 €».
-- Su un database già corretto non cambia niente.

-- Funzione di appoggio (vive solo in questa sessione): lo stesso formato di Importi.testo, per un importo scritto
-- all'inglese («5.00», «1175.6», «1000»): tondo senza decimali, altrimenti due; migliaia col punto; spazio non divisibile
-- prima di «€».
create or replace function pg_temp.importo_it(t text) returns text language sql immutable as $$
    select regexp_replace(trunc(r)::bigint::text, '(\d)(?=(\d{3})+$)', '\1.', 'g')
           || case when r = trunc(r) then '' else ',' || lpad(round((r - trunc(r)) * 100)::int::text, 2, '0') end
           || chr(160) || '€'
    from (select round(t::numeric, 2) as r) x
$$;

-- Borsellino: «Ricarica di 1175.6 €» e «Ricarica di 5.00 € scritta sul braccialetto». Il vecchio testo ha lo spazio
-- normale prima di «€»: quello nuovo ha lo spazio non divisibile, quindi la riga già corretta non corrisponde più.
update movimento_borsellino
set descrizione = 'Ricarica di '
    || pg_temp.importo_it((regexp_match(descrizione, '^Ricarica di (\d+(?:\.\d+)?) €( scritta sul braccialetto)?$'))[1])
    || coalesce((regexp_match(descrizione, '^Ricarica di (\d+(?:\.\d+)?) €( scritta sul braccialetto)?$'))[2], '')
where descrizione ~ '^Ricarica di (\d+(?:\.\d+)?) €( scritta sul braccialetto)?$';

-- Rimborso per recesso: stessa descrizione sul movimento del borsellino e sull'addebito da restituire in denaro.
update movimento_borsellino
set descrizione = 'Rimborso per recesso (' || (regexp_match(descrizione, '^Rimborso per recesso \((\d+)% di (\d+(?:\.\d+)?) €\)$'))[1]
    || '% di ' || pg_temp.importo_it((regexp_match(descrizione, '^Rimborso per recesso \((\d+)% di (\d+(?:\.\d+)?) €\)$'))[2]) || ')'
where descrizione ~ '^Rimborso per recesso \((\d+)% di (\d+(?:\.\d+)?) €\)$';

update addebito
set descrizione = 'Rimborso per recesso (' || (regexp_match(descrizione, '^Rimborso per recesso \((\d+)% di (\d+(?:\.\d+)?) €\)$'))[1]
    || '% di ' || pg_temp.importo_it((regexp_match(descrizione, '^Rimborso per recesso \((\d+)% di (\d+(?:\.\d+)?) €\)$'))[2]) || ')'
where descrizione ~ '^Rimborso per recesso \((\d+)% di (\d+(?:\.\d+)?) €\)$';

-- Addebito pagato in parte e poi chiuso: la nota finisce con « (era 45.00 €)». Si riscrive solo quel finale (il resto
-- della nota è testo di chi l'ha scritta) e la nota resta dentro i 300 caratteri della colonna.
update addebito
set note = left((regexp_match(note, '^(.*) \(era (\d+(?:\.\d+)?) €\)$'))[1],
                300 - length(' (era ' || pg_temp.importo_it((regexp_match(note, '^(.*) \(era (\d+(?:\.\d+)?) €\)$'))[2]) || ')'))
           || ' (era ' || pg_temp.importo_it((regexp_match(note, '^(.*) \(era (\d+(?:\.\d+)?) €\)$'))[2]) || ')'
where note ~ '^(.*) \(era (\d+(?:\.\d+)?) €\)$';
