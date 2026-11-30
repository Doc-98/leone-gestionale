-- Annullamenti con motivo (ADR 0031), lotto della scheda cliente: abbonamenti, tesseramenti e certificati tengono chi ha
-- annullato e la voce scelta (con la copia del testo, ADR 0030); la sospensione tiene chi l'ha annullata; il certificato
-- ha lo stato «non più valido» (sospeso o revocato dal medico), che non è un annullamento.

-- Abbonamento e tesseramento: motivo facoltativo, con il testo libero solo per «Altro». «annullo_automatico» c'è per
-- simmetria con i pagamenti: oggi un abbonamento o un tesseramento non si annulla mai a catena.
alter table abbonamento
    add column annullato_da         uuid references persona (id),
    add column motivo_id            uuid references motivo_annullamento (id) on delete set null,
    add column motivo_voce          varchar(80),
    add column motivo_annullamento  varchar(300),
    add column annullo_automatico   boolean not null default false;

alter table tesseramento
    add column annullato_da         uuid references persona (id),
    add column motivo_id            uuid references motivo_annullamento (id) on delete set null,
    add column motivo_voce          varchar(80),
    add column motivo_annullamento  varchar(300),
    add column annullo_automatico   boolean not null default false;

-- Certificato: solo la voce, mai un testo libero (potrebbe contenere dati sulla salute).
-- Stato «non più valido»: la data da cui non vale, il perché (due voci fisse, senza testo) e chi l'ha segnato e quando.
-- I tre campi dello stato sono pieni insieme o vuoti insieme. Il certificato non torna valido: serve uno nuovo.
alter table certificato_medico
    add column annullato_da             uuid references persona (id),
    add column motivo_id                uuid references motivo_annullamento (id) on delete set null,
    add column motivo_voce              varchar(80),
    add column non_valido_dal           date,
    add column non_valido_perche        varchar(10) check (non_valido_perche in ('SOSPESO', 'REVOCATO')),
    add column non_valido_segnato_da    uuid references persona (id),
    add column non_valido_segnato_il    timestamptz,
    add constraint certificato_non_valido_completo check (
        (non_valido_dal is null and non_valido_perche is null and non_valido_segnato_il is null)
        or (non_valido_dal is not null and non_valido_perche is not null and non_valido_segnato_il is not null));

alter table sospensione add column annullata_da uuid references persona (id);
