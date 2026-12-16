-- Notifiche fase 1 (ADR 0039): gli avvisi per lo staff, la campanella.
-- Nomi con «_staff» per non confondersi con condiviso.Avviso (l'eccezione 409) e con le future comunicazioni.

create table avviso_staff (
    id                   uuid primary key default gen_random_uuid(),
    tipo                 varchar(40)  not null,
    categoria            varchar(16)  not null check (categoria in ('SERVIZIO', 'PROMOZIONALE', 'URGENTE')),
    chiave               varchar(160) not null unique,
    oggetto_id           uuid,
    titolo               varchar(160) not null,
    testo                varchar(300),
    luogo                varchar(120),
    collegamento_sezione varchar(40),
    collegamento_rif     varchar(80),
    per_permesso         varchar(40),
    ambito_impianto_id   uuid,                                   -- niente chiave esterna: l'impianto è del modulo «struttura»
    per_persona_id       uuid references persona (id) on delete cascade,
    autore_persona_id    uuid,
    creato_il            timestamptz  not null default now(),
    scade_il             timestamptz,
    check ((per_permesso is null) <> (per_persona_id is null))
);
create index avviso_staff_creato on avviso_staff (creato_il desc);
create index avviso_staff_persona on avviso_staff (per_persona_id);
create index avviso_staff_tipo_oggetto on avviso_staff (tipo, oggetto_id);

create table avviso_staff_lettura (
    avviso_id  uuid not null references avviso_staff (id) on delete cascade,
    account_id uuid not null references account (id) on delete cascade,
    letto_il   timestamptz not null,
    primary key (avviso_id, account_id)
);

create table impostazione_avviso_staff (
    tipo     varchar(40) primary key,
    acceso   boolean not null default true,
    permesso varchar(40),              -- null per i tipi a persona
    giorni   integer                   -- solo TURNO_SCOPERTO, 1–14
);
insert into impostazione_avviso_staff (tipo, acceso, permesso, giorni) values
    ('RICHIESTA_DA_GESTIRE', true, 'APPROVAZIONI', null), ('RICHIESTA_PER_TE', true, null, null),
    ('RICHIESTA_DECISA', true, null, null), ('TURNO_SCOPERTO', true, 'PIANIFICAZIONE', 3),
    ('PERSONA_SOTTO_CONTROLLO', true, 'CLIENTI', null), ('CASSA_APERTA_DA_TROPPO', true, 'PAGAMENTI', null);

create table impostazioni_avvisi_staff (
    id                   integer primary key default 1 check (id = 1),
    conservazione_giorni integer not null default 90 check (conservazione_giorni between 7 and 365)
);
insert into impostazioni_avvisi_staff (id) values (1);
