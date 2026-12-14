# Brief · Campagne di iscrizione, fase 4 (scorrimento, rinunce, acconto, attesa, chiusura)

Fonte delle regole: **ADR 0026** (sezioni 4, 7, 7b, 8, 9, 10, 13), **ADR 0018** parte 4 (recesso), **ADR 0031** (annulli a
catena), **ADR 0015** (liste d'attesa). Questo brief precisa ciò che l'ADR lascia aperto ed è il contratto per `backend`,
`frontend` e `tester` (anche Antigravity, che scrive i test in scatola nera leggendo solo questo file e gli ADR). Quando la
fase è unita, le regole stabili vanno nell'ADR 0026 (nuova sezione **7c «Regole della fase 4»**, più le righe nuove della
tabella §13) e questo file si elimina. **Non serve un ADR nuovo**: tutto sta dentro le decisioni dell'ADR 0026.

Stato al 14/12/2026. Numeri prenotati nell'issue #68: migrazione **V52** `scorrimento_e_attesa`, demo **V1034**.

## Dove siamo

- Fasi 0–3 unite su `main` (PR #59–#66): facciate `pianovasca.Iscrizioni` e `clienti.AbbonamentiListino`; periodi,
  campagne, riconferme (V47–V49, demo V1031); richieste nuove, codice di domanda, graduatoria, ricevuta (V50, V1032);
  griglia di assegnazione con bozze, avvisi e posti della campagna (V51, V1033). Revisione, foto e documentazione fatte.
- Ultimi ritocchi (#66): il 409 `POSTI_SOTTO_OCCUPATI` ha il testo scritto dal server; nelle card il segno positivo
  «Stesso orario del fratello» solo sui turni compatibili.
- Fase 4: mockup dello scorrimento scelto (variante B, sotto); il resto si fa senza mockup, come i fogli di oggi.

## Scelte dell'utente già prese

- **Rinuncia dopo aver accettato** = recesso (ADR 0018, parte 4): percentuale dalla regola «Recesso» della stagione;
  chi ha «Cambiare l'importo proposto» corregge l'**importo finale** (la percentuale proposta resta visibile accanto),
  con **nota obbligatoria** che resta nello storico del cliente e nel movimento del borsellino. Rimborso dove dice la
  regola (di base nel borsellino).
- **Scorrimento a mano**: la griglia mostra il primo in graduatoria che aveva indicato quel turno; «Proponi» crea la
  proposta di scorrimento (2 giorni di base). Niente scorrimento automatico né sorteggio.
- **Acconto**: impostazione della società, di base si conferma senza pagare; con acconto nasce l'abbonamento con la
  prima rata uguale all'acconto, la richiesta diventa «iscritta» quando la rata è pagata, altrimenti tutto si annulla
  con motivo automatico.
- Assegnazione con i pulsanti «Assegna», niente trascinamento; «Posti per i nuovi» si cambiano nella griglia.
- **Scorrimento, scelte del 14/12/2026** (mockup «Fase 4 · Posti liberati», varianti A/B del 14/12; variante da
  scegliere):
  - «Proponi» non invia subito: apre a destra un **pannello con la bozza** della proposta da rivedere e poi inviare.
  - Si può proporre anche un **turno che la famiglia non aveva scelto** (es. un turno molto vuoto quando i suoi sono
    pieni), con una **bozza diversa** in cui la segreteria spiega il motivo.
  - Chi viene **saltato resta in coda** nello scorrimento (non esce). La coda è solo l'elenco di lavoro di chi va
    ancora sistemato, nell'ordine della graduatoria: «Passa alla prossima» lo sposta in fondo alla coda con il segno
    «saltata», ma **non cambia la graduatoria** né la sua posizione. «Metti in lista d'attesa…» lo toglie dalla coda e
    lo manda subito in lista d'attesa con «aspetta fino al».
  - Con il canale «avvisata a voce» il pulsante della bozza dice **«Segna avvisata»** (come oggi), con l'email
    «Invia la proposta».
  - **Scelta la variante B** («Una persona alla volta»): al centro chi va sistemato, il suo corso, i turni con posto e
    le sue preferenze. Idea per il futuro, da fare solo se interessa: la variante A, riempire un corso o un turno alla
    volta invece di scorrere la graduatoria.
- Canvas dei mockup delle campagne: https://claude.ai/artifact/QR7beMnNFhid3wDCD1hhLf (varianti scelte: pagina A con
  le 6 fasi; Riconferme B + foglio A; Graduatoria A + Nuova richiesta B; griglia A su computer e tablet, C sul telefono;
  **scorrimento: pagina «scorrimento», variante B e riga «B · La bozza della proposta»**: tavole computer, turno non
  scelto, dopo l'invio, telefono, tema scuro).

## Obiettivo e schermate

I posti liberati si riassegnano una persona alla volta, nell'ordine della graduatoria; le rinunce dopo l'accettazione
rimborsano con la regola di recesso; con l'acconto la conferma diventa iscrizione solo a rata pagata; chi resta fuori
passa alle liste d'attesa con «aspetta fino al»; la campagna si chiude.

| Schermata | Nuova/cambiata | Riferimento |
| --- | --- | --- |
| **«Posti liberati»** `#/campagne/<id>/scorrimento?corso=&richiesta=` | nuova | mockup B (tavole sopra) |
| Pannello «Proponi un posto a …» (bozza della proposta di scorrimento) | nuovo | mockup B, riga «La bozza» |
| Foglio «Metti in lista d'attesa…» | nuovo | come i fogli di oggi |
| Foglio «Rinuncia» con il rimborso proposto e correggibile | nuovo | come «Termina oggi» con «Recesso» |
| Foglio «Chiudi la campagna» | nuovo | come i fogli di oggi |
| Pagina della campagna (6 fasi): fase «Scorrimento» con il numero da proporre e «Apri i posti liberati»; fase «Chiusura» con «Chiudi la campagna…» | cambiata | pagina A |
| Griglia: un turno con posti liberi e nessuna bozza mostra «Posti liberati» (apre la pagina col corso filtrato) | cambiata | griglia A/C |
| Liste d'attesa: voci da campagna con codice e «fino al», nell'ordine nuovo | cambiata | — |
| Impostazioni › Campagne e foglio della campagna: acconto; testo «scorrimento su un turno non scelto» | cambiata | — |
| Foglio «Risposta» (conferma) con l'acconto: abbonamento obbligatorio e «Acconto … € entro il …» | cambiato | — |

### La pagina «Posti liberati» (variante B)

- In alto: titolo «Posti liberati», filtro **Corso** («Tutti i corsi» o uno), contatore **«N da proporre»**.
- Al centro **la persona corrente**: chip di stato («Da proporre», o «Saltata»), nome, «7 anni · 15ª in graduatoria · 1
  volta a settimana · PIS27-K7QH4M», corso. Sotto, **«Turni con posto»**: ogni turno con giorno e orario, «N posti», il
  segno della preferenza («1ª scelta», «2ª scelta», «Qualsiasi turno») oppure «Non l'aveva scelto», gli avvisi della
  griglia (anche il segno positivo «Stesso orario del fratello», come in #66) e il pulsante **«Proponi»**. Prima le
  scelte con posto nell'ordine di preferenza, poi gli altri turni per giorno e ora. Se nessuna scelta ha posto, una riga
  «Le sue scelte, mer 17:00 e gio 17:45, sono piene». Sotto i turni: «La proposta scade …, dopo N giorni per
  rispondere», **«Passa alla prossima»** e **«Metti in lista d'attesa…»**.
- A lato (sotto sul telefono): **«Poi»** con le prossime 3 righe («Davide Esempio 16ª · Delfino Verde · lun 17:45»,
  oppure «· scelte piene»), «e altre N persone», poi le saltate («Sara Bozza saltata · 21ª · torna dopo gli altri»);
  **«Aspettano risposta»** (proposte aperte, «· N scade oggi»); **«Posti senza candidati»** (turni con posto che
  nessuno in coda ha scelto) con il pulsante per aprire la griglia del corso.
- **«Proponi»** non salva niente: apre il **pannello della bozza** (a destra su computer, foglio a tutta pagina sul
  telefono) e segna il turno «In bozza» nella card. Il pannello: «Proposta di scorrimento · mer 17:00–17:45 · 1ª scelta»
  (o «non scelto»), corso · volte · stagione; **A chi** (tutori che ricevono le comunicazioni, con l'email); **Come
  avvisare** «Email» / «Avvisata a voce» (selettore a 2); **Risponde entro il** (data, «Di base N giorni dall'invio»);
  con l'email **Anteprima del messaggio** (oggetto e testo resi dal server) con «Modifica il testo»; «Aggiungi una
  nota» (nota interna, non va alla famiglia); in fondo «Poi arriva Davide Esempio, 16ª in graduatoria», «Annulla» e il
  pulsante principale **«Invia la proposta»** (email) o **«Segna avvisata»** (a voce, con canale «Telefono» /
  «Sportello» e giorno).
- **Turno non scelto**: nel pannello il riquadro «Non era tra le sue scelte · Aveva scelto mer 17:00 e gio 17:45, oggi
  piene.» e il campo obbligatorio **«Perché questo turno»** (max 300, contatore «71/300», «Va nel messaggio alla
  famiglia»). L'anteprima si aggiorna con il motivo dentro.
- **Più volte a settimana**: il pannello raccoglie i turni («1 di 2 turni»): «Proponi» su un altro turno lo aggiunge;
  il pulsante principale si accende solo con tutti i turni (`volte`).
- **Dopo l'invio**: messaggio nella card «Proposta inviata a Chiara Prova per Nina · scade mer 07/07» (a voce:
  «Avvisata a voce … · scade …»), e al centro arriva la persona successiva. Se l'email non parte: avviso «L'email non è
  partita: avvisa la famiglia a voce o per telefono.».
- Differenza voluta dal mockup: il contatore dice «N da proporre» (nel mockup «2 di 7»), perché la coda cambia mentre si
  lavora e «n di N» non avrebbe un significato stabile.

## Dati e migrazioni

**V52 `scorrimento_e_attesa`** (una sola migrazione, la scrive il lotto backend A):

- `richiesta.saltata_il timestamptz` (null = non saltata) e indice `(campagna_id) where saltata_il is not null`.
- `richiesta_evento.tipo`: il check si rifà con i tipi nuovi **`SALTATA`, `IN_ATTESA`, `CHIUSA`, `RECESSO`** (oltre a
  quelli di oggi). L'evento `RECESSO` è la rinuncia dopo l'accettazione con i soldi; la rinuncia senza soldi resta
  `RINUNCIA`.
- `richiesta`: indice `(abbonamento_id) where abbonamento_id is not null` (l'acconto pagato cerca la richiesta
  dall'abbonamento).
- `impostazioni_campagne`: `acconto boolean not null default false`, `acconto_importo numeric(8,2)` con
  `check (acconto_importo > 0)` e `check (not acconto or acconto_importo is not null)`;
  `scorrimento_altro_oggetto varchar(200)` e `scorrimento_altro_testo text`, riempiti con il testo di partenza (sotto),
  poi `not null` con lo stesso check «non vuoto» degli altri testi.
- `campagna`: `acconto boolean not null default false`, `acconto_importo numeric(8,2)`, stessi check (copiati dalle
  impostazioni alla creazione; modificabili come le altre impostazioni della campagna).
- `attesa` (tabella di `pianovasca`, **senza chiave esterna verso `richiesta`**: nessun modulo dipende da `campagne`):
  `richiesta_id uuid`, `codice_domanda varchar(20)` (copia del codice, per mostrarlo senza leggere le tabelle delle
  campagne), `ordine_campagna int check (ordine_campagna >= 1)` (la posizione in graduatoria al momento del passaggio),
  `fino_al date`; indice `attesa (fino_al) where stato = 'IN_ATTESA' and fino_al is not null`. Il check dello `stato`
  si rifà con **`USCITA`** (uscita alla data «fino al») oltre a `IN_ATTESA`, `ISCRITTA`, `RINUNCIA`.
- Testo di partenza «scorrimento su un turno non scelto» (segnaposto di oggi più `{codice}` e `{motivo}`):
  oggetto `Un posto per {nome} nel corso {corso}`; testo
  `Buongiorno,\n\nabbiamo un posto per {nome} nel corso {corso} ({turno}).\n{motivo}\nPer accettarlo risponda entro il {scadenza}.\nCodice della domanda: {codice}.\n\nA presto,\n{societa}`.
- `{codice}` vale in tutti i testi delle campagne (vuoto per le riconferme, che non hanno codice). Il testo di partenza
  dello scorrimento di oggi resta com'è; la società può aggiungere `{codice}` dalle impostazioni.

**Demo V1034** (persone inventate, date relative a `current_date`, idempotente come V1033), nella campagna demo
aperta: un corso con **posti liberati** (una rinuncia e una scaduta) e almeno 5 persone in coda, di cui una che aveva
scelto solo turni pieni (per la bozza «non scelto») e una **saltata**; una proposta di scorrimento aperta che **scade
oggi**; una richiesta **iscritta con abbonamento e un pagamento** (per provare la rinuncia con rimborso); una richiesta
**in attesa** con le voci nelle liste d'attesa (codice e «fino al»). L'acconto resta spento nelle impostazioni demo
(non cambia le fasi già mostrate).

## Regole

### R1 · La coda dello scorrimento

- **Chi ci entra**: le richieste **nuove** della campagna in stato **`IN_GRADUATORIA`**, **senza una proposta che
  occupa** (niente bozza della griglia, niente proposta aperta), il cui corso ha **almeno un turno con posto** che la
  famiglia non ha rifiutato (`richiesta_turno_escluso`). «Con posto» = `liberi ≥ 1` contato come nella griglia (limite
  della campagna `campagna_turno`, occupati = continuano + proposte + bozze + altre campagne, la persona stessa non
  contata), oppure turno senza limite (`liberi` null). Turni validi nel periodo della campagna.
- **Non ci entrano**: riconferme (di nessuno stato), scadute, accettate, in attesa, rinunciate, chiuse, annullate, chi
  ha una bozza della griglia (aspetta l'invio dalla griglia).
- **Ordine**: corso per corso nell'ordine dei corsi della pagina della campagna (vedi Domanda D1); dentro il corso
  l'ordine della **graduatoria** del corso (sezione 6a, con la fotografia se c'è); poi **tutte le saltate**, in ordine di
  `saltata_il` (la saltata da più tempo prima). La posizione mostrata è sempre quella della graduatoria.
- **Saltata**: «Passa alla prossima» scrive `saltata_il = adesso` e un evento `SALTATA` (nota facoltativa). Su una già
  saltata lo riscrive (torna in fondo). **Non** cambia stato, posizione, categoria, fotografia. Il segno sparisce da
  solo quando la richiesta cambia stato (proposta, attesa, rinuncia, annullo…): il modello azzera `saltata_il` a ogni
  passaggio di stato. Se in coda c'è solo lei, resta la corrente con il segno «saltata».
- **Persona corrente**: la prima della coda, oppure quella indicata con `?richiesta=` se è in coda (se non lo è, la
  prima, senza errore).
- **Turni della persona corrente**: i turni del suo corso validi nel periodo, con posto, non rifiutati. Per ognuno:
  `preferenza` (1 = prima scelta) se è tra le preferenze; `scelto` = tra le preferenze o la richiesta ha «qualsiasi
  turno»; gli avvisi della griglia (`AvvisiAssegnazione`, stessi tipi e testi) e `stessoOrarioFratello`. Ordine: scelti
  per preferenza, poi non scelti per giorno e ora. `sceltePiene` = le preferenze senza posto (per la riga «Le sue scelte
  … sono piene»).
- **Posti senza candidati**: turni dei corsi filtrati con posto che nessuna richiesta in coda ha tra le preferenze (né
  ha «qualsiasi turno» nello stesso corso).
- **Aspettano risposta**: le proposte `APERTA` della campagna (tutti i tipi) nei corsi filtrati, e quante scadono oggi.

### R2 · La bozza e l'invio della proposta di scorrimento

- La bozza del pannello **non si salva**: è solo lato client; l'anteprima la calcola il server. Nessun posto è tenuto
  finché non si invia; l'invio ricontrolla tutto sotto il blocco (due persone sullo stesso posto: la seconda riceve
  `TURNO_PIENO`).
- **Turni**: esattamente `volte`, tutti diversi, del corso, validi, non rifiutati (`TURNO_ESCLUSO`), con posto
  (`TURNO_PIENO`, salvo `soprannumero: true` confermato, come in «Proponi un turno»).
- **Turno non scelto**: un turno è «non scelto» se non è tra le preferenze e la richiesta non ha «qualsiasi turno». Se
  almeno uno dei turni lo è, il **motivo è obbligatorio** (1–300 caratteri dopo `strip`), si usa il testo «scorrimento
  su un turno non scelto» con `{motivo}`, e il motivo va nello storico. Con tutti i turni scelti un motivo mandato è
  rifiutato (400), per non far credere che arrivi alla famiglia.
- **Scadenza di base**: oggi + `campagna.durata_scorrimento` (2 di base), allungata dai «giorni per rispondere» del
  gruppo come le altre proposte (vale il più lungo; vedi Domanda D2). Si può cambiare: non prima di oggi (400).
- **Testo**: senza oggetto e testo scritti vale il testo della campagna (scorrimento o scorrimento non scelto) con i
  segnaposto; scritti, servono entrambi non vuoti (400). Con un testo scritto il motivo resta obbligatorio se c'è un
  turno non scelto (va comunque nello storico).
- **Email**: servono destinatari (tutori che ricevono le comunicazioni, altrimenti la persona); senza indirizzo 409
  `SENZA_EMAIL` **prima** di salvare. L'email parte dopo il commit; se non parte la proposta resta e nello storico va
  la nota «L'email non è partita: avvisa la famiglia a voce o per telefono.» (come «Proponi un turno»).
- **A voce**: `canale` `TELEFONO` o `SPORTELLO` (400 altrimenti), `giorno` non nel futuro (400); la proposta nasce
  aperta e avvisata (`avvisata_come = A_VOCE`).
- **Effetto**: nasce una `proposta` di tipo **`SCORRIMENTO`**, numero successivo, `APERTA`, `inviata_il = adesso`,
  `scade_il`; la richiesta passa a `PROPOSTA` (e perde il segno «saltata»). Evento `INVIATA` (email) o `AVVISATA` (a
  voce) con nota: «Turno non scelto: <motivo>» se c'è, poi « · <nota>» se c'è la nota interna (max 300).
- Da qui la proposta di scorrimento segue le regole di oggi: risposta, rifiuto del turno, scadenza automatica,
  ripristino. Il ripristino non cambia: crea una proposta `NUOVA` con la scadenza della richiesta nuova, anche se
  quella scaduta era di scorrimento.

### R3 · «Metti in lista d'attesa…»

- Su una richiesta **nuova** `IN_GRADUATORIA` o `SCADUTA` (dalla coda o dal pannello della richiesta). Altri stati:
  409 `STATO_NON_VALIDO`. Riconferme: 409 `STATO_NON_VALIDO`.
- Il foglio propone i turni: le preferenze non rifiutate (con «qualsiasi turno», tutti i turni del corso validi); la
  segreteria può toglierne, almeno uno (400). Turni non del corso o non validi: 400.
- **«Aspetta fino al»** (vedi Domanda D4): data facoltativa, non prima di oggi (400); proposta di base l'ultimo giorno
  del periodo (o della stagione) della campagna. Nota facoltativa (max 300).
- **Effetto** (tutto o niente): la bozza della griglia, se c'è, sparisce; una voce in lista d'attesa per ogni turno
  scelto con `richiesta_id`, `codice_domanda`, `ordine_campagna` = posizione in graduatoria, `fino_al`; la richiesta
  passa a `IN_ATTESA` con `aspetta_fino_al`; evento `IN_ATTESA` con i turni nella nota. Se la persona era già in lista
  per quel turno, la voce esistente non si duplica: prende `richiesta_id`, codice, ordine e «fino al».
- La richiesta in attesa tiene la sua posizione in graduatoria (sezione 6a) ed esce dalla coda.

### R4 · Le liste d'attesa (modulo `pianovasca`)

- **Ordine** di una lista: (1) le voci da un **passaggio di livello**; (2) le voci **da una campagna**, per
  `ordine_campagna` e poi per data di aggiunta; (3) le altre per data di aggiunta (vedi Domanda D6). La posizione
  mostrata segue quest'ordine.
- **Uscita alla data**: un lavoro pianificato (pochi minuti dopo la mezzanotte, Europe/Rome, e all'avvio del server; ripeterlo
  non cambia niente) chiude le voci `IN_ATTESA` con `fino_al < oggi` (vale fino a fine giornata del «fino al»): stato
  `USCITA`, `chiusa_il`, evento della lista `USCITA` senza autore («dal gestionale»). Una voce senza `fino_al` non esce
  da sola. La richiesta della campagna **non cambia** (resta «in attesa», con «fino al» passato).
- La pagina «Liste d'attesa» mostra per le voci da campagna il **codice** e «fino al gg/mm», con il segno «Campagna»;
  lo storico della lista mostra «Uscita alla data».
- Tutto il resto delle liste d'attesa (avvisi, iscrizione dalla lista, rinuncia) non cambia.

### R5 · Rinuncia dopo l'accettazione = recesso

- Vale per una richiesta **`ISCRITTA`** o **`ACCETTATA` con un abbonamento** (con l'acconto). Una `ACCETTATA` senza
  abbonamento rinuncia come oggi (risposta «rinuncia», niente soldi). La risposta «rinuncia» di oggi su una richiesta
  iscritta o con abbonamento risponde 409 **`SERVE_RECESSO`** («usa «Rinuncia con rimborso»»).
- **Anteprima** (sola lettura): pagato davvero sull'abbonamento, percentuale e scaglione della regola «Recesso» della
  stagione dell'offerta **al giorno della rinuncia**, importo proposto, dove va (`BORSELLINO`, `DENARO`, `A_SCELTA`),
  se l'iscrizione è già iniziata e l'ultimo giorno. Regola spenta o abbonamento senza offerta: proposto 0 €, modo
  `BORSELLINO`. Oltre l'ultimo scaglione: 0%.
- **Correzione**: un importo diverso dal proposto richiede il permesso **«Cambiare l'importo proposto»** (`SCONTI`,
  altrimenti 403) e una **nota obbligatoria** (1–300, 400 se manca). Importo tra 0 e il pagato (400 fuori). La
  percentuale proposta resta visibile accanto all'importo corretto.
- **Dove va**: dove dice la regola; con `A_SCELTA` e importo > 0 il corpo deve dire `BORSELLINO` o `DENARO` (400).
  Nel borsellino: accredito in euro; in denaro: addebito negativo `RIMBORSO` «Da restituire in denaro» (come oggi).
- **Effetto** (una transazione, riga della campagna bloccata):
  - iscrizioni della richiesta: **non iniziate** (dal dopo oggi) si tolgono; **iniziate** finiscono il giorno della
    rinuncia (non prima del loro inizio);
  - abbonamento: recesso (rate non pagate annullate con la voce «Recesso», pagate in parte scendono al pagato); ultimo
    giorno = giorno della rinuncia, oppure, se non era iniziato, **il giorno prima dell'inizio** (zero giorni, vedi
    Domanda D7);
  - rimborso: l'importo finale; la descrizione del movimento (o dell'addebito) dice «Rimborso per recesso (40% di
    375,00 €)» e, se corretto, «…: 100,00 € invece di 150,00 € · <nota>»: così la nota resta nello storico del cliente;
  - proposta `ACCETTATA` → `RIFIUTATA`; richiesta → **`RINUNCIATA`**; evento **`RECESSO`** con canale, giorno, «per
    conto della famiglia», nota «Rimborso 100,00 € nel borsellino (proposto 150,00 €, 40%) · <nota>».
- Il posto liberato entra subito nello scorrimento (i posti si contano dalle iscrizioni e dalle proposte).
- Il recesso fatto dalla scheda del cliente libera il posto allo stesso modo; la richiesta resta «iscritta» (il modulo
  `clienti` non conosce le campagne).

### R6 · Acconto («Pagare per confermare»)

- Impostazione della società (Impostazioni › Campagne, permesso «Impostazioni della società») copiata nella campagna;
  nella campagna si cambia con «Campagne» come le altre impostazioni. Spento di base. Acceso richiede un importo > 0
  (400). Cambiarlo a campagna aperta vale per le conferme da lì in poi.
- **Conferma con acconto** (risposta `CONFERMA`, anche con `iscrivi`): serve l'abbonamento (`iscrivi.abbonamento` o il
  nuovo `abbonamento` del corpo; 400 se manca). Nasce l'abbonamento dal listino con le rate: **rata 1 = acconto**
  (al massimo il totale) con scadenza = `scade_il` della proposta (oggi se è già passata); le rate dopo vedi Domanda D3.
  Proposta `ACCETTATA` (tiene il posto, con i turni di `iscrivi` se dati), richiesta **`ACCETTATA`** con
  `abbonamento_id`; **nessuna iscrizione ancora**. Evento `CONFERMA`.
- **Acconto pagato**: quando la rata 1 risulta pagata del tutto, dopo il commit del pagamento e in una transazione sua,
  la campagna (riga bloccata) iscrive ai turni della proposta dal giorno di conto alla fine del periodo, senza utente
  («dal gestionale»), e la richiesta diventa **`ISCRITTA`** (evento `ISCRITTA`, nota «Acconto pagato il gg/mm»). Senza
  turni (posto nel livello) resta `ACCETTATA` con «acconto pagato»: «Iscrivi» dalla griglia non vende un secondo
  abbonamento. Se l'iscrizione non riesce, il pagamento **non si annulla mai**: la richiesta resta accettata con una nota
  nello storico, e il giro notturno ritenta.
- **Acconto non pagato** alla scadenza: con la scadenza automatica accesa, il giro di mezzanotte prende le proposte
  `ACCETTATA` di richieste con abbonamento e rata 1 **non pagata per niente** con `scade_il < oggi`: l'abbonamento si
  **annulla a catena** (ADR 0031: automatico, voce di sistema «Acconto non pagato», testo «Proposta scaduta il gg/mm/aaaa»;
  i suoi addebiti non pagati con lui), la proposta `SCADUTA`, la richiesta **`SCADUTA`** (evento `SCADUTA` senza autore,
  nota «Acconto non pagato»). Con la scadenza automatica spenta: «scaduta da N giorni» e «Segna scaduta» della
  segreteria fa lo stesso a suo nome. Rata 1 **pagata in parte**: nessun annullo automatico, resta per la segreteria
  (vedi Domanda D3).
- Annullare dopo il pagamento dell'acconto (pagamento annullato) non cambia la richiesta già iscritta.
- Senza acconto tutto resta come oggi («Conferma e iscrivi» iscrive subito).

### R7 · Chiusura della campagna

- Permesso **«Campagne»**; campagna `APERTA` (altrimenti 409 `CAMPAGNA_NON_APERTA`). Con `rimaste: ATTESA` e almeno
  una richiesta da mettere in lista serve **anche «Iscrizioni»** (mettere in lista d'attesa è un'azione delle
  iscrizioni; decisione dell'utente del 14/12/2026): senza, 403. Il foglio «Chiudi la campagna» lo dice prima di
  confermare (scelta «in attesa» spenta con il motivo, «Chiudi tutte» resta possibile).
- **Prima**: non devono esserci richieste `PROPOSTA` né `ACCETTATA` (in attesa di turno o d'acconto): 409
  **`PROPOSTE_APERTE`** con `quante` nel corpo; l'anteprima le elenca con i loro pulsanti.
- **Bozze** della griglia: si tolgono (le bozze delle riconferme diventano `RITIRATA`, quelle delle nuove spariscono).
- **Rimaste** = richieste `IN_GRADUATORIA`, `SCADUTA`, `DA_PROPORRE`. Scelta `rimaste`:
  - **`ATTESA`**: le **nuove** `IN_GRADUATORIA` e `SCADUTA` vanno in attesa come in R3 (turni = preferenze non rifiutate,
    o tutti con «qualsiasi turno»; `finoAl` facoltativo, uno per tutte); le **riconferme** rimaste diventano `CHIUSA`
    (vedi Domanda D5);
  - **`CHIUDI`**: tutte le rimaste diventano `CHIUSA`, evento `CHIUSA`.
- Poi `campagna.stato = CHIUSA`, `chiusa_il`, `chiusa_da`. Tutto in una transazione, riga bloccata. Una campagna chiusa
  è in sola lettura (come oggi: ogni azione risponde `CAMPAGNA_NON_APERTA` o `CAMPAGNA_CHIUSA`).

### R8 · Macchina degli stati: passaggi nuovi

`DA_PROPORRE → CHIUSA` (chiusura); `SCADUTA → IN_ATTESA`; `ACCETTATA → SCADUTA` (acconto non pagato);
`ISCRITTA → RINUNCIATA` (recesso). Gli altri restano come oggi (`IN_GRADUATORIA → IN_ATTESA`, `IN_ATTESA → PROPOSTA,
CHIUSA, ANNULLATA` esistono già).

### R9 · Blocco e permessi

- **Blocco della riga della campagna** (e dei turni del corso, come oggi) in ogni azione che cambia gli occupati o
  l'ordine di lavoro: invio dello scorrimento, «Passa alla prossima», attesa, rinuncia con recesso, conferma con
  acconto, acconto pagato, acconto non pagato, chiusura.
- Permessi (tutti controllati nel backend, impianto della campagna):

| Azione | Chi sì | Chi 403 |
| --- | --- | --- |
| Leggere la coda, l'anteprima della rinuncia e della chiusura | «Iscrizioni» o «Campagne» | istruttori, staff senza i due |
| Anteprima e invio dello scorrimento, «Passa alla prossima», «Metti in lista d'attesa…» | «Iscrizioni» | solo «Campagne» |
| Rinuncia con recesso | «Iscrizioni» | solo «Campagne» |
| … con importo corretto | in più «Cambiare l'importo proposto» | senza: 403 anche con «Iscrizioni» |
| Chiudere la campagna | «Campagne» | solo «Iscrizioni» |
| Acconto nelle impostazioni della società | «Impostazioni della società» | gli altri |
| Acconto nella campagna | «Campagne» | solo «Iscrizioni» |

## Contratti API / DTO

Rotte delle richieste di campagna sempre sotto `/api/campagne/richieste/{id}/…` (`/api/richieste/{id}` è delle
richieste dello staff). Date `AAAA-MM-GG`, orari `HH:MM`, importi con due decimali. Errori: 400 = dati non validi
(testo su due righe), 403 = permesso, 404 = non trovato, 409 = `codice` nel corpo (più i campi indicati).

### Scorrimento

`GET /api/campagne/{id}/scorrimento?corso=<uuid?>&richiesta=<uuid?>` → `Scorrimento`

```
Scorrimento {
  campagnaId, corsoId (filtro o null), statoCampagna, modificabile (aperta e «Iscrizioni»),
  totale,                               // quante persone in coda (contatore «N da proporre»)
  corsi: [{ corsoId, nome, colore, inCoda, liberi }],   // per il filtro: i corsi della campagna
  corrente: PersonaScorrimento | null,
  poi: [RigaCoda],                      // tutta la coda dopo la corrente, saltate in fondo
  aspettano: { proposte, scadonoOggi },
  postiSenzaCandidati: [{ lezioneId, corsoId, corso, giornoSettimana, inizio, fine, liberi }]
}
RigaCoda { richiestaId, personaId, nome, cognome, posizione, corsoId, corso, colore,
           primaSceltaConPosto: TurnoBreve | null, sceltePiene (bool), saltata (bool), saltataIl }
PersonaScorrimento {
  richiestaId, personaId, nome, cognome, eta, codice, posizione, categoria, corsoId, corso, colore,
  volte, qualsiasiTurno, saltata, saltataIl,
  turni: [TurnoScorrimento], sceltePiene: [TurnoBreve],
  destinatari: [{ personaId, nome, relazione, email }], conEmail,
  durataGiorni, scadenzaDiBase, gruppo: { nome, giorni } | null
}
TurnoScorrimento { lezioneId, giornoSettimana, inizio, fine, posti, liberi, preferenza (Integer, 1 = prima),
                   scelto (bool), stessoOrarioFratello (bool), avvisi: [Avviso] }
```

`POST /api/campagne/richieste/{id}/scorrimento/anteprima` (sola lettura) corpo `{ turni, scadeIl?, motivo? }` →
`{ oggetto, testo, nonScelto (bool), serveMotivo (bool), scadeIl, destinatari, poi: { richiestaId, nome, posizione } | null }`.
Non controlla i posti (lo fa l'invio); 400 per turni non validi; con `nonScelto` e motivo vuoto rende il testo con
`{motivo}` vuoto e `serveMotivo: true`.

`POST /api/campagne/richieste/{id}/scorrimento` corpo
`{ turni, modo: "EMAIL"|"A_VOCE", canale?, giorno?, scadeIl?, oggetto?, testo?, motivo?, nota?, soprannumero? }` →
`EsitoScorrimento { richiestaId, nome, scadeIl, modo, email: "INVIATA"|"NON_INVIATA"|"NON_PARTITA"|null, destinatari: [nome] }`.
Errori: 400 (turni, motivo, testo, canale, giorno, scadenza, nota), 409 `STATO_NON_VALIDO` (non in coda: non nuova, non
in graduatoria, o con una proposta che occupa), `TURNO_PIENO` {lezioneId}, `TURNO_ESCLUSO` {lezioneId}, `SENZA_EMAIL`,
`CAMPAGNA_NON_APERTA`. Il frontend dopo l'esito rilegge la coda.

`POST /api/campagne/richieste/{id}/salta` corpo `{ nota? }` → `204`. 409 `STATO_NON_VALIDO` se non è in coda.

### Attesa

`POST /api/campagne/richieste/{id}/attesa` corpo `{ turni, finoAl?, nota? }` → `Dto.Richiesta` (dettaglio di oggi, con
`aspettaFinoAl`). Errori: 400 (turni vuoti o non del corso, `finoAl` passato, nota), 409 `STATO_NON_VALIDO`,
`CAMPAGNA_NON_APERTA`.

Liste d'attesa (`pianovasca`, rotte di oggi): `VoceAttesa` aggiunge `richiestaId`, `codiceDomanda`, `finoAl`,
`daCampagna` (bool); l'ordine è quello di R4. `AttesaDiPersona` (scheda cliente) aggiunge `finoAl`.

### Rinuncia con recesso

`GET /api/campagne/richieste/{id}/rinuncia/anteprima?giorno=<data?>` →
`{ abbonamentoId, pagato, percentuale, scaglioneFinoAl, proposto, modo, regolaAccesa, iscrizioneIniziata, ultimoGiorno, puoCorreggere }`.
409 `STATO_NON_VALIDO` se la richiesta non è iscritta né accettata con abbonamento.

`POST /api/campagne/richieste/{id}/rinuncia` corpo
`{ canale, giorno?, nota?, rimborso: { importo?, nota?, modo? } }` → `Dto.Richiesta`. `canale` come la risposta (non
`APP`), `giorno` non futuro; `importo` null = il proposto. Errori: 400 (canale, giorno, importo fuori 0…pagato, nota della
correzione mancante, modo mancante con `A_SCELTA`), 403 (correzione senza `SCONTI`), 409 `STATO_NON_VALIDO`,
`CAMPAGNA_NON_APERTA`.

`POST /api/campagne/richieste/{id}/risposta` con `esito: "RINUNCIA"` su richiesta iscritta o con abbonamento → 409
`SERVE_RECESSO`.

### Acconto

- `Dto.Impostazioni` e `Dto.CampagnaInput`/`Dto.Campagna`: `acconto` (bool), `accontoImporto` (numero o null).
  `Dto.Testi`: `scorrimentoNonScelto { oggetto, testo }`; salvarlo senza `{motivo}` nel testo → 400.
- `Dto.RispostaInput`: campo nuovo `abbonamento: AbbonamentoIscrivi` (per la conferma con acconto senza `iscrivi`).
- `Dto.Richiesta` e `Dto.RigaRichiesta`: `acconto: { importo, scadenza, stato: "DA_PAGARE"|"IN_PARTE"|"PAGATO" } | null`,
  `saltataIl`, `aspettaFinoAl`. `Dto.AzioniRichiesta`: `rinunciaConRimborso`, `attesa`, `salta`.
- `Dto.Azioni` della campagna: `scorrimento` (c'è qualcuno in coda e «Iscrizioni»), `chiudi` («Campagne» e aperta).

### Chiusura

`GET /api/campagne/{id}/chiusura/anteprima` →
`{ proposteAperte: [RigaRichiesta], bozze, rimaste: { nuoveInGraduatoria, nuoveScadute, riconferme }, finoAlDiBase }`.

`POST /api/campagne/{id}/chiudi` corpo `{ rimaste: "ATTESA"|"CHIUDI", finoAl? }` → `Dto.Campagna`. Errori: 400 (`rimaste`
mancante, `finoAl` passato), 403 (senza «Campagne»), 409 `PROPOSTE_APERTE` {quante}, `CAMPAGNA_NON_APERTA`.

### Facciate pubbliche degli altri moduli (le scrive il lotto backend A, le usa il lotto B)

- `pianovasca.Iscrizioni`: `aggiungiInAttesa(Utente u, UUID personaId, UUID lezioneId, String nota, OrigineCampagna o)`
  con `record OrigineCampagna(UUID richiestaId, String codice, int ordine, LocalDate finoAl)`; `iscriviDalGestionale(UUID
  lezioneId, UUID personaId, LocalDate dal, LocalDate al)` senza utente né permesso (solo per l'acconto pagato, con i
  posti già tenuti dalla proposta: soprannumero sul turno ammesso, come l'iscrizione dalla campagna).
- `clienti.AbbonamentiListino`: `recedi(Utente u, UUID impiantoId, UUID abbonamentoId, Recesso r)` con `record
  Recesso(LocalDate giornoRegola, LocalDate ultimoGiorno, BigDecimal importo, String nota, String modo)` (importo null =
  proposto; diverso = `SCONTI` e nota; `ultimoGiorno` può essere il giorno prima dell'inizio); `rimborsoProposto` di oggi
  resta; `annullaDalGestionale(UUID abbonamentoId, String testo)` (annullo automatico, voce di sistema «Acconto non
  pagato»); `Vendita` aggiunge `acconto` e `accontoScadenza`.
- `listino.Listino`: `rate(offertaId, totale, dal, acconto, accontoScadenza)` con la regola di D3.
- `pagamenti.Pagamenti`: evento `RataPagata(Origine origine, UUID riferimentoId, int rata, LocalDate pagataIl)` pubblicato
  quando un addebito con numero di rata risulta pagato del tutto; `statoRata(Origine, UUID riferimentoId, int rata)` →
  `NON_PAGATA | IN_PARTE | PAGATA`.

## Regole e casi limite (per `tester`)

Test isolati come nelle fasi 1–3: stagioni dal 2100 in poi, nomi entro 20 caratteri, mai un 1° settembre che cade di
mercoledì, lezioni solo dentro la loro stagione e sulla vasca piccola, permessi cambiati con `PUT /api/ruoli/{codice}`
(non in SQL) e rimessi com'erano in `finally`; orologio del test per i lavori pianificati (Europe/Rome).

**Coda**
- Solo nuove `IN_GRADUATORIA` senza proposta che occupa e con un turno con posto non rifiutato; riconferme, scadute,
  accettate, in attesa, con bozza: fuori.
- Corso senza posti: nessuno di quel corso in coda. Un posto che si libera (rinuncia, scaduta, recesso, posti della
  campagna alzati) fa entrare chi prima non c'era.
- Ordine = graduatoria del corso; la posizione resta quella della graduatoria anche per le saltate.
- «Passa alla prossima»: la persona va in fondo con `saltata: true`, la graduatoria (`GET …/graduatoria`) non cambia;
  due saltate tornano nell'ordine in cui sono state saltate; saltare di nuovo la manda dopo l'altra; proporre a una
  saltata le toglie il segno; evento `SALTATA` nello storico.
- `?richiesta=` di una non in coda: la corrente è la prima, nessun errore.
- Turni: le preferenze con posto prima, con `preferenza` 1, 2…; con «qualsiasi turno» tutti `scelto: true`; un turno
  rifiutato non compare; un turno pieno non compare ma è in `sceltePiene` se era una scelta.

**Invio**
- Turno scelto senza motivo: va; turno non scelto senza motivo: 400; motivo con tutti i turni scelti: 400; motivo di
  301 caratteri: 400.
- Il testo dell'email con il turno non scelto contiene il motivo e il codice; quello con il turno scelto usa il testo
  «scorrimento».
- Scadenza di base: oggi + 2 (impostazione 2); con `durata_scorrimento` 5: oggi + 5; con un gruppo verificato a 7
  giorni: oggi + 7 (se si accetta D2); `scadeIl` ieri: 400.
- Turno pieno nel frattempo: 409 `TURNO_PIENO` con `lezioneId`; con `soprannumero: true`: va.
- Email senza indirizzo: 409 `SENZA_EMAIL` e niente salvato (la richiesta resta in coda).
- A voce senza canale, o con `EMAIL`: 400; giorno domani: 400.
- Dopo l'invio: proposta `SCORRIMENTO` `APERTA`, richiesta `PROPOSTA`, esce dalla coda, il turno ha un occupato in più
  nella griglia; la scadenza automatica la fa scadere come le altre.
- `volte` 2 con un turno solo: 400.

**Attesa e liste**
- Da `IN_GRADUATORIA` e da `SCADUTA` (nuova): va; da `PROPOSTA` o riconferma: 409. `finoAl` ieri: 400; vuoto: va
  (nessuna uscita automatica).
- Ordine di una lista con: un passaggio di livello, due voci da campagna (posizioni 9 e 3, aggiunte in quest'ordine),
  una voce normale aggiunta prima di tutte → passaggio, posizione 3, posizione 9, voce normale.
- Uscita: `fino_al` = oggi → il giro di stanotte non la chiude; il giro del giorno dopo sì (stato `USCITA`, evento
  senza autore); rifare il giro non cambia niente; la richiesta resta `IN_ATTESA`.
- Persona già in lista per quel turno: nessuna voce doppia, la voce prende il codice.

**Rinuncia con recesso** (regola di prova con scaglioni 100% fino al 31/07, 70% fino al 30/09, 40% fino al 31/12 di
un anno dal 2100)
- Rinuncia il 31/07, 01/08, 30/09, 01/10, 31/12 → 100%, 70%, 70%, 40%, 40%; il 01/01 dell'anno dopo → 0%.
- Percentuale sul **pagato**, non sul prezzo: pagati 150 € su 375 € al 40% → 60,00 €; nulla pagato → 0 €.
- Regola spenta: proposto 0 €; correggere a 20 € con `SCONTI` e nota: va, nel borsellino.
- Importo diverso senza `SCONTI`: 403; con `SCONTI` senza nota: 400; importo oltre il pagato o negativo: 400.
- `A_SCELTA` senza modo con importo > 0: 400; con `DENARO`: addebito negativo `RIMBORSO`; `BORSELLINO` (regola di
  base): movimento in euro con la nota nella descrizione.
- Iscrizione non iniziata: sparisce e il posto torna libero (entra qualcuno in coda); iniziata: finisce il giorno della
  rinuncia. Le rate non pagate dell'abbonamento risultano annullate con «Recesso».
- Stato finale `RINUNCIATA`, evento `RECESSO`; la riga esce dalla graduatoria («fuori»).
- Risposta «rinuncia» di oggi su una iscritta: 409 `SERVE_RECESSO`. Su una accettata senza abbonamento: va come prima.

**Acconto**
- Acceso senza importo: 400. Spento: «Conferma e iscrivi» come oggi.
- Conferma con acconto 50 € su un abbonamento da 300 €: rata 1 = 50 € con la scadenza della proposta; richiesta
  `ACCETTATA`, nessuna iscrizione, il posto resta occupato.
- Acconto più alto del totale: una rata sola del totale.
- Pagare la rata 1 (anche in due pagamenti: conta quando è pagata del tutto) → richiesta `ISCRITTA` con l'iscrizione
  ai turni; pagarne metà → resta `ACCETTATA`, `acconto.stato = IN_PARTE`.
- Scadenza passata senza pagare, scadenza automatica accesa: dopo il giro di mezzanotte abbonamento annullato
  (automatico, voce «Acconto non pagato»), suoi addebiti annullati, richiesta `SCADUTA`, posto libero. Pagata in parte:
  niente annullo. Scadenza automatica spenta: niente cambia finché la segreteria non segna scaduta.
- Conferma con acconto senza abbonamento nel corpo: 400.

**Chiusura**
- Con una proposta aperta o un'accettata: 409 `PROPOSTE_APERTE` con `quante`; senza «Campagne»: 403.
- `ATTESA`: le nuove in graduatoria e scadute → `IN_ATTESA` con le voci nelle liste (ordine = posizione); riconferme
  rimaste → `CHIUSA`; bozze tolte; campagna `CHIUSA`. `CHIUDI`: tutte le rimaste `CHIUSA`.
- Dopo la chiusura ogni azione (scorrimento, salta, attesa, rinuncia) risponde 409 `CAMPAGNA_NON_APERTA`.

**Permessi** (tabella di R9): per ogni rotta nuova almeno un 403 con un ruolo che ha solo l'altro permesso, e un 403
per un istruttore sulla lettura della coda.

**Concorrenza**: due invii di scorrimento sull'ultimo posto dello stesso turno in parallelo → uno va, l'altro 409
`TURNO_PIENO`.

## Logica pura del frontend (per i test in scatola nera)

Aggiunta il 15/12/2026: la prima versione del brief chiedeva al `tester` i test della logica pura del frontend senza dire
quali funzioni. Il contratto è qui sotto. Modulo `frontend/src/lib/scorrimentoCampagna.ts` (il nome non è
`scorrimento.ts`, che esiste già per altro) e una funzione di `frontend/src/lib/attesa.ts`. I tipi stanno in
`src/lib/api.ts` (si possono leggere: sono il contratto); non leggere il modulo né i suoi test. Tutte le funzioni sono
pure: la data di oggi arriva dal chiamante come `AAAA-MM-GG` e non cambiano gli array in ingresso. Gli importi sono
scritti come `60,00 €` (spazio non divisibile prima di «€»); i giorni come `mer 07/07`; un turno come `mer 17:00`
(`giornoSettimana` 0 = domenica … 6 = sabato); gli ordinali come `15ª`.

**Indirizzo**
- `leggiIndirizzoScorrimento(hash)`: `#/campagne/<id>/scorrimento` → `{ id, corso: null, richiesta: null }`;
  `?corso=X&richiesta=Y` li legge; ogni altro indirizzo (anche `#/campagne/<id>`) → `null`.
- `indirizzoScorrimento(id, { corso?, richiesta? })`: l'inverso; parametri solo se dati, in quest'ordine.

**La persona corrente e i suoi turni**
- `ordinaTurni(turni)`: prima le sue scelte (`preferenza` non nulla) per preferenza; poi i turni `scelto` senza
  preferenza («qualsiasi turno»); poi i non scelti. Dentro gli ultimi due gruppi per giorno della settimana e ora.
- `etichettaScelta(t)`: «1ª scelta» (dalla preferenza), «Qualsiasi turno», «Non l'aveva scelto».
- `avvisiDelTurno(t)`: gli avvisi senza `TURNO_NON_SCELTO` e `TURNO_PIENO`.
- `testoSceltePiene(p)`: `null` se non ci sono scelte piene o se almeno un turno con posto era scelto; altrimenti «La
  sua scelta, mer 17:00, è piena» / «Le sue scelte, mer 17:00 e gio 17:45, sono piene» (con tre: «a, b e c»).
- `testoAvevaScelto(p)`: «Aveva scelto mer 17:00, oggi piena.» / «… oggi piene.»; senza scelte piene «Non era tra i
  turni che aveva scelto.»
- `rigaPersona(p)`: `["7 anni", "15ª in graduatoria", "1 volta a settimana", "<codice>"]`, senza le parti che mancano.

**La coda a lato**
- `dividiPoi(poi, quante = 3)`: `{ prossime, altre, saltate }`: le prime `quante` non saltate nell'ordine dato, quante
  altre non saltate restano, tutte le saltate.
- `rigaPoi(r)`: «16ª · Delfino Verde · lun 17:45»; senza turno con posto e `sceltePiene` «… · scelte piene»; saltata
  «21ª · torna dopo gli altri».
- `testoAspettano({ proposte, scadonoOggi })`: «3 proposte»; «1 proposta · scade oggi»; «2 proposte · 1 scade oggi»;
  «3 proposte · 2 scadono oggi».
- `testoContatore(7)` = «7 da proporre»; `testoAltre(1)` = «e un'altra persona», `testoAltre(2)` = «e altre 2 persone».

**La bozza della proposta**
- `avanzamentoTurni(scelti, volte)` (`scelti` è il numero dei turni già nella bozza): «1 di 2 turni» con `volte` > 1; con `volte` 1 `null`.
- `turniDopoProponi(scelti, lezioneId, volte)`: con `volte` 1 la bozza diventa `[lezioneId]`; con più volte il turno si
  aggiunge in fondo (già presente: invariata); a bozza piena `{ errore: "Ha già 2 turni nella proposta: togline uno
  prima." }`.
- `manca(bozza)` (tipo `DatiBozza`): il **primo** controllo che non passa, in quest'ordine, oppure `''`:
  1. turni diversi da `volte` → «Scegli il turno.» (con `volte` > 1 «Scegli 2 turni.»);
  2. `serveMotivo` e motivo vuoto (spazi contano come vuoto) → «Scrivi perché proponi questo turno.»; oltre 300
     caratteri → «Il motivo è al massimo di 300 caratteri.»;
  3. `scadeIl` vuota o prima di oggi → «La scadenza non può essere prima di oggi.» (oggi va);
  4. con `EMAIL`: senza indirizzo → «Nessun indirizzo email: segna la proposta avvisata a voce.»; testo modificato a
     mano con oggetto o testo vuoti → «Servono l'oggetto e il testo del messaggio.»;
     con `A_VOCE`: canale diverso da `TELEFONO`/`SPORTELLO` → «Scegli come hai avvisato la famiglia.»; giorno vuoto o
     futuro → «Il giorno dell'avviso non può essere nel futuro.»;
  5. nota oltre 300 → «La nota è al massimo di 300 caratteri.»
- `corpoProposta({ ...bozza, scadenzaDiBase, soprannumero? })` (un solo oggetto): sempre `turni` e `modo`; con `EMAIL` oggetto e testo (puliti
  dagli spazi) solo se modificati a mano; con `A_VOCE` `canale` e `giorno`; `scadeIl` solo se diversa da quella di
  base; `motivo` solo se `serveMotivo`; `nota` solo se non vuota; `soprannumero: true` solo se chiesto.
- `corpoAnteprima(bozza, scadenzaDiBase)`: `turni`, più `scadeIl` se cambiata e `motivo` se serve e non è vuoto.
- `testoEsitoProposta(esito)`: email `INVIATA` → `{ tipo: 'ok', testo: "Proposta inviata a Chiara Prova per Nina ·
  scade mer 07/07" }` (più destinatari uniti da « e »); `A_VOCE` → «Avvisata a voce (Chiara Prova) per Nina · scade …»;
  email non partita → `tipo: 'avviso'`, «Proposta registrata per Nina · scade …» e una seconda riga che dice di
  avvisare la famiglia a voce o per telefono.

**Metti in lista d'attesa…**
- `turniPerAttesa(richiesta, tutti)`: le preferenze nell'ordine dato; con «qualsiasi turno» o senza preferenze tutti i
  turni del corso; in entrambi i casi meno i turni esclusi.
- `finoAlProposto(fineCampagna, oggi)`: la fine della campagna se non è passata (oggi va), altrimenti `''`.
- `attesaValida(turni, finoAl, oggi, nota)`: almeno un turno, «fino al» vuoto o da oggi in poi, nota fino a 300.
- `testoEsitoAttesa(nome, finoAl)` (`finoAl` vuoto è `''`): «Nina Prova è in lista d'attesa fino al 10/06.»; senza data senza «fino al».
- `rigaDaCampagna(voce)` in `attesa.ts`: voce da campagna → «Campagna · ISC27-K7QH4M · fino al 10/06» senza le parti
  che mancano; voce normale → `null`.

**Rinuncia**
- `testoProposto(anteprima)`: regola spenta → «Nessuna regola di recesso accesa: rimborso proposto 0,00 €.»; niente
  pagato → «Non ha pagato niente: rimborso proposto 0,00 €.»; altrimenti «Recesso al 40%: 60,00 € su 150,00 € pagati.»
- `importoFinale(d)`: importo scritto vuoto → il proposto; scritto → quel numero (accetta la virgola: «20,5» = 20,5),
  letto come ogni importo dell'app: al massimo due decimali, quindi «20,556» → `null` come un testo che non è un
  numero (il foglio dice «Scrivi un importo valido.»). `importoCorretto(d)`: vero se differisce dal proposto
  di almeno mezzo centesimo.
- `mancaRinuncia(d)` (tipo `DatiRinuncia`: il motivo della correzione è `motivoImporto`, `modo` vuoto è `''`): il primo che non passa, in quest'ordine, oppure `''`:
  canale fuori da `SPORTELLO`/`TELEFONO`/`EMAIL`/`MODULO` → «Scegli come ha avvisato.»; giorno vuoto o futuro → «Il
  giorno non può essere nel futuro.»; nota oltre 300; importo non valido → «Scrivi un importo valido.»; negativo o oltre
  il pagato → «L'importo va da 0,00 € a 150,00 €.»; importo corretto senza `puoCorreggere` → «Per cambiare l'importo
  serve il permesso «Cambiare l'importo proposto».»; corretto senza motivo → «Scrivi il motivo della correzione.»;
  regola `A_SCELTA`, importo > 0 e nessun modo → «Scegli dove va il rimborso.»
- `corpoRinuncia(d)`: `{ canale, giorno, nota (null se vuota), rimborso }`; in `rimborso` `importo` e `nota` (il
  motivo) solo se l'importo è corretto; `modo` solo con `A_SCELTA`, importo > 0 e modo scelto.
- `testoEsitoRinuncia(nome, d)`: importo 0 → «Nina Prova ha rinunciato: nessun rimborso.»; altrimenti «… rimborso
  60,00 € nel borsellino.» / «… da restituire in denaro.» (con `A_SCELTA` il modo scelto).

**Chiusura e pagina della campagna**
- `puoChiudere(anteprima)`: vero solo senza proposte aperte.
- `effettoChiusura(anteprima, 'ATTESA' | 'CHIUDI')`: con `ATTESA` `{ inAttesa: nuove in graduatoria + nuove scadute,
  chiuse: riconferme }`; con `CHIUDI` tutto in `chiuse`.
- `testoEffettoChiusura(e)`: «12 vanno in lista d'attesa, 3 si chiudono.»; al singolare «1 va …», «1 si chiude»; le
  parti a zero mancano; tutto a zero → «Nessuna richiesta rimasta.» `testoEsitoChiusura(nome, e)`: «Campagna «Estate
  2027» chiusa. » seguito dalla stessa frase.
- `offerteFineCampagna(campagna, daProporre, puoLeggere)`: campagna non `APERTA` → niente; altrimenti `chiudi` =
  `azioni.chiudi`; `scorrimento` solo se si può leggere e la coda ha qualcuno (`daProporre` > 0; con `daProporre`
  sconosciuto vale `azioni.scorrimento`).

## Lotti

Ordine: **backend A** (V52 e facciate) → in parallelo **backend B** (campagne) e **frontend** (contro i contratti di
questo brief, con dati finti nei test) e **tester** (scatola nera) → `qa-visuale` → `documentazione` → `revisore`.

- **backend A** — moduli `pianovasca`, `clienti`, `listino`, `pagamenti`: V52 tutta; `Attesa` con richiesta, codice,
  ordine, «fino al», stato `USCITA`, ordine nuovo, lavoro pianificato dell'uscita; DTO delle liste d'attesa; le
  facciate e l'evento della sezione «Facciate pubbliche»; rate con acconto; recesso con importo corretto e ultimo giorno
  prima dell'inizio; annullo automatico dell'abbonamento. Test d'integrazione di ciascuno. Piccolo: va prima, perché
  le firme servono al lotto B (le firme sono già scritte qui, quindi B può partire sulle stesse).
- **backend B** — modulo `campagne`: coda e anteprima/invio dello scorrimento, salta, attesa, rinuncia con recesso,
  acconto (conferma, ascolto della rata pagata dopo il commit, giro notturno), chiusura, stati nuovi, DTO e azioni,
  testo «non scelto» nelle impostazioni, demo V1034. Blocco della riga della campagna in ogni azione di R9.
- **frontend** — pagina «Posti liberati» e pannello della bozza (`routes/Scorrimento.svelte`,
  `components/campagne/scorrimento/…`, logica pura in `src/lib/scorrimentoCampagna.ts` con Vitest: ordine dei turni, motivo
  obbligatorio, «1 di 2 turni», etichette), fogli «Metti in lista d'attesa…», «Rinuncia», «Chiudi la campagna»,
  acconto in Impostazioni › Campagne, nel foglio della campagna e nel foglio della risposta, fasi 6 della pagina della
  campagna, collegamento dalla griglia, voci da campagna in «Liste d'attesa». Misure: 320/390/834/1194/1440, chiaro e
  scuro. Riferire le differenze dal mockup.
- **tester** — test d'integrazione del backend (MockMvc, scatola nera) per tutti i casi sopra e test della logica pura
  del frontend dalla sezione «Logica pura del frontend»; non legge l'implementazione.
- **documentazione** (alla fine): ADR 0026 §7c, §8, §9, §13 e indice; ADR 0015 (ordine e «fino al»); `modello-dati.md`
  (V52); `architettura.md` (fase 4 fatta); `docs/design-system/aree/campagne.md`; scenari della demo; poi si elimina
  questo brief.

Parallelo: backend A e frontend sì (cartelle diverse); backend B dopo A o sulle firme di A (stessa cartella `backend/`,
non insieme sugli stessi file: A non tocca `campagne/`, B non tocca gli altri moduli). Il tester scrive solo file di
test nuovi.

## File condivisi toccati

- `frontend/src/App.svelte` (rotta `#/campagne/<id>/scorrimento`) e `frontend/src/lib/campagne.ts` (lettura
  dell'indirizzo): solo il lotto frontend.
- `frontend/src/lib/api.ts` (tipi e chiamate nuove: `Scorrimento`, `EsitoScorrimento`, anteprime, rinuncia, attesa,
  chiusura, acconto): solo il lotto frontend.
- `frontend/src/app.css`: evitarlo (stili nei componenti); se serve una classe comune, lo dice nel resoconto.
- `frontend/src/routes/ListaAttesa.svelte`, `Campagne.svelte`, `Assegnazione.svelte`, `ImpostazioniCampagne.svelte`,
  `components/campagne/FoglioRisposta.svelte`, `FoglioCampagna.svelte`, `PannelloRichiesta.svelte`,
  `components/cliente/CampagneCliente.svelte`: lotto frontend.
- Backend: `campagne/Dto.java`, `CampagneController.java`, `AzioniService.java`, `StatoRichiesta.java`,
  `TipoEvento.java`, `ScadenzeCampagne.java` (lotto B); `pianovasca/Iscrizioni.java`, `Attesa.java`,
  `AttesaService.java`, `clienti/AbbonamentiListino.java`, `SchedaClientiService.java`, `listino/Listino.java`,
  `pagamenti/Pagamenti.java` (lotto A).
- `docs/design-system/aree/campagne.md`, `docs/modello-dati.md`, `docs/adr/0026-…`, `docs/adr/0015-…`,
  `docs/adr/README.md`: solo `documentazione`.

## Decisioni dell'utente sulle domande D1–D7 (14/12/2026)

L'utente ha **confermato tutte le raccomandazioni** qui sotto (le alternative non valgono), insieme a due scelte
dell'architetto: la bozza del pannello non si salva (uscendo dalla pagina nessun posto resta tenuto) e il contatore
dice «N da proporre». D3 resta da riconfermare con l'amministrazione prima di usarla su soldi veri.

- **D1 · Ordine della coda con «Tutti i corsi».** Com'è oggi: la graduatoria è per corso, le posizioni di corsi diversi
  non si confrontano (il mockup mescola i corsi). Cosa cambia: con «Tutti i corsi» la coda va **corso per corso**
  (nell'ordine della pagina della campagna), dentro il corso in graduatoria, e le saltate in fondo a tutto. Perché:
  così «15ª» e «4ª» non si mettono a confronto e la segreteria chiude un corso prima di passare al successivo.
  Alternativa: alternare i corsi per posizione (4ª di un corso prima della 15ª di un altro).
- **D2 · Durata dello scorrimento e «giorni per rispondere» del gruppo.** Com'è oggi: le altre proposte usano il più
  lungo tra la durata di base e i giorni del gruppo (es. alunni 7). Cosa cambia: **vale anche per lo scorrimento**
  (2 giorni di base, 7 per gli alunni), il pannello lo dice accanto alla data. Perché: è la regola generale dell'ADR
  §1. Alternativa: lo scorrimento resta sempre di 2 giorni, perché deve essere veloce.
- **D3 · Acconto: le rate dopo la prima, e l'acconto pagato in parte.** Com'è oggi: le rate vengono dalla regola
  «Rate» (prima rata in percentuale, poi le scadenze). Cosa cambia: **rata 1 = acconto**; con la regola accesa le altre
  rate sono quelle della regola, con le loro scadenze, sul **residuo diviso in parti uguali**; senza regola una seconda
  rata col residuo che scade il primo giorno dell'iscrizione. Alla scadenza un acconto **pagato in parte non si annulla
  da solo**: resta alla segreteria. Perché: non si cambia la regola «Rate» e non si annulla mai da soli qualcosa dove ci
  sono soldi già versati. Da confermare con l'amministrazione (rimborsi e rate su soldi veri).
- **D4 · «Aspetta fino al».** Com'è oggi: nell'ADR è facoltativo. Cosa cambia: **facoltativo**, il foglio propone
  l'ultimo giorno del periodo della campagna; vuoto = resta in lista finché non la si toglie. Perché: chi aspetta un
  posto per tutto l'anno non deve scegliere una data a caso. Alternativa: obbligatorio.
- **D5 · Chiusura: le riconferme rimaste.** Com'è oggi: l'ADR dice solo «le richieste rimaste vanno in attesa o si
  chiudono». Cosa cambia: con «in attesa» ci vanno **solo le richieste nuove** (in graduatoria o scadute); le riconferme
  da proporre o scadute si **chiudono**. Perché: una riconferma aveva già il posto ed è scaduta o non è mai stata
  mandata; se la famiglia lo vuole ancora, «Rientra tra le richieste nuove» c'è prima della chiusura.
- **D6 · Ordine nelle liste d'attesa.** Com'è oggi (ADR 0026 §8): chi viene da una campagna sta dopo i passaggi di
  livello e prima degli altri. Cosa cambia: **si conferma**: una famiglia arrivata dalla campagna passa davanti a chi era
  già in lista da prima senza campagna. Perché: la campagna è la strada ordinaria per la stagione; chi entra in lista
  fuori campagna aspetta un posto durante l'anno. Alternativa: tutti per data di arrivo in lista, tranne i passaggi.
- **D7 · Recesso prima dell'inizio.** Com'è oggi: il recesso della scheda chiude l'abbonamento a un giorno dentro il
  suo periodo. Cosa cambia: se la famiglia rinuncia prima dell'inizio, l'abbonamento finisce **il giorno prima
  dell'inizio** (zero giorni, la scheda dice «Recesso prima dell'inizio») con il rimborso della regola. Perché: così il
  tornello non lo vede mai valido e i soldi seguono la regola di recesso come per tutti. Alternativa: annullare
  l'abbonamento (ma l'annullo si ferma se ci sono pagamenti).

## Chiarimenti dopo i test incrociati (14/12/2026)

Risposte ai punti ambigui segnalati da Antigravity (issue #68); valgono come specifica:

- **Anteprima della rinuncia**: `giorno` non può essere nel futuro, come per `POST …/rinuncia` → 400.
- **Acconto con la regola «Rate» accesa (D3)**: la rata 1 è l'acconto; il resto si divide in parti uguali per difetto al
  centesimo e **l'ultima rata prende il resto** (es. 100,00 € in 3 → 33,33 + 33,33 + 33,34). Le scadenze della regola
  restano quelle anche se sono già passate alla conferma: la rata nasce già scaduta e la segreteria la vede da
  incassare (nessuna data spostata da sola).
- **Chiusura con `rimaste: ATTESA` e nessuna richiesta nuova da mettere in lista**: basta «Campagne»; «Iscrizioni» serve
  solo se c'è almeno una richiesta nuova da mettere in lista d'attesa.
- **Ordine dei corsi con «Tutti i corsi» (D1)**: corsi in ordine alfabetico di nome (come la pagina della campagna),
  dentro ogni corso l'ordine della graduatoria; le saltate in fondo a tutto, nell'ordine in cui sono state saltate.
- **Errori 400**: sempre su due righe (cosa non va, poi cosa fare). Gli importi nei testi seguono il formato del
  progetto (`Importi.testo`: «100 €» se tondo, «100,50 €» altrimenti).

## Rischi e cose da sapere

- L'acconto come prima rata cambia il calcolo delle rate (`listino`/`pagamenti`): provarlo con le ricevute.
- Rimborsi su soldi veri: la regola di recesso va confermata con l'amministrazione.
- L'iscrizione all'acconto pagato gira dopo il commit del pagamento: un pagamento non deve mai fallire per colpa della
  campagna; il giro notturno ritenta le accettate con acconto pagato e non ancora iscritte.
- La bozza del pannello non è salvata: chi esce dalla pagina la perde (voluto: nessun posto tenuto per niente).
- `richiesta_evento.nota` è 600 caratteri: motivo (300) + nota (300) con il prefisso vanno accorciati nella nota
  dell'evento se servisse (mai nel messaggio alla famiglia).
- Il database demo locale di prima era vecchio e modificato a mano: con un database demo nuovo i dati V1031–V1034 si
  caricano tutti.

## Domande ancora aperte per la segreteria (ADR 0026)

Esiste un regolamento scritto su rinunce e rimborsi? Alla conferma si paga qualcosa (tesseramento, assicurazione,
acconto)? Chi decide i posti per turno, e in che mese?
