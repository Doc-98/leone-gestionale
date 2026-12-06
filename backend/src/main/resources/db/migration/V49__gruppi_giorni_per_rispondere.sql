-- Gruppi di clienti (ADR 0026, fase 1): «giorni per pagare» diventa «giorni per rispondere» (allunga la durata di una
-- proposta per chi è nel gruppo) e la precedenza non è più del gruppo: sta nei criteri della graduatoria.
--
-- Le colonne vecchie (giorni_per_pagare, precedenza) RESTANO nello schema e il codice non le usa più: i dati demo già
-- pubblicati (V1023, V1025) le scrivono e, su un database nuovo, girano dopo tutte le migrazioni dello schema.
alter table gruppo_clienti add column giorni_per_rispondere int check (giorni_per_rispondere between 1 and 60);
update gruppo_clienti set giorni_per_rispondere = giorni_per_pagare;

-- I gruppi che avevano la precedenza diventano i criteri predefiniti della graduatoria, nell'ordine dell'elenco.
insert into criterio_predefinito (posizione, tipo, gruppo_id, gruppo_nome)
select row_number() over (order by ordine, lower(nome)), 'GRUPPO', id, nome
from gruppo_clienti
where precedenza is not null;

comment on column gruppo_clienti.giorni_per_pagare is 'Non usata dal codice (ADR 0026, fase 1): vedi giorni_per_rispondere.';
comment on column gruppo_clienti.precedenza is 'Non usata dal codice (ADR 0026, fase 1): la precedenza sta nei criteri della graduatoria.';
