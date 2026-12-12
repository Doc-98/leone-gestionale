# Brief · Campagne di iscrizione, fase 4 (scorrimento, rinunce, acconto, chiusura)

Stato al 12/12/2026. Fonte delle regole: **ADR 0026** (sezioni 7, 9, 10 e la tabella delle impostazioni); qui ci sono
solo il piano della fase e le scelte dell'utente che l'ADR non riporta. Quando la fase è unita, le decisioni che restano
vanno nell'ADR e questo file si elimina.

## Dove siamo

- Fasi 0–3 unite su `main` (PR #59–#66): facciate `pianovasca.Iscrizioni` e `clienti.AbbonamentiListino`; periodi,
  campagne, riconferme (V47–V49, demo V1031); richieste nuove, codice di domanda, graduatoria, ricevuta (V50, V1032);
  griglia di assegnazione con bozze, avvisi e posti della campagna (V51, V1033). Revisione, foto e documentazione fatte.
- Ultimi ritocchi (#66): il 409 `POSTI_SOTTO_OCCUPATI` ha il testo scritto dal server; nelle card il segno positivo
  «Stesso orario del fratello» solo sui turni compatibili.
- Fase 4: **non iniziata**. Nessun mockup ancora disegnato.

## Cosa fa la fase 4

I posti liberati si riassegnano con un clic, le rinunce dopo l'accettazione rimborsano con la regola di recesso, chi
resta fuori passa alle liste d'attesa con «aspetta fino al», la campagna si chiude.

| Schermata | Nuova/cambiata | Mockup |
| --- | --- | --- |
| Posti liberati con il prossimo candidato (nella griglia e nella pagina della campagna) | cambiata | **sì**, breve: parte dalla variante C della griglia (un turno alla volta), scelta per il telefono **e per lo scorrimento** |
| Foglio «Rinuncia» con il rimborso proposto e correggibile | nuovo | no (come il recesso di oggi) |
| Foglio «Chiudi la campagna» (proposte aperte da chiudere, cosa fare delle rimaste) | nuovo | no |
| Liste d'attesa: voci da campagna con codice e «fino al» | cambiata | no |
| Impostazioni › Campagne: acconto per confermare | cambiata | no |

Migrazione (numero: il primo libero al momento, da segnare nell'issue «Lavori in corso»; oggi l'ultima è V51, demo V1033)

- `scorrimento_e_attesa`: `attesa.richiesta_id`, `attesa.fino_al`, `attesa.ordine_campagna`; acconto (sì/no, importo)
  su `impostazioni_campagne` e `campagna`.

API (indicative)

- `GET /api/campagne/{id}/posti-liberi` (con il candidato); proposta di tipo SCORRIMENTO.
- `GET /api/campagne/richieste/{id}/rinuncia/anteprima`; `POST /api/campagne/richieste/{id}/rinuncia`
  {canale, giorno, nota, rimborso}.
- `POST /api/campagne/richieste/{id}/attesa` {finoAl}; `POST /api/campagne/{id}/chiudi` {rimaste: ATTESA|CHIUDI, finoAl}.
- Ascolto della rata pagata (`pagamenti`) per l'acconto; annullo a catena dell'abbonamento alla scadenza (ADR 0031).
- Lavoro pianificato: uscita dalle liste d'attesa alla data «fino al» (fine giornata, Europe/Rome).
- Attenzione: le rotte delle richieste di campagna stanno sotto `/api/campagne/richieste/{id}/…` e
  `/api/persone/{id}/richieste-campagne`, perché `/api/richieste/{id}` è delle richieste dello staff.

## Scelte dell'utente già prese

- **Rinuncia dopo aver accettato** = recesso (ADR 0018, parte 4): percentuale dalla regola «Recesso» della stagione;
  chi ha «Cambiare l'importo proposto» corregge l'**importo finale** (la percentuale proposta resta visibile accanto),
  con **nota obbligatoria** che resta nello storico del cliente e nel movimento del borsellino. Rimborso dove dice la
  regola (di base nel borsellino).
- **Scorrimento a mano**: la griglia mostra il primo in graduatoria che aveva indicato quel turno; «Proponi» crea la
  proposta di scorrimento (2 giorni di base). Niente scorrimento automatico né sorteggio.
- **Acconto**: impostazione della società, di base si conferma senza pagare; con acconto nasce l'abbonamento con la
  prima rata uguale all'acconto, la richiesta diventa «iscritta» quando la rata è pagata, altrimenti tutto si annulla
  con motivo automatico.
- Assegnazione con i pulsanti «Assegna», niente trascinamento; «Posti per i nuovi» si cambiano nella griglia.
- Canvas dei mockup delle campagne: https://claude.ai/artifact/QR7beMnNFhid3wDCD1hhLf (varianti scelte: pagina A con
  le 6 fasi; Riconferme B + foglio A; Graduatoria A + Nuova richiesta B; griglia A su computer e tablet, C sul telefono).

## Lotti

- **backend**: candidato allo scorrimento, rinuncia → recesso con rimborso, acconto come prima rata, passaggio alle
  liste d'attesa nell'ordine giusto (passaggi di livello, campagna, arrivo), chiusura. Bloccare la riga della campagna
  in ogni azione che cambia gli occupati (ADR 0026, sez. 10).
- **frontend**: posti liberati dal mockup scelto, fogli rinuncia e chiusura, liste d'attesa, impostazione acconto.
- **tester** (dalla specifica): candidato = primo in graduatoria con quel turno tra le preferenze; rimborso per ogni
  scaglione e oltre il 31/12; correzione solo con il permesso e con la nota; acconto pagato → iscritta, non pagato →
  annullato con motivo automatico; ordine nelle liste d'attesa; uscita alla data «fino al».

## Rischi e cose da sapere

- L'acconto come prima rata cambia il calcolo delle rate (`listino`/`pagamenti`): provarlo con le ricevute.
- Rimborsi su soldi veri: la regola di recesso va confermata con l'amministrazione.
- **Test isolati** (lezione delle fasi 1–3, un test sporco ha rotto altri test in CI): stagioni dal 2100 in poi, nomi
  entro 20 caratteri, mai un 1° settembre che cade di mercoledì, lezioni solo dentro la loro stagione e sulla vasca
  piccola, permessi cambiati con `PUT /api/ruoli/{codice}` (non in SQL) e rimessi com'erano in `finally`.
- Il database demo locale di prima era vecchio e modificato a mano: con un database demo nuovo i dati V1031–V1033 si
  caricano tutti.

## Domande ancora aperte per la segreteria (ADR 0026)

Esiste un regolamento scritto su rinunce e rimborsi? Alla conferma si paga qualcosa (tesseramento, assicurazione,
acconto)? Chi decide i posti per turno, e in che mese?
