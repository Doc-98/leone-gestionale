# Brief · Lettore NFC da scrivania nel programma Windows (ADR 0037)

Fonte delle regole: **ADR 0006**, **ADR 0017**, **ADR 0037**.
Nessuna migrazione DB né modifica al backend Java. Questo brief definisce contratti e casi limite per implementazione e
**test incrociati in scatola nera** (Rust `cargo test` e frontend Vitest). Una volta unita la PR su `main`, si elimina.

## 1. Obiettivo e scelte dell'utente

1. **PC/SC nativo in Tauri (`desktop/src-tauri`):** rilevare i lettori Smart Card USB (ACR122U, ACR1252U, Omnikey, ecc.)
   tramite `pcsc` / `winscard.dll`, leggere l'UID con APDU `FF CA 00 00 00` e inviare il codice normalizzato al frontend
   via eventi Tauri (`nfc-lettura`, `nfc-stato`).
2. **Ordine dei byte configurabile per PC:** `standard` (default, es. `[0x04, 0xA1, 0xB2, 0xC3]` → `04A1B2C3`) oppure
   `invertito` (`C3B2A104`), scelto nel pannello «Lettori» e salvato sul PC.
3. **Emulazione tastiera globale opzionale (browser + Windows):** interruttore locale (spento di base) che cattura
   raffiche rapide di caratteri seguite da `Enter` anche quando il fuoco non è in un campo di testo (`INPUT`/`TEXTAREA`/`SELECT`/`contentEditable`), ignorando la digitazione umana lenta.
4. **Canale unificato nel frontend:** tutti i codici (PC/SC, tastiera globale, telefono Android) passano dallo stesso
   ascoltatore (`lettoreTelefono.ascolta(...)`), servendo Tornello, Assegna braccialetto e Clienti.

## 2. Contratti Tauri (`desktop/src-tauri`)

Comandi invocabili solo dal server autorizzato (`autorizza()` in `lib.rs`):
- `lettori_nfc() -> Result<Vec<String>, String>`: elenco nomi dei lettori PC/SC collegati (lista vuota se nessun lettore
  o servizio Smart Card non avviato, con errore leggibile solo in caso di guasto reale).
- `stato_lettore_nfc() -> StatoLettoreNfc`: `{ attivo: bool, lettore: Option<String>, lettori: Vec<String>, ordineByte: "standard" | "invertito", ultimoCodice: Option<String>, errore: Option<String> }`.
- `avvia_lettore_nfc(lettore: Option<String>, ordine_byte: Option<String>) -> Result<StatoLettoreNfc, String>`: avvia
  l'ascolto in background (se già attivo riavvia con i nuovi parametri), riconosce plug-and-play, debounce `2500 ms`
  sullo stesso codice.
- `ferma_lettore_nfc() -> StatoLettoreNfc`: ferma il thread in ascolto in modo pulito.

Eventi emessi sulla finestra `principale`:
- `nfc-lettura`: `{ codice: string, lettore: string, istante: string }`
- `nfc-stato`: `StatoLettoreNfc`

API pubblica Rust per test in scatola nera (`leone_gestionale_lib::nfc`):
- `APDU_GET_UID`, `PAUSA_DEBOUNCE_MS`, `OrdineByte::{Standard, Invertito}`, `OrdineByte::da_testo(Option<&str>)`, `estrai_uid(&[u8], OrdineByte) -> Result<String, String>`, `FiltroDebounce::nuovo(Duration)` + `accetta(&str, Instant) -> bool`.

## 3. Contratti Frontend (`frontend/src/lib/`)

- `lib/dispositivi.ts`: wrapper Tauri per `lettoriNfc`, `statoLettoreNfc`, `avviaLettoreNfc`, `fermaLettoreNfc`,
  `ascoltaLettoreNfc` (ritorna no-op / `null` fuori da Tauri).
- `lib/lettoreScrivania.ts` (logica pura testabile in node):
  - `invertiByteCodice(codice: string): string`: inverte a coppie di byte esadecimali (`04A1B2C3` → `C3B2A104`; se
    lunghezza dispari o non esadecimale restituisce invariato).
  - `creaCatturaTastiera(suCodice, opzioni?)`: macchina a stati pura che accumula tasti singoli con intervallo massimo
    `maxIntervalloMs` (default `60 ms`; se trascorre una pausa `> maxIntervalloMs`, i caratteri precedenti vengono scartati
    e il buffer riparte dal nuovo tasto), lunghezza minima `minLunghezza` (default `4`, max `32`), conferma su `Enter`,
    normalizza con `normalizzaCodice`, applica `codiceValido` e debounce `pausaMs` (default `2500 ms`), ignora tasti con
    `ctrlKey`/`altKey`/`metaKey` e ignora quando il bersaglio è un campo modificabile (`INPUT`/`TEXTAREA`/`SELECT`/`contentEditable`).
- `components/LettoreTelefonoPc.svelte` (prop opzionale `compatto?: boolean`):
  - Pulsante chip di apertura: ruolo `button` con testo `Lettori` (o `Lettore collegato` / `Telefono collegato` / `Lettore tastiera attivo` / `In attesa del lettore…`), apre `region` «I lettori di questo PC».
  - Riga «Lettore da scrivania»:
    - Nel programma Windows: stato PC/SC, tendina lettore (se >1), gruppo «Ordine dei byte del lettore NFC» con pulsanti **Standard** / **Invertito** (`aria-pressed`), pulsanti **Attiva** / **Ferma** e «Aggiorna i lettori collegati», ultimo codice letto; ricorda stato attivo, lettore e ordine byte in `localStorage`.
    - Sempre (Windows + browser): interruttore `role="switch"` «Cattura tastiera fuori dai campi» (`aria-checked`) con fumetto «i».
  - Il chip «Lettori» mostra stato verde se è collegato il lettore PC/SC o il telefono o la cattura tastiera.

## 4. Casi limite da provare (`tester` in scatola nera)

1. **Parsing APDU (Rust):** risposta valida `[0x04, 0xA1, 0xB2, 0xC3, 0x90, 0x00]` → `Ok("04A1B2C3")` in `standard`,
   `Ok("C3B2A104")` in `invertito`; UID a 7 byte (`04112233445566` ↔ `66554433221104`); status word diverso da `90 00`
   (es. `63 00`) → `Err`; risposta troppo corta (`< 4` byte) → `Err`.
2. **Debounce (Rust + JS):** stesso codice entro `2500 ms` scartato; codice diverso entro `2500 ms` accettato subito;
   stesso codice dopo `>= 2500 ms` accettato di nuovo.
3. **Cattura tastiera (JS):** raffica `0983503556` + `Enter` con delta `15 ms` → emette `3A9F12C4` (normalizzazione
   decimale 10 cifre); digitazione umana lenta (`120 ms` tra tasti) + `Enter` → ignorata; raffica dentro un `<input>` o
   `<textarea>` → ignorata; sequenza troppo corta (`AB` + `Enter`) → ignorata; combinazioni `Ctrl+V` → ignorate.
4. **UI `LettoreTelefonoPc.svelte`:** fuori da Tauri non chiama comandi Tauri e mostra l'interruttore cattura tastiera;
   dentro Tauri mockato mostra i lettori PC/SC, consente di attivare/fermare e cambiare ordine byte `Standard`/`Invertito`.
