# Brief · Dispositivi registrati e scheda essenziale (Livello 2, fase 1)

Fonte delle regole: **ADR 0003**, **ADR 0010**, **ADR 0030**, **ADR 0036**.
Questo brief definisce contratti, regole e casi limite per l'implementazione e per i **test incrociati in scatola nera**
(Claude `tester` parte solo da questo file e dagli ADR). Una volta unita la PR su `main`, questo file si elimina.

## 1. Obiettivo e scelte dell'utente

- Permettere alla società di registrare i propri dispositivi (tablet all'atrio, PC in segreteria) tramite codice monouso /
  QR e cookie `HttpOnly` revocabile subito.
- Abilitare su questi dispositivi la **scheda cliente essenziale in sola lettura (Livello 2)** per lo staff abilitato
  (`CLIENTI_ESSENZIALE`), registrando chi e da quale dispositivo ha guardato.
- Offrire un'impostazione facoltativa (**spenta di base**) per richiedere un dispositivo registrato anche sulla scheda
  cliente completa (`CLIENTI`), lasciando sempre esenti gli `ADMIN` e chi ha il permesso `DISPOSITIVI`.
- Il cambio operatore rapido con PIN (ADR 0003) è rimandato alla **fase 2**.

## 2. Migrazioni e numeri riservati (Issue #68)

- **Migrazione schema:** `V53__dispositivi_registrati.sql`
  - `dispositivo_registrato`:
    - `id uuid primary key default gen_random_uuid()`
    - `nome varchar(120) not null`
    - `postazione varchar(160)` (descrizione libera, es. «Atrio · tornello ingresso»)
    - `impianto_id uuid references impianto (id)` (nullable = valido per tutta la società)
    - `stato varchar(16) not null check (stato in ('IN_ATTESA', 'ATTIVO', 'REVOCATO'))`
    - `codice_abbinamento_hash varchar(64)` (SHA-256 esadecimale del codice normalizzato senza trattino)
    - `codice_scade_il timestamptz`
    - `token_hash varchar(64) unique` (SHA-256 esadecimale del token nel cookie `LEONE_DISPOSITIVO`)
    - `creato_il timestamptz not null default now()`
    - `creato_da uuid references persona (id)`
    - `abbinato_il timestamptz`
    - `ultimo_uso_il timestamptz`
    - `revocato_il timestamptz`
    - `revocato_da uuid references persona (id)`
    - `motivo_revoca varchar(250)`
  - `impostazioni_sicurezza`:
    - `id integer primary key default 1 check (id = 1)`
    - `richiedi_dispositivo_scheda_completa boolean not null default false`
    - `durata_codice_ore integer not null default 1 check (durata_codice_ore between 1 and 24)`
    - riga predefinita inserita nella migrazione (`id = 1`, `false`, `1`).
  - `consultazione_scheda` (`alter table`):
    - `dispositivo_id uuid` (nessuna FK cross-modulo)
    - `dispositivo_nome varchar(120)` (copia del nome al momento della consultazione)
    - `livello varchar(16) not null default 'COMPLETA' check (livello in ('ESSENZIALE', 'COMPLETA'))`
  - Permessi aggiunti a `ruolo_permesso`:
    - `CLIENTI_ESSENZIALE` a `COORDINATORE`, `SEGRETERIA`, `STAFF` (`ADMIN` ha sempre tutti i poteri).
    - `DISPOSITIVI` solo ad `ADMIN` (già implicito per `ADMIN` dal codice).
- **Dati demo:** `V1035__dati_demo_dispositivi.sql`
  - 3 dispositivi demo inventati: «Tablet atrio tornelli» (`ATTIVO`), «PC segreteria 1» (`ATTIVO`), «Tablet vecchio
    spogliatoi» (`REVOCATO`, motivo «Sostituito con nuovo tablet»).
  - Alcune consultazioni demo in `consultazione_scheda` (`ESSENZIALE` e `COMPLETA`) con `dispositivo_id` e
    `dispositivo_nome` valorizzati.

## 3. Contratti API / DTO

### 3.1 Gestione dispositivi e impostazioni (modulo `identita`, prefisso `/api/dispositivi-registrati`)

- **`GET /api/dispositivi-registrati`** · Permesso: `DISPOSITIVI`
  - Risposta `200`: lista ordinata (attivi, in attesa, revocati; poi per nome) di:
    `{ id, nome, postazione, impiantoId, impiantoNome, stato, codiceScadeIl, creatoIl, abbinatoIl, ultimoUsoIl, revocatoIl, motivoRevoca, eQuestoDispositivo }`
- **`POST /api/dispositivi-registrati`** · Permesso: `DISPOSITIVI`
  - Richiesta: `{ nome, postazione?, impiantoId? }` (`nome` obbligatorio, max 120 caratteri, trimmed)
  - Risposta `201`: `{ dispositivo: <DispositivoDto>, codice: "XXXX-XXXX", scadeIl: Instant }`
  - Crea il dispositivo in stato `IN_ATTESA`. Il codice viene mostrato **una sola volta**.
- **`PUT /api/dispositivi-registrati/{id}`** · Permesso: `DISPOSITIVI`
  - Richiesta: `{ nome, postazione?, impiantoId? }`
  - Risposta `200`: `<DispositivoDto>` (non consente di cambiare stato; 404 se inesistente; 400 se nome vuoto).
- **`POST /api/dispositivi-registrati/{id}/rigenera-codice`** · Permesso: `DISPOSITIVI`
  - Risposta `200`: `{ dispositivo: <DispositivoDto>, codice: "XXXX-XXXX", scadeIl: Instant }`
  - Valido per dispositivi `IN_ATTESA` o `REVOCATO` (riporta a `IN_ATTESA`, azzera revoca/token); su `ATTIVO` risponde `409`
    («Prima revoca il dispositivo, poi genera un nuovo codice.»).
- **`POST /api/dispositivi-registrati/{id}/revoca`** · Permesso: `DISPOSITIVI`
  - Richiesta: `{ motivo? }` (facoltativo, max 250 caratteri; validato sempre prima del caso idempotente, quindi oltre 250 caratteri dà `400` anche se il dispositivo è già `REVOCATO`)
  - Risposta `200`: `<DispositivoDto>` in stato `REVOCATO`, `token_hash = null`, `codice_abbinamento_hash = null`.
  - Se già `REVOCATO` con richiesta valida, idempotente (`200`). Revoca immediata dalla richiesta successiva.
- **`DELETE /api/dispositivi-registrati/{id}`** · Permesso: `DISPOSITIVI`
  - Risposta `204` (ADR 0030: si elimina sempre; le consultazioni passate tengono `dispositivo_nome`).
- **`POST /api/dispositivi-registrati/abbina`** · Qualsiasi utente dello staff autenticato (non account famiglia)
  - Richiesta: `{ codice }` (accetta minuscolo, spazi e trattini; normalizzato in 8 caratteri alfanumerici maiuscoli)
  - Comportamento:
    - Codice valido, stato `IN_ATTESA`, `codice_scade_il > now`: genera token 256 bit, salva hash, imposta `ATTIVO`,
      `abbinato_il = now`, `ultimo_uso_il = now`, azzera `codice_abbinamento_hash`, aggiunge header `Set-Cookie: LEONE_DISPOSITIVO=<token>; Path=/api; HttpOnly; SameSite=Lax; Max-Age=31536000` (+ `Secure` se `COOKIE_SECURE=true`).
    - Risposta `200`: `{ id, nome, postazione, impiantoId }`.
    - Codice inesistente o già usato → `400` («Codice non valido o già usato. Chiedi a un amministratore di generarne uno nuovo.»).
    - Codice scaduto → `400` («Il codice è scaduto. Chiedi a un amministratore di generarne uno nuovo.»).
    - Rate limit: vale **per account autenticato** (non per IP condiviso in NAT); dopo 5 tentativi falliti in una finestra scorrevole di 10 minuti → `429` («Troppi tentativi: riprova tra qualche minuto.») fino alla scadenza della finestra; un abbinamento riuscito azzera il contatore.
- **`POST /api/dispositivi-registrati/scollega-questo`** · Qualsiasi utente autenticato
  - Cancella solo il cookie `LEONE_DISPOSITIVO` (`Max-Age=0`) dal browser corrente, senza modificare né revocare il dispositivo lato server (la revoca resta riservata a chi ha `DISPOSITIVI`).
  - Risposta `204`.
- **`GET /api/dispositivi-registrati/impostazioni`** · Permesso: `DISPOSITIVI`
  - Risposta `200`: `{ richiediDispositivoSchedaCompleta: boolean, durataCodiceOre: number }`
- **`PUT /api/dispositivi-registrati/impostazioni`** · Permesso: `DISPOSITIVI`
  - Richiesta: `{ richiediDispositivoSchedaCompleta: boolean, durataCodiceOre: number }` (`durataCodiceOre` tra 1 e 24, altrimenti `400`)
  - Risposta `200`: impostazioni salvate.
- **`GET /api/me`** (estensione retrocompatibile):
  - Aggiunge `dispositivo`: `{ id, nome, postazione, impiantoId } | null` e `richiediDispositivoSchedaCompleta: boolean`.

### 3.2 Scheda essenziale (Livello 2) e registro consultazioni (modulo `clienti`)

- **`GET /api/clienti/{id}/essenziale`** · Permesso: `CLIENTI_ESSENZIALE` oppure `CLIENTI`
  - Regole di accesso:
    - Se l'utente ha solo `CLIENTI_ESSENZIALE` (non `CLIENTI`): **deve** arrivare da un dispositivo registrato `ATTIVO`
      (cookie `LEONE_DISPOSITIVO` valido), altrimenti `403` («Per aprire la scheda essenziale serve un dispositivo registrato della società.»).
    - Se l'utente ha `CLIENTI`: se `richiediDispositivoSchedaCompleta == true` e l'utente non è `ADMIN` e non ha
      `DISPOSITIVI`, richiede comunque un dispositivo registrato `ATTIVO` (altrimenti `403`).
    - Se il dispositivo ha un `impiantoId` e l'utente non ha il permesso su quell'impianto → `403`.
  - Registra sempre una riga in `consultazione_scheda` con `livello = 'ESSENZIALE'`, `dispositivo_id` e `dispositivo_nome`.
  - Risposta `200`:
    ```json
    {
      "persona": { "id": "...", "nome": "...", "cognome": "...", "dataNascita": "...", "eta": 11, "minorenne": true },
      "certificato": { "stato": "VALIDO|SCADUTO|MANCANTE|NON_VALIDO", "tipo": "...", "scadenza": "..." },
      "tesseramento": { "valido": true, "stagione": "2026/27" },
      "abbonamenti": [{ "id": "...", "tipo": "...", "corso": "...", "dal": "...", "al": "...", "residui": null, "sospesoOggi": false }],
      "turni": [{ "corso": "...", "giorno": "...", "inizio": "...", "fine": "..." }],
      "tutori": [{ "nome": "...", "cognome": "...", "relazione": "...", "telefono": "...", "delegatoRitiro": true }]
    }
    ```
    *Privacy:* mai esporre codice fiscale, indirizzo, email promozionali, importi/debiti/pagamenti, borsellino, note mediche
    o consensi nella risposta essenziale.
- **`GET /api/clienti/{id}`** (scheda completa, comportamento aggiornato):
  - Quando `richiediDispositivoSchedaCompleta == false`: identico a oggi, registra `consultazione_scheda` con
    `livello = 'COMPLETA'` e `dispositivo_id` / `dispositivo_nome` (se presente, altrimenti `null`).
  - Quando `richiediDispositivoSchedaCompleta == true`: se l'utente **non** è `ADMIN` e **non** ha `DISPOSITIVI`, e manca
    un dispositivo registrato `ATTIVO` → `403` («La società consente la scheda cliente completa solo dai dispositivi registrati.»)
    e **non** scrive in `consultazione_scheda`.
  - Stesso vincolo anche sulle modifiche della scheda cliente (`POST/PUT /api/clienti/**`) quando l'impostazione è accesa.
- **`GET /api/clienti/consultazioni`** · Permesso: `DISPOSITIVI` oppure `CLIENTI`
  - Query params facoltativi: `dispositivoId`, `personaId`, `limite` (default 50, max 200).
  - Risposta `200`: lista ordinata per `istante desc` di:
    `{ id, personaId, personaNome, consultataDaId, consultataDaNome, istante, livello, dispositivoId, dispositivoNome }`
    (mostra la copia `dispositivoNome` anche dopo eliminazione del dispositivo).

## 4. Casi limite da provare (`tester` in scatola nera)

1. **Ciclo vita dispositivo:** creazione (`IN_ATTESA`) → abbinamento con codice (case-insensitive, con/senza trattino) → cookie `LEONE_DISPOSITIVO` impostato → `GET /api/me` mostra il dispositivo → secondo utilizzo dello stesso codice rifiutato (`400`).
2. **Scadenza codice:** con `orologio.alle(...)` oltre `durata_codice_ore`, abbinamento rifiutato (`400` codice scaduto); `rigenera-codice` crea codice nuovo funzionante; `rigenera-codice` su `ATTIVO` dà `409`.
3. **Revoca immediata:** dopo `POST .../revoca`, una richiesta col vecchio cookie non è più riconosciuta come dispositivo registrato (`GET /api/me` ha `dispositivo: null`, `GET /api/clienti/{id}/essenziale` da staff dà `403`).
4. **Eliminazione con storico (ADR 0030):** dopo consultazione da dispositivo «Tablet atrio», eliminazione del dispositivo (`204`), `GET /api/clienti/consultazioni` conserva `dispositivoNome = "Tablet atrio"`.
5. **Rate limit:** 5 codici errati consecutivi → al 6° tentativo `429`.
6. **Livello 2 e minimizzazione:** `staff@demo.leone` senza dispositivo → `403` su `/essenziale` e `403` su `/api/clienti/{id}`; con dispositivo attivo → `200` su `/essenziale`, assenza di campi sensibili/finanziari, riga `ESSENZIALE` in `consultazione_scheda`; comunque `403` su scheda completa `/api/clienti/{id}`.
7. **Vincolo opzionale scheda completa:** con `richiediDispositivoSchedaCompleta = false`, `segreteria@demo.leone` apre `/api/clienti/{id}` senza dispositivo (`200`); acceso (`true`), `segreteria@demo.leone` senza dispositivo riceve `403`, con dispositivo attivo riceve `200`, mentre `admin@demo.leone` senza dispositivo continua a ricevere `200` (anti-auto-blocco).
8. **Permessi:** `staff` e `segreteria` ricevono `403` su `/api/dispositivi-registrati` (GET/POST/PUT/DELETE/revoca/impostazioni); `durataCodiceOre` fuori 1–24 dà `400`.
9. **Isolamento test:** ripristinare sempre `impostazioni_sicurezza` (`false`, `1`) e permessi in `finally`.

## 5. Schermate frontend (Variante B scelta dall'utente)

- **Impostazioni › Sistema › Dispositivi registrati** (`#/dispositivi-registrati`, permesso `DISPOSITIVI`), indicizzata in `lib/impostazioni.ts`:
  - Card «Regole di sicurezza» con interruttore «Scheda cliente completa solo su dispositivi registrati» e «Tempo per abbinare il dispositivo» (`1–24 ore`, default `1 ora`) + `BarraSalva`.
  - **Variante B:** elenco a sinistra (con ricerca, filtro stato e riga tratteggiata «Aggiungi un dispositivo…») + pannello dettaglio a destra con stato, azioni (modifica, nuovo codice con conferma `cloro`, revoca a due tocchi, elimina a due tocchi) e ultime consultazioni del dispositivo selezionato; accesso anche al registro completo delle consultazioni (inclusi i dispositivi eliminati).
  - Foglio «Nuovo dispositivo» → mostra una sola volta codice `XXXX-XXXX` + QR.
- **Abbinamento di questo dispositivo** (da «Il mio account» e da link diretto `#/registra-dispositivo?codice=...`), visibile a qualsiasi utente dello staff.
- **Scheda essenziale (Livello 2)** (`#/clienti/<id>/essenziale`, raggiungibile dal Tornello / ricerca cliente per chi ha `CLIENTI_ESSENZIALE` su un dispositivo registrato), in sola lettura con badge del dispositivo attivo e nessuna azione di modifica.
- **File condivisi toccati:** `App.svelte`, `api.ts`, `lib/impostazioni.ts`, `routes/Impostazioni.svelte`, `routes/MioAccount.svelte`, `routes/Tornello.svelte`, `docs/adr/README.md`.
