# 0037 · Lettore NFC da scrivania nel programma per Windows (PC/SC ed emulazione tastiera)

**Contesto.** Le postazioni di tornello e segreteria usano lettori USB da scrivania, che rientrano in due famiglie:
(1) lettori **PC/SC** (Smart Card standard, es. ACR122U, ACR1252U, Omnikey, Identiv), che un browser non può interrogare
direttamente; (2) lettori in **emulazione tastiera** (HID), che scrivono il codice seguito da Invio ma finora funzionavano
solo se il cursore si trovava già dentro un campo di testo. Inoltre, i vecchi gestionali e i lettori fissi usano talvolta
i byte dell'UID in ordine standard (`04A1B2C3`) e talvolta invertito (`C3B2A104`).

**Decisione.**

- **PC/SC nativo in Tauri (`desktop/src-tauri/src/nfc.rs`).** Il programma per Windows usa il crate `pcsc` sopra
  Windows Smart Card (`winscard.dll`, nessun driver proprietario) per rilevare i lettori collegati e leggere il seriale
  del braccialetto tramite comando APDU standard `Get UID` (`FF CA 00 00 00`).
- **Comandi ed eventi autorizzati solo per il server configurato.** `lib.rs` espone quattro comandi
  (`lettori_nfc`, `stato_lettore_nfc`, `avvia_lettore_nfc`, `ferma_lettore_nfc`), autorizzati in `autorizza()` solo per
  il server salvato dall'utente (ADR 0006). Un thread in ascolto plug-and-play emette gli eventi Tauri `nfc-lettura`
  (`{ codice, lettore, istante }`) e `nfc-stato` (`{ attivo, lettore, lettori, ordineByte, ultimoCodice, errore }`) verso
  la finestra `principale`, con debounce di 2,5 secondi sullo stesso braccialetto appoggiato (come `lib/nfc.ts`).
- **Ordine dei byte configurabile per PC.** L'utente può scegliere **Standard** (default) oppure **Invertito** dal
  pannello «Lettori» (scelta salvata in `localStorage` per quel PC e passata a `avvia_lettore_nfc`). L'inversione opera
  sui byte dell'UID prima della formattazione esadecimale maiuscola senza separatori.
- **Emulazione tastiera anche fuori dal campo (opzionale).** Nel pannello «Lettori» un interruttore locale (di base
  spento, ricordato per quel browser/PC) abilita la cattura delle raffiche veloci dello scanner USB tastiera (caratteri
  esadecimali/alfanumerici ravvicinati entro 60 ms seguiti da `Enter` quando il fuoco non è su `input`/`textarea`/`select`).
  Se tra due tasti passa più di 60 ms, il buffer precedente viene scartato e riparte dal nuovo carattere (ignorando così
  la digitazione manuale lenta). Funziona sia nel programma per Windows sia nel browser.
- **Un solo canale nel frontend.** Sia le letture PC/SC (Tauri) sia quelle da emulazione tastiera globale confluiscono
  nello stesso canale di ascolto del telefono-lettore (`lettoreTelefono.ascolta(...)`), così funzionano subito nel
  **Tornello**, in **Assegna un braccialetto** e nella **ricerca Clienti** senza duplicare logica nelle pagine.

**Conseguenze.**
- Nessuna modifica allo schema del database né al backend Java.
- La CI di Windows (`.github/workflows/desktop.yml`) compila il crate `pcsc` nativamente sul runner Windows (`winscard.lib`
  è incluso nell'SDK di Windows).
- La logica pura (parsing risposta APDU, inversione byte UID, debounce, rilevatore raffica tastiera) è coperta da test
  unitari Rust (`cargo test`) e Vitest senza richiedere hardware NFC fisico.
