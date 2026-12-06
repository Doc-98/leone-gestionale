# Regole di dominio e principi

Il riferimento comune per chiunque lavori sul gestionale: sessioni principali e subagenti (`.claude/agents/`).
Le decisioni nel dettaglio stanno negli ADR (`docs/adr/`); qui ci sono le regole che valgono ovunque e che è facile
rompere senza accorgersene. Se una regola cambia, si aggiorna qui e nell'ADR che la riguarda.

## Principi di prodotto

- **Per qualsiasi società sportiva.** Il gestionale non è su misura per la Leone XIII Sport: prezzi, sconti, stagioni,
  quote, regole e testi sono impostazioni, non valori nel codice. I dati della Leone servono solo come dati di prova.
- **Davanti a un bivio, tutte le strade.** Se le società possono lavorare in modi diversi, si implementano tutte le
  opzioni e un'impostazione sceglie quale usare, invece di costruire solo il modo della Leone.
- **Libertà per chi lo usa.** Ogni automatismo che limita (blocchi, regole automatiche, solleciti, promemoria) si
  accende e si spegne, con tempi impostabili, e/o è un permesso da dare o no a un ruolo. Il programma avvisa, la
  persona decide.
- **Lo sport è una dimensione, non un modulo.** Corsi, spazi e mansioni appartengono a un impianto e a una
  disciplina: un altro sport si aggiunge senza riscrivere il sistema.
- **Lo storico non si perde.** Le cose che durano si chiudono con una data di fine. Una cosa di cui lo storico conserva una copia presa alla registrazione (come un metodo di pagamento) si può eliminare (ADR 0028).
- **Una cosa di configurazione si elimina sempre; lo storico ne tiene una copia.** Una macchina, un servizio, un gruppo, un metodo di pagamento, una postazione, una mansione, una cassa, un ruolo si eliminano anche se usati: gli utilizzi, i pagamenti e le appartenenze restano con il nome di allora. L'eliminazione si ferma solo se qualcosa è ancora in corso che la usa (una cassa aperta, pagamenti da incassare, turni futuri di una postazione), con un messaggio su due righe. Eccezioni, dove un vincolo o un calcolo dipende dall'oggetto: l'offerta venduta (si spegne), la stagione usata e la serie di ricevute che ha emesso (si spegne; un'eliminazione vera si decide solo dopo una ricerca sulla numerazione fiscale); la cassa principale, una cassa aperta (o, con una cassa per postazione, con movimenti non ancora chiusi) e un ruolo di sistema non si eliminano (ADR 0030, che sostituisce la regola dell'ADR 0029 «si elimina solo ciò che non è mai stato usato»).
- **Un gruppo eliminato lascia il suo nome nello storico.** Le persone escono dal gruppo (l'ultimo giorno è ieri) e le loro appartenenze chiuse tengono la copia del nome; i prezzi del listino riservati al gruppo spariscono con lui, e la finestra di conferma lo dice (ADR 0029, 0030). Una stagione usata (offerte, vendite, tesseramenti, esiti dei livelli) e un'offerta venduta non si eliminano.

- **Postazioni e mansioni si eliminano sempre.** I turni passati restano con la copia del nome (e, per la mansione, della colonna del foglio ore); le tariffe della mansione restano nello storico e i compensi dei mesi passati non cambiano. Se ci sono turni da adesso in poi, richieste aperte o righe delle settimane tipo, serve la finestra di «eliminazione pesante»: annulla i turni futuri, chiude le richieste, toglie le righe della settimana tipo. Il riordino delle postazioni contiene sempre tutte quelle dell'impianto. Le tariffe non si eliminano, si chiudono.
- **Una cassa si elimina anche con sessioni passate.** Le chiusure restano con il nome della cassa e i conti non cambiano; una sessione di una cassa eliminata non si riapre. Si ferma la cassa principale, quella aperta e, con una cassa per postazione, quella con pagamenti o uscite non annullati non ancora in una chiusura (per una cassa spenta: riaccenderla, chiuderla, poi eliminarla).
- **Un ruolo si elimina indicando un sostituto.** Chi lo aveva passa al sostituto (se non ce l'ha già nello stesso impianto) o resta senza ruolo; le assegnazioni passate tengono il nome del ruolo. I quattro ruoli di sistema non si eliminano, e nessuno elimina un ruolo se poi perderebbe «Ruoli e permessi».

## Privacy e dati

- Ognuno vede solo ciò che gli serve; i permessi si controllano nel backend, non solo nascondendo i pulsanti.
- Ogni consultazione della scheda di un cliente si registra (ADR 0003, 0014).
- **Nessun dato reale** nel repository, nei test, negli screenshot, nei mockup e nella demo, soprattutto di minori:
  solo persone inventate (`db/demo`, profilo `demo`). I dati veri restano nel profilo `locale`, fuori dal repository.
- **Graduatorie senza nomi.** Nessun elenco con i nomi di chi ha chiesto un posto esce dal gestionale (né stampa né
  esportazione per l'esterno): ogni famiglia conosce solo la sua posizione, con il codice di domanda. Le richieste hanno
  solo i dati che servono ai criteri: niente salute, niente reddito (ADR 0026).
- **Per conto della famiglia.** Senza l'app delle famiglie la segreteria registra richieste, conferme e rinunce con
  canale, giorno e nota, nello stesso stato che darà l'app: ogni funzione delle campagne si usa anche solo dallo staff.
- Un account famiglia non ha nessun permesso del gestionale; un account dello staff non usa le API delle famiglie.
  Un genitore che lavora anche nella società ha due account distinti (ADR 0027).

## Turni e staff

- **Spogliatoi per sesso.** Lo staff maschile non va mai nello spogliatoio femminile e quello femminile mai nel
  maschile: vale ovunque si assegnano turni o postazioni (pianificazione, settimana tipo, generazione del mese,
  sostituzioni, scambi).
- **Una persona per postazione.** Una postazione tiene una persona alla volta (al massimo un turno al giorno); se
  serve un'altra persona si crea un'altra postazione.
- **Accavallamenti: solo un avviso.** Una persona può avere più turni nello stesso giorno; se si accavallano il
  programma avvisa e chi coordina può confermare lo stesso. Negli elenchi di scelta chi ha un turno accavallato è
  nascosto di partenza, con l'opzione per mostrarlo.
- **Niente si «respinge».** Gli assistenti degli spogliatoi sono collaboratori (co.co.co.): la società non può imporre
  orari. Sostituzioni, cambi d'orario e scambi non si respingono: chi coordina approva, conferma o lascia il turno
  scoperto.
- **Un turno senza postazione è in sola lettura.** Se la sua postazione è stata eliminata, il turno non si modifica, non si annulla e non cambia persona (409); si legge nella fascia «Postazioni eliminate» delle pagine dei turni. Conta come prima nelle ore e nei compensi.
- **Coordinatore senza gruppi:** chi smette di coordinare l'ultima mansione di un impianto non vede più le ore dello staff
  di quell'impianto finché non torna coordinatore (ADR 0022, aggiornamento V39): eliminare o modificare una mansione
  non deve mai dare a qualcuno più visibilità di prima. Fa eccezione chi ha «Ruoli e permessi» (direzione e admin): per
  loro la regola non vale.
- **Mansioni e tariffe in sola lettura:** chi ha «Pianificazione» ma non «Anagrafiche staff» vede la pagina senza poterla
  cambiare. Le tariffe per persona (compensi individuali) le vede solo chi ha «Anagrafiche staff» o «Ore dello staff»
  nell'impianto; chi pianifica vede solo le tariffe della mansione.
- **Promemoria email.** Leggere i promemoria basta con «Clienti» o «Promemoria email»; cambiarli e mandarli richiede «Promemoria email» (di partenza ce l'ha chi ha «Clienti»). Senza, la pagina è in sola lettura. Le ultime email inviate si vedono solo con «Clienti».
- **Settimane tipo.** Il programma parte con una sola settimana tipo; chi pianifica ne crea, modifica, rinomina ed
  elimina quante vuole, anche se hanno già generato turni: i turni restano com'erano (ADR 0030).

## Soldi

- Pagamenti, chiusura di cassa, ricevute e simili sono **provvisori** finché non si sa come lavora davvero la
  segreteria: prima di cambiarli si confrontano con le pratiche del settore e con altri gestionali (subagente
  `ricerca-dominio`), e le scelte vanno in un ADR.
- **Metodi di pagamento.** Ogni pagamento e ogni uscita conserva una copia del metodo presa alla registrazione (nome,
  contanti, da incassare, riscontro POS, borsellino) e lo storico legge la copia. Un metodo si elimina anche se è stato
  usato, tranne se ha qualcosa di aperto (pagamenti da incassare, una cassa non ancora chiusa con quel metodo); il
  borsellino non si elimina mai. Rinominare un metodo non cambia la copia: i documenti passati mostrano il nome di allora.
  Anche cambiare il tipo di un metodo («Incassato subito», «Nel cassetto», «Da incassare») vale solo dal pagamento successivo:
  i pagamenti già registrati, anche quelli ancora da incassare, tengono la loro copia. Finché una cassa è aperta (non chiusa)
  un metodo non entra né esce da «Nel cassetto» (409: chiudi la cassa e poi cambia); il resto della modifica resta
  permesso. Il riscontro con il POS vale solo per i metodi incassati subito e si azzera passando a «Nel cassetto» o «Da incassare».
- **Annullare una registrazione lascia traccia e ha un motivo** (ADR 0031). Una registrazione non si cancella: resta
  annullata, con chi, quando e il motivo.
  - **Motivo obbligatorio** per pagamenti, addebiti e ricevute: si sceglie una voce tra quelle delle Impostazioni
    (modificabili dalla società); «Altro», che chiede un testo di al massimo 300 caratteri, è sempre acceso e non si
    elimina. Per pagamento, addebito e ricevuta il testo libero serve solo con «Altro».
  - **Motivo facoltativo** per abbonamenti, tesseramenti e certificati registrati per errore. Per il certificato mai
    testo libero (potrebbe contenere dati sulla salute): solo voci fisse, e l'API rifiuta un testo.
  - **Limite di tempo.** Un'impostazione dice fino a quando si annulla un pagamento: sempre, solo in giornata o fino alla
    chiusura della cassa. Per gli addebiti non pagati «fino alla chiusura» vale «in giornata»; ricevute, certificati,
    tesseramenti e abbonamenti non hanno limite. Oltre il limite annulla solo chi ha «Annullare senza limite di tempo»
    (di partenza direzione e admin).
  - **Annulli a catena** (le ricevute di un pagamento annullato, gli addebiti non pagati di un abbonamento o
    tesseramento) sono segnati come automatici e portano il motivo di chi li ha causati.
  - **Contanti annullati dopo la chiusura della cassa.** Il pagamento sta già in una chiusura: i contanti escono dalla
    cassa di oggi con un'uscita di restituzione, e la chiusura passata non cambia mai. Il pagamento annullato resta tra
    le entrate della sua sessione e del suo giorno; l'uscita lo compensa nella cassa e nel giorno dell'annullo, così
    ogni sessione e ogni giorno restano veri e la somma dà zero. Riaprire una chiusura non tocca le restituzioni.
    Carte e bancomat non muovono il cassetto: lo storno sul POS si fa sul POS.
  - **Certificato «non più valido»** (sospeso o revocato dal medico) non è un annullamento ma uno stato, con la data da
    cui non vale e il perché scelto tra «Sospeso» e «Revocato». Al tornello conta come scaduto da quella data, senza
    dire il perché; non torna valido: serve un certificato nuovo. Lo stato segnato per errore si toglie, e restano chi
    e quando.
  - **L'elenco «Annullamenti»** (vista di Incassi, CSV compreso) lo vede chi ha «Vedere gli annullamenti» (di partenza
    direzione, admin e coordinatori). Le righe di abbonamenti, tesseramenti, certificati e sospensioni solo chi ha anche
    «Clienti». Sospensioni, turni e richieste dello staff, movimenti a mano della cassa e ricariche restano fuori dal
    motivo scelto.
- **Uscite di cassa oltre gli attesi: solo un avviso.** Un versamento o una spesa che supera i contanti attesi chiede
  conferma (409 `avviso`, codice `CASSA_OLTRE_ATTESI`, poi `forza`); con la conta alla cieca l'avviso non dice la
  cifra attesa (ADR 0035).
- **«Da pagare» di famiglia.** Nella scheda di un tutore la cifra comprende i debiti delle persone di cui è tutore («di
  cui … dei figli»); nella scheda di un figlio resta il suo debito. Tutori e fratelli non si sommano (ADR 0035).
- Pagamenti online: solo bonifico con causale generata dall'app e addebito diretto SEPA, senza spingere. Niente carte
  senza una richiesta esplicita.

## Macchine e braccialetti

- Phon, docce e tornello: si assumono macchine non in rete che leggono e scrivono il braccialetto (ADR 0018, 0025),
  finché non si sa di più su come comunicano.

## Tecnica

- Codice di dominio, commenti, messaggi e documentazione in italiano; i termini tecnici standard restano in inglese.
- Backend: monolite modulare; un modulo non legge le tabelle di un altro, usa le sue classi pubbliche o gli id.
- Lo schema cambia solo con **nuove** migrazioni Flyway (`V<n>__descrizione.sql`): mai modificare quelle pubblicate.
- Orari «da calendario» come data + ora locale, fuso Europe/Rome.
- Gestionale e app delle famiglie nello stesso repository: le schermate delle famiglie in `frontend/src/famiglie/`
  non importano quelle del gestionale; in comune solo stili e `src/lib` (ADR 0027).

## Interfaccia

Il sistema visivo «Corsia» è in `docs/design-system/README.md`. In più, regole fisse:

- Le etichette non vanno a capo («Postazione 1» resta su una riga): se lo spazio non basta si rimpicciolisce il
  carattere o si accorcia il testo.
- Le fasce d'intestazione e i titoli di sezione hanno abbastanza contrasto con lo sfondo della pagina e con le card,
  in entrambi i temi.
- Niente blocchi di testo esplicativo nella pagina: le spiegazioni stanno in un fumetto al passaggio su una piccola
  icona «i».
- Le azioni sono sempre pulsanti veri, mai testo cliccabile (i link solo dentro una frase o per un nome che apre la
  sua scheda).
- Il selettore segmentato solo fino a 3 opzioni; con più opzioni un altro controllo.
- L'uscita da un modulo è «Annulla». Accanto a un pulsante rosso che comincia con «Annulla…» («Annulla il pagamento»,
  «Annulla la ricevuta») e nella conferma di «Termina oggi» è «Torna indietro», per non confondere i due «Annulla».
- Il messaggio dopo un'azione (errore, «fatto» o avviso) compare nella card dove si è toccato, uno solo per pagina, e si
  porta in vista da sé. Un errore ha due righe, con l'attacco in grassetto fino ai primi «:».
- Un importo nel pulsante («Registra il pagamento · 1.245,50 €») sotto i 480 px passa in una riga sotto il pulsante: il
  pulsante non va mai a capo e l'importo resta nell'etichetta per lo screen reader.
- Misure da controllare sempre: computer (sopra i 1024 px), tablet (834×1194 e ruotato, più 768 px, la soglia di
  `schermo.media`) e telefono (390×844),
  come nella vetrina della demo (ADR 0027).

## Comunicazione con la società

- Il gestionale è una **demo** con dati finti. Nel materiale per persone non tecniche (la società, la direzione) non si
  scrive «fatto» accanto alle funzioni: si usano stati come «Prova nella demo», «In sviluppo», «Da fare».
