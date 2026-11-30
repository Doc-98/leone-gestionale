# Scenari della demo

I personaggi dei dati demo (`backend/src/main/resources/db/demo`, profilo `demo`) e cosa mostra ciascuno. Gestionale e app
delle famiglie raccontano la stessa storia sugli stessi dati. Sono tutte persone inventate. Questo elenco parte dagli
annullamenti (ADR 0031); gli altri scenari si aggiungono qui quando servono (oggi stanno nel README, sezione «Provare il
gestionale»).

## Annullamenti con motivo

Persone dedicate: non compaiono negli altri scenari, così le loro registrazioni non cambiano i conti di nessun altro. Gli
annulli sono a nome del coordinatore demo, Paolo Galli (`coordinatore@demo.leone`).

| Persona | File | Cosa mostra |
|---|---|---|
| Irene Santoro | V1027 | Due addebiti annullati: «Cuffia inserita due volte» con la voce «Registrato due volte»; «Lezione di prova» con la voce «Altro» e il testo libero |
| Gianni Moro | V1027 | Un addebito annullato, «Ingresso singolo», con la voce «Il cliente ha rinunciato» |
| Livia Basso | V1027 | Un pagamento in contanti di 8 € annullato con la voce «Metodo di pagamento sbagliato»; l'addebito è di nuovo da pagare, con scadenza lontana (non finisce tra gli arretrati) |
| Lorenzo Ventura | V1028 | Certificato revocato dal medico 10 giorni fa: stato «non più valido», non un annullamento. Vale fino al giorno prima, poi conta come scaduto e non torna valido. Nessun braccialetto |
| Chiara Sartori | V1028 | Certificato registrato per errore e annullato con la voce «Date sbagliate»; quello giusto è valido. Ha un carnet e il tesseramento in corso, come Lorenzo |

Tutte e cinque hanno la data di nascita di un adulto e nessun dato sanitario. Le date degli annulli sono relative a oggi
(da 6 a 14 giorni fa per gli addebiti, 9 per il pagamento, 7 per il certificato annullato, 10 per quello revocato).

Cosa non c'è nei dati demo: un pagamento in contanti annullato dopo la chiusura della cassa (la restituzione). Si prova
a mano: registra un pagamento in contanti, chiudi la cassa e annulla il pagamento dopo.

L'app delle famiglie non mostra ancora pagamenti, ricevute o certificati; quando lo farà, una registrazione annullata
comparirà come annullata, senza motivo né autore.
