---
name: leone-ruoli
description: >-
  Use this skill when acting in or delegating one of the 10 Leone Gestionale
  project roles (architetto, designer, backend, frontend, tester, qa-visuale,
  documentazione, revisore, coerenza, ricerca-dominio) or running cross-model
  reviews, black-box tests, or visual QA alongside Claude.
---

# Leone Gestionale · Router dei ruoli per Antigravity

Le definizioni canoniche dei 10 ruoli vivono in `.claude/agents/<ruolo>.md` (fonte unica condivisa con Claude).
Prima di eseguire o delegare un ruolo, leggi **solo** il relativo file `.claude/agents/<ruolo>.md` e i sottofile di
documentazione strettamente necessari.

## Mappa dei ruoli e modelli in Antigravity

| Ruolo | File canonico | Esecuzione consigliata in AGY |
|---|---|---|
| `architetto` | `.claude/agents/architetto.md` | Sessione principale o subagente `Model: "inherit"` |
| `designer` | `.claude/agents/designer.md` | Sessione principale con artifact/HTML interattivo (mai scegliere la variante senza l'utente) |
| `backend` | `.claude/agents/backend.md` | Sessione principale o subagente `Model: "inherit"`; verifica con `scripts\verifica.cmd backend` |
| `frontend` | `.claude/agents/frontend.md` | Sessione principale o subagente `Model: "inherit"`; verifica con `scripts\verifica.cmd frontend` + `npm run --silent coerenza:static` |
| `tester` | `.claude/agents/tester.md` | Subagente dedicato (scatola nera: **non** passare né leggere il codice di produzione, solo `docs/brief/<funzione>.md` e ADR) |
| `qa-visuale` | `.claude/agents/qa-visuale.md` | Subagente `browser` (`Model: "flash"`), **sola lettura** sui dati demo su porta Vite `5174` / backend `8081` / DB `gestionale_agy`; controlli JS su `320/390/834/1194/1440` × chiaro/scuro + 2 foto di base (`1440×900` chiaro e `390×844` scuro) |
| `revisore` | `.claude/agents/revisore.md` | `Model: "inherit"` per PR grandi o revisione incrociata di PR di Claude; `Model: "flash"` per diff piccoli. Include coerenza mirata sulle schermate toccate |
| `coerenza` | `.claude/agents/coerenza.md` | Solo giri periodici: prima `npm run --silent coerenza:static`, poi subagente `Model: "flash"` sul solo sottofile d'area |
| `documentazione` | `.claude/agents/documentazione.md` | Subagente `Model: "flash"`; aggiorna `docs/scenari-demo.md`, `docs/modello-dati.md` e sottofile `docs/design-system/` |
| `ricerca-dominio` | `.claude/agents/ricerca-dominio.md` | Subagente `research` o `Model: "flash"` con `search_web` |

## Regole di risparmio token

1. Non caricare mai interi file grandi se serve solo una sezione: leggi intervalli mirati (`StartLine`/`EndLine`) di
   `docs/regole-dominio.md`, `docs/modello-dati.md`, `docs/scenari-demo.md` e solo i sottofile pertinenti di
   `docs/design-system/`.
2. Usa sempre `scripts\verifica.cmd` (Windows) o `./scripts/verifica.sh` (Linux) per evitare log Maven/Vitest lunghi.
3. Mantieni i resoconti dei subagenti brevi (4–5 righe dove basta).
