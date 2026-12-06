-- Periodi della stagione (ADR 0026, §2): una società può suddividere la stagione in periodi (es. «1° periodo» da settembre a
-- gennaio) e fare una campagna di iscrizione per periodo. Di base una stagione è un periodo solo e non ne ha nessuno.
-- Un periodo sta dentro la stagione («dentro» lo controlla il servizio) e non si accavalla con gli altri della stessa stagione.
create table periodo (
    id          uuid primary key default gen_random_uuid(),
    stagione_id uuid not null references stagione (id) on delete restrict,
    nome        varchar(60) not null check (char_length(btrim(nome)) > 0),
    dal         date not null,
    al          date not null,
    check (dal <= al)
);
create index periodo_stagione on periodo (stagione_id, dal);
-- btree_gist c'è dalla V2 (la usano già le stagioni e le iscrizioni)
alter table periodo add constraint periodo_senza_sovrapposizioni
    exclude using gist (stagione_id with =, daterange(dal, al, '[]') with &&);
