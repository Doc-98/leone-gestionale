# 0034 · Esportazioni, tabelle sul telefono e ordinamento: una regola per tutte le pagine

**Stato:** accettata (05/12/2026). Decisioni dell'utente della stessa data. Completa i componenti comuni dell'ADR 0028
e chiude tre punti di «Ancora da decidere» del design system.

## Contesto

Ogni pagina scaricava i suoi file a modo suo: nomi diversi («riepilogo-ore-…», «FOGLI ORE - …», «chiusure-…»), il
pulsante a volte nascosto e a volte spento, a volte nella barra e a volte nel «⋯». Le tabelle larghe (persone in attesa,
incassi) sul telefono si stringevano o perdevano colonne. Si ordinava solo nelle persone in attesa, con pulsanti propri.

## Decisione

- **Esportazioni.** Il file principale della pagina è un pulsante della `BarraPagina` («Scarica … (.csv)»); gli altri
  file della stessa pagina stanno nel «⋯». Se non c'è niente da scaricare il pulsante resta, spento.
- **Nome del file** `<prefisso>-<pagina>-<periodo>.<ext>`: `leone-incassi-2026-11.csv`, `leone-ore-2026-11.zip`,
  `leone-incassi-annullamenti-2026-11-01_2026-11-15.csv`. Il prefisso è la prima parola del nome della società
  (Impostazioni), in minuscolo e senza accenti; senza nome, `gestionale`. Il periodo è il mese (`AAAA-MM`), il giorno
  (`AAAA-MM-GG`) o due giorni uniti da `_`; una pagina senza periodo usa il giorno dell'esportazione. Un secondo file
  della stessa pagina aggiunge il suo nome dopo la pagina (`leone-ore-riepilogo-2026-11.csv`).
  Lo stesso nome lo danno il server (`Content-Disposition`) e i file fatti nel browser.
- **CSV per Excel italiano**: separatore `;`, virgola decimale, BOM UTF-8, righe `\r\n`.
- **Restano col loro nome i documenti**, che non sono esportazioni di una pagina: il foglio ore nel modello della
  società (`.xlsx`, anche dentro lo `.zip`), le ricevute e le chiusure di cassa in PDF.
- **Tabelle larghe**: sotto i 768 px ogni riga diventa una scheda (il nome in alto, gli altri valori sotto, su due
  colonne, ciascuno con la sua etichetta); da 768 px è una tabella. Il Listino resta com'è: scorre di lato con la prima
  colonna ferma.
- **Ordinamento**: una tabella con più di una colonna confrontabile si ordina toccando l'intestazione (freccia su o
  giù, il secondo tocco inverte, `aria-sort`). Con le righe a scheda l'ordine si sceglie da un menu «Ordina per» nella
  barra della pagina. L'ordine scelto resta su quel dispositivo, per account (`lib/preferenze.ts`). Un registro che ha
  senso solo in ordine di tempo (i movimenti della cassa con i contanti progressivi) non si ordina.
- Un componente comune fa le due cose: `Tabella.svelte` (tabella o schede, intestazioni ordinabili) con lo stato
  dell'ordine in `lib/ordine.svelte.ts`, che usa anche `MenuOrdina.svelte` nella barra.

## Conseguenze

- Le pagine non scrivono più a mano nomi di file, CSV e intestazioni ordinabili: usano `lib/file.ts`, `Tabella` e
  `lib/ordine.svelte.ts`. Le persone in attesa passano al componente comune; le altre tabelle ci passano quando si
  toccano (elenco nel design system).
- Il nome del file cambia per chi aveva abitudini sui vecchi nomi: è voluto.
- Il server legge il nome della società dalla classe pubblica `societa.Societa`; nessun modulo legge tabelle altrui.
