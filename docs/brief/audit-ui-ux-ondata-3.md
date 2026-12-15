# Brief · Audit UI/UX Ondata 3 (Rifiniture Corsia 2.0 & Scalabilità)

Questo brief definisce comportamenti attesi e casi limite per i **test incrociati in scatola nera** di Ondata 3 (solo frontend, nessuna migrazione DB, nessun cambio API backend). Una volta unita la PR su `main`, si elimina.

## 1. Obiettivo e componenti

1. **Overlay scorciatoie da tastiera (`?`) — `components/Scorciatoie.svelte`, `App.svelte`, `CommandPalette.svelte`:**
   - Premendo `?` (senza Ctrl/Meta/Alt, fuori da `<input>`, `<textarea>`, `<select>`, `contentEditable` e senza un altro `Foglio` modale o `CommandPalette` aperto) si apre/chiude il foglio `Scorciatoie da tastiera` (`role="dialog"`, `dalBasso`).
   - È apribile anche dalla Command Palette (`Ctrl+K` → «Scorciatoie da tastiera»).
   - `Escape` chiude il foglio; le voci mostrate si adattano a desktop (`[`, `Alt+1–9`) e ai permessi (`/` per chi ha `CLIENTI` o `BRACCIALETTI`).
2. **Toggle rapido Densità (`Comoda ⇄ Compatta`) + estensione a griglie e tabelle — `components/ToggleDensita.svelte`, `app.css`:**
   - Montato nella testata della Directory in `Clienti.svelte` e nella barra di `PerPersona.svelte`.
   - Cliccando alterna `densita.scelta` tra `'comoda'` e `'compatta'`, aggiorna `document.documentElement.dataset.densita`, espone `aria-pressed={true|false}` e mostra un `Toast` con azione **Annulla** che ripristina la densità precedente.
   - In `:root[data-densita='compatta']`, `--tab-pad-y`, `--griglia-pad` e `--griglia-min-h` si riducono su `Tabella`, `GrigliaPostazioni`, `PerPersona`, `Corsi`, `Graduatoria`, `ImportazioneDati`.
3. **Barra di occupazione cromatica su Piano Vasca — `lib/piano.ts`, `components/OrarioGriglia.svelte`:**
   - `livelloCapienza(iscritti, posti)` (logica pura):
     - `null` se `posti == null || posti <= 0 || iscritti == null`;
     - altrimenti `{ perc: clamp(0..100, Math.round(iscritti / posti * 100)), stato }`:
       - `stato = 'pieno'` se `iscritti >= posti`
       - `stato = 'quasi'` se `perc >= 75`
       - `stato = 'ok'` se `perc < 75`
   - Su `OrarioGriglia.svelte` compare una barra sottile in fondo a ogni riquadro di tipo `LEZIONE` non spento con posti definiti, e il `title` include `iscritti/posti iscritti`.
4. **Raggruppamento collassabile in `PerPersona.svelte` (300 Staff):**
   - Chip toggle `Per mansione` (`aria-pressed`) nella barra di `PerPersona`.
   - Quando attivo, raggruppa le righe visibili per mansione principale della settimana (in ordine alfabetico; in coda il gruppo `Senza turni questa settimana`).
   - Ogni intestazione di gruppo è un pulsante con `aria-expanded` che comprime/espande le righe del gruppo e mostra il conteggio delle persone nel gruppo.
5. **Skeleton loaders estesi (`Scheletro.svelte`):**
   - Adottati nel caricamento iniziale di `Campagne.svelte`, `ListaAttesa.svelte`, `Percorsi.svelte` (mantenendo `role="status"`, `aria-busy="true"` e testo `Carico…`).

## 2. Casi limite da provare (`tester`)

- **`?` in `App.svelte`:** apre il dialog `Scorciatoie da tastiera`; non interviene se il fuoco è su `<input>` o se la Command Palette è aperta; un secondo `?` o `Escape` lo chiude.
- **`ToggleDensita`:** alternanza ripetuta + Undo dal `Toast` ripristina `data-densita` e `localStorage`.
- **`livelloCapienza`:** confini esatti `74%` (`ok`), `75%` (`quasi`), `99%` (`quasi`), `100%` (`pieno`), soprannumero (`12/10` → `perc: 100, stato: 'pieno'`), `0` posti → `null`.
- **`PerPersona` per mansione:** chi ha più turni in una mansione finisce nella mansione prevalente; chi ha 0 turni va in `Senza turni questa settimana` (sempre ultimo); comprimere un gruppo nasconde solo le sue righe lasciando visibili gli altri gruppi.
- **Coerenza statica:** `coerenza:static` = `0 errori · 0 avvisi`.
