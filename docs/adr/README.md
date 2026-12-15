# Decisioni (ADR)

Ogni decisione importante ha un file breve: contesto, decisione, conseguenze.

| # | Decisione | Stato |
|---|---|---|
| [0001](0001-database-relazionale.md) | PostgreSQL, database relazionale | accettata |
| [0002](0002-backend-spring-boot.md) | Backend Java 21 + Spring Boot, monolite modulare | accettata |
| [0003](0003-sessioni-e-livelli-di-accesso.md) | Sessioni lato server e tre livelli di accesso ai dati dei clienti | accettata |
| [0004](0004-nfc-web.md) | Lettura dei bracciali con la Web NFC (Android) | accettata |
| [0005](0005-turni-e-richieste.md) | Turni scoperti, nessuna sovrapposizione, percorso delle richieste | accettata |
| [0006](0006-versione-pc-e-app.md) | Versione PC con Tauri e app PWA, un'unica interfaccia | accettata |
| [0007](0007-piano-vasca.md) | Piano vasca: lezioni ricorrenti calcolate, eccezioni, assetti delle corsie, vista per fasce | accettata |
| [0008](0008-fasce-iscrizioni-presenze.md) | Fasce definite con assetto 5/6, iscrizioni ai turni dei corsi, presenze | accettata |
| [0009](0009-tornello-e-controlli-di-accesso.md) | Tornello: braccialetti, controlli di accesso modulari, tesseramento e abbonamenti | accettata |
| [0010](0010-ruoli-e-permessi.md) | Ruoli modificabili con permessi, validi subito | accettata |
| [0011](0011-sorveglianza-uscita-provvisorio-sospensioni.md) | Sotto controllo, cooldown, uscita autonoma, certificato provvisorio, sospensioni | accettata |
| [0012](0012-account.md) | Account dello staff: password temporanea, disattivazione immediata | accettata |
| [0013](0013-scadenze-e-promemoria.md) | Scadenze per la segreteria e promemoria via email | accettata |
| [0014](0014-scheda-completa.md) | Scheda cliente completa: anagrafica, tutori e famiglia, consensi | accettata |
| [0015](0015-lista-attesa-e-cambio-turno.md) | Lista d'attesa dei turni pieni e cambio di turno | accettata (ordine e «fino al» delle voci da campagna: aggiornamento di dicembre 2026) |
| [0016](0016-aggiornamento-programma-windows.md) | Aggiornamento automatico del programma per Windows | accettata |
| [0017](0017-telefono-come-lettore.md) | Il telefono come lettore NFC del PC | accettata |
| [0018](0018-pagamenti-proposta.md) | Pagamenti, listino, borsellino e ricevute | accettata (parti 1–11 fatte; la 12 è diventata l'ADR 0026) |
| [0019](0019-icone-e-azioni.md) | Sistema visivo: icone al posto dei link-testo, quattro forme di azione | accettata |
| [0020](0020-corsi-parco-istruttori-cadenza.md) | Corsi: parco istruttori, istruttori per turno, turni mensili | accettata |
| [0021](0021-banco-del-tornello.md) | Il banco del tornello: la giornata, chi è da sistemare, viste a scelta | accettata |
| [0022](0022-area-personale-e-gruppi-di-staff.md) | Area personale: viste a scelta, le mie ore e lo staff, gruppi di staff | accettata |
| [0023](0023-gestione-turni.md) | Gestione dei turni: accavallamenti con avviso, una persona per postazione, postazioni per sesso, calendario della stagione | accettata |
| [0024](0024-impostazioni.md) | Impostazioni: panoramica, ricerca condivisa, aree riordinate, salvataggio unico | accettata |
| [0025](0025-crediti-sul-braccialetto.md) | Crediti di phon e docce sul braccialetto, con le macchine non collegate | accettata |
| [0026](0026-campagne-di-iscrizione.md) | Campagne di iscrizione: periodi, riconferme e risposte registrate per conto della famiglia, graduatoria a categorie con codice di domanda, assegnazione manuale assistita, proposte con scadenza, scorrimento e rinunce col recesso | accettata, in costruzione (fasi 1–4 applicate: periodi, campagna, riconferme, richieste nuove, graduatoria, ricevuta, griglia di assegnazione con bozze e posti della campagna (7b), scorrimento «Posti liberati», liste d'attesa con «fino al», rinuncia con recesso, acconto, chiusura (7c); app delle famiglie rimandata) |
| [0027](0027-area-famiglie-e-vetrina-demo.md) | App delle famiglie accanto al gestionale, pubblicata da sola con un tunnel; vetrina della demo | accettata |
| [0028](0028-componenti-comuni-interfaccia.md) | Componenti comuni dell'interfaccia; cose con storico eliminabili se lo storico ne tiene una copia | accettata |
| [0029](0029-eliminare-senza-copia-nello-storico.md) | Eliminare ciò che lo storico usa senza tenerne una copia: si elimina se mai usato, altrimenti si blocca e si spegne | accettata, sostituita in parte da 0030 (resta per serie delle ricevute emesse, offerte vendute e stagioni usate; le casse seguono ora l'ADR 0030) |
| [0030](0030-eliminare-con-la-copia-nello-storico.md) | Eliminare sempre, con la copia nello storico: ci si ferma solo se qualcosa è ancora in corso | accettata (applicata a metodi di pagamento, gruppi, servizi, macchine, postazioni, mansioni, casse e ruoli; restano le eccezioni: serie di ricevute emesse, offerte vendute, stagioni usate, cassa principale o aperta, auto-blocco sui ruoli) |
| [0031](0031-annullamenti-con-motivo.md) | Annullamenti con motivo: un solo foglio, voci configurabili, contanti restituiti dopo la chiusura, certificato «non più valido» | accettata |
| [0032](0032-telefono-e-tablet-barra-in-basso.md) | Telefono e tablet: barra in basso personalizzabile, contenuto a tutta larghezza, pagina «Il mio account», fuoco da tastiera | accettata |
| [0033](0033-percorsi-dei-corsi.md) | Percorsi dei corsi: pagina in Piscina, più collegamenti salvati insieme, giri rifiutati dal server | accettata |
| [0034](0034-esportazioni-tabelle-ordinamento.md) | Esportazioni con un nome di file unico e il pulsante nella barra; tabelle a schede sul telefono; ordinamento comune dalle intestazioni | accettata |
| [0035](0035-uscite-di-cassa-e-da-pagare-di-famiglia.md) | Uscite di cassa oltre i contanti attesi con avviso; «Da pagare» del genitore con i debiti dei figli | accettata |
| [0036](0036-dispositivi-registrati.md) | Dispositivi registrati della società, scheda essenziale (Livello 2), vincolo facoltativo sulla scheda completa e traccia nelle consultazioni | accettata (fase 1 applicata; fase 2 in ADR 0040) |
| [0037](0037-lettore-nfc-desktop.md) | Lettore NFC da scrivania nel programma Windows (PC/SC nativo con ordine byte configurabile + cattura tastiera opzionale fuori dal campo) | accettata |
| [0038](0038-importazione-csv.md) | Importazione guidata da CSV (anagrafica, braccialetti, certificati, tesseramenti, gruppi) in Impostazioni › Sistema | accettata |
| [0039](0039-notifiche.md) | Notifiche: campanella e avvisi per lo staff, comunicazioni con registro unico e canali collegabili, modelli di testo | accettata, in costruzione (fase 1 fatta: campanella dello staff, V56) |
| [0040](0040-cambio-operatore-pin.md) | Cambio operatore rapido con PIN personale (4–6 cifre) e blocco per inattività sui dispositivi registrati (Fase 2) | accettata |
