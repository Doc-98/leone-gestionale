-- Cambio operatore rapido con PIN personale e blocco per inattività sui dispositivi registrati (ADR 0040)

alter table account
    add column pin_hash varchar(100),
    add column pin_impostato_il timestamptz;

alter table impostazioni_sicurezza
    add column blocco_inattivita_minuti integer not null default 10
        check (blocco_inattivita_minuti between 0 and 60);
