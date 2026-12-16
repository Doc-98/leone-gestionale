# Scenari della demo

I personaggi dei dati demo (`backend/src/main/resources/db/demo`, profilo `demo`) e cosa mostra ciascuno. Gestionale e app
delle famiglie raccontano la stessa storia sugli stessi dati. Sono tutte persone inventate. Questo elenco raccoglie tutti gli scenari della demo (inclusi quelli spostati dalla sezione «Provare il gestionale» del README).

## Dispositivi registrati (Livello 2, fase 1)

File `V1035`. Tre dispositivi inventati in **Impostazioni › Sistema › Dispositivi registrati** (visibile con `admin@demo.leone`):

| Dispositivo | Stato | Cosa mostra |
|---|---|---|
| Tablet atrio tornelli | Attivo | Abbinato alla Piscina, postazione «Atrio · tornello ingresso», con una consultazione essenziale registrata da `staff@demo.leone` |
| PC segreteria 1 | Attivo | Valido per tutta la società, con una consultazione completa registrata da `segreteria@demo.leone` |
| Tablet vecchio spogliatoi | Revocato | Motivo «Sostituito con nuovo tablet»; conserva comunque nello storico la consultazione passata di `coordinatore@demo.leone` |

Cosa si prova a mano: «Nuovo dispositivo…» mostra una sola volta codice monouso e QR; incollando il codice in «Il mio account › Questo dispositivo» (anche da `staff@demo.leone`) il browser diventa un dispositivo registrato attivo e abilita la scheda essenziale in sola lettura dal Tornello o da Clienti.

## Cambio operatore con PIN e blocco inattività (Livello 2, fase 2)

File `V1036` (ADR 0040). Sui dispositivi registrati gli operatori possono passare il turno senza scrivere email e password:

- Gli account `admin@demo.leone`, `coordinatore@demo.leone`, `segreteria@demo.leone` e `staff@demo.leone` hanno il PIN demo `1234`.
- `giulia@demo.leone` non ha il PIN impostato (serve per provare l'impostazione del primo PIN in «Il mio account › PIN per dispositivi condivisi» e verificare che non compaia nell'elenco prima di impostarlo).
- Il blocco automatico per inattività parte a **10 minuti** in **Impostazioni › Sistema › Dispositivi registrati** (`0` = spento).

Cosa si prova a mano: dopo aver abbinato il browser a un dispositivo registrato, usa l'icona «Cambia operatore» (barra laterale o menu «Altro») oppure esci: compare subito la schermata con i nomi e il tastierino PIN. In **Account e ruoli** si vede il tag «PIN attivo» e dal menu «⋯» si può azzerare il PIN di un collega.

## Annullamenti con motivo

Persone dedicate: non compaiono negli altri scenari, così le loro registrazioni non cambiano i conti di nessun altro. Gli
annulli sono a nome del coordinatore demo, Paolo Galli (`coordinatore@demo.leone`).

| Persona | File | Cosa mostra |
|---|---|---|
| Irene Santoro | V1027 | Due addebiti annullati: «Cuffia inserita due volte» con la voce «Registrato due volte»; «Lezione di prova» con la voce «Altro» e il testo libero |
| Gianni Moro | V1027 | Un addebito annullato, «Ingresso singolo», con la voce «Il cliente ha rinunciato» |
| Livia Basso | V1027 | Un pagamento in contanti di 8 € annullato con la voce «Metodo di pagamento sbagliato»; l'addebito è di nuovo da pagare, con scadenza lontana (non finisce tra gli arretrati) |
| Lorenzo Ventura | V1028 | Certificato revocato dal medico 10 giorni fa: stato «non più valido», non un annullamento. Vale fino al giorno prima, poi conta come scaduto e non torna valido. Nessun braccialetto |
| Chiara Sartori | V1028 | Certificato registrato per errore e annullato con la voce «Date sbagliate»; quello giusto è valido. Ha un carnet e il tesseramento in corso, come Lorenzo |

Tutte e cinque hanno la data di nascita di un adulto e nessun dato sanitario. Le date degli annulli sono relative a oggi
(da 6 a 14 giorni fa per gli addebiti, 9 per il pagamento, 7 per il certificato annullato, 10 per quello revocato).

Cosa non c'è nei dati demo: un pagamento in contanti annullato dopo la chiusura della cassa (la restituzione). Si prova
a mano: registra un pagamento in contanti, chiudi la cassa e annulla il pagamento dopo.

L'app delle famiglie non mostra ancora pagamenti, ricevute o certificati; quando lo farà, una registrazione annullata
comparirà come annullata, senza motivo né autore.

## Campagne di iscrizione, fase 1

File `V1031`. Nessun personaggio nuovo: le riconferme sono dieci persone che frequentano oggi Stella Marina, Delfino
Giallo, Verde o Azzurro (le prime dieci per id, una richiesta a testa). Chi sono dipende dai dati di piano vasca: si
trovano aprendo «Riconferme» nella campagna «Piscina · 1° periodo» (stagione prossima, aperta da 2 giorni). La
campagna «Piscina · 2° periodo» è in bozza, senza richieste. Le registrazioni sono a nome della segreteria demo
(`segreteria@demo.leone`).

| Richiesta | Stato | Cosa mostra |
|---|---|---|
| 1ª, 2ª, 3ª | Da proporre | Coda «Da inviare»: riconferme preparate, proposta in bozza, ancora non partita |
| 4ª | Proposta | Avvisata via email ieri; scade tra 2 giorni, è la prossima scadenza |
| 5ª | Proposta | Avvisata a voce (telefono) ieri; scade tra 9 giorni |
| 6ª | Proposta | Non ancora avvisata; scade tra 9 giorni |
| 7ª | Accettata | Confermata allo sportello «per conto della famiglia»; manca l'iscrizione al turno («Iscrivi…») |
| 8ª | Iscritta | Confermata allo sportello e già iscritta: conta tra le «già iscritte» |
| 9ª | Scaduta | Scaduta ieri da sola, senza autore; si può ripristinare |
| 10ª | Rinunciata | Telefonata di oggi, «per conto della famiglia», con la nota «Cambia orario con la scuola.» |

Il resto della storia: il gruppo «Alunni dell'Istituto» ha 7 «giorni per rispondere»; i criteri predefiniti sono
frequentava, fratelli, Alunni dell'Istituto; la stagione prossima ha due periodi (1° fino al 31 gennaio, 2° dal 1°
febbraio). I turni delle riconferme 4ª–8ª hanno un posto tenuto, visibile nel piano vasca e negli iscritti del turno.
Le date sono relative a oggi.

Cosa non c'è nei dati demo di questa fase: assegnazione e scorrimento (fasi 3–4), riconferme tardive. Le
tardive si provano a mano da «Aggiungi una riconferma tardiva…» nel «⋯» della pagina Riconferme.

L'app delle famiglie non mostra ancora le campagne; quando lo farà vedrà le stesse proposte, con la stessa scadenza.

## Campagne di iscrizione, fase 2

File `V1032`, nella stessa campagna «Piscina · 1° periodo»: raccolta aperta da 5 giorni, precedenze che chiudono tra 10
(le posizioni sono «indicative»). Dodici richieste nuove su due corsi, registrate dalla segreteria demo. I criteri sono
frequentava prima, fratelli, Alunni dell'Istituto, ordine di arrivo. Nessun personaggio è reale.

| Persona | Codice | Cosa mostra |
|---|---|---|
| Marco Prova | `…-K7QH4M` | Fratello di una riconferma iscritta (stesso tutore): fascia «Fratello o sorella». Canale sportello |
| Emma Esempio | `…-M3XN8R` | Gruppo «Alunni dell'Istituto» verificato: fascia del gruppo. Canale telefono |
| Luca Fittizio | `…-P5TC2W` | Gruppo dichiarato **da verificare**: ordine di arrivo, con «3ª se il gruppo viene verificato»; «Verifica il gruppo…» lo sposta |
| Sofia Demo | `…-H9ZD6F` | Email letta il giorno dopo: «arrivata ieri», con la nota |
| Pietro Immaginario | `…-R2VB7J` | Proposta aperta, scade tra 2 giorni; si prova «Rifiuta il turno» |
| Anna Inventata | `…-D8KG4N` | Proposta accettata allo sportello, da iscrivere |
| Davide Finto | `…-W6SY3E` | Rinunciata («Ha trovato posto in un'altra piscina»): in «Fuori graduatoria» |
| Giulia Simulata | `…-T4NA9X` | Annullata perché registrata due volte: non compare in graduatoria |
| Tommaso Provino | `…-B7RM5Q` | Categoria corretta a mano (da «Ordine di arrivo» a «Frequentava prima») con la nota nello storico |
| Irene Esempio | `…-F3HE8U` | Richiesta da modulo, in graduatoria |
| Leo Prototipo | `…-X5JP2C` | Chiede due turni a settimana |
| una persona della fase 1 | `…-N9CQ6D` | La riconferma è scaduta e rientra tra le nuove: nuovo codice, arrivata da poche ore, rimando alla riconferma chiusa |

Il prefisso del codice è quello della campagna (nei dati demo, quello impostato per la campagna). Le date sono relative a oggi.

Cosa si prova a mano: «Nuova richiesta…» (tessere dei turni, anteprima, ricevuta in PDF e per email), la ricerca di un codice
anche in minuscolo, i criteri da stampare. La conferma «quando delle posizioni scendono» compare solo dopo la fotografia delle
precedenze (il giorno dopo la chiusura, che nei dati è tra 10 giorni): per vederla serve spostare la data di chiusura nel
passato e aspettare il giro notturno.

Cosa non c'è: lo scorrimento (fase 4). Nessuna stampa o esportazione della graduatoria: è una regola.

L'app delle famiglie non mostra ancora le campagne; quando lo farà ogni famiglia vedrà solo la sua posizione, con lo stesso codice.

## Campagne di iscrizione, fase 3

File `V1033`, corso «Stella Marina» della campagna «Piscina · 1° periodo» (da «Assegna i turni»). La griglia ha cinque richieste
nuove ancora da assegnare, quattro bozze e due riconferme senza turno, senza oltrepassare i posti. Persone inventate; le date sono
relative a oggi e i turni si scelgono dal piano vasca, quindi cambiano da un'installazione all'altra, non i casi.

| Persona | Codice | Cosa mostra |
|---|---|---|
| Gaia Immaginaria | `…-Q4LB7S` | Chiede due volte a settimana e ha una sola bozza: «bozza 1 di 2», non si invia finché non è completa |
| Chiara Sbagliata | `…-V8DN3K` | 7 anni in un corso per i 5: avviso sul livello, sulla bozza |
| Marco Prova | `…-K7QH4M` | Bozza in un orario diverso da quello del fratello già iscritto (fase 2): avviso sui fratelli |
| Sofia Demo | `…-H9ZD6F` | Bozza nel secondo turno che chiedeva anche Emma |
| Emma Esempio | `…-M3XN8R` | Precede Sofia e resta senza posto: avviso di scavalcamento sul turno di Sofia |
| Elio Fantasia, Ada Finzione | `…-H3KP9T`, `…-J6WM2A` | Nuove senza bozza, chiedono il turno più richiesto |
| Teo Racconto | `…-L8RC5Y` | Nuova senza bozza, «qualsiasi turno» |
| Nora Provvista | (riconferma) | Riconferma da proporre senza turno; vorrebbe lo stesso turno di Chiara |
| Ivo Confermato | (riconferma) | Riconferma accettata senza turno: «Assegna» apre «Conferma e iscrivi» |

Un turno è pieno per la campagna: il limite è il numero degli iscritti, quindi nessuno è in soprannumero e restano due posti tenuti per i
passaggi («N per la campagna, 2 tenuti per i passaggi»). Si provano a mano: «Assegna» da tastiera, il soprannumero a due tocchi sul turno
pieno, la matita dei posti, «Rimuovi» una bozza, «Invia N proposte…» (le riconferme e le nuove insieme: ognuna col suo testo).

Cosa non c'è qui: lo scorrimento e le rinunce con il recesso hanno i dati della fase 4 (sotto). Le bozze non esistono per la famiglia: l'app non le mostrerà mai.

## Campagne di iscrizione, fase 4

File `V1034`, nella campagna «Piscina · 1° periodo» (si carica solo se la campagna è aperta e ci sono i posti della fase 3). Persone inventate; le date sono
relative a oggi.

| Persona | Codice | Cosa mostra |
|---|---|---|
| Rita Pienotto | `…-R4TA1P` | Nuova domanda in Stella Marina con una sola scelta, il turno pieno: nella coda ha «Le sue scelte … sono piene» e si prova la bozza su un turno non scelto, con il motivo |
| Sergio Saltato | `…-S3RG9J` | Nuova domanda sul turno libero, già saltata ieri («Non risponde al telefono»): sta in fondo alla coda con il segno «saltata» |
| Viola Scadenza | `…-V1OL4D` | Proposta di scorrimento aperta, avvisata a voce, che scade oggi: compare in «Aspettano risposta · 1 scade oggi» |
| Bruna Paziente | `…-B7UN5A` | In lista d'attesa sul turno pieno, voce collegata alla domanda, con codice e «fino al» tra 30 giorni |
| Alba Rinunciataria | `…-A9LB2X` | Iscritta in Delfino Verde con l'abbonamento da 500 € pagato per intero: serve per la rinuncia con rimborso |

Il turno libero, il turno della proposta di Viola e quello di Alba si scelgono dal piano vasca della tua installazione, quindi cambiano da un'installazione all'altra, non i casi.
L'acconto resta spento nelle impostazioni demo.

`V1038` rende completa la campagna in ogni installazione: se `V1033` o `V1034` non hanno trovato i loro turni (le iscrizioni dei corsi nascono
da id casuali, quindi in qualche installazione un turno con due posti liberi non c'è), regola i `posti` delle lezioni del corso e crea lo stesso
scenario. Dove i due scenari ci sono già non cambia niente.

## Regole per i prossimi script demo

- Le scelte non dipendono da id casuali: niente `md5`/`hashtext` su `gen_random_uuid()` per decidere chi va dove. Gli id che servono a scegliere
  si derivano in modo fisso (per esempio `md5(chiave)::uuid`), così ogni database nuovo ha gli stessi casi.
- Uno script che non trova le sue condizioni non salta in silenzio: prima le rende vere (per esempio regolando i `posti` di una lezione, mai
  togliendo iscrizioni) oppure si ferma con un errore in italiano che dice cosa manca. `return` senza avviso è ammesso solo quando lo scenario c'è già.
- Gli script restano idempotenti, con persone inventate e date relative a `current_date`.

## Notifiche: la campanella dello staff (ADR 0039, fase 1)

Dati in `V1037`. Le date sono relative a «adesso»: la demo si vede uguale ogni giorno. Accedi con `demo1234`.

| Account | Cosa vedi nella campanella |
|---|---|
| `coordinatore@demo.leone` (Paolo Galli) | «Da fare» con le richieste dei turni; da leggere: i cambi orario e la sostituzione in cerca di un sostituto, il turno scoperto di domani sera (20:30–21:30); già letto: il passaggio di Sofia di ieri |
| `segreteria@demo.leone` | «Da fare» con la cassa; da leggere: il passaggio di Sofia Marchetti sotto controllo (urgente, con il fumetto oro al banco) e «Cassa aperta da più di 14 ore» |
| `staff@demo.leone` (Luca Bianchi) | «Marta Ricci ti propone uno scambio» da leggere, «La tua richiesta è stata approvata» già letta; niente «Da fare» |
| `admin@demo.leone` | vede tutti gli avvisi a permesso |
| `sara@`, `davide@` (solo turni) | stato vuoto: «Nessun avviso» e «Niente da gestire» |

Come provare: sul computer la campanella sta accanto al marchio e apre una tendina (Esc la chiude); sotto i 1024 px è nella prima riga
della barra di pagina e porta a `#/avvisi`. Aprire non segna niente: un avviso diventa letto al tocco sulla riga, che porta alla sua
schermata. «Segna tutti come letti» azzera il numero. In `admin@demo.leone`, Impostazioni › Sistema › Notifiche: ogni tipo si
spegne e si cambia il destinatario; «giorni» dei turni scoperti (1–14) e la conservazione. La demo apre la cassa principale «Segreteria» con una sessione di 20 ore fa (è `V1037` a farlo: i dati delle chiusure, `V1022`, arrivano solo a ieri). L'avviso dipende da
«Avvisa se una cassa resta aperta» in Impostazioni › Cassa (di partenza 14 ore; 0 = mai): chiudi la cassa e l'avviso sparisce. Il turno
scoperto sparisce se lo assegni. Per un nuovo passaggio sotto controllo scrivi `D0000001` al tornello: arriva un avviso nuovo e il fumetto al banco.

## Altri scenari della demo (scadenze, pagamenti, cassa, ricevute, servizi)

- **Scadenze e promemoria** (ADR 0012, 0013): pagina «Scadenze» (certificati, abbonamenti, tesseramento mancante) e
  promemoria email automatici con testi modificabili; senza server di posta le email si registrano ma non partono.
  Account dello staff con password temporanea.
- **Promemoria nelle Impostazioni** (da `admin@demo.leone` o dalla segreteria, permesso «Promemoria email»; vedi anche «Eliminare postazioni, mansioni, casse e ruoli»): «Quando partono» è una linea dei giorni con
  una riga per tipo e le email come pillole; la linea scorre di lato dentro la card e i nomi restano fermi. Di partenza sono accesi
  «Certificato medico» (30 e 7 giorni prima), «Abbonamento» (15 giorni prima) e «Tesseramento mancante» (ogni 7 giorni, 3 volte);
  «Tesseramento in scadenza» e «Pagamento scaduto» sono spenti. L'interruttore di un tipo agisce subito su tutte le sue email.
  Tocca una pillola per aprire l'editor (in cima il riquadro «Acceso», che cambia subito lo stato; poi giorni, oggetto e testo, e
  un solo «Salva il promemoria»); il «+» ne aggiunge una, e un testo nuovo con dei «…» da completare mostra l'avviso ambra. «Manda i
  promemoria di oggi» fa il giro delle 9 (senza server di posta le email si registrano nelle «Ultime email» e non partono; non
  rimanda ciò che è già partito). I giorni di «Chi è avvisato ha tempo» si salvano dalla barra «1 modifica da salvare».
- **Scheda cliente completa** (ADR 0014): anagrafica con codice fiscale (anche nella ricerca), tutori con «riceve le
  comunicazioni» e «può venire a prenderlo», fratelli, consensi privacy. Prova Tommaso Neri (`D0000002`): la madre
  Paola riceve i promemoria e la sorella Sara compare tra i fratelli.
- **Liste d'attesa e cambio di turno** (ADR 0015): pagina «Liste d'attesa» (in un turno si libera un posto tra 6
  giorni: avvisa il primo e iscrivilo), lista d'attesa anche negli iscritti del piano vasca e nella scheda (Sara Neri è
  prima in lista); dalla scheda si cambia turno scegliendo tra i turni del corso con i posti.
- **Braccialetti nel formato dei chip NFC** (seriali di 4 e 7 byte), per le prove con il telefono: cerca in «Clienti»
  Chiara Venturi, Davide Colombi, Elisa Marchi, Federico Bernardi o Giada Rinaldi (verdi e rossi per motivi diversi).
- **Impostazioni della società** (admin, ADR 0018): «Impostazioni → Dati, stagioni e gruppi» con i dati della società, le stagioni con la quota
  associativa (demo: la scorsa, quella in corso e la prossima, dal 1/9 al 31/8, 35 €) e i gruppi di clienti (demo: «Alunni dell'Istituto»,
  «Squadra agonistica»); i gruppi si danno dalla scheda.
- **Listino e regole di prezzo** (ADR 0018): «Impostazioni → Listino» con i prezzi della Leone (scuola nuoto mono 520 €, bi 795 €,
  alunni dell'Istituto 460 €, nuoto libero, carnet) e, in «Impostazioni → Regole di prezzo», le regole (riduzione tardiva, recesso, sospensione, rate). Cambia una percentuale: in fondo alla pagina compare la barra «1 modifica da salvare» con «Annulla» e «Salva»; scrivi 150 in una percentuale e «Salva» si spegne.
  Nella scheda, «Nuovo abbonamento…» nel riassunto (o «Aggiungi un abbonamento…» in fondo alla scheda «Corsi e abbonamenti») apre il foglio che vende dal listino con l'importo proposto; cambiarlo richiede il permesso
  «Cambiare l'importo proposto» e un motivo. Sulla riga di un abbonamento c'è «Sospendi…»; nel menu «⋯» della riga, «Termina l'abbonamento…» apre il foglio «Termina l'abbonamento» (l'ultima voce, «Annulla l'abbonamento», chiede «Annulla?»): l'interruttore «Recesso» e la riga del rimborso secondo la regola di recesso; «Torna indietro» esce senza fare niente.
- **Addebiti e pagamenti** (ADR 0018, parte 5): nella scheda, «Pagamenti e borsellino» mostra cosa c'è da pagare e entro quando
  (quota, rate, altri importi), i familiari con qualcosa da pagare e lo storico. In cima alla scheda i riquadri «Da pagare», «Credito», «Phon e docce» e «Braccialetto» sono il riassunto: «Da pagare» è rosso se c'è qualcosa di scaduto, ambra se c'è da pagare. «Registra un pagamento…» è il pulsante scuro del riassunto e compare solo se c'è qualcosa da pagare (con una persona in regola non c'è). Apre il foglio «Registra un pagamento», che si chiude con «Annulla» (o Esc) e si conferma con «Registra il pagamento · importo»: chi paga (anche
  il genitore, per più figli insieme), uno o più metodi (parte contanti, parte carta), anche un acconto. Il bonifico
  resta «da incassare» finché non si segna arrivato. Pagina «Incassi» con i totali per metodo, l'esportazione CSV e i
  bonifici da incassare; «Impostazioni → Metodi di pagamento». Annullare pagamenti e addebiti richiede il permesso
  «Annullare pagamenti» (demo: coordinatore) e il motivo; acconti e pagamenti divisi tra più metodi il permesso «Acconti
  e pagamenti misti». Per due fratelli insieme: un pagamento unico, uno per ciascuno o a scelta, secondo «Impostazioni →
  Metodi di pagamento» (campo «Per più familiari insieme», si salva dalla barra). In «Metodi di pagamento» prova a eliminare «Bonifico»: ci sono bonifici da incassare, e sotto la riga compare il messaggio su due righe («Non si può eliminare…» / «Puoi spegnerlo…»). Prova Tommaso Neri (`D0000002`): la seconda rata è scaduta (il riquadro «Da pagare» è rosso, con «scaduti»),
  la paga la mamma. Dopo il pagamento la ricevuta compare una sola volta, nel riquadro «La ricevuta»; l'elenco sotto si chiama «Altre ricevute». Su un pagamento con un bonifico da incassare, il menu «⋯» ha «Mostra le ricevute» e «Annulla il pagamento…». Con «Termina l'abbonamento» e il recesso, le rate non pagate si annullano e il rimborso va nel borsellino.
- **Borsellino, braccialetto, phon e docce** (ADR 0018, parti 7–9): nella scheda, in «Pagamenti e borsellino», il borsellino con il credito in euro
  (rimborsi; si usa per pagare con il metodo «Borsellino»; scade e si trasferisce ai familiari secondo le regole) e i
  crediti di phon e docce, che si ricaricano dall'anagrafica senza il braccialetto in mano («Ricarica i crediti…» apre un foglio, conferma «Ricarica i crediti · importo»). Il braccialetto nuovo
  addebita la cauzione; «Riconsegna…» (pulsante sulla riga del braccialetto, poi «Registra la riconsegna») la restituisce (in denaro o nel borsellino) con i crediti, se l'interruttore «Rimborsa i crediti» è acceso; «Segna come smarrito» (nel menu «⋯» della riga, con «Banna il braccialetto…» e, ultima, «Disattiva il braccialetto» con «Disattiva?») li fa
  perdere se la regola lo dice. Pagina «Phon e docce» con un **simulatore** delle macchine (scrivi o leggi il codice,
  anche col telefono): prova Leonardo Ferri (`0C7A5CAE`, 37 crediti; la prima doccia del giorno è gratis). Regole in
  «Impostazioni → Macchine e crediti» (regole del borsellino e del braccialetto, servizi e dispositivi).
- **Macchine e crediti nelle Impostazioni** (ADR 0030, da `admin@demo.leone`): «Servizi» sono un elenco con foglio: «Phon» («1 credito · 5 minuti») e
  «Doccia» («1 credito · 1 gratis al giorno · 4 minuti»); si riordinano con la maniglia e si spengono con l'interruttore, subito. «Macchine»
  elenca le cinque macchine con il servizio sotto il nome (tre phon, due docce) e il lettore «Saldo all'ingresso» (mostra il saldo). Il tocco apre il foglio
  della macchina: l'interruttore «acceso», il servizio, «Nuova chiave». Il tipo non si cambia dopo la creazione. Una macchina o un
  servizio si eliminano sempre, anche se usati: gli utilizzi restano nello storico con il nome di allora, e dopo l'eliminazione la pagina lo dice
  («… eliminata: i suoi N utilizzi restano nello storico.»). Eliminando un servizio le sue macchine restano «Senza servizio» (tag ambra) e,
  se qualcuno passa il braccialetto, rispondono «Macchina non configurata» senza scalare crediti, finché non se ne sceglie uno nel foglio.
  Per provare il cestino usa elementi tuoi: «Aggiungi un servizio…» e «Aggiungi una macchina…», poi il cestino sul nuovo
  (due tocchi); le macchine e i servizi demo hanno utilizzi nello storico, quindi il messaggio dopo l'eliminazione ne dà il numero.
- **Impostazioni** (dati, stagioni e gruppi, listino, regole di prezzo, metodi di pagamento, ricevute, cassa, promemoria,
  regole del tornello, macchine e crediti, mansioni e tariffe, account e ruoli, aspetto): tutte sotto la voce «Impostazioni»
  in fondo alla barra laterale, che scorre e mostra l’elenco delle impostazioni per area («← Impostazioni» torna
  indietro); sul telefono da «Altro». Sotto il titolo di ogni pagina c'è una riga corta e il fumetto «i» con il resto. Le
  modifiche di una pagina si salvano insieme dalla barra «N modifiche da salvare»; in «Regole del tornello» accendi o
  spegni una regola o cambia un parametro e compare la stessa barra (da `admin@demo.leone`).
- **Gruppi, stagioni, calendario e listino: riordinare ed eliminare** (ADR 0029, da `admin@demo.leone`). In «Impostazioni → Dati, stagioni e gruppi»
  i gruppi sono un elenco con foglio: l'ordine dell'elenco è anche l'ordine delle precedenze. «Alunni dell'Istituto» ha il tag «1ª precedenza» e
  «1 da verificare» (la dichiarazione di Emma Fiore), «Squadra agonistica» la «2ª precedenza». Trascina «Squadra agonistica» sopra l'altro: i tag
  cambiano subito (poi rimettili com'erano). Tocca il cestino di «Squadra agonistica»: non chiede «Elimina?», si apre la finestra con le
  conseguenze (le sue due persone escono dal gruppo, e lo storico tiene il nome del gruppo). Lo stesso per «Alunni dell'Istituto»: in più «1 dichiarazione da verificare si chiude» e
  «2 prezzi del listino per questo gruppo spariscono (Scuola nuoto e corsi tecnici)». Il pulsante rosso conta da 5; **per provare non confermare**:
  «Annulla», Esc o il tocco fuori chiudono senza fare niente, e l'«Annulla» è già a fuoco. Per vedere la conferma a due tocchi usa un gruppo tuo: «Aggiungi un gruppo…»,
  poi il cestino sul nuovo gruppo (vuoto, senza prezzi) chiede solo «Elimina?».
  Sempre lì, tra le stagioni, il cestino della stagione in corso (e quello della prossima) non elimina: al secondo tocco il messaggio dice cosa
  la usa («Non si può eliminare: la stagione … ha … offerte nel listino, … vendite dal listino e … tesseramenti», poi «Resta nello storico: una stagione già usata non si elimina.»);
  la prossima ha solo le offerte («Svuota prima il listino: poi potrai eliminare la stagione.»). **Non provare il cestino della stagione scorsa**: non ha
  niente che la usi e si eliminerebbe davvero. In «Impostazioni → Listino» scegli la stagione in corso e tocca due volte il cestino di «Scuola nuoto e corsi tecnici»
  (nel suo foglio, «Elimina l'offerta»): è stata venduta, il messaggio dice quante volte e propone di spegnerla. Non farlo su offerte mai vendute (come «Quota squadra agonistica»): si eliminerebbero.
- **Calendario, Listino e Regole di prezzo con la scelta della stagione**: in cima a tutte e tre una tendina con il nome della stagione e la pillola dello stato
  («in corso» verde, «finita» grigia, «futura» azzurra). In «Impostazioni → Calendario della stagione» le chiusure sono un elenco con il cestino;
  il menu «⋯» della card ha «Aggiungi le festività nazionali» e «Copia dalla stagione…»; tocca un giorno della griglia (o «Aggiungi una chiusura…») e si apre il foglio
  «Nuova chiusura» (chiudilo senza aggiungere). In «Listino» i tipi di offerta sono schede e il tocco su un'offerta apre il foglio con
  le frequenze e i gruppi come chip. In «Regole di prezzo» scaglioni e rate sono righe: «Aggiungi uno scaglione» fa comparire la barra «1 modifica da salvare»
  (poi «Annulla»); scegli la stagione scorsa, che non ha un listino, per vedere «Nessun abbonamento nel listino.».
- **Ricevute e Cassa nelle Impostazioni** (ADR 0029 per le serie, ADR 0030 per le casse; da `admin@demo.leone`): in «Ricevute» le serie sono un elenco con foglio («Salva la serie»,
  «Aggiungi la serie»). «Ricevute» (accesa) porta il tag «Richiesta dal sistema» e non ha cestino né interruttore: è l'ultima serie di ricevute accesa.
  «Fatture» è spenta e non ha mai emesso: il cestino la elimina davvero. Prova a spegnere «Ricevute»: il programma si ferma con il messaggio su due righe. Aggiungi una serie di tipo ricevuta e accendila: ora «Ricevute» si può spegnere. In «Cassa» c'è
  una sola cassa, «Segreteria», che è la principale e non ha cestino né interruttore; l'elenco delle casse compare scegliendo «Una per postazione» in «Quante casse». Aggiungi una cassa nuova («Aggiungi la cassa»): si elimina
  subito. Il riscontro con il POS non si sceglie più in Cassa: la riga dice «Si riscontrano: Bancomat» e il pulsante «Metodi di pagamento» porta al foglio
  del metodo (apri «Bancomat»: l'interruttore «Riscontro con il POS»; «Nel cassetto» e «Da incassare» non lo hanno).
- **Eliminare postazioni, mansioni, casse e ruoli; promemoria in sola lettura** (ADR 0030, da `admin@demo.leone`). Prova nella demo:
  - **Permessi dei ruoli demo.** Il nuovo permesso «Promemoria email» (area «Clienti e accessi») ce l'hanno di partenza l'admin (ha tutto),
    il coordinatore e la segreteria, cioè chi ha «Clienti»; lo staff no. In «Account e ruoli → Ruoli» togli «Promemoria email» alla Segreteria e salva: entrando
    come `segreteria@demo.leone`, «Promemoria email» si legge ma è in sola lettura (interruttori e campi spenti, niente «Manda i promemoria di
    oggi», una riga corta con il fumetto «i»). Poi rimettilo.
  - **Mansioni e tariffe.** Sotto il titolo lo switch «Elenco» / «Tessere» cambia come si vedono le postazioni (la scelta resta nel browser);
    i fogli sono gli stessi. Le mansioni demo sono «Assistente spogliatoio» e «Assistente atrio».
  - **Eliminare una postazione con turni.** Il cestino di «Spogliatoio piccoli · postazione 6» (ha turni passati e futuri il sabato e una riga nella settimana tipo)
    apre la finestra di eliminazione pesante con i numeri veri: turni da adesso in poi che si annullano, righe della settimana tipo che spariscono, turni passati
    che restano con il nome. Il pulsante rosso conta da 5. **Per provare non confermare** («Annulla» o Esc): confermando la postazione sparisce davvero
    (si rimette con «Aggiungi una postazione…», ma i turni annullati non tornano). Per vedere cosa succede dopo, aggiungi una postazione tua, dagli un turno
    da «Pianifica» e poi eliminala: nelle pagine dei turni il vecchio turno resta in una fascia «Postazioni eliminate», con l'etichetta «eliminata», e non si modifica.
  - **Eliminare una mansione.** Lo stesso con una mansione tua (aggiungila e dalle una postazione): la finestra elenca le postazioni che si eliminano, e le sue tariffe
    restano nello storico (in «Ore staff» il suo gruppo compare con «eliminata» solo nei mesi in cui ha turni). Non provare a eliminare «Assistente spogliatoio»:
    porta con sé tutte le postazioni degli spogliatoi.
  - **Casse.** «Segreteria» è la principale e non ha il cestino. In «Impostazioni → Cassa» scegli «Una per postazione», aggiungi una cassa e eliminala: una cassa nuova sparisce subito; se la apri, «Non si può eliminare: … è aperta» finché non la chiudi. La cassa «Segreteria» ha le chiusure delle ultime due settimane: restano
    nello storico se una cassa viene eliminata.
  - **Ruoli.** In «Account e ruoli → Ruoli» i quattro ruoli predefiniti non si eliminano. Crea un ruolo tuo (sarà un ruolo senza persone: il cestino a due tocchi), poi dallo a
    una persona e riprova: si apre la finestra con la tendina «al suo posto» e le conseguenze («1 persona passa a …»). Per vedere l'auto-blocco: da `admin@demo.leone` crea un ruolo che dà «Ruoli e permessi» e daglielo su `segreteria@demo.leone`; entra come segreteria e prova a eliminare quel ruolo (è l'unico che le dà «Ruoli e permessi»): la finestra si apre, il pulsante resta spento e sotto compare il messaggio su due righe. Con un altro ruolo che le dà «Ruoli e permessi» l'eliminazione passa.
  - **Telefono.** Sotto i 420 px in «Account e ruoli» il bottone «Nuovo account…» / «Nuovo ruolo…» mostra solo il «+».
- **Annullamenti con motivo** (ADR 0031; backend pronto, foglio «Annulla…» e vista «Annullamenti» in sviluppo nel frontend). Da
  `coordinatore@demo.leone` (Paolo Galli: ha «Annullare pagamenti», «Vedere gli annullamenti» e «Clienti»; `admin@demo.leone` ha tutto).
  Le persone demo sono inventate e dedicate, cercale in «Clienti» o chiamale dall'API:
  - **Irene Santoro**: due addebiti annullati, «Cuffia inserita due volte» (voce «Registrato due volte», 5 €) e «Lezione di prova»
    (voce «Altro» con il testo «Cambiato il giorno con la segreteria: rifatto sul turno del giovedì», 15 €).
  - **Gianni Moro**: un addebito annullato, «Ingresso singolo» (8 €), voce «Il cliente ha rinunciato».
  - **Livia Basso**: un pagamento di 8 € in contanti annullato con la voce «Metodo di pagamento sbagliato»; l'addebito «Ingresso
    singolo» è tornato da pagare, con scadenza lontana.
  - **Lorenzo Ventura**: certificato non agonistico «non più valido» da 10 giorni, perché revocato dal medico. Resta nello storico
    e non torna valido; per scadenze e promemoria conta come scaduto. Non ha un braccialetto: il messaggio del tornello («Certificato medico non più valido
    dal …») è provato dai test (`AnnullamentiSpecificaTest`).
  - **Chiara Sartori**: un certificato registrato per errore e annullato con la voce «Date sbagliate», e quello giusto, valido.
  Prova nella demo, con l'API (da `coordinatore@demo.leone`): `GET /api/annullamenti` mostra gli annullamenti di oggi; allarga il
  periodo con `?dal=` (le date sono di 6–14 giorni fa; il periodo massimo è 366 giorni) per vedere le righe di Irene, Gianni,
  Livia e Chiara. `GET /api/annullamenti/motivi?ambito=PAGAMENTO` dà le voci per annullare un pagamento. Per provare un annullo
  nuovo registra un pagamento a una persona tua e annullalo con `POST /api/pagamenti/{id}/annulla` `{motivoId, testo}`. Il vecchio corpo
  `{motivo}` non si accetta più (400).
- La segreteria ha di partenza tutta la gestione; ruoli e permessi si cambiano dalla pagina «Ruoli e permessi» (admin).
- **Campagne di iscrizione, fase 1** (ADR 0026; dati in `V1031`): da `segreteria@demo.leone` o `coordinatore@demo.leone`, voce
  «Campagne» nel gruppo Piscina (stagione prossima). La stagione è divisa in due periodi (1° da settembre a gennaio, 2° da
  febbraio ad agosto: si cambiano in «Impostazioni → Dati, stagioni e gruppi», card della stagione). La campagna «Piscina · 1° periodo» è aperta, con la barra delle sei fasi
  (le fasi 5–6 sono sulla barra ma spente: arrivano dopo) e i riquadri che portano alle code; «Piscina · 2° periodo» è in bozza e
  senza richieste. Le dieci riconferme sono di persone che frequentano oggi Stella Marina o i tre Delfini, negli stati più
  diversi: 3 da inviare, 3 che aspettano risposta (scadenze tra 2, 9 e 9 giorni), 1 confermata con il turno da assegnare, 1
  già iscritta, 1 scaduta, 1 rinunciata (telefonata, con la nota). Apri «Riconferme» da un riquadro: l'elenco è in ordine di
  scadenza, il pannello a destra mostra tutori e storico. «Altra risposta…» apre il foglio unico della risposta
  (Conferma o Rinuncia, canale, giorno in cui ha risposto, nota; «Conferma e iscrivi» mostra l'abbonamento sotto, modificabile
  o saltabile): è sempre registrata «per conto della famiglia». «Aggiungi una riconferma tardiva…» è nel «⋯» della pagina. Nel
  piano vasca, negli iscritti di un turno e nel dettaglio di una lezione il posto di chi non ha ancora risposto compare come
  «posto tenuto». Il gruppo «Alunni dell'Istituto» ha 7 «giorni per rispondere» (Impostazioni → Dati, stagioni e gruppi); i
  criteri della graduatoria (frequentava, fratelli, Alunni dell'Istituto) stanno in «Impostazioni → Campagne di iscrizione»
  (`admin@demo.leone`). Ogni persona con una richiesta ha il riquadro «Campagne» nella scheda. Le date delle scadenze sono relative a oggi.
  Nella demo le iscrizioni di partenza di queste persone finiscono il giorno prima del 1° periodo: è voluto (il posto lo tiene la proposta).
- **Campagne di iscrizione, fase 2** (ADR 0026; dati in `V1032`): nella stessa campagna «Piscina · 1° periodo» la raccolta è aperta
  da 5 giorni e le precedenze chiudono tra 10, quindi le posizioni sono ancora «indicative». Dal riquadro «Richieste nuove» (o dalla
  fase 3 della barra) si apre la **Graduatoria**, con la scelta del corso. Ci sono 12 richieste nuove di persone inventate su due
  corsi (Marco Prova, Emma Esempio, Luca Fittizio, Sofia Demo, Pietro Immaginario, Anna Inventata, Davide Finto, Giulia Simulata,
  Tommaso Provino, Irene Esempio, Leo Prototipo; la dodicesima richiesta, codice `…-N9CQ6D`, è di una persona della fase 1 la cui riconferma è scaduta ed è rientrata tra le nuove: nella sua scheda e nel pannello c'è il rimando alla riconferma chiusa).
  Cosa provare: Marco Prova (`…-K7QH4M`) è in «Fratello o sorella» perché ha lo stesso tutore di una riconferma iscritta; Emma
  Esempio (`…-M3XN8R`) è in «Alunni dell'Istituto» col gruppo verificato; Luca Fittizio (`…-P5TC2W`) ha il gruppo dichiarato **non
  verificato**: nel pannello «Domanda» compare il blocco ambra, «Verifica il gruppo…» (serve il permesso «Clienti»; la segreteria
  lo ha) e la riga «… se il gruppo viene verificato». Tommaso Provino (`…-B7RM5Q`) ha la categoria corretta a mano, con la nota
  nello storico. Pietro Immaginario ha una proposta aperta (scade tra 2 giorni: il foglio della risposta offre anche «Rifiuta il turno»),
  Anna Inventata ha accettato, Davide Finto ha rinunciato (sta in «Fuori graduatoria»), Giulia Simulata è annullata (non compare).
  La **linea «Fin qui c'è posto»** divide le righe dentro i posti per i nuovi da quelle in attesa (dipende dai posti dei turni).
  **«Nuova richiesta…»** (barra della graduatoria o della campagna): scegli la persona, il corso e tocca i turni in ordine;
  l'anteprima dice la posizione; «Registra e stampa la ricevuta» dà il codice e «Apri la ricevuta» il PDF. Cerca un codice anche
  in minuscolo o senza trattino. «Stampa i criteri» (pagina della campagna o della graduatoria) apre la pagina dei criteri, senza nomi.
  Per provare «Rientra tra le richieste nuove…» apri nelle Riconferme la riconferma scaduta della demo (la 9ª della fase 1,
  che nei dati resta com'è). Non c'è nessun pulsante per stampare o esportare la graduatoria: è voluto.
- **Campagne di iscrizione, fase 3** (ADR 0026, §7b; dati in `V1033`): da `segreteria@demo.leone` o `coordinatore@demo.leone`, nella
  campagna «Piscina · 1° periodo» apri «Assegna i turni» dalla barra (o `#/campagne/<id>/assegnazione`) e scegli il corso **Stella Marina**.
  Scegli una richiesta a sinistra (anche con le frecce e Invio), poi tocca «Assegna» sul turno: nasce una bozza, che non scrive a nessuno;
  «Rimuovi» la toglie. Cosa trovi: **Gaia Immaginaria** chiede due volte a settimana e ha una bozza «1 di 2»; **Marco Prova** ha la bozza in un
  orario diverso da quello del fratello già iscritto (avviso sui fratelli); **Chiara Sbagliata** ha 7 anni e il corso è per i 5 (avviso del livello);
  **Sofia Demo** ha la bozza sul turno chiesto anche da **Emma Esempio**, che la precede e resta senza posto (avviso di scavalcamento); **Elio Fantasia**,
  **Ada Finzione** e **Teo Racconto** sono ancora da assegnare; **Nora Provvista** è una riconferma da proporre e **Ivo Confermato** una riconferma
  accettata: per lui «Assegna» apre «Conferma e iscrivi». Un turno ha due posti tenuti per i passaggi («N per la campagna, 2 tenuti per i
  passaggi»): la matita sul turno (serve «Campagne») cambia i posti della campagna. Su un turno pieno «Assegna» chiede «Assegna in soprannumero?»
  a due tocchi. «Invia N proposte…» manda le bozze complete; con riconferme e nuove insieme ognuna ha il suo testo. Sul telefono (o con la finestra
  stretta) la pagina mostra un turno alla volta. I turni scelti dai dati dipendono dal piano vasca della tua installazione, ma restano gli stessi casi.
- **Campagne di iscrizione, fase 4** (ADR 0026, §7c; dati in `V1034`): da `segreteria@demo.leone`, nella campagna «Piscina · 1° periodo» apri «Apri i posti liberati»
  (fase «Scorrimento») o `#/campagne/<id>/scorrimento` e scegli il corso **Stella Marina**. Al centro c'è la persona corrente (la prima della coda nell'ordine della
  graduatoria; con **Rita Pienotto** e **Sergio Saltato** ci sono le richieste della fase 3 che non hanno una bozza e possono avere un posto, per esempio Teo Racconto): «Proponi» su un turno apre il pannello della bozza,
  «Invia la proposta» (email) o «Segna avvisata» (a voce) la manda. Per **Rita** il turno libero è «Non l'aveva scelto»: serve «Perché questo turno».
  **Sergio** è già saltato: sta in fondo con il segno. «Passa alla prossima» sposta la persona in fondo, «Metti in lista d'attesa…» la manda nelle liste d'attesa
  con «aspetta fino al». **Viola Scadenza** ha una proposta che scade oggi (compare in «Aspettano risposta»); **Bruna Paziente** è già in lista d'attesa con
  codice e «fino al» (apri «Liste d'attesa»: sta prima di chi è senza campagna). Per la rinuncia con rimborso apri la richiesta di **Alba Rinunciataria**
  (pannello della richiesta → «Rinuncia con rimborso»): 500 € pagati, importo proposto dalla regola «Recesso» della stagione; per correggerlo serve «Cambiare
  l'importo proposto» e la nota. Dalla pagina della campagna, «Chiudi la campagna…» (con le proposte aperte come quella di Viola dice di chiuderle prima).
  Per provare l'acconto accendi «Pagare per confermare» in Impostazioni › Campagne (`admin@demo.leone`) e conferma una riconferma con l'abbonamento.
