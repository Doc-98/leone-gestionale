# Passaggio di consegne · dalla sessione cloud a Claude Code in locale (12/12/2026)

Note che finora stavano solo nella conversazione. Dopo la PR di setup (`setup/ottimizzazione-agenti`) la nuova
sessione sposta in `CLAUDE.md` quello che manca e poi elimina questo file.

## Come vuole lavorare Vincenzo

- Risposte e resoconti **sintetici**: un solo resoconto completo alla fine di ogni area, non tanti piccoli durante il
  lavoro. Lo stesso vale per i resoconti dei subagenti (brief che chiedono al massimo 4–5 righe).
- Domande all'utente con AskUserQuestion, nella forma **«com'è oggi / cosa cambia / perché»**, con una raccomandazione
  come prima opzione. Nessuna variante di mockup si sceglie senza di lui.
- Aggiornare `main` sempre con **PR → controlli verdi → merge** (chi fa il merge lo stabilisce la PR di setup).
- `qa-visuale` lavora **in sola lettura** sui dati demo: apre e chiude, non conferma né salva.
- **App delle famiglie in pausa** (decisione del 06/12/2026): si progetta il software dello staff pensando a una futura
  app famiglie, ma la si costruisce più tardi.
- Le regole di interfaccia sono nel design system (nessuna etichetta va a capo a 320/390/834/1194/1440 in chiaro e
  scuro, un solo `btn-primary` per vista, conferme a due tocchi rosse o cloro, «Elimina/Rimuovi» mai «Togli», importi
  a due decimali verso il cliente, ecc.): seguirle, non reinventarle.

## Dove riprendere

1. Riallinearsi a `main` e leggere `CLAUDE.md` aggiornato e l'issue GitHub «Lavori in corso».
2. Prossimo lavoro: **Campagne fase 4** → `docs/brief/campagne-fase-4.md`. Si parte dal mockup breve dei posti liberati
   (designer → scelta dell'utente), poi brief per backend, frontend e tester.
3. Lavoro in parallelo con Antigravity: aree diverse, numeri di migrazione e ADR prenotati nell'issue, test incrociati
   dal brief.

## Ambiente

- Monorepo: `backend/` (Spring Boot, Flyway, Spring Modulith; `./mvnw -B -ntp verify`), `frontend/` (Svelte 5 + Vite;
  `npm run check && npm test && npm run build`), `desktop/` (Tauri).
- Demo: profilo `demo`, account `admin@ / segreteria@ / coordinatore@ / staff@demo.leone`, password `demo1234`.
  Un database demo **nuovo** (quello della sessione cloud era vecchio e non caricava V1031–V1033).
- Avvio backend demo: `SPRING_PROFILES_ACTIVE=demo DB_URL=jdbc:postgresql://localhost:5432/<db> DB_USER=… DB_PASSWORD=… java -jar backend/target/gestionale-0.1.0-SNAPSHOT.jar`;
  frontend: `npx vite` in `frontend/`.
- Test del backend senza Docker: `TEST_DB_ESTERNO=true` con `DB_URL` su un Postgres esterno (meglio uno schema privato
  per ogni giro); con Docker valgono i Testcontainers come in CI.
- Commit con le righe `Co-Authored-By` e `Claude-Session` indicate dall'ambiente; mai segreti né dati reali di minori.
