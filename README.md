# Leone Gestionale

Gestionale per la società sportiva Leone XIII: si parte dalla piscina (turni dello staff, piano vasca,
clienti e accessi ai tornelli), con una struttura pronta per altri sport.

Architettura e decisioni: [`docs/architettura.md`](docs/architettura.md) · [`docs/adr/`](docs/adr/).

## Stato

**Fase 1 – turni dello staff (completa).** Una sola interfaccia in due forme: **programma per Windows** per gli
uffici (menu laterale, griglie ampie) e **app** sul telefono per lo staff (ADR 0006).

- *Staff*: i propri turni per settimana; da un turno si chiede un cambio orario, una sostituzione (a un collega
  o aperta a tutti) o uno scambio; «Turni da coprire» per offrirsi; ore e compenso del mese.
- *Coordinatore*: pianificazione della settimana a griglia (postazioni × giorni) con i turni scoperti in
  evidenza e le ore per persona; settimana tipo modificabile (anche copiandola per una nuova stagione) e
  generazione del mese; approvazione delle richieste; mansioni, postazioni e tariffe orarie; ore e compensi
  di tutto lo staff, in CSV e come **foglio ore nel modello Excel della società** (uno per persona o tutti in .zip).
- Garanzie nel database: nessun turno sovrapposto per la stessa persona, una sola richiesta aperta per turno.

**Fase 2 – piano vasca (completa).** Il giorno per fasce, con la pianta delle vasche (cosa c'è in ogni corsia, vasca
grande a 5 o 6 corsie, vasca piccola), la settimana come tabella fasce × giorni con i corsi di ogni fascia, la
griglia oraria come alternativa. Fasce definite dai coordinatori con interruttore 5/6 corsie; iscrizioni ai turni dei
corsi con posti (conteggio «7/8» nel piano), lista degli iscritti con le presenze per l'istruttore, iscrizioni e
ritiri per la segreteria.
Corsi con lezioni settimanali, salti e spostamenti di una singola data, eventi (gare, lezioni private e di prova,
chiusure anche di più giorni) e sovrapposizioni segnalate. Lo staff lo consulta; coordinatori e admin lo modificano.

**Fase 3 – clienti, tornello e pagamenti (in corso).** Al tornello si legge il braccialetto (NFC dal telefono
Android, lettore da scrivania, telefono usato come lettore del PC o codice scritto) e si vede subito **nome ed età** di
chi lo porta e **tutti i motivi** del rosso, ognuno con cosa fare: braccialetto sconosciuto, smarrito, disattivato o
bannato, persona bannata, certificato medico mancante o scaduto, tesseramento mancante o scaduto, abbonamento mancante,
scaduto o non iniziato, carnet esaurito, fuori dalla fascia del proprio turno, uscita di un minore senza permesso (ADR
0009, 0011). Ogni caso è un controllo indipendente, attivabile e con i suoi parametri. Il **banco** mostra la giornata:
chi è entrato, chi è da sistemare, i turni di oggi di chi passa (ADR 0021).

- *Clienti*: scheda completa con anagrafica, tutori e famiglia, consensi, braccialetti, certificato, tesseramento,
  abbonamenti e carnet, turni frequentati e passaggi (ADR 0014); scadenze da sistemare e promemoria via email
  (ADR 0013); liste d'attesa dei turni pieni e cambio di turno (ADR 0015).
- *Pagamenti* (ADR 0018, un pezzo alla volta): stagioni e quota associativa, gruppi di clienti, listino con le regole
  (riduzioni, sconti, rate, recesso), addebiti e incassi con più metodi, borsellino con credito in euro e crediti,
  cauzione del braccialetto, phon e docce con le macchine collegate al server o con i crediti scritti sul braccialetto
  (ADR 0025), chi non paga (avviso e poi rosso al tornello, promemoria, elenco nelle scadenze, tutto spento di base),
  ricevute (serie numerate, una per famiglia o per figlio, PDF, stampa ed email, annullo e rifacimento), cassa (una o
  una per postazione, fondo, conta alla cieca, differenza tollerata, controllo del responsabile, riscontro con il POS,
  cassaforte e banca, storico e riepilogo in PDF).
  Da fare: precedenza nei rinnovi.
- *Staff*: area personale con le proprie ore, gruppi di staff, turni accavallati solo con avviso, postazioni per
  sesso (ADR 0022, 0023); account con password temporanea e ruoli con i loro permessi (ADR 0010, 0012).

**Interfaccia.** Design system «Corsia» con il marchio «La corsia» (`docs/design-system/`), tema chiaro, scuro o del
dispositivo, impostazioni raccolte in una panoramica con ricerca (ADR 0019, 0024). Il programma per Windows si
aggiorna da solo (ADR 0016).

## Struttura

```
backend/    Java 21 + Spring Boot 4 · un pacchetto per modulo (identita, struttura, staff, …)
frontend/   Svelte 5 + TypeScript + Vite · design system «Corsia» (da ClockWork)
desktop/    programma per Windows (Tauri 2): una finestra sul server, con accesso all'hardware
docs/       architettura e decisioni (ADR)
infra/      docker-compose per il database di sviluppo
```

## Avviare in locale

Questa parte spiega come far girare tutto il gestionale sul proprio computer, con dati inventati: database, server
(backend) e interfaccia (frontend). I comandi sono per **PowerShell su Windows**; dove su macOS/Linux cambiano, c'è
anche la versione per il terminale di quei sistemi.

In breve, quando è tutto pronto:

| Cosa | Dove gira | Come si avvia |
|---|---|---|
| Database (PostgreSQL) | in Docker, porta 5432 | `docker compose -f infra/docker-compose.yml up -d` |
| Backend (Java, Spring Boot) | http://localhost:8080 | `.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=demo"` in `backend` |
| Frontend (Svelte, Vite) | http://localhost:5173 | `npm run dev` in `frontend` |

**Il modo veloce**: installati i programmi e scaricato il codice (passi 0 e 1), basta un **doppio clic su
`avvia.cmd`** nella cartella del progetto. Lo script accende Docker Desktop se è spento, il database, il backend (in una
sua finestra) e, quando il backend è pronto, il frontend (in un'altra), installa le dipendenze del frontend quando
servono e apre il browser. Funziona da qualunque cartella sia il progetto, su qualunque computer. Da PowerShell, con
le opzioni:

```powershell
.\avvia.ps1             # dati demo
.\avvia.ps1 -Aggiorna   # prima scarica l'ultima versione (git pull) e aggiorna le dipendenze
.\avvia.ps1 -Locale     # dati demo + i dati veri di backend\dati-locali (vedi sotto)
.\avvia.ps1 -Azzera     # cancella il database: i dati demo ripartono da capo
.\avvia.ps1 -Ferma      # ferma backend, frontend e database (i dati restano)
```

Se PowerShell rifiuta lo script («l'esecuzione di script è disabilitata»), usa `avvia.cmd` (accetta le stesse opzioni,
es. `.\avvia.cmd -Locale`), oppure una volta sola `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. I passi qui
sotto sono quello che lo script fa da solo: servono se qualcosa va storto o se si preferisce avviare a mano.

### 0. Installare i programmi necessari (una volta sola)

| Programma | A cosa serve | Installazione su Windows (PowerShell) | Controllo |
|---|---|---|---|
| Git | scaricare il codice | `winget install Git.Git` | `git --version` |
| Java 21 (JDK) | far girare il backend | `winget install EclipseAdoptium.Temurin.21.JDK` | `java -version` → 21 |
| Node.js 22 o più recente | far girare il frontend | `winget install OpenJS.NodeJS.LTS` | `node -v` |
| Docker Desktop | il database (e i test del backend) | `winget install Docker.DockerDesktop` | `docker --version` |

Maven **non serve installarlo**: nella cartella `backend` c'è il Maven Wrapper (`mvnw.cmd` su Windows, `mvnw` su
macOS/Linux), che al primo avvio scarica da solo la versione giusta (3.9.11). Se hai già un Maven tuo va bene lo stesso,
ma usa la 3.9: il `4.0.0` scritto nel `pom.xml` è la versione del formato del file, non di Maven.

Dopo aver installato i programmi **chiudi e riapri PowerShell**, così trova i comandi nuovi. Docker Desktop va aperto
almeno una volta (e deve restare acceso mentre lavori): la prima volta chiede di accettare le condizioni e può chiedere
di riavviare il computer.

Su macOS si installa tutto con [Homebrew](https://brew.sh): `brew install git node temurin@21` e `brew install --cask docker`.

### 1. Scaricare il codice

Scegli una cartella dove tenere i progetti (es. `Documenti\GitRepos`), poi:

```powershell
cd $HOME\Documents\GitRepos          # o la cartella che preferisci
git clone https://github.com/Doc-98/leone-gestionale.git
cd leone-gestionale
```

Da qui in poi i comandi partono sempre da questa cartella, `leone-gestionale` (la «cartella del progetto»).

### 2. Avviare il database

Con Docker Desktop acceso, dalla cartella del progetto:

```powershell
docker compose -f infra/docker-compose.yml up -d
docker compose -f infra/docker-compose.yml ps     # deve dire «healthy» dopo qualche secondo
```

Il database resta acceso in sottofondo anche se chiudi PowerShell (si ferma con il passo «Fermare tutto», più sotto).
I dati restano tra un avvio e l'altro.

### 3. Avviare il backend

In una finestra di PowerShell:

```powershell
cd backend
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=demo"
```

Su macOS/Linux: `cd backend && ./mvnw spring-boot:run -Dspring-boot.run.profiles=demo`.

- Le **virgolette** attorno a `-Dspring-boot.run.profiles=demo` servono in PowerShell: senza, PowerShell spezza
  l'argomento al punto e Maven risponde «Unknown lifecycle phase».
- Il profilo `demo` riempie il database con persone, corsi, turni e braccialetti **inventati** (la prima volta ci mette
  un po'). Senza profilo il database resta vuoto.
- È pronto quando compare `Started GestionaleApplication`. Lascia questa finestra aperta: chiudendola si ferma il
  backend (oppure `Ctrl+C`).
- Prova: http://localhost:8080/actuator/health deve rispondere `{"status":"UP"}`.

### 4. Avviare il frontend

In una **seconda** finestra di PowerShell, dalla cartella del progetto:

```powershell
cd frontend
npm install        # solo la prima volta e quando cambiano le dipendenze
npm run dev
```

Lascia aperta anche questa finestra. Le modifiche al codice del frontend si vedono subito nel browser, senza riavviare.

### 5. Aprire il gestionale

Apri http://localhost:5173 ed entra con uno degli account demo (vedi «Provare il gestionale», sotto), ad esempio
`segreteria@demo.leone` con password `demo1234`.

**La vetrina della demo** (ADR 0027) è su http://localhost:5173/demo.html, ed è quella che `avvia.cmd` apre da solo:
si sceglie cosa provare (gestionale da computer o da telefono; l'app delle famiglie arriverà da telefono, tablet e
computer) e dalla barra in alto si cambia versione in qualsiasi momento. Telefono e tablet stanno in una cornice della
loro misura; «Entra come…» fa l'accesso con un account demo e «Sul telefono» mostra il QR per aprire la stessa versione
su un telefono vero nella stessa Wi-Fi (per questo `avvia.cmd` avvia il frontend con `npm run dev:telefono`).

### Aggiornare all'ultima versione

Quando su GitHub c'è codice nuovo:

```powershell
git pull                              # dalla cartella del progetto
cd frontend; npm install; cd ..       # se sono cambiate le dipendenze del frontend (non fa danni farlo sempre)
```

Poi riavvia il backend (`Ctrl+C` nella sua finestra e di nuovo il comando del passo 3): le modifiche al database si
applicano da sole all'avvio. Il frontend si aggiorna da solo.

### Fermare tutto, o ripartire da zero

```powershell
# backend e frontend: Ctrl+C nelle loro finestre
docker compose -f infra/docker-compose.yml stop        # ferma il database (i dati restano)
docker compose -f infra/docker-compose.yml down -v     # cancella il database: al prossimo avvio i dati demo ripartono da capo
```

Ripartire da zero serve, ad esempio, dopo aver fatto molte prove: con `down -v` e di nuovo i passi 2 e 3 si ritrovano i
dati demo come all'inizio (le date si ricalcolano su oggi).

### Dati veri solo sul tuo computer (profilo «locale»)

Alcuni dati veri (per esempio i turni dello staff reale degli spogliatoi) non devono finire su GitHub. Per provarli:

1. Crea la cartella `backend\dati-locali` e mettici dentro i file `.sql` (es. `R__staff_spogliatoi_reale.sql`).
   La cartella è esclusa da git: `git status` non la mostra mai.
2. Avvia il backend con il profilo `locale` oltre a `demo`:

   ```powershell
   cd backend
   .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=demo,locale"
   ```

   I file si applicano dopo i dati demo. Un file `R__…` si riapplica da solo al riavvio quando lo modifichi.
3. Per tornare ai soli dati inventati: `docker compose -f infra/docker-compose.yml down -v` e avvio con il solo `demo`.

I test usano solo il profilo `demo`: i dati della cartella non entrano mai nei test.

### Problemi frequenti

| Messaggio | Causa e soluzione |
|---|---|
| `Unknown lifecycle phase ".run.profiles=demo"` | Mancano le virgolette attorno a `-Dspring-boot...` in PowerShell (passo 3). |
| `Connection to localhost:5432 refused` all'avvio del backend | Il database non è acceso: apri Docker Desktop e ripeti il passo 2. |
| `port is already allocated` (5432) al passo 2 | C'è già un PostgreSQL installato sul computer che usa la porta: fermalo, oppure cambia `"5432:5432"` in `"5433:5432"` in `infra/docker-compose.yml` e avvia il backend con `$env:DB_URL="jdbc:postgresql://localhost:5433/gestionale"` prima del comando. |
| `JAVA_HOME is not set` o Java sbagliato | `java -version` deve dire 21. Imposta la variabile: `$env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-21…"` (il percorso del tuo JDK). |
| Il frontend si apre ma ogni pagina dà errore | Il backend non è avviato o non è ancora pronto (passo 3). |
| `npm` non è riconosciuto | Node non è installato o PowerShell non è stato riaperto dopo l'installazione. |

## Provare il gestionale (dati demo)

Account demo (password `demo1234`): `admin@demo.leone`, `coordinatore@demo.leone`, `segreteria@demo.leone`,
`staff@demo.leone` (Luca, spogliatoi), `giulia@demo.leone`, `marta@demo.leone`; istruttori come
`federico.mauri@demo.leone` (Delfino Giallo) e `elena@demo.leone` (Acquababy, AquaFitness); lo staff degli spogliatoi
come `ruggero.sala@demo.leone`. Sono persone inventate: nello sviluppo non si usano dati reali.

- **Piano vasca come sul sito**: tutti i turni di tutti i corsi della pagina «Piscina» della Leone XIII Sport (dall'Acquababy
  all'AquaFitness, con nuoto adulti, corsi leoniani e nuoto libero), un corso per corsia, la vasca grande a 6 corsie e il
  mercoledì a 5. Ogni turno ha i suoi iscritti inventati; gli istruttori sono inventati, tranne i responsabili indicati sul
  sito per Propaganda e corsi leoniani.
- **Staff degli spogliatoi** organizzato come il foglio turni vero (maschile a 3 postazioni, femminile a 2, piccoli fino
  a 6, atrio, domenica mattina), con persone inventate, un modello settimanale, turni scoperti e richieste aperte.

Braccialetti demo da provare al tornello (si scrivono nel campo): `D0000001` carnet (verde, scala), `D0000002` Delfino
Giallo bisettimanale (verde solo nella fascia), `D0000003` certificato scaduto e tesseramento mancante, `D0000004`
smarrito (`D0000014` è il suo nuovo), `D0000005` braccialetto bannato, `D0000006` persona bannata, `D0000007` carnet
esaurito, `D0000008` abbonamento scaduto, `D0000009` nessun abbonamento, `D0000104` Giulia con golden pass,
`D0000010` carnet negli orari del nuoto libero, `D0000012` 14 anni con certificato provvisorio e permesso di
uscita autonoma (prova il lato «Uscita»), `FFFFFFFF` sconosciuto. Sofia (`D0000001`) è «sotto controllo»: la segreteria
riceve un avviso. Anche il codice decimale del vecchio gestionale funziona (es. `3489660929` = `D0000001`).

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

## Provare l'NFC dal telefono

Il gestionale legge i braccialetti con l'NFC del telefono direttamente dal browser (Web NFC, ADR 0004): pagina
«Tornello» → «Leggi i braccialetti con l'NFC», oppure il pulsante «Leggi con NFC» nel foglio «Assegna un braccialetto» della scheda
del cliente. Funziona solo con **Chrome su Android** e solo su indirizzi **sicuri** (https, oppure `localhost`).
In sviluppo il telefono apre il gestionale dall'indirizzo del PC in rete (`http://192.168…`), che non è sicuro: si
segna come sicuro una volta in Chrome. Passo passo:

1. Telefono e PC sulla **stessa rete Wi-Fi**; sul telefono l'NFC acceso (Impostazioni → Dispositivi connessi → NFC).
2. Avvia database e backend come sopra; il frontend invece avvialo così, perché sia raggiungibile dalla rete:

   ```powershell
   cd frontend
   npm run dev:telefono
   ```

   Vite scrive due indirizzi: usa quello «Network», ad esempio `http://192.168.1.50:5173`. (Lo trovi anche con
   `ipconfig`, alla voce «Indirizzo IPv4» della scheda Wi-Fi.) La prima volta Windows chiede se consentire a Node.js
   l'accesso alla rete: consenti sulle **reti private**.
3. Sul telefono, in Chrome, apri `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, scrivi nel riquadro
   l'indirizzo del punto 2 (es. `http://192.168.1.50:5173`), imposta **Enabled** e tocca **Relaunch**. Si fa una
   volta sola (finché non cambia l'indirizzo del PC).
4. Apri quell'indirizzo, entra come `segreteria@demo.leone` e vai su «Tornello» → «Leggi i braccialetti con l'NFC».
   Chrome chiede il permesso per l'NFC: consenti. Appoggia il braccialetto al retro del telefono.
5. Un braccialetto nuovo risulta «sconosciuto» e il tornello mostra il suo codice. Per collegarlo a una persona demo:
   «Clienti» → cerca la persona → «Assegna un braccialetto…» → «Leggi con NFC» → appoggia il braccialetto → «Assegna il braccialetto». Da lì il
   tornello lo riconosce.

Se il pulsante NFC non compare, sotto al campo del codice c'è scritto il motivo (browser, indirizzo non sicuro, NFC spento).

**Cosa si può leggere.** Va bene qualunque tag NFC comune (braccialetti, tessere, adesivi NTAG): il gestionale usa solo
il numero di serie del chip, che è fisso e diverso per ogni tag, quindi **non serve programmarli**. Un telefono invece
non può fingersi un braccialetto: quando emula una carta presenta un numero di serie casuale, diverso a ogni
avvicinamento. Per avere più «braccialetti» di prova bastano quindi degli adesivi o tessere NFC qualsiasi.

### Il telefono come lettore del PC

Dal PC (browser o programma per Windows) si può usare un telefono Android come lettore NFC (ADR 0017): i braccialetti
letti dal telefono arrivano al PC come da un lettore da scrivania. Il telefono non deve accedere e non vede dati dei
clienti: manda solo i codici.

1. Prepara il telefono come nei punti 1–3 qui sopra (frontend avviato con `npm run dev:telefono`, indirizzo del PC
   segnato come sicuro in Chrome).
2. Sul PC apri «Tornello» (o la scheda di un cliente, «Assegna un braccialetto…») e premi **Collega un telefono**:
   compare un QR con un codice di 6 cifre.
3. Sul telefono inquadra il QR con la fotocamera (oppure apri `http://<indirizzo del PC>:5173/#/lettore` e scrivi il
   codice). Sul PC compare «Telefono collegato».
4. Sul telefono tocca **Inizia a leggere** e appoggia i braccialetti: sul PC il tornello mostra subito l'esito (nella
   scheda, il codice finisce nel campo del foglio del braccialetto).
5. Finito, «Scollega» sul PC (comunque l'abbinamento finisce da solo dopo qualche minuto senza il PC).

Al tornello e in segreteria i lettori fissi da scrivania che «scrivono» il codice come una tastiera funzionano già: basta
che il cursore sia nel campo del codice.

## Programma per Windows

Il programma (`desktop/`, fatto con Tauri) è **una finestra sul server**: al primo avvio chiede l'indirizzo del server,
poi apre l'interfaccia servita da lì. Per questo:

- le modifiche all'**interfaccia** (cartella `frontend`) arrivano da sole, senza reinstallare niente: basta ricaricare
  (in sviluppo Vite le applica subito);
- solo le modifiche alla **parte nativa** (cartella `desktop`) richiedono una versione nuova del programma, e quella
  arriva con l'**aggiornamento automatico** (ADR 0016).

### Installarlo (la prima volta)

1. Apri la pagina dell'ultima versione: https://github.com/Doc-98/leone-gestionale/releases/latest
2. In «Assets» scarica il file `Leone.Gestionale_…_x64_it-IT.msi` e aprilo.
3. Windows può mostrare «Windows ha protetto il PC» (il programma non ha ancora una firma digitale a pagamento): «Ulteriori
   informazioni» → «Esegui comunque». L'installazione chiede il permesso di amministratore.
4. Al primo avvio il programma chiede l'**indirizzo del server**. In sviluppo, con backend e frontend avviati come sopra,
   scrivi `http://localhost:5173`. Si cambia quando vuoi da «Cambia server», in fondo al menu laterale.

Se avevi installato una versione costruita da te prima che ci fosse l'aggiornamento automatico, disinstallala da
Impostazioni → App e installa quella della pagina sopra (una volta sola).

### Aggiornamenti

- **All'avvio** il programma controlla se c'è una versione nuova e, se c'è, propone «Aggiorna ora» (o «Più tardi»).
- **Mentre lo usi**: in fondo al menu laterale «Cerca aggiornamenti»; se c'è una versione nuova compare anche un
  avviso in cima alla pagina con «Aggiorna e riavvia».
- L'aggiornamento si scarica, si installa (Windows chiede il permesso di amministratore) e il programma si riapre da solo.

Le versioni nuove le pubblica la CI: a ogni modifica di `desktop/` su `main`, il workflow «Programma Windows» costruisce
gli installer su Windows e crea una release `desktop-v0.2.N` con il file `latest.json`, firmato, da cui i programmi
installati capiscono che c'è un aggiornamento. Per firmare servono due segreti del repository (vedi sotto).

### Configurare la pubblicazione (una volta sola, per chi gestisce il repository)

Gli aggiornamenti sono firmati: il programma installa solo versioni firmate con la chiave del progetto. La chiave
privata e la sua password **non stanno nel repository** (la chiave pubblica è in `desktop/src-tauri/tauri.conf.json`).

1. Su GitHub: repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
2. Nome `TAURI_SIGNING_PRIVATE_KEY`, valore: tutto il contenuto del file della chiave privata (`leone-gestionale.key`).
3. Nome `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, valore: la password della chiave.
4. **Actions** → «Programma Windows» → **Run workflow** per pubblicare subito la prima versione.

Conserva chiave e password in un posto sicuro (es. un gestore di password): se si perdono, i programmi installati non
possono più aggiornarsi da soli e vanno reinstallati a mano con una chiave nuova.

Senza i segreti la CI costruisce comunque gli installer, scaricabili dalla pagina dell'esecuzione (sezione «Artifacts»),
ma senza aggiornamento automatico.

### Costruirlo sul proprio computer (solo per chi modifica `desktop/`)

Serve, oltre a Node.js, il compilatore di Rust con gli strumenti di Microsoft per il C++:

```powershell
winget install Rustlang.Rustup
winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

Riapri PowerShell (controllo: `cargo --version`), poi dalla cartella del progetto:

```powershell
cd desktop
npm ci
npx tauri dev       # apre il programma in modalità sviluppo, si ricompila a ogni modifica
npx tauri build     # costruisce gli installer
```

Gli installer finiscono in `desktop\src-tauri\target\release\bundle\msi\` (e `...\nsis\` per l'`.exe`). Una versione
costruita così è la `0.1.0`: il programma la vede sempre come vecchia e propone l'ultima pubblicata.

Il server deve offrire interfaccia e `/api` **sullo stesso indirizzo** (in sviluppo lo fa Vite; in produzione un
proxy, da definire con il tecnico della società).

## Test

Prima di pubblicare una modifica si fanno girare i test di quello che si è toccato. La CI (GitHub Actions) li rifà
comunque a ogni push su GitHub: i risultati sono nella scheda **Actions** del repository.

### Backend

Serve **Docker Desktop acceso**: i test avviano da soli un PostgreSQL usa e getta in un container (Testcontainers),
quindi non toccano il database di sviluppo.

```powershell
cd backend
.\mvnw.cmd verify                              # tutti i test (qualche minuto)
.\mvnw.cmd test "-Dtest=AttesaTest"            # una sola classe di test
```

Su macOS/Linux: `./mvnw verify`. Alla fine deve comparire `BUILD SUCCESS`; se un test fallisce, Maven dice quale e
il dettaglio è in `backend\target\surefire-reports\`. Dopo `verify`, quanta parte del codice provano i test (righe e
rami delle condizioni, modulo per modulo) è in `backend\target\site\jacoco\index.html`.

Come sono fatti: quasi tutti avviano l'applicazione intera con i dati demo e la provano dalle API, come farebbe il
frontend. Estendono `ProvaApi`, che entra con gli account demo (`come("segreteria@demo.leone")`), legge il JSON e
crea risorse (`crea`, `creaId`); `ClientApi` è il piccolo browser che tiene i cookie e il token CSRF, e sa parlare
anche come una macchina di phon e docce. Tutti usano la stessa configurazione (`@TestGestionale`), così Spring si
avvia una volta sola. L'ora si ferma con `orologio.alle("2028-01-02T09:00")` e dopo ogni test torna quella vera; le
email finiscono in una casella finta (`AmbienteDiProva.CasellaFinta`); i lavori a orario (promemoria, scadenze del
borsellino) non partono da soli. Le regole che non toccano il database hanno test semplici, senza Spring
(`IntervalliTest`, `LottiTest`, `PostaTest`). Il database è condiviso: ogni test crea le sue persone e, se cambia
una regola della società, la rimette com'era alla fine.

Senza Docker si può usare un PostgreSQL già installato, con un database vuoto dedicato (viene svuotato a ogni giro):

```powershell
$env:TEST_DB_ESTERNO="true"
$env:DB_URL="jdbc:postgresql://localhost:5432/gestionale_test"
$env:DB_USER="postgres"; $env:DB_PASSWORD="la-tua-password"
.\mvnw.cmd verify
```

Con il backend avviato in profilo `demo`, la documentazione interattiva delle API è su
http://localhost:8080/swagger-ui.html.

### Frontend

```powershell
cd frontend
npm run check      # controllo dei tipi (TypeScript e Svelte)
npm test           # test unitari (Vitest)
npm run build      # prova che l'app si costruisca per la produzione
npm run copertura  # facoltativo: quanta parte di src/lib provano i test (dettaglio in coverage/index.html)
```

I test stanno accanto al codice (`src/lib/cassa.ts` → `src/lib/cassa.test.ts`) e provano la logica senza browser: dove
serve, `fetch`, la memoria del browser, il tempo e la Web NFC sono finti (`vi.stubGlobal`, `vi.useFakeTimers`).

### Programma per Windows

Se si tocca `desktop/`, almeno la compilazione: `cd desktop\src-tauri` e `cargo build`. Gli installer li costruisce
la CI su Windows.

## API

| Metodo | Percorso | Chi |
|---|---|---|
| GET | `/api/auth/csrf` | tutti: imposta il cookie `XSRF-TOKEN` |
| POST | `/api/auth/login` · `/api/auth/logout` | `{email, password}` → utente e ruoli |
| GET | `/api/me` | collegati; `ruoli[]` con `ruolo`, `impiantoId` e `nome` (il nome del ruolo com'è scritto) |
| GET | `/api/turni/miei?da=&a=` | i propri turni (default: prossimi 30 giorni) |
| GET | `/api/turni/staff?da=&a=` · `/api/staff/colleghi` | turni e colleghi degli impianti in cui si lavora |
| GET | `/api/turni?da=&a=` | coordinatori: tutti i turni, anche scoperti |
| POST · PUT | `/api/turni` · `/api/turni/{id}` · `/api/turni/{id}/annulla` | coordinatori; un turno di una postazione eliminata ha `postazioneId: null` e i nomi copiati, e non si modifica (409) |
| GET | `/api/staff/postazioni` · `/api/staff/persone` | coordinatori |
| GET · POST · PUT · DELETE | `/api/modelli` · `/{id}` · `/{id}/righe` · `/{id}/righe/{riga}` · `/{id}/genera` `{mese}` | coordinatori: settimana tipo. `DELETE /{id}` risponde sempre 204 (ADR 0030): anche se ha già generato turni, quelli restano com'erano (perdono solo il riferimento alla riga del modello) |
| GET | `/api/staff/impianti` · `/api/staff/spazi` | coordinatori |
| GET · POST · PUT | `/api/staff/mansioni` · `/{id}` · `/{id}/postazioni` · `/api/staff/postazioni/{id}` · `PUT /api/staff/postazioni/ordine` `{ids}` | coordinatori. Mansioni e postazioni portano, per chi ha ANAGRAFICHE_STAFF nell'impianto, `eliminabile`, `motivoBlocco`, `eliminazionePesante` e `turni` (le postazioni anche `turniFuturi`); il riordino deve contenere, una volta sola, tutte le postazioni dell'impianto (400 altrimenti) e risponde con l'elenco delle mansioni |
| GET · DELETE | `/api/staff/postazioni/{id}/eliminazione` · `DELETE /api/staff/postazioni/{id}?pesante=true` · idem per `/api/staff/mansioni/{id}` | ANAGRAFICHE_STAFF nell'impianto. Si eliminano sempre (ADR 0030): i turni passati restano con la copia del nome (la mansione eliminata tiene anche la colonna del foglio ore, le sue tariffe restano nello storico). Con qualcosa in corso (turni da adesso in poi, richieste aperte, righe delle settimane tipo; per la mansione postazioni o turni) la `DELETE` senza `pesante=true` risponde 409 su due righe e `…/eliminazione` dà i numeri e le `conseguenze` per la finestra di conferma (quella della mansione anche `coordinatoriSenzaGruppi: string[]`, i nomi di chi, senza quella mansione, non coordinerebbe più niente nell'impianto e non vedrebbe più le ore dello staff; non elenca chi ha RUOLI); con `pesante=true` annulla i turni futuri, chiude le richieste e toglie le righe della settimana tipo, tutto in una transazione |
| GET · POST · PUT | `/api/staff/tariffe` · `/{id}` | coordinatori: una nuova tariffa chiude la precedente. La `GET` risponde a PIANIFICAZIONE o ANAGRAFICHE_STAFF, ma le tariffe con `persona` (compensi individuali) solo per gli impianti in cui l'utente ha ANAGRAFICHE_STAFF o ORE_STAFF; la tariffa della mansione la vede chi pianifica |
| POST | `/api/richieste` | sui propri turni: `CAMBIO_ORARIO`, `SOSTITUZIONE`, `SCAMBIO` |
| GET | `/api/richieste/mie` · `/api/richieste/aperte` | le proprie / le sostituzioni aperte |
| POST | `/api/richieste/{id}/accetta` · `/rifiuta` · `/annulla` | collega / richiedente |
| GET · POST | `/api/richieste` · `/{id}/approva` · `/{id}/respingi` | coordinatori |
| GET | `/api/riepilogo/mio?mese=` | ore e compenso propri |
| GET | `/api/riepilogo?mese=` · `/api/riepilogo/csv?mese=` | coordinatori; `/csv` si scarica come `<prefisso>-ore-riepilogo-AAAA-MM.csv` (es. `leone-ore-riepilogo-2026-11.csv`); i gruppi di mansioni eliminate compaiono con `eliminato: true` solo nei mesi in cui hanno turni, a chi vede tutti i gruppi dell'impianto; i totali dei mesi passati non cambiano. `senzaGruppi: boolean` (solo `/api/riepilogo`): chi ha smesso di coordinare l'ultima mansione di un impianto (eliminata, o tolta dai coordinatori) non è «direzione» e non vede nessuna ora di quell'impianto finché non torna coordinatore (eccetto chi ha RUOLI: direzione e admin); se questo vale per tutti i suoi impianti la risposta è vuota (niente 403) con `senzaGruppi: true` |
| GET | `/api/piano?da=&a=` | tutti: spazi e occorrenze del periodo (max due mesi), con stato e sovrapposizioni |
| GET · POST · PUT | `/api/corsi` · `/{id}` · `/{id}/lezioni` | lettura per tutti, modifiche coordinatori |
| POST | `/api/corsi/{id}/lezioni/gruppo` `{lezioni: [LezioneInput…]}` | coordinatori (come il turno singolo): da 1 a 7 turni dello stesso corso in una sola transazione, tutti o nessuno; risposta `{valore: [Lezione], avvisi}`; se uno non va, 400 su due righe che dice quale giorno e nessun turno è creato |
| PUT | `/api/corsi/percorsi` `{impiantoId, collegamenti: [{corsoId, successivoId\|null}…]}` | «Modifica del piano» sull'impianto (ADR 0033): salva più collegamenti «livello successivo» in una transazione, tutti o nessuno; cambiano solo i corsi elencati (lista vuota = nessun cambio, al più 500 voci, ogni corso una volta); risposta `{impiantoId, collegamenti}` con tutti i corsi dell'impianto (anche spenti) in ordine di nome; 400 corso o successivo inesistente o di un altro impianto, corso ripetuto o uguale al successivo, più di 500 voci; 403 senza permesso; 409 con `codice: LIVELLI_IN_TONDO` se i collegamenti girerebbero in tondo (la prima riga cita i corsi del giro tra «»; lo stesso 409 vale per `POST`/`PUT /api/corsi` con `livelloSuccessivoId`) |
| PUT · DELETE | `/api/lezioni/{id}` · POST `/api/lezioni/{id}/eccezioni` · DELETE `/api/eccezioni/{id}` | coordinatori: salti e spostamenti. Il DELETE di un turno non ancora iniziato (e senza iscritti) lo elimina; se è già iniziato (`iniziato: true` nel turno) lo termina da domani (ultimo giorno oggi) e lo storico resta |
| GET · POST · PUT | `/api/eventi/{id}` · `/api/eventi` · `/{id}/annulla` | lettura per tutti, modifiche coordinatori |
| GET · POST · PUT · DELETE | `/api/fasce` · `/{id}` · POST `/{id}/assetto` `{assetto}` | lettura per tutti, modifiche coordinatori |
| GET · POST | `/api/lezioni/{id}/iscritti?data=` | lista: istruttore del turno, coordinatori, segreteria; iscrive la segreteria |
| POST · PUT | `/api/iscrizioni/{id}/termina` · `/api/lezioni/{id}/presenze` `{data, presenze}` | ritiro (segreteria); presenze (istruttore) |
| GET | `/api/persone?q=` | ricerca nell'anagrafica (segreteria, coordinatori) |
| POST · GET | `/api/accessi/passaggi` `{codice}` · `?quanti=` | tutti: passaggio al tornello (esito, persona, motivi); passaggi di oggi. I motivi parlano all'operatore, con gli importi a due decimali («Da pagare 35,00 €, scaduto dal 03/11/2026.» / «Pagare in segreteria (scheda del cliente, «Pagamenti»).») |
| GET | `/api/accessi/persone/{id}` | segreteria: braccialetti, ban, golden pass, passaggi, esito «adesso» |
| POST · PUT | `/api/accessi/persone/{id}/braccialetti` · `/api/accessi/braccialetti/{id}/stato` | segreteria: assegna; ATTIVO, SMARRITO, DISATTIVATO |
| POST | `/api/accessi/ban` `{tipo: BAN \| SORVEGLIANZA, personaId \| braccialettoId, motivo, al}` · `/ban/{id}/revoca` | segreteria |
| POST | `/api/accessi/persone/{id}/autorizzazioni` · `/autorizzazioni/{id}/revoca` | permessi firmati: uscita autonoma, accompagnatore |
| GET | `/api/accessi/segnalazioni?dopo=` | passaggi di chi è sotto controllo (avvisi in segreteria) |
| POST | `/api/clienti/abbonamenti/{id}/sospensioni` · `/api/clienti/sospensioni/{id}/annulla` | sospensione di un abbonamento; l'annullo (a due tocchi, senza motivo) tiene chi l'ha fatto |
| POST | `/api/accessi/persone/{id}/golden-pass` · `/golden-pass/{id}/revoca` | coordinatori |
| GET · PUT | `/api/accessi/regole` · `/{codice}` `{attiva, parametri}` | lettura coordinatori, modifica admin |
| GET · POST · PUT | `/api/account` · `/{id}/password` · `/{id}/disattiva` · `/{id}/riattiva` · `/{id}/email` | account dello staff (permesso ACCOUNT) |
| PUT | `/api/me/password` `{attuale, nuova}` | la propria password |
| GET · POST | `/api/scadenze?entro=` · `/api/scadenze/promemoria` | scadenze; promemoria a mano (permesso CLIENTI) |
| GET · POST · PUT · DELETE | `/api/promemoria` · `/{id}` · `/esegui` | regole e testi dei promemoria, giro adesso; si legge con CLIENTI o PROMEMORIA, si cambia e si manda con PROMEMORIA («Promemoria email», dato all'inizio a chi ha CLIENTI); la pagina porta `modificabile`; `ultimeEmail` è vuota (lista vuota) per chi non ha CLIENTI |
| PUT | `/api/promemoria/tipi/{tipo}` | accende o spegne tutte le regole di un tipo (`{"attivo": true}`), risponde con tutte le regole (permesso PROMEMORIA) |
| PUT | `/api/clienti/{id}/contatti` `{email, telefono}` | contatti del cliente |
| PUT | `/api/clienti/{id}/anagrafica` | anagrafica (codice fiscale controllato e unico) |
| POST · PUT | `/api/clienti/{id}/tutori` · `/api/clienti/legami/{id}` · `/legami/{id}/chiudi` | tutori: aggiungi (esistente o nuovo), modifica, togli |
| POST | `/api/clienti/{id}/consensi` · `/api/clienti/consensi/{id}/revoca` | consensi privacy |
| GET | `/api/attesa` · `/api/corsi/{id}/turni` · `/api/lezioni/{id}/attesa` | liste d'attesa; turni di un corso con posti e attesa |
| POST | `/api/lezioni/{id}/attesa` · `/api/attesa/{id}/iscrivi` · `/rinuncia` · `/avvisa` | lista d'attesa: aggiungi, iscrivi, togli, avvisa la famiglia |
| POST | `/api/iscrizioni/{id}/cambia` `{lezioneId, dal, forza}` | cambio di turno (anche di corso) da una data |
| POST · GET · DELETE | `/api/lettori` · `/{id}/letture?dopo=` · `/{id}` | il PC abbina un telefono come lettore e riceve i codici |
| POST · GET | `/api/lettori/telefono/{token}/presente` · `/telefono/{token}/letture` `{codice}` · `/api/lettori/codice/{codice}` | il telefono (senza accesso, con il token) |
| GET · PUT | `/api/societa` | dati della società (modifica: permesso IMPOSTAZIONI) |
| GET · POST · PUT · DELETE | `/api/stagioni` · `/{id}` | stagioni e quota associativa (modifica: IMPOSTAZIONI); l'elenco dice a IMPOSTAZIONI `eliminabile` e `motivoBlocco`; `DELETE` → 409 a due righe se la stagione ha offerte nel listino, vendite, tesseramenti o esiti dei livelli; le regole di prezzo se ne vanno con la stagione, le chiusure del calendario non bloccano (ADR 0029) |
| GET · POST · PUT · DELETE | `/api/gruppi` · `/{id}` · `/{id}/persone` | gruppi di clienti (elenco e persone: CLIENTI o IMPOSTAZIONI; creazione, modifica ed eliminazione: IMPOSTAZIONI), nell'ordine dell'elenco (`ordine`), che non dà più precedenza (la precedenza sta nei criteri della graduatoria delle campagne, ADR 0026); ogni gruppo ha `giorniPerRispondere` |
| PUT · GET · DELETE | `/api/gruppi/ordine` `{ids}` · `/api/gruppi/{id}/eliminazione` · `/api/gruppi/{id}?pesante=true` | riordino (risponde con l'elenco); cosa succede eliminando un gruppo; eliminazione: con persone o prezzi serve `pesante=true` (le persone escono, lo storico tiene il nome, i prezzi del gruppo spariscono dal listino), altrimenti 409 (IMPOSTAZIONI) |
| GET · POST · PUT | `/api/gruppi` (cambiato, ADR 0026) | tolti `precedenza` e `conPrecedenza`; `giorniPerPagare` diventa `giorniPerRispondere` (1–60 o `null`); i vecchi nomi in ingresso si ignorano; una `PUT` con `attivo` e senza vantaggi (l'interruttore della riga) non li tocca. La precedenza sta nei criteri della graduatoria della campagna |
| GET · PUT | `/api/impostazioni/campagne` | GET: IMPOSTAZIONI, CAMPAGNE o ISCRIZIONI; PUT (oggetto intero, 200): IMPOSTAZIONI. Durate, scadenza automatica, rifiuto del turno, fratelli, prefisso, criteri predefiniti e testi delle email |
| GET · POST · PUT · DELETE | `/api/stagioni/{id}/periodi` · `/{pid}` | periodi della stagione: GET collegati; resto IMPOSTAZIONI. 409 `PERIODI_ACCAVALLATI`, `PERIODO_USATO`, `PERIODI_FUORI_STAGIONE` (accorciando la stagione) |
| GET · POST · PUT · DELETE | `/api/campagne` · `/{id}` · `POST /{id}/apri` | ISCRIZIONI o CAMPAGNE nell'impianto della campagna (scrivere: CAMPAGNE); risposta con `azioni`, `contatori`, `corsi` con posti, `criteri` |
| GET · POST | `/api/campagne/{id}/riconferme/anteprima` · `/riconferme` · `/riconferme/tardiva` | riconferme dagli esiti di fine stagione; la preparazione chiude le iscrizioni di provenienza il giorno prima del periodo (409 `PERIODO_INIZIATO` dal primo giorno); la tardiva è per chi risponde a periodo iniziato |
| GET | `/api/campagne/{id}/richieste` · `/api/campagne/richieste/{id}` · `/api/persone/{id}/richieste-campagne` | ISCRIZIONI o CAMPAGNE; elenco con filtri `tipo`, `stato`, `corso`; scheda con `storico` e `proposte` dal più recente |
| GET | `/api/campagne/{id}/posti?corsoId=` | turni del corso validi nel periodo: `[{lezioneId, giornoSettimana, inizio, fine, posti|null, postiTurno, iscritti, postiTenuti, liberi|null}]` (ISCRIZIONI o CAMPAGNE; 400 se il corso non è della campagna) |
| GET · PUT | `/api/campagne/{id}/criteri` | criteri della graduatoria in ordine (`{tipo: FREQUENTAVA·FRATELLO·GRUPPO, gruppoId}`); GET: ISCRIZIONI o CAMPAGNE; PUT (lista intera): CAMPAGNE, 409 `CAMPAGNA_CHIUSA` o `CRITERI_BLOCCATI` (dalla prima richiesta nuova non annullata) |
| POST | `/api/campagne/{id}/richieste/anteprima` · `/api/campagne/{id}/richieste` (201) | richiesta nuova registrata per conto della famiglia (ISCRIZIONI): anteprima con categoria, posizione e «Nª se il gruppo viene verificato»; la creazione dà il codice `PREFISSO-XXXXXX` (400 su due righe, 409 `GIA_RICHIESTA`, `HA_RICONFERMA`, `CAMPAGNA_NON_APERTA`, `RACCOLTA_NON_APERTA`, `POSIZIONI_PEGGIORANO`) |
| PUT · POST | `/api/campagne/richieste/{id}` · `/api/campagne/richieste/{id}/categoria` | modifica di una nuova (ISCRIZIONI; `arrivataIl` solo con CAMPAGNE; 409 `STATO_NON_VALIDO`; un campo `null` o assente non cambia, e `togliStessoTurnoDi: true` / `togliRichiedente: true` tolgono quelle due scelte) e correzione della categoria con nota (CAMPAGNE); dopo la fotografia delle precedenze, se qualcuno scende: 409 `POSIZIONI_PEGGIORANO` con `peggiorano`, e si ripete con `confermaPeggiorano: true` |
| GET | `/api/campagne/{id}/graduatoria?corso=` · `/api/campagne/richieste?codice=` | graduatoria del corso con `categorie`, `righe` (posizione, categoria, `entroIPosti`, `daVerificare`), `fuori`, `totale` e `definitiva` (ISCRIZIONI o CAMPAGNE); ricerca per codice nell'impianto dell'utente, anche scritto come capita (ISCRIZIONI o CAMPAGNE; lista vuota se non c'è) |
| GET · POST | `/api/campagne/richieste/{id}/ricevuta.pdf` · `/ricevuta/email` | ricevuta della domanda in PDF (inline, `ricevuta-<codice>.pdf`) e per email (`{stato, destinatari}`); ISCRIZIONI; 409 `NESSUNA_RICEVUTA` per una riconferma |
| POST | `/api/campagne/richieste/{id}/proposta` · `/rientra-nuova` (201) · `/risposta` con esito `RIFIUTA_TURNO` | proposta di un turno a una nuova in graduatoria (ISCRIZIONI; l'email parte dopo il salvataggio: senza indirizzo 409 `SENZA_EMAIL` e niente salvato, se la posta poi non parte la proposta resta con una nota nello storico; soprannumero, durata con gruppo); rientro a mano di una riconferma scaduta tra le nuove (scheda con `daRichiesta` e `versoRichiesta` `{id, codice}`); rifiuto del turno (`RESTA` o `ESCE` dalle impostazioni della campagna) |
| POST · PUT | `/api/campagne/{id}/proposte/invio` · `/api/campagne/richieste/{id}/avvisata` · `/risposta` · `/iscrivi` · `/ripristina` · `/segna-scaduta` · `/nota` · `PUT /corso` · `/annulla` | azioni sulle richieste (ISCRIZIONI nell'impianto; campagna aperta, salvo nota e annulla); `GET /api/campagne/richieste/{id}/iscrizione` dà i dati per l'iscrizione e il prezzo in proporzione |
| GET | `/api/campagne/{id}/assegnazione?corso=` | griglia di assegnazione del corso (ISCRIZIONI o CAMPAGNE nell'impianto): `turni` con `postiTurno`, `postiCampagna`, `tenuti`, `continuano` (iscritti senza proposta né bozza della campagna), `proposte`, `bozze`, `altreCampagne` (proposte di altre campagne aperte con il periodo che si accavalla), `occupati` (la somma dei quattro), `liberi` (`postiCampagna - occupati`), `occupanti`, `riepilogo` e `richieste` in sezione RICONFERME o GRADUATORIA con `proposta`, `avvisi` e `avvisiPerTurno` |
| PUT · DELETE | `/api/campagne/richieste/{id}/bozza` | mette (`{turni, soprannumero}`) o toglie la bozza di assegnazione di una richiesta, a campagna aperta (ISCRIZIONI; 409 `TURNO_PIENO` con `lezioneId` nel corpo, come in proposta e iscrizione, se il turno ha finito i posti della campagna senza soprannumero); risposta: la griglia aggiornata |
| PUT | `/api/campagne/{id}/turni/{lezioneId}/posti` | posti del turno riservati alla campagna, `{posti, confermaOltre}` (CAMPAGNE; campagna in bozza o aperta); gli altri restano tenuti per i passaggi; risposta: la griglia aggiornata |
| POST | `/api/clienti/{id}/gruppi` `{gruppoId}` · `/api/clienti/appartenenze/{id}/chiudi` | mettere e togliere una persona da un gruppo (CLIENTI) |
| GET · POST · PUT · DELETE | `/api/listino?stagione=` · `/api/listino/offerte` · `/offerte/{id}` | listino della stagione (modifica: IMPOSTAZIONI; l'elenco dice a IMPOSTAZIONI `eliminabile` e `motivoBlocco`); un'offerta venduta non si elimina: `DELETE` → 409 «Puoi spegnerla» (ADR 0029) |
| PUT · POST | `/api/listino/regole/{stagione}/{tipo}` · `/api/listino/copia` `{da, a, aumentoPercentuale}` | regole di prezzo; copia del listino |
| GET | `/api/clienti/{id}/proposta?offertaId=&volte=&dal=` · `/api/clienti/abbonamenti/{id}/recesso?data=` | importo proposto; rimborso per recesso |
| POST | `/api/clienti/abbonamenti/{id}/termina` `{al, recesso}` | termina; con il recesso annulla le rate non pagate e accredita il rimborso |
| GET | `/api/pagamenti/persone/{id}` | conto: addebiti, pagamenti, famiglia, chi può pagare (CLIENTI o PAGAMENTI); ogni familiare ha `legame`: `ASSISTITO` (persona di cui {id} è tutore), `TUTORE` o `FRATELLO` (se sta in più liste vale l'ordine TUTORE, ASSISTITO, FRATELLO; ADR 0035) |
| POST | `/api/pagamenti` `{paganteId, addebiti, metodi, importo?, data?, note?}` · `/api/pagamenti/addebiti` | pagamento (anche misto); addebito a mano (PAGAMENTI) |
| POST | `/api/pagamenti/{id}/annulla` · `/api/pagamenti/addebiti/{id}/annulla` `{motivoId, testo}` | annullamenti (PAGAMENTI_ANNULLA, ADR 0031): `motivoId` è una voce di `GET /api/annullamenti/motivi?ambito=PAGAMENTO` (o `ADDEBITO`), `testo` serve solo con «Altro» (al massimo 300 caratteri, se no è ignorato). Il vecchio corpo `{motivo}` non vale più. 400 su due righe senza `motivoId`; 409 su due righe oltre il limite di tempo (impostazione «Fino a quando si può annullare un pagamento»; si supera con ANNULLA_SENZA_LIMITE) o se l'addebito è già pagato. Annullare un pagamento annulla le sue ricevute (automatiche); se erano contanti già dentro una chiusura di cassa, i contanti escono dalla cassa di oggi con un'uscita di restituzione (`pagamentoId` nelle uscite) |
| GET | `/api/pagamenti/persone/{id}` (conto) | ogni pagamento e addebito porta `annullatoDa` (nome), `motivoVoce`, `motivoTesto`, `annulloAutomatico`; a chi ha PAGAMENTI_ANNULLA anche `annullabile` (booleano) e `bloccoAnnullo` (perché no e cosa fare, su due righe, o `null`); per gli altri restano `null`. `motivoAnnullamento` è il testo libero di prima, ancora presente: è lo stesso testo di `motivoTesto` (un annullo vecchio, con solo il testo libero, ha `motivoVoce` `null` e il testo in tutti e due) |
| GET · POST | `/api/pagamenti/incassi?da=&a=` · `/api/pagamenti/da-incassare` · `/api/pagamenti/metodi-usati/{id}/incassa` | incassi e bonifici da incassare (PAGAMENTI); ogni pagamento degli incassi porta `annullatoDopo` e `importoOriginale`. Un pagamento annullato dopo la chiusura della cassa, con i contanti restituiti, resta tra le entrate del suo giorno **solo per la parte in contanti** (decisione del 30/11/2026), e l'uscita di restituzione lo compensa nel giorno dell'annullo: per lui `annullatoDopo` è `true`, `importo` e `metodi` sono ridotti alla sola parte in contanti (la parte su carta o bancomat è stornata sul POS e non conta), `importoOriginale` è l'importo pagato davvero (per gli altri pagamenti è `null`, e `annullatoDopo` è `false`). Totali per metodo, `totale` e `perMetodo` seguono la stessa regola: sul periodo che comprende il pagamento e l'annullo, entrate meno uscite fanno zero anche per metodo. Lo stesso vale per voci e attesi della cassa (anche in sessione riaperta e chiusura richiusa); le chiusure già fatte non cambiano |
| GET · POST · PUT · DELETE | `/api/pagamenti/metodi` · `/{id}` · `PUT /ordine` `{ids}` | metodi di pagamento; il riordino è una chiamata sola; l'eliminazione risponde 409 col motivo se c'è qualcosa di aperto o se è il borsellino; la modifica cambia anche il tipo (`daIncassare`, `contanti`) dal pagamento successivo, azzera `riscontro` per i metodi da incassare o nel cassetto e risponde 409 se una cassa è aperta e `contanti` cambia; il `detail` dei 409 dei metodi arriva su due righe separate da `\n` («Non si può cambiare adesso: c'è una cassa aperta.» / «Chiudi la cassa: poi potrai spostare «Nome» da o verso «Nel cassetto».») (modifica: IMPOSTAZIONI) |
| GET · PUT · POST · DELETE | `/api/ricevute/impostazioni` · `/serie` · `/serie/{id}` · `PUT /serie/ordine` `{ids}` | impostazioni e serie delle ricevute (modifica: IMPOSTAZIONI); il riordino è una chiamata sola e risponde con l'array delle serie; ogni serie ha `richiesta` (ultima serie `RICEVUTA` accesa: non si spegne né si elimina), e per chi ha IMPOSTAZIONI `eliminabile` e `motivoBlocco`; una serie si elimina solo se non ha mai emesso ricevute: 409 su due righe («Non si può eliminare: la serie «X» ha emesso N ricevute.» / «Puoi spegnerla: …»); 409 anche per l'ultima serie `RICEVUTA` accesa (eliminare o spegnere) |
| POST | `/api/ricevute/{id}/annulla` `{motivoId, testo, rifai}` | PAGAMENTI_ANNULLA (ADR 0031): `motivoId` è una voce di `GET /api/annullamenti/motivi?ambito=RICEVUTA`, `testo` solo con «Altro» (al massimo 300 caratteri); senza `motivoId` 400 su due righe (il vecchio `{motivo}` non vale più). Il numero resta usato. Con `rifai: true` ne fa una nuova per le stesse righe. Risponde con l'array delle ricevute interessate. Le ricevute portano `annullatoDa` (nome), `motivoVoce`, `motivoTesto`, `annulloAutomatico` (annullata a catena col suo pagamento). Il PDF di una ricevuta annullata stampa «ANNULLATA» e la sola voce del motivo, mai il testo libero |
| GET | `/api/annullamenti/motivi?ambito=` | chi può annullare in quell'ambito (`PAGAMENTO`, `ADDEBITO`, `RICEVUTA`: PAGAMENTI_ANNULLA; `ABBONAMENTO`, `TESSERAMENTO`, `CERTIFICATO`: CLIENTI; se no 403): le voci attive nell'ordine voluto, `[{id, testo, conTesto}]`. `conTesto` = la voce «Altro», che chiede di scrivere il motivo (mai per `CERTIFICATO`) |
| GET · POST · PUT · DELETE | `/api/impostazioni/motivi-annullamento` · `/{id}` · `PUT /ordine` `{ids}` | le voci dei motivi (IMPOSTAZIONI): `{id, testo, ambiti[], conTesto, diSistema, ordine, attivo, eliminabile, motivoBlocco}`; corpo di creazione e modifica `{testo, ambiti, conTesto, attivo}` (in modifica i campi mancanti restano com'erano); il riordino risponde con l'elenco. Una voce si elimina sempre (gli annulli passati tengono la copia del testo, ADR 0030), tranne «Altro» di pagamento, addebito e ricevuta (`diSistema`: si rinomina soltanto): per quella 409 su due righe con `motivoBlocco` già pronto (per il resto si può spegnere o eliminare anche l'ultima voce di un ambito: per pagamento, addebito e ricevuta resta sempre acceso «Altro»; per gli ambiti facoltativi senza voci accese il foglio non chiede il motivo). `conTesto` non è ammesso con l'ambito `CERTIFICATO` |
| GET · PUT | `/api/impostazioni/annullamenti` `{limitePagamenti}` | il limite di tempo per annullare un pagamento (IMPOSTAZIONI): `SEMPRE` (di partenza), `GIORNATA` (stesso giorno, Europe/Rome) o `CHIUSURA_CASSA` (finché la cassa non è chiusa); per gli addebiti non pagati `CHIUSURA_CASSA` vale «in giornata»; ricevute, certificati, tesseramenti e abbonamenti non hanno limite |
| GET | `/api/annullamenti?dal=&al=&operatore=&tipo=` | l'elenco «Annullamenti» (permesso ANNULLAMENTI_ELENCO, «Vedere gli annullamenti»; 403 senza; non si registra come consultazione). Giorni compresi, Europe/Rome, di partenza oggi; al massimo 366 giorni (400 su due righe se `al` precede `dal` o il periodo è più lungo). `operatore` = id della persona che ha annullato; `tipo` = `PAGAMENTO`, `ADDEBITO`, `RICEVUTA`, `ABBONAMENTO`, `TESSERAMENTO`, `CERTIFICATO`, `SOSPENSIONE` (il tipo della riga: le ricevute annullate col loro pagamento stanno dentro la riga del pagamento). Risposta `{dal, al, righe[], operatori[{id, nome}]}` (gli operatori sono chi ha annullato nel periodo, senza guardare i filtri). Riga: `{id, quando, tipo, descrizione, importo, personaId, persona, daId, da, motivoVoce, motivoTesto, automatico, restituito, collegateTesto, collegate[]}`, dal più recente. `collegate` sono gli annulli a catena che la riga ha causato (ricevute di un pagamento, addebiti di un abbonamento o tesseramento; stessa forma, senza `collegate`) e `collegateTesto` li riassume («con 2 ricevute»). `restituito`: contanti restituiti dalla cassa di oggi, se il pagamento stava già in una chiusura. Un annullo a catena la cui causa non è un annullamento (il recesso chiude, non annulla) o è di un altro periodo è una riga a sé, con `automatico: true`. Abbonamenti, tesseramenti, certificati e sospensioni (e quello che hanno causato) si vedono solo a chi ha anche CLIENTI; il certificato non ha mai `motivoTesto` |
| GET | `/api/annullamenti.csv?dal=&al=&operatore=&tipo=` | le stesse righe e gli stessi filtri in CSV per il foglio di calcolo (separatore `;`, virgola decimale, BOM UTF-8; nome del file `<prefisso>-incassi-annullamenti-AAAA-MM-GG[_AAAA-MM-GG].csv`, es. `leone-incassi-annullamenti-2026-11-01_2026-11-15.csv`, ADR 0034): `Quando;Operatore;Cosa;Descrizione;Persona;Importo €;Motivo;Testo del motivo;A catena;Contanti restituiti €`, una riga per riga dell'elenco (gli annulli a catena nella colonna «A catena»). Stesso permesso e stessa visibilità |
| GET · PUT · POST · DELETE | `/api/cassa` · `/impostazioni` · `/casse` · `/casse/{id}` · `PUT /casse/ordine` `{ids}` | la cassa e le casse (modifica: IMPOSTAZIONI); il riordino risponde con l'array delle casse; ogni cassa ha, per chi ha IMPOSTAZIONI, `eliminabile`, `motivoBlocco` e `sessioni` (chiusure nello storico); `DELETE /casse/{id}` → 204: una cassa si elimina anche con sessioni passate (le chiuse tengono il nome in `cassa_nome`; conti identici), si ferma solo per la principale, se è aperta o (una cassa per postazione) se ha pagamenti o uscite non annullati non ancora in una chiusura: 409 su due righe. Per una cassa eliminata `cassa` è il nome copiato e `cassaId` il vecchio id; `POST /sessioni/{id}/riapri` → 409, apri/movimenti/confronta/chiudi → 404. Contanti annullati dopo la chiusura (ADR 0031): i contanti escono dalla cassa di oggi come uscita di restituzione (`pagamentoId` = il pagamento annullato, «Contanti restituiti · pagamento del 12/11 annullato»; nessuna uscita se il pagamento era ancora nella sessione aperta, né per carte, bancomat e borsellino); la chiusura già fatta non cambia mai: il suo elenco mostra anche i pagamenti annullati dopo, con `annullatoDopo: true`, così elenco e totali combaciano; un pagamento misto annullato con restituzione, nella sessione aperta, riaperta o richiusa, conta solo per la parte in contanti (la carta o il bancomat sono stornati sul POS); `POST /sessioni/{id}/riapri` non tocca le restituzioni: il pagamento annullato resta tra le entrate della sessione riaperta e l'uscita resta dov'è (anche in un'altra cassa) |
| POST | `/api/cassa/casse/{id}/movimenti` | PAGAMENTI. `{tipo: VERSAMENTO\|SPESA\|AGGIUNTA, importo, descrizione?, forza?}` → la sessione. Un versamento o una spesa che supera i contanti attesi in quel momento, senza `forza: true`, risponde 409 `{avviso: true, codice: "CASSA_OLTRE_ATTESI", detail}` (due righe) e non salva nulla, nemmeno la sessione che si sarebbe aperta da sola; con la conta alla cieca accesa l'avviso non c'è mai (si registra subito, la differenza emerge alla chiusura). Con `forza: true` si registra come prima; un'aggiunta non avvisa mai (ADR 0035) |
| GET | `/api/borsellino/persone/{id}` | saldi (euro e crediti), movimenti, a chi si può trasferire |
| POST | `/api/borsellino/persone/{id}/ricariche` · `/trasferimenti` | ricarica dei crediti (pagata subito); euro a un familiare (BORSELLINO) |
| POST | `/api/borsellino/persone/{id}/restituzioni` · `/correzioni` | credito restituito in denaro; correzioni a mano (BORSELLINO_RIMBORSI) |
| GET · PUT | `/api/borsellino/regole` | regole del borsellino e del braccialetto (modifica: IMPOSTAZIONI) |
| PUT · POST | `/api/accessi/braccialetti/{id}/stato` · `/riconsegna` `{cauzione, crediti, metodoId}` | smarrito (crediti persi secondo la regola); riconsegna con cauzione e crediti |
| GET · POST · PUT · DELETE | `/api/servizi` · `/{id}` · `/ordine` | servizi a crediti: elenco nell'ordine voluto, ordine (`{"ids": [...]}`), eliminazione (sempre, risponde 200 `{utilizzi, macchine}` di quel momento; gli utilizzi tengono il nome, le macchine restano senza servizio); modifica: IMPOSTAZIONI |
| GET · POST · PUT · DELETE | `/api/dispositivi` · `/{id}` · `/api/dispositivi/{id}/chiave` | dispositivi (macchine e lettori) e chiavi; eliminazione sempre (200 `{utilizzi}` di quel momento; gli utilizzi tengono il nome); il tipo non si cambia (modifica: IMPOSTAZIONI) |
| POST · GET | `/api/dispositivi/{id}/prova` · `/api/utilizzi?personaId=&dispositivoId=` | simulatore; utilizzi |
| POST · GET | `/api/macchine/{id}/utilizzi` · `/api/macchine/{id}/saldo?codice=` | le macchine, con la chiave (vedi «Macchine di phon e docce») |
| GET · POST · PUT · DELETE | `/api/ruoli` · `/{codice}` · `/{codice}/assegnazioni` · `/api/assegnazioni/{id}` | ruoli e permessi (permesso RUOLI); ogni ruolo ha `eliminabile`, `motivoBlocco` (solo i 4 di sistema non si eliminano) ed `eliminazionePesante` (ha persone) |
| GET | `/api/ruoli/{codice}/eliminazione?sostituto=CODICE` | conseguenze dell'eliminazione (`pesante`, `bloccata`, `motivoBlocco`, `persone`, `giaSostituto`, `senzaRuoli`, `assegnazioniPassate`, `conseguenze[]`); sostituto facoltativo (RUOLI) |
| DELETE | `/api/ruoli/{codice}?sostituto=CODICE&pesante=true` | elimina il ruolo in una transazione: chi lo ha passa al sostituto (se non lo ha già nello stesso impianto) o resta senza; le assegnazioni passate tengono `ruolo_nome`; con persone serve `pesante=true` (409 se no); 409 per i ruoli di sistema e se chi elimina perderebbe RUOLI (RUOLI) |
| POST · GET | `/api/clienti` · `/{id}` | segreteria: nuovo cliente; scheda (registra la consultazione) |
| POST | `/api/clienti/{id}/certificati` · `/tesseramenti` · `/abbonamenti` · `/abbonamenti/{id}/termina` | segreteria |
| POST | `/api/clienti/{cosa}/{id}/annulla` `{motivoId?, testo?}` | `cosa` = `certificati`, `tesseramenti` o `abbonamenti` (CLIENTI, ADR 0031). Il corpo è facoltativo: senza, annulla comunque (con l'autore); un secondo annullo non cambia niente. `motivoId` è una voce di `GET /api/annullamenti/motivi?ambito=CERTIFICATO\|TESSERAMENTO\|ABBONAMENTO`; `testo` solo con «Altro»; **per i certificati un `testo` dà 400** (potrebbe contenere dati sulla salute). Annullare un tesseramento o un abbonamento annulla i suoi addebiti non pagati (automatici); con pagamenti registrati → 409 su due righe. Nella scheda (`GET /api/clienti/{id}`) le righe annullate stanno in `annullati`, dal più recente: `{tipo, id, dettaglio, corso, ingressi, dal, al, annullatoIl, annullatoDa, motivoVoce, motivoTesto}`; per gli abbonamenti `dettaglio` è `CORSO` o `CARNET`, `corso` è il nome del corso (se c'è: anche un carnet può essere legato a un corso) e `ingressi` gli ingressi del carnet; per certificati (`dettaglio` = tipo) e tesseramenti (`dettaglio` = stagione) `corso` e `ingressi` sono `null` |
| POST · DELETE | `/api/clienti/certificati/{id}/non-valido` `{dal, perche}` | CLIENTI: il medico ha sospeso o revocato il certificato (`perche`: `SOSPESO` o `REVOCATO`, nessun testo) da `dal`: non è un annullamento, il certificato resta nello storico, vale fino al giorno prima e **non torna valido** (serve un certificato nuovo); tornello, scadenze e promemoria lo contano come scaduto. `DELETE` toglie lo stato segnato per errore. 400 se manca la data o la causa o se `dal` è prima del rilascio; 409 se il certificato è annullato o ha già lo stato. Nella scheda i certificati portano `nonValidoDal`, `nonValidoPerche`, `annullatoDa`, `motivoVoce`; tesseramenti e abbonamenti `annullatoDa`, `motivoVoce`, `motivoTesto` (`nonValidoDal` anche nel tornello) |
| GET | `/api/foglio-ore/mio?mese=` | il proprio foglio ore (.xlsx) |
| GET | `/api/foglio-ore/persone/{id}?mese=` · `/api/foglio-ore/tutti?mese=` · `/api/foglio-ore/voci` | coordinatori (.xlsx, .zip, colonne del modello); `/tutti` si scarica come `<prefisso>-ore-AAAA-MM.zip` (es. `leone-ore-2026-11.zip`), i `.xlsx` dentro e quelli di `/mio` e `/persone/{id}` tengono il nome del modello. Il prefisso è la prima parola del nome della società, minuscola e senza accenti (`gestionale` se manca; ADR 0034) |

Le richieste che modificano dati devono rimandare il token CSRF nell'intestazione `X-XSRF-TOKEN`.
Gli errori seguono il formato «problem details» (RFC 9457): 400 dati non validi, 403 permessi,
404 non trovato, 409 conflitto (es. turni sovrapposti).

## Macchine di phon e docce (API)

Le macchine (e i lettori del saldo) non entrano con utente e password: ognuna ha un **id** e una **chiave**, che si
vedono in «Impostazioni → Phon, docce e lettori» quando si crea il dispositivo (la chiave una volta sola). La chiave va
nell'intestazione `X-Chiave-Dispositivo`. Nei dati demo le chiavi sono note, per provare:

| Dispositivo | Id | Chiave demo |
|---|---|---|
| Phon spogliatoio maschile | `00000000-0000-0000-0000-000000000a11` | `demo-phon-m` |
| Phon spogliatoio femminile | `…a12` | `demo-phon-f` |
| Phon spogliatoio piccoli | `…a13` | `demo-phon-p` |
| Docce spogliatoio maschile | `…a14` | `demo-docce-m` |
| Docce spogliatoio femminile | `…a15` | `demo-docce-f` |
| Saldo all'ingresso | `…a16` | `demo-saldo` |

```powershell
# un braccialetto sul phon n° 4: risponde se può partire e scala un credito
curl.exe -X POST http://localhost:8080/api/macchine/00000000-0000-0000-0000-000000000a11/utilizzi `
  -H "X-Chiave-Dispositivo: demo-phon-m" -H "Content-Type: application/json" -d '{\"codice\":\"0C7A5CAE\",\"postazione\":\"4\"}'
# solo il saldo (lettore all'ingresso, o il display prima di scegliere)
curl.exe "http://localhost:8080/api/macchine/00000000-0000-0000-0000-000000000a16/saldo?codice=0C7A5CAE" -H "X-Chiave-Dispositivo: demo-saldo"
```

Risposta: `{"via": true, "esito": "OK", "messaggio": "Phon · restano 36 crediti", "nome": "Leonardo", "crediti": 36,
"creditiUsati": 1, "minuti": 5}`. Esiti: `OK`, `GRATIS` (usi gratuiti del giorno), `CREDITI_FINITI`, `SCONOSCIUTO`,
`NON_ATTIVO` (braccialetto smarrito, disattivato o riconsegnato), `SERVIZIO_SPENTO` (macchina o servizio spenti, o macchina
senza servizio: «Macchina non configurata»); `via` dice se accendere il phon o aprire la doccia. Una macchina **spenta**, di qualunque tipo, risponde anche al solo saldo (`GET …/saldo`, simulatore) con `SERVIZIO_SPENTO`
e senza nome, crediti né euro: «Lettore non disponibile» per il lettore del saldo, «Servizio non disponibile» per le altre; una
macchina senza servizio risponde «Macchina non configurata», pure senza dati. Una macchina e un servizio si
eliminano sempre (ADR 0030): gli utilizzi restano nello storico con il nome di allora, e le macchine di un servizio eliminato
restano senza servizio finché non se ne sceglie un altro. Chiave sbagliata: 401. Sul display solo il nome di battesimo, mai il cognome. Il saldo mostra gli importi a due decimali («Crediti: 25 · credito 12,00 €»).

## Posta (promemoria)

Il server di posta si configura con le variabili standard di Spring: `SPRING_MAIL_HOST`, `SPRING_MAIL_PORT`,
`SPRING_MAIL_USERNAME`, `SPRING_MAIL_PASSWORD`, `SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE=true`; il mittente con
`GESTIONALE_POSTA_MITTENTE`, l'orario del giro con `GESTIONALE_PROMEMORIA_CRON` (di base `0 0 9 * * *`, «-» per
spegnerlo). Senza `SPRING_MAIL_HOST` le email si registrano come «non partite».
