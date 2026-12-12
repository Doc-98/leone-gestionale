-- Campagne di iscrizione, fase 3 (ADR 0026, §7b): i posti della campagna in un turno.
-- Il limite che la campagna usa per quel turno (conta tutti gli occupati); i posti del turno meno questo limite sono i «tenuti
-- per i passaggi». Nessuna riga = la campagna usa i posti del turno. Si cambia con «Campagne», in bozza o aperta.
--
-- L'indice unico «una proposta che occupa per richiesta» (bozza, aperta o accettata) esiste già dalla V48 (proposta_che_occupa):
-- non se ne crea un secondo.
create table campagna_turno (
    campagna_id uuid        not null references campagna (id) on delete cascade,
    lezione_id  uuid        not null references lezione (id) on delete cascade,
    posti       int         not null check (posti >= 0),
    cambiato_da uuid        references persona (id),
    cambiato_il timestamptz not null,
    primary key (campagna_id, lezione_id)
);
create index campagna_turno_lezione on campagna_turno (lezione_id);
