# Leone Gestionale – modello dati

Estratto da [architettura.md](architettura.md) per mantenere snella la lettura iniziale. Leggi solo il diagramma o il modulo che ti riguarda (`Identità`, `Struttura`, `Staff`, `Piano vasca`, `Clienti`, `Accessi`, `Campagne`, `Notifiche`).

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
- `dispositivo_registrato` e `impostazioni_sicurezza` (V53, ADR 0036): dispositivi della società registrati con codice monouso/QR e cookie `HttpOnly` `LEONE_DISPOSITIVO` (revocabile subito; eliminabile tenendo la copia del nome nello storico); impostazione facoltativa `richiedi_dispositivo_scheda_completa` (spenta di base) e `durata_codice_ore` (1–24 ore).
- `consultazione_scheda` (modulo `clienti`): registro delle schede cliente aperte, con `livello` (`ESSENZIALE` / `COMPLETA`), `dispositivo_id` (riferimento semplice) e copia `dispositivo_nome` (V53).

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
- `attesa`: lista d'attesa di un turno pieno, in ordine di arrivo, con nota, avviso e stato (`IN_ATTESA`, `ISCRITTA`, `RINUNCIA`, `USCITA`; ADR 0015); prima i passaggi di livello, poi chi viene da una campagna nell'ordine della graduatoria, poi gli altri. Dalla V52 ha `richiesta_id` (senza chiave esterna: `pianovasca` non dipende da `campagne`), `codice_domanda` (copia), `ordine_campagna` (posizione in graduatoria al passaggio) e `fino_al` (ADR 0026); `USCITA` è l'uscita alla data.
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

**Notifiche** (ADR 0039, fase 1, V56)
- `avviso_staff`: tipo, categoria (`SERVIZIO`, `PROMOZIONALE`, `URGENTE`), `chiave` unica (stessa chiave, un solo avviso), id della cosa, titolo, testo, luogo, collegamento (sezione e riferimento), destinatario o `per_permesso` con `ambito_impianto_id`, oppure `per_persona_id` (uno solo dei due, controllo), autore, `creato_il`, `scade_il`. L'impianto non ha chiave esterna (è di `struttura`).
- `avviso_staff_lettura`: avviso e account, `letto_il` (una riga per chi l'ha letto).
- `impostazione_avviso_staff`: una riga per tipo (acceso, permesso destinatario, `giorni` solo per i turni scoperti, 1–14); `impostazioni_avvisi_staff`: una riga con i giorni di conservazione (7–365, di partenza 90).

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
- Fase 4 (V52 `scorrimento_e_attesa`): `richiesta.saltata_il` (null = non saltata; indice parziale per campagna) e indice su `richiesta.abbonamento_id`; i tipi di evento `SALTATA`, `IN_ATTESA`, `CHIUSA`, `RECESSO`; `impostazioni_campagne` e `campagna` con `acconto` e `acconto_importo` (controllo: acceso solo con importo); `impostazioni_campagne.scorrimento_altro_oggetto` e `scorrimento_altro_testo` (testo «scorrimento su un turno non scelto», con `{codice}` e `{motivo}`); `attesa` come sopra, con indici su `fino_al` (voci in attesa) e su `richiesta_id`; `abbonamento` ammette `al >= dal - 1` (recesso prima dell'inizio: finisce il giorno prima, zero giorni). Servizi: `ScorrimentoService` (coda e invio), `AttesaCampagneService`, `RinunciaService` (recesso), `AccontoCampagne`, `ChiusuraService`.
- Schermate (fasi 1–4): «Assegnazione» (`#/campagne/<id>/assegnazione?corso=&richiesta=`), «Campagne» (`#/campagne`, `#/campagne/<id>`), «Riconferme» (`#/campagne/<id>/riconferme`, code e
  pannello della richiesta), «Graduatoria» (`#/campagne/<id>/graduatoria`), «Posti liberati» (`#/campagne/<id>/scorrimento?corso=&richiesta=`), «Criteri della campagna» (`#/campagne/<id>/criteri`,
  stampabile), Impostazioni › «Campagne di iscrizione» e i periodi dentro la card della stagione. Il
  riquadro «Campagne» sta nella scheda del cliente. Permessi: `CAMPAGNE` per creare e impostare, `ISCRIZIONI` per
  lavorare le riconferme, registrare le richieste nuove, mettere le bozze e inviare le proposte; `CAMPAGNE` anche per i posti della campagna in un turno; verificare un gruppo dichiarato richiede `CLIENTI`.
