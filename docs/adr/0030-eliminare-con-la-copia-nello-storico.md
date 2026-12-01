# 0030 · Eliminare sempre, con la copia nello storico

**Stato:** accettata (applicata a metodi di pagamento, gruppi, servizi, macchine, postazioni, mansioni, casse e ruoli). Sostituisce in parte l'ADR 0029: la regola «si elimina solo ciò che non è mai stato usato».

## Contesto

L'ADR 0029 diceva: una cosa di configurazione si elimina solo se non è mai stata usata; se lo storico la usa senza copia,
l'eliminazione si ferma e si spegne. La regola ha un difetto. Una macchina non più installata, che ha un solo utilizzo
nello storico, non si può più togliere dall'elenco: gli elementi inutili si accumulano per sempre, spenti ma presenti.

Lo scopo vero della regola era un altro: non perdere le informazioni importanti (anagrafiche, passaggi al tornello,
pagamenti, ricevute). Non era tenere in vita gli oggetti di configurazione. I metodi di pagamento (ADR 0028, V33) e i
gruppi (V35) lo hanno già mostrato: se lo storico porta una copia di ciò che serve a riconoscere la cosa, la cosa si
può eliminare senza perdere nulla.

## Decisione

- **Una cosa di configurazione si elimina sempre**, anche se è stata usata. Lo storico tiene una **copia** di ciò che
  serve a riconoscerla (il nome; dove serve, anche un riferimento facoltativo con `on delete set null`).
- **La copia sta nel database**, nella riga dello storico, non in file esterni. Motivi: i backup la portano con sé, si
  può cercare, i resoconti la leggono con una query sola, e i dati personali restano sotto le stesse protezioni.
- **L'eliminazione si ferma solo se c'è qualcosa ancora in corso che la usa**: una cassa aperta, pagamenti da incassare,
  abbonamenti attivi. Il messaggio è su due righe, nel formato del design system («Messaggi di blocco»): cosa non si
  può fare, e cosa si può fare invece. Il DTO porta `eliminabile` e `motivoBlocco`, calcolati solo per chi ha il
  permesso di modificare.
- **Restano eccezioni** dove c'è un vincolo esterno o un calcolo che dipende dall'oggetto:
  - **le serie delle ricevute che hanno emesso** (numerazione fiscale: prima una ricerca sulle pratiche del settore,
    con `ricerca-dominio`, poi si decide);
  - **le offerte vendute** (le rate e il recesso di un abbonamento si calcolano dall'offerta): si spengono;
  - **le stagioni usate** (sono il periodo a cui i dati appartengono): non si eliminano.
- **Un'eliminazione rara che tocca molti dati** usa la finestra di «eliminazione pesante» del design system, non il
  doppio tocco (come per i gruppi con persone e prezzi).
- Valgono ancora, dall'ADR 0029: il controllo sta nel servizio e non in un vincolo del database; ciò che il sistema
  richiede non si elimina (il borsellino, la cassa principale, l'ultima serie di ricevute accesa); ogni elenco
  riordinabile ha il suo `PUT …/ordine`.

### Già conformi

- **Metodi di pagamento** (ADR 0028, V33): il pagamento tiene la copia del nome del metodo.
- **Gruppi di clienti** (lotto 3, V35): l'appartenenza chiusa tiene la copia del nome del gruppo.

### Applicazione nel lotto 4: servizi e macchine

- **Migrazione V36** (`utilizzo`). Aggiunge le copie `dispositivo_nome` (obbligatoria) e `servizio_nome`, valorizzate per le
  righe già presenti. `dispositivo_id` diventa facoltativo e le chiavi esterne verso `dispositivo` e `servizio` diventano
  `on delete set null`: eliminata la macchina o il servizio, il riferimento si svuota e la copia resta. Un trigger
  (`utilizzo_copia`) compila le copie per chi inserisce senza (i dati demo); il codice dell'applicazione le scrive sempre.
- **Anche `dispositivo.servizio_id`** diventa `on delete set null` (e cade il `check` che lo voleva pieno per le macchine
  di tipo servizio): un servizio eliminato lascia le sue macchine **senza servizio**.
- **Macchina senza servizio.** Quando qualcuno passa il braccialetto risponde «Macchina non configurata» con esito
  `SERVIZIO_SPENTO`, senza scalare crediti, e l'utilizzo si registra lo stesso con quell'esito. Nella pagina la riga ha il tag ambra «Senza servizio» e il
  foglio permette di sceglierne uno.
- **Letture dello storico.** Gli utilizzi (resoconti, «utilizzi oggi», scheda cliente) leggono il nome dalla copia: reggono
  una macchina o un servizio eliminati.
- **Nessun blocco.** Gli utilizzi sono registrazioni di fatti già avvenuti: non c'è niente «in corso» legato a servizi e
  macchine (i lettori del saldo non scrivono utilizzi; i crediti stanno nel borsellino della persona, non sul servizio). Quindi
  `DELETE /api/servizi/{id}` e `DELETE /api/dispositivi/{id}` rispondono sempre 204 (404 se non esiste); `eliminabile`
  resta vero e `motivoBlocco` vuoto. Il cestino è a due tocchi, e dopo l'eliminazione la pagina dice cosa resta: ««Phon 2» eliminata: i suoi 3.410 utilizzi restano nello storico.»
  (per un servizio aggiunge che le sue macchine restano senza servizio).
- I testi «è stato usato N volte», «ha N utilizzi», «ha 3 macchine» e i ripieghi di `GestioneErrori` sulle chiavi di
  `utilizzo` non servono più.

### Applicazione nel lotto 5: postazioni, mansioni, casse e ruoli

- **Migrazione V37** (`turno`, `tariffa`). Il turno tiene `mansione_id` e `impianto_id` (riferimenti semplici, senza chiave
  esterna: servono ai permessi, ai gruppi di staff e alle tariffe anche dopo l'eliminazione) e le copie `postazione_nome`,
  `mansione_nome`, `voce_foglio_ore`. I nomi si copiano **all'eliminazione**, non alla creazione: finché la postazione esiste
  il turno mostra il suo nome di adesso (come per i gruppi, V35). `turno.postazione_id` diventa facoltativo, con chiave
  esterna `on delete set null` e un `check` (senza postazione serve la copia del nome). Un trigger (`turno_riferimenti`)
  compila mansione e impianto per chi inserisce senza (i dati demo). Anche `tariffa` perde la chiave verso la mansione e
  guadagna `mansione_nome`: le tariffe di una mansione eliminata restano, così ore e compensi dei mesi passati non cambiano.
- **Postazioni e mansioni si eliminano sempre.** `GET /api/staff/postazioni/{id}/eliminazione` dà i numeri e le
  `conseguenze` per la finestra di conferma; `DELETE …/postazioni/{id}` (e lo stesso per `/api/staff/mansioni/{id}`).
  Se c'è qualcosa in corso (turni da adesso in poi, richieste aperte, righe delle settimane tipo; per la mansione, le sue
  postazioni o i suoi turni) la `DELETE` semplice risponde 409 su due righe e rimanda alla finestra di «eliminazione
  pesante»; con `?pesante=true` annulla i turni futuri, chiude le richieste e toglie le righe delle settimane tipo, in una
  transazione. I turni passati restano con la copia del nome. Il riordino `PUT /postazioni/ordine` vuole **tutte** le
  postazioni dell'impianto, una volta sola (400 altrimenti).
- **Turno senza postazione: sola lettura.** Modificarlo, annullarlo o cambiarne la persona risponde 409 («Non si può …: la
  postazione «X» è stata eliminata.» / «Il turno resta nello storico com'era.»). Nelle pagine dei turni compare in una
  fascia «Postazioni eliminate» con l'etichetta «eliminata»; in Ore staff le mansioni eliminate hanno la stessa etichetta,
  solo nei mesi in cui hanno turni.
- **Tariffe.** Non si eliminano (durano nel tempo e si chiudono con una data di fine, ADR 0029): la regola vale per la
  mansione, che le lascia nello storico con la copia del nome.
- **Migrazione V38** (`sessione_cassa`, `assegnazione_ruolo`, permessi). La sessione tiene `cassa_nome`, scritto
  all'eliminazione; `cassa_id` resta come vecchio id, senza chiave esterna, perché pagamenti e uscite lo conoscono già.
  L'assegnazione tiene `ruolo_nome`; `ruolo` diventa facoltativo, con un `check` (senza ruolo l'assegnazione è chiusa e ha il
  nome). La stessa migrazione crea il permesso `PROMEMORIA` (ADR 0013).
- **Casse.** Si eliminano anche con sessioni passate (le sessioni chiuse restano con il nome, i conti non cambiano). Si
  ferma solo: la **cassa principale** («Per eliminarla scegli prima un'altra cassa come principale»), una cassa **aperta**
  («Chiudila e poi potrai eliminarla») e, con «Una cassa per postazione», una cassa con pagamenti o uscite non annullati
  che non sono ancora in una chiusura. Per una cassa spenta con movimenti non chiusi la seconda riga dice «Riaccendila,
  chiudila e poi potrai eliminarla». Una sessione di una cassa eliminata non si riapre (409); in lettura `cassa` è il nome
  copiato e `cassaId` il vecchio id.
- **Ruoli.** Si eliminano tutti tranne i quattro di sistema (ADMIN, COORDINATORE, SEGRETERIA, STAFF). Con persone dentro
  serve la finestra di eliminazione pesante con la tendina «al suo posto»: `GET /api/ruoli/{codice}/eliminazione?sostituto=`
  dà le conseguenze, `DELETE …?sostituto=&pesante=true` fa tutto in una transazione (chi aveva il ruolo passa al sostituto,
  tranne chi lo ha già nello stesso impianto; senza sostituto resta senza ruolo). Le assegnazioni passate tengono
  `ruolo_nome`. **Eccezione, l'auto-blocco:** non si elimina un ruolo se chi elimina, dopo, non avrebbe più «Ruoli e
  permessi» (409: «Scegli al suo posto un ruolo con «Ruoli e permessi», o fatti dare prima un altro ruolo»), né si rimuove
  il proprio ruolo di admin.
- **Finestra con blocco.** `EliminazionePesante` ha la prop `blocco`: se c'è, il motivo compare sotto le conseguenze e il
  pulsante rosso resta spento, senza conto alla rovescia (design system, «Eliminazione pesante»).

### Applicazione: settimane tipo

- **Una settimana tipo si elimina sempre**, anche se ha già generato turni (decisione del 01/12/2026). Prima la `DELETE
  /api/modelli/{id}` rispondeva 409 («indica fino a quando vale»). I turni generati restano com'erano: il loro
  `modello_riga_id` ha già `on delete set null` (V2), quindi non serve una migrazione né una copia del nome: il turno non
  dipende dal modello dopo la generazione. Nessun blocco: la `DELETE` risponde 204 (404 se non esiste).

### Da fare

- Nessuna area di configurazione resta con la regola dell'ADR 0029, tranne le eccezioni sopra (serie di ricevute emesse,
  offerte vendute, stagioni usate).

## Conseguenze

- Gli elenchi di configurazione non si riempiono più di cose morte: ciò che non serve più si toglie, e lo storico resta
  leggibile con i nomi di allora.
- Ogni area che adotta la regola aggiunge nella sua tabella storica la copia del nome (e il riferimento facoltativo) con
  una migrazione, e legge sempre dalla copia.
- Chi guarda lo storico non può più risalire, dal riferimento, alla macchina o al gruppo eliminati: ha il nome, non la
  configurazione di allora.
- Il nome nello storico è quello del momento della registrazione: se si rinomina una macchina, un servizio o un gruppo,
  gli utilizzi e le appartenenze di prima continuano a mostrare il nome vecchio. È voluto: lo storico racconta com'era.
