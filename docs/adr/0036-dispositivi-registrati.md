# 0036 · Dispositivi registrati e scheda essenziale (Livello 2)

**Contesto.** L'ADR 0003 divide i dati dei clienti (in gran parte minori) in tre livelli: (1) esito al tornello da
qualsiasi telefono dello staff, (2) scheda essenziale da un dispositivo registrato della società, (3) scheda completa
per segreteria e admin, con registro di ogni consultazione. Finora esistevano i livelli 1 e 3, ma mancavano i
dispositivi registrati della società e la vista essenziale di livello 2. Inoltre alcune società vogliono poter
richiedere un dispositivo registrato anche per la scheda completa, mentre altre preferiscono lasciare libera la
segreteria.

**Decisione.**

- **Tabella e modulo.** Nel modulo `identita` nascono `dispositivo_registrato` (distinta da `dispositivo` del modulo
  `servizi`, che riguarda phon e docce) e `impostazioni_sicurezza` (una riga). La facciata pubblica `identita.Dispositivi`
  espone alle altre parti dell'app lo stato del dispositivo corrente e le impostazioni, senza mai far leggere le tabelle
  di `identita` da fuori.
- **Riconoscimento e revoca immediata.** Quando l'admin crea un dispositivo (nome, postazione, impianto facoltativo), il
  server genera un codice breve monouso (es. `K7M4-P9X2`, valido per il tempo configurato per completare l'abbinamento,
  di base 1 ora, da 1 a 24 ore) e ne salva solo l'hash SHA-256. Sul dispositivo della società, un utente autenticato
  inserisce il codice (o apre il QR): il server genera un token casuale a 256 bit, salva solo il suo hash, porta il
  dispositivo in stato `ATTIVO` e imposta il cookie `HttpOnly` `LEONE_DISPOSITIVO` (`SameSite=Lax`, `Path=/api`, durata
  1 anno, indipendente dalla sessione dell'utente così sopravvive al cambio account; una volta abbinato resta attivo
  fino a revoca). Un filtro di sicurezza (`DispositivoFilter`) risolve il cookie a ogni richiesta dal database: revocare
  un dispositivo (`stato = REVOCATO`, `token_hash = null`) ha effetto alla richiesta immediatamente successiva.
- **Eliminazione con copia nello storico (ADR 0030).** Un dispositivo si può revocare oppure eliminare sempre; la tabella
  `consultazione_scheda` (modulo `clienti`) conserva `dispositivo_id` (riferimento semplice UUID, senza chiave esterna
  tra moduli), la copia `dispositivo_nome` presa al momento della consultazione e `livello` (`ESSENZIALE` o `COMPLETA`).
- **Livello 2 — Scheda essenziale in sola lettura.** Un nuovo permesso `CLIENTI_ESSENZIALE` («Scheda essenziale al
  banco», di partenza dato a `STAFF`, `COORDINATORE`, `SEGRETERIA` e `ADMIN`) permette di aprire `GET /api/clienti/{id}/essenziale`
  solo quando la richiesta arriva da un dispositivo registrato `ATTIVO` (compatibile con l'impianto del dispositivo, se
  limitato a uno). La scheda essenziale espone solo i dati strettamente necessari al banco/atrio: nome, cognome, data di
  nascita, età, flag minorenne, stato sintetico del certificato (senza note mediche), stato del tesseramento, abbonamenti
  attivi e residui dei carnet, turni frequentati e contatti di emergenza dei tutori (nome, relazione, telefono, delegato
  al ritiro). Niente pagamenti, addebiti, borsellino, consensi o modifiche. Ogni apertura si registra in
  `consultazione_scheda` con `livello = ESSENZIALE`.
- **Vincolo facoltativo sulla scheda completa (principio «libertà per chi lo usa»).** L'impostazione
  `richiedi_dispositivo_scheda_completa` è **spenta di base**. Quando la società la accende, `GET /api/clienti/{id}`
  (e le azioni di modifica della scheda) richiedono un dispositivo registrato `ATTIVO`; gli utenti `ADMIN` o con permesso
  `DISPOSITIVI` restano sempre esenti, così nessuno può chiudersi fuori.
- **Permesso di gestione.** Un nuovo permesso `DISPOSITIVI` («Dispositivi registrati», gruppo «Sistema», di partenza
  solo ad `ADMIN`) abilita la pagina **Impostazioni › Sistema › Dispositivi registrati**, la creazione/revoca/eliminazione
  dei dispositivi, la modifica delle impostazioni di sicurezza e la consultazione del registro accessi alle schede.
- **Fasi consegnabili.** Fase 1 (questo lavoro): registrazione/revoca con codice/QR, cookie `HttpOnly`, scheda essenziale
  Livello 2, vincolo facoltativo sulla scheda completa, registro consultazioni. Fase 2 (successiva): cambio operatore
  rapido con PIN a 4–6 cifre sui dispositivi condivisi (ADR 0003).

**Conseguenze.**
- Le API usano `/api/dispositivi-registrati` (zero collisioni con `/api/dispositivi` di phon e docce).
- `GET /api/me` include `dispositivo` (se il browser è un dispositivo registrato attivo) e
  `richiediDispositivoSchedaCompleta`, così il frontend mostra lo stato del dispositivo senza chiamate aggiuntive.
- Il rate-limit sui tentativi di abbinamento con codice vale **per singolo account autenticato** (non per IP condiviso in
  NAT): dopo 5 tentativi falliti in una finestra scorrevole di 10 minuti risponde `429` fino alla scadenza della finestra;
  un abbinamento riuscito azzera il contatore dei tentativi dell'account.
- `POST /api/dispositivi-registrati/scollega-questo` rimuove solo il cookie `LEONE_DISPOSITIVO` dal browser corrente (senza
  revocare il record lato server, operazione riservata a chi ha `DISPOSITIVI`).
- Su `POST /api/dispositivi-registrati/{id}/revoca` la validazione del `motivo` (max 250 caratteri → `400`) viene sempre
  eseguita prima del controllo idempotente su dispositivi già `REVOCATO`.
- Compatibile con la futura app delle famiglie (gli account famiglia non possono né abbinare dispositivi né aprire
  schede essenziali).
