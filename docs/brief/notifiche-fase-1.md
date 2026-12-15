# Brief · Notifiche fase 1: la campanella per lo staff

Fonte delle regole: **ADR 0039** (D1–D6 accettati), con **ADR 0010** (permessi dal vivo), **ADR 0011** («sotto controllo»),
**ADR 0029/0031** (interfacce `Fonte…` implementate dai moduli), **ADR 0035** (avvisi della cassa).
Questo brief è il contratto per `backend`, `frontend` e per i **test incrociati in scatola nera** (chi scrive i test legge
solo questo file e gli ADR). Una volta unita la PR su `main` il file si elimina.

Numeri prenotati nell'issue #68: migrazione **`V56__avvisi_staff.sql`**, demo **`V1037__dati_demo_avvisi.sql`**.
`V54` è già su `main` (indici di ricerca, PR #77) e `V55` è del branch `pin-cambio-operatore` (Antigravity): questa PR si unisce **dopo** quella, altrimenti Flyway trova un
buco. Se l'ordine si inverte, chi arriva secondo rinumera al rebase.

## 1. Obiettivo e scelte dell'utente

- Una **campanella** per lo staff con il numero degli avvisi «da leggere» e una **tendina** (variante A del canvas
  «Notifiche – varianti»): in cima la riga **«Da fare»** a due riquadri con la cifra (richieste turni, cassa), poi gli
  avvisi **«Da leggere»** e **«Già letti»**, il pulsante **«Segna tutti come letti»**, lo stato vuoto.
- Il **fumetto oro «sotto controllo»** al banco resta; lo stesso passaggio diventa anche un avviso nella campanella
  (ricaricando la pagina non si perde).
- I **numerini** su «Da gestire» e «Incassi» nella barra laterale (e nella barra in basso / «Altro») restano: leggono gli
  stessi conteggi della riga «Da fare», da un unico endpoint. `App.svelte` perde le sue due logiche scritte a mano.
- **Niente pagina «Tutti gli avvisi»** in fase 1: la tendina mostra gli ultimi (§3.4). Sotto i 1024 px la tendina si apre
  come vista a tutto schermo `#/avvisi` con lo stesso contenuto (come nel mockup del telefono): non è un archivio.
- **Impostazioni › Notifiche** (ADR 0039 D2): ogni tipo si accende e si spegne, il destinatario di partenza si cambia
  (tra quelli ammessi), i giorni del turno scoperto e la conservazione sono impostabili.
- Fuori dalla fase 1: comunicazioni, registro unico, coda e riprova, modelli di testo, archivio degli avvisi, SSE.

## 2. Regole (R1…R20)

### Chi vede un avviso

- **R1 · Destinatario.** Un avviso è indirizzato **o** a un permesso con ambito (`per_permesso` + `ambito_impianto_id`)
  **o** a una persona dello staff (`per_persona_id`), mai a tutti e due.
- **R2 · Calcolo dal vivo.** A ogni lettura il server decide chi vede cosa con `Autorizzazioni.ambito(utente, permesso)`
  di oggi (ADR 0010). Un avviso per permesso è visibile se:
  - `ambito_impianto_id` è valorizzato e l'ambito dell'utente per quel permesso lo **comprende** (ADMIN e ruoli senza
    impianto comprendono tutto);
  - `ambito_impianto_id` è `null` (cosa di tutta la società: tornello, cassa) e l'utente ha il permesso **in almeno un
    impianto**.
  Un avviso per persona è visibile solo all'account dello staff di quella persona (`utente.personaId()`).
- **R3 · Permesso tolto.** Chi perde il permesso (o l'ambito) non vede più quegli avvisi dalla richiesta successiva,
  **compresi quelli già letti**; chi lo riceve vede da subito anche quelli creati prima (se non scaduti né cancellati).
  Le sue letture restano nel database e non contano più. Un account disattivato non legge nulla (come oggi).
- **R4 · Chi causa l'evento non si avvisa.** Un avviso per permesso porta l'`autore_persona_id` (oggi solo le richieste
  dei turni): l'autore non lo vede anche se ha il permesso (un coordinatore che chiede un cambio per sé non riceve
  «… chiede un cambio orario»).
- **R5 · Privacy nel backend.** Il testo di un avviso contiene solo dati che chi ha il permesso destinatario vede già
  (nome della persona sotto controllo e motivo solo a chi ha «Clienti» o «Braccialetti e ban»). Per questo il
  destinatario di un tipo si sceglie **solo tra i permessi ammessi** (§3.1), mai uno qualsiasi.

### Letture

- **R6 · Per account.** Letto/da leggere vale per account (`avviso_staff_lettura`): se un coordinatore legge «Giulia
  chiede un cambio», per l'altro coordinatore resta da leggere.
- **R7 · Quando è letto.** Aprire la tendina **non** segna niente. Un avviso diventa letto: al tocco sull'avviso (che porta
  alla sua schermata), con «Segna tutti come letti», con «Apri la scheda» nel fumetto. Chiudere il fumetto con la «×»
  **non** lo segna (resta nella campanella).
- **R8 · Idempotenza.** Segnare letto un avviso già letto non cambia `letto_il`. Un avviso non visibile all'utente (o
  inesistente) dà **404**, non 403 (non si rivela che esiste).
- **R9 · «Segna tutti».** Segna letti tutti gli avvisi visibili e da leggere creati **fino all'istante `fino`** (di solito
  l'`ora` dell'ultimo riepilogo): un avviso arrivato nel frattempo resta da leggere.

### Creazione, doppioni, ritiro

- **R10 · Niente doppioni.** Ogni avviso ha una `chiave` unica costruita dalla sorgente (§3.2). Una seconda creazione
  con la stessa chiave non fa nulla (non aggiorna, non riporta a «da leggere»).
- **R11 · Dopo il commit.** Una sorgente che crea o ritira un avviso dentro una transazione agisce **dopo il commit**, in
  una transazione propria: se l'operazione fallisce l'avviso non nasce; se il salvataggio dell'avviso fallisce, l'errore
  va nel log e **l'operazione resta riuscita** (un avviso non fa mai fallire un pagamento, una richiesta, un passaggio).
- **R12 · Ritiro.** Un avviso che non serve più **sparisce per tutti** (anche dai «Già letti»): la richiesta è stata
  gestita, annullata o è passata alla fase successiva; il turno non è più scoperto; la cassa è stata chiusa.
- **R13 · Scadenza.** Un avviso con `scade_il` passato non si mostra più (né da leggere né letto). Oggi lo usa solo il
  turno scoperto (scade alla fine del turno).

### Impostazioni e conservazione

- **R14 · Spegnere un tipo.** Con un tipo spento non nascono avvisi nuovi di quel tipo e quelli esistenti **non si
  mostrano** (né nella campanella né nel conteggio né nel fumetto); riaccendendolo ricompaiono quelli non ancora
  cancellati. Di partenza tutti accesi.
- **R15 · Cambiare il destinatario.** Vale per gli avvisi **creati da quel momento**; quelli esistenti tengono il
  permesso con cui sono nati.
- **R16 · Conservazione.** Ogni notte si cancellano gli avvisi creati da più di `conservazione_giorni` (di partenza **90**,
  da 7 a 365), letti o no, con le loro letture.
- **R17 · I «Da fare» non sono avvisi.** Richieste da gestire e avvisi della cassa sono **conteggi dal vivo** del modulo
  che li possiede (D1): calano quando la cosa è fatta, non quando si legge; non si spengono da Impostazioni › Notifiche
  (la cassa ha già «Avviso cassa aperta da» = 0 per «mai»).

### Aggiornamento

- **R18 · Interrogazione leggera.** Il frontend chiede il riepilogo ogni `aggiornaTraSecondi` indicati dal server:
  **15 s** se l'utente riceve un tipo `URGENTE` acceso (oggi: ha il permesso destinatario di «Persona sotto
  controllo»), altrimenti **30 s**. Si chiede anche subito all'avvio, a ogni cambio di pagina e quando la finestra torna
  visibile; con la finestra nascosta (`document.hidden`) non si chiede. Niente SSE in fase 1.
- **R19 · Fumetto.** Il riepilogo restituisce gli avvisi `URGENTE` da leggere creati **dopo** l'istante `dopo` (il campo
  `ora` del riepilogo precedente, orologio del server). Al primo riepilogo dopo il login non si passa `dopo`: nessun
  fumetto per i passaggi già avvenuti (come oggi), ma restano nella campanella.
- **R20 · Una sola interrogazione.** `Segnalazioni.svelte` non chiama più `/api/accessi/segnalazioni`: legge i
  `nuoviUrgenti` del riepilogo. L'endpoint `/api/accessi/segnalazioni` resta com'è (nessuno lo toglie in questa fase).

## 3. Backend

### 3.1 Tipi di avviso (enum pubblico `notifiche.TipoAvviso`)

| Tipo | Nome (Impostazioni) | Categoria | Destinatario | Di partenza | Ammessi | Giorni |
|---|---|---|---|---|---|---|
| `RICHIESTA_DA_GESTIRE` | Richieste dei turni da gestire | `SERVIZIO` | permesso · impianto del turno | `APPROVAZIONI` | `APPROVAZIONI`, `PIANIFICAZIONE` | – |
| `RICHIESTA_PER_TE` | Richieste rivolte a te | `SERVIZIO` | persona (il collega indicato) | – | – | – |
| `RICHIESTA_DECISA` | Le tue richieste decise | `SERVIZIO` | persona (chi ha chiesto) | – | – | – |
| `TURNO_SCOPERTO` | Turni scoperti nei prossimi giorni | `SERVIZIO` | permesso · impianto del turno | `PIANIFICAZIONE` | `PIANIFICAZIONE`, `APPROVAZIONI` | 1–14, di partenza 3 |
| `PERSONA_SOTTO_CONTROLLO` | Passaggi di persone sotto controllo | `URGENTE` | permesso · tutta la società | `CLIENTI` | `CLIENTI`, `BRACCIALETTI` | – |
| `CASSA_APERTA_DA_TROPPO` | Cassa aperta da troppo | `SERVIZIO` | permesso · tutta la società | `PAGAMENTI` | `PAGAMENTI`, `PAGAMENTI_ANNULLA` | – (ore nelle impostazioni della cassa) |

`PROMOZIONALE` esiste nel check della colonna ma nessun tipo lo usa in fase 1.

### 3.2 Sorgenti (chi crea, quando, con che testo)

Formato comune: `turno` = «gio 17/12 · 17:00–20:00 · {nome postazione}» (giorno breve italiano, data `dd/MM`, orario
del turno; postazione eliminata → la copia del nome). `luogo` = nome dell'impianto (dal modulo `struttura`), dove c'è.

**S1 · `staff`, richieste dei turni** (`RichiesteService`, dopo ogni cambio di stato; `oggetto_id` = id della richiesta).

| Quando | Tipo | Chiave | Titolo | Testo | Collegamento |
|---|---|---|---|---|---|
| Cambio orario creato | `RICHIESTA_DA_GESTIRE` | `RICHIESTA_DA_GESTIRE:{id}:APPROVARE` | «{Richiedente} chiede un cambio orario» | `turno` + « · nuovo orario 18:00–20:00» | `approva`, `{id}` |
| Sostituzione aperta a tutti creata, o il collega indicato la rifiuta | `RICHIESTA_DA_GESTIRE` | `…:{id}:APERTA` | «{Richiedente} cerca un sostituto» | `turno` | `approva`, `{id}` |
| Il collega accetta (sostituzione o scambio) e la richiesta va in attesa di approvazione | `RICHIESTA_DA_GESTIRE` | `…:{id}:APPROVARE` | sostituzione: «{Collega} prende il turno di {Richiedente}»; scambio: «{Richiedente} e {Collega} chiedono uno scambio» | `turno` | `approva`, `{id}` |
| Sostituzione o scambio rivolti a un collega preciso (alla creazione) | `RICHIESTA_PER_TE` | `RICHIESTA_PER_TE:{id}:{collegaPersonaId}` | «{Richiedente} ti chiede una sostituzione» / «{Richiedente} ti propone uno scambio» | `turno` | `richieste`, `{id}` |
| Il coordinatore propone la sostituzione a un collega | `RICHIESTA_PER_TE` | idem | «Ti è proposta una sostituzione» | `turno` | `richieste`, `{id}` |
| Approvata (anche la proposta del coordinatore accettata dal collega) | `RICHIESTA_DECISA` | `RICHIESTA_DECISA:{id}` | «La tua richiesta è stata approvata» | `turno` | `richieste`, `{id}` |
| Chiusa «senza sostituto» | `RICHIESTA_DECISA` | idem | «Nessun sostituto: il turno resta da assegnare» | `turno` | `richieste`, `{id}` |
| Respinta (vecchio stato) o scambio rifiutato dal collega | `RICHIESTA_DECISA` | idem | «La tua richiesta è stata respinta» / «{Collega} ha rifiutato lo scambio» | `turno` | `richieste`, `{id}` |

- `RICHIESTA_DA_GESTIRE`: `ambito_impianto_id` = impianto del turno, `autore_persona_id` = richiedente (R4).
- **Ritiri (R12):** quando nasce l'avviso di una fase, si ritirano gli altri `RICHIESTA_DA_GESTIRE` della stessa
  richiesta; quando la richiesta si chiude (approvata, senza sostituto, respinta, annullata) si ritirano tutti i
  `RICHIESTA_DA_GESTIRE` e i `RICHIESTA_PER_TE`; quando il collega risponde (accetta o rifiuta) si ritira il suo
  `RICHIESTA_PER_TE`. Il `RICHIESTA_DECISA` non si ritira.
- L'annullamento fatto dal richiedente non crea avvisi (ritira soltanto).

**S2 · `staff`, turni scoperti** (lavoro pianificato, classe `staff.AvvisiTurniScoperti`, metodo `controlla()`).
- Ogni ora (`gestionale.avvisi.turni-scoperti.cron`, di partenza `0 5 * * * *`, Europe/Rome) e all'avvio.
- Turni in programma, **senza persona**, con postazione viva, con data da oggi a oggi + `giorni` (compresi) e non ancora
  finiti. Chiave `TURNO_SCOPERTO:{turnoId}`; `oggetto_id` = turno; `ambito_impianto_id` = impianto del turno;
  `scade_il` = data + ora di fine del turno (Europe/Rome).
- Titolo «Turno scoperto gio 17/12», testo «17:00–20:00 · {postazione}», luogo impianto, collegamento
  `pianifica`, `2026-12-17`.
- **Allineamento:** chiama `Avvisi.allinea(TURNO_SCOPERTO, elenco)`: crea quelli che mancano, ritira quelli del tipo
  che non sono più nell'elenco (turno assegnato, annullato, postazione eliminata). Con il tipo spento non fa nulla.

**S3 · `accessi`, passaggio sotto controllo** (`VerificaAccessi.passa`, quando il passaggio salvato ha `segnalato = true`).
- Chiave `PERSONA_SOTTO_CONTROLLO:{passaggioId}` (un avviso per passaggio, in entrata e in uscita); `oggetto_id` =
  passaggio; ambito `null`; nessun autore; nessuna scadenza.
- Titolo: «{Nome Cognome} · entrata» / «{Nome Cognome} · uscita» se è passato; «{Nome Cognome} · non passato» se il
  tornello l'ha fermato. Braccialetto sotto controllo senza persona: «Braccialetto {codice} · entrata» ecc.
- Testo: «Sotto controllo: {motivo}» (i motivi `…_SOTTO_CONTROLLO` uniti da « · », senza il prefisso «Sotto controllo: »
  già presente nel messaggio). Luogo `null`.
- Collegamento `clienti`, `{personaId}`; senza persona `tornello`, `null`.

**S4 · `cassa`, cassa aperta da troppo** (lavoro pianificato, classe `cassa.AvvisiCassa`, metodo `controlla()`).
- Ogni 10 minuti (`gestionale.avvisi.cassa.cron`, di partenza `0 */10 * * * *`) e all'avvio.
- Sessioni aperte da almeno `ore_avviso` ore (stessa regola di `CassaService.daTroppo`; `ore_avviso` = 0 → nessuna).
  Chiave `CASSA_APERTA_DA_TROPPO:{sessioneId}`, `oggetto_id` = sessione, ambito `null`.
- Titolo «Cassa aperta da più di {ore_avviso} ore» («… da più di 1 ora» con 1); testo ««{nome cassa}» · aperta
  {lun 14/12} alle {08:12}»; collegamento `incassi`, `null`.
- `Avvisi.allinea(CASSA_APERTA_DA_TROPPO, elenco)`: la cassa chiusa fa sparire l'avviso.

### 3.3 Moduli e facciate (un modulo non legge le tabelle di un altro)

- **`notifiche`** dipende solo da `identita` (e `condiviso`). Nuove classi pubbliche:
  - `TipoAvviso` (enum, §3.1, con categoria, nome, descrizione, destinatario `PERMESSO`/`PERSONA`, permesso di partenza,
    permessi ammessi);
  - `Avvisi` (servizio), con almeno:
    ```java
    public record Collegamento(String sezione, String rif) {}
    public record NuovoAvviso(String chiave, UUID oggettoId, String titolo, String testo, String luogo,
                              Collegamento collegamento, UUID ambitoImpiantoId, UUID perPersonaId,
                              UUID autorePersonaId, Instant scadeIl) {}
    public void crea(TipoAvviso tipo, NuovoAvviso a);            // R10, R11, R14; il permesso lo prende dalle impostazioni
    public void ritira(TipoAvviso tipo, UUID oggettoId);         // R12; tutti gli avvisi del tipo con quell'oggetto
    public void ritira(TipoAvviso tipo, String chiave);
    public void allinea(TipoAvviso tipo, List<NuovoAvviso> attuali); // crea i mancanti, ritira gli altri del tipo
    public boolean acceso(TipoAvviso tipo);
    public int giorni(TipoAvviso tipo);                          // TURNO_SCOPERTO
    ```
    Per un tipo a persona `perPersonaId` è obbligatorio e `ambitoImpiantoId` è ignorato; per un tipo a permesso il
    contrario. Le firme possono cambiare nei nomi dei parametri, non nel comportamento.
  - `FonteDaFare` (interfaccia, come `FonteAnnullamenti`): `List<VoceDaFare> voci(Utente u)`, con
    `public record VoceDaFare(String codice, String etichetta, int numero, String sezione, String azione)`. Restituisce
    la voce solo se l'utente ha il permesso, anche con `numero = 0`.
  - Interni: entità, repository, `AvvisiController`, `AvvisiService`, pulizia notturna (`gestionale.avvisi.pulizia.cron`,
    di partenza `0 20 3 * * *`).
- **`staff`** implementa `FonteDaFare` (codice `RICHIESTE_TURNI`, etichetta «Richieste turni», sezione `approva`, azione
  «Da gestire»): richieste negli impianti dove l'utente ha `APPROVAZIONI`, in stato `IN_ATTESA_APPROVAZIONE` più le
  `SOSTITUZIONE` in `IN_ATTESA_COLLEGA` **senza collega** (stesso conteggio di oggi in `App.svelte`). Chiama `Avvisi`
  da `RichiesteService` e da `AvvisiTurniScoperti`.
- **`cassa`** implementa `FonteDaFare` (codice `CASSA`, etichetta «Cassa», sezione `incassi`, azione «Vai alla
  cassa»), solo con `PAGAMENTI`: chiusure da controllare (solo se ha anche `PAGAMENTI_ANNULLA`) + casse aperte da troppo
  (stesso conteggio di oggi). Chiama `Avvisi` da `AvvisiCassa`.
- **`accessi`** chiama `Avvisi.crea` da `VerificaAccessi.passa`.
- Le dipendenze vanno tutte verso `notifiche` (come `Posta`); `ModuliTest` (Spring Modulith) deve restare verde.
  Nessun evento nuovo tra moduli: la chiamata diretta a `Avvisi` con R11 basta (ADR 0039 ammette entrambe).
- `TestGestionale` aggiunge `gestionale.avvisi.turni-scoperti.cron=-`, `gestionale.avvisi.cassa.cron=-`,
  `gestionale.avvisi.pulizia.cron=-` (con `-` non girano neanche all'avvio); i test chiamano `controlla()` a mano.

### 3.4 Migrazione `V56__avvisi_staff.sql` (di massima)

Nomi con `_staff` per non confondersi con `condiviso.Avviso` (l'eccezione 409) e con le future comunicazioni.

```sql
create table avviso_staff (
    id                   uuid primary key default gen_random_uuid(),
    tipo                 varchar(40)  not null,
    categoria            varchar(16)  not null check (categoria in ('SERVIZIO', 'PROMOZIONALE', 'URGENTE')),
    chiave               varchar(160) not null unique,
    oggetto_id           uuid,
    titolo               varchar(160) not null,
    testo                varchar(300),
    luogo                varchar(120),
    collegamento_sezione varchar(40),
    collegamento_rif     varchar(80),
    per_permesso         varchar(40),
    ambito_impianto_id   uuid,                                   -- niente FK: l'impianto è di «struttura»
    per_persona_id       uuid references persona (id) on delete cascade,
    autore_persona_id    uuid,
    creato_il            timestamptz  not null default now(),
    scade_il             timestamptz,
    check ((per_permesso is null) <> (per_persona_id is null))
);
create index on avviso_staff (creato_il desc);
create index on avviso_staff (per_persona_id);
create index on avviso_staff (tipo, oggetto_id);

create table avviso_staff_lettura (
    avviso_id  uuid not null references avviso_staff (id) on delete cascade,
    account_id uuid not null references account (id) on delete cascade,
    letto_il   timestamptz not null,
    primary key (avviso_id, account_id)
);

create table impostazione_avviso_staff (
    tipo     varchar(40) primary key,
    acceso   boolean not null default true,
    permesso varchar(40),              -- null per i tipi a persona
    giorni   integer                   -- solo TURNO_SCOPERTO, 1–14
);
insert into impostazione_avviso_staff values
    ('RICHIESTA_DA_GESTIRE', true, 'APPROVAZIONI', null), ('RICHIESTA_PER_TE', true, null, null),
    ('RICHIESTA_DECISA', true, null, null), ('TURNO_SCOPERTO', true, 'PIANIFICAZIONE', 3),
    ('PERSONA_SOTTO_CONTROLLO', true, 'CLIENTI', null), ('CASSA_APERTA_DA_TROPPO', true, 'PAGAMENTI', null);

create table impostazioni_avvisi_staff (
    id                   integer primary key default 1 check (id = 1),
    conservazione_giorni integer not null default 90 check (conservazione_giorni between 7 and 365)
);
insert into impostazioni_avvisi_staff (id) values (1);
```

Nessun permesso nuovo (vedere i propri avvisi non è un permesso; le impostazioni con `IMPOSTAZIONI`).
Rispetto alla tabella dell'ADR 0039: `per_persona_id` al posto di `per_account_id` (le sorgenti conoscono la persona; un
account famiglia non usa mai queste API, ADR 0027), `autore_persona_id` e `oggetto_id` in più, `archiviato_il` rimandato
alla fase con la pagina completa. `documentazione` aggiorna `modello-dati.md` e la tabella dell'ADR.

### 3.5 Contratti API (prefisso `/api/avvisi`, qualsiasi account dello staff autenticato salvo dove indicato)

**DTO**

```ts
AvvisoDto = { id: string, tipo: TipoAvviso, categoria: 'SERVIZIO' | 'PROMOZIONALE' | 'URGENTE',
              titolo: string, testo: string | null, luogo: string | null, creatoIl: string /* Instant */,
              letto: boolean, lettoIl: string | null,
              collegamento: { sezione: string, rif: string | null } | null }
VoceDaFare = { codice: 'RICHIESTE_TURNI' | 'CASSA', etichetta: string, numero: number, sezione: string, azione: string }
```

- **`GET /api/avvisi/riepilogo?dopo={Instant}`** (`dopo` facoltativo) → `200`
  `{ ora, daLeggere, urgentiDaLeggere, daFare: VoceDaFare[], nuoviUrgenti: AvvisoDto[], aggiornaTraSecondi }`
  - `ora`: istante del server; `daLeggere`: avvisi visibili, accesi, non scaduti e non letti dall'account;
    `urgentiDaLeggere`: quanti di questi sono `URGENTE`;
  - `daFare`: voci di tutte le `FonteDaFare`, nell'ordine `RICHIESTE_TURNI`, `CASSA`, solo quelle con il permesso;
  - `nuoviUrgenti`: `URGENTE` da leggere creati **dopo** `dopo`, dal più recente, al massimo 6; `[]` senza `dopo`;
  - `aggiornaTraSecondi`: 15 o 30 (R18).
- **`GET /api/avvisi`** → `200` `{ daLeggere: AvvisoDto[], altriDaLeggere: number, giaLetti: AvvisoDto[] }`
  - `daLeggere`: i 50 più recenti per `creatoIl`; `altriDaLeggere`: quanti restano oltre i 50;
  - `giaLetti`: al massimo 10, letti dall'account negli ultimi **14 giorni**, dal più recente per `creatoIl`.
- **`POST /api/avvisi/{id}/letto`** → `204`. Non visibile o inesistente → `404` («Avviso non trovato.»).
- **`POST /api/avvisi/letti`** con `{ fino?: Instant }` (senza: adesso) → `200` `{ segnati: number }` (R9).
- **`GET /api/avvisi/impostazioni`** · `IMPOSTAZIONI` → `200`
  `{ conservazioneGiorni, tipi: [{ tipo, nome, descrizione, categoria, destinatario: 'PERMESSO' | 'PERSONA', acceso,
  permesso: string | null, permessiAmmessi: [{ codice, nome }], giorni: number | null }] }` nell'ordine della §3.1.
- **`PUT /api/avvisi/impostazioni`** · `IMPOSTAZIONI`, stesso corpo (contano `conservazioneGiorni` e, per ogni tipo,
  `acceso`, `permesso`, `giorni`; un tipo mancante resta com'è) → `200` impostazioni salvate. Errori `400`, su due righe:
  - tipo sconosciuto: «Non si può salvare: il tipo di avviso «{tipo}» non esiste.\nRicarica la pagina: l'elenco dei tipi
    viene dal programma.»
  - permesso non ammesso: «Non si può salvare: «{nome permesso}» non può ricevere «{nome tipo}».\nScegli uno dei permessi
    proposti: questi avvisi contengono dati che vede solo chi ha quel permesso.»
  - permesso su un tipo a persona: «Non si può scegliere il destinatario di «{nome tipo}».\nLascialo vuoto: questi avvisi
    vanno sempre alla persona interessata.»
  - giorni fuori 1–14: «Non si può salvare: i giorni del turno scoperto vanno da 1 a 14.\nScrivi un numero tra 1 e 14:
    è quanti giorni prima del turno arriva l'avviso.»
  - conservazione fuori 7–365: «Non si può salvare: la conservazione va da 7 a 365 giorni.\nScrivi un numero tra 7 e
    365: dopo, gli avvisi si cancellano da soli.»
  - Senza `IMPOSTAZIONI` → `403` su GET e PUT.

## 4. Dati demo `V1037__dati_demo_avvisi.sql` (solo persone inventate, istanti relativi a `now()`)

Per vedere ogni caso entrando con gli account demo:
- **coordinatore@**: 1 `RICHIESTA_DA_GESTIRE` da leggere su una richiesta aperta già nei dati demo (se non c'è, crearne
  una cambio orario di una persona inventata, tra 2–5 giorni); 1 `TURNO_SCOPERTO` da leggere (un turno scoperto entro 3
  giorni: se i dati demo non ne hanno, aggiungerlo); 1 avviso **già letto** (lettura del coordinatore) di ieri; riga «Da
  fare» con almeno 1 richiesta.
- **segreteria@**: 1 `PERSONA_SOTTO_CONTROLLO` **urgente** da leggere di oggi, su una persona sotto controllo dei dati
  V1008 (titolo «… · entrata», motivo vero di quel blocco); 1 `CASSA_APERTA_DA_TROPPO` da leggere (una sessione aperta
  da più di `ore_avviso`: se non c'è, aprirne una di ieri e, se `ore_avviso` è 0, nessuna modifica alle impostazioni:
  dirlo nel resoconto); riga «Da fare» «Cassa» ≥ 1.
- **staff@**: 1 `RICHIESTA_DECISA` letta («La tua richiesta è stata approvata») e 1 `RICHIESTA_PER_TE` da leggere.
- **admin@**: vede tutto ciò che è a permesso (ambito pieno): serve a provare la tendina piena.
- Uno stato vuoto: un account demo senza avvisi (es. un istruttore) mostra «Niente da gestire.» e «Nessun avviso.».
- Gli avvisi demo usano le stesse chiavi delle sorgenti, così all'avvio i lavori pianificati non li duplicano.
- `documentazione` aggiunge lo scenario in `docs/scenari-demo.md`.

## 5. Interfaccia (variante A)

- **Computer (≥ 1024 px):** pulsante-icona `campana` (nuova icona in `lib/icone.ts`) nella barra laterale a destra del
  marchio, con il `Numerino` comune sull'angolo (cifra da `cifraCampanella`, tono avviso se ci sono urgenti) e
  `aria-label` da `etichettaCampanella`, `aria-expanded`. Il tocco apre la **tendina** ancorata alla campanella
  (larghezza circa 400 px, altezza massima della finestra con scorrimento interno): titolo «Avvisi», a destra
  «Segna tutti come letti» (pulsante quieto con icona, spento se non c'è niente da leggere). Esc, tocco fuori e
  ritocco sulla campanella la chiudono; il fuoco torna alla campanella.
- **Telefono e tablet (< 1024 px):** la campanella sta nella **prima riga** di `BarraPagina`, a sinistra dell'avatar
  (anche nelle pagine senza `BarraPagina`, dove l'intestazione la mette `App.svelte`). Il tocco apre la vista
  `#/avvisi`: `BarraPagina` con titolo «Avvisi», `indietro` «Torna indietro» (torna alla pagina di prima) e l'azione
  icona «Segna tutti come letti».
- **Contenuto (uguale nei due casi):**
  1. «Da fare»: un riquadro per voce con `numero > 0` (etichetta, cifra, «{azione} →» che porta a `#/{sezione}`); nessuna
     voce → «Niente da gestire.».
  2. «Da leggere · N» (`titoloDaLeggere`): righe con icona per tipo, titolo in grassetto, testo, terza riga
     `rigaTre` (luogo · quando), pallino, chevron; gli `URGENTE` con bordo/fondo `oro` (classe `urg` del mockup).
     Vuoto → «Nessun avviso.». Con `altriDaLeggere > 0` una riga finale «e altri N da leggere» senza link.
  3. «Già letti»: stesse righe smorzate, senza pallino; la sezione non compare se è vuota.
  - Tocco su una riga: segna letto (R7), chiude la tendina e va a `indirizzoAvviso`; senza indirizzo la riga non è un
    link (segna solo letto). Ogni riga ha un `aria-label` con titolo e testo.
- **Fumetto oro** (`Segnalazioni.svelte`, stessa grafica di oggi, a destra in basso): mostra i `nuoviUrgenti`
  (`unisciUrgenti`, al massimo 6). Riga «Sotto controllo · {ora}», titolo, testo; «Apri la scheda» (se c'è il
  collegamento) segna letto e apre; la «×» («Chiudi il fumetto: l'avviso resta nella campanella») toglie solo il
  fumetto; sotto, in piccolo, «Resta anche nella campanella».
- **Numerini della barra:** `numerinoDi('approva' | 'incassi')` in `App.svelte` usa `numerinoSezione(daFare, id)`; il
  conto su «Altro» resta la somma come oggi. Dopo un'azione in Approva o Incassi la pagina chiede un aggiornamento del
  riepilogo (niente più conteggi propri in `App.svelte`).
- **Impostazioni › Notifiche** (`#/notifiche-impostazioni`, permesso `IMPOSTAZIONI`, indicizzata in `lib/impostazioni.ts`
  nel gruppo «Sistema»): una card «Avvisi dello staff» con una riga per tipo (interruttore, nome, fumetto «i» con la
  descrizione; per i tipi a permesso una tendina «Chi lo riceve» con i soli `permessiAmmessi`; per il turno scoperto
  «Giorni prima» 1–14), una card «Conservazione» (giorni 7–365) e `BarraSalva`. Errori nella card, su due righe.
- Stato condiviso: `lib/avvisi.svelte.ts` (runes) tiene riepilogo, timer e `aggiorna()`; la logica pura sta in
  `lib/avvisi.ts` (§6).
- Etichette su una riga a 320/390/834/1194/1440 px, chiaro e scuro; un solo `btn-primary` per vista (nella tendina
  nessuno).

## 6. Logica pura del frontend: `frontend/src/lib/avvisi.ts`

Senza Svelte né `fetch`, testabile in node. I tipi stanno in `lib/api.ts` e si riesportano da `lib/avvisi.ts`:

```ts
export type TipoAvviso = 'RICHIESTA_DA_GESTIRE' | 'RICHIESTA_PER_TE' | 'RICHIESTA_DECISA' | 'TURNO_SCOPERTO'
  | 'PERSONA_SOTTO_CONTROLLO' | 'CASSA_APERTA_DA_TROPPO';
export type CategoriaAvviso = 'SERVIZIO' | 'PROMOZIONALE' | 'URGENTE';
export interface CollegamentoAvviso { sezione: string; rif: string | null }
export interface AvvisoStaff { id: string; tipo: TipoAvviso; categoria: CategoriaAvviso; titolo: string;
  testo: string | null; luogo: string | null; creatoIl: string; letto: boolean; lettoIl: string | null;
  collegamento: CollegamentoAvviso | null }
export interface VoceDaFare { codice: string; etichetta: string; numero: number; sezione: string; azione: string }
export interface RiepilogoAvvisi { ora: string; daLeggere: number; urgentiDaLeggere: number; daFare: VoceDaFare[];
  nuoviUrgenti: AvvisoStaff[]; aggiornaTraSecondi: number }
export interface NumerinoSezione { n: number; testo: string; avviso?: boolean }
```

Funzioni esportate (firme esatte):

1. **`cifraCampanella(n: number): string | null`** — `0` o negativo → `null`; 1…99 → `"1"`…`"99"`; oltre → `"99+"`.
   Es.: `cifraCampanella(0)` → `null`; `cifraCampanella(4)` → `"4"`; `cifraCampanella(100)` → `"99+"`.
2. **`etichettaCampanella(daLeggere: number, urgenti: number): string`** —
   `(0, 0)` → `"Avvisi, nessuno da leggere"`; `(1, 0)` → `"Avvisi, 1 da leggere"`; `(4, 1)` →
   `"Avvisi, 4 da leggere, 1 urgente"`; `(5, 2)` → `"Avvisi, 5 da leggere, 2 urgenti"`; `(1200, 0)` →
   `"Avvisi, 1.200 da leggere"` (migliaia col punto, come `numero()`).
3. **`titoloDaLeggere(n: number): string`** — `0` → `"Da leggere"`; `4` → `"Da leggere · 4"`.
4. **`indirizzoAvviso(c: CollegamentoAvviso | null): string | null`** —
   `{sezione:'approva', rif:'r1'}` → `"#/approva/r1"`; `{sezione:'approva', rif:null}` → `"#/approva"`;
   `{sezione:'richieste', rif:'r1'}` → `"#/richieste"`; `{sezione:'pianifica', rif:'2026-12-17'}` →
   `"#/pianifica/2026-12-17"`; `{sezione:'pianifica', rif:null}` → `"#/pianifica"`; `{sezione:'clienti', rif:'p1'}` →
   `"#/clienti/p1"`; `{sezione:'clienti', rif:null}` → `"#/clienti"`; `{sezione:'incassi', …}` → `"#/incassi"`;
   `{sezione:'tornello', …}` → `"#/tornello"`; sezione sconosciuta (`'boh'`) → `null`; `null` → `null`.
5. **`quandoAvviso(creatoIl: string, ora: Date): string`** — ora di Roma. Stesso giorno di `ora` (a Roma) → `"HH:MM"`;
   altro giorno dello stesso anno → `"{gio breve} dd/MM · HH:MM"`; altro anno → `"dd/MM/yyyy · HH:MM"`.
   Con `ora = new Date('2026-12-15T17:00:00Z')`: `'2026-12-15T15:42:00Z'` → `"16:42"`;
   `'2026-12-14T17:20:00Z'` → `"lun 14/12 · 18:20"`; `'2026-12-14T23:30:00Z'` → `"00:30"` (a Roma è già il 15);
   con `ora = new Date('2027-01-02T10:00:00Z')`: `'2026-12-30T10:00:00Z'` → `"30/12/2026 · 11:00"`.
6. **`rigaTre(a: Pick<AvvisoStaff, 'luogo' | 'creatoIl'>, ora: Date): string`** — con luogo `"{luogo} · {quando}"`,
   senza solo `quando`. Es.: `({luogo:'Piscina', creatoIl:'2026-12-15T15:30:00Z'}, ora del punto 5)` →
   `"Piscina · 16:30"`; `({luogo:null, creatoIl:'2026-12-14T17:20:00Z'}, …)` → `"lun 14/12 · 18:20"`.
7. **`vociDaFareVisibili(voci: VoceDaFare[]): VoceDaFare[]`** — solo `numero > 0`, nello stesso ordine.
8. **`numerinoSezione(voci: VoceDaFare[], sezione: string): NumerinoSezione | null`** — la voce con quella `sezione` e
   `numero > 0`, altrimenti `null`. `'approva'` → `{ n, testo: quanti(n, 'richiesta da gestire', 'richieste da gestire') }`
   (`"1 richiesta da gestire"`, `"3 richieste da gestire"`); `'incassi'` → `{ n, testo: quanti(n, 'avviso della cassa',
   'avvisi della cassa'), avviso: true }`; altre sezioni con voce → `{ n, testo: "{n} da fare" }`.
9. **`unisciUrgenti(attuali: AvvisoStaff[], nuovi: AvvisoStaff[], massimo?: number): AvvisoStaff[]`** — `massimo` di
   partenza 6. Unisce senza doppioni per `id` (vince la versione in `nuovi`), ordina per `creatoIl` decrescente, tiene i
   primi `massimo`. Es.: attuali `[b(10:00)]`, nuovi `[c(10:05), b(10:00)]` → `[c, b]`; 8 avvisi → i 6 più recenti.
10. **`togliAvviso(elenco: AvvisoStaff[], id: string): AvvisoStaff[]`** — l'elenco senza quell'`id` (nuovo array; id
    assente → copia uguale).
11. **`attesaProssima(r: Pick<RiepilogoAvvisi, 'aggiornaTraSecondi'> | null, nascosta: boolean): number | null`** —
    millisecondi prima del prossimo riepilogo: `nascosta` → `null`; `r = null` → `30000`;
    altrimenti `aggiornaTraSecondi * 1000` limitato tra `15000` e `60000` (`{aggiornaTraSecondi: 5}` → `15000`,
    `{aggiornaTraSecondi: 15}` → `15000`, `{aggiornaTraSecondi: 30}` → `30000`, `{aggiornaTraSecondi: 600}` → `60000`).
12. **`segnaLettoInLocale(dati: { daLeggere: AvvisoStaff[]; giaLetti: AvvisoStaff[] }, id: string, ora: string):
    { daLeggere: AvvisoStaff[]; giaLetti: AvvisoStaff[] }`** — sposta l'avviso da `daLeggere` in testa a `giaLetti` con
    `letto: true` e `lettoIl: ora`; se è già in `giaLetti` o non c'è, restituisce copie uguali. Non tocca l'input.

`lib/avvisi.test.ts` (dell'implementatore) e `lib/avvisi.scatolanera.test.ts` (del tester) coprono gli esempi sopra.

## 7. Casi per il tester (scatola nera)

**Backend (MockMvc / `TestGestionale`, account demo o creati nel test; ripristinare impostazioni e permessi in `finally`)**

1. **Richiesta nuova → coordinatore.** Staff crea un cambio orario su un suo turno futuro dell'impianto X → il
   coordinatore con `APPROVAZIONI` su X vede in `GET /api/avvisi` un `RICHIESTA_DA_GESTIRE` da leggere, collegamento
   `approva`/{id}, e `riepilogo.daLeggere` cresce di 1; un coordinatore con `APPROVAZIONI` solo sull'impianto Y non lo
   vede; chi ha solo `TURNI` non lo vede; ADMIN lo vede.
2. **Autore escluso (R4).** Un coordinatore con `APPROVAZIONI` e un turno suo chiede un cambio: lui non vede l'avviso,
   l'altro coordinatore sì.
3. **Fasi e ritiro.** Sostituzione aperta → avviso «cerca un sostituto»; un collega accetta → quello sparisce e nasce
   «{Collega} prende il turno di …»; il coordinatore approva → nessun `RICHIESTA_DA_GESTIRE` resta per quella richiesta
   (neanche tra i letti) e il richiedente ha `RICHIESTA_DECISA` «La tua richiesta è stata approvata».
4. **Rivolta a te.** Sostituzione a un collega indicato → solo lui ha `RICHIESTA_PER_TE`, nessun coordinatore ha
   `RICHIESTA_DA_GESTIRE`; il collega rifiuta → il suo avviso sparisce e i coordinatori ricevono «cerca un sostituto».
5. **Annullata.** Il richiedente annulla → spariscono gli avvisi della richiesta, nessun `RICHIESTA_DECISA`.
6. **Senza sostituto.** → `RICHIESTA_DECISA` «Nessun sostituto: il turno resta da assegnare»; poi
   `AvvisiTurniScoperti.controlla()` crea `TURNO_SCOPERTO` se il turno è entro i giorni impostati.
7. **Turno scoperto e allineamento.** Turno scoperto tra 2 giorni, giorni = 3 → `controlla()` crea 1 avviso per
   `PIANIFICAZIONE` dell'impianto; un secondo `controlla()` non lo duplica; assegnato il turno, `controlla()` lo ritira;
   turno tra 5 giorni → nessun avviso; con giorni = 7 → sì.
8. **Sotto controllo.** Persona con blocco `SORVEGLIANZA`, `POST /api/accessi/passaggi` → chi ha `CLIENTI` vede un
   `PERSONA_SOTTO_CONTROLLO` `URGENTE` con titolo «{Nome Cognome} · entrata» e collegamento `clienti`/{personaId}; chi ha
   solo `TURNI` no (`GET /api/avvisi` non lo contiene e `POST /{id}/letto` dà 404); due passaggi → due avvisi.
9. **Fumetto (R19).** `riepilogo` senza `dopo` → `nuoviUrgenti = []`; con `dopo = ora` precedente e un passaggio dopo →
   1 elemento; dopo `POST /{id}/letto` non compare più in `nuoviUrgenti` con lo stesso `dopo`.
   `aggiornaTraSecondi` = 15 per chi ha `CLIENTI`, 30 per chi ha solo `TURNI`.
10. **Cassa.** `ore_avviso = 2`, una sessione aperta da 3 ore (orologio di prova) → `AvvisiCassa.controlla()` crea
    l'avviso per `PAGAMENTI`; chiusa la cassa, `controlla()` lo ritira; `ore_avviso = 0` → nessun avviso.
11. **Da fare.** `riepilogo.daFare` per il coordinatore contiene `RICHIESTE_TURNI` con lo stesso numero di richieste
    `IN_ATTESA_APPROVAZIONE` + sostituzioni aperte senza collega dei suoi impianti; per segreteria contiene `CASSA`;
    per lo staff senza permessi è `[]`; segnare letti gli avvisi **non** cambia `daFare`.
12. **Letture per account (R6, R8, R9).** Il coordinatore A segna letto → per B resta da leggere; segnare due volte →
    `204` e `lettoIl` invariato; `POST /letti` con `fino` precedente a un avviso più nuovo lascia quello da leggere e
    restituisce `segnati` giusto.
13. **Permesso tolto (R3).** Tolto `APPROVAZIONI` al ruolo del coordinatore → gli avvisi `RICHIESTA_DA_GESTIRE`
    (letti e no) spariscono da `GET /api/avvisi` e dal conteggio; ridato → ricompaiono.
14. **Tipo spento (R14).** `PUT impostazioni` con `PERSONA_SOTTO_CONTROLLO` spento → gli esistenti non si vedono e un
    nuovo passaggio non crea avvisi; riacceso → ricompaiono quelli vecchi, non quello del passaggio a tipo spento.
15. **Destinatario cambiato (R15).** `TURNO_SCOPERTO` → `APPROVAZIONI`: gli avvisi nuovi vanno a chi ha
    `APPROVAZIONI`, quelli vecchi restano a `PIANIFICAZIONE`.
16. **Validazione impostazioni.** Ogni caso `400` della §3.5 con il testo su due righe; `PUT`/`GET` senza
    `IMPOSTAZIONI` → `403`.
17. **Niente doppioni (R10).** Due `Avvisi.crea` con la stessa chiave → un solo avviso.
18. **Operazione che fallisce (R11).** Un'approvazione che finisce in `409` non crea `RICHIESTA_DECISA` e non ritira nulla.
19. **Limiti della tendina.** 55 avvisi da leggere → `daLeggere` 50, `altriDaLeggere` 5; un avviso letto 20 giorni fa
    non è in `giaLetti`; più di 10 letti recenti → 10.
20. **Conservazione (R16) e scadenza (R13).** Avviso creato 100 giorni fa (con `conservazioneGiorni` 90) → la pulizia
    lo cancella con le letture; un `TURNO_SCOPERTO` dopo la fine del turno non si vede più.

**Frontend (logica pura):** tutti gli esempi della §6, più: `etichettaCampanella` con `urgenti > daLeggere` non si
usa (non serve testarlo); `quandoAvviso` a cavallo della mezzanotte di Roma e del cambio d'ora (es. `2026-10-25`).

## 8. Lotti e file condivisi

- **Lotto backend** (`backend`): V56, V1037, `notifiche` (Avvisi, TipoAvviso, FonteDaFare, controller, pulizia),
  sorgenti in `staff`, `accessi`, `cassa`, `TestGestionale`, test d'integrazione → `scripts/verifica backend`.
- **Lotto frontend** (`frontend`, in parallelo sui contratti della §3.5): `lib/avvisi.ts` + test, `lib/avvisi.svelte.ts`,
  `components/Campanella.svelte`, `components/TendinaAvvisi.svelte` (contenuto comune a tendina e vista `#/avvisi`),
  `routes/Avvisi.svelte`, `routes/ImpostazioniNotifiche.svelte`, icona `campana`, `Segnalazioni.svelte` riscritto,
  `Pianifica.svelte` che apre la settimana di `#/pianifica/{giorno}` → `scripts/verifica frontend`.
- **File condivisi toccati:** `App.svelte` (sezioni `avvisi` e `notifiche-impostazioni`, campanella nel marchio,
  `numerinoDi`, via `contaAvvisiCassa`/`daApprovare`), `lib/api.ts`, `components/BarraPagina.svelte`,
  `lib/impostazioni.ts`, `lib/icone.ts`, forse `app.css`; documenti: `docs/modello-dati.md`, `docs/architettura.md`,
  `docs/scenari-demo.md`, `docs/design-system/navigazione-e-fogli.md`, `docs/design-system/aree/impostazioni.md`,
  tabella del modello nell'ADR 0039.
- Ordine: backend e frontend insieme; poi «pronto per i test» nell'issue #68 → test incrociati di Antigravity →
  `qa-visuale` (tendina aperta su PC chiaro, `#/avvisi` su telefono scuro, fumetto, stato vuoto) → `documentazione` →
  `revisore`.

## 9. Decisioni dell'utente (15/12/2026)

L'utente ha confermato tutte le raccomandazioni qui sotto e le scelte dell'architetto del resto del brief (nomi
`avviso_staff*`, destinatario per persona con autore escluso, elenco chiuso dei permessi ammessi, Impostazioni ›
Notifiche già in fase 1). Valgono come scritte.

1. **Chi riceve «sotto controllo».** Oggi: il fumetto lo vede chi ha «Clienti» **o** «Braccialetti e ban». Cambia: un
   avviso ha un solo permesso destinatario. Raccomando **«Clienti»** di partenza (è chi vede la scheda e il motivo),
   con «Braccialetti e ban» come alternativa in Impostazioni › Notifiche. Nei ruoli di sistema le due cose coincidono.
2. **Richieste rivolte a un collega.** Oggi: il collega indicato lo scopre solo aprendo «Le mie richieste». Cambia: un
   avviso «… ti chiede una sostituzione» (tipo `RICHIESTA_PER_TE`, non nell'ADR alla lettera). Raccomando **sì**: è
   l'unico modo perché la richiesta arrivi al coordinatore senza solleciti a voce.
3. **Avvisi superati.** Oggi: non esistono. Cambia: quando la cosa è risolta (richiesta gestita, turno coperto, cassa
   chiusa) l'avviso **sparisce anche dai già letti**. Raccomando sì: la campanella non deve mostrare cose che non sono
   più vere; lo storico vero resta nelle richieste e nei passaggi.
4. **Quanto mostra la tendina.** Raccomando: tutti i «da leggere» fino a 50 (con «e altri N»), i «già letti» degli
   ultimi 14 giorni fino a 10; conservazione 90 giorni anche per i non letti.
5. **L'amministratore vede tutto.** Con i permessi dal vivo l'admin (ambito pieno) riceve ogni avviso a permesso di
   ogni impianto. Raccomando di lasciarlo così in fase 1 (coerente con ADR 0010); le preferenze per persona sono già
   nell'elenco «Cosa resta fuori» dell'ADR.
6. **Turno scoperto.** Raccomando 3 giorni di partenza, controllo ogni ora, destinatario «Pianificazione».
