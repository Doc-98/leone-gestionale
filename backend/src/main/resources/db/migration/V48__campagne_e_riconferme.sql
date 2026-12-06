-- Campagne di iscrizione (ADR 0026, fase 1): impostazioni della società, campagne con i loro corsi, richieste di riconferma
-- con i turni preferiti e lo storico, proposte con i turni offerti. Le richieste nuove, la graduatoria e il codice di
-- domanda arrivano nelle fasi dopo: le colonne ci sono già, vuote.

-- ── Impostazioni della società (una riga sola) ──────────────────────────────
create table impostazioni_campagne (
    id                      smallint primary key check (id = 1),
    durata_riconferma       int not null check (durata_riconferma between 1 and 60),
    durata_nuova            int not null check (durata_nuova between 1 and 60),
    durata_scorrimento      int not null check (durata_scorrimento between 1 and 60),
    scadenza_automatica     boolean not null,
    rifiuto_turno           varchar(10) not null check (rifiuto_turno in ('RESTA', 'ESCE')),
    fratelli_stesso_turno   boolean not null,
    prefisso                varchar(8) not null check (prefisso ~ '^[A-Z0-9]{1,8}$'),
    riconferma_oggetto      varchar(200) not null check (char_length(btrim(riconferma_oggetto)) > 0),
    riconferma_testo        text not null check (char_length(btrim(riconferma_testo)) > 0),
    proposta_oggetto        varchar(200) not null check (char_length(btrim(proposta_oggetto)) > 0),
    proposta_testo          text not null check (char_length(btrim(proposta_testo)) > 0),
    scorrimento_oggetto     varchar(200) not null check (char_length(btrim(scorrimento_oggetto)) > 0),
    scorrimento_testo       text not null check (char_length(btrim(scorrimento_testo)) > 0),
    scadenza_oggetto        varchar(200) not null check (char_length(btrim(scadenza_oggetto)) > 0),
    scadenza_testo          text not null check (char_length(btrim(scadenza_testo)) > 0)
);

-- I valori di base dell'ADR (sezione 13) e i testi di partenza, con i segnaposto {nome} {corso} {turno} {scadenza} {societa}.
insert into impostazioni_campagne values (1, 7, 3, 2, true, 'RESTA', true, 'ISC',
    'Riconferma del posto nel corso {corso}',
    E'Buongiorno,\n\nper {nome} abbiamo tenuto il posto nel corso {corso} ({turno}).\nPer confermarlo risponda entro il {scadenza}: può passare in segreteria, telefonare o rispondere a questa email.\nDopo quella data il posto verrà offerto a chi è in attesa.\n\nA presto,\n{societa}',
    'Un posto per {nome} nel corso {corso}',
    E'Buongiorno,\n\nabbiamo un posto per {nome} nel corso {corso} ({turno}).\nPer accettarlo risponda entro il {scadenza}: può passare in segreteria, telefonare o rispondere a questa email.\nDopo quella data il posto verrà offerto a chi è in attesa.\n\nA presto,\n{societa}',
    'Si è liberato un posto per {nome} nel corso {corso}',
    E'Buongiorno,\n\nsi è liberato un posto per {nome} nel corso {corso} ({turno}).\nPer accettarlo risponda entro il {scadenza}: i posti liberi vanno a chi risponde per primo.\n\nA presto,\n{societa}',
    'Il posto per {nome} nel corso {corso} è scaduto',
    E'Buongiorno,\n\nnon abbiamo ricevuto risposta per il posto di {nome} nel corso {corso} ({turno}) e il {scadenza} è passato: il posto è stato liberato.\nSe vuole ancora iscriversi ci scriva o passi in segreteria: guardiamo se c''è ancora posto.\n\nA presto,\n{societa}');

-- I criteri della graduatoria di partenza: categorie in ordine. «Ordine di arrivo» chiude sempre l'elenco e non si scrive.
create table criterio_predefinito (
    id          uuid primary key default gen_random_uuid(),
    posizione   int not null unique check (posizione >= 1),
    tipo        varchar(12) not null check (tipo in ('FREQUENTAVA', 'FRATELLO', 'GRUPPO')),
    gruppo_id   uuid references gruppo_clienti (id) on delete set null,
    gruppo_nome varchar(80),
    -- un gruppo eliminato lascia la copia del nome (ADR 0030) e non dà più precedenza a nessuno
    check ((tipo = 'GRUPPO' and (gruppo_id is not null or gruppo_nome is not null)) or (tipo <> 'GRUPPO' and gruppo_id is null and gruppo_nome is null))
);
create unique index criterio_predefinito_tipo_unico on criterio_predefinito (tipo) where tipo <> 'GRUPPO';
create unique index criterio_predefinito_gruppo_unico on criterio_predefinito (gruppo_id) where gruppo_id is not null;

-- ── Campagne ────────────────────────────────────────────────────────────────
create table campagna (
    id                      uuid primary key default gen_random_uuid(),
    nome                    varchar(80) not null check (char_length(btrim(nome)) > 0),
    impianto_id             uuid not null references impianto (id) on delete restrict,
    stagione_id             uuid not null references stagione (id) on delete restrict,
    periodo_id              uuid references periodo (id) on delete restrict,
    stato                   varchar(8) not null check (stato in ('BOZZA', 'APERTA', 'CHIUSA')),
    data_riferimento        date not null,
    durata_riconferma       int not null check (durata_riconferma between 1 and 60),
    durata_nuova            int not null check (durata_nuova between 1 and 60),
    durata_scorrimento      int not null check (durata_scorrimento between 1 and 60),
    scadenza_automatica     boolean not null,
    rifiuto_turno           varchar(10) not null check (rifiuto_turno in ('RESTA', 'ESCE')),
    fratelli_stesso_turno   boolean not null,
    prefisso                varchar(8) not null check (prefisso ~ '^[A-Z0-9]{1,8}$'),
    raccolta_dal            date,
    chiusura_precedenze     date,
    creata_il               timestamptz not null,
    creata_da               uuid references persona (id),
    aperta_il               timestamptz,
    aperta_da               uuid references persona (id),
    chiusa_il               timestamptz,
    chiusa_da               uuid references persona (id)
);
create index campagna_stagione on campagna (stagione_id);
create index campagna_impianto on campagna (impianto_id, stato);
create index campagna_periodo on campagna (periodo_id) where periodo_id is not null;

create table campagna_corso (
    campagna_id uuid not null references campagna (id) on delete cascade,
    corso_id    uuid not null references corso (id) on delete restrict,
    primary key (campagna_id, corso_id)
);
create index campagna_corso_corso on campagna_corso (corso_id);

-- I criteri della campagna: una copia di quelli della società alla creazione (in fase 1 non si cambiano).
create table criterio_graduatoria (
    id          uuid primary key default gen_random_uuid(),
    campagna_id uuid not null references campagna (id) on delete cascade,
    posizione   int not null check (posizione >= 1),
    tipo        varchar(12) not null check (tipo in ('FREQUENTAVA', 'FRATELLO', 'GRUPPO')),
    gruppo_id   uuid references gruppo_clienti (id) on delete set null,
    gruppo_nome varchar(80),
    unique (campagna_id, posizione),
    check ((tipo = 'GRUPPO' and (gruppo_id is not null or gruppo_nome is not null)) or (tipo <> 'GRUPPO' and gruppo_id is null and gruppo_nome is null))
);

-- ── Richieste, proposte, storico ────────────────────────────────────────────
create table richiesta (
    id                         uuid primary key default gen_random_uuid(),
    campagna_id                uuid not null references campagna (id) on delete cascade,
    tipo                       varchar(10) not null check (tipo in ('RICONFERMA', 'NUOVA')),
    stato                      varchar(14) not null check (stato in ('DA_PROPORRE', 'IN_GRADUATORIA', 'PROPOSTA', 'ACCETTATA', 'ISCRITTA',
                                                                      'SCADUTA', 'RINUNCIATA', 'IN_ATTESA', 'CHIUSA', 'ANNULLATA')),
    persona_id                 uuid not null references persona (id) on delete restrict,
    richiedente_id             uuid references persona (id) on delete restrict,
    corso_id                   uuid not null references corso (id) on delete restrict,
    volte                      int not null default 1 check (volte between 1 and 7),
    qualsiasi_turno            boolean not null default false,
    stesso_turno               boolean not null default false,
    -- il codice di domanda è delle richieste nuove (fase 2): le riconferme non ne hanno uno
    codice                     varchar(20) unique,
    arrivata_il                timestamptz not null,
    canale                     varchar(10) check (canale in ('SPORTELLO', 'TELEFONO', 'EMAIL', 'MODULO', 'APP')),
    nota                       varchar(300),
    tardiva                    boolean not null default false,
    da_corso_id                uuid references corso (id) on delete restrict,
    esito_usato                varchar(10) check (esito_usato in ('PASSA', 'CONTINUA')),
    iscrizione_provenienza_id  uuid references iscrizione (id) on delete set null,
    iscrizione_id              uuid references iscrizione (id) on delete set null,
    abbonamento_id             uuid references abbonamento (id) on delete set null,
    aspetta_fino_al            date,
    motivo_annullo             varchar(300),
    creata_il                  timestamptz not null,
    creata_da                  uuid references persona (id)
);
create index richiesta_campagna_stato on richiesta (campagna_id, stato);
create index richiesta_persona on richiesta (persona_id);
create index richiesta_corso on richiesta (corso_id);
-- Una persona ha una sola riconferma non annullata in una campagna (anche rinunciata o scaduta: si ripristina, non se ne fa un'altra).
create unique index richiesta_riconferma_unica on richiesta (campagna_id, persona_id) where tipo = 'RICONFERMA' and stato <> 'ANNULLATA';

-- I turni preferiti, in ordine (posizione da 0).
create table richiesta_preferenza (
    richiesta_id uuid not null references richiesta (id) on delete cascade,
    posizione    int not null check (posizione >= 0),
    lezione_id   uuid not null references lezione (id) on delete restrict,
    primary key (richiesta_id, posizione),
    unique (richiesta_id, lezione_id)
);
create index richiesta_preferenza_lezione on richiesta_preferenza (lezione_id);

-- Ogni passaggio di stato e ogni avviso: chi, quando, il giorno in cui la famiglia ha risposto, il canale, «per conto della
-- famiglia». registrato_da vuoto = fatto dal gestionale (la scadenza automatica, che non agisce a nome di nessuno).
create table richiesta_evento (
    id            uuid primary key default gen_random_uuid(),
    numero        bigint generated always as identity,
    richiesta_id  uuid not null references richiesta (id) on delete cascade,
    tipo          varchar(14) not null check (tipo in ('PREPARATA', 'CORSO_CAMBIATO', 'INVIATA', 'AVVISATA', 'CONFERMA', 'RINUNCIA',
                                                       'ISCRITTA', 'SCADUTA', 'RIPRISTINATA', 'NOTA', 'ANNULLATA')),
    registrato_il timestamptz not null,
    registrato_da uuid references persona (id),
    giorno        date,
    canale        varchar(10) check (canale in ('SPORTELLO', 'TELEFONO', 'EMAIL', 'MODULO', 'APP')),
    nota          varchar(300),
    per_conto     boolean not null default false
);
create index richiesta_evento_richiesta on richiesta_evento (richiesta_id, registrato_il, numero);

create table proposta (
    id            uuid primary key default gen_random_uuid(),
    richiesta_id  uuid not null references richiesta (id) on delete cascade,
    numero        int not null check (numero >= 1),
    tipo          varchar(12) not null check (tipo in ('RICONFERMA', 'NUOVA', 'SCORRIMENTO')),
    stato         varchar(10) not null check (stato in ('BOZZA', 'APERTA', 'ACCETTATA', 'RIFIUTATA', 'SCADUTA', 'RITIRATA')),
    inviata_il    timestamptz,
    scade_il      date,
    avvisata_il   timestamptz,
    avvisata_come varchar(10) check (avvisata_come in ('EMAIL', 'A_VOCE')),
    creata_il     timestamptz not null,
    creata_da     uuid references persona (id),
    unique (richiesta_id, numero)
);
-- Bozze, proposte aperte o accettate occupano il posto: ce n'è al più una per richiesta.
create unique index proposta_che_occupa on proposta (richiesta_id) where stato in ('BOZZA', 'APERTA', 'ACCETTATA');
create index proposta_scadenza on proposta (stato, scade_il) where stato = 'APERTA';

create table proposta_turno (
    proposta_id uuid not null references proposta (id) on delete cascade,
    lezione_id  uuid not null references lezione (id) on delete restrict,
    primary key (proposta_id, lezione_id)
);
create index proposta_turno_lezione on proposta_turno (lezione_id);

-- ── Permesso «Campagne» ─────────────────────────────────────────────────────
-- Per impianto, come «Iscrizioni»; di partenza ai coordinatori e alla segreteria. L'admin ha già tutti i poteri.
insert into ruolo_permesso (ruolo, permesso) values ('COORDINATORE', 'CAMPAGNE'), ('SEGRETERIA', 'CAMPAGNE')
on conflict do nothing;
