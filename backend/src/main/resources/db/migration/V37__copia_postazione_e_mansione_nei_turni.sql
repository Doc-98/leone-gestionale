-- Una postazione e una mansione si eliminano sempre, anche se hanno uno storico (ADR 0030): i turni passati restano, e
-- leggono da sé quello che serve per restare gli stessi.
--
-- · Gli ID della mansione e dell'impianto si copiano in ogni turno (non cambiano mai per una postazione): servono ai
--   permessi, ai gruppi di staff (ADR 0022) e alle tariffe, anche dopo l'eliminazione. Sono riferimenti semplici, senza
--   chiave esterna.
-- · I NOMI si copiano solo all'eliminazione (come per i gruppi di clienti, V35): finché la postazione esiste il turno
--   mostra il suo nome di adesso.
-- · La postazione del turno diventa facoltativa: eliminandola il riferimento si svuota e la copia del nome resta.
-- · Le tariffe di una mansione eliminata restano nello storico: così i compensi dei mesi passati non cambiano.

alter table turno
    add column mansione_id      uuid,
    add column impianto_id      uuid,
    add column postazione_nome  varchar(120),
    add column mansione_nome    varchar(120),
    add column voce_foglio_ore  varchar(120);

-- I turni già presenti: mansione e impianto della loro postazione.
update turno t set mansione_id = p.mansione_id, impianto_id = m.impianto_id
from postazione p join mansione m on m.id = p.mansione_id
where p.id = t.postazione_id;

-- Chi inserisce senza gli id (i dati demo, che girano dopo e non si possono cambiare) li riceve da qui. Il codice
-- dell'applicazione li scrive sempre.
create function turno_riferimenti() returns trigger language plpgsql as $$
begin
    if (new.mansione_id is null or new.impianto_id is null) and new.postazione_id is not null then
        select p.mansione_id, m.impianto_id into new.mansione_id, new.impianto_id
        from postazione p join mansione m on m.id = p.mansione_id where p.id = new.postazione_id;
    end if;
    return new;
end $$;
create trigger turno_riferimenti before insert on turno
    for each row execute function turno_riferimenti();

alter table turno
    alter column mansione_id set not null,
    alter column impianto_id set not null;

-- La postazione diventa facoltativa e si svuota se viene eliminata; senza postazione il turno ha sempre la copia del nome.
alter table turno alter column postazione_id drop not null;
alter table turno drop constraint turno_postazione_id_fkey;
alter table turno add constraint turno_postazione_id_fkey
    foreign key (postazione_id) references postazione (id) on delete set null;
alter table turno add constraint turno_postazione_o_copia
    check (postazione_id is not null or postazione_nome is not null);

create index turno_mansione_data on turno (mansione_id, data);
create index turno_impianto_data on turno (impianto_id, data);

-- Le tariffe di una mansione eliminata restano (mansione_id diventa un riferimento semplice), con la copia del nome.
alter table tariffa drop constraint tariffa_mansione_id_fkey;
alter table tariffa add column mansione_nome varchar(120);
