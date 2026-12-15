# ADR 0040 · Cambio operatore rapido con PIN sui dispositivi registrati (Fase 2)

Stato: accettata · 2026-12-15

## Contesto

L'ADR 0003 e l'ADR 0036 (Fase 1) hanno introdotto i dispositivi registrati della società (tablet all'atrio, PC in
segreteria) e la scheda cliente essenziale di Livello 2 con registro di ogni consultazione (`consultazione_scheda`).
Su un dispositivo condiviso tra più operatori durante la giornata, rifare ogni volta il logout e l'accesso completo con
email e password è scomodo: il rischio concreto è che gli operatori lascino aperto l'account del collega precedente,
falsando il registro delle consultazioni e mescolando permessi diversi.

## Decisione

### 1. Schema e dati demo (`V54` + `V1036`)

- **`V55__pin_operatore.sql`:**
  - `account`: aggiunge `pin_hash varchar(100)` (hash delegato `{bcrypt}...`, mai in chiaro) e `pin_impostato_il timestamptz`.
  - `impostazioni_sicurezza`: aggiunge `blocco_inattivita_minuti integer not null default 10 check (blocco_inattivita_minuti between 0 and 60)` (`0` = blocco automatico spento).
- **`V1036__dati_demo_pin.sql`:** imposta il PIN demo `1234` su `admin@demo.leone`, `coordinatore@demo.leone`,
  `segreteria@demo.leone` e `staff@demo.leone` (lasciando senza PIN `giulia@demo.leone` per verificare entrambi i casi).

### 2. Gestione del PIN personale

- Ogni utente autenticato può impostare, cambiare o rimuovere il proprio PIN personale di **4–6 cifre numeriche**
  (`^\d{4,6}$`) da **Il mio account**, confermando sempre con la propria **password attuale**:
  - `PUT /api/me/pin` (`{ passwordAttuale, pin }`) → `204` (`400` se password errata o formato PIN non valido).
  - `POST /api/me/pin/rimuovi` (`{ passwordAttuale }`) → `204` (`400` se password errata).
- Chi ha il permesso **`ACCOUNT`** può azzerare il PIN di un collega che l'ha dimenticato da **Account e ruoli** (con
  la stessa protezione `proteggiAdmin` già usata per password/disattivazione, senza mai poter leggere il PIN):
  - `POST /api/account/{id}/azzera-pin` → `204` (idempotente se l'account non aveva PIN).
- `GET /api/me` espone `haPin: boolean` e `bloccoInattivitaMinuti: number`. `GET /api/account` espone `haPin: boolean`.

### 3. Cambio operatore rapido solo su dispositivi registrati (Variante A)

- **Solo su un dispositivo registrato `ATTIVO`** (cookie `LEONE_DISPOSITIVO` valido risolto da `DispositivoFilter`).
  Senza dispositivo registrato o su dispositivo revocato, entrambi gli endpoint rispondono `403`.
- **`GET /api/dispositivi-registrati/operatori`** (accessibile anche senza sessione utente attiva, purché con cookie
  `LEONE_DISPOSITIVO` attivo):
  - Restituisce `{ dispositivo, bloccoInattivitaMinuti, operatori: [{ accountId, nome, cognome, iniziali, ruolo }] }`.
  - Include solo account `attivo = true`, `haPin = true`, `deveCambiarePassword = false`, con almeno un ruolo valido
    oggi compatibile con `dispositivo.impiantoId` (se limitato a un impianto). **Zero email né altri dati sensibili.**
- **`POST /api/dispositivi-registrati/cambia-operatore`** (`{ accountId, pin }`, protetto da CSRF come `/api/auth/login`,
  accessibile anche senza sessione utente attiva purché con cookie `LEONE_DISPOSITIVO` attivo):
  - Rate limit dedicato per `accountId`: **5 PIN errati** in finestra scorrevole di **10 minuti** → `429`; azzerato su
    accesso PIN riuscito o su cambio/azzeramento del PIN.
  - Se account inesistente/disattivo/senza PIN/con password temporanea/fuori impianto o PIN errato → `401` («PIN non valido.»).
  - Se valido: invalida/ruota l'ID di sessione (`changeSessionId` contro session fixation), sostituisce il
    `SecurityContext` con il nuovo `Utente`, registra `ultimoAccesso`, lascia intatto il cookie `LEONE_DISPOSITIVO` e
    risponde `200` con il nuovo `Me`.

### 4. Blocco automatico per inattività (Opzione A)

- Configurabile in **Impostazioni › Sistema › Dispositivi registrati** (`bloccoInattivitaMinuti`, `0–60`, default `10`).
- Attivo **solo** quando il browser gira su un dispositivo registrato `ATTIVO` e `bloccoInattivitaMinuti > 0`.
- Allo scadere dell'inattività il frontend chiude realmente la sessione lato server (`POST /api/auth/logout`), lasciando
  intatto il cookie `LEONE_DISPOSITIVO`: compare subito la schermata «Chi sta usando questo dispositivo?» (griglia nomi
  + tastierino PIN 4–6 cifre, con link «Accedi con email e password»).

## Conseguenze

- Ogni consultazione della scheda cliente su un tablet/PC condiviso è sempre attribuita all'operatore reale che ha
  appena inserito il proprio PIN.
- Due colleghi possono scegliere lo stesso PIN senza saperlo e senza rischio di aprire per errore il profilo altrui.
- Nessuna nuova dipendenza tra moduli Spring Modulith: tutto resta in `identita` e `config`.
