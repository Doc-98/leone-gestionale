-- =============================================================================
-- Dataset ad alto volume (~8.000 anagrafiche clienti + 300 dipendenti staff)
-- Solo persone sintetiche e inventate (ZERO dati reali).
--
-- Caricamento:
--   1) Profilo Spring: --spring.profiles.active=demo,volume
--   2) Direttamente via psql / Docker: .\scripts\carica-volume.ps1
--
-- Idempotente: se la prima persona del dataset volume esiste già, esce subito
-- senza modificare nulla. Tutti gli ID usano prefissi UUID riservati:
--   - Clienti volume : b0000000-0000-4000-8000-000000000001 .. 000000008000
--   - Staff volume   : c0000000-0000-4000-8000-000000000001 .. 000000000300
--   - Account staff  : c1000000-0000-4000-8000-000000000001 .. 000000000300
-- Rimozione pulita senza toccare la demo: .\scripts\carica-volume.ps1 -Rimuovi
-- Password di tutti gli account staff volume: demo1234
-- =============================================================================

DO $$
DECLARE
    v_impianto_id    uuid;
    v_stagione_id    uuid;
    v_stagione_nome  varchar(20);
    v_stagione_dal   date;
    v_stagione_al    date;
    v_seconda_rata   date;
    v_operatore_id   uuid;
    v_cassa_id       uuid;
    v_n_lezioni      int;
    v_n_postazioni   int;
    v_n_gruppi       int;
    v_hash_demo      constant varchar(200) := '{bcrypt}$2a$10$QDF4Rqled7UdqqJMA/RyVuJ77K5utaMoZgNvPgOuQvUCzoUGoIw4e';

    nomi_m text[] := ARRAY[
        'Alessandro','Andrea','Antonio','Carlo','Christian','Claudio','Daniele','Davide','Diego','Edoardo',
        'Emanuele','Enrico','Fabio','Federico','Filippo','Francesco','Gabriele','Giacomo','Giorgio','Giovanni',
        'Giulio','Jacopo','Leonardo','Lorenzo','Luca','Marco','Matteo','Mattia','Michele','Nicola',
        'Nicolo','Paolo','Pietro','Riccardo','Roberto','Samuele','Simone','Stefano','Tommaso','Valerio',
        'Alberto','Alessio','Cristiano','Damiano','Elia','Fabrizio','Guglielmo','Ivan','Massimo','Raffaele'
    ];
    nomi_f text[] := ARRAY[
        'Alessia','Alice','Anna','Arianna','Aurora','Beatrice','Benedetta','Bianca','Camilla','Carlotta',
        'Carolina','Caterina','Chiara','Claudia','Cristina','Elena','Eleonora','Elisa','Emma','Erica',
        'Federica','Francesca','Gaia','Giada','Giorgia','Giulia','Greta','Ilaria','Irene','Laura',
        'Lavinia','Letizia','Lisa','Lucia','Ludovica','Maddalena','Margherita','Marta','Martina','Matilde',
        'Michela','Noemi','Paola','Rebecca','Sara','Serena','Silvia','Sofia','Valentina','Vittoria'
    ];
    cognomi text[] := ARRAY[
        'Rossi','Russo','Ferrari','Esposito','Bianchi','Romano','Colombo','Ricci','Marino','Greco',
        'Bruno','Gallo','Conti','De Luca','Mancini','Costa','Giordano','Rizzo','Lombardi','Moretti',
        'Barbieri','Fontana','Santoro','Mariani','Rinaldi','Caruso','Ferrara','Galli','Martini','Leone',
        'Longo','Gentile','Martinelli','Vitale','Lombardo','Serra','Coppola','De Santis','D Angelo','Marchetti',
        'Parisi','Villa','Conte','Ferraro','Ferri','Fabbri','Bianco','Marini','Grasso','Valentini',
        'Messina','Sala','De Angelis','Gatti','Pellegrini','Palumbo','Sanna','Farina','Rizzi','Monti',
        'Cattaneo','Morelli','Amato','Silvestri','Mazza','Testa','Grassi','Pellegrino','Carbone','Giuliani',
        'Benedetti','Barone','Rossetti','Caputo','Montanari','Guerra','Palmieri','Bernardi','Martino','Fiore'
    ];
    vie text[] := ARRAY[
        'Via Prova','Via Esempio','Via Test','Viale Corsia','Piazza Vasca',
        'Via Nuoto','Corso Sport','Via Impianto','Via Bracciata','Largo Piscina'
    ];
BEGIN
    -- Guardia di idempotenza
    IF EXISTS (SELECT 1 FROM persona WHERE id = 'b0000000-0000-4000-8000-000000000001') THEN
        RAISE NOTICE 'Dataset volume (8.000 anagrafiche + 300 staff) già presente: nessuna modifica.';
        RETURN;
    END IF;

    -- Verifica prerequisiti minimi (profilo demo applicato)
    SELECT id INTO v_impianto_id FROM impianto ORDER BY id LIMIT 1;
    IF v_impianto_id IS NULL THEN
        RAISE NOTICE 'Nessun impianto trovato: applicare prima il profilo demo (db/demo).';
        RETURN;
    END IF;

    SELECT id, nome, dal, al
      INTO v_stagione_id, v_stagione_nome, v_stagione_dal, v_stagione_al
      FROM stagione
     WHERE current_date BETWEEN dal AND al
     ORDER BY dal DESC
     LIMIT 1;

    IF v_stagione_id IS NULL THEN
        SELECT id, nome, dal, al
          INTO v_stagione_id, v_stagione_nome, v_stagione_dal, v_stagione_al
          FROM stagione
         ORDER BY dal DESC
         LIMIT 1;
    END IF;

    IF v_stagione_dal IS NULL THEN
        v_stagione_dal := make_date(
            CASE WHEN extract(month FROM current_date) >= 8
                 THEN extract(year FROM current_date)::int
                 ELSE extract(year FROM current_date)::int - 1 END,
            9, 1
        );
        v_stagione_al := make_date(extract(year FROM v_stagione_dal)::int + 1, 7, 31);
        v_stagione_nome := extract(year FROM v_stagione_dal)::int || '/' || lpad(((extract(year FROM v_stagione_dal)::int + 1) % 100)::text, 2, '0');
    END IF;

    v_seconda_rata := least(v_stagione_al, v_stagione_dal + 45);

    SELECT id INTO v_operatore_id FROM persona WHERE id = '00000000-0000-0000-0000-000000000110';
    IF v_operatore_id IS NULL THEN
        SELECT id INTO v_operatore_id FROM persona ORDER BY id LIMIT 1;
    END IF;

    SELECT id INTO v_cassa_id FROM cassa WHERE principale = true LIMIT 1;

    RAISE NOTICE 'Avvio generazione dataset volume (8.000 clienti + 300 staff)...';

    -- =========================================================================
    -- 1. ANAGRAFICHE CLIENTI (8.000 persone sintetiche)
    --    1..3200    : Adulti / Genitori (28-72 anni)
    --    3201..6400 : Minori / Corsisti (3-17 anni)
    --    6401..8000 : Giovani adulti / Nuoto libero / Storici (18-55 anni)
    -- =========================================================================
    INSERT INTO persona (
        id, nome, cognome, data_nascita, sesso, luogo_nascita, codice_fiscale,
        email, telefono, indirizzo, cap, citta, provincia, nazione, note, creato_il
    )
    SELECT
        ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid AS id,
        CASE WHEN (i % 2) = 0
             THEN nomi_f[1 + ((i * 7 + (i / 80)) % array_length(nomi_f, 1))]
             ELSE nomi_m[1 + ((i * 7 + (i / 80)) % array_length(nomi_m, 1))]
        END AS nome,
        CASE
            -- I minori (3201..6400) condividono il cognome del genitore (1..2000)
            WHEN i BETWEEN 3201 AND 6400 THEN
                cognomi[1 + ((((i - 3201) % 2000) + 1) * 13) % array_length(cognomi, 1)]
            ELSE
                cognomi[1 + (i * 13) % array_length(cognomi, 1)]
        END AS cognome,
        CASE
            WHEN i <= 3200 THEN current_date - ((28 + (i * 11) % 45) * 365 + (i * 37) % 360)
            WHEN i <= 6400 THEN current_date - ((3  + (i * 5)  % 15) * 365 + (i * 29) % 360)
            ELSE                current_date - ((18 + (i * 7)  % 38) * 365 + (i * 41) % 360)
        END AS data_nascita,
        CASE WHEN (i % 2) = 0 THEN 'F' ELSE 'M' END AS sesso,
        CASE (i % 5)
            WHEN 0 THEN 'Milano'
            WHEN 1 THEN 'Monza'
            WHEN 2 THEN 'Bergamo'
            WHEN 3 THEN 'Brescia'
            ELSE 'Como'
        END AS luogo_nascita,
        'VOLC' || lpad(i::text, 12, '0') AS codice_fiscale,
        CASE
            WHEN i BETWEEN 3201 AND 6400 THEN NULL
            WHEN (i % 25) = 0 THEN NULL  -- ~4% senza email per testare avvisi/telefonate
            ELSE 'cliente.' || lpad(i::text, 5, '0') || '@volume.leone.test'
        END AS email,
        CASE
            WHEN i BETWEEN 3201 AND 6400 THEN NULL
            ELSE '300 ' || lpad((1000000 + i)::text, 7, '0')
        END AS telefono,
        vie[1 + (i % array_length(vie, 1))] || ', ' || (1 + (i % 180))::text AS indirizzo,
        '201' || lpad((10 + (i % 55))::text, 2, '0') AS cap,
        'Milano' AS citta,
        'MI' AS provincia,
        'Italia' AS nazione,
        CASE WHEN (i % 40) = 0 THEN 'Nota di prova per test ad alto volume #' || i::text ELSE NULL END AS note,
        now() - ((i % 900) * interval '1 day') AS creato_il
    FROM generate_series(1, 8000) AS g(i);

    -- =========================================================================
    -- 2. NUCLEI FAMILIARI / TUTORI (3.200 minori collegati ai genitori 1..2000)
    -- =========================================================================
    -- Tutore principale (madre o padre)
    INSERT INTO legame (persona_id, tutore_id, relazione, comunicazioni, delegato_ritiro, dal)
    SELECT
        ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid AS persona_id,
        ('b0000000-0000-4000-8000-' || lpad((((i - 3201) % 2000) + 1)::text, 12, '0'))::uuid AS tutore_id,
        CASE WHEN ((((i - 3201) % 2000) + 1) % 2) = 0 THEN 'MADRE' ELSE 'PADRE' END AS relazione,
        true,
        true,
        v_stagione_dal - (i % 365)
    FROM generate_series(3201, 6400) AS g(i);

    -- Secondo tutore per ~1.200 minori (genitori 2001..3200)
    INSERT INTO legame (persona_id, tutore_id, relazione, comunicazioni, delegato_ritiro, dal)
    SELECT
        ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid AS persona_id,
        ('b0000000-0000-4000-8000-' || lpad((2001 + ((i - 3201) % 1200))::text, 12, '0'))::uuid AS tutore_id,
        CASE WHEN ((2001 + ((i - 3201) % 1200)) % 2) = 0 THEN 'MADRE' ELSE 'PADRE' END AS relazione,
        false,
        true,
        v_stagione_dal - (i % 300)
    FROM generate_series(3201, 4400) AS g(i);

    -- =========================================================================
    -- 3. STAFF (300 dipendenti, account, ruoli, braccialetti e golden pass)
    --    1..250   : STAFF (di cui 236..250 disattivati)
    --    251..275 : SEGRETERIA
    --    276..295 : COORDINATORE + STAFF
    --    296..300 : ADMIN
    -- =========================================================================
    INSERT INTO persona (
        id, nome, cognome, data_nascita, sesso, luogo_nascita, codice_fiscale,
        email, telefono, citta, provincia, nazione, creato_il
    )
    SELECT
        ('c0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid AS id,
        CASE WHEN (i % 2) = 0
             THEN nomi_f[1 + ((i * 11) % array_length(nomi_f, 1))]
             ELSE nomi_m[1 + ((i * 11) % array_length(nomi_m, 1))]
        END AS nome,
        cognomi[1 + ((i * 17) % array_length(cognomi, 1))] AS cognome,
        current_date - ((20 + (i * 3) % 38) * 365 + (i * 19) % 360) AS data_nascita,
        CASE WHEN (i % 2) = 0 THEN 'F' ELSE 'M' END AS sesso,
        'Milano',
        'VOLS' || lpad(i::text, 12, '0'),
        'staff.' || lpad(i::text, 3, '0') || '@volume.leone.test',
        '300 ' || lpad((9000000 + i)::text, 7, '0'),
        'Milano', 'MI', 'Italia',
        now() - ((i % 700) * interval '1 day')
    FROM generate_series(1, 300) AS g(i);

    INSERT INTO account (id, persona_id, email, password_hash, attivo, deve_cambiare_password, ultimo_accesso, disattivato_il)
    SELECT
        ('c1000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        ('c0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        'staff.' || lpad(i::text, 3, '0') || '@volume.leone.test',
        v_hash_demo,
        (i NOT BETWEEN 236 AND 250),
        false,
        CASE WHEN i <= 235 OR i > 250 THEN now() - ((i % 45) * interval '1 day') ELSE now() - interval '120 days' END,
        CASE WHEN i BETWEEN 236 AND 250 THEN now() - interval '60 days' ELSE NULL END
    FROM generate_series(1, 300) AS g(i);

    INSERT INTO assegnazione_ruolo (account_id, ruolo, impianto_id, dal)
    SELECT
        ('c1000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        CASE
            WHEN i <= 250 THEN 'STAFF'
            WHEN i <= 275 THEN 'SEGRETERIA'
            WHEN i <= 295 THEN 'COORDINATORE'
            ELSE 'ADMIN'
        END,
        CASE WHEN i > 295 THEN NULL ELSE v_impianto_id END,
        current_date - 400
    FROM generate_series(1, 300) AS g(i);

    -- I coordinatori hanno anche il ruolo STAFF (come in demo)
    INSERT INTO assegnazione_ruolo (account_id, ruolo, impianto_id, dal)
    SELECT
        ('c1000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        'STAFF',
        v_impianto_id,
        current_date - 400
    FROM generate_series(276, 295) AS g(i);

    -- Braccialetti e golden pass per lo staff
    INSERT INTO braccialetto (codice, persona_id, stato, stato_dal, assegnato_il)
    SELECT
        'VS' || lpad(i::text, 6, '0'),
        ('c0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        CASE WHEN i BETWEEN 236 AND 250 THEN 'DISATTIVATO' ELSE 'ATTIVO' END,
        now() - interval '300 days',
        now() - interval '300 days'
    FROM generate_series(1, 300) AS g(i);

    INSERT INTO golden_pass (persona_id, motivo, dal)
    SELECT
        ('c0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        CASE
            WHEN i <= 250 THEN 'Staff impianto'
            WHEN i <= 275 THEN 'Segreteria'
            WHEN i <= 295 THEN 'Coordinamento'
            ELSE 'Direzione'
        END,
        current_date - 300
    FROM generate_series(1, 300) AS g(i)
    WHERE i NOT BETWEEN 236 AND 250;

    -- =========================================================================
    -- 4. TURNI DELLO STAFF (~1.400 turni su -30 / +30 giorni, 150 staff attivi)
    --    Rispetta solo_sesso delle postazioni ed esclude le chiusure totali.
    -- =========================================================================
    SELECT count(*) INTO v_n_postazioni FROM postazione WHERE attiva = true;
    IF v_n_postazioni > 0 THEN
        CREATE TEMP TABLE _post_vol ON COMMIT DROP AS
        SELECT id, solo_sesso, row_number() OVER (ORDER BY ordine, id) AS rn
        FROM postazione
        WHERE attiva = true;

        INSERT INTO turno (persona_id, postazione_id, data, inizio, fine, stato)
        SELECT
            CASE
                WHEN ((g.d_idx + p.rn) % 23) = 0 THEN NULL  -- ~4% turni scoperti per testare assegnazione
                ELSE s.id
            END AS persona_id,
            p.id AS postazione_id,
            g.giorno::date AS data,
            CASE WHEN ((g.d_idx + p.rn) % 2) = 0 THEN time '08:30' ELSE time '14:30' END AS inizio,
            CASE WHEN ((g.d_idx + p.rn) % 2) = 0 THEN time '13:00' ELSE time '19:30' END AS fine,
            'PIANIFICATO'
        FROM (
            SELECT giorno::date AS giorno, row_number() OVER (ORDER BY giorno) AS d_idx
            FROM generate_series(current_date - 30, current_date + 30, interval '1 day') AS giorno
            WHERE extract(isodow FROM giorno) BETWEEN 1 AND 6
              AND NOT EXISTS (
                  SELECT 1 FROM evento e
                  WHERE e.tipo = 'CHIUSURA' AND NOT e.annullato
                    AND e.inizio = time '00:00' AND e.fine >= time '23:59'
                    AND giorno::date BETWEEN e.data AND coalesce(e.data_fine, e.data)
                    AND NOT EXISTS (SELECT 1 FROM evento_spazio es WHERE es.evento_id = e.id)
              )
        ) g
        JOIN _post_vol p ON ((g.d_idx + p.rn) % 3) = 0
        JOIN LATERAL (
            SELECT id FROM (
                SELECT ('c0000000-0000-4000-8000-' || lpad(k::text, 12, '0'))::uuid AS id,
                       CASE WHEN (k % 2) = 0 THEN 'F' ELSE 'M' END AS sesso,
                       row_number() OVER (ORDER BY k) AS srn
                FROM generate_series(1, 200) AS k
                WHERE p.solo_sesso IS NULL OR (CASE WHEN (k % 2) = 0 THEN 'F' ELSE 'M' END) = p.solo_sesso
            ) candidati
            WHERE srn = 1 + ((g.d_idx * 7 + p.rn * 13) % (CASE WHEN p.solo_sesso IS NULL THEN 200 ELSE 100 END))
            LIMIT 1
        ) s ON true;
    END IF;

    -- =========================================================================
    -- 5. BRACCIALETTI CLIENTI (6.400 braccialetti: codici V1000001..V1006400)
    -- =========================================================================
    INSERT INTO braccialetto (id, codice, persona_id, stato, stato_dal, assegnato_il)
    SELECT
        ('b1000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        'V1' || lpad(i::text, 6, '0'),
        ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        CASE
            WHEN (i % 50) = 0 THEN 'SMARRITO'
            WHEN (i % 75) = 0 THEN 'RESTITUITO'
            WHEN (i % 90) = 0 THEN 'DISATTIVATO'
            ELSE 'ATTIVO'
        END,
        now() - ((i % 400) * interval '1 day'),
        now() - ((i % 600) * interval '1 day')
    FROM generate_series(1, 7400) AS g(i)
    WHERE i <= 2000 OR i >= 3201;  -- 2000 genitori + 3200 minori + 1200 adulti = 6.200 (i 600 storici finali 7401..8000 restano senza)

    -- =========================================================================
    -- 6. APPARTENENZA A GRUPPI (~1.800 clienti nei gruppi attivi esistenti)
    -- =========================================================================
    SELECT count(*) INTO v_n_gruppi FROM gruppo_clienti WHERE attivo = true;
    IF v_n_gruppi > 0 THEN
        CREATE TEMP TABLE _gruppi_vol ON COMMIT DROP AS
        SELECT id, nome, row_number() OVER (ORDER BY ordine, id) AS rn
        FROM gruppo_clienti
        WHERE attivo = true;

        INSERT INTO appartenenza_gruppo (gruppo_id, gruppo_nome, persona_id, dal, verificata)
        SELECT
            gr.id,
            gr.nome,
            ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
            v_stagione_dal,
            ((i % 40) <> 0)  -- ~45 appartenenze da verificare
        FROM generate_series(1, 7200, 4) AS g(i)
        JOIN _gruppi_vol gr ON gr.rn = 1 + ((i / 4) % v_n_gruppi)
        ON CONFLICT DO NOTHING;
    END IF;

    -- =========================================================================
    -- 7. CERTIFICATI MEDICI (~5.800 certificati: scaduti, in scadenza, validi)
    -- =========================================================================
    INSERT INTO certificato_medico (persona_id, tipo, rilasciato_il, scadenza)
    SELECT
        ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        CASE WHEN (i % 9) = 0 THEN 'AGONISTICO' ELSE 'NON_AGONISTICO' END,
        CASE
            WHEN (i % 25) = 0 THEN current_date - 365 - (1 + (i % 35))       -- ~230 scaduti di recente
            WHEN (i % 17) = 0 THEN current_date - 365 + (1 + (i % 30))       -- ~340 in scadenza entro 30 giorni
            ELSE current_date - (30 + (i % 260))                             -- validi
        END AS rilasciato_il,
        CASE
            WHEN (i % 25) = 0 THEN current_date - (1 + (i % 35))
            WHEN (i % 17) = 0 THEN current_date + (1 + (i % 30))
            ELSE current_date + (35 + (i % 300))
        END AS scadenza
    FROM generate_series(1, 7400) AS g(i)
    WHERE (i <= 1600) OR (i BETWEEN 3201 AND 6400) OR (i BETWEEN 6401 AND 7400);

    -- =========================================================================
    -- 8. TESSERAMENTI STAGIONE CORRENTE (~5.400 tesseramenti, ~400 non pagati)
    -- =========================================================================
    INSERT INTO tesseramento (id, persona_id, stagione, dal, al, importo, pagato_il)
    SELECT
        ('b2000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        v_stagione_nome,
        v_stagione_dal,
        v_stagione_al,
        35.00,
        CASE WHEN (i % 14) = 0 THEN NULL ELSE least(current_date, v_stagione_dal + (i % 35)) END
    FROM generate_series(1, 7400) AS g(i)
    WHERE (i <= 1200) OR (i BETWEEN 3201 AND 6400) OR (i BETWEEN 6401 AND 7400);

    -- =========================================================================
    -- 9. ISCRIZIONI AI CORSI + ABBONAMENTI CORSO E CARNET
    -- =========================================================================
    SELECT count(*) INTO v_n_lezioni
    FROM lezione l
    JOIN corso c ON c.id = l.corso_id
    WHERE c.attivo = true;

    IF v_n_lezioni > 0 THEN
        CREATE TEMP TABLE _lez_vol ON COMMIT DROP AS
        SELECT l.id AS lezione_id, l.corso_id, row_number() OVER (ORDER BY l.corso_id, l.giorno_settimana, l.inizio, l.id) AS rn
        FROM lezione l
        JOIN corso c ON c.id = l.corso_id
        WHERE c.attivo = true;

        -- ~2.400 minori iscritti a un turno di corso (3201..5600)
        INSERT INTO iscrizione (lezione_id, persona_id, dal)
        SELECT
            lz.lezione_id,
            ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
            v_stagione_dal
        FROM generate_series(3201, 5600) AS g(i)
        JOIN _lez_vol lz ON lz.rn = 1 + ((i - 3201) % v_n_lezioni);

        -- Abbonamenti CORSO corrispondenti (uno su 35 scaduto di recente per test Scadenze)
        INSERT INTO abbonamento (id, persona_id, tipo, corso_id, volte_a_settimana, dal, al, importo)
        SELECT
            ('b3000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
            ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
            'CORSO',
            lz.corso_id,
            CASE WHEN (i % 3) = 0 THEN 2 ELSE 1 END,
            v_stagione_dal,
            CASE
                WHEN (i % 35) = 0 THEN greatest(v_stagione_dal, current_date - (1 + (i % 12)))
                WHEN (i % 29) = 0 THEN least(v_stagione_al, greatest(v_stagione_dal, current_date + (1 + (i % 20))))
                ELSE v_stagione_al
            END,
            CASE WHEN (i % 3) = 0 THEN 390.00 ELSE 230.00 END
        FROM generate_series(3201, 5600) AS g(i)
        JOIN _lez_vol lz ON lz.rn = 1 + ((i - 3201) % v_n_lezioni);

        -- ~180 persone in lista d'attesa (5601..5780)
        INSERT INTO attesa (lezione_id, persona_id, aggiunta_il, stato, note)
        SELECT
            lz.lezione_id,
            ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
            now() - ((1 + (i % 75)) * interval '1 day'),
            'IN_ATTESA',
            CASE WHEN (i % 4) = 0 THEN 'Preferenza fascia pomeridiana (dato volume)' ELSE NULL END
        FROM generate_series(5601, 5780) AS g(i)
        JOIN _lez_vol lz ON lz.rn = 1 + ((i - 5601) % v_n_lezioni)
        ON CONFLICT DO NOTHING;
    END IF;

    -- ~1.800 adulti con CARNET da 10 o 20 ingressi (1..800 e 6401..7400)
    INSERT INTO abbonamento (id, persona_id, tipo, ingressi, dal, importo)
    SELECT
        ('b3000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        'CARNET',
        CASE WHEN (i % 3) = 0 THEN 20 ELSE 10 END,
        current_date - (5 + (i % 90)),
        CASE WHEN (i % 3) = 0 THEN 130.00 ELSE 70.00 END
    FROM generate_series(1, 7400) AS g(i)
    WHERE (i <= 800) OR (i BETWEEN 6401 AND 7400);

    -- Utilizzi dei carnet (~6.000 ingressi scalati)
    INSERT INTO ingresso_carnet (abbonamento_id, istante)
    SELECT
        ('b3000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        now() - ((k * 4 + (i % 5)) * interval '1 day') - ((i % 480) * interval '1 minute')
    FROM generate_series(1, 7400) AS g(i)
    CROSS JOIN LATERAL generate_series(1, 1 + (i % 6)) AS k
    WHERE (i <= 800) OR (i BETWEEN 6401 AND 7400);

    -- =========================================================================
    -- 10. ADDEBITI E PAGAMENTI (~10.200 addebiti, ~6.500 pagamenti)
    --     Include pagamenti di famiglia, seconda rata scaduta, bonifici aperti,
    --     e ~45 pagamenti registrati nella giornata di oggi.
    -- =========================================================================
    CREATE TEMP TABLE _add_vol (
        id          uuid,
        persona_id  uuid,
        descrizione varchar(200),
        importo     numeric(9, 2),
        scadenza    date,
        origine     varchar(20),
        rif_id      uuid,
        rata        int,
        rate        int,
        gruppo_pag  text,
        pagato      boolean
    ) ON COMMIT DROP;

    -- Addebiti quota associativa
    INSERT INTO _add_vol
    SELECT
        ('b4000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        t.persona_id,
        'Quota associativa ' || t.stagione,
        t.importo,
        t.dal,
        'TESSERAMENTO',
        t.id,
        NULL, NULL,
        'A',
        (t.pagato_il IS NOT NULL)
    FROM generate_series(1, 7400) AS g(i)
    JOIN tesseramento t ON t.id = ('b2000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid;

    -- Addebiti corsi: rata 1 di 2 e rata 2 di 2
    INSERT INTO _add_vol
    SELECT
        ('b4100000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        a.persona_id,
        'Abbonamento corso · rata 1 di 2',
        round(a.importo / 2, 2),
        a.dal,
        'ABBONAMENTO',
        a.id,
        1, 2,
        'A',
        ((i % 45) <> 0)
    FROM generate_series(3201, 5600) AS g(i)
    JOIN abbonamento a ON a.id = ('b3000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid;

    INSERT INTO _add_vol
    SELECT
        ('b4200000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        a.persona_id,
        'Abbonamento corso · rata 2 di 2',
        a.importo - round(a.importo / 2, 2),
        v_seconda_rata,
        'ABBONAMENTO',
        a.id,
        2, 2,
        'B',
        ((i % 9) <> 0)  -- ~11% seconda rata non ancora saldata (scaduta)
    FROM generate_series(3201, 5600) AS g(i)
    JOIN abbonamento a ON a.id = ('b3000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid;

    -- Addebiti carnet
    INSERT INTO _add_vol
    SELECT
        ('b4300000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        a.persona_id,
        'Carnet da ' || a.ingressi || ' ingressi',
        a.importo,
        a.dal,
        'ABBONAMENTO',
        a.id,
        NULL, NULL,
        'C',
        true
    FROM generate_series(1, 7400) AS g(i)
    JOIN abbonamento a ON a.id = ('b3000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid
    WHERE a.tipo = 'CARNET';

    -- Inserimento addebiti reali
    INSERT INTO addebito (id, persona_id, descrizione, importo, scadenza, origine, riferimento_id, rata, rate, creato_da, creato_il)
    SELECT id, persona_id, descrizione, importo, scadenza, origine, rif_id, rata, rate,
           v_operatore_id, least(scadenza, current_date)::timestamptz + interval '10 hours'
    FROM _add_vol;

    -- Pagamenti raggruppati per persona + gruppo_pag (per i minori paga il tutore!)
    CREATE TEMP TABLE _pag_vol ON COMMIT DROP AS
    SELECT
        md5('vol-pag-' || a.persona_id::text || '-' || a.gruppo_pag)::uuid AS id,
        a.persona_id,
        a.gruppo_pag,
        sum(a.importo) AS importo,
        CASE
            -- ~45 pagamenti oggi per popolare la vista Cassa di oggi
            WHEN a.gruppo_pag = 'C' AND abs(hashtext(a.persona_id::text)) % 40 = 0 THEN current_date
            ELSE least(current_date, max(a.scadenza) + (abs(hashtext(a.persona_id::text)) % 12))
        END AS data_pag,
        coalesce(
            (SELECT l.tutore_id FROM legame l WHERE l.persona_id = a.persona_id AND l.al IS NULL ORDER BY l.dal LIMIT 1),
            a.persona_id
        ) AS pagante_id
    FROM _add_vol a
    WHERE a.pagato = true
    GROUP BY a.persona_id, a.gruppo_pag;

    INSERT INTO pagamento (id, pagante_id, data, importo, cassa_id, registrato_da, registrato_il)
    SELECT
        p.id,
        p.pagante_id,
        p.data_pag,
        p.importo,
        v_cassa_id,
        v_operatore_id,
        p.data_pag::timestamptz + interval '09 hours' + ((abs(hashtext(p.id::text)) % 540) * interval '1 minute')
    FROM _pag_vol p;

    INSERT INTO pagamento_addebito (pagamento_id, addebito_id, importo)
    SELECT
        md5('vol-pag-' || a.persona_id::text || '-' || a.gruppo_pag)::uuid,
        a.id,
        a.importo
    FROM _add_vol a
    WHERE a.pagato = true;

    -- Metodi di pagamento (il trigger pagamento_metodo_copia di V33 compila le colonne copia)
    INSERT INTO pagamento_metodo (pagamento_id, metodo_id, importo, incassato_il, riferimento)
    SELECT
        p.id,
        mp.id,
        p.importo,
        CASE
            WHEN NOT mp.da_incassare THEN p.data_pag
            WHEN p.data_pag + 4 < current_date AND (abs(hashtext(p.id::text)) % 12) <> 0 THEN p.data_pag + 3
            ELSE NULL  -- ~60 bonifici aperti da incassare
        END,
        CASE WHEN mp.da_incassare THEN 'CRO VOL' || lpad((abs(hashtext(p.id::text)) % 1000000)::text, 6, '0') ELSE NULL END
    FROM _pag_vol p
    JOIN metodo_pagamento mp ON mp.nome = CASE (abs(hashtext(p.id::text)) % 20)
        WHEN 0 THEN 'Contanti' WHEN 1 THEN 'Contanti' WHEN 2 THEN 'Contanti' WHEN 3 THEN 'Contanti' WHEN 4 THEN 'Contanti'
        WHEN 5 THEN 'Bancomat' WHEN 6 THEN 'Bancomat' WHEN 7 THEN 'Bancomat' WHEN 8 THEN 'Bancomat' WHEN 9 THEN 'Bancomat' WHEN 10 THEN 'Bancomat'
        WHEN 11 THEN 'Carta di credito' WHEN 12 THEN 'Carta di credito' WHEN 13 THEN 'Carta di credito'
        WHEN 14 THEN 'Satispay' WHEN 15 THEN 'Satispay' WHEN 16 THEN 'Satispay'
        ELSE 'Bonifico'
    END;

    -- =========================================================================
    -- 11. BORSELLINO E CREDITI PHON/DOCCE (~2.500 movimenti)
    -- =========================================================================
    INSERT INTO movimento_borsellino (persona_id, saldo, quantita, causale, descrizione, creato_da, creato_il)
    SELECT
        ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        'CREDITI',
        CASE (i % 3) WHEN 0 THEN 50 WHEN 1 THEN 25 ELSE 10 END,
        'RICARICA',
        'Ricarica crediti phon e docce (volume)',
        v_operatore_id,
        now() - ((i % 90) * interval '1 day')
    FROM generate_series(1, 7400, 3) AS g(i);

    -- =========================================================================
    -- 12. PASSAGGI TORNELLO (~2.400 ultimi 7 giorni + ~240 oggi)
    -- =========================================================================
    -- Storico ultimi 7 giorni (escluso oggi)
    INSERT INTO passaggio (istante, codice, braccialetto_id, persona_id, verde, golden_pass, motivi, verso, segnalato, letto_da)
    SELECT
        (current_date - (1 + (i % 6)))::timestamptz + interval '08 hours' + ((i * 17) % 660) * interval '1 minute',
        b.codice,
        b.id,
        b.persona_id,
        ((i % 15) <> 0),
        false,
        CASE WHEN (i % 15) = 0
             THEN '[{"codice":"CERTIFICATO_SCADUTO","messaggio":"Certificato medico scaduto","blocca":true}]'::jsonb
             ELSE '[]'::jsonb
        END,
        CASE WHEN (i % 4) = 0 THEN 'USCITA' ELSE 'ENTRATA' END,
        false,
        v_operatore_id
    FROM generate_series(1, 2400) AS g(i)
    JOIN braccialetto b ON b.id = ('b1000000-0000-4000-8000-' || lpad((3201 + (i % 2400))::text, 12, '0'))::uuid;

    -- Passaggi di OGGI (~240 letture: ~222 verdi, ~18 rossi «da sistemare»)
    INSERT INTO passaggio (istante, codice, braccialetto_id, persona_id, verde, golden_pass, motivi, verso, segnalato, letto_da)
    SELECT
        least(now() - interval '1 minute', current_date::timestamptz + interval '07 hours 30 minutes' + (i * 3) * interval '1 minute'),
        b.codice,
        b.id,
        b.persona_id,
        ((i % 13) <> 0),
        false,
        CASE
            WHEN (i % 26) = 0 THEN '[{"codice":"CERTIFICATO_SCADUTO","messaggio":"Certificato medico scaduto","blocca":true}]'::jsonb
            WHEN (i % 13) = 0 THEN '[{"codice":"TESSERAMENTO_MANCANTE","messaggio":"Quota associativa non registrata","blocca":true}]'::jsonb
            ELSE '[]'::jsonb
        END,
        CASE WHEN (i % 5) = 0 AND (i % 13) <> 0 THEN 'USCITA' ELSE 'ENTRATA' END,
        false,
        v_operatore_id
    FROM generate_series(1, 240) AS g(i)
    JOIN braccialetto b ON b.id = ('b1000000-0000-4000-8000-' || lpad((3201 + i)::text, 12, '0'))::uuid;

    -- =========================================================================
    -- 13. CONSENSI PRIVACY (~4.800 consensi TRATTAMENTO + parziali MARKETING/IMMAGINI)
    -- =========================================================================
    INSERT INTO consenso (persona_id, tipo, firmato_da, dato_il, email, sms, cartaceo, registrato_da)
    SELECT
        ('b0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
        'TRATTAMENTO',
        CASE WHEN i BETWEEN 3201 AND 6400 THEN 'Tutore legale (volume)' ELSE 'Interessato' END,
        v_stagione_dal,
        true, false, true,
        v_operatore_id
    FROM generate_series(1, 7400) AS g(i)
    WHERE (i <= 1000) OR (i BETWEEN 3201 AND 6200) OR (i BETWEEN 6401 AND 7200);

    RAISE NOTICE 'Dataset volume completato: 8.000 anagrafiche clienti + 300 staff pronti.';
END
$$;
