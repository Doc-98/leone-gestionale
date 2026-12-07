-- Campagne di iscrizione, fase 2 (ADR 0026, sezione 6a): richieste nuove con codice di domanda, graduatoria a categorie,
-- correzione della categoria, fotografia alla chiusura delle precedenze, rifiuto del turno e rientro tra le nuove.

alter table richiesta
    -- la correzione a mano della categoria (indice da 1) vince sul calcolo; chi, quando e perché restano nello storico
    add column categoria_manuale      int check (categoria_manuale >= 1),
    add column categoria_corretta_da  uuid references persona (id),
    add column categoria_corretta_il  timestamptz,
    add column categoria_nota         varchar(300),
    -- categoria e posizione fotografate alla chiusura delle precedenze (solo per le richieste arrivate entro quel giorno)
    add column categoria_foto         int check (categoria_foto >= 1),
    add column posizione_foto         int check (posizione_foto >= 1),
    -- «nello stesso turno di» la richiesta di un fratello
    add column stesso_turno_di        uuid references richiesta (id) on delete set null,
    -- la riconferma scaduta da cui è rientrata una richiesta nuova
    add column da_richiesta_id        uuid references richiesta (id) on delete set null;

-- Il codice di domanda è obbligatorio per le richieste nuove (le riconferme non ne hanno uno).
alter table richiesta add constraint richiesta_nuova_con_codice check (tipo <> 'NUOVA' or codice is not null);

-- Una richiesta nuova attiva per persona e campagna.
create unique index richiesta_nuova_attiva on richiesta (campagna_id, persona_id)
    where tipo = 'NUOVA' and stato not in ('ANNULLATA', 'RINUNCIATA', 'CHIUSA');
create index richiesta_da_richiesta on richiesta (da_richiesta_id) where da_richiesta_id is not null;
create index richiesta_stesso_turno_di on richiesta (stesso_turno_di) where stesso_turno_di is not null;

-- I turni che la famiglia ha rifiutato: non le si propongono più, salvo rimetterli tra le preferenze.
create table richiesta_turno_escluso (
    richiesta_id uuid not null references richiesta (id) on delete cascade,
    lezione_id   uuid not null references lezione (id) on delete restrict,
    primary key (richiesta_id, lezione_id)
);
create index richiesta_turno_escluso_lezione on richiesta_turno_escluso (lezione_id);

-- Quando le precedenze sono state fotografate (una volta sola, dal giro notturno dopo la chiusura).
alter table campagna add column precedenze_fotografate_il timestamptz;

-- Lo storico: i tipi nuovi. La nota si allarga: una correzione di categoria scrive «da 4 · … a 3 · …: » davanti alla nota.
alter table richiesta_evento drop constraint if exists richiesta_evento_tipo_check;
alter table richiesta_evento add constraint richiesta_evento_tipo_check check (tipo in (
    'PREPARATA', 'CORSO_CAMBIATO', 'INVIATA', 'AVVISATA', 'CONFERMA', 'RINUNCIA', 'ISCRITTA', 'SCADUTA', 'RIPRISTINATA', 'NOTA', 'ANNULLATA',
    'RICHIESTA', 'MODIFICATA', 'CATEGORIA', 'RIFIUTO_TURNO', 'RIENTRATA', 'RICEVUTA'));
alter table richiesta_evento alter column nota type varchar(600);
