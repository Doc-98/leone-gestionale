-- Eliminare con la copia nello storico (ADR 0030): una cassa e un ruolo si eliminano anche se usati; lo storico ne tiene il nome.

-- Sessioni di cassa: la cassa eliminata lascia il suo nome nelle sessioni chiuse (si scrive all'eliminazione).
-- «cassa_id» resta (not null) come vecchio id, senza chiave esterna: serve a ritrovare i pagamenti e le uscite della cassa
-- (che tengono già il vecchio id) e all'indice «una sola sessione aperta per cassa».
alter table sessione_cassa add column cassa_nome varchar(40);
alter table sessione_cassa drop constraint sessione_cassa_cassa_id_fkey;

-- Assegnazioni di ruolo: un ruolo eliminato lascia il suo nome nelle assegnazioni chiuse; senza ruolo sono sempre chiuse.
-- La chiave esterna resta senza cascata: il servizio mette «ruolo» a null prima di eliminare il ruolo.
alter table assegnazione_ruolo add column ruolo_nome varchar(80);
alter table assegnazione_ruolo alter column ruolo drop not null;
alter table assegnazione_ruolo add constraint assegnazione_ruolo_senza_ruolo_chiusa
    check (ruolo is not null or (ruolo_nome is not null and al is not null));

-- Il permesso «Promemoria email» (cambiare testi e giorni dei promemoria e mandare quelli di oggi): all'inizio lo hanno
-- tutti i ruoli che hanno «Clienti», così per nessuno cambia niente; ogni società può toglierlo in Ruoli.
insert into ruolo_permesso (ruolo, permesso)
select distinct ruolo, 'PROMEMORIA' from ruolo_permesso where permesso = 'CLIENTI'
on conflict do nothing;
