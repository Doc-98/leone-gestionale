# Leone Gestionale – architettura

Stato: 8 novembre 2026 · fasi 1 (turni dello staff) e 2 (piano vasca) completate, con versione PC e programma per Windows. Fase 3 in corso: tornello e banco, scheda cliente completa, scadenze e promemoria, liste d'attesa, telefono come lettore (ADR 0009–0017, 0021); dei pagamenti (ADR 0018) ci sono impostazioni, listino e regole, addebiti e incassi, borsellino, braccialetto, phon e docce (anche con i crediti sul braccialetto, ADR 0025) chi non paga, ricevute e cassa; mancano i rinnovi.

## Obiettivo

Un gestionale per la società sportiva, pensato per essere **proposto alla società**: si parte dalla
piscina, ma la struttura accoglie altri sport senza riscritture.

Primi ambiti:

1. **Turni dello staff** – gli admin creano gli orari nell'app (non più un Excel), lo staff vede i suoi
   turni e chiede cambi, sostituzioni e scambi; a fine mese ore e compensi sono già calcolati.
2. **Piano vasca** – corsi, lezioni ed eventi (gare, lezioni private, lezioni di prova, chiusure) per
   giorno e per settimana, visibile anche allo staff.
3. **Clienti e accessi** – scheda cliente, iscrizioni, pagamenti, certificato medico; al tornello si legge
   il bracciale NFC dal telefono e si vede subito perché l'accesso è negato.

ClockWork (l'app personale per il foglio ore) resta un progetto separato e invariato.

## Principi

- **Si parte da zero**, non si riusano pezzi del sistema attuale. Il vecchio gestionale serve però da
  mappa: cosa salva per ogni persona, corso, pagamento, e in che forma è registrato il bracciale.
- **Dati personali di minori**: minimizzazione (ognuno vede solo ciò che gli serve), registro delle
  consultazioni, server in UE, nessun dato reale nello sviluppo (solo dati finti realistici).
- **Lo storico non si perde**: le cose che durano si chiudono con una data di fine; una cosa di cui lo storico conserva una copia presa alla registrazione (come un metodo di pagamento) si può eliminare (ADR 0028).
- **Orari nel fuso Europe/Rome**: date e ore "da calendario" (giorno + ora locale).
- **Lo sport è una dimensione, non un modulo**: ogni corso, spazio e mansione appartiene a un impianto
  e a una disciplina.
- **Per qualsiasi società sportiva**: prezzi, sconti, stagioni, quote e regole sono impostazioni modificabili
  dall'interno, non valori nel codice. I numeri della Leone XIII Sport servono solo come dati demo.
- **Libertà per chi lo usa**: ogni automatismo che limita (blocchi, applicazione automatica di regole, solleciti) è
  un'opzione che si accende o si spegne, con i suoi tempi impostabili, e/o un permesso che si dà o no a un ruolo.
- **Davanti a un bivio, tutte le strade**: quando le società possono lavorare in modi diversi (es. un pagamento unico
  per due fratelli o uno per ciascuno), il gestionale le prevede tutte e un'impostazione sceglie quale usare, compresa,
  se ha senso, «si sceglie ogni volta». Non si costruisce solo il modo della Leone.

## Architettura

```
 PC della società (Windows)                      Server (della società o UE)
┌──────────────────────────┐
│ Programma Tauri           │
│ · interfaccia Svelte      │   HTTPS + cookie   ┌───────────────────────────────┐
│ · lettore NFC, stampante  │ ─────────────────▶ │ Backend Spring Boot (Java 21) │
└──────────────────────────┘   API REST /api    │  moduli: identita · struttura │
 Telefono / tablet                               │  staff · pianovasca · clienti │
┌──────────────────────────┐ ─────────────────▶ │  accessi                      │
│ PWA (stessa interfaccia)  │                    └──────────────┬────────────────┘
│ · staff, atrio (Web NFC)  │
└──────────────────────────┘
                                                               │ JDBC
                                                       ┌───────▼────────┐
                                                       │ PostgreSQL     │
                                                       │ (schema Flyway)│
                                                       └────────────────┘
```

- **Backend**: Java 21, Spring Boot 4, Spring Security (sessioni lato server), Spring Data JPA,
  Flyway per lo schema, Spring Modulith per tenere separati i moduli, OpenAPI per documentare le API,
  test di integrazione su un Postgres vero (Testcontainers).
- **Frontend**: Svelte 5 + TypeScript + Vite, design system "Corsia" ripreso da ClockWork
  (`docs/design-system`, ADR 0019). Una sola
  interfaccia con due disposizioni: **desktop** (menu laterale, tabelle, pianificazione ampia) e
  **mobile** (schede in basso). Sul PC è impacchettata con **Tauri** in un programma Windows che accede
  a lettore NFC e stampante; sul telefono è una PWA. Vedi ADR 0006.
  I pezzi che ricorrono (stato vuoto, fumetto «i», menu «⋯», schede, barra di pagina con periodo e vista, elenco
  modificabile) sono **componenti comuni** in `src/components/`, che le pagine usano senza riscriverli. La logica
  sta in funzioni pure in `src/lib/` con i test Vitest; i comportamenti da tastiera dei componenti si provano con
  jsdom e `@testing-library/svelte`. La barra di pagina la disegna la pagina; ogni riordino si salva con una sola
  chiamata `PUT …/ordine`. Vedi ADR 0028. La barra di salvataggio delle impostazioni è un componente solo
  (`BarraSalva.svelte`, con `lib/salvataggio.ts`). I messaggi di blocco di un'eliminazione (409) arrivano con le righe
  separate da `\n` e `lib/blocco.ts` le mette in forma. Lo stesso vale per i messaggi di blocco di una scheda cliente:
  il `detail` di un 409 o 400 ha due righe separate da `\n`, ciascuna «Attacco: resto», e `MessaggioBlocco.svelte` le
  disegna. Un 409 può portare un campo facoltativo `codice` (`new Conflitto(messaggio, codice)`, per esempio
  `TURNO_PIENO`), proprietà del `ProblemDetail`: il frontend riconosce il caso senza leggere il testo
  (`eTurnoPieno` in `lib/api.ts`, che per un server più vecchio senza `codice` cerca «al completo» nel testo).
  I moduli della scheda cliente (pagamento, abbonamento, tutore, turno, braccialetto, consenso e gli altri con più di un
  campo) si aprono in un **foglio** (`Foglio.svelte`, con `ModuloFoglio.svelte` e il contesto `lib/foglio.ts`): un
  errore del salvataggio resta nel foglio, il «fatto» va nella card da cui si era aperto, e durante il salvataggio il
  foglio non si chiude. Le regole sono nel design system, «Foglio» e «Modulo nel foglio».
- **Database**: PostgreSQL. Relazionale perché i dati sono fortemente collegati (bracciale → persona →
  iscrizioni → corso → lezioni → certificato → pagamenti) e servono vincoli e transazioni. Le parti
  meno strutturate (impostazioni, dettagli per disciplina) usano colonne JSONB.
- **Un'unica applicazione divisa in moduli** (monolite modulare): più semplice da sviluppare e
  pubblicare dei microservizi, con confini verificati automaticamente da un test (Spring Modulith).
  Un modulo non legge le tabelle di un altro: lo usa tramite le sue classi pubbliche o tramite id.

### Migrazioni e dati demo

Lo schema cambia solo con nuove migrazioni Flyway in `db/migration` (`V<n>__descrizione.sql`), mai riscrivendo quelle
pubblicate. I dati demo stanno in `db/demo` con versioni alte (`V1000` e oltre) e si applicano solo con il profilo
`demo`. In quel profilo `out-of-order` è acceso (`application.yml`): una migrazione dello schema aggiunta dopo i dati demo
si applica lo stesso, e su un database nuovo i dati demo girano dopo le migrazioni dello schema.

- **V40, importi nei testi salvati.** Prima della correzione di `Importi.testo` il server scriveva gli importi nei testi
  con `toString()`: «Ricarica di 1175.6 €», «Rimborso per recesso (50% di 120.00 €)». La V40 li riscrive nel formato di
  oggi («1.175,60 €», «120 €»: virgola decimale, punto delle migliaia, due decimali solo se non è tondo, spazio non
  divisibile prima di «€»). Tocca tre punti: le descrizioni dei movimenti del borsellino (`movimento_borsellino`,
  «Ricarica di …» anche «scritta sul braccialetto», e «Rimborso per recesso»), le descrizioni degli addebiti di recesso
  (`addebito.descrizione`) e il finale « (era X €)» delle note degli addebiti chiusi dopo un pagamento parziale
  (`addebito.note`; si riscrive solo il finale e la nota resta nei 300 caratteri). Le espressioni regolari sono
  ancorate ai modelli generati dal codice: il testo libero scritto dalle persone non si tocca. Si può rieseguire senza
  danni, perché i testi già corretti non corrispondono più ai modelli. Le **ricevute emesse non si toccano**: sono
  documenti già dati a chi ha pagato.
- **V41–V46, annullamenti con motivo (ADR 0031).** V41: `motivo_annullamento` (voci di partenza, «Altro» di sistema),
  `impostazioni_annullamenti` (una riga: `limite_pagamenti`) e i permessi nuovi; V42: motivo, copia della voce e
  `annullo_automatico` su `pagamento` e `addebito`, più `uscita.pagamento_id` per le restituzioni; V43: lo stesso su
  `ricevuta`; V44: chi ha annullato e il motivo su `abbonamento`, `tesseramento`, `certificato_medico` e `sospensione`,
  e lo stato «non più valido» del certificato (`non_valido_dal`, `_perche`, `_segnato_da`, `_segnato_il`); V45: chi ha
  tolto lo stato e quando; V46: indici parziali sulle date di annullo per l'elenco.
- **V1027–V1028, dati demo degli annullamenti.** Persone inventate dedicate, così gli altri scenari non cambiano. V1027:
  Irene Santoro, Gianni Moro e Livia Basso (addebiti annullati con voci diverse e un pagamento in contanti annullato).
  V1028: Lorenzo Ventura (certificato revocato) e Chiara Sartori (certificato annullato con la voce «Date sbagliate»).
  Elenco in `docs/scenari-demo.md`.
- **V1026, perché esiste anche lei.** I dati demo scrivono ancora nel formato vecchio (la V1018 inserisce «Ricarica di
  5.00 €»). Con `out-of-order` e su un database nuovo la V1018 gira dopo la V40 e rimetterebbe il formato inglese dopo la
  correzione. La V1026 ripete la stessa riscrittura sui dati demo; su un database già corretto non cambia niente.
- **Regola.** Una correzione ai dati salvati (`V<n>` in `db/migration`) si ripete come `V10xx` in `db/demo` quando i dati
  demo scrivono nel formato vecchio. Le migrazioni demo già pubblicate non si modificano.

### Moduli

| Modulo | Contenuto |
|---|---|
| `identita` | Persona, Account, ruoli e ambiti, dispositivi registrati, registro consultazioni, login |
| `struttura` | Sede, Impianto, Spazio (vasche, corsie, spogliatoi, atrio), Disciplina |
| `staff` | Mansioni, postazioni, modello settimanale, turni, richieste di cambio, tariffe, riepilogo mensile |
| `pianovasca` | Corsi, lezioni ricorrenti con eccezioni, eventi; livelli, esiti e percorsi dei corsi (ADR 0026, 0033) |
| `clienti` | Certificati, tesseramento annuale, abbonamenti (corso o carnet), scheda cliente con registro delle consultazioni; poi pagamenti e tutori |
| `campagne` | Campagne di iscrizione: periodi, riconferme, richieste nuove con codice di domanda, graduatoria a categorie, griglia di assegnazione, proposte con scadenza, scorrimento (ADR 0026) |
| `annullamenti` | Voci dei motivi d'annullamento (modificabili), limite di tempo per annullare un pagamento, elenco «Annullamenti» (ADR 0031) |
| `accessi` | Braccialetti, ban, golden pass, regole del tornello (controlli indipendenti), passaggi |
| `notifiche` | Invio delle email (SMTP) e registro di tutte le email |

**Chi usa cosa, tra moduli** (nessun modulo legge le tabelle di un altro). Per eliminare una cosa che altri moduli usano, il servizio chiede a loro attraverso un'interfaccia pubblica, e i moduli che la usano la implementano (ADR 0029):

| Interfaccia | Definita in | Implementata da | A cosa serve |
|---|---|---|---|
| `UsiStagione` | `societa` | `UsiStagioneListino` (`listino`: offerte e vendite), `UsiStagioneTesseramenti` (`clienti`), `UsiStagioneLivelli` (`pianovasca`) | `Societa.eliminaStagione` e `Societa.motivoBlocco` sanno cosa usa una stagione; l'ordine nel messaggio è dato da `@Order` |
| `VenditeOfferte` | `listino` | `VenditeAbbonamenti` (`clienti`), `VenditeAddebiti` (`pagamenti`) | `Listino.elimina` e il campo `eliminabile` sanno quante volte è stata venduta un'offerta; ogni vendita si conta una volta |
| `FonteAnnullamenti` | `annullamenti` | implementazioni in `pagamenti`, `ricevute` e `clienti` | l'elenco «Annullamenti» unisce le righe dei tre moduli senza leggere le loro tabelle (ADR 0031) |
| `ChiusureCassa` | `pagamenti` | `ChiusureDellaCassa` (`cassa`) | `pagamenti` chiede alla cassa se un movimento sta già in una chiusura, per il limite «fino alla chiusura della cassa» e per i contanti restituiti; blocca le casse coinvolte nell'annullo (ADR 0031) |

Il modulo `campagne` usa `pianovasca` (turni con posti, esiti, iscrivere, liste d'attesa), `clienti` (gruppi verificati, vendita dell'abbonamento, recesso), `listino`, `pagamenti`, `identita` (fratelli), `societa` (stagioni e periodi) e `notifiche` dalle loro classi pubbliche; nessun modulo dipende da `campagne`, che espone la classe pubblica `Campagne` per il futuro modulo `famiglie` (ADR 0026, 0027).

Il modulo `annullamenti` dipende da `identita` e `societa`; gli altri moduli usano la sua classe pubblica `MotiviAnnullamento` (`scelto(ambito, motivoId, testo)` controlla la scelta e dà la copia da salvare) e non leggono le sue tabelle.

Ogni implementazione è un componente del suo modulo, con la sua query. Anche `clienti` chiama `listino` (`Listino.prezziDelGruppo`, `Listino.eliminaPrezziDelGruppo`) quando un gruppo di clienti si elimina: la dipendenza va nella direzione che c'era già, `clienti` → `listino` → `societa`, senza cicli (lo controlla `ModuliTest`).

Le impostazioni dell'interfaccia sono divise per area (la società; prezzi e pagamenti; clienti e accessi; staff;
sistema), con una panoramica delle cose da sistemare, una ricerca condivisa in cima a ogni pagina e il salvataggio di
tutte le modifiche di una pagina da una barra in basso, `BarraSalva` (ADR 0024); i gruppi, le casse e le altre cose con
un'identità si salvano invece nel loro foglio.

## Permessi e accesso ai dati

Ruoli assegnati **con un ambito** (es. "coordinatore · Piscina"). I ruoli sono dati e si modificano dalla scheda
«Ruoli» di «Account e ruoli» (ruoli in lista, confronto a richiesta, ADR 0024); ognuno ha un insieme di **permessi** fissi (ADR 0010). Di partenza:

| Ruolo | Permessi |
|---|---|
| `ADMIN` | tutti, sempre (compresi ruoli e permessi, regole del tornello, promemoria email) |
| `COORDINATORE` | tutta la gestione: pianificazione, approvazioni, ore dello staff, mansioni e tariffe, piano vasca, iscrizioni, presenze, clienti, promemoria email, braccialetti e ban, golden pass |
| `SEGRETERIA` | come il coordinatore |
| `STAFF` | fa i turni |

Il permesso `PROMEMORIA` («Promemoria email», V38) è dato a ogni ruolo che ha `CLIENTI`: la pagina Promemoria si legge con uno dei due e si cambia solo con `PROMEMORIA` (ADR 0013). `RuoliService` espone `GET /api/ruoli/{codice}/eliminazione?sostituto=` e `DELETE /api/ruoli/{codice}?sostituto=&pesante=true` (ADR 0030).

Campagne (ADR 0026): `CAMPAGNE` («Campagne», gruppo Piscina, per impianto; di partenza a coordinatori e segreteria) crea, imposta, apre e chiude le campagne, cambia criteri e date, corregge categoria e ora di arrivo di una richiesta. Registrare richieste e risposte per conto della famiglia, assegnare i turni e inviare le proposte richiede `ISCRIZIONI`. La graduatoria con i nomi la vede solo chi ha uno dei due nell'impianto, e non esce dal gestionale.

Annullamenti (V41, ADR 0031): `ANNULLA_SENZA_LIMITE` («Annullare senza limite di tempo») va di partenza ai ruoli che hanno `RUOLI`; `ANNULLAMENTI_ELENCO` («Vedere gli annullamenti») ai ruoli che hanno `RUOLI` e al `COORDINATORE`. `PAGAMENTI_ANNULLA` ora copre anche le ricevute. Tutti nel gruppo «Clienti e accessi».

Per tutti, con qualsiasi ruolo: i propri turni e le richieste, il piano vasca, il tornello, lista e presenze dei
turni in cui si è istruttori.

Per i dati dei clienti, tre livelli:

| Livello | Dove | Cosa vede |
|---|---|---|
| 1 · Esito | telefono di qualsiasi dipendente, con il suo login | solo dopo aver letto un bracciale: semaforo, motivo pratico ("certificato scaduto", "quota da saldare"), nome di battesimo, cosa fare |
| 2 · Postazione atrio | dispositivo della società **registrato** dall'admin + PIN del dipendente di turno | scheda essenziale: iscrizioni, stato pagamenti e certificato, contatto del tutore; ricerca per nome |
| 3 · Segreteria/Admin | account con ruolo adatto | tutto, con modifica |

- Ogni apertura di una scheda cliente finisce nel **registro delle consultazioni** (chi, cosa, quando,
  da quale dispositivo).
- Il seriale del bracciale **non è un segreto** (si può copiare): identifica, non autorizza.
- I dispositivi registrati si revocano in qualsiasi momento.

## NFC

Prova del 17 ottobre 2026 (Nothing Phone 3, Chrome, pagina `ClockWork/nfc.html`):

- Il bracciale viene letto con la **Web NFC**: seriale di 4 byte (nel formato `3a:9f:12:c4`), identico in quattro letture.
- Nessun dato nel chip (record NDEF vuoto): il bracciale è solo un identificativo, i dati stanno nel
  gestionale. Il nostro sistema farà lo stesso.
- Funziona su **Android con Chrome**. Su iPhone il web non legge l'NFC: per la postazione atrio serve un
  dispositivo Android, oppure in futuro un'app nativa.
- Da verificare nel gestionale attuale in che forma è salvato il codice (con l'esempio `3a:9f:12:c4`): esadecimale `3A9F12C4`,
  invertito `C4129F3A`, decimale `983503556` o decimale invertito `3289554746`. Lo salveremo
  normalizzato (esadecimale maiuscolo, ordine di lettura) con un vincolo di unicità tra le credenziali attive.

## Modello dati (prima stesura)

```mermaid
erDiagram
  PERSONA ||--o| ACCOUNT : "può avere"
  ACCOUNT ||--o{ ASSEGNAZIONE_RUOLO : ha
  IMPIANTO ||--o{ ASSEGNAZIONE_RUOLO : "ambito"
  SEDE ||--o{ IMPIANTO : contiene
  IMPIANTO ||--o{ SPAZIO : contiene
  DISCIPLINA ||--o{ IMPIANTO : "praticata in"

  IMPIANTO ||--o{ MANSIONE : definisce
  MANSIONE ||--o{ POSTAZIONE : ha
  SPAZIO ||--o{ POSTAZIONE : "si trova in"
  POSTAZIONE ||--o{ TURNO : "coperta da"
  PERSONA ||--o{ TURNO : lavora
  TURNO ||--o{ RICHIESTA_TURNO : riguarda
  MANSIONE ||--o{ TARIFFA : "pagata con"

  IMPIANTO ||--o{ CORSO : offre
  CORSO ||--o{ LEZIONE : "si ripete in"
  SPAZIO ||--o{ LEZIONE : "occupa"
  IMPIANTO ||--o{ EVENTO : ospita

  PERSONA ||--o{ ISCRIZIONE : "si iscrive"
  CORSO ||--o{ ISCRIZIONE : raccoglie
  PERSONA ||--o{ ABBONAMENTO : possiede
  PERSONA ||--o{ PAGAMENTO : effettua
  METODO_PAGAMENTO |o--o{ PAGAMENTO : "copiato in (il riferimento si svuota se il metodo si elimina)"
  PERSONA ||--o{ CERTIFICATO : presenta
  PERSONA ||--o{ LEGAME : "è tutore / ha un tutore"
  PERSONA ||--o{ CONSENSO : firma

  PERSONA ||--o{ CREDENZIALE : "porta"
  CREDENZIALE ||--o{ ACCESSO : registra
  ACCOUNT ||--o{ CONSULTAZIONE : effettua
  DISPOSITIVO ||--o{ CONSULTAZIONE : "da"
```

### Entità principali

**Identità**
- `persona`: anagrafica unica per staff, clienti e tutori (nome, cognome, data di nascita, sesso, luogo di nascita,
  codice fiscale unico, indirizzo, contatti, note).
- `legame`: tutore → persona (relazione, riceve le comunicazioni, delegato al ritiro, dal/al). Un tutore è una persona
  come le altre; i fratelli si ricavano dai tutori in comune (ADR 0014).
- `account`: credenziali di accesso (email, hash della password, attivo). Non tutti hanno un account.
- `assegnazione_ruolo`: ruolo + ambito (impianto, oppure tutta la società) + validità; un ruolo eliminato lascia `ruolo` a null e `ruolo_nome` (V38), e l'assegnazione è chiusa.
- `dispositivo`: tablet/telefono della società registrato per la postazione atrio (revocabile).
- `consultazione`: registro delle schede cliente aperte.

**Struttura**
- `sede`, `impianto` (es. Piscina), `spazio` (vasca grande, vasca piccola, corsie, spogliatoi, atrio),
  `disciplina` (nuoto, …).

**Staff**
- `mansione` (assistente spogliatoio, assistente atrio, istruttore, …) e `postazione` (Spogliatoio M ·
  postazione 2): ciò che oggi sono le sezioni e le righe dell'Excel.
- `modello_settimanale` + righe: la settimana tipo da cui si generano i turni del mese.
- `turno`: persona (facoltativa: senza è «scoperto») + postazione + giorno + inizio/fine; stato (pianificato,
  annullato), note. Una persona alla volta per postazione; due turni accavallati della stessa persona solo con
  conferma (ADR 0023). Le postazioni possono essere riservate a un sesso (`solo_sesso`).
  Il turno tiene `mansione_id` e `impianto_id` (riferimenti semplici) e, copiati all'eliminazione, `postazione_nome`,
  `mansione_nome`, `voce_foglio_ore`; `postazione_id` è facoltativo (`on delete set null`): un turno senza postazione è in
  sola lettura (V37, ADR 0030). Postazioni e mansioni si eliminano sempre: `GET …/postazioni/{id}/eliminazione` e
  `GET …/mansioni/{id}/eliminazione` dicono le conseguenze, `DELETE …?pesante=true` annulla i turni futuri, chiude le
  richieste e toglie le righe delle settimane tipo in una transazione; `PUT /api/staff/postazioni/ordine` vuole tutte le postazioni dell'impianto.
- `richiesta_turno`: cambio orario, sostituzione (anche «aperta» a chiunque) o scambio; stati
  in attesa del collega → in attesa di approvazione → approvata/respinta, oppure annullata. Gli effetti sui
  turni si applicano solo all'approvazione. Nessuna richiesta si respinge: il coordinatore conferma o, per una sostituzione, la propone a un altro o lascia il turno scoperto (ADR 0022, 0023).
- `tariffa`: compenso orario per mansione (ed eventuale eccezione per persona), con validità. Non si elimina, si chiude; `mansione_id` è un riferimento semplice e `mansione_nome` la copia, così le tariffe di una mansione eliminata restano (V37).
- Riepilogo mensile e foglio ore: calcolati dai turni (vista o query), esportabili.

**Piano vasca**
- `spazio.padre_id`: le corsie stanno dentro la loro vasca; `spazio.assetto`: in quante corsie è divisa la vasca
  per quella corsia (5 o 6). Vasche: grande da 25 m e piccola calda (da confermare se la «vasca bassa
  riscaldata» del sito è la stessa).
- `corso`: tipo (scuola nuoto, acquaticità, agonismo, master, acquagym, curricolare, nuoto libero), livello,
  fascia d'età, istruttore, colore del livello, attivo.
- `lezione` + `lezione_spazio`: ogni settimana nel giorno indicato, con orario e periodo di validità, su uno o
  più spazi; istruttore facoltativo se diverso da quello del corso.
- `lezione_eccezione`: in una data la lezione è saltata o spostata (nuovo giorno e orario), con un motivo.
- `evento` + `evento_spazio`: gara, lezione privata, lezione di prova, chiusura, altro; anche su più giorni;
  senza spazi vale per tutto l'impianto. Si annulla, non si cancella.
- `fascia_oraria`: per vasca e giorno della settimana, orario libero e assetto delle corsie (5/6), validità; niente
  fasce accavallate (vincolo nel database).
- `lezione.posti`; `iscrizione` (persona ↔ turno del corso, dal/al, senza doppioni); `presenza` (turno + data + persona).
- `attesa`: lista d'attesa di un turno pieno, in ordine di arrivo, con nota, avviso e stato (ADR 0015); prima i passaggi di livello, poi chi viene da una campagna nell'ordine della graduatoria (`richiesta_id`, «aspetta fino al», ADR 0026).
- Il piano di un periodo si calcola al momento (occorrenze con stato, sovrapposizioni, iscritti/posti).

**Clienti**
- `iscrizione`: dalla fase 2, persona ↔ turno del corso (corso + giorno + orario), con periodo.
- `tesseramento`: quota annuale per stagione (settembre–luglio, 35 €), una per stagione.
- `abbonamento`: al corso (mono, bi, trisettimanale) o carnet di ingressi; `ingresso_carnet` per gli ingressi scalati.
- `certificato_medico`: tipo (non agonistico/agonistico) e scadenza (non serve conservare il documento).
- `consultazione_scheda`: chi ha aperto quale scheda e quando.
- `consenso`: trattamento, comunicazioni promozionali (con i canali), foto e video; chi ha firmato, validità, revoca.
- `societa` (una riga: nome e dati per le ricevute), `stagione` (date e quota associativa), `gruppo_clienti` e
  `appartenenza_gruppo` (es. alunni dell'Istituto: prezzi e precedenza) — ADR 0018.
  `gruppo_clienti.ordine` è l'ordine dell'elenco e anche delle precedenze (V35). Un gruppo eliminato lascia nelle sue
  appartenenze, chiuse, la copia del nome (`appartenenza_gruppo.gruppo_nome`) e `gruppo_id` a null — ADR 0029.
- `offerta` (listino per stagione: corsi con prezzo per frequenza, carnet, altri importi), `offerta_corso`,
  `offerta_prezzo` (anche per gruppo), `regola_prezzo` (riduzione tardiva, rate, recesso, sospensione); l'abbonamento
  ricorda offerta, importo proposto e motivo se cambiato.
- `promemoria` (regole e testi) e `invio_promemoria` (cosa è stato mandato a chi); `email_inviata` (modulo notifiche).
- Annullamenti (modulo `annullamenti`, ADR 0031): `motivo_annullamento` (`testo`, `ambiti`, `con_testo`, `di_sistema`, `ordine`, `attivo`) e `impostazioni_annullamenti`. Ogni registrazione annullabile (`pagamento`, `addebito`, `ricevuta`, `abbonamento`, `tesseramento`, `certificato_medico`) tiene `motivo_id`, la copia `motivo_voce`, il testo libero `motivo_annullamento` (mai sul certificato) e `annullo_automatico`; `uscita.pagamento_id` collega la restituzione dei contanti al pagamento annullato. Incassi: `TotaleMetodo` porta `contanti` (il metodo finisce nel cassetto, letto dalla copia se il metodo è stato eliminato): `importo` conta anche i pagamenti annullati con i contanti restituiti, `uscite` le restituzioni, il netto è `importo − uscite`. Le voci di cassa e di Incassi portano `annullatoDopo`.
- Modulo `pagamenti` (ADR 0018, parte 5): `addebito` (cosa una persona deve e entro quando: quota, rate di un
  abbonamento, altri importi; negativo = credito, es. rimborso per recesso), `pagamento` (chi paga, anche un genitore
  per più figli) con `pagamento_metodo` (anche più metodi insieme; «da incassare» finché il bonifico non arriva) e
  `pagamento_addebito` (quanto di ogni addebito), `metodo_pagamento` (elenco modificabile). Ogni riga di `pagamento_metodo` e di `uscita` conserva una copia del metodo
  presa alla registrazione (nome, contanti, da incassare, riscontro, borsellino) e lo storico legge la copia; il
  riferimento `metodo_id` è facoltativo e si svuota (`on delete set null`) quando il metodo si elimina, cosa possibile
  solo senza stati aperti (da incassare, cassa non chiusa). Il tesseramento sa di
  essere pagato dall'evento `Pagamenti.Saldato`. Ricevute: modulo `ricevute` (parte 10: `serie_ricevute`, `impostazioni_ricevute`, `ricevuta` con
  intestatario, beneficiari e righe fotografati). Cassa: modulo `cassa` (parte 11: `cassa`, `impostazioni_cassa`,
  `sessione_cassa` con contati, primo conteggio, differenza, riscontri e totali fotografati, controllo del responsabile,
  `movimento_cassa`, `versamento_banca`; i pagamenti sanno da quale cassa sono passati). Una cassa si elimina anche con sessioni passate (ADR 0030, V38): `sessione_cassa.cassa_nome` è la copia, scritta all'eliminazione, e `cassa_id` resta come vecchio id senza chiave esterna.
- Borsellino (modulo `pagamenti`, ADR 0018 parti 7–8): `regole_borsellino` (una riga), `movimento_borsellino` (euro e
  crediti, con scadenza per gli euro in entrata), `uscita` (soldi restituiti); cauzione del braccialetto come addebito.
- Modulo `servizi` (parte 9): `servizio` (phon, doccia: crediti per uso, gratuiti al giorno), `dispositivo` (macchine e
  lettori del saldo, con l'impronta della chiave), `utilizzo` (ogni lettura, anche negata o simulata).
  Un servizio e una macchina si eliminano sempre (ADR 0030, V36): `utilizzo` tiene la copia `dispositivo_nome` e
  `servizio_nome` (compilate dal codice, e dal trigger `utilizzo_copia` per chi inserisce senza), mentre `dispositivo_id` e
  `servizio_id` sono facoltativi con `on delete set null`. Anche `dispositivo.servizio_id` è facoltativo con `on delete set null`:
  una macchina senza servizio risponde «Macchina non configurata» (esito `SERVIZIO_SPENTO`) e non scala crediti.
  `servizio.ordine` è l'ordine dell'elenco (`PUT /api/servizi/ordine`).
- Crediti sul braccialetto (ADR 0025, macchine non collegate): `regole_borsellino.crediti_su`, `saldo_braccialetto`
  (l'ultimo saldo visto), `scrittura_braccialetto` (ricarica in due tempi); il formato della memoria è un pezzo
  sostituibile (`servizi.FormatoBraccialetto`, scelto con `gestionale.braccialetti.formato`).

**Accessi** (ADR 0009)
- `braccialetto`: codice normalizzato → persona; attivo, smarrito o disattivato; più di uno per persona.
- `abbonamento` carnet: a entrata libera o legato agli orari di un corso (es. nuoto libero).
- `blocco`: ban (blocca) o «sotto controllo» (avvisa), della persona o di un braccialetto, con motivo e periodo.
- `autorizzazione`: permessi firmati (uscita autonoma dei minorenni, accompagnatore).
- `sospensione`: giorni in cui un abbonamento non vale; la scadenza si allunga. `golden_pass`: sempre verde, con periodo.
- `regola_accesso`: per ogni controllo, attivo sì/no e parametri.
- `passaggio`: ogni lettura al tornello (entrata o uscita), verde o rosso, segnalata se sotto controllo, con tutti i motivi, il carnet scalato e chi ha letto.
- **Esito**: calcolato al momento da controlli indipendenti; restituisce nome ed età della persona e tutti i motivi
  (`BRACCIALETTO_SMARRITO`, `PERSONA_BANNATA`, `CERTIFICATO_SCADUTO`, `TESSERAMENTO_MANCANTE`, `CARNET_ESAURITO`,
  `FUORI_ORARIO`, …).

**Campagne** (ADR 0026)
- `periodo` (modulo `societa`): suddivisione facoltativa di una stagione (nome, dal, al; in ordine di data), senza accavallamenti.
- `impostazioni_campagne` (una riga): durate delle proposte (riconferma, nuova, scorrimento), scadenza automatica,
  acconto per confermare, rifiuto del turno, fratelli nello stesso turno, criteri predefiniti, prefisso del codice, testi.
- `campagna` (impianto, stagione, periodo facoltativo, stato bozza/aperta/chiusa, date, impostazioni copiate),
  `campagna_corso`, `campagna_turno` (posti della campagna in un turno, V51; nessuna riga = i posti del turno; gli altri sono «tenuti per i passaggi»), `criterio_graduatoria` (categorie in ordine;
  per i gruppi la copia del nome).
- `richiesta` (riconferma o nuova; persona che frequenta e chi chiede; corso, volte, codice di domanda univoco, arrivata
  il, canale, nota, categoria fotografata, «aspetta fino al», stato), `richiesta_preferenza` (turni preferiti in ordine),
  `richiesta_evento` (storico: chi registra, giorno della risposta, canale, nota, «per conto della famiglia»).
- `proposta` (tipo, stato bozza/aperta/accettata/rifiutata/scaduta/ritirata, scade il, avvisata il), `proposta_turno`.
- Posti tenuti: `pianovasca` dichiara l'interfaccia, `campagne` la implementa (`PostiTenutiCampagne`). Piano vasca,
  iscritti di un turno e iscrizione dalla scheda contano come occupati i posti delle riconferme ancora aperte.
- Fase 2 (V50): `richiesta` ha categoria corretta a mano (con chi, quando, nota), categoria e posizione fotografate alla
  chiusura delle precedenze, `stesso_turno_di` (richiesta del fratello) e `da_richiesta_id` (riconferma scaduta rientrata);
  `richiesta_turno_escluso` (turni rifiutati); `campagna.precedenze_fotografate_il`; indice univoco: una richiesta nuova
  attiva per persona e campagna; nuovi tipi di evento dello storico. Categoria e posizione si calcolano (`GraduatoriaService`)
  finché non sono fotografate; il codice di domanda lo fa `CodiceDomanda`, la ricevuta `PdfRicevutaDomanda`.
- Assegnazione (fase 3): `AssegnazioneService` calcola la griglia del corso (`GET /api/campagne/{id}/assegnazione`: turni con `occupati = continuano + proposte + bozze + altreCampagne`, richieste in ordine, avvisi di `AvvisiAssegnazione`), le bozze (`PUT`/`DELETE …/richieste/{id}/bozza`, sono proposte in stato BOZZA: occupano il posto, non scadono, non vanno all'app delle famiglie; l'indice unico è `proposta_che_occupa` di V48) e i posti della campagna (`PUT …/turni/{lezioneId}/posti`).
- Schermate (fasi 1–3): «Assegnazione» (`#/campagne/<id>/assegnazione?corso=&richiesta=`), «Campagne» (`#/campagne`, `#/campagne/<id>`), «Riconferme» (`#/campagne/<id>/riconferme`, code e
  pannello della richiesta), «Graduatoria» (`#/campagne/<id>/graduatoria`), «Criteri della campagna» (`#/campagne/<id>/criteri`,
  stampabile), Impostazioni › «Campagne di iscrizione» e i periodi dentro la card della stagione. Il
  riquadro «Campagne» sta nella scheda del cliente. Permessi: `CAMPAGNE` per creare e impostare, `ISCRIZIONI` per
  lavorare le riconferme, registrare le richieste nuove, mettere le bozze e inviare le proposte; `CAMPAGNE` anche per i posti della campagna in un turno; verificare un gruppo dichiarato richiede `CLIENTI`.

## Fasi

0. **Fondamenta** – repo, schema iniziale, login e ruoli, dati finti, CI. *(fatto)*
1. **Turni staff** – modello settimanale → turni del mese, turni scoperti, vista staff e pianificazione,
   richieste (cambio orario, sostituzione anche aperta, scambio) con approvazione, riepilogo ore e
   compensi con CSV, settimana tipo modificabile dall'app, mansioni, postazioni e tariffe, foglio ore nel
   modello Excel della società. Versione PC (griglia, menu laterale) e programma per Windows con Tauri.
   *(fatto — vedi ADR 0005 e 0006)*
2. **Piano vasca** – corsi con lezioni ricorrenti (salti e spostamenti), eventi e chiusure, corsie dentro le
   vasche con assetto a 5 o 6 corsie; giorno per fasce con la pianta delle vasche, settimana fasce × giorni,
   griglia oraria come alternativa; sovrapposizioni segnalate. *(fatto — vedi ADR 0007)*
   Fasce definite dai coordinatori con interruttore 5/6 corsie, iscrizioni ai turni dei corsi (trittico corso +
   giorno + orario) con posti, conteggio nel piano, lista per istruttori e segreteria, presenze. *(fatto — ADR 0008)*
3. **Clienti e accessi** – scheda cliente, credenziali NFC, stato di accesso, livelli 1–2, registro.
   Tornello con tutti i motivi del rosso e il nome della persona, regole modulari, golden pass, carnet, scheda per
   la segreteria. *(fatto — ADR 0009)* Da fare: pagamenti e ricevute, dispositivi registrati
   (livello 2), lettore da scrivania nel programma per Windows.
   Telefono Android come lettore NFC del PC (abbinamento con QR). *(fatto — ADR 0017)*
   Lettura dei bracciali dal PC: programma Tauri con lettore da scrivania (PC/SC o emulazione tastiera) e,
   come alternativa senza hardware, **telefono Android come lettore**: il PC mostra un QR con un codice
   temporaneo, il telefono si abbina, legge il bracciale con la Web NFC e il server inoltra il codice al PC.
   Il telefono-lettore invia solo il codice e non riceve dati dei clienti (va bene anche un telefono personale);
   deve restare con la pagina aperta. (Al tornello e in segreteria ci sono già lettori fissi: il telefono è una comodità.)
   Ruoli modificabili con permessi, pagina «Ruoli e permessi». *(fatto — ADR 0010)*
   Sotto controllo con avvisi in segreteria, cooldown, lato d'uscita con permesso di uscita autonoma, certificato
   provvisorio, sospensione degli abbonamenti. *(fatto — ADR 0011)*
   Account dello staff (ADR 0012); pagina Scadenze e promemoria email automatici (ADR 0013).
   Scheda cliente completa: anagrafica con codice fiscale, tutori e fratelli, consensi privacy. *(fatto — ADR 0014)*
   Liste d'attesa dei turni pieni con avviso alle famiglie, cambio di turno in un passaggio. *(fatto — ADR 0015)*
   Campagne di iscrizione per lo staff, in quattro fasi consegnabili (ADR 0026). *(fasi 1–3 applicate: periodi, campagna, riconferme, posti tenuti, impostazioni, V47–V49; richieste nuove, graduatoria, ricevuta, V50; griglia di assegnazione, bozze, posti della campagna, V51; fase 4 da fare)*
4. **Poi** – notifiche, altri sport, area per tutori/clienti, importazione dal vecchio gestionale.

## Domande aperte

- Il gestionale attuale è TeamSystem Wellness (vedi `docs/gestionale-attuale.md`): quali dati esporta.
- Altri casi in cui il tornello dà rosso (si aggiungono come nuovi controlli).
- Cosa può mostrare il tornello fisico (verde, blu, rosso; il giallo?).
- Hosting di produzione: probabilmente un server della società (da confermare con il loro tecnico),
  e come raggiungerlo dai telefoni fuori sede.
- Modello del lettore NFC da scrivania e cosa si stampa (A4, ricevute, tessere).
