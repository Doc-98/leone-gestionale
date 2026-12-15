# Brief · Cambio operatore rapido con PIN e blocco inattività (ADR 0040)

Fonte delle regole: **ADR 0003**, **ADR 0036**, **ADR 0040**.
Questo brief definisce contratti e casi limite per implementazione e **test incrociati in scatola nera** (backend JUnit/Spring + frontend Vitest). Una volta unita la PR su `main`, si elimina.

## 1. Migrazioni e dati demo (prenotati su #68)

- **Schema:** `V54__pin_operatore.sql` (fine riga LF)
  - `account.pin_hash varchar(100)`, `account.pin_impostato_il timestamptz`
  - `impostazioni_sicurezza.blocco_inattivita_minuti integer not null default 10 check (blocco_inattivita_minuti between 0 and 60)`
- **Demo:** `V1036__dati_demo_pin.sql` (fine riga LF)
  - PIN demo `1234` su `admin@demo.leone`, `coordinatore@demo.leone`, `segreteria@demo.leone`, `staff@demo.leone`.
  - `giulia@demo.leone` resta senza PIN (per testare account senza PIN).

## 2. Contratti API

### 2.1 Gestione PIN personale e lato admin
- **`GET /api/me`** (estensione retrocompatibile): aggiunge `haPin: boolean` e `bloccoInattivitaMinuti: number`.
- **`PUT /api/me/pin`** · Autenticato
  - Body: `{ passwordAttuale, pin }` (`pin` 4–6 cifre numeriche `^\d{4,6}$`)
  - `204` se valido (salva hash BCrypt, azzera eventuali fallimenti PIN dell'account).
  - `400` se `passwordAttuale` mancante/errata o `pin` non valido (es. <4 cifre, >6 cifre, lettere/spazi).
- **`POST /api/me/pin/rimuovi`** · Autenticato
  - Body: `{ passwordAttuale }`
  - `204` se password corretta (azzera `pin_hash` e `pin_impostato_il`, idempotente se già senza PIN); `400` se password errata/mancante.
- **`GET /api/account`** (permesso `ACCOUNT`): ogni `AccountDto` aggiunge `haPin: boolean`.
- **`POST /api/account/{id}/azzera-pin`** · Permesso `ACCOUNT`
  - `204` (idempotente; azzera PIN e fallimenti PIN); `403` senza `ACCOUNT` o se un non-admin tenta di azzerare il PIN di un admin; `404` se account inesistente.

### 2.2 Impostazioni sicurezza dispositivi
- **`GET /api/dispositivi-registrati/impostazioni`** / **`PUT /api/dispositivi-registrati/impostazioni`** · Permesso `DISPOSITIVI`
  - Aggiunge `bloccoInattivitaMinuti: number` (ammesso `0..60`, default `10`; `< 0` o `> 60` → `400`).
  - Retrocompatibile: se `bloccoInattivitaMinuti` è omesso/null in `PUT`, mantiene il valore corrente.

### 2.3 Operatori e cambio operatore su dispositivo registrato
- **`GET /api/dispositivi-registrati/operatori`** · Accessibile **anche senza sessione utente**, richiede cookie `LEONE_DISPOSITIVO` attivo.
  - Senza dispositivo registrato attivo (o revocato) → `403`.
  - Con dispositivo registrato attivo → `200`:
    `{ dispositivo: { id, nome, postazione, impiantoId }, bloccoInattivitaMinuti, operatori: [{ accountId, nome, cognome, iniziali, ruolo }] }`.
  - Elenca solo account attivi, con PIN impostato, senza password temporanea (`deveCambiarePassword = false`), con almeno un ruolo valido oggi compatibile con `dispositivo.impiantoId` (se limitato). **Nessuna email esposta.**
- **`POST /api/dispositivi-registrati/cambia-operatore`** · Protetto da CSRF, accessibile **anche senza sessione utente**, richiede cookie `LEONE_DISPOSITIVO` attivo.
  - Body: `{ accountId, pin }`.
  - Senza dispositivo registrato attivo (o revocato) → `403`.
  - Rate limit per `accountId`: dopo 5 PIN errati in finestra scorrevole di 10 minuti → `429` («Troppi tentativi di PIN: riprova tra qualche minuto o accedi con email e password.»). Un accesso PIN riuscito (o cambio/azzeramento PIN) azzera il contatore.
  - Account inesistente, disattivo, senza PIN, con password temporanea, fuori impianto o PIN errato → `401` («PIN non valido.»).
  - Successo → `200` con il nuovo `Me`, sessione HTTP sostituita/ruotata (`JSESSIONID`), `ultimoAccesso` aggiornato, cookie `LEONE_DISPOSITIVO` invariato.

## 3. Frontend e logica pura

- `lib/inattivita.ts` (logica pura testabile in node):
  - `creaControlloInattivita(minuti, suBlocco, opzioni?)`: restituisce `{ avvia(), segnalaAttivita(), ferma() }`; se `minuti <= 0` non arma alcun timer; altrimenti il timer parte con `avvia()`, chiama `suBlocco` una sola volta dopo `minuti * 60_000 ms` di inattività, viene rinviato da `segnalaAttivita()` (con throttle configurabile) e arrestato definitivamente da `ferma()`.
  - `pinValido(pin: string): boolean`: vero solo per `^\d{4,6}$`.
- `components/CambioOperatorePin.svelte` (Variante A): griglia operatori (`nome cognome` + ruolo) + tastierino numerico 4–6 cifre (touch + tastiera fisica) + pulsante «Accedi con email e password».
- `routes/MioAccount.svelte`: card «PIN per dispositivi condivisi» (`id="imp-pin"`) per impostare/cambiare/rimuovere il PIN con password attuale.
- `routes/AccountRuoli.svelte`: pillola «PIN attivo» e azione a due tocchi «Azzera il PIN» per chi ha `ACCOUNT`.
- `routes/DispositiviRegistrati.svelte`: campo «Blocco automatico per inattività» (`0–60 minuti`) nella card «Regole di sicurezza».
- `App.svelte`: su dispositivo registrato attivo, mostra il pulsante «Cambia operatore», attiva il timer di inattività (che chiama logout lasciando il cookie dispositivo) e, senza sessione attiva su un dispositivo registrato, propone `CambioOperatorePin` prima del login classico.

## 4. Casi limite da provare (`tester` in scatola nera)

1. **Senza dispositivo registrato:** `GET /api/dispositivi-registrati/operatori` e `POST /api/dispositivi-registrati/cambia-operatore` danno `403` sia da anonimi sia da utenti autenticati (e dopo revoca immediata tornano `403`).
2. **Cambio operatore riuscito (da autenticato e da anonimo dopo logout):** `staff` → `segreteria` con PIN `1234` su dispositivo attivo cambia davvero la sessione (`GET /api/me` restituisce `segreteria`, permessi di `segreteria`, cookie `LEONE_DISPOSITIVO` ancora attivo; la consultazione di una scheda si registra con `consultataDaId` uguale al `personaId` di `segreteria`).
3. **Filtro operatori:** `giulia@demo.leone` (senza PIN), un account disattivato e un account con `deveCambiarePassword = true` non compaiono in `/operatori` e ricevono `401` su `/cambia-operatore`; nessuna email compare nel JSON di `/operatori`.
4. **Impostazione/cambio/rimozione PIN e azzeramento admin:** password errata → `400`; PIN `123` / `1234567` / `12ab` → `400`; dopo `PUT /api/me/pin` il vecchio PIN dà `401` e il nuovo funziona; dopo `POST /api/me/pin/rimuovi` o `POST /api/account/{id}/azzera-pin` `haPin` torna `false` e il PIN non funziona più; non-admin non può azzerare il PIN di un admin (`403`).
5. **Rate limit PIN:** 5 PIN errati sullo stesso account → 6° tentativo (anche col PIN giusto!) dà `429`; un altro account sul medesimo dispositivo continua ad accedere normalmente; azzerare o cambiare PIN sblocca l'account.
6. **Impostazione `bloccoInattivitaMinuti`:** `0` e `60` accettati (`200`), `-1` e `61` rifiutati (`400`), ripristinare sempre a `10` in `finally`.
7. **Logica pura `lib/inattivita.ts` (Vitest):** `pinValido`, scatto dopo `N` minuti, reset su `segnalaAttivita()`, no-op con `0` minuti, arresto pulito con `ferma()`.
