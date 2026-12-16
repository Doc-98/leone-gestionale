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
| `campagne` | Campagne di iscrizione: periodi, riconferme, richieste nuove con codice di domanda, graduatoria a categorie, griglia di assegnazione, proposte con scadenza, scorrimento «Posti liberati», rinuncia col recesso, acconto, chiusura (ADR 0026) |
| `annullamenti` | Voci dei motivi d'annullamento (modificabili), limite di tempo per annullare un pagamento, elenco «Annullamenti» (ADR 0031) |
| `accessi` | Braccialetti, ban, golden pass, regole del tornello (controlli indipendenti), passaggi |
| `notifiche` | Invio delle email (SMTP) e registro di tutte le email; **avvisi dello staff** (la campanella: `Avvisi`, `AvvisiService`, `TipoAvviso`, impostazioni per tipo, pulizia notturna) (ADR 0039) |

**Chi usa cosa, tra moduli** (nessun modulo legge le tabelle di un altro). Per eliminare una cosa che altri moduli usano, il servizio chiede a loro attraverso un'interfaccia pubblica, e i moduli che la usano la implementano (ADR 0029):

| Interfaccia | Definita in | Implementata da | A cosa serve |
|---|---|---|---|
| `UsiStagione` | `societa` | `UsiStagioneListino` (`listino`: offerte e vendite), `UsiStagioneTesseramenti` (`clienti`), `UsiStagioneLivelli` (`pianovasca`) | `Societa.eliminaStagione` e `Societa.motivoBlocco` sanno cosa usa una stagione; l'ordine nel messaggio è dato da `@Order` |
| `VenditeOfferte` | `listino` | `VenditeAbbonamenti` (`clienti`), `VenditeAddebiti` (`pagamenti`) | `Listino.elimina` e il campo `eliminabile` sanno quante volte è stata venduta un'offerta; ogni vendita si conta una volta |
| `FonteAnnullamenti` | `annullamenti` | implementazioni in `pagamenti`, `ricevute` e `clienti` | l'elenco «Annullamenti» unisce le righe dei tre moduli senza leggere le loro tabelle (ADR 0031) |
| `FonteDaFare` | `notifiche` | `RichiesteDaFare` (`staff`: richieste dei turni da gestire), `CassaDaFare` (`cassa`: chiusure da controllare e casse aperte da troppo) | la riga «Da fare» della campanella unisce i conteggi dei moduli, calcolati dal vivo e dati solo a chi ha il permesso, senza leggere le loro tabelle (ADR 0039) |
| `ChiusureCassa` | `pagamenti` | `ChiusureDellaCassa` (`cassa`) | `pagamenti` chiede alla cassa se un movimento sta già in una chiusura, per il limite «fino alla chiusura della cassa» e per i contanti restituiti; blocca le casse coinvolte nell'annullo (ADR 0031) |

Il modulo `campagne` usa `pianovasca` (turni con posti, esiti, iscrivere, liste d'attesa), `clienti` (gruppi verificati, vendita dell'abbonamento, recesso con importo finale, annullo di sistema dell'acconto non pagato), `listino` (rate con acconto), `pagamenti` (evento `RataPagata`), `identita` (fratelli), `societa` (stagioni e periodi) e `notifiche` dalle loro classi pubbliche; nessun modulo dipende da `campagne`, che espone la classe pubblica `Campagne` per il futuro modulo `famiglie` (ADR 0026, 0027).

Avvisi dello staff (ADR 0039, fase 1): `notifiche` dipende solo da `identita`; le sorgenti degli altri moduli chiamano la classe pubblica `Avvisi` (`crea`, `allinea`, ritiro) e la dipendenza va sempre verso `notifiche`. Sei tipi (`TipoAvviso`): `RICHIESTA_DA_GESTIRE`, `RICHIESTA_PER_TE`, `RICHIESTA_DECISA` (`staff`: `AvvisiRichieste`), `TURNO_SCOPERTO` (`staff`: `AvvisiTurniScoperti`), `PERSONA_SOTTO_CONTROLLO` (`accessi`: `VerificaAccessi`) e `CASSA_APERTA_DA_TROPPO` (`cassa`: `AvvisiCassa`). L'avviso si scrive dopo il commit, in una transazione propria; una stessa chiave non ne crea due. Il destinatario è un permesso con ambito (calcolato a ogni lettura) o una persona; le letture sono per account. API sotto `/api/avvisi`: `riepilogo`, elenco, `{id}/letto`, `letti`, `impostazioni` (queste con `IMPOSTAZIONI`). Lavori pianificati nuovi (Europe/Rome, anche all'avvio, «-» li spegne): `AvvisiTurniScoperti` ogni ora (`gestionale.avvisi.turni-scoperti.cron`), `AvvisiCassa` ogni 10 minuti (`gestionale.avvisi.cassa.cron`), `PuliziaAvvisi` ogni notte alle 3:20 (`gestionale.avvisi.pulizia.cron`). Nessun permesso nuovo: ogni avviso lo vede chi ha il permesso della sua sorgente (di partenza `APPROVAZIONI`, `PIANIFICAZIONE`, `CLIENTI`, `PAGAMENTI`).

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

Campagne (ADR 0026): `CAMPAGNE` («Campagne», gruppo Piscina, per impianto; di partenza a coordinatori e segreteria) crea, imposta, apre e chiude le campagne, cambia criteri e date, corregge categoria e ora di arrivo di una richiesta. Registrare richieste e risposte per conto della famiglia, assegnare i turni e inviare le proposte richiede `ISCRIZIONI`. La graduatoria con i nomi la vede solo chi ha uno dei due nell'impianto, e non esce dal gestionale. Fase 4: scorrimento, «Passa alla prossima», lista d'attesa e rinuncia con recesso richiedono `ISCRIZIONI` (la coda si legge anche con `CAMPAGNE`); correggere l'importo del rimborso richiede in più `SCONTI`; chiudere la campagna e l'acconto nella campagna richiedono `CAMPAGNE`, e chiudere mandando le richieste in lista d'attesa anche `ISCRIZIONI`. Due lavori pianificati dopo la mezzanotte (Europe/Rome, e all'avvio): `ScadenzeCampagne` (scadenze e acconto) e `UsciteAttesa` (uscita alla data delle liste d'attesa).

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

## Modello dati

Il diagramma ER e il riepilogo delle tabelle per modulo (`Identità`, `Struttura`, `Staff`, `Piano vasca`, `Clienti`, `Accessi`, `Campagne`) stanno in [`docs/modello-dati.md`](modello-dati.md). Lo schema autorevole resta la sequenza di migrazioni Flyway in `backend/src/main/resources/db/migration/`.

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
   la segreteria. *(fatto — ADR 0009)* Dispositivi registrati (Livello 2, scheda essenziale in sola lettura, revoca
   immediata, vincolo facoltativo sulla scheda completa, V53) e cambio operatore rapido con PIN 4–6 cifre + blocco
   automatico per inattività sui dispositivi condivisi (V55). *(fasi 1–2 applicate — ADR 0036, 0040)*
   Lettore NFC da scrivania nel programma per Windows (PC/SC nativo con ordine byte configurabile + cattura tastiera
   globale opzionale). *(fatto — ADR 0037)*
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
   Campagne di iscrizione per lo staff, in quattro fasi consegnabili (ADR 0026). *(fasi 1–4 applicate: periodi, campagna, riconferme, posti tenuti, impostazioni, V47–V49; richieste nuove, graduatoria, ricevuta, V50; griglia di assegnazione, bozze, posti della campagna, V51; scorrimento, liste d'attesa con «fino al», rinuncia col recesso, acconto, chiusura, V52)*
4. **Poi** – altri sport, area per tutori/clienti.
   Notifiche (ADR 0039): campanella per lo staff con avvisi, riga «Da fare» e Impostazioni › Notifiche. *(fase 1 applicata, V56; registro unico con coda e riprova, consensi, modelli di testo e avvisi alle famiglie: da fare)*
   Importazione guidata da CSV (anagrafica, braccialetti, certificati, tesseramenti, gruppi) in Impostazioni › Sistema. *(fatto — ADR 0038)*

## Domande aperte

- Il gestionale attuale è TeamSystem Wellness (vedi `docs/gestionale-attuale.md`): quali dati esporta.
- Altri casi in cui il tornello dà rosso (si aggiungono come nuovi controlli).
- Cosa può mostrare il tornello fisico (verde, blu, rosso; il giallo?).
- Hosting di produzione: probabilmente un server della società (da confermare con il loro tecnico),
  e come raggiungerlo dai telefoni fuori sede.
- Modello del lettore NFC da scrivania e cosa si stampa (A4, ricevute, tessere).
