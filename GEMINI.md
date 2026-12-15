# Leone Gestionale – regole per Antigravity

Questo file integra senza duplicare le regole canoniche del progetto in [`CLAUDE.md`](CLAUDE.md),
[`docs/regole-dominio.md`](docs/regole-dominio.md), [`docs/design-system/README.md`](docs/design-system/README.md) e
[`.claude/agents/`](.claude/agents/). Leggi solo i documenti e sottofile pertinenti al compito.

## Invarianti sempre attivi

- **Riallineamento e coordinamento:** prima di ogni lavoro fai `git pull --ff-only` su `main` e controlla l'issue
  GitHub **«Lavori in corso» (#68)** (`gh issue view 68`). Aggiorna l'issue quando inizi, passi ai test o chiudi.
- **Ambiente locale dedicato ad Antigravity:** cartella `leone-gestionale`, DB demo `gestionale_agy`, backend porta
  `8081`, Vite porta `5174` (`BACKEND_URL=http://localhost:8081`). Non usare mai le porte/DB di Claude (`8080`/`5173`/`gestionale_claude`).
- **Lingua:** codice di dominio, commenti, messaggi e docs in **italiano** (termini tecnici standard in inglese).
- **Architettura e dati:** Spring Modulith (un modulo non legge le tabelle di un altro); schema modificato solo con
  nuove migrazioni Flyway `V<n>` (numero prenotato su #68); fuso `Europe/Rome`; zero dati reali di minori.
- **Verifica compatta:** usa `scripts\verifica.cmd` (o `./scripts/verifica.sh`) invece di log Maven/Vitest grezzi;
  per il frontend esegui anche `npm run --silent coerenza:static`.
- **Test incrociati e riconciliazione:** chi implementa scrive «pronto per i test» su #68 e non pusha altro finché non
  arrivano i test; chi scrive i test fa `git pull --ff-only`, legge solo `docs/brief/<funzione>.md` e l'ADR, e tocca
  solo file di test. Prima o subito dopo il merge, i casi unici dei file `*.specifica*`/`*Specifica*Test` vanno
  integrati nel file canonico del modulo/componente e il file temporaneo va eliminato (niente file intestati a lotti o date).
- **Stile e controllo:** resoconti sintetici; domande nella forma «com'è oggi / cosa cambia / perché» con raccomandazione
  per prima; mai scegliere mockup o indovinare regole ambigue al posto dell'utente; PR/merge secondo le regole di `CLAUDE.md`.
- **Ruoli specializzati:** per lavorare nei 10 ruoli del progetto (`architetto`, `designer`, `backend`, `frontend`,
  `tester`, `qa-visuale`, `documentazione`, `revisore`, `coerenza`, `ricerca-dominio`) usa la skill `leone-ruoli`.
