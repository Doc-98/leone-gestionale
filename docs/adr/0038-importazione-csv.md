# ADR 0038 · Importazione guidata da CSV

Stato: accettata · 2026-12-14

## Contesto

Una società sportiva che passa a Leone Gestionale (es. da TeamSystem Wellness o da fogli Excel) ha bisogno di portare nel sistema l'anagrafica dei clienti insieme ai braccialetti, ai certificati medici e ai tesseramenti della stagione in corso, senza riscrivere centinaia di schede a mano.
I file CSV esportati da gestionali diversi (o da report diversi dello stesso gestionale) non hanno mai intestazioni fisse, possono usare separatore `;` o `,`, codifica UTF-8 o Windows-1252 (Excel italiano), date `GG/MM/AAAA` o `AAAA-MM-GG` e seriali dei braccialetti in decimale a 10 cifre oppure in esadecimale (ADR 0004).

Allo stesso tempo:
- l'operazione deve restare semplice per un amministratore non tecnico;
- non va mai scritto nulla nel database prima di un'anteprima chiara;
- i dati sanitari non vanno mai importati (del certificato entrano solo tipo e scadenza, come da `docs/regole-dominio.md`);
- lo storico contabile (pagamenti/ricevute/movimenti borsellino passati) resta fuori da un importatore generico per evitare rischi su strutture multi-tabella troppo specifiche.

## Decisione

### 1. Modulo Spring Modulith dedicato (`importazione`)

Nasce il modulo `it.leonexiii.gestionale.importazione`, senza nuove migrazioni di database e senza dipendenze inverse: nessun altro modulo dipende da `importazione`.
`importazione` interagisce con gli altri moduli solo attraverso le loro facciate pubbliche:
- `identita.Persone` (ricerca per codice fiscale o nome+cognome+data di nascita, creazione persona, aggiornamento anagrafica e contatti);
- `accessi.Braccialetti` (normalizzazione codice, controllo titolare, assegnazione senza cauzione automatica);
- `clienti.Clienti` (registrazione certificato, tesseramento della stagione, appartenenza a gruppo esistente);
- `societa.Societa` (elenco stagioni e prefisso file per il modello CSV).

Accesso riservato a chi ha il permesso **`IMPOSTAZIONI`** (che include automaticamente gli `ADMIN`, in quanto permesso `potere`).

### 2. Contratti API (`/api/importazione`)

1. `GET /api/importazione/modello` — scarica il modello CSV pronto per Excel italiano (`;`, BOM UTF-8, `\r\n`, ADR 0034) con tutte le colonne supportate e una riga di esempio fittizia.
2. `POST /api/importazione/anteprima` — riceve la richiesta JSON (righe già parsate oppure testo CSV grezzo + mappatura colonne + strategia duplicati `SALTA` / `COMPLETA_VUOTI` + `stagioneId` opzionale) e restituisce un'anteprima **senza scrivere nulla nel DB**:
   - riepilogo numerico (`totaleRighe`, `nuovi`, `aggiornabili`, `saltati`, `errori`, `braccialetti`, `certificati`, `tesseramenti`, `gruppi`);
   - dettaglio per ogni riga (`numeroRiga`, `stato`: `NUOVO` | `AGGIORNA` | `SALTA` | `ERRORE`, `persona`, `dettaglio`, `errore`, `valoriOriginali`).
3. `POST /api/importazione/esegui` — esegue l'importazione validata riga per riga in transazioni isolate (`REQUIRES_NEW`): una riga con errore su qualsiasi campo (anagrafico o collegato, es. braccialetto già assegnato o gruppo inesistente) viene **scartata interamente** senza creare persone parziali e senza bloccare le altre righe valide. Richieste strutturalmente invalide (lista `righe` vuota, `mappatura` vuota o senza `nome`+`cognome`/`codiceFiscale`, `stagioneId` inesistente, `duplicati` non riconosciuto) rispondono `400 Bad Request` senza scrivere nulla. Restituisce il consuntivo finale e l'elenco delle righe scartate (per scaricare il CSV degli scarti lato frontend).

### 3. Regole di abbinamento e gestione duplicati

- **Campi supportati** (chiavi canoniche nella mappatura):
  - Obbligatori (salvo che si aggiorni una persona già esistente trovata per `codiceFiscale` con strategia `COMPLETA_VUOTI`): `nome`, `cognome`.
  - Anagrafica: `codiceFiscale`, `dataNascita`, `sesso`, `luogoNascita`, `indirizzo`, `cap`, `citta`, `provincia`, `nazione`, `email`, `telefono`, `note`.
  - Collegati opzionali sulla stessa riga:
    - `braccialetto`: normalizzato come al tornello (`Codici.normalizza`, 10 cifre decimali → 8 hex maiuscolo). Assegnato **senza addebitare cauzione** (il cliente lo possedeva già nel vecchio gestionale). Se il braccialetto è già attivo su un'altra persona → errore sulla riga. Se è già attivo sulla stessa persona → ignorato senza errore.
    - `certificatoScadenza` (+ `certificatoTipo` opzionale: `NON_AGONISTICO` default, `AGONISTICO`, `PROVVISORIO`; mai note cliniche/sanitarie). Ignorato se la persona ha già un certificato identico per tipo e scadenza.
    - `tesseramentoPagatoIl` (o flag booleano `tesseramento`: `si`/`sì`/`s`/`true`/`1`/`x`/`ok`/`pagato`/`attivo`/`yes`/`y`, oppure una data valida; `no`/`n`/`false`/`0`/`non pagato`/`da pagare`/vuoto = non registra nulla) associato alla `stagioneId` scelta (default: stagione in corso oggi). Ignorato se la persona ha già un tesseramento valido per quella stagione.
    - `gruppo`: nome di un gruppo attivo già configurato in Impostazioni › Dati, stagioni e gruppi (ricerca case-insensitive). Se il gruppo non esiste → `ERRORE` sull'intera riga; se la persona è già nel gruppo → ignorato senza duplicati.
- **Identificazione di persona già esistente:**
  1. Per **Codice Fiscale** normalizzato (prioritario e univoco).
  2. In assenza di CF nel CSV, per **`nome + cognome + dataNascita`** (case-insensitive, solo se `dataNascita` è presente e c'è esattamente 1 corrispondenza in anagrafica; se esistono più omonimi nati lo stesso giorno → `ERRORE` con invito a indicare il Codice Fiscale, senza modificare nessuna persona).
- **Strategia per chi esiste già (scelta dall'utente nel passo 2):**
  - `SALTA` (default): la riga viene saltata, nulla viene modificato.
  - `COMPLETA_VUOTI`: compila **solo i campi oggi vuoti** in anagrafica/contatti (mai sovrascrive valori esistenti) e aggiunge eventuali braccialetto, certificato, tesseramento e gruppo mancanti. Permette anche di caricare un secondo CSV (es. solo `Codice Fiscale + Braccialetto` o `Codice Fiscale + Scadenza certificato`).

### 4. Interfaccia utente (Variante A — 4 passi guidati)

- Nuova pagina in **Impostazioni › Sistema › Importazione dati** (`#/importazione`, permesso `IMPOSTAZIONI`, registrata nell'indice di ricerca `lib/impostazioni.ts`).
- **4 passi guidati** con barra di avanzamento:
  1. **Carica il CSV** (drag & drop o selettore file, max 5 MB; riconoscimento automatico UTF-8 / Windows-1252 e separatore `;` / `,`; pulsante «Scarica modello CSV» nella barra).
  2. **Abbina le colonne** (precompilazione automatica tramite sinonimi italiani, 3 valori di esempio per colonna, scelta strategia duplicati e stagione per i tesseramenti).
  3. **Anteprima** (nessuna scrittura sul DB: riepilogo a 4 riquadri + elenco dettagliato di tutte le righe con filtro *Tutte / Errori / Valide* + conferma «Importa N righe valide»).
  4. **Riepilogo** (esito finale + «Scarica CSV delle righe scartate» + «Nuova importazione» + link ai Clienti).

## Conseguenze

- Nessuna migrazione DB; nessun conflitto con `campagne` o altri moduli.
- Il parser CSV e le regole di riconoscimento automatico delle colonne vivono in moduli puri facilmente testabili (Java + TypeScript).
- La società può migrare da TeamSystem Wellness o da Excel in autonomia, in sicurezza e senza perdere o sovrascrivere dati inseriti in segreteria.
