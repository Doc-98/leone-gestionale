-- Rimuove in modo pulito TUTTI e SOLI i record del dataset ad alto volume
-- (prefissi UUID b0000000-0000-4000-8000-%, c0000000-0000-4000-8000-%, c1000000-0000-4000-8000-%).
-- I dati demo (00000000-...) e qualunque altro record restano intatti.

BEGIN;

CREATE TEMP TABLE _persone_vol ON COMMIT DROP AS
SELECT id FROM persona
WHERE id::text LIKE 'b0000000-0000-4000-8000-%'
   OR id::text LIKE 'c0000000-0000-4000-8000-%';

CREATE TEMP TABLE _account_vol ON COMMIT DROP AS
SELECT id FROM account
WHERE id::text LIKE 'c1000000-0000-4000-8000-%'
   OR persona_id IN (SELECT id FROM _persone_vol);

CREATE TEMP TABLE _pagamenti_vol ON COMMIT DROP AS
SELECT id FROM pagamento
WHERE pagante_id IN (SELECT id FROM _persone_vol);

CREATE TEMP TABLE _addebiti_vol ON COMMIT DROP AS
SELECT id FROM addebito
WHERE persona_id IN (SELECT id FROM _persone_vol);

CREATE TEMP TABLE _abbonamenti_vol ON COMMIT DROP AS
SELECT id FROM abbonamento
WHERE persona_id IN (SELECT id FROM _persone_vol);

CREATE TEMP TABLE _braccialetti_vol ON COMMIT DROP AS
SELECT id FROM braccialetto
WHERE persona_id IN (SELECT id FROM _persone_vol);

DELETE FROM utilizzo               WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM scrittura_braccialetto WHERE persona_id IN (SELECT id FROM _persone_vol) OR braccialetto_id IN (SELECT id FROM _braccialetti_vol);
DELETE FROM saldo_braccialetto     WHERE braccialetto_id IN (SELECT id FROM _braccialetti_vol);
DELETE FROM ricevuta               WHERE pagamento_id IN (SELECT id FROM _pagamenti_vol) OR intestatario_id IN (SELECT id FROM _persone_vol);
DELETE FROM richiesta              WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM esito_livello          WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM passaggio_livello      WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM email_inviata          WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM passaggio              WHERE persona_id IN (SELECT id FROM _persone_vol) OR braccialetto_id IN (SELECT id FROM _braccialetti_vol);
DELETE FROM movimento_borsellino   WHERE persona_id IN (SELECT id FROM _persone_vol) OR pagamento_id IN (SELECT id FROM _pagamenti_vol);
DELETE FROM uscita                 WHERE persona_id IN (SELECT id FROM _persone_vol) OR pagamento_id IN (SELECT id FROM _pagamenti_vol);
DELETE FROM pagamento_addebito     WHERE pagamento_id IN (SELECT id FROM _pagamenti_vol) OR addebito_id IN (SELECT id FROM _addebiti_vol);
DELETE FROM pagamento_metodo       WHERE pagamento_id IN (SELECT id FROM _pagamenti_vol);
DELETE FROM pagamento              WHERE id IN (SELECT id FROM _pagamenti_vol);
DELETE FROM addebito               WHERE id IN (SELECT id FROM _addebiti_vol);
DELETE FROM ingresso_carnet        WHERE abbonamento_id IN (SELECT id FROM _abbonamenti_vol);
DELETE FROM sospensione            WHERE abbonamento_id IN (SELECT id FROM _abbonamenti_vol);
DELETE FROM abbonamento            WHERE id IN (SELECT id FROM _abbonamenti_vol);
DELETE FROM attesa                 WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM presenza               WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM iscrizione             WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM tesseramento           WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM certificato_medico     WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM appartenenza_gruppo    WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM consenso               WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM autorizzazione         WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM blocco                 WHERE persona_id IN (SELECT id FROM _persone_vol) OR braccialetto_id IN (SELECT id FROM _braccialetti_vol);
DELETE FROM golden_pass            WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM braccialetto           WHERE id IN (SELECT id FROM _braccialetti_vol);
DELETE FROM consultazione_scheda   WHERE persona_id IN (SELECT id FROM _persone_vol) OR consultata_da IN (SELECT id FROM _persone_vol);
DELETE FROM invio_promemoria       WHERE persona_id IN (SELECT id FROM _persone_vol);
DELETE FROM legame                 WHERE persona_id IN (SELECT id FROM _persone_vol) OR tutore_id IN (SELECT id FROM _persone_vol);
DELETE FROM richiesta_turno        WHERE richiedente_id IN (SELECT id FROM _persone_vol) OR collega_id IN (SELECT id FROM _persone_vol);
DELETE FROM turno                  WHERE persona_id IN (SELECT id FROM _persone_vol)
                                      OR (persona_id IS NULL AND data BETWEEN current_date - 30 AND current_date + 30 AND modello_riga_id IS NULL AND inizio IN (time '08:30', time '14:30'));
DELETE FROM assegnazione_ruolo     WHERE account_id IN (SELECT id FROM _account_vol);
DELETE FROM account                WHERE id IN (SELECT id FROM _account_vol);
DELETE FROM persona                WHERE id IN (SELECT id FROM _persone_vol);

-- Se era stato applicato da Flyway (profilo volume), rimuove la voce ripetibile così potrà essere riapplicato
DELETE FROM flyway_schema_history  WHERE script = 'R__dati_volume.sql';

COMMIT;
