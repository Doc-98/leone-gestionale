# Leone Gestionale – istruzioni per le sessioni di lavoro

- Si lavora su più sessioni in parallelo: **prima di ogni lavoro riallineati con `main`** (`git pull --ff-only`) e
  controlla l'issue GitHub **«Lavori in corso» (#68)**.
- Lingua: codice di dominio, commenti, messaggi e documentazione in **italiano** (nomi come `Turno`, `persona_id`).
  Termini tecnici standard (controller, repository, DTO) restano in inglese.
- Architettura e decisioni: `docs/architettura.md`, `docs/modello-dati.md` e `docs/adr/`. Una decisione nuova e
  importante → un nuovo ADR.
- Backend: monolite modulare, un pacchetto per modulo sotto `it.leonexiii.gestionale`. Un modulo non legge le
  tabelle di un altro: usa le classi pubbliche dell'altro modulo (es. `identita.Persone`) o gli id.
- Lo schema si modifica **solo** con nuove migrazioni Flyway (`V<n>__descrizione.sql`), mai cambiando quelle già
  pubblicate. Dati demo in `db/demo` (profilo `demo`), solo persone inventate; scenari in `docs/scenari-demo.md`.
- Dati personali di minori: niente dati reali nel repository, nei test o negli screenshot.
- Orari «da calendario» come data + ora locale, fuso Europe/Rome.
- Verifica compatta prima di pubblicare: `scripts\verifica.cmd` (Windows) oppure `./scripts/verifica.sh` (Linux/cloud)
  con `backend`, `frontend`, `static` o `tutto` (stampano il percorso del log completo). Se si tocca Windows:
  `cargo build` in `desktop/src-tauri` (l'installer lo fa la CI su Windows).
- Regole di dominio e principi: `docs/regole-dominio.md`. Design system «Corsia»: `docs/design-system/README.md`
  (leggi solo i sottofile delle aree toccate).
- Stile con l'utente: risposte e resoconti **sintetici** (un solo resoconto completo a fine area, non tanti piccoli
  durante il lavoro); domande con AskUserQuestion nella forma «com'è oggi / cosa cambia / perché» con la
  raccomandazione per prima. App delle famiglie in pausa dal 06/12/2026 (progettiamo lo staff pensando alla futura
  app, senza costruirla ora).
- Regole di interfaccia: stanno nel design system, si seguono senza reinventarle (nessuna etichetta va a capo a
  320/390/834/1194/1440 px in chiaro e scuro, un solo `btn-primary` per vista, conferme a due tocchi rosse o cloro,
  «Elimina/Rimuovi» mai «Togli», importi a due decimali verso il cliente, ecc.).
- Commit con le righe di attribuzione indicate dall'ambiente; mai segreti né dati reali di minori.

## Ambiente locale

- Monorepo: `backend/` (Spring Boot, Flyway, Spring Modulith; `./mvnw -B -ntp verify`), `frontend/` (Svelte 5 + Vite),
  `desktop/` (Tauri). Postgres per lo sviluppo: `docker compose -f infra/docker-compose.yml up -d` (porta 5432,
  utente `gestionale`); ogni agente ha il suo database (vedi sotto).
- Demo: profilo `demo`, account `admin@ / segreteria@ / coordinatore@ / staff@demo.leone`, password `demo1234`.
  Se i dati demo non si caricano tutti, ripartire da un database demo nuovo invece di correggerlo a mano.
- Backend demo: `SPRING_PROFILES_ACTIVE=demo DB_URL=jdbc:postgresql://localhost:5432/<db> DB_USER=… DB_PASSWORD=…
  java -jar backend/target/gestionale-0.1.0-SNAPSHOT.jar` (porta con `SERVER_PORT`); frontend: `npx vite` in
  `frontend/` (porta e `BACKEND_URL` come sotto). Su Windows il backend acceso blocca `backend/target/*.jar` e fa
  fallire il `repackage` di `scripts/verifica`: avviare la demo da una copia del jar (fuori da `target/`).
- Test del backend senza Docker: `TEST_DB_ESTERNO=true` con `DB_URL` su un Postgres esterno (meglio uno schema privato
  per ogni giro); con Docker valgono i Testcontainers come in CI.

## Orchestrazione con i subagenti

La sessione principale fa da **orchestratore**: capisce la richiesta, decide, parla con l'utente, divide il lavoro e lo
ricompone. Il lavoro esecutivo va ai subagenti in `.claude/agents/`, ciascuno con il suo modello.

| Subagente | Modello | Quando |
|---|---|---|
| `architetto` | opus | ADR, piani che toccano più moduli, controllo dei principi, brief |
| `designer` | opus | Varianti di mockup sui canvas, dal design system |
| `backend` | sonnet | Migrazioni, servizi, controller, test d'integrazione → `scripts/verifica` |
| `frontend` | sonnet | Schermate e `src/lib` con Vitest → `scripts/verifica`; differenze dal mockup |
| `tester` | sonnet | Test in scatola nera dal brief/ADR, senza leggere l'implementazione |
| `qa-visuale` | sonnet | Controllo visivo in sola lettura sui dati demo: apre e chiude, non conferma né salva (2 foto + controlli JS su 5 larghezze × 2 temi) |
| `documentazione` | sonnet | Indice ADR, architettura, modello dati, scenari demo, design system |
| `revisore` | sonnet | Revisione di sola lettura del diff + coerenza mirata sulle schermate toccate |
| `coerenza` | sonnet | Giri periodici di coerenza su tutta l'app o intere aree (non su ogni PR) |
| `ricerca-dominio` | sonnet | Pratiche del settore per pagamenti, cassa, ricevute e simili |

**Come si procede**

1. **Piccole correzioni** (un testo, un colore, un bug evidente): le fa direttamente la sessione principale, senza
   subagenti.
2. **Lavoro medio** (modifica su un solo modulo, piccolo ritocco UI, lotto di coerenza): sessione principale + 1
   subagente esecutivo (`backend` o `frontend`) → `revisore` (o revisione incrociata). Niente fan-out sugli altri ruoli
   se non servono.
3. **Esplorazione e mockup**: restano nella sessione principale, che parla con l'utente. Il `designer` prepara le
   varianti; la sessione principale le presenta e fa scegliere l'utente. Nessuna variante si sceglie senza di lui.
4. **Lavoro grande**: `architetto` (piano, ADR e `docs/brief/<funzione>.md`) → `backend` e `frontend` in parallelo (più
   `tester` in scatola nera, anche sull'altro agente) → `qa-visuale` → `documentazione` → un solo giro di `revisore`
   (con `npm run coerenza:static` e controllo mirato sulle schermate toccate) → la sessione principale sistema,
   ricompone, fa il commit e riferisce all'utente.
5. **Aree amministrative** (soldi, cassa, ricevute): prima `ricerca-dominio`, poi `architetto`.

**Il brief di un subagente** deve stare in piedi da solo (il subagente non vede la conversazione) e chiedere un resoconto
sintetico (4–5 righe dove basta). Contiene obiettivo, scelte dell'utente, file/sottofile/ADR da leggere, vincoli, cosa
restituire e come verificarlo.

## Lavoro in parallelo con Antigravity

Claude e Antigravity condividono questo file, `docs/regole-dominio.md`, il design system e i ruoli in `.claude/agents/`
(Antigravity legge anche `GEMINI.md` e `.agents/skills/`).

- **Cartelle, DB e porte separati** (`git worktree` sullo stesso repository):
  - Claude: `..\leone-gestionale-claude`, DB `gestionale_claude`, backend `8080`, Vite `5173`.
  - Antigravity: `leone-gestionale`, DB `gestionale_agy`, backend `8081`, Vite `5174` (`BACKEND_URL=http://localhost:8081`).
- **Coordinamento live:** l'issue GitHub **«Lavori in corso» (#68)** (`gh issue view 68` / `gh issue edit 68`) elenca
  chi lavora su cosa, branch, aree, file condivisi (`App.svelte`, `api.ts`, `app.css`) e **numeri prenotati**. Prima di
  creare `V<n>`, `V10xx` o un ADR, prenotare lì il numero sequenziale successivo (niente intervalli saltati per Flyway;
  se due PR portano entrambe migrazioni, la seconda rinumera al rebase prima del merge).
- **Test incrociati sullo stesso branch:** ogni lavoro grande ha un brief in `docs/brief/<funzione>.md`. Chi implementa
  scrive **«pronto per i test»** nell'issue #68 e **non fa altri push** finché i test non ci sono. Chi scrive i test fa
  `git pull --ff-only`, legge solo brief e ADR, e committa solo file di test.
- **Riconciliazione dei test:** i file temporanei di specifica (`*.specifica*.test.ts`, `*Specifica*Test.java`) servono
  a validare la PR in scatola nera; prima del merge (o subito dopo) si portano i casi limite unici nel file di test
  canonico del modulo/componente e si elimina il file temporaneo. Niente file di test intestati a lotti o date
  (es. `*Lotto3*`, `*accessi4*`, `DecisioniDelCinqueDicembreTest`): ogni nuovo caso va nel file del dominio o componente.
- **Revisione incrociata:** per PR grandi o delicate (soldi, cassa, privacy, campagne), la revisione la fa l'agente
  opposto a chi ha scritto il codice.
- **PR e merge su `main`:** aprire una pull request quando l'utente lo chiede. Con la protezione di `main` attiva su
  GitHub (controlli `backend` e `frontend` verdi e branch aggiornato a `main`), chi ha aperto la PR la unisce dopo i
  test incrociati e i controlli verdi.

**Regole per tutti**

- **Solo la sessione principale fa commit e push**, dopo aver controllato lo stato di `main`. I subagenti scrivono file
  e riferiscono.
- `backend` e `frontend` lavorano in cartelle diverse e possono andare in parallelo; due subagenti non toccano mai gli
  stessi file nello stesso momento.
- Un subagente che trova una regola ambigua non indovina: lo scrive nel resoconto, e la sessione principale chiede
  all'utente.
