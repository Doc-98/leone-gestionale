-- Campagne di iscrizione, fase 4 (ADR 0026, §7c): scorrimento, rinunce con recesso, acconto, liste d'attesa con «fino al»,
-- chiusura. Il brief è docs/brief/campagne-fase-4.md. Si cambia solo lo schema; le regole stanno nel codice.

-- ── Richieste: «saltata» nello scorrimento, abbonamento dell'acconto ─────────
-- saltata_il vuoto = non saltata. Si azzera a ogni passaggio di stato (lo fa il modello).
alter table richiesta add column saltata_il timestamptz;
create index richiesta_saltata on richiesta (campagna_id) where saltata_il is not null;
-- L'acconto pagato cerca la richiesta dall'abbonamento.
create index richiesta_abbonamento on richiesta (abbonamento_id) where abbonamento_id is not null;

-- ── Storico delle richieste: i tipi nuovi ───────────────────────────────────
-- RECESSO è la rinuncia dopo l'accettazione con i soldi; la rinuncia senza soldi resta RINUNCIA.
alter table richiesta_evento drop constraint if exists richiesta_evento_tipo_check;
alter table richiesta_evento add constraint richiesta_evento_tipo_check check (tipo in (
    'PREPARATA', 'CORSO_CAMBIATO', 'INVIATA', 'AVVISATA', 'CONFERMA', 'RINUNCIA', 'ISCRITTA', 'SCADUTA', 'RIPRISTINATA', 'NOTA', 'ANNULLATA',
    'RICHIESTA', 'MODIFICATA', 'CATEGORIA', 'RIFIUTO_TURNO', 'RIENTRATA', 'RICEVUTA',
    'SALTATA', 'IN_ATTESA', 'CHIUSA', 'RECESSO'));

-- ── Impostazioni della società: acconto e testo «scorrimento su un turno non scelto» ──
-- Il testo di partenza ha i segnaposto di oggi più {codice} (codice della domanda) e {motivo} (il perché del turno proposto).
alter table impostazioni_campagne
    add column acconto                    boolean not null default false,
    add column acconto_importo            numeric(8, 2) check (acconto_importo > 0),
    add column scorrimento_altro_oggetto  varchar(200),
    add column scorrimento_altro_testo    text;
update impostazioni_campagne set
    scorrimento_altro_oggetto = 'Un posto per {nome} nel corso {corso}',
    scorrimento_altro_testo = E'Buongiorno,\n\nabbiamo un posto per {nome} nel corso {corso} ({turno}).\n{motivo}\nPer accettarlo risponda entro il {scadenza}.\nCodice della domanda: {codice}.\n\nA presto,\n{societa}';
alter table impostazioni_campagne
    alter column scorrimento_altro_oggetto set not null,
    alter column scorrimento_altro_testo set not null,
    add constraint impostazioni_scorrimento_altro_oggetto_non_vuoto check (char_length(btrim(scorrimento_altro_oggetto)) > 0),
    add constraint impostazioni_scorrimento_altro_testo_non_vuoto check (char_length(btrim(scorrimento_altro_testo)) > 0),
    add constraint impostazioni_acconto_con_importo check (not acconto or acconto_importo is not null);

-- ── Campagna: l'acconto, copiato dalle impostazioni alla creazione e modificabile come le altre impostazioni ──
alter table campagna
    add column acconto         boolean not null default false,
    add column acconto_importo numeric(8, 2) check (acconto_importo > 0),
    add constraint campagna_acconto_con_importo check (not acconto or acconto_importo is not null);

-- ── Liste d'attesa: la voce può venire da una campagna ──────────────────────
-- Niente chiave esterna verso «richiesta»: il modulo pianovasca non dipende da campagne. Il codice di domanda è una copia
-- (per mostrarlo senza leggere le tabelle delle campagne); ordine_campagna è la posizione in graduatoria al momento del passaggio.
alter table attesa
    add column richiesta_id     uuid,
    add column codice_domanda   varchar(20),
    add column ordine_campagna  int check (ordine_campagna >= 1),
    add column fino_al          date;
-- Lo stato nuovo USCITA: la voce esce alla data «fino al» (lo fa il giro di mezzanotte).
alter table attesa drop constraint if exists attesa_stato_check;
alter table attesa add constraint attesa_stato_check check (stato in ('IN_ATTESA', 'ISCRITTA', 'RINUNCIA', 'USCITA'));
create index attesa_fino_al on attesa (fino_al) where stato = 'IN_ATTESA' and fino_al is not null;
create index attesa_richiesta on attesa (richiesta_id) where richiesta_id is not null;

-- ── Abbonamento: il recesso prima dell'inizio (D7) ──────────────────────────
-- L'abbonamento di chi rinuncia prima di cominciare finisce il giorno prima dell'inizio: zero giorni, mai valido al tornello.
-- Il vincolo «al >= dal» (solo quello di questa tabella, riconosciuto dalla definizione esatta) lo vietava: ora l'ultimo giorno può essere il giorno prima dell'inizio.
do $$
declare c text;
begin
    for c in select conname from pg_constraint
             where conrelid = 'abbonamento'::regclass and contype = 'c'
               and regexp_replace(pg_get_constraintdef(oid), '[()\s]', '', 'g') = 'CHECKalISNULLORal>=dal' loop
        execute format('alter table abbonamento drop constraint %I', c);
    end loop;
end $$;
alter table abbonamento add constraint abbonamento_al_dopo_inizio check (al is null or al >= dal - 1);
