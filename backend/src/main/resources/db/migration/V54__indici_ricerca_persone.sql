-- Indici trigram (pg_trgm) per mantenere veloce la ricerca parziale su persona con volumi reali (8.000+ anagrafiche).
create extension if not exists pg_trgm;

create index if not exists idx_persona_nome_cognome_trgm
    on persona using gin (lower(nome || ' ' || cognome) gin_trgm_ops);

create index if not exists idx_persona_cognome_nome_trgm
    on persona using gin (lower(cognome || ' ' || nome) gin_trgm_ops);

create index if not exists idx_persona_email_trgm
    on persona using gin (lower(coalesce(email, '')) gin_trgm_ops);

create index if not exists idx_persona_telefono_trgm
    on persona using gin (lower(coalesce(telefono, '')) gin_trgm_ops);

create index if not exists idx_persona_cf_trgm
    on persona using gin (upper(coalesce(codice_fiscale, '')) gin_trgm_ops);
