# 0031 · Annullamenti con motivo

**Stato:** accettata (29/11/2026). Ricerca di settore del subagente `ricerca-dominio`, decisioni dell'utente della
stessa data e scelte sui mockup del 29-30/11/2026 (vedi «Decisioni dell'utente» in fondo). Aggiornata il 30/11/2026:
il meccanismo della restituzione dei contanti (compensazione invece di annullare l'uscita alla riapertura) e il
pagamento misto (solo i contanti restano nel giorno).

## Contesto

Oggi ogni registrazione si annulla a modo suo:

- **pagamento e addebito** (`ContoCliente.svelte`): un modulo nella card con un motivo libero obbligatorio (300
  caratteri), permesso «Annullare pagamenti» (`PAGAMENTI_ANNULLA`);
- **ricevuta** (`RicevutaRiga.svelte`): motivo libero obbligatorio e «Rifalla subito», stesso permesso; il PDF stampa
  «ANNULLATA» e il motivo libero;
- **certificato, tesseramento, abbonamento** registrati per errore (`SchedaCliente.svelte`): due tocchi «Annulla?»,
  permesso «Clienti», nessun motivo e nessun autore (le tabelle hanno solo `annullato_il`);
- **sospensione**: due tocchi, senza motivo né autore (`annullata_il`).

Nessuna norma italiana chiede un campo «motivo». Valgono però l'art. 2219 c.c. (una registrazione non si cancella, la
correzione lascia traccia) e, per le ASD, la circolare 18/E del 2018 (registro dei contanti con la causale). La difesa
vera contro gli abusi sono il permesso, l'annullo che resta visibile e un elenco degli annullamenti per chi controlla.
Il motivo serve a spiegare dopo: contestazioni, controlli, domande del commercialista.

C'è anche un difetto nella cassa. Il pagamento in contanti annullato **dopo** la chiusura della sua sessione sparisce
dai conti di oggi senza lasciare un'uscita: gli «attesi» della cassa di oggi restano più alti del cassetto e alla
chiusura risulta una differenza. In più l'elenco dei contanti di una chiusura passata si ricalcola (`vociDi`) senza il
pagamento annullato, e non combacia più con i totali fotografati.

Il design system lascia «Conferma con motivo» tra le cose ancora da decidere.

## Decisione

### Una sola forma: il foglio «Annulla…»

- Un foglio comune (`Foglio` + `ModuloFoglio`, con `pericolo` e `uscita="Torna indietro"`) per tutti gli annullamenti
  con motivo. Dall'alto in basso:
  1. il **titolo** dice cosa si annulla, con i dati che lo riconoscono: «Annullare il pagamento di 45 €, contanti,
     12/11?», «Annullare la ricevuta 2026-0042?», «Annullare il tesseramento 2026/27?»;
  2. il **motivo**: le voci per quel tipo di registrazione, come **tessere** a tutta larghezza (`.scelto` sulla voce
     scelta); «Altro» apre un campo di testo (300 caratteri, obbligatorio se si sceglie «Altro»; il contatore compare
     solo da 250 caratteri in su). Dove il motivo è facoltativo, «facoltativo» sta accanto all'etichetta «Motivo» e un
     secondo tocco sulla tessera scelta toglie la scelta;
  3. una **riga con la conseguenza**, corta, con il resto nel fumetto «i» («Le sue 2 ricevute si annullano con lui.»,
     «Escono 45 € dalla cassa di oggi.», «Il numero resta usato.»);
  4. un pezzo proprio del tipo, se c'è («Rifalla subito» della ricevuta);
  5. «Torna indietro» e il pulsante rosso con verbo e oggetto («Annulla il pagamento», «Annulla e rifai»): **rosso
     pieno** (`danger` su `on-danger`) quando è abilitato, con il bordo come ogni pulsante disabilitato finché manca il
     motivo.
- La domanda intera sta nel titolo del foglio (variante A del mockup): sul telefono va su due righe.
- Se la registrazione non si può più annullare (limite di tempo, pagamenti collegati), il foglio si apre lo stesso e il
  blocco, su due righe con l'attacco in grassetto («Messaggi di blocco»), **prende il posto del motivo**; il pulsante
  rosso resta disabilitato.
- **La sospensione resta a due tocchi** («Annulla?»): si inserisce per errore e si annulla subito, senza motivo.
- **«Termina oggi» resta separato**: chiude, non annulla (recesso compreso).

### Per tipo di registrazione

| Registrazione | Motivo | Testo libero | Chi | Limite di tempo |
|---|---|---|---|---|
| Pagamento | obbligatorio | solo con «Altro» | «Annullare pagamenti» | l'impostazione (sempre / in giornata / fino alla chiusura della cassa) |
| Addebito non pagato | obbligatorio | solo con «Altro» | «Annullare pagamenti» | come i pagamenti, ma «fino alla chiusura della cassa» vale «in giornata» |
| Ricevuta | obbligatorio | solo con «Altro» | «Annullare pagamenti» | nessuno |
| Abbonamento registrato per errore | facoltativo | solo con «Altro» | «Clienti» | nessuno |
| Tesseramento registrato per errore | facoltativo | solo con «Altro» | «Clienti» | nessuno |
| Certificato registrato per errore | facoltativo | **mai** | «Clienti» | nessuno |
| Sospensione | nessuno | – | «Clienti» | nessuno |

- **Certificato: niente testo libero.** Un motivo scritto a mano potrebbe contenere dati sulla salute (ordinanza del
  Garante del 24/11/2022): per il certificato non esiste una voce «Altro» e l'API rifiuta un testo (400). Le voci del
  certificato si modificano nelle Impostazioni come le altre; un fumetto sconsiglia di scriverci dati sanitari.
- **Certificato «non più valido»** (sospeso o revocato dal medico) **non è un annullamento**: è uno stato del
  certificato, con la data da cui non vale e il perché scelto tra due voci fisse («Sospeso», «Revocato»), senza testo.
  Il certificato resta nello storico, valido fino al giorno prima. **Non torna valido**: serve un certificato nuovo.
  Il tornello lo tratta come scaduto da quella data («Certificato medico non più valido dal 03/12/2026.», data nel formato lungo come gli altri messaggi del tornello), senza dire
  perché; per scadenze e promemoria conta come scaduto.
- **Dove si segna** (variante A del mockup): una voce del menu «⋯» del certificato, «Segna non più valido…», rossa e
  ultima, apre un foglio suo (data «Non vale dal», «Sospeso / Revocato», nessun testo). Se lo stato è stato segnato per
  errore, la voce del menu diventa «Rimuovi lo stato «non più valido»», con la conferma in due tocchi color **cloro**
  (non rossa): così nel menu resta una sola voce rossa. Chi toglie lo stato e quando restano salvati.
- **Annulli a catena.** Annullare un pagamento annulla le sue ricevute (come oggi); annullare un abbonamento o un
  tesseramento annulla i suoi addebiti non pagati (come oggi, e si ferma se ci sono pagamenti). Le registrazioni
  annullate a catena sono segnate **automatiche**, con la voce di sistema («Pagamento annullato», «Abbonamento
  annullato») e il motivo della registrazione che le ha causate; nell'elenco stanno dentro la riga che le ha causate.
- **Federazione: niente per ora.** L'annullo del tesseramento non avvisa del portale della federazione; si aggiungerà
  se servirà.
- **Ricevuta già consegnata:** resta «annulla e rifai» come oggi (rischio aperto, sotto).

### Cosa resta nello storico e in stampa

- Ogni annullo tiene **chi**, **quando**, la **voce** del motivo (copia del testo presa al momento) e, se c'è, il
  **testo libero**. Nella scheda la riga annullata è sbiadita, con la pillola «Annullato» e, sotto, «annullato il 12/11
  da Giulia Rossi · Registrato due volte».
- **Le righe annullate della scheda** (certificati, tesseramenti, abbonamenti) arrivano in **elenchi separati** del
  DTO della scheda, accanto a quelli validi: le letture che contano (validità, tornello, scadenze) usano solo gli
  elenchi dei validi, e lo storico mostra gli annullati senza doverli filtrare.
- **Una voce eliminata o rinominata** nelle impostazioni non cambia gli annulli passati: leggono la copia (ADR 0030).
- **PDF della ricevuta annullata:** «ANNULLATA», la **sola voce** del motivo (mai il testo libero, che è una nota
  interna) e il rimando alla ricevuta nuova. Un annullo vecchio, con solo il testo libero, stampa «ANNULLATA» senza
  motivo.
- **Chiusura di cassa:** una chiusura già fatta non cambia mai (né totali né elenco).

### Contanti annullati dopo la chiusura della cassa

- **Il pagamento è ancora nella sessione aperta** (o in quella «virtuale» della chiusura per giornata): basta il filtro
  attuale, il pagamento esce dagli attesi. Nessuna uscita, se no si conterebbe due volte.
- **Il pagamento è già dentro una chiusura:** per ogni riga contanti del pagamento (`pagamento_metodo` con la copia
  «contanti») si registra un'**uscita di restituzione** (`uscita`, con `pagamento_id` verso il pagamento annullato e
  `registrato_il` = adesso, metodo dalla **copia**: il metodo può essere stato eliminato). L'uscita entra da sola negli
  usciti, negli attesi, nei totali per metodo e nell'elenco della cassa di oggi, come «Contanti restituiti · pagamento
  del 12/11 annullato».
- **Compensazione, non cancellazione.** Un pagamento annullato che ha una restituzione attiva **resta tra le entrate**
  della sua sessione e degli incassi del suo giorno; l'uscita di restituzione lo compensa nella cassa e nel giorno
  dell'annullo. Ogni sessione e ogni giorno restano veri da soli, e la somma su un periodo che li comprende tutti e due
  dà zero. Un pagamento annullato **senza** restituzione (annullato nella stessa sessione, o non in contanti) esce dalle
  entrate come oggi.
- **Quale cassa:** quella da cui si annulla (`X-Cassa`, come le altre uscite), con il ripiego sulla principale. La
  domanda «sta già in una chiusura?» si fa invece sulla cassa del pagamento originale.
- **Nessuna cassa aperta** (chiusura per turno): l'uscita si registra lo stesso e finisce nella prossima sessione,
  segnata «a cassa chiusa», come i pagamenti fatti a cassa chiusa. Con la chiusura per giornata entra nella sessione del
  giorno.
- **Il modulo pagamenti non conosce le sessioni.** Lo chiede alla cassa con un'interfaccia pubblica di `pagamenti`
  implementata da `cassa`, come `ControlloMetodi`. Tutto nella stessa transazione dell'annullo: niente evento
  asincrono che possa perdersi.
- **Riaprire una chiusura non tocca le restituzioni.** Il pagamento annullato con restituzione resta nelle entrate della
  sessione riaperta, e l'uscita resta dov'è (anche in un'altra cassa, con la cassa per postazione). Una prima idea,
  annullare l'uscita alla riapertura, è stata scartata: con le casse per postazione sfasava due casse (pagamento su A
  annullato da B: riaperta A, A risultava +45 mentre B aveva già scalato i 45) e gli Incassi su un periodo davano −45
  invece di 0.
- **L'elenco di una chiusura passata** mostra i pagamenti com'erano alla chiusura: quelli annullati dopo restano,
  con la pillola grigia «annullato dopo la chiusura», così elenco e totali fotografati combaciano (correzione del
  difetto). La pillola vale anche per il pagamento annullato con restituzione che sta in una sessione riaperta o in una
  chiusura richiusa: lì il pagamento è conteggiato come oggi (misto: solo i contanti), non com'era alla prima chiusura.
- **Incassi** (cassa del giorno, periodo, registro): il pagamento annullato con restituzione resta nel giorno in cui
  era stato incassato, con la pillola grigia; l'uscita di restituzione sta nel giorno dell'annullo. I totali per metodo
  e i CSV seguono la stessa regola; se il pagamento era misto, restano solo i contanti (importo e metodi ridotti).
- **Carte e bancomat** annullati dopo la chiusura non muovono il cassetto: nessuna uscita. Lo storno sul POS si fa sul
  POS (rischio aperto).
- **Pagamento misto (contanti + carta o bancomat) annullato dopo la chiusura:** resta tra le entrate del suo giorno
  **solo per la parte in contanti**, compensata dall'uscita di restituzione; la parte su carta o bancomat (stornata sul
  POS) esce dai conti come un annullato senza restituzione. Così sul periodo tornano a zero anche i totali per metodo
  (30 € contanti + 15 € carta, annullato: il giorno del pagamento Contanti 30 e Carta 0; il giorno dell'annullo l'uscita
  −30; insieme 0 e 0). Vale ovunque c'è la compensazione: Incassi (`totale`, `perMetodo`, elenco), voci di cassa e attesi
  della sessione (anche riaperta e richiusa). Nell'elenco degli Incassi il pagamento ha `importo` e `metodi` ridotti ai
  soli contanti, `annullatoDopo` vero e `importoOriginale` con l'importo pagato davvero. **Fa eccezione l'elenco di una
  chiusura passata**, che mostra il pagamento com'era alla chiusura (anche la carta), perché combaci con i totali
  fotografati. Le chiusure già fatte non cambiano mai.

### Limite di tempo

- Impostazione «Fino a quando si può annullare un pagamento»: **sempre** (di partenza), **solo in giornata** (stesso
  giorno di calendario, Europe/Rome, della registrazione) o **fino alla chiusura della cassa** (finché la sessione che
  contiene il pagamento non è chiusa).
- **Addebiti non pagati:** «sempre» e «in giornata» come i pagamenti; con «fino alla chiusura della cassa» valgono «in
  giornata», perché un addebito non sta in una cassa.
- **Ricevute, certificati, tesseramenti, abbonamenti:** nessun limite.
- **Nuovo permesso «Annullare senza limite di tempo»** (`ANNULLA_SENZA_LIMITE`): chi ce l'ha (e anche «Annullare
  pagamenti») annulla oltre il limite. Di partenza a chi ha «Ruoli e permessi» (direzione) e all'admin, che ha sempre
  tutti i poteri.
- Oltre il limite il backend risponde 409 su due righe: «**Non si può più annullare:** il pagamento è in una cassa già
  chiusa.» / «**Chiedi a chi può annullare senza limite di tempo:** di solito la direzione.».
- Il controllo sta nel servizio; il DTO porta `annullabile` e `bloccoAnnullo`, calcolati solo per chi ha il permesso.

### Modello dei dati

Nuovo modulo **`annullamenti`** (dipende da `identita` e `societa`): le voci dei motivi, l'impostazione del limite e
l'elenco «Annullamenti». Gli altri moduli lo usano con la sua classe pubblica `MotiviAnnullamento` e non leggono le sue
tabelle; lui non legge le loro (vedi «Elenco»).

- `motivo_annullamento`: `id`, `testo` (80), `ambiti` (`PAGAMENTO`, `ADDEBITO`, `RICEVUTA`, `ABBONAMENTO`,
  `TESSERAMENTO`, `CERTIFICATO`; una voce può valere per più ambiti), `con_testo` (la voce «Altro»: chiede il testo;
  non ammessa con l'ambito `CERTIFICATO`), `ordine`, `attivo`. «Altro» per pagamento, addebito e ricevuta è
  **richiesto dal sistema**: non si elimina e non si spegne; per gli altri ambiti si elimina.
- Voci di partenza (nella migrazione, non nei dati demo):

  | Voce | Ambiti |
  |---|---|
  | Registrato due volte | tutti |
  | Importo sbagliato | pagamento, addebito, ricevuta |
  | Persona sbagliata | tutti |
  | Metodo di pagamento sbagliato | pagamento |
  | Il cliente ha rinunciato | pagamento, addebito |
  | Intestata alla persona sbagliata | ricevuta |
  | Dati sbagliati | ricevuta |
  | Date sbagliate | abbonamento, tesseramento, certificato |
  | Tipo sbagliato | certificato |
  | Altro (con testo, richiesto dal sistema) | pagamento, addebito, ricevuta |
  | Altro (con testo) | abbonamento, tesseramento |

  Le due «Altro» sono righe distinte, così quella degli ambiti facoltativi si elimina senza toccare l'altra.
- `impostazioni_annullamenti` (una riga): `limite_pagamenti` (`SEMPRE`, `GIORNATA`, `CHIUSURA_CASSA`).
- `MotiviAnnullamento.scelto(ambito, motivoId, testo)` controlla la scelta (voce attiva, dell'ambito; testo
  obbligatorio con `con_testo`, vietato per il certificato, al massimo 300) e restituisce la copia da salvare.
- **Su ogni registrazione annullabile** (pagamenti: `pagamento`, `addebito`; ricevute: `ricevuta`; clienti:
  `abbonamento`, `tesseramento`, `certificato_medico`):
  - `motivo_id` (facoltativo, `on delete set null`), `motivo_voce` (copia del testo della voce),
    `motivo_annullamento` (il testo libero; esiste già su pagamento, addebito, ricevuta; mai sul certificato),
    `annullo_automatico` (annullato a catena);
  - `annullato_da` dove manca (abbonamento, tesseramento, certificato; `annullata_da` sulla sospensione).
  - I motivi liberi già salvati restano in `motivo_annullamento`, con `motivo_voce` vuota: si leggono come prima.
- `uscita.pagamento_id` (facoltativo): l'uscita di restituzione di un pagamento annullato dopo la chiusura.
- **Stato del certificato** (`certificato_medico`): `non_valido_dal` (data), `non_valido_perche` (`SOSPESO`,
  `REVOCATO`), `non_valido_segnato_da`, `non_valido_segnato_il`. Niente testo libero. Quando lo stato si toglie (segnato
  per errore) i quattro campi si svuotano e restano **chi e quando**: `non_valido_tolto_da`, `non_valido_tolto_il`
  (migrazione `V45`).
- **Permessi nuovi** (`identita.Permesso`, gruppo «Clienti e accessi»): `ANNULLA_SENZA_LIMITE` («Annullare senza limite
  di tempo») e `ANNULLAMENTI_ELENCO` («Vedere gli annullamenti»). Di partenza: il primo ai ruoli che hanno `RUOLI`; il
  secondo ai ruoli che hanno `RUOLI` e al `COORDINATORE`. L'admin non ha righe in `ruolo_permesso`: ha già tutto.
- Le migrazioni sono nuove, a partire da `V41`, una per modulo (numeri nel piano di lavoro).

### API

- `POST /api/pagamenti/{id}/annulla` e `POST /api/pagamenti/addebiti/{id}/annulla`: corpo `{motivoId, testo}`
  (`PAGAMENTI_ANNULLA`, più il limite di tempo). Senza `motivoId` rispondono 400 su due righe: il vecchio corpo `{motivo}`,
  tenuto per il passaggio al foglio, è stato tolto (30/11/2026).
- `POST /api/ricevute/{id}/annulla`: `{motivoId, testo, rifai}` (`PAGAMENTI_ANNULLA`), senza più il vecchio `{motivo}`.
- `POST /api/clienti/{cosa}/{id}/annulla`: corpo facoltativo `{motivoId, testo}` (`CLIENTI`); per `certificati` un
  testo dà 400.
- `POST /api/clienti/certificati/{id}/non-valido` `{dal, perche}` e `DELETE /api/clienti/certificati/{id}/non-valido`
  (segnato per errore) (`CLIENTI`).
- `GET /api/annullamenti/motivi?ambito=…`: le voci attive, per chi può annullare in quell'ambito.
- Impostazioni (`IMPOSTAZIONI`): `GET/POST /api/impostazioni/motivi-annullamento`, `PUT/DELETE …/{id}`,
  `PUT …/ordine` (`{"ids": [...]}`); `GET/PUT /api/impostazioni/annullamenti` (il limite).
- `GET /api/annullamenti?dal&al&operatore&tipo` e `GET /api/annullamenti.csv` con gli stessi filtri
  (`ANNULLAMENTI_ELENCO`).
- I DTO delle registrazioni portano `annullatoDa`, `motivoVoce`, `motivoTesto`, `annullabile`, `bloccoAnnullo`; il
  certificato porta `nonValidoDal` e `nonValidoPerche`. Nella scheda, certificati, tesseramenti e abbonamenti annullati
  stanno in elenchi a parte rispetto a quelli validi; ogni riga annullata di un abbonamento porta anche `corso` (nome, se
  c'è) e `ingressi` (del carnet), come l'abbonamento valido; per certificati e tesseramenti sono `null`.
- Le voci di cassa e di Incassi portano `annullatoDopo` (pagamento annullato con restituzione; negli Incassi anche
  `importoOriginale`, vuoto per gli altri) e le uscite di
  restituzione il `pagamentoId`.

### Impostazioni › Prezzi e pagamenti › Annullamenti

- Il limite di tempo dei pagamenti: segmentato a tre, con la barra di salvataggio; nel fumetto la regola degli addebiti
  e il permesso per superarlo.
- Le voci dei motivi (variante A del mockup): **un solo elenco** modificabile (`ElencoModificabile`), con maniglia,
  interruttore e cestino, e sotto il nome le etichette dei tipi a cui vale la voce. Nel foglio: testo, ambiti come
  **chip con la spunta**, «Chiede di scrivere il motivo» (non disponibile se tra gli ambiti c'è il certificato). Una
  voce si elimina sempre: gli annulli passati tengono la copia (ADR 0030). «Altro» di pagamento, addebito e ricevuta ha
  il tag «Richiesta dal sistema», senza cestino né interruttore.
- **Nessuna regola «almeno una voce accesa»**: basta «Altro», sempre acceso, perché pagamento, addebito e ricevuta
  abbiano sempre una voce. Per gli ambiti facoltativi un elenco vuoto vuol dire che il foglio non chiede il motivo.
- Accanto alle voci del certificato, il fumetto: non scrivere dati sulla salute.
- Voce nell'indice della ricerca delle impostazioni; la pagina si vede con «Impostazioni della società».

### Elenco «Annullamenti» (vista di Incassi)

- Una vista in più della pagina Incassi, per chi ha «Vedere gli annullamenti»: gli annullamenti di un periodo,
  filtrabili per **operatore** e per **tipo**, dal più recente; si esporta in CSV come le altre viste di Incassi.
- Forma (variante B del mockup): **tabella** sul computer, **righe a scheda** sotto i 1024 px.
- Ogni riga: quando, chi, cosa (con l'importo per i soldi), la persona (link alla scheda), il motivo; gli annulli a
  catena stanno dentro la riga che li ha causati («con 2 ricevute»). Le uscite di restituzione si vedono nella riga del
  pagamento («45 € restituiti dalla cassa di oggi»).
- **Come si compone senza leggere le tabelle altrui:** `annullamenti` definisce l'interfaccia `FonteAnnullamenti`
  (righe di un periodo); `pagamenti`, `ricevute` e `clienti` la implementano sui loro dati. Il modulo `annullamenti`
  le unisce e filtra.
- Le righe di certificati, tesseramenti e abbonamenti si vedono solo a chi ha anche «Clienti». L'elenco non apre
  schede e non si registra come consultazione.

## Decisioni dell'utente (29/11/2026)

Prima della ricerca:

1. Le voci dei motivi si modificano nelle Impostazioni.
2. Il certificato «non più valido» è uno stato, non un annullamento; «registrato per errore» si annulla.
3. Federazione: per ora niente.
4. Limite di tempo libero con il permesso attuale, più l'impostazione «solo in giornata» / «fino alla chiusura della
   cassa»; di partenza «sempre».
5. Contanti annullati dopo la chiusura: contanti restituiti nella cassa di oggi, chiusura invariata.
6. Ricevuta già consegnata: resta «annulla e rifai».

Sulle domande aperte della proposta (tutte le raccomandazioni accettate):

1. Voci di partenza come nella tabella sopra.
2. Le voci del certificato si modificano nelle Impostazioni, mai con testo libero, con il fumetto sui dati sanitari.
3. «Altro» non si elimina per pagamento, addebito e ricevuta; si elimina per gli altri tipi.
4. Con una cassa per postazione i contanti restituiti escono dalla cassa da cui si annulla.
5. Nuovo permesso «Annullare senza limite di tempo», di partenza a direzione e admin.
6. Il limite vale per i pagamenti; per gli addebiti non pagati «fino alla chiusura della cassa» vale «in giornata»;
   ricevute, certificati, tesseramenti e abbonamenti senza limite.
7. Il PDF della ricevuta annullata stampa solo la voce.
8. Un certificato «sospeso» non torna valido (serve un certificato nuovo); per scadenze e promemoria conta come scaduto.
9. Nuovo permesso «Vedere gli annullamenti», di partenza a direzione, admin e coordinatori, con una vista dentro
   Incassi; le righe della scheda solo con «Clienti».
10. L'elenco si esporta in CSV, come Incassi.
11. Le impostazioni «Annullamenti» stanno in Prezzi e pagamenti.

Sui mockup (29-30/11/2026):

- **Foglio «Annulla…»: variante A**, la domanda intera nel titolo e i motivi come tessere.
- **Impostazioni › Annullamenti: variante A**, un solo elenco con le etichette dei tipi.
- **Elenco «Annullamenti» in Incassi: variante B**, tabella sul computer e righe a scheda sotto i 1024 px.
- **Certificato «non più valido»: variante A**, voce nel menu «⋯» con un foglio suo.

Sulle domande del designer:

- il pulsante rosso del foglio è rosso pieno quando è abilitato;
- con il motivo facoltativo, «facoltativo» sta accanto all'etichetta e un secondo tocco sulla tessera toglie la scelta;
- il contatore dei 300 caratteri compare solo da 250 in su;
- il blocco del limite di tempo prende il posto del motivo;
- la regola «almeno una voce accesa» si toglie: basta «Altro» sempre acceso;
- gli ambiti della voce sono chip con la spunta;
- «Rimuovi lo stato «non più valido»» ha la conferma cloro, così nel menu resta una sola voce rossa;
- la pillola «annullato dopo la chiusura» è grigia.

Sul pagamento misto (30/11/2026):

- un pagamento misto (contanti + carta o bancomat) annullato dopo la chiusura della cassa resta tra le entrate del suo
  giorno **solo per la parte in contanti**, compensata dall'uscita di restituzione; la parte su carta o bancomat esce
  dai totali come un annullato senza restituzione, così sul periodo tornano a zero anche i totali per metodo.

## Conseguenze

- Un modulo nuovo (`annullamenti`), due tabelle, colonne nuove in sei tabelle di tre moduli e una in `uscita`, due
  permessi nuovi.
- `Pagamenti.motivo()` lascia il posto a `MotiviAnnullamento.scelto()`; `RicevuteService.annulla` e
  `SchedaClientiService.annulla` ricevono il motivo; `annullaDi`, `chiudi` e l'ascoltatore delle ricevute segnano gli
  annulli automatici.
- La cassa implementa una seconda interfaccia di `pagamenti` (sta già in una chiusura?). `vociCassa` e i conti di
  Incassi tengono tra le entrate i pagamenti annullati con una restituzione attiva; la riapertura di una chiusura resta
  com'è oggi e non tocca le uscite.
- Il controllo «Certificato» del tornello, le scadenze e i promemoria leggono lo stato «non più valido»; il DTO della
  scheda separa le righe annullate da quelle valide.
- Frontend: il foglio comune `FoglioAnnulla` sostituisce i moduli nelle card di `ContoCliente` e `RicevutaRiga` e i
  due tocchi di certificato, tesseramento e abbonamento; scompare un altro uso di `scorriQui`. Incassi ha una vista in
  più (con le viste già oltre tre, resta la tendina).
- Design system: «Conferma con motivo» esce da «Ancora da decidere» e diventa «Foglio di annullo» tra i componenti
  comuni; `docs/regole-dominio.md` (Soldi) prende la regola dei contanti annullati dopo la chiusura e del limite.
- **App delle famiglie (ADR 0027):** quando mostrerà pagamenti, ricevute o certificati, una registrazione annullata
  comparirà come annullata, senza motivo né autore (sono note interne). Nessuna API delle famiglie in questo lavoro.
- **Fuori da questo ADR**, restano come sono: annullo di turni e richieste dello staff, eventi del piano vasca,
  passaggi di livello, movimenti a mano e versamenti della cassa, ricariche sul braccialetto, riapertura della cassa
  (motivo libero).

## Rischi aperti

- **Ricevuta già consegnata o mandata:** «annulla e rifai» è da confermare con il commercialista (nota di variazione,
  ricevuta con lo stesso numero, o altro). Finché no, resta come oggi.
- **Storno su carta o bancomat dopo la chiusura:** il gestionale registra l'annullo ma non lo storno sul POS; il
  riscontro POS del giorno dello storno può non tornare.
- **Contanti restituiti a cassa chiusa:** l'uscita va nella sessione dopo; chi apre deve sapere che quei soldi sono già
  usciti (si vede «a cassa chiusa», come per i pagamenti).
- **Due casse per un annullo:** con la cassa per postazione, il pagamento resta nelle entrate della cassa A e la
  restituzione esce dalla cassa B. Ogni cassa torna con il suo cassetto e il totale della società è giusto, ma chi
  guarda una cassa sola vede metà della storia: la pillola «annullato dopo la chiusura» e la descrizione dell'uscita
  («pagamento del 12/11 annullato») devono bastare a ricollegarle.
- **Pagamento annullato che resta nelle entrate:** chi legge un resoconto di un giorno passato può stupirsi di trovare
  un pagamento annullato tra gli incassi; la pillola grigia lo spiega, e il CSV deve portare la stessa colonna.
- **Voci scritte dalla società:** chi gestisce le impostazioni potrebbe scrivere nelle voci del certificato qualcosa di
  sanitario; il fumetto lo sconsiglia, ma il gestionale non lo può impedire.
