-- Dispositivi registrati della società e scheda essenziale Livello 2 (ADR 0003, ADR 0036).

create table dispositivo_registrato (
    id                      uuid primary key default gen_random_uuid(),
    nome                    varchar(120) not null,
    postazione              varchar(160),
    impianto_id             uuid references impianto (id),
    stato                   varchar(16) not null check (stato in ('IN_ATTESA', 'ATTIVO', 'REVOCATO')),
    codice_abbinamento_hash varchar(64),
    codice_scade_il         timestamptz,
    token_hash              varchar(64) unique,
    creato_il               timestamptz not null default now(),
    creato_da               uuid references persona (id),
    abbinato_il             timestamptz,
    ultimo_uso_il           timestamptz,
    revocato_il             timestamptz,
    revocato_da             uuid references persona (id),
    motivo_revoca           varchar(250)
);

create index dispositivo_registrato_stato on dispositivo_registrato (stato, nome);

create table impostazioni_sicurezza (
    id                                   integer primary key default 1 check (id = 1),
    richiedi_dispositivo_scheda_completa boolean not null default false,
    durata_codice_ore                    integer not null default 1 check (durata_codice_ore between 1 and 24)
);

insert into impostazioni_sicurezza (id, richiedi_dispositivo_scheda_completa, durata_codice_ore)
values (1, false, 1)
on conflict (id) do nothing;

-- Traccia del dispositivo e del livello nelle consultazioni delle schede cliente (ADR 0030: copia del nome nello storico).
alter table consultazione_scheda
    add column dispositivo_id   uuid,
    add column dispositivo_nome varchar(120),
    add column livello          varchar(16) not null default 'COMPLETA' check (livello in ('ESSENZIALE', 'COMPLETA'));

create index consultazione_istante on consultazione_scheda (istante desc);
create index consultazione_dispositivo on consultazione_scheda (dispositivo_id, istante desc);

-- Nuovo permesso CLIENTI_ESSENZIALE per lo staff abilitato al Livello 2 su dispositivo registrato.
-- DISPOSITIVI resta implicito su ADMIN (tutti i poteri).
insert into ruolo_permesso (ruolo, permesso)
values ('COORDINATORE', 'CLIENTI_ESSENZIALE'),
       ('SEGRETERIA', 'CLIENTI_ESSENZIALE'),
       ('STAFF', 'CLIENTI_ESSENZIALE')
on conflict do nothing;
