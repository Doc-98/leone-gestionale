# 0032 · Telefono e tablet: barra in basso personalizzabile e contenuto a tutta larghezza

**Stato:** accettata e applicata (02/12/2026, PR #46, #47, #48). Decisioni dell'utente del blocco 8 (telefono, tablet,
tastiera), dopo il controllo di coerenza sulla `main` 742672a.

## Contesto

L'ADR 0028 rimandava la barra in basso del telefono al blocco 8 e, fino ad allora, faceva comportare il tablet come il
telefono. Il controllo di coerenza ha trovato:

- **Barra in basso.** Quattro voci fisse senza icona, uguali per admin, segreteria e coordinatore (Turni · Piano ·
  Tornello · Clienti); «Altro» con 14 voci per l'admin. «Richieste» è il nome breve sia delle richieste personali sia di
  quelle della Gestione.
- **Menu «Altro».** Non è un menu da tastiera: il fuoco resta sul pulsante, Tab finisce su `body`, Esc e il tocco
  fuori non lo chiudono. Ombra e taglia del numerino sono scritte a mano.
- **Tablet.** Sotto i 1024 px il contenuto è largo al massimo 640 px (`App.svelte`, `Foglio`): a 834 px restano circa
  100 px vuoti per lato. La Pianificazione a 834 px è la lista del giorno del telefono, senza le viste Per persona e
  Pianta né «Genera un mese».
- **Account.** «Cambia password» ha tre nomi; l'avatar è disegnato in due modi (34 px a mano e `Avatar.svelte`). Le
  impostazioni e la Panoramica sotto i 1024 px non hanno la riga dell'avatar e tornano all'elenco con un link a testo.
- **Barra laterale.** A 1194×834 la voce attiva può restare sotto il bordo, fuori vista.
- **Tastiera.** Il `Foglio` dichiara `aria-modal` ma non trattiene il fuoco. Non c'è un modo per saltare la barra (18
  Tab prima del contenuto) e al cambio di pagina il fuoco resta sulla voce.

## Decisione

- **Due soglie.** Da **1024 px** barra laterale, come oggi (`schermo.larga`). Sotto i 1024 px la barra sta in basso,
  per telefono e tablet. Da **768 px** (`schermo.media`) le pagine che ne hanno bisogno usano la forma del computer
  dentro la barra in basso: Pianificazione, Settimana tipo e Richieste della Gestione (`disposizioneGriglia`: lato,
  foglio o lista).
- **Contenuto a tutta larghezza sotto i 1024 px.** Via il limite di 640 px della pagina; margine laterale di 16 px, 20
  da 640 px. Le pagine non larghe tengono una colonna di 760 px, come sul computer.
- **Barra in basso: quattro voci con icona e nome, più «Altro».** Le voci si scelgono da «Altro» › «Personalizza la
  barra», tra quelle che l'account può vedere, «Il mio account» compreso: esattamente quattro, nell'ordine di scelta,
  con «Ripristina» per tornare alle predefinite. Impostazioni non si sceglie: resta sempre in «Altro».
- **Voci predefinite.**

  | Profilo | Voci |
  |---|---|
  | Segreteria | Tornello · Clienti · Incassi · Piano |
  | Coordinatore | Pianificazione · Da gestire · Turni · Piano |
  | Staff | Turni · Richieste · Ore · Piano |
  | Chi insegna (staff con corsi) | Turni · I miei corsi · Piano · Richieste |
  | Admin | Clienti · Incassi · Pianificazione · Da gestire |

  Il profilo si decide così (`ruoloBarra` in `lib/barraBasso.ts`). I ruoli di sistema si riconoscono dal codice esatto
  (ADMIN, COORDINATORE, SEGRETERIA, STAFF). Per i ruoli creati dalla società decidono i permessi, in quest'ordine:
  account o ruoli → admin; pianificazione o approvazioni → coordinatore; clienti o pagamenti → segreteria; altrimenti
  staff. Uno staff che insegna in un corso con livelli ha le voci di chi insegna. Nessuna impostazione della società:
  ogni persona cambia la barra per sé.

  Una voce che l'account non può vedere si salta e il posto va alla voce successiva permessa. La barra nasconde, non
  protegge: i permessi restano nel backend.
- **Nomi brevi solo nella barra in basso**: «Da gestire» (Richieste della Gestione), «Account», «Miei corsi»,
  «Settimana», «Pianifica», «Livelli». Le richieste personali restano «Richieste»; la barra laterale tiene i nomi interi.
- **La scelta si salva sul dispositivo, per account** (`lib/preferenze.ts`), come il tema. Niente backend: è una
  comodità del singolo dispositivo e non contiene dati personali. Su un altro dispositivo si riparte dalle predefinite.
- **Menu «Altro» come foglio dal basso**, come il «⋯» sul telefono: fuoco alla prima voce, frecce, Esc e tocco fuori
  chiudono, il fuoco torna al pulsante.
- **Pagina «Il mio account»**: Cambia password, Aspetto (tema) ed Esci. Si apre dall'avatar (telefono, tablet e
  computer; l'avatar della testata non apre più «Altro») e può stare nella barra in basso. Un solo nome, «Cambia
  password», che sul computer è anche un link diretto (`#/mio-account/password`). Aspetto resta anche in Impostazioni ›
  Sistema. Sul computer il riquadro dell'account
  in fondo alla barra laterale (avatar e nome) porta a questa pagina.
- **Un solo avatar**, `Avatar.svelte`, in tutte le testate e nella barra laterale.
- **Testata a tre righe anche per le impostazioni e la Panoramica** sotto i 1024 px: riga dell'avatar, titolo con il
  ritorno «Torna alle impostazioni» come pulsante-icona `indietro` con cornice, fumetto accanto al titolo.
- **Barra laterale:** la voce attiva si porta in vista all'avvio e a ogni cambio di pagina.
- **Pianificazione da 768 px:** griglia per postazione e le tre viste come al computer, «Genera un mese» nel «⋯»;
  il pannello del turno si apre come foglio (anche dal link diretto); «Da sistemare» e «Ore della settimana» scendono
  sotto la griglia. Lo stesso per Settimana tipo e Richieste della Gestione. Sotto i 768 px la lista del giorno.
- **Tastiera.**
  - Il `Foglio` trattiene il fuoco (Tab e Maiusc+Tab girano dentro, `giraTab` in `lib/fuoco.ts`, come
    `EliminazionePesante`), senza dare il fuoco al primo campo: all'apertura resta sul pannello, che si annuncia col
    titolo. Menu e fumetti portati nel `body` restano liberi; un dialogo dentro il foglio ha il suo giro.
  - Un link «Salta al contenuto», primo elemento della pagina, visibile solo quando ha il fuoco.
  - Al cambio di pagina il fuoco va al titolo della pagina (`h1` con `tabindex="-1"`), così lo screen reader annuncia
    dove si è arrivati; solo se il fuoco era su `body`, su un link o nella barra, mai dentro un dialogo.

## Alternative scartate

- **Barra laterale a icone sul tablet.** Una terza forma di navigazione da disegnare, provare e spiegare; il tablet si
  usa in mano come il telefono, e la barra in basso personalizzabile copre già le voci di tutti i giorni.
- **Tenere la lista del giorno nella Pianificazione sul tablet.** A 768 px la griglia per postazione ci sta; la lista
  toglieva al coordinatore due viste e «Genera un mese» proprio sul dispositivo che usa in giro per l'impianto.
- **Solo il menu dell'avatar per l'account.** Tre voci in un menu a comparsa non bastano per Aspetto (una scelta con
  tre opzioni) e Cambia password (un modulo); una pagina si apre da più punti, anche dalla barra in basso.

## Conseguenze

- L'ADR 0028 resta la storia della decisione: «fino ad allora il tablet si comporta come il telefono» ora significa
  barra in basso con il contenuto a tutta larghezza, e «Cambia password» ed «Esci» stanno in «Il mio account».
- Il design system riscrive Barra in basso, Barra di pagina, Layout, Foglio, «Altro» e barra laterale; la voce
  «Tablet» esce da «Ancora da decidere».
- Le pagine larghe vanno provate a 768, 834 e 1023 px oltre alle tre misure fisse; la griglia della Pianificazione deve
  stare a 1024 px senza scorrere.
- Cambiando dispositivo la barra torna alle predefinite. Se servisse la stessa barra ovunque, la preferenza passerà al
  backend con un ADR.
- Le voci predefinite sono scritte nel codice (`lib/barraBasso.ts`) per i ruoli di sistema e per chi insegna; ogni
  persona le cambia per sé; i ruoli creati dalla società prendono il profilo dai permessi.
- Fatti nei lotti: A navigazione (`App.svelte`, `lib/barraBasso.ts`, «Il mio account», testata, barra laterale, «Salta al
  contenuto», fuoco al titolo); B `Foglio` e `lib/fuoco.ts`, Tornello, Vetrina; C Pianificazione e `schermo.media`.
