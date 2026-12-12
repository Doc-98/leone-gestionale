# Brief delle funzioni in corso

Ogni lavoro grande o con test incrociati tra Claude e Antigravity parte da un brief salvato qui (`docs/brief/<funzione>.md`).

Il brief serve a due cose:
1. dare a chi implementa (backend/frontend) un riferimento corto e completo senza rileggere tutta la conversazione;
2. permettere all'altro agente di scrivere i **test incrociati in scatola nera** (`tester`) leggendo solo il brief e l'ADR, senza guardare il codice di produzione.

## Ciclo di vita

1. Prima di scrivere codice, chi progetta crea `docs/brief/<funzione>.md` sul branch (o su `main` se prepara il lavoro).
2. Chi implementa finisce codice e propri test, poi scrive **«pronto per i test»** nell'issue GitHub **«Lavori in corso»** e **non fa altri push** finché i test incrociati non sono arrivati.
3. L'altro agente fa `git pull --ff-only`, legge solo il brief e l'ADR, aggiunge commit di **soli file di test** sullo stesso branch e aggiorna l'issue.
4. Una volta unita la PR su `main`, le decisioni stabili restano nell'ADR e il brief si elimina (così la cartella resta leggera e priva di specifiche vecchie).

## Modello rapido

```markdown
# Brief · <Titolo breve>

Fonte delle regole: ADR <NNNN>.

## Obiettivo e schermate
- Cosa cambia e per chi; eventuali mockup scelti dall'utente.

## Dati e migrazioni
- Numero riservato nell'issue «Lavori in corso» (`V<n>`, demo `V10xx`), tabelle/colonne toccate.

## Contratti API / DTO
- Endpoint, metodi, permessi richiesti, forma di richiesta e risposta, codici di errore.

## Regole e casi limite (per `tester`)
- Casi normali, confini, permessi (chi sì / chi 403), comportamenti con impostazioni spente, errori attesi.

## File condivisi toccati
- Es. `App.svelte`, `api.ts`, `docs/design-system/aree/<area>.md`.
```
