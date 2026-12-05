-- Percorsi dei corsi (ADR 0033): una confluenza nella demo. Acquaticità 3-5 anni porta alla Stella Marina, come la vasca
-- alta della scuola nuoto: nella pagina «Percorsi dei corsi» si vede il ramo sotto la fermata in cui arriva.

update corso c set livello_successivo_id = v.dopo::uuid
from (values
    ('00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-000000000614') -- Acquaticità 3-5 anni → Stella Marina
) as v(corso, dopo)
where c.id = v.corso::uuid
  and exists (select 1 from corso d where d.id = v.dopo::uuid);
