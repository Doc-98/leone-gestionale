# 0033 · Percorsi dei corsi: una pagina per l'ordine dei livelli, salvataggio di più collegamenti insieme

**Stato:** accettata (05/12/2026). Decisioni dell'utente della stessa data sul canvas «Percorsi dei corsi – varianti»
(variante **B «Binari con mappa»**, https://claude.ai/artifact/4bsHpZUbvCkUe4tG7TZUpk). Completa la parte «Livelli dei
corsi» dell'ADR 0026.

## Contesto

Dalla V31 ogni corso può indicare il suo livello successivo (`corso.livello_successivo_id`, ADR 0026). Lo si sceglie
solo nella tendina «Livello successivo» del foglio di un corso: non si vede la sequenza intera, non si vedono i corsi
rimasti fuori, e spostare un corso in mezzo a una catena vuol dire aprire tre fogli uno dopo l'altro. Alla Leone la
scuola nuoto è una catena di 14 corsi; altre società ne hanno di più corte, o più catene che confluiscono nello stesso
corso.

## Decisione

- **Il modello resta quello della V31.** Un percorso non è una cosa salvata: è l'insieme dei corsi collegati da
  `livello_successivo_id`. Ogni corso ha al più un successivo; più corsi possono avere lo stesso successivo
  (**confluenza**). Nessuna tabella e nessuna migrazione di schema.
- **Regole, controllate dal server in ogni salvataggio** (foglio del corso e pagina nuova): il successivo è un corso
  dello stesso impianto e diverso dal corso; i collegamenti non girano mai in tondo. Il controllo guarda tutti i corsi
  dell'impianto, con le righe bloccate durante la transazione, così due salvataggi contemporanei non possono creare un
  giro insieme. Un giro è un conflitto con i dati (409, codice `LIVELLI_IN_TONDO`), anche dal foglio del corso.
- **Salvataggio di più collegamenti insieme**: `PUT /api/corsi/percorsi` con le coppie corso → successivo di un
  impianto, tutte o nessuna. Spostare una fermata cambia fino a tre collegamenti. Permesso: «Modifica del piano», come
  per modificare un corso. La lettura è `GET /api/corsi`, che porta già `livelloSuccessivoId`.
- **Pagina propria, «Percorsi dei corsi»** nel gruppo Piscina, accanto a Corsi (nome breve «Percorsi»), con un rimando
  da Corsi. In alto la mappa: una riga di pallini per percorso, con il colore del livello. Sotto, ogni percorso è un
  elenco modificabile (ADR 0028): maniglia e frecce per l'ordine, cestino «Rimuovi?» che stacca il corso dal percorso
  (il corso resta). La confluenza è un ramo sotto la fermata in cui arriva e la segue quando si sposta. A parte, i
  corsi «Senza percorso».
- **Giri impossibili per costruzione.** La pagina non collega due corsi qualsiasi: riordina una catena, inserisce un
  corso senza percorso, attacca un percorso in coda a un altro, aggiunge un ramo. Nessuna di queste mosse può chiudere
  un giro. La tendina del foglio del corso non propone i corsi che lo farebbero.
- **Percorsi senza nome.** Il titolo è «primo → ultimo». Se un giorno servono nomi («Scuola nuoto bambini») servirà una
  tabella nuova e un ADR.
- La tendina nel foglio del corso resta: è la via veloce per un collegamento solo.

## Conseguenze

- Il foglio del corso e la pagina usano lo stesso controllo sul server; il giro dal foglio passa da 400 a 409.
- Ogni società ordina i suoi corsi come vuole: catene, confluenze, corsi fuori da ogni percorso. Nulla è scritto nel
  codice per la Leone.
- I corsi spenti possono restare in un percorso e si vedono con il tag «Spento»; il server non li distingue.
- I dati demo aggiungono una confluenza (Corso ragazzi · base e avanzato → Squalo Base, V1030; quella di V1029 non trova
  il corso e non si applica), per vedere il ramo nella demo.
- Un giro già presente nei dati che nessun cambio raggiunge viene ignorato; se un cambio lo raggiunge, il salvataggio
  è rifiutato con 409.
- L'app delle famiglie (ADR 0027) non usa questa API; quando arriveranno le riconferme (ADR 0026) leggeranno lo stesso
  `livello_successivo_id`.
