-- Chi smette di coordinare l'ultima mansione di un impianto non diventa «direzione»: non vede nessuna ora dello staff
-- di quell'impianto finché non torna coordinatore di qualche mansione (ADR 0022).
--
-- La riga si scrive quando una persona resta senza mansioni da coordinare in un impianto (mansione eliminata, o tolta
-- dai suoi coordinatori) e si cancella quando torna coordinatore lì. Riferimenti semplici agli id, senza chiave
-- esterna: la persona e l'impianto sono di altri moduli.

create table coordinatore_senza_gruppi (
    impianto_id uuid        not null,
    persona_id  uuid        not null,
    dal         timestamptz not null default now(),
    primary key (impianto_id, persona_id)
);
