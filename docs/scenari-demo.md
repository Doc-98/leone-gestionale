# Scenari della demo

I personaggi dei dati demo (`backend/src/main/resources/db/demo`, profilo `demo`) e cosa mostra ciascuno. Gestionale e app
delle famiglie raccontano la stessa storia sugli stessi dati. Sono tutte persone inventate. Questo elenco parte dagli
annullamenti (ADR 0031) e dalle campagne (ADR 0026); gli altri scenari si aggiungono qui quando servono (oggi stanno nel README, sezione «Provare il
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

## Campagne di iscrizione, fase 1

File `V1031`. Nessun personaggio nuovo: le riconferme sono dieci persone che frequentano oggi Stella Marina, Delfino
Giallo, Verde o Azzurro (le prime dieci per id, una richiesta a testa). Chi sono dipende dai dati di piano vasca: si
trovano aprendo «Riconferme» nella campagna «Piscina · 1° periodo» (stagione prossima, aperta da 2 giorni). La
campagna «Piscina · 2° periodo» è in bozza, senza richieste. Le registrazioni sono a nome della segreteria demo
(`segreteria@demo.leone`).

| Richiesta | Stato | Cosa mostra |
|---|---|---|
| 1ª, 2ª, 3ª | Da proporre | Coda «Da inviare»: riconferme preparate, proposta in bozza, ancora non partita |
| 4ª | Proposta | Avvisata via email ieri; scade tra 2 giorni, è la prossima scadenza |
| 5ª | Proposta | Avvisata a voce (telefono) ieri; scade tra 9 giorni |
| 6ª | Proposta | Non ancora avvisata; scade tra 9 giorni |
| 7ª | Accettata | Confermata allo sportello «per conto della famiglia»; manca l'iscrizione al turno («Iscrivi…») |
| 8ª | Iscritta | Confermata allo sportello e già iscritta: conta tra le «già iscritte» |
| 9ª | Scaduta | Scaduta ieri da sola, senza autore; si può ripristinare |
| 10ª | Rinunciata | Telefonata di oggi, «per conto della famiglia», con la nota «Cambia orario con la scuola.» |

Il resto della storia: il gruppo «Alunni dell'Istituto» ha 7 «giorni per rispondere»; i criteri predefiniti sono
frequentava, fratelli, Alunni dell'Istituto; la stagione prossima ha due periodi (1° fino al 31 gennaio, 2° dal 1°
febbraio). I turni delle riconferme 4ª–8ª hanno un posto tenuto, visibile nel piano vasca e negli iscritti del turno.
Le date sono relative a oggi.

Cosa non c'è nei dati demo di questa fase: assegnazione e scorrimento (fasi 3–4), riconferme tardive. Le
tardive si provano a mano da «Aggiungi una riconferma tardiva…» nel «⋯» della pagina Riconferme.

L'app delle famiglie non mostra ancora le campagne; quando lo farà vedrà le stesse proposte, con la stessa scadenza.

## Campagne di iscrizione, fase 2

File `V1032`, nella stessa campagna «Piscina · 1° periodo»: raccolta aperta da 5 giorni, precedenze che chiudono tra 10
(le posizioni sono «indicative»). Dodici richieste nuove su due corsi, registrate dalla segreteria demo. I criteri sono
frequentava prima, fratelli, Alunni dell'Istituto, ordine di arrivo. Nessun personaggio è reale.

| Persona | Codice | Cosa mostra |
|---|---|---|
| Marco Prova | `…-K7QH4M` | Fratello di una riconferma iscritta (stesso tutore): fascia «Fratello o sorella». Canale sportello |
| Emma Esempio | `…-M3XN8R` | Gruppo «Alunni dell'Istituto» verificato: fascia del gruppo. Canale telefono |
| Luca Fittizio | `…-P5TC2W` | Gruppo dichiarato **da verificare**: ordine di arrivo, con «3ª se il gruppo viene verificato»; «Verifica il gruppo…» lo sposta |
| Sofia Demo | `…-H9ZD6F` | Email letta il giorno dopo: «arrivata ieri», con la nota |
| Pietro Immaginario | `…-R2VB7J` | Proposta aperta, scade tra 2 giorni; si prova «Rifiuta il turno» |
| Anna Inventata | `…-D8KG4N` | Proposta accettata allo sportello, da iscrivere |
| Davide Finto | `…-W6SY3E` | Rinunciata («Ha trovato posto in un'altra piscina»): in «Fuori graduatoria» |
| Giulia Simulata | `…-T4NA9X` | Annullata perché registrata due volte: non compare in graduatoria |
| Tommaso Provino | `…-B7RM5Q` | Categoria corretta a mano (da «Ordine di arrivo» a «Frequentava prima») con la nota nello storico |
| Irene Esempio | `…-F3HE8U` | Richiesta da modulo, in graduatoria |
| Leo Prototipo | `…-X5JP2C` | Chiede due turni a settimana |
| una persona della fase 1 | `…-N9CQ6D` | La riconferma è scaduta e rientra tra le nuove: nuovo codice, arrivata da poche ore, rimando alla riconferma chiusa |

Il prefisso del codice è quello della campagna (nei dati demo, quello impostato per la campagna). Le date sono relative a oggi.

Cosa si prova a mano: «Nuova richiesta…» (tessere dei turni, anteprima, ricevuta in PDF e per email), la ricerca di un codice
anche in minuscolo, i criteri da stampare. La conferma «quando delle posizioni scendono» compare solo dopo la fotografia delle
precedenze (il giorno dopo la chiusura, che nei dati è tra 10 giorni): per vederla serve spostare la data di chiusura nel
passato e aspettare il giro notturno.

Cosa non c'è: lo scorrimento (fase 4). Nessuna stampa o esportazione della graduatoria: è una regola.

L'app delle famiglie non mostra ancora le campagne; quando lo farà ogni famiglia vedrà solo la sua posizione, con lo stesso codice.

## Campagne di iscrizione, fase 3

File `V1033`, corso «Stella Marina» della campagna «Piscina · 1° periodo» (da «Assegna i turni»). La griglia ha cinque richieste
nuove ancora da assegnare, quattro bozze e due riconferme senza turno, senza oltrepassare i posti. Persone inventate; le date sono
relative a oggi e i turni si scelgono dal piano vasca, quindi cambiano da un'installazione all'altra, non i casi.

| Persona | Codice | Cosa mostra |
|---|---|---|
| Gaia Immaginaria | `…-Q4LB7S` | Chiede due volte a settimana e ha una sola bozza: «bozza 1 di 2», non si invia finché non è completa |
| Chiara Sbagliata | `…-V8DN3K` | 7 anni in un corso per i 5: avviso sul livello, sulla bozza |
| Marco Prova | `…-K7QH4M` | Bozza in un orario diverso da quello del fratello già iscritto (fase 2): avviso sui fratelli |
| Sofia Demo | `…-H9ZD6F` | Bozza nel secondo turno che chiedeva anche Emma |
| Emma Esempio | `…-M3XN8R` | Precede Sofia e resta senza posto: avviso di scavalcamento sul turno di Sofia |
| Elio Fantasia, Ada Finzione | `…-H3KP9T`, `…-J6WM2A` | Nuove senza bozza, chiedono il turno più richiesto |
| Teo Racconto | `…-L8RC5Y` | Nuova senza bozza, «qualsiasi turno» |
| Nora Provvista | (riconferma) | Riconferma da proporre senza turno; vorrebbe lo stesso turno di Chiara |
| Ivo Confermato | (riconferma) | Riconferma accettata senza turno: «Assegna» apre «Conferma e iscrivi» |

Un turno è pieno per la campagna: il limite è il numero degli iscritti, quindi nessuno è in soprannumero e restano due posti tenuti per i
passaggi («N per la campagna, 2 tenuti per i passaggi»). Si provano a mano: «Assegna» da tastiera, il soprannumero a due tocchi sul turno
pieno, la matita dei posti, «Rimuovi» una bozza, «Invia N proposte…» (le riconferme e le nuove insieme: ognuna col suo testo).

Cosa non c'è: lo scorrimento e le rinunce con il recesso (fase 4). Le bozze non esistono per la famiglia: l'app non le mostrerà mai.
