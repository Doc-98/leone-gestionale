-- Percorsi dei corsi (ADR 0033): la confluenza di V1029 non si applica ai dati demo (il corso «Acquaticità 3-5 anni»
-- non esiste). Qui una confluenza vera: il corso ragazzi porta allo Squalo Base, come il Delfino Nero.

update corso c set livello_successivo_id = '00000000-0000-0000-0000-000000000620'::uuid -- Squalo Base
where c.id = '00000000-0000-0000-0000-000000000630'::uuid -- Corso ragazzi · base e avanzato
  and c.livello_successivo_id is null
  and exists (select 1 from corso d where d.id = '00000000-0000-0000-0000-000000000620'::uuid);
