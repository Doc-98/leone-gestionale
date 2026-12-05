# 0035 · Uscite di cassa oltre i contanti attesi, «Da pagare» del genitore con i debiti dei figli

**Stato:** accettata (05/12/2026). Decisioni dell'utente della stessa data. Aggiorna la parte 11 (cassa) e la parte 5
(pagamenti di famiglia) dell'ADR 0018.

## Contesto

- Con «Registra un movimento» (versamento o spesa) si potevano togliere dal cassetto più contanti di quanti ce ne
  dovrebbero essere, senza nessun segnale: un errore di battitura (1.500 invece di 150) si scopriva solo alla chiusura.
- Il conto di una persona porta i debiti aperti della «famiglia»: tutori, persone di cui è tutore, fratelli. Il
  riquadro «Da pagare» della scheda li sommava tutti, anche nella scheda di un figlio (che così mostrava i debiti del
  genitore e dei fratelli), e «Registra un pagamento…» proponeva solo i debiti della persona.

## Decisione

- **Uscita oltre gli attesi: avviso, non blocco.** Se un versamento o una spesa supera i contanti attesi della cassa in
  quel momento, il server risponde 409 con `avviso: true` e `codice: CASSA_OLTRE_ATTESI` e non salva. Il foglio mostra
  l'avviso ambra con «Registra comunque»; la stessa richiesta con `forza: true` salva. La differenza emerge alla
  chiusura, come sempre. Un'aggiunta non chiede mai conferma.
- **Con la conta alla cieca** accesa non c'è nessun avviso di uscita oltre gli attesi: il movimento si registra subito
  e la differenza emerge alla chiusura; l'avviso `CASSA_OLTRE_ATTESI` vale solo con la conta in chiaro.
- **«Da pagare» del genitore.** Nella scheda di chi è tutore la cifra somma i suoi debiti e quelli delle persone di cui
  è tutore, con la nota «di cui 260 € dei figli». Tutori e fratelli non entrano nella cifra: nella scheda di un figlio
  resta il suo debito. Colore del riquadro e pulsante scuro seguono la stessa somma.
- **«Registra un pagamento…» dal genitore** parte con spuntati i suoi addebiti aperti e quelli dei figli; si possono
  togliere. Dal figlio parte con i suoi. L'elenco «In famiglia» del conto resta com'è.
- Il conto dice per ogni familiare il legame (`ASSISTITO`, `TUTORE`, `FRATELLO`), così l'interfaccia non indovina.

## Conseguenze

- `condiviso.Avviso` può portare un codice, come `Conflitto`; `AvvisoConferma` ha il verbo «Registra comunque».
- Il riepilogo del banco usa le stesse funzioni della scheda e cambia allo stesso modo.
- L'impostazione «pagamenti di famiglia» (un pagamento unico, uno per persona, a scelta) non cambia.
