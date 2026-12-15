# Brief · Importazione guidata da CSV (ADR 0038)

Fonte delle regole: **ADR 0038**, **ADR 0004** (codici braccialetto), **ADR 0034** (CSV Excel italiano), `docs/regole-dominio.md`.
Nessuna migrazione DB. Questo brief definisce contratti e casi limite per implementazione e **test incrociati in scatola nera** (backend JUnit/Spring + frontend Vitest). Una volta unita la PR su `main`, si elimina.

## 1. Permessi e confini di modulo

- Modulo backend dedicato `it.leonexiii.gestionale.importazione` (nessun altro modulo dipende da esso; verifica in `ModuliTest`).
- Tutti gli endpoint `/api/importazione/**` richiedono il permesso **`IMPOSTAZIONI`** (che include automaticamente `ADMIN`). Un utente senza `IMPOSTAZIONI` riceve `403`.

## 2. Contratti API (`/api/importazione`)

- `GET /api/importazione/modello`
  - Risponde `200 OK`, `Content-Type: text/csv; charset=utf-8`, `Content-Disposition` con `<prefisso>-importazione-modello-<data>.csv`, BOM UTF-8, separatore `;`, righe `\r\n`, intestazioni italiane canoniche + 1 riga di esempio fittizia.
- `POST /api/importazione/anteprima` e `POST /api/importazione/esegui`
  - Body JSON:
    ```json
    {
      "righe": [ { "numeroRiga": 2, "valori": { "Cognome": "Prova", "Nome": "Marco", ... } } ],
      "mappatura": { "Cognome": "cognome", "Nome": "nome", "Badge": "braccialetto" },
      "duplicati": "SALTA" | "COMPLETA_VUOTI",
      "stagioneId": "uuid-opzionale"
    }
    ```
  - Campi canonici accettati nella `mappatura`:
    `nome`, `cognome`, `codiceFiscale`, `dataNascita`, `sesso`, `luogoNascita`, `indirizzo`, `cap`, `citta`, `provincia`, `nazione`, `email`, `telefono`, `note`, `braccialetto`, `certificatoScadenza`, `certificatoTipo`, `tesseramento`, `gruppo`.
  - Risposta (`EsitoImportazione`):
    - `anteprima` (`boolean`: `true` per `/anteprima`, `false` per `/esegui`)
    - `totaleRighe`, `nuovi`, `aggiornati`, `saltati`, `errori`, `braccialetti`, `certificati`, `tesseramenti`, `gruppi`
    - `righe`: elenco di `{ numeroRiga, stato ("NUOVO"|"AGGIORNA"|"SALTA"|"ERRORE"), persona, dettaglio, errore, valori }`

## 3. Regole di dominio e casi limite (`tester` in scatola nera)

1. **Anteprima a secco:** `POST /api/importazione/anteprima` non deve scrivere nulla nel database (nessuna persona, braccialetto, certificato, tesseramento o appartenenza gruppo creata).
2. **Formati date e campi:**
   - Date accettate: `GG/MM/AAAA`, `G/M/AAAA`, `AAAA-MM-GG`, `GG-MM-AAAA`. Date impossibili o data di nascita nel futuro → `ERRORE` sulla riga.
   - Sesso accettato: `M`/`F`/`Maschio`/`Femmina` (case-insensitive) → `M`/`F`; altri valori → `ERRORE`.
   - Codice fiscale: normalizzato uppercase senza spazi; lunghezza diversa da 16 caratteri alfanumerici (secondo `CodiceFiscale.normalizza`) → `ERRORE`.
   - Braccialetto: `0983503556` (10 cifre decimali) → `3A9F12C4`; `04:a1:b2:c3` → `04A1B2C3`; assegnato **senza cauzione**; se già attivo su un'altra persona (in DB o in una riga precedente dello stesso CSV) → `ERRORE`.
   - Certificato: `certificatoScadenza` crea un certificato `NON_AGONISTICO` (di base) o `AGONISTICO` / `PROVVISORIO` se `certificatoTipo` lo indica; nessuna nota sanitaria; se la persona ha già un certificato con stessa scadenza e stesso tipo non lo duplica.
   - Tesseramento: `si`/`sì`/`s`/`true`/`1`/`x`/`ok`/`pagato`/`attivo` o una data valida registra il tesseramento per `stagioneId` (o la stagione in corso oggi se `stagioneId` è omesso), senza duplicarlo se già presente per quella stagione; valori esplicitamente negativi (`no`/`n`/`false`/`0`/`non pagato`/`da pagare`) o vuoti non registrano nulla.
   - Gruppo: nome di un gruppo attivo (case-insensitive); se il gruppo non esiste → `ERRORE` sulla riga; se la persona è già nel gruppo non duplica.
   - **Atomicità per riga:** se qualsiasi campo collegato (braccialetto già assegnato, certificato o gruppo non valido) è in errore, l'intera riga viene scartata (`stato = "ERRORE"`) senza creare la persona parzialmente.
   - **Richieste anomale:** `righe` vuota, `mappatura` vuota o incompleta, `stagioneId` inesistente o `duplicati` non valido rispondono `400 Bad Request` senza scrivere nulla nel DB.
3. **Duplicati e strategie:**
   - Riconoscimento: prima per `codiceFiscale`, altrimenti (se manca CF) per `nome + cognome + dataNascita` (solo se corrispondenza univoca; se ci sono più persone uguali → `ERRORE` senza modificare nessuna delle due).
   - Con `SALTA`: persona già esistente → stato `SALTA`, nessuna modifica in DB.
   - Con `COMPLETA_VUOTI`: persona già esistente → compila **solo i campi oggi null/vuoti** (mai sovrascrive email/telefono/indirizzo/dataNascita già presenti!) e aggiunge eventuali braccialetto/certificato/tesseramento/gruppo mancanti. Permette anche CSV senza `nome`/`cognome` purché `codiceFiscale` trovi una persona esistente.
   - Duplicati dentro lo stesso CSV (due righe con lo stesso CF): la prima viene elaborata, la seconda segue la strategia o (se due righe creano lo stesso nuovo CF) viene segnalata/gestita senza violare il vincolo univoco del DB.
4. **Isolamento errori:** in un file con 3 righe valide e 1 riga non valida, `esegui` importa le 3 righe valide e restituisce la 4ª in `righe` con `stato = "ERRORE"` e `errore` parlante in italiano.
5. **Frontend (`lib/importazioneCsv.ts` + `ImportazioneDati.svelte`):**
   - Parser CSV puro: gestisce `;` e `,`, campi tra virgolette con separatori o `""` escapati, BOM UTF-8, `\r\n` e `\n`, righe vuote saltate; file vuoto oppure con sole intestazioni senza righe di dati → errore chiaro.
   - Riconoscimento automatico intestazioni italiane (`Cognome`, `Nome`, `CF` / `Codice Fiscale`, `Data di nascita`, `Cellulare`, `Badge` / `Tessera` / `Braccialetto`, `Scadenza certificato`, `Tesseramento`, `Gruppo`, ecc.).
   - Generatore CSV degli scarti: usa il formato Excel italiano (`testoCsv`: tutte le celle tra virgolette, `;`, BOM UTF-8, `\r\n`) con colonna `Motivo errore` in testa (se `errore` è `null`, usa `"Errore"`) + colonne originali.
   - UI a 4 passi (`ImportazioneDati.svelte`): caricamento CSV → abbinamento colonne con esempi e scelta duplicati → anteprima senza scrittura → conferma ed esito con scaricamento scarti.
