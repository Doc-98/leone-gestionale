# 0026 · Campagne di iscrizione: riconferme, graduatoria a categorie, assegnazione assistita, proposte con scadenza

**Stato:** accettata il 06/12/2026 per il software dello staff (decisioni dell'utente della stessa data, dopo la ricerca
sulle pratiche del settore). **Fasi 1–4 applicate** (07/12/2026: periodi, campagna, riconferme, impostazioni, posti tenuti;
richieste nuove, codice, graduatoria, ricevuta; regole della fase 2 nella sezione 6a; griglia di assegnazione, bozze e
posti della campagna, regole nella sezione 7b. 14/12/2026: scorrimento «Posti liberati», liste d'attesa con «fino al»,
rinuncia con recesso, acconto e chiusura, regole nella sezione 7c). Le schermate si disegnano prima del codice (mockup da far scegliere). L'app delle famiglie
non si costruisce ora: qui c'è solo ciò che serve perché si possa agganciare dopo (ADR 0027).

Questa versione **sostituisce la proposta di novembre 2026**, che non era mai stata accettata. Si riscrive lo stesso ADR,
invece di farne uno nuovo, perché il codice e gli altri ADR già lo citano per quello che resta valido: gruppi con
vantaggi (V30), livelli, esiti e passaggi (V31, ADR 0033), l'`Ottimizzatore`, la «parte B» dell'ADR 0027. Un ADR nuovo
lascerebbe una proposta morta e i rimandi divisi su due documenti.

## Contesto

L'ADR 0018 (parte 12) prevedeva «la precedenza nei rinnovi». All'inizio della stagione la segreteria tiene a mano chi ha
diritto al posto, chi deve rispondere entro quando e chi aspetta; il gestionale attuale non mette limiti alle richieste.

La proposta di novembre partiva dall'app delle famiglie e da un ottimizzatore che assegna i turni da solo. La ricerca
del 06/12/2026 (bandi pubblici, piscine italiane, gestionali del settore) ha mostrato che:

- nelle società piccole le famiglie rispondono **allo sportello, al telefono o per email**: il software dello staff deve
  funzionare da solo, con la segreteria che registra tutto «per conto della famiglia»;
- molte piscine lavorano **a periodi** (cicli) e riconfermano a ogni periodo, non solo a settembre;
- le graduatorie serie hanno **criteri pubblicati prima dell'apertura**, nessun elenco con i nomi e un **codice di
  domanda** con cui ognuno ritrova la sua posizione;
- i gestionali assegnano i turni a mano su una griglia; nessuno descrive un abbinamento automatico;
- le proposte scadono in tempi diversi: più lunghi per la riconferma, brevissimi per lo scorrimento a ridosso dell'inizio.

Come sempre il gestionale serve a qualsiasi società: i valori della Leone sono impostazioni di partenza.

## Decisione

### 1. Che cosa resta della proposta di novembre

- **Livelli dei corsi** (V31, ADR 0033): livello successivo di ogni corso, esito di fine stagione «passa» o «continua»
  (mai «bocciato»), passaggio durante l'anno con la lista d'attesa nel livello nuovo. Invariati.
- **Gruppi di clienti** (V30): «dichiarabile dalle famiglie» con la verifica della segreteria resta così. Il campo
  «giorni per pagare» diventa **«giorni per rispondere»**: allunga la durata di una proposta per chi è nel gruppo
  (es. alunni dell'Istituto 7 invece di 3); con più gruppi vale il più lungo. La **precedenza non è più del gruppo**: un
  gruppo dà precedenza solo se compare tra i criteri della graduatoria (sezione 5). La pagina dei gruppi perde
  l'interruttore «Precedenza» e rimanda ai criteri. I «giorni per rispondere» **sostituiscono** la durata di base quando
  sono di più (durata = il più lungo tra base e gruppo), non si sommano.
- **Ottimizzatore** (`campagne.Ottimizzatore`, con i suoi test): resta nel codice ma non è collegato. Si aggancerà alla
  griglia di assegnazione solo dopo, come «Proponi un'assegnazione» che riempie le bozze (sezione 7).

### 2. Periodi della stagione

- Di base una stagione è un periodo solo (es. settembre–luglio) e una campagna vale per tutta la stagione.
- Una società può **suddividere la stagione in periodi** (`periodo`: stagione, nome, dal, al, in ordine di data;
  dentro la stagione e senza accavallarsi), in Impostazioni › Stagioni. Allora fa una campagna per periodo.
- Le iscrizioni nate da una campagna vanno dal primo giorno del periodo (o da oggi, se è già iniziato) all'ultimo.
- **Iscrizioni di provenienza** (fase 1, confermato dall'utente il 07/12/2026). Le riconferme si preparano, in blocco
  dagli esiti, solo prima che il periodo cominci. All'apertura della campagna (o alla preparazione, se è già aperta) le
  iscrizioni da cui nascono le riconferme, se vanno oltre, finiscono l'ultimo giorno prima del periodo: da lì il posto lo
  tiene la proposta. Così nessuno conta due volte e una riconferma scaduta o rinunciata libera il posto senza toccare le
  iscrizioni. Il piano vasca e l'elenco degli iscritti di un turno mostrano questi posti come **«posti tenuti»**, e
  l'iscrizione dalla scheda li conta come occupati: `pianovasca` dichiara un'interfaccia che `campagne` implementa
  (come `UsiStagione`), così nessun modulo dipende da `campagne`.
- **Riconferma tardiva.** Eccezione al «solo prima»: la segreteria («Iscrizioni») aggiunge a mano la riconferma di una
  singola persona, con una **nota obbligatoria**, anche a periodo iniziato, finché la campagna è aperta e c'è un posto
  (o confermando il soprannumero). Se la persona ha ancora un'iscrizione di provenienza che va oltre, finisce il giorno
  prima del giorno da cui vale la riconferma (il primo del periodo, o oggi se è già iniziato).

### 3. La campagna

`campagna`: nome, impianto, stagione, periodo (facoltativo), corsi coinvolti (`campagna_corso`), stato **bozza →
aperta → chiusa**, e le sue impostazioni copiate da quelle della società alla creazione (modificabili finché è in
bozza, poi solo con il permesso «Campagne»):

- durata delle proposte di riconferma, di nuova richiesta e di scorrimento;
- data di riferimento delle riconferme (di chi era iscritto quel giorno; di base oggi);
- apertura della raccolta delle richieste nuove (data, facoltativa);
- **chiusura delle precedenze** (data, facoltativa): fino a quel giorno le richieste si ordinano per categorie; quelle
  arrivate dopo vanno in fondo, in ordine di arrivo, e nessuna posizione già data peggiora. Senza data le categorie
  valgono sempre e la posizione è indicativa;
- criteri della graduatoria (sezione 5), prefisso del codice di domanda, conferma con o senza acconto (sezione 9).

Uno stesso corso non sta in due campagne aperte dello stesso periodo. Una campagna si elimina solo in bozza; poi si
chiude (sezione 8).

### 4. Richieste e proposte

Due tabelle, nel modulo `campagne`.

**`richiesta`** (una persona, un corso, una campagna):

- `tipo`: **riconferma** (preparata dal gestionale per chi è già iscritto) o **nuova**;
- persona che frequenta (il bambino) e, facoltativo, chi chiede (il tutore); più avanti anche l'account famiglia;
- corso richiesto o proposto; per le riconferme l'iscrizione di provenienza e l'esito usato;
- `volte` a settimana (di base 1) e i **turni preferiti in ordine** (`richiesta_preferenza`), oppure «qualsiasi turno»;
- facoltativo, «nello stesso turno di» un'altra richiesta (fratelli), se la società lo permette;
- **codice di domanda** univoco (sezione 6) e **arrivata il** (data e ora: di base adesso, scrivibile nel passato con
  una nota, per l'email letta il giorno dopo);
- **canale**: sportello, telefono, email, modulo cartaceo, app (quest'ultimo per il futuro); nota (max 300 caratteri,
  niente dati sulla salute);
- categoria e posizione fotografate alla chiusura delle precedenze, con l'eventuale correzione (chi, quando, perché);
- «aspetta fino al» (facoltativo) e lo stato.

**Stati di una richiesta**

| Stato | Vuol dire |
| --- | --- |
| Da proporre | riconferma preparata, non ancora inviata |
| In graduatoria | richiesta nuova in attesa, con la sua posizione |
| Proposta | c'è una proposta aperta, con la scadenza |
| Accettata | la famiglia ha detto sì; manca il turno (riconferma «nel livello») o l'acconto |
| Iscritta | iscrizione al turno fatta: la campagna per lei è finita |
| Scaduta | non ha risposto in tempo; «avvisata il …»; si può ripristinare (sezione 8) |
| Rinunciata | la famiglia ha detto no, prima o dopo aver accettato |
| In attesa | passata alle liste d'attesa dei turni (ADR 0015), fino a una data |
| Chiusa | campagna chiusa senza posto né attesa |
| Annullata | registrata per errore, con il motivo facoltativo (ADR 0031) |

**`proposta`** (una richiesta può averne più d'una nel tempo): tipo (riconferma, nuova, scorrimento), turni offerti
(`proposta_turno`; nessuno = «posto nel livello, turno da assegnare»), stato **bozza → aperta → accettata / rifiutata /
scaduta / ritirata**, inviata il, **scade il** (giorno; scade a fine giornata, fuso Europe/Rome), avvisata il e come.
Bozze e proposte aperte o accettate **occupano il posto** nel turno.

**Occupati di un turno** (fase 1): le persone iscritte al turno nel primo giorno del periodo (o oggi, se è già
iniziato) più quelle con una proposta in bozza, aperta o accettata su quel turno, **contate una volta sola**. Una
proposta senza turno («posto nel livello») occupa un posto del corso: i liberi del corso sono la somma dei liberi dei
turni meno queste proposte. Preparando una riconferma nasce la sua proposta in bozza, con lo stesso turno (o lo stesso
giorno e orario nel corso nuovo) se c'è, altrimenti senza turno.

La scadenza di base è oggi + la durata del tipo, allungata dai «giorni per rispondere» del gruppo; la segreteria la
cambia per una proposta o per tutte quelle che invia insieme (es. «tutte le riconferme entro il 30 giugno»).

**Storico per conto della famiglia.** Ogni passaggio di stato e ogni avviso finisce in `richiesta_evento`: tipo, quando
è stato registrato e da chi, **giorno** in cui la famiglia ha risposto, **canale**, nota, «per conto della famiglia» sì
o no. La segreteria registra richieste, conferme, rifiuti e rinunce con lo stesso stato che un domani darà l'app. Se
una risposta arrivata in tempo (il giorno è entro la scadenza) si registra dopo la scadenza automatica, la richiesta
torna valida da sé, se il posto c'è ancora.

### 5. Graduatoria a categorie

- I **criteri sono categorie in ordine**, scelte dalla società (Impostazioni › Campagne, poi copiati nella campagna):
  «frequentava prima» (iscritto nell'impianto nel periodo o nella stagione precedente), «ha un fratello o una sorella
  iscritti o riconfermati», «fa parte del gruppo …» (uno per gruppo; vale solo l'appartenenza verificata). L'ordine di
  arrivo chiude sempre l'elenco e non si toglie. Esempio della Leone: frequentava prima → fratelli → alunni
  dell'Istituto → ordine di arrivo.
- Una richiesta sta nella **prima categoria** che soddisfa; dentro la categoria, l'ordine di arrivo.
- Le riconferme non sono in graduatoria: hanno il posto nel livello finché non scadono.
- I criteri si **pubblicano prima dell'apertura** (pagina stampabile «Criteri della campagna»); dalla prima richiesta
  arrivata non cambiano più.
- **Nessun elenco con i nomi**, né stampabile né esportabile per l'esterno. Ogni famiglia conosce solo la sua posizione,
  con il codice. L'elenco completo lo vede solo lo staff con il permesso (sezione 10).
- Una categoria sbagliata (es. gruppo verificato dopo) si corregge a mano con una nota; resta nello storico.
- Il gruppo eliminato lascia nel criterio la copia del nome e non dà più precedenza a nessuno (ADR 0030); la pagina lo
  segnala.

### 6. Codice di domanda

- Ogni richiesta ha un codice univoco nella società: prefisso della campagna + 6 caratteri casuali senza quelli che si
  confondono (0/O, 1/I/L), es. `PIS27-K7QH4M`. Casuale, così non dice quante richieste ci sono.
- La segreteria lo dà alla famiglia con la **ricevuta della domanda** (stampa o email): codice, corso, turni scelti,
  categoria, arrivata il, criteri. Lo staff cerca una richiesta anche dal codice.
- È lo stesso codice che userà l'app delle famiglie.

### 6a. Regole della fase 2 (piano del 07/12/2026)

Precisano le sezioni 4–6 e 8 per le richieste nuove; il contratto dell'API è nei brief della fase 2.

- **«Frequentava prima»**: un'iscrizione a un turno di un corso dello stesso impianto nel periodo precedente della
  stessa stagione, se la campagna è di un periodo che non è il primo; altrimenti nella stagione precedente (quella che
  finisce per ultima prima dell'inizio). `pianovasca` apre una domanda pubblica per questo.
- **«Fratello o sorella»**: un fratello (legami di `identita`) iscritto nello stesso impianto nelle date della campagna,
  o con una richiesta della campagna accettata o iscritta.
- **Gruppi dichiarati**: si registrano nella richiesta come appartenenze da verificare del modulo `clienti` (come oggi);
  chi ha il permesso «Clienti» può segnarle verificate subito. Conta solo la verificata. La segreteria vede anche dove
  andrebbe la richiesta se il gruppo fosse verificato; la ricevuta scrive «(da verificare)» accanto al gruppo.
- **Categorie calcolate, non salvate**, fino alla chiusura delle precedenze. Il primo giro del lavoro notturno dopo la
  chiusura fotografa categoria e posizione delle richieste arrivate entro quel giorno. Da lì nessuna posizione peggiora
  da sola. Tre azioni possono farla peggiorare: correggere una categoria, correggere un «arrivata il», registrare dopo
  la fotografia una richiesta arrivata entro la chiusura. Servono il permesso «Campagne» e una conferma esplicita, con
  il numero di richieste che scendono.
- **Righe della graduatoria**: le richieste nuove in graduatoria, proposte, accettate, iscritte, scadute o in attesa
  tengono la posizione (la scaduta non conta per i posti); rinunciate e chiuse escono; le annullate non compaiono.
- **Posti per i nuovi** (prima della fase 3): i posti dei turni del corso meno iscritti che continuano e riconferme. La
  linea «Fin qui c'è posto» somma le volte a settimana delle righe in ordine.
- **Codice**: prefisso, trattino, 6 caratteri casuali dell'alfabeto senza 0/O/1/I/L; nuovo tentativo se esiste già. Lo
  staff lo cerca anche scritto in minuscolo, senza trattino o con i soli 6 caratteri finali.
- **Una richiesta nuova attiva per persona e campagna**; non se la persona ha una riconferma ancora valida.
- **Rifiuto del turno**: è una risposta a sé («Rifiuta il turno»), distinta dalla rinuncia alla domanda. Con
  l'impostazione di base la richiesta torna in graduatoria e quei turni non le si propongono più (salvo rimetterli tra
  le preferenze); con «esce» diventa rinunciata.
- **Rientra tra le richieste nuove**: a mano, per una riconferma scaduta. Nasce una richiesta nuova (codice, arrivata
  adesso, stesse preferenze) collegata alla riconferma, che diventa chiusa. Due richieste e due storici, invece di
  cambiare il tipo: la riconferma resta com'era e la nuova ha il suo codice dall'inizio.
- **Proposta di un turno** a una richiesta nuova: aperta subito, senza bozza (le bozze arrivano con la griglia, fase 3).
- **Criteri** modificabili, col permesso «Campagne», finché la campagna non ha una richiesta nuova non annullata. La
  pagina stampabile dei criteri la compone il frontend con i dati della campagna; la ricevuta è un PDF del server,
  perché va anche per email. Nessuna stampa o esportazione della graduatoria in questa fase.

### 7. Flusso di una campagna

1. **Prepara.** La segreteria crea la campagna (bozza), sceglie corsi e date; i criteri arrivano da quelli della società.
2. **Riconferme.** Il gestionale prepara una richiesta «da proporre» per ogni iscritto del giorno di riferimento: nel
   corso successivo se l'esito è «passa» (o se c'è un passaggio di livello in attesa), nello stesso se «continua». Prima
   di preparare mostra gli avvisi: iscritti senza esito (vanno nello stesso corso), corsi senza livello successivo,
   corsi fuori dalla campagna. La segreteria può cambiare il corso proposto: l'esito non cambia. Se c'è lo stesso
   turno, o lo stesso giorno e orario nel corso nuovo, diventa la prima preferenza.
3. **Invio.** La segreteria invia le proposte: email modificabile ai tutori che ricevono le comunicazioni, oppure
   «avvisata a voce» (telefono, sportello); chi non ha email finisce nell'elenco da chiamare. Niente invii automatici.
4. **Risposte.** Per ogni riconferma: conferma (con i turni preferiti, o «stesso turno»), rinuncia, o niente. Se il
   turno c'è, «Conferma e iscrivi» la chiude subito; altrimenti resta «accettata», turno da assegnare.
5. **Richieste nuove.** Dall'apertura della raccolta, allo sportello, al telefono, per email o con il modulo cartaceo:
   corso, volte, turni preferiti, fratelli, gruppi dichiarati (da verificare). Il limite dei posti non blocca la
   raccolta, la rende chiara («posti per i nuovi: 12 · è 18ª»).
6. **Assegnazione manuale assistita** (sezione 7a). Il risultato sono bozze di proposta, che si inviano insieme.
7. **Scorrimento.** Una proposta rifiutata, scaduta o una rinuncia liberano il posto: la pagina «Posti liberati» mette in
   coda, nell'ordine della graduatoria, chi può avere un posto adesso; «Proponi» apre la bozza della proposta di
   scorrimento (2 giorni di base) e solo «Invia la proposta» tiene il posto. Mai da sola: la segreteria decide (sezione 7c).
8. **Chiusura** (sezione 8).

### 7a. La griglia di assegnazione

Per un corso: in colonna i turni del periodo, ciascuno con **posti, occupati (iscritti che continuano, riconferme,
bozze, proposte aperte) e liberi**; a lato le richieste in ordine (prima le riconferme accettate senza turno, poi la
graduatoria) con le loro preferenze. Si assegna una richiesta a uno o più turni (quante sono le volte) e nasce una
bozza. Gli **avvisi**, mai blocchi:

- livello sbagliato: il turno è di un altro corso, o l'età è fuori dalla fascia del corso, o l'esito dice un altro
  livello;
- fratelli in orari diversi (anche tra campagna e iscritti che continuano);
- turno pieno: serve la conferma del soprannumero, come oggi;
- turno non tra quelli scelti dalla famiglia;
- **scavalcamento**: qualcuno più in alto in graduatoria aveva chiesto quel turno e resta fuori.

I posti per i nuovi di un turno sono di base i suoi posti (`lezione.posti`); la campagna li può abbassare per un turno
(`campagna_turno.posti`, es. due posti tenuti per i passaggi durante l'anno). Più avanti «Proponi un'assegnazione»
userà l'`Ottimizzatore` per riempire le bozze, rispettando quelle fissate a mano. Le regole precise sono nella 7b.

### 7b. Regole della fase 3 (piano del 07/12/2026)

Precisano la 7a; il contratto dell'API è nei brief della fase 3. Scelte dell'utente sui mockup: griglia della variante
A (turni in colonne, richieste a lato) su computer e tablet, variante C (un turno alla volta) sul telefono; si assegna
con i pulsanti «Assegna» (prima la richiesta, poi il turno), niente trascinamento; i posti si cambiano dalla griglia.

- **Posti della campagna in un turno** (`campagna_turno.posti`). È il limite che la campagna usa per quel turno: conta
  tutti gli occupati (iscritti che continuano, riconferme, proposte, bozze), non solo le richieste nuove. I posti del
  turno meno questo limite sono i **tenuti per i passaggi**. Vale per ogni azione della campagna che occupa un posto
  (bozza, proposta, invio, iscrizione dalla campagna, ripristino, riconferma tardiva, risposta registrata dopo la
  scadenza) e per i «posti per i nuovi» della graduatoria. **Non** vale per l'iscrizione dalla scheda o dal piano vasca:
  i posti tenuti servono proprio a quella. Si cambia con «Campagne», in bozza o aperta, da 0 ai posti del turno;
  sotto gli occupati serve una conferma esplicita e nessuno perde il posto. Vuoto = torna ai posti del turno.
- **Bozze.** Una richiesta nuova in graduatoria riceve una proposta in **bozza** (tipo nuova) con 1…`volte` turni; la
  richiesta resta «in graduatoria». Una riconferma «da proporre» ha già la sua bozza: la griglia ne cambia i turni (anche
  nessuno = posto nel livello). Le bozze occupano il posto, appaiono come posti tenuti nel piano vasca, non mandano
  niente alla famiglia, non scadono e non vanno nello storico della richiesta (chi l'ha creata resta nella proposta). Una
  richiesta ha al massimo una proposta che occupa (bozza, aperta o accettata).
- **Riconferme accettate senza turno**: niente bozza, la famiglia ha già detto sì. «Assegna» apre «Conferma e iscrivi»
  con il turno scelto (iscrizione e abbonamento, come oggi). Quelle con la proposta aperta senza turno aspettano la
  risposta.
- **Turno pieno**: mai soprannumero implicito. Aggiungere un turno senza posti chiede la conferma a due tocchi
  (`soprannumero`); un turno che resta nella bozza non si ricontrolla.
- **Invio.** «Invia le proposte» della campagna accetta anche le richieste nuove con una bozza completa (tanti turni
  quante le volte): la bozza diventa aperta con la scadenza della richiesta nuova (3 giorni di base, allungata dal
  gruppo). Senza testo scritto vale il testo di partenza del tipo (riconferma o proposta). «Proponi un turno» della
  graduatoria, su una richiesta con una bozza, la sostituisce; rinuncia e annullo la tolgono.
- **Avvisi** (calcolati dal server, mai blocchi tranne la conferma del turno pieno), per la richiesta e per ogni turno
  in cui si potrebbe mettere:
  - *livello per età*: età compiuta al primo giorno del periodo fuori dalla fascia del corso (corso senza fascia o
    persona senza data di nascita: nessun avviso);
  - *livello per esito*: l'esito usato (o, per una nuova, l'ultimo esito della persona nell'impianto) porta a un altro
    corso: «passa» → livello successivo, «continua» → stesso corso;
  - *fratelli in orari diversi*: un fratello o una sorella ha un turno nell'impianto nelle date della campagna (iscritto
    che continua, o con una proposta o bozza di questa campagna) e nessuno dei turni assegnati si accavalla con i suoi
    nello stesso giorno. Solo se la campagna permette «fratelli nello stesso turno»;
  - *turno pieno* e *turno non scelto* (né tra le preferenze né «qualsiasi turno»);
  - *scavalcamento*: qualcuno prima nell'ordine (le riconferme senza turno vengono prima di tutta la graduatoria) aveva
    quel turno tra le preferenze, o «qualsiasi turno», non l'ha rifiutato, e resta senza posto (nessuna proposta che
    occupa e nessuna iscrizione). Le scadute non contano.
- **Ordine delle richieste nella griglia**: prima le riconferme «da proporre» e quelle senza tutti i turni, poi le righe
  della graduatoria nell'ordine della sezione 6a.
- **Più volte a settimana**: la bozza può avere meno turni delle volte («bozza 1 di 2»), ma si invia solo completa.
- **Permessi**: vedere la griglia con «Iscrizioni» o «Campagne»; bozze con «Iscrizioni»; posti della campagna con
  «Campagne». Ogni azione blocca la riga della campagna e i turni del corso, come le altre.
- **App delle famiglie**: le bozze non esistono per la famiglia; la classe pubblica `Campagne` non le mostra mai.
- **Indice unico.** «Una proposta che occupa per richiesta» (bozza, aperta o accettata) è l'indice `proposta_che_occupa`
  già creato dalla V48: la V51 non ne aggiunge un altro, crea solo `campagna_turno`.
- **Conti della griglia.** Per ogni turno `occupati = continuano + proposte + bozze + altreCampagne` e
  `liberi = postiCampagna - occupati`, in **qualsiasi stato** della campagna (anche in bozza o chiusa). `continuano` sono
  gli iscritti senza proposta né bozza della campagna; `altreCampagne` le proposte di altre campagne aperte il cui
  periodo si accavalla. Lo stesso conto vale per «posti per la campagna» sotto gli occupati.
- **Turno pieno.** Il 409 `TURNO_PIENO` porta `lezioneId` nel corpo (come in proposta e iscrizione) e l'etichetta del
  turno nel testo: il gestionale sa quale turno chiede il soprannumero anche se gli avvisi non lo dicevano.
- **Invio misto.** Un invio con riconferme e richieste nuove usa per ognuna il testo di partenza del suo tipo, senza
  testo modificabile; la scadenza vuota vale la durata del tipo.

### 7c. Regole della fase 4 (decisioni dell'utente del 14/12/2026)

Precisano i punti 7 e 8 del flusso e le sezioni 8, 9 e 13. Mockup scelto: pagina «Posti liberati», variante B «Una
persona alla volta» (la variante A, riempire un corso o un turno alla volta invece di scorrere la graduatoria, resta
un'idea per il futuro, da fare solo se interessa). Il brief con i contratti dell'API è `docs/brief/campagne-fase-4.md`
(si elimina dopo l'unione sul ramo principale: le regole stabili sono queste).

**Coda dello scorrimento** (`ScorrimentoService`, `#/campagne/<id>/scorrimento?corso=&richiesta=`).

- Entrano le richieste **nuove** `IN_GRADUATORIA`, senza una proposta che occupa (né bozza né aperta), il cui corso ha
  almeno un turno con posto che la famiglia non ha rifiutato. Posti contati come nella griglia (7b). Riconferme, scadute,
  accettate, in attesa, rinunciate, chiuse e chi ha una bozza della griglia restano fuori.
- **Ordine**: con «Tutti i corsi» la coda va corso per corso, nell'ordine dei corsi della campagna, e dentro il corso
  nell'ordine della graduatoria; le **saltate** vanno in fondo a tutto, la saltata da più tempo prima. Le posizioni di
  corsi diversi non si confrontano (D1). La posizione mostrata è sempre quella della graduatoria.
- **«Passa alla prossima»** scrive `saltata_il` e un evento `SALTATA`: la persona va in fondo alla coda con il segno
  «saltata», ma **resta in graduatoria** (stato, posizione, categoria non cambiano). Il segno sparisce da solo al primo
  cambio di stato. **«Metti in lista d'attesa…»** la toglie dalla coda e la manda subito in lista.
- La coda è l'elenco di lavoro, non una graduatoria nuova: niente scorrimento automatico, niente sorteggio.

**Bozza e invio** (`POST …/scorrimento/anteprima` e `POST …/scorrimento`).

- «Proponi» **non salva niente**: apre a destra (foglio a tutta pagina sul telefono) il pannello della bozza. L'anteprima
  del messaggio la rende il server. Chi esce dalla pagina perde la bozza, ed è voluto: nessun posto resta tenuto per
  niente. L'invio ricontrolla tutto sotto il blocco della riga della campagna: due persone sullo stesso posto, la seconda
  riceve `TURNO_PIENO`.
- **Turno non scelto**: si può proporre anche un turno che la famiglia non aveva scelto (tutte le scelte piene, o un turno
  molto vuoto). Serve un **motivo** di 1–300 caratteri, che va nel messaggio (testo «scorrimento su un turno non scelto»,
  con `{motivo}` e `{codice}`) e nello storico. Con tutti i turni scelti un motivo mandato è rifiutato.
- **Scadenza** di base: oggi più la durata dello scorrimento della campagna (2 giorni), allungata dai «giorni per
  rispondere» del gruppo come le altre proposte (D2); la data si può cambiare, non prima di oggi.
- **Canale**: con l'email il pulsante è «Invia la proposta» (senza indirizzo 409 `SENZA_EMAIL` prima di salvare; se la
  posta non parte la proposta resta e lo storico lo dice); a voce è «Segna avvisata» con canale Telefono o Sportello e il
  giorno. Con più volte a settimana il pannello raccoglie i turni e si invia solo completo.
- Effetto: proposta di tipo `SCORRIMENTO`, richiesta `PROPOSTA`, evento `INVIATA` o `AVVISATA`. Da lì valgono le regole
  di sempre (risposta, rifiuto del turno, scadenza, ripristino).

**Liste d'attesa** (ADR 0015, richiamato dalla sezione 8).

- «Metti in lista d'attesa…» vale per una richiesta **nuova** `IN_GRADUATORIA` o `SCADUTA` (le riconferme no). Il foglio
  propone i turni scelti non rifiutati (con «qualsiasi turno», tutti quelli del corso), se ne può togliere ma ne serve
  almeno uno. **«Aspetta fino al»** è facoltativo: di base l'ultimo giorno del periodo della campagna; vuoto = resta in
  lista finché non la si toglie (D4). Una voce per turno con `richiesta_id`, codice, posizione in graduatoria e «fino al»;
  la richiesta passa a `IN_ATTESA` ed esce dalla coda, ma tiene la sua posizione. Tutto o niente.
- Ordine in lista: prima i **passaggi di livello**, poi chi viene da una campagna (per posizione in graduatoria e poi per
  data), poi gli altri per data di arrivo. Chi arriva dalla campagna passa davanti a chi era in lista senza campagna (D6).
- **Uscita alla data**: un lavoro pianificato (`UsciteAttesa`, dopo la mezzanotte Europe/Rome e all'avvio) chiude le voci
  con «fino al» passato, stato `USCITA`, evento senza autore («dal gestionale»). La richiesta della campagna non cambia.

**Rinuncia dopo l'accettazione** (`RinunciaService`).

- «Rinuncia con rimborso» vale per una richiesta `ISCRITTA` o `ACCETTATA` con abbonamento (acconto). L'anteprima mostra
  il pagato, la percentuale della regola «Recesso» al giorno della rinuncia e l'importo proposto; con «Cambiare l'importo
  proposto» l'**importo finale** si corregge, con **nota obbligatoria** che resta nella descrizione del movimento e nello
  storico del cliente. La risposta «rinuncia» di prima su una iscritta dà 409 `SERVE_RECESSO`. Una `ACCETTATA` senza
  abbonamento rinuncia come prima, senza soldi.
- Una sola transazione: iscrizioni non iniziate tolte, iniziate chiuse al giorno della rinuncia, abbonamento in recesso,
  rimborso dove dice la regola, proposta `RIFIUTATA`, richiesta `RINUNCIATA`, evento `RECESSO`. Il posto rientra subito
  nella coda. **Recesso prima dell'inizio** (D7): l'abbonamento finisce il giorno prima dell'inizio (zero giorni, mai
  valido al tornello); per questo V52 ammette `al >= dal - 1`.

**Acconto** (`AccontoCampagne`).

- Impostazione della società, copiata nella campagna, spenta di base; acceso richiede un importo. Con l'acconto la
  conferma richiede l'abbonamento: **rata 1 = acconto** con la scadenza della proposta, le altre rate dalla regola
  «Rate» sul residuo in parti uguali, senza regola una rata sola col residuo (D3, da riconfermare con
  l'amministrazione prima dei soldi veri). La richiesta è `ACCETTATA` e il posto resta tenuto, ma non c'è ancora l'iscrizione.
- A rata 1 pagata del tutto (evento `RataPagata` di `pagamenti`, dopo il commit del pagamento) la campagna iscrive ai
  turni, senza utente, e la richiesta diventa `ISCRITTA`. Il pagamento **non si annulla mai** per un errore della
  campagna: la richiesta resta accettata con una nota e il giro notturno ritenta.
- Acconto **non pagato per niente** alla scadenza, con la scadenza automatica accesa: il giro notturno annulla
  l'abbonamento a catena (ADR 0031, voce di sistema «Acconto non pagato») e la richiesta diventa `SCADUTA`. Pagato in
  parte: nessun annullo automatico, decide la segreteria.

**Chiusura** (`ChiusuraService`, sezione 8). Permesso «Campagne», campagna aperta; senza proposte `PROPOSTA` né
`ACCETTATA` (409 `PROPOSTE_APERTE` con `quante`). Le bozze si tolgono. Le richieste rimaste vanno **in attesa** (solo le
nuove in graduatoria o scadute) o **si chiudono**; le riconferme rimaste si chiudono sempre (D5). Per mandare in lista
d'attesa serve **anche «Iscrizioni»**, perché è un'azione delle iscrizioni (decisione del 14/12/2026): senza, 403; il
foglio lo dice prima e tiene possibile «Chiudi tutte».

**Moduli e blocchi.** Facciate pubbliche nuove: `pianovasca.Iscrizioni` (`aggiungiInAttesa` con `OrigineCampagna`,
`iscriviDalGestionale`), `clienti.AbbonamentiListino` (recesso con importo finale e ultimo giorno prima dell'inizio, annullo
automatico), `listino.Listino` (rate con acconto), `pagamenti.Pagamenti` (`RataPagata`, `statoRata`). `attesa` non ha
chiave esterna verso `richiesta`: nessun modulo dipende da `campagne`. Ogni azione che cambia gli occupati o l'ordine
(invio, «passa», attesa, recesso, acconto, chiusura) blocca la riga della campagna. Nuovi stati: `DA_PROPORRE → CHIUSA`,
`SCADUTA → IN_ATTESA`, `ACCETTATA → SCADUTA`, `ISCRITTA → RINUNCIATA`.

**Permessi.** Coda, invio, «passa», attesa, rinuncia: «Iscrizioni» (leggere la coda anche con «Campagne»); importo corretto:
in più «Cambiare l'importo proposto»; chiusura e acconto nella campagna: «Campagne»; acconto nelle impostazioni:
«Impostazioni della società».

### 8. Scadenze, ripristino, attesa, chiusura

- **Scadenza automatica** (accesa di base): a fine giornata le proposte aperte oltre la scadenza diventano «scadute»,
  il posto si libera e la richiesta è «scaduta», con «avvisata il …». Spenta, il gestionale mostra «scaduta da N
  giorni» e la segreteria decide (la segna scaduta, registra la risposta o la rinuncia).
- **Azioni del gestionale, senza utente.** La scadenza automatica non agisce a nome di nessuno: niente utente «di
  sistema», che sarebbe un account con un ruolo, comparirebbe nello staff e potrebbe ricevere permessi. È un metodo a
  parte del modulo, chiamato solo dal lavoro pianificato (pochi minuti dopo la mezzanotte, Europe/Rome, e all'avvio del
  server per recuperare una notte persa; ripeterlo non cambia niente), che fa solo ciò che l'impostazione accesa
  permette e lascia nello storico un evento senza autore («dal gestionale»), come già le scadenze del borsellino e i
  promemoria. Non chiama azioni di altri moduli, salvo metodi espliciti «di sistema» con il motivo automatico: in fase 4
  `AbbonamentiListino.annullaDalGestionale` (acconto non pagato) e `Iscrizioni.iscriviDalGestionale` (acconto pagato).
- **Riconferma senza risposta**: perde il posto, che va alla graduatoria. La segreteria la **ripristina** a mano finché
  il posto non è stato dato ad altri, cioè finché nel corso c'è almeno un posto libero (bozze e proposte aperte contano
  come occupate). Oppure la fa **rientrare tra le richieste nuove** (categoria «frequentava prima», arrivata adesso).
- **Rifiuto del turno proposto** (richiesta nuova), impostazione: di base resta in graduatoria fuori da quel turno;
  oppure esce.
- **Attesa lunga**: una richiesta senza posto può passare alle **liste d'attesa** dei suoi turni preferiti (ADR 0015),
  con «aspetta fino al» (facoltativo). Nelle liste vengono dopo i passaggi di livello e, tra loro, nell'ordine della
  graduatoria; poi gli altri in ordine di arrivo. Alla data escono da sole (stato «uscita»), con una voce nello storico
  senza autore. Regole precise nella 7c.
- **Chiusura della campagna**: si sceglie se le richieste rimaste vanno in attesa (con la data) o si chiudono; in attesa
  vanno solo le nuove, le riconferme rimaste si chiudono. Le proposte aperte e le accettate vanno chiuse prima (la pagina
  le elenca). Per la lista d'attesa serve anche «Iscrizioni». Una campagna chiusa resta in sola lettura.

### 9. Iscrizione, pagamenti, acconto, rinunce

- **«Conferma e iscrivi»** crea l'iscrizione ai turni (ADR 0008) per il periodo e, nello stesso foglio, propone
  l'abbonamento dal listino della stagione (offerta del corso, frequenza dalle volte, importo proposto con le regole,
  rate comprese). Chi ha «Cambiare l'importo proposto» lo cambia con il motivo.
  **Campagna di un periodo** (fase 1, decisione dell'utente del 07/12/2026): il prezzo proposto è quello della stagione
  in proporzione alle settimane in cui l'iscrizione vale (dal giorno da cui vale alla fine del periodo) rispetto alle
  settimane della stagione; la percentuale si vede accanto all'importo e si corregge solo con «Cambiare l'importo
  proposto». Il prezzo della stagione è quello senza la riduzione per l'iscrizione tardiva, che non si somma alla
  proporzione. Senza periodo vale il listino com'è. I prezzi per periodo nel listino sono rimandati. Si può non vendere l'abbonamento (lo si
  vende dopo dalla scheda).
- **Pagare per confermare**, impostazione della società: di base **si conferma senza pagare** e si paga con le rate
  solite; oppure **con acconto** (importo impostabile): accettando nasce l'abbonamento con la prima rata uguale
  all'acconto e scadenza uguale a quella della proposta; la richiesta resta «accettata» e diventa «iscritta» quando la
  prima rata è pagata (regole nella 7c). Se scade senza pagare, l'abbonamento si annulla da sé (annullo a catena, ADR 0031) e la proposta
  è scaduta. Così l'acconto è parte di quanto pagato e il rimborso lo conta.
- **Rinuncia dopo aver accettato**: è il recesso che esiste già (ADR 0018, parte 4). La percentuale di rimborso viene
  dalla regola «Recesso» della stagione (tabella data → percentuale; di partenza alla Leone 100% fino al 31 luglio … 40%
  fino al 31 dicembre, poi niente); la segreteria la corregge con una nota se ha «Cambiare l'importo proposto»; il
  rimborso va dove dice la regola (di base nel borsellino). L'iscrizione non ancora iniziata si toglie, il posto si
  libera per lo scorrimento.
- Il recesso fatto dalla scheda del cliente libera il posto allo stesso modo: i posti si contano dalle iscrizioni.

### 10. Permessi e dati personali

- **«Iscrizioni»** (esiste, per impianto): vedere richieste e graduatoria, registrare richieste e risposte per conto
  della famiglia, assegnare i turni, inviare proposte, segnare gli avvisi, ripristinare le scadute, iscrivere.
- **«Campagne»** (nuovo, per impianto, gruppo Piscina; di partenza a coordinatori e segreteria): creare, impostare,
  aprire e chiudere le campagne, cambiare criteri e date, correggere una categoria o un «arrivata il», esportare
  l'elenco per lo staff.
- **«Livelli»** (esiste): gli esiti. Rimborsi e importi con i permessi dei pagamenti che esistono.
- Impostazioni › Campagne con «Impostazioni della società».
- Tutti i controlli nel backend. Gli istruttori non vedono la graduatoria. Le richieste hanno solo i dati che servono ai
  criteri: niente salute, niente reddito. L'elenco con i nomi non esce dal gestionale.

### 11. Moduli

- Tutto nel modulo `campagne`, che usa gli altri solo dalle loro classi pubbliche: `pianovasca` (corsi, turni del
  periodo con posti e occupati, esiti, livello successivo, iscrivere, liste d'attesa: oggi `IscrizioniService` e
  `AttesaService` non sono pubblici, serve una classe pubblica), `clienti` (gruppi verificati, giorni per rispondere,
  vendita dell'abbonamento, recesso), `listino` (offerta e importo proposto, regola di recesso), `pagamenti` (addebiti,
  evento di rata pagata), `identita` (fratelli, tutori), `societa` (stagioni e periodi), `notifiche` (email).
- Nessun modulo dipende da `campagne`. La lista d'attesa ricorda solo l'id della richiesta da cui viene.
- `campagne` espone una classe pubblica `Campagne` (posizione, stato, risposta a una proposta) che un domani userà il
  modulo `famiglie`.

### 12. Cosa resta per l'app delle famiglie (parte B, non ora)

Già pronto nei dati: canale «app», codice di domanda, account che chiede accanto alla persona che frequenta, gruppi
dichiarabili da verificare, proposte con scadenza e stato che la famiglia potrà accettare o rifiutare da sé, storico con
«per conto della famiglia» sì/no, la posizione calcolata dal server. I servizi ricevono chi agisce (persona dello staff
o account famiglia), così l'app userà le stesse regole.

Da fare con l'app (ADR 0027): registrazione con email e codice fiscale controllato, collegamento account → persone
confermato dalla segreteria, richieste e conferme in autonomia, conto alla rovescia, cambio delle preferenze e
«aspetto fino al», pagamento con bonifico (QR EPC e dati da copiare; i dati della segreteria per pagare di persona),
account inattivi, consensi e informativa. Il recesso di 14 giorni per gli acquisti online (Codice del consumo, art. 59)
va verificato allora.

### 13. Impostazioni della società (Impostazioni › Campagne, con i valori di base)

| Scelta | Di base | Altre possibilità |
| --- | --- | --- |
| Durata della proposta di riconferma | 7 giorni | 1–60 |
| Durata della proposta per una richiesta nuova | 3 giorni | 1–60; più lunga per gruppo |
| Durata della proposta di scorrimento | 2 giorni | 1–60 |
| Scadenza automatica | accesa | spenta (decide la segreteria) |
| Pagare per confermare | no | acconto di … € (copiato nella campagna) |
| Rifiuto del turno proposto | resta in graduatoria fuori da quel turno | esce |
| Fratelli nello stesso turno | si può chiedere | spento |
| Criteri della graduatoria | nessuno (solo ordine di arrivo) | categorie in ordine |
| Chiusura delle precedenze | una data per campagna | nessuna (sempre aggiornata) |
| Prefisso del codice di domanda | sigla dell'impianto + anno | testo libero |
| Testi delle email | riconferma, proposta, scorrimento, scorrimento su un turno non scelto, scadenza | modificabili, con segnaposto (`{codice}`, `{motivo}`) |

### Alternative scartate

- **Un ADR nuovo al posto di questo**: lascerebbe una proposta mai accettata e i rimandi del codice divisi (vedi sopra).
- **Assegnazione automatica subito**: più difficile da spiegare a una famiglia e da controllare; nessun gestionale del
  settore la fa. Arriva dopo, sopra la griglia.
- **Graduatoria a punteggi** (come i comuni): servono a criteri sociali numerosi; a una società sportiva bastano 3–5
  categorie, più facili da spiegare.
- **Graduatoria pubblicata con i nomi** o anche solo con i codici: ogni famiglia deve conoscere solo la sua posizione.
- **Precedenza come proprietà del gruppo** (proposta di novembre): l'ordine dei criteri mescola gruppi e altre
  condizioni, e può cambiare da campagna a campagna.
- **Scorrimento automatico**: la segreteria vuole decidere chi chiamare; si potrà aggiungere come impostazione.
- **Calendario dei rimborsi proprio delle campagne**: la regola «Recesso» della stagione dice già la stessa cosa.
- **Sorteggio come spareggio**: nessuna società vicina lo usa; si aggiunge come criterio se qualcuno lo chiede.

## Conseguenze

- La parte 12 dell'ADR 0018 è questo ADR. La «parte B» dell'ADR 0027 è la sezione 12.
- Nuove migrazioni: periodi; impostazioni delle campagne; campagne con corsi, turni, criteri; richieste con turni
  preferiti ed eventi; proposte con turni; codice univoco; `attesa.richiesta_id`, `attesa.fino_al` e l'ordine di chi
  viene da una campagna; `gruppo_clienti.giorni_per_pagare` → `giorni_per_rispondere`; i gruppi con precedenza diventano
  i criteri predefiniti e la colonna `precedenza` non si usa più (resta nello schema: vedi sotto).
- **Colonne vecchie dei gruppi** (fase 1): `giorni_per_rispondere` è una colonna nuova, copiata da `giorni_per_pagare`,
  e i gruppi con precedenza diventano i criteri predefiniti nell'ordine dell'elenco; `giorni_per_pagare` e `precedenza`
  **restano nello schema, non usate dal codice**. Toglierle o rinominarle romperebbe i dati demo già pubblicati
  (V1023, V1025 le scrivono e, su un database nuovo, girano dopo tutte le migrazioni dello schema). Un file demo nuovo
  rimette i valori della demo nei campi nuovi.
- `pianovasca` e `clienti` aprono classi pubbliche per iscrivere, contare i posti, aggiungere alle liste d'attesa,
  vendere un abbonamento e fare un recesso.
- Le richieste di minori passano dallo sportello al gestionale: niente dati veri nel repository, nei test, nei mockup o
  negli screenshot; i dati demo hanno una campagna con persone inventate.
- Fase 4 (V52): `richiesta.saltata_il`, tipi di evento `SALTATA`, `IN_ATTESA`, `CHIUSA`, `RECESSO`; acconto e testo del
  turno non scelto in impostazioni e campagna; `attesa` con richiesta, codice, ordine, «fino al» e stato `USCITA`;
  l'abbonamento può finire il giorno prima dell'inizio. Demo `V1034`.
- La scadenza automatica è un lavoro pianificato, come i promemoria: va provato con il fuso Europe/Rome.
- Le richieste con più volte a settimana sono assegnate a mano; l'`Ottimizzatore` oggi tratta una volta sola.
- Fase 3: `campagna_turno` (posti della campagna per turno) e un indice unico «una proposta che occupa per richiesta»;
  `pianovasca` apre una domanda pubblica sui turni delle persone (per i fratelli) e, se serve, sugli esiti per persona.
- I servizi devono tenere i posti sotto controllo anche con due persone che assegnano insieme. Poiché un corso sta in
  una sola campagna aperta per periodo, si blocca **la riga della campagna** (non i turni, che sono di `pianovasca`) in
  ogni azione che cambia gli occupati: preparare (anche la riconferma tardiva), inviare, rispondere, iscrivere,
  ripristinare, la scadenza automatica.
- **Cosa va in quale fase** (decisione del 06/12/2026, piano della fase 1): «rientra tra le richieste nuove» va nella
  fase 2, con il codice di domanda e la graduatoria; la lista d'attesa con richiesta, «fino al» e ordine
  (`aggiungiInAttesa` completo) e il recesso con l'importo finale correggibile (nota obbligatoria nello storico del
  cliente e nel movimento del borsellino) andarono nella fase 4 (fatta): nella fase 1 una riconferma si rinuncia solo prima di
  essere iscritta, quando non c'è ancora niente da rimborsare. Il codice di domanda è delle richieste nuove: le
  riconferme restano senza (deciso nella fase 2; chi rientra tra le nuove lo riceve con la richiesta nuova).
