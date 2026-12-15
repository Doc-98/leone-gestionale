# 0039 · Notifiche: avvisi per lo staff, comunicazioni alle famiglie, canali collegabili

**Stato:** accettata il 15/12/2026. L'utente ha confermato le scelte D1–D6 come proposte qui sotto (raccomandazioni
dell'architetto). Si consegna in fasi: fase 1 la campanella per lo staff, poi registro unico, modelli e avvisi alle famiglie.

**Avanzamento.** Fase 1 applicata (V56, V1037): campanella dello staff con sei tipi di avviso, riga «Da fare», Impostazioni › Notifiche,
vista `#/avvisi` su telefono e tablet. Il resto (registro unico, coda e riprova, consensi, modelli, comunicazioni alle famiglie) è da fare.

**Contesto.**

- Il modulo `notifiche` oggi è solo `Posta`: invio email sincrono, registro `email_inviata` (inviata, non inviata,
  senza email, errore), nessuna coda e nessuna riprova. Lo usano promemoria (ADR 0013), liste d'attesa (ADR 0015),
  campagne (ADR 0026) e ricevute.
- I testi stanno in tre forme diverse: regole dei promemoria con segnaposto propri, testo libero a ogni invio con solo
  `{nome}` (liste d'attesa), colonne di `ImpostazioniCampagne` con altri segnaposto; il testo delle ricevute è nel codice.
- I destinatari passano quasi sempre da `identita.Persone.destinatari()` (tutori con «comunicazioni», altrimenti la
  persona), ma `ScorrimentoService` ne ha una versione sua e le ricevute usano l'intestatario o un indirizzo libero.
- I consensi (`clienti/Consenso`, ADR 0014) si registrano ma nessun invio li guarda. Non c'è distinzione tra
  comunicazione di servizio e promozionale.
- Lo staff non ha un posto dove arrivano gli avvisi: due numerini scritti a mano in `App.svelte` (richieste da
  gestire, avvisi della cassa) con logiche diverse, e «sotto controllo» (ADR 0011) che interroga il server ogni 15 s
  senza ricordare cosa è stato visto.
- Gli unici eventi tra moduli vengono da `pagamenti` (`RataPagata`, `PagamentoAnnullato`, `Saldato`). Scadenze, liste
  d'attesa, richieste dei turni e tornello non avvisano nessuno.
- Regola di prodotto: ogni automatismo si accende e si spegne. Liste d'attesa e campagne hanno scelto «nessun invio
  automatico, decide la segreteria».
- Pratica del settore: email come canale di base; SMS (circa 8–9 centesimi) e WhatsApp Business (fornitore,
  approvazione Meta, modelli approvati) come canali a pagamento; push solo con un'app; per lo staff un centro notifiche
  interno è la norma. Servizio senza consenso (contratto), promozionale con consenso e disiscrizione facile, ai minori
  si scrive al tutore.

**Decisione.**

1. **Due cose distinte nel modulo `notifiche`.**
   - **Avvisi** per lo staff, dentro il gestionale: «da leggere», letti, archiviati. Non escono dal programma.
   - **Comunicazioni** verso l'esterno (famiglie, clienti, e lo staff per email quando serve): un messaggio su un
     canale, con il suo esito nel registro.
   Le due cose condividono il tipo (es. `RICHIESTA_TURNO`, `SCADENZA_CERTIFICATO`, `LEZIONE_ANNULLATA`) e la
   **categoria** (`SERVIZIO`, `PROMOZIONALE`, `URGENTE`).

2. **Centro notifiche dello staff** (fase 1). Una campanella nella barra con il numero «da leggere», un pannello con
   gli avvisi più recenti, ognuno con un collegamento alla schermata giusta; «segna come letto», «segna tutti».
   - **Chi lo vede (D2):** un avviso è indirizzato a un **permesso con ambito** (es. gestire i turni · Piscina) o a un
     account preciso (es. chi ha fatto la richiesta). Il server calcola a ogni lettura chi ha quel permesso oggi, così un
     ruolo cambiato vale subito (ADR 0010) e un dato personale non arriva a chi non ha il permesso. Le letture si
     salvano per account.
   - **I numerini «da fare» (D1):** richieste da gestire e avvisi della cassa restano conteggi calcolati dal vivo dal
     modulo che li possiede (spariscono quando la cosa è fatta, non quando si legge). Il centro li mostra in una riga
     «Da fare» in cima, letti da un unico endpoint di riepilogo, così `App.svelte` non ha più due logiche scritte a mano.
   - **Niente doppioni:** ogni avviso ha una chiave (tipo + oggetto + giorno); la stessa chiave non crea un secondo avviso.
   - **Aggiornamento:** interrogazione leggera del riepilogo; il server dice ogni quanto richiederlo (`aggiornaTraSecondi`) e la
     finestra nascosta non chiede. Server push (SSE) solo se servirà davvero. *(applicato: stessa interrogazione per il fumetto degli urgenti al banco)*
   - Ogni tipo di avviso si accende e si spegne in Impostazioni › Notifiche; il destinatario di partenza (il permesso) si
     può cambiare. *(applicato: elenco chiuso di permessi ammessi per tipo in `TipoAvviso`; servono `IMPOSTAZIONI`)*

3. **Comunicazioni con registro unico, coda e riprova** (fase 2).
   - `Posta.invia` resta come porta d'ingresso per non toccare i moduli che la usano, ma dietro c'è un **canale**:
     l'interfaccia `Canale` (in `notifiche`) con oggi la sola implementazione `EMAIL`. SMS, WhatsApp e push sono
     implementazioni future, da collegare a un fornitore scelto dalla società; nessuno si costruisce ora.
   - **Registro unico:** la tabella `email_inviata` si allarga (nuove colonne, nessuna tabella nuova da migrare):
     `canale`, `tipo`, `categoria`, `origine` (modulo e id della cosa), `tentativi`, `prossimo_tentativo`. Lo storico di
     oggi resta valido.
   - **Coda e riprova (D6):** l'invio diventa asincrono dopo il commit; un errore temporaneo (server SMTP che non
     risponde) si riprova fino a 3 volte; un errore definitivo (indirizzo rifiutato) no. Lo stato «non consegnato» si
     vede in una pagina «Comunicazioni» con «Riprova» a mano.
   - **«Avvisata a voce»** si registra nello stesso registro con canale `A_VOCE` (oggi è fatto due volte, in liste
     d'attesa e campagne): la scheda del cliente mostra tutti i contatti in un posto solo. Gli storici di dominio
     (`AttesaEvento`, `RichiestaEvento`, `invio_promemoria`) restano dove sono: raccontano la pratica, non il messaggio.

4. **Destinatari e consensi** (fase 2, D4).
   - Un solo punto decide a chi scrivere: `Persone.destinatari()` (in `identita`), esteso con il canale. Lo usa anche lo
     scorrimento delle campagne al posto della sua versione. L'indirizzo libero (ricevute) resta possibile e si registra.
   - I consensi restano in `clienti`. `notifiche` definisce l'interfaccia `ConsensiComunicazioni` e `clienti` la
     implementa (come `UsiStagione`, ADR 0029): `notifiche` non legge la tabella `consenso` e non nasce un ciclo
     (`clienti` dipende già da `notifiche`).
   - Le comunicazioni `SERVIZIO` e `URGENTE` partono per contratto; le `PROMOZIONALI` solo con il consenso `MARKETING`
     valido su quel canale. Un invio saltato per consenso si registra come `SENZA_CONSENSO`.

5. **Modelli di testo unici** (fase 3, D5). Una tabella `modello_messaggio` (tipo, canale, oggetto, testo, attivo)
   con un solo insieme di segnaposto (`{nome}`, `{cognome}`, `{societa}`, `{scadenza}`, `{giorni}`, `{corso}`,
   `{turno}`, `{stagione}`, `{data}`, `{importo}`, `{codice}`…), anteprima e ripristino del testo di partenza. Si
   spostano lì promemoria, ricevute, liste d'attesa e campagne, un modulo alla volta; ogni modulo chiede il testo a
   `notifiche.Modelli` invece di tenerlo nelle sue colonne.

6. **Nuove comunicazioni di servizio alle famiglie** (fase 3, D3): lezione annullata o spostata, chiusura
   dell'impianto, rata in scadenza. Il programma prepara l'elenco dei destinatari e la bozza; la segreteria rivede e
   invia in blocco (stesso stile di liste d'attesa e campagne). Per ogni tipo un'impostazione «invio automatico»,
   spenta di base.

**Moduli e dipendenze.**

- `notifiche` dipende da `identita` (destinatari, account con un permesso e ambito) e da nessun altro modulo.
- I moduli che producono avvisi chiamano la classe pubblica `notifiche.Avvisi` (`crea(tipo, chiave, titolo, testo,
  collegamento, perPermesso, ambito)` / `perAccount`) oppure pubblicano un evento definito in `notifiche` e ascoltato lì:
  la dipendenza va sempre verso `notifiche`, come oggi con `Posta`. Nessun modulo legge le tabelle di `notifiche`.
- I conteggi «da fare» li dà ogni modulo con un'interfaccia `FonteDaFare` definita in `notifiche` e implementata da
  `staff` (richieste da gestire) e `cassa`/`pagamenti` (avvisi della cassa), come `FonteAnnullamenti` (ADR 0031).
- Prime sorgenti di avvisi (fase 1): `staff` (richiesta di cambio nuova → chi gestisce i turni; richiesta decisa → chi
  l'ha fatta; turno rimasto scoperto entro N giorni), `accessi` (passaggio di una persona sotto controllo → chi ha il
  permesso, al posto dell'interrogazione propria di `Segnalazioni.svelte`, che ora è solo il fumetto al banco), `cassa` (cassa aperta da troppo).
  Il destinatario di «sotto controllo» è «Clienti» di partenza; si può scegliere «Braccialetti e ban», ma chi ha solo
  quest'ultimo vede l'avviso con il nome e non può aprire la scheda del cliente a cui porta.
  Dopo: `clienti` (scadenze del giorno, riassunto), `pianovasca` (posto libero in un turno con lista d'attesa),
  `campagne` (risposta arrivata, proposta scaduta).

**Modello dati di massima.**

| Tabella | Contenuto |
|---|---|
| `avviso_staff` | id, tipo, categoria, chiave (unica), titolo, testo breve, luogo, collegamento (sezione + riferimento), id della cosa a cui si riferisce, `per_permesso`, `ambito_impianto_id`, `per_persona_id` (uno solo dei due permesso/persona), autore (escluso dal destinatario), creato_il, scade_il *(V56)* |
| `avviso_staff_lettura` | avviso_id, account_id, letto_il (l'archiviazione arriva con la pagina completa, fase 2) *(V56)* |
| `impostazione_avviso_staff` | tipo, acceso, permesso destinatario (da un elenco chiuso per tipo), giorni (solo `TURNO_SCOPERTO`) *(V56)* |
| `impostazioni_avvisi_staff` | una riga: giorni di conservazione (7–365, di partenza 90) *(V56)* |
| `email_inviata` (allargata) | + canale, tipo, categoria, origine_modulo, origine_id, tentativi, prossimo_tentativo; stati + `IN_CODA`, `SENZA_CONSENSO`, `A_VOCE` |
| `modello_messaggio` (fase 3) | tipo, canale, oggetto, testo, attivo, modificato_da, modificato_il |

Gli avvisi letti e scaduti si cancellano dopo un periodo impostabile (di partenza 90 giorni): `PuliziaAvvisi` ogni notte alle 3:20 e all'avvio.

**Pensando all'app delle famiglie (ADR 0027, in pausa).** Il registro delle comunicazioni ha già il canale: il giorno
dell'app si aggiungono il canale `APP` (posta in arrivo nell'app) e `PUSH`, e le preferenze per categoria
dell'account famiglia. Gli avvisi dello staff non si mostrano mai alle famiglie: sono tabelle e API diverse.

**Permessi.** Nessun permesso nuovo per vedere i propri avvisi (decide il permesso della sorgente). Nuovo
`COMUNICAZIONI` («Comunicazioni»: registro completo, riprova, invio in blocco), dato con una migrazione a chi ha
`CLIENTI`; le impostazioni degli avvisi e dei modelli con `IMPOSTAZIONI`.

**Cosa resta fuori.** SMS, WhatsApp e push (solo l'interfaccia `Canale`); il riassunto giornaliero (digest) per email
allo staff; le preferenze per tipo di ogni persona dello staff; le fasce orarie di invio (servono con SMS e WhatsApp);
la disiscrizione con un clic dalle email promozionali (serve un indirizzo pubblico, arriva con l'app delle famiglie).

**Conseguenze.**

- Una sola strada per scrivere a qualcuno e un solo registro: la scheda del cliente mostra email, avvisi a voce e (in
  futuro) SMS insieme.
- `App.svelte` perde le due logiche dei numerini; `Segnalazioni.svelte` perde la sua interrogazione.
- L'invio asincrono cambia la risposta dei pulsanti «Invia»: l'esito immediato diventa «in coda» e poi «inviata» o
  «non consegnata». I moduli che oggi leggono `Esito.stato` subito (campagne, liste d'attesa) vanno rivisti.
- La migrazione dei modelli di testo tocca quattro moduli: si fa per passi, con i testi di oggi come testi di partenza.

**Da confermare prima dell'installazione** (scelte ragionevoli per la demo, da verificare con la società o con un
consulente privacy):

- comunicazioni di servizio senza consenso specifico, sulla base del contratto di iscrizione;
- promozionali solo con consenso `MARKETING` per canale, e disiscrizione facile;
- per i minori si scrive solo ai tutori con «comunicazioni»;
- conservazione del registro delle comunicazioni (proposta: 2 anni) e degli avvisi (90 giorni);
- fasce orarie per SMS e WhatsApp (proposta 8–21, urgenze escluse) quando quei canali arriveranno;
- contratto con il fornitore SMTP (e in futuro SMS/WhatsApp) come responsabile del trattamento.
