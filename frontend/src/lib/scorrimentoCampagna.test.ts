import { describe, expect, it } from 'vitest';
import type { AnteprimaRinuncia } from './api';
import {
  attesaValida, avanzamentoTurni, avvisiDelTurno, contaMotivo, corpoAnteprima, corpoProposta, corpoRinuncia, dividiPoi, effettoChiusura, eNonScelto, elenco, etichettaScelta,
  finoAlProposto, giornoNumerico, importoCorretto, importoFinale, indirizzoScorrimento, leggiIndirizzoScorrimento, manca, mancaRinuncia, offerteFineCampagna, ordinaTurni,
  puoChiudere, rigaPersona, rigaPoi, statoChip, testoAltre, testoAspettano, testoAvevaScelto, testoContatore, testoDiBase, testoEffettoChiusura, testoEsitoProposta,
  testoEsitoRinuncia, testoIscrizione, testoPrincipale, testoProposto, testoSceltePiene, testoScadenza, testoSenzaCandidati, titoloPannello, turniDopoProponi, turniPerAttesa,
  type DatiBozza, type DatiRinuncia,
} from './scorrimentoCampagna';

const OGGI = '2027-07-05';
const turno = (lezioneId: string, giornoSettimana: number, inizio: string, extra = {}) => ({
  lezioneId, giornoSettimana, inizio, fine: '', posti: 8, liberi: 1, preferenza: null as number | null, scelto: false, stessoOrarioFratello: false, avvisi: [], ...extra,
});

describe('indirizzo', () => {
  it('legge id, corso e richiesta; gli altri indirizzi no', () => {
    expect(leggiIndirizzoScorrimento('#/campagne/c1/scorrimento')).toEqual({ id: 'c1', corso: null, richiesta: null });
    expect(leggiIndirizzoScorrimento('#/campagne/c1/scorrimento?richiesta=r2&corso=k1')).toEqual({ id: 'c1', corso: 'k1', richiesta: 'r2' });
    expect(leggiIndirizzoScorrimento('#/campagne/c1/assegnazione')).toBeNull();
    expect(leggiIndirizzoScorrimento('#/campagne/c1')).toBeNull();
  });
  it('lo scrive con corso e richiesta solo se dati', () => {
    expect(indirizzoScorrimento('c1')).toBe('#/campagne/c1/scorrimento');
    expect(indirizzoScorrimento('c1', { corso: 'k1', richiesta: 'r2' })).toBe('#/campagne/c1/scorrimento?corso=k1&richiesta=r2');
    expect(indirizzoScorrimento('c1', { corso: null })).toBe('#/campagne/c1/scorrimento');
  });
});

describe('parole', () => {
  it('giorno con la data a due cifre', () => expect(giornoNumerico('2027-07-07')).toBe('mer 07/07'));
  it('elenco in una frase', () => {
    expect(elenco([])).toBe('');
    expect(elenco(['mer 17:00'])).toBe('mer 17:00');
    expect(elenco(['mer 17:00', 'gio 17:45'])).toBe('mer 17:00 e gio 17:45');
    expect(elenco(['a', 'b', 'c'])).toBe('a, b e c');
  });
  it('contatore, chip e riga della persona', () => {
    expect(testoContatore(7)).toBe('7 da proporre');
    expect(statoChip({ saltata: false })).toBe('Da proporre');
    expect(statoChip({ saltata: true })).toBe('Saltata');
    expect(rigaPersona({ eta: 7, posizione: 15, volte: 1, codice: 'PIS27-K7QH4M' })).toEqual(['7 anni', '15ª in graduatoria', '1 volta a settimana', 'PIS27-K7QH4M']);
    expect(rigaPersona({ eta: null, posizione: 2, volte: 2, codice: null })).toEqual(['2ª in graduatoria', '2 volte a settimana']);
  });
});

describe('turni con posto', () => {
  it('prima le scelte per preferenza, poi qualsiasi turno, poi i non scelti per giorno e ora', () => {
    const t = [
      turno('sab', 6, '10:00'),
      turno('gio', 4, '17:45', { scelto: true, preferenza: 2 }),
      turno('mar', 2, '17:00', { scelto: true }),
      turno('lun', 1, '17:45', { scelto: true, preferenza: 1 }),
      turno('lun2', 1, '16:00'),
    ];
    expect(ordinaTurni(t).map((x) => x.lezioneId)).toEqual(['lun', 'gio', 'mar', 'lun2', 'sab']);
    expect(t.map((x) => x.lezioneId)[0]).toBe('sab');
  });
  it('etichetta della preferenza', () => {
    expect(etichettaScelta({ preferenza: 1, scelto: true })).toBe('1ª scelta');
    expect(etichettaScelta({ preferenza: null, scelto: true })).toBe('Qualsiasi turno');
    expect(etichettaScelta({ preferenza: null, scelto: false })).toBe('Non l\'aveva scelto');
    expect(eNonScelto({ scelto: false })).toBe(true);
  });
  it('gli avvisi non ripetono «non scelto» e «pieno»', () => {
    const a = (tipo: string) => ({ tipo, testo: tipo, lezioneId: null, altraRichiestaId: null }) as never;
    expect(avvisiDelTurno({ avvisi: [a('TURNO_NON_SCELTO'), a('LIVELLO_ETA'), a('TURNO_PIENO')] }).map((x) => x.tipo)).toEqual(['LIVELLO_ETA']);
  });
  it('«scelte piene» solo se nessun turno con posto era una sua scelta', () => {
    const piene = [{ lezioneId: 'a', giornoSettimana: 3, inizio: '17:00', fine: '' }, { lezioneId: 'b', giornoSettimana: 4, inizio: '17:45', fine: '' }];
    expect(testoSceltePiene({ turni: [turno('s', 6, '10:00')], sceltePiene: piene })).toBe('Le sue scelte, mer 17:00 e gio 17:45, sono piene');
    expect(testoSceltePiene({ turni: [turno('s', 6, '10:00')], sceltePiene: [piene[0]] })).toBe('La sua scelta, mer 17:00, è piena');
    expect(testoSceltePiene({ turni: [turno('s', 6, '10:00', { scelto: true })], sceltePiene: piene })).toBeNull();
    expect(testoSceltePiene({ turni: [turno('s', 6, '10:00')], sceltePiene: [] })).toBeNull();
  });
  it('il riquadro del turno non scelto', () => {
    expect(testoAvevaScelto({ sceltePiene: [{ lezioneId: 'a', giornoSettimana: 3, inizio: '17:00', fine: '' }, { lezioneId: 'b', giornoSettimana: 4, inizio: '17:45', fine: '' }] })).toBe('Aveva scelto mer 17:00 e gio 17:45, oggi piene.');
    expect(testoAvevaScelto({ sceltePiene: [] })).toBe('Non era tra i turni che aveva scelto.');
  });
  it('scadenza e giorni di base, con il gruppo che allunga', () => {
    expect(testoScadenza({ scadenzaDiBase: '2027-07-07', durataGiorni: 2, gruppo: null })).toBe('La proposta scade mer 07/07, dopo 2 giorni per rispondere');
    expect(testoScadenza({ scadenzaDiBase: '2027-07-12', durataGiorni: 7, gruppo: { nome: 'Alunni', giorni: 7 } })).toBe('La proposta scade lun 12/07, dopo 7 giorni per rispondere · gruppo Alunni');
    expect(testoDiBase({ durataGiorni: 2, gruppo: null })).toBe('Di base 2 giorni dall\'invio');
    expect(testoDiBase({ durataGiorni: 7, gruppo: { nome: 'Alunni', giorni: 7 } })).toBe('Di base 7 giorni dall\'invio, come il gruppo Alunni');
  });
});

describe('a lato', () => {
  const riga = (extra = {}) => ({ posizione: 16, corso: 'Delfino Verde', primaSceltaConPosto: { lezioneId: 'l', giornoSettimana: 1, inizio: '17:45', fine: '' }, sceltePiene: false, saltata: false, ...extra });
  it('riga di «Poi»', () => {
    expect(rigaPoi(riga())).toBe('16ª · Delfino Verde · lun 17:45');
    expect(rigaPoi(riga({ primaSceltaConPosto: null, sceltePiene: true, posizione: 18 }))).toBe('18ª · Delfino Verde · scelte piene');
    expect(rigaPoi(riga({ saltata: true, posizione: 21 }))).toBe('21ª · torna dopo gli altri');
  });
  it('prime tre, le altre contate, saltate in fondo', () => {
    const poi = [1, 2, 3, 4, 5].map((n) => ({ n, saltata: false })).concat([{ n: 9, saltata: true }]);
    const d = dividiPoi(poi);
    expect(d.prossime.map((r) => r.n)).toEqual([1, 2, 3]);
    expect(d.altre).toBe(2);
    expect(d.saltate.map((r) => r.n)).toEqual([9]);
    expect(dividiPoi([]).altre).toBe(0);
    expect(testoAltre(2)).toBe('e altre 2 persone');
    expect(testoAltre(1)).toBe('e un\'altra persona');
  });
  it('«Aspettano risposta» e «Posti senza candidati»', () => {
    expect(testoAspettano({ proposte: 1, scadonoOggi: 1 })).toBe('1 proposta · scade oggi');
    expect(testoAspettano({ proposte: 2, scadonoOggi: 1 })).toBe('2 proposte · 1 scade oggi');
    expect(testoAspettano({ proposte: 3, scadonoOggi: 2 })).toBe('3 proposte · 2 scadono oggi');
    expect(testoAspettano({ proposte: 3, scadonoOggi: 0 })).toBe('3 proposte');
    expect(testoSenzaCandidati({ lezioneId: 'l', corsoId: 'k', corso: 'Delfino Verde', giornoSettimana: 6, inizio: '10:00', fine: '10:45', liberi: 1 })).toBe('sab 10:00 · Delfino Verde');
  });
});

describe('la bozza della proposta', () => {
  const bozza = (extra: Partial<DatiBozza> = {}): DatiBozza => ({
    turni: ['l1'], volte: 1, serveMotivo: false, motivo: '', modo: 'EMAIL', conEmail: true, scadeIl: '2027-07-07', oggi: OGGI, canale: 'TELEFONO', giorno: OGGI,
    testoModificato: false, oggetto: '', testo: '', nota: '', ...extra,
  });

  it('un turno solo si cambia; più volte si aggiunge fino a `volte`; pieno dà l\'errore', () => {
    expect(turniDopoProponi(['a'], 'b', 1)).toEqual({ turni: ['b'] });
    expect(turniDopoProponi([], 'a', 2)).toEqual({ turni: ['a'] });
    expect(turniDopoProponi(['a'], 'b', 2)).toEqual({ turni: ['a', 'b'] });
    expect(turniDopoProponi(['a', 'b'], 'a', 2)).toEqual({ turni: ['a', 'b'] });
    expect(turniDopoProponi(['a', 'b'], 'c', 2)).toEqual({ errore: 'Ha già 2 turni nella proposta: togline uno prima.' });
    const scelti = ['a'];
    turniDopoProponi(scelti, 'b', 2);
    expect(scelti).toEqual(['a']);
  });
  it('«1 di 2 turni» solo con più volte', () => {
    expect(avanzamentoTurni(1, 2)).toBe('1 di 2 turni');
    expect(avanzamentoTurni(2, 2)).toBe('2 di 2 turni');
    expect(avanzamentoTurni(1, 1)).toBeNull();
  });
  it('il pulsante principale dipende dal canale', () => {
    expect(testoPrincipale('EMAIL')).toBe('Invia la proposta');
    expect(testoPrincipale('A_VOCE')).toBe('Segna avvisata');
    expect(titoloPannello({ nome: 'Nina', cognome: 'Prova' })).toBe('Proponi un posto a Nina Prova');
  });
  it('contatore del motivo', () => expect(contaMotivo('a'.repeat(71))).toBe('71/300'));

  it('pronta con un turno scelto e l\'email', () => expect(manca(bozza())).toBe(''));
  it('con più volte servono tutti i turni', () => {
    expect(manca(bozza({ volte: 2 }))).toBe('Scegli 2 turni.');
    expect(manca(bozza({ volte: 2, turni: ['a', 'b'] }))).toBe('');
  });
  it('turno non scelto: il motivo è obbligatorio, fino a 300 caratteri', () => {
    expect(manca(bozza({ serveMotivo: true }))).toBe('Scrivi perché proponi questo turno.');
    expect(manca(bozza({ serveMotivo: true, motivo: '   ' }))).toBe('Scrivi perché proponi questo turno.');
    expect(manca(bozza({ serveMotivo: true, motivo: 'a'.repeat(301) }))).toMatch(/300/);
    expect(manca(bozza({ serveMotivo: true, motivo: 'a'.repeat(300) }))).toBe('');
  });
  it('la scadenza non è prima di oggi', () => {
    expect(manca(bozza({ scadeIl: '2027-07-04' }))).toBe('La scadenza non può essere prima di oggi.');
    expect(manca(bozza({ scadeIl: OGGI }))).toBe('');
  });
  it('l\'email chiede l\'indirizzo e, se il testo è scritto a mano, oggetto e testo', () => {
    expect(manca(bozza({ conEmail: false }))).toMatch(/Nessun indirizzo email/);
    expect(manca(bozza({ testoModificato: true, oggetto: 'Ciao', testo: '' }))).toMatch(/oggetto e il testo/);
    expect(manca(bozza({ testoModificato: true, oggetto: 'Ciao', testo: 'Testo' }))).toBe('');
  });
  it('a voce serve il canale e un giorno non nel futuro', () => {
    expect(manca(bozza({ modo: 'A_VOCE', conEmail: false }))).toBe('');
    expect(manca(bozza({ modo: 'A_VOCE', canale: 'EMAIL' }))).toBe('Scegli come hai avvisato la famiglia.');
    expect(manca(bozza({ modo: 'A_VOCE', giorno: '2027-07-06' }))).toMatch(/futuro/);
  });
  it('la nota interna è di 300 caratteri al massimo', () => expect(manca(bozza({ nota: 'a'.repeat(301) }))).toMatch(/nota/));

  it('il corpo dell\'invio: niente motivo con tutti i turni scelti, scadenza solo se cambiata, testo solo se scritto', () => {
    expect(corpoProposta({ ...bozza(), scadenzaDiBase: '2027-07-07', motivo: 'resta fuori' })).toEqual({ turni: ['l1'], modo: 'EMAIL' });
    expect(corpoProposta({ ...bozza({ serveMotivo: true, motivo: '  Sabato libero  ', scadeIl: '2027-07-09', nota: ' ho chiamato ' }), scadenzaDiBase: '2027-07-07' }))
      .toEqual({ turni: ['l1'], modo: 'EMAIL', scadeIl: '2027-07-09', motivo: 'Sabato libero', nota: 'ho chiamato' });
    expect(corpoProposta({ ...bozza({ testoModificato: true, oggetto: ' O ', testo: ' T ' }), scadenzaDiBase: '2027-07-07' })).toMatchObject({ oggetto: 'O', testo: 'T' });
    expect(corpoProposta({ ...bozza({ modo: 'A_VOCE' }), scadenzaDiBase: '2027-07-07', soprannumero: true })).toEqual({ turni: ['l1'], modo: 'A_VOCE', canale: 'TELEFONO', giorno: OGGI, soprannumero: true });
  });
  it('il corpo dell\'anteprima porta il motivo solo se serve', () => {
    expect(corpoAnteprima({ turni: ['l1'], serveMotivo: false, motivo: 'x', scadeIl: '2027-07-07' }, '2027-07-07')).toEqual({ turni: ['l1'] });
    expect(corpoAnteprima({ turni: ['l1'], serveMotivo: true, motivo: ' x ', scadeIl: '2027-07-08' }, '2027-07-07')).toEqual({ turni: ['l1'], scadeIl: '2027-07-08', motivo: 'x' });
  });

  it('il messaggio dopo l\'invio', () => {
    const e = { richiestaId: 'r', nome: 'Nina', scadeIl: '2027-07-07', modo: 'EMAIL' as const, email: 'INVIATA' as const, destinatari: ['Chiara Prova'] };
    expect(testoEsitoProposta(e)).toEqual({ tipo: 'ok', testo: 'Proposta inviata a Chiara Prova per Nina · scade mer 07/07' });
    expect(testoEsitoProposta({ ...e, modo: 'A_VOCE', email: null })).toEqual({ tipo: 'ok', testo: 'Avvisata a voce (Chiara Prova) per Nina · scade mer 07/07' });
    const non = testoEsitoProposta({ ...e, email: 'NON_PARTITA' });
    expect(non.tipo).toBe('avviso');
    expect(non.testo).toContain('L\'email non è partita: avvisa la famiglia a voce o per telefono.');
  });
});

describe('«Metti in lista d\'attesa…»', () => {
  const tutti = [{ lezioneId: 'a' }, { lezioneId: 'b' }, { lezioneId: 'c' }];
  it('parte dalle preferenze non rifiutate, nell\'ordine dato', () => {
    expect(turniPerAttesa({ preferenze: [{ lezioneId: 'c' }, { lezioneId: 'a' }], turniEsclusi: [{ lezioneId: 'a' }], qualsiasiTurno: false }, tutti)).toEqual(['c']);
  });
  it('con «qualsiasi turno» (o senza preferenze) tutti i turni del corso meno i rifiutati', () => {
    expect(turniPerAttesa({ preferenze: [], turniEsclusi: [{ lezioneId: 'b' }], qualsiasiTurno: true }, tutti)).toEqual(['a', 'c']);
    expect(turniPerAttesa({ preferenze: [], turniEsclusi: [], qualsiasiTurno: false }, tutti)).toEqual(['a', 'b', 'c']);
  });
  it('«fino al» proposto è la fine del periodo, se non è passata', () => {
    expect(finoAlProposto('2028-06-10', OGGI)).toBe('2028-06-10');
    expect(finoAlProposto('2027-07-01', OGGI)).toBe('');
    expect(finoAlProposto(null, OGGI)).toBe('');
  });
  it('si salva con almeno un turno, «fino al» vuoto o non passato, nota fino a 300', () => {
    expect(attesaValida(['a'], '', OGGI, '')).toBe(true);
    expect(attesaValida([], '', OGGI, '')).toBe(false);
    expect(attesaValida(['a'], '2027-07-04', OGGI, '')).toBe(false);
    expect(attesaValida(['a'], OGGI, OGGI, 'a'.repeat(300))).toBe(true);
    expect(attesaValida(['a'], OGGI, OGGI, 'a'.repeat(301))).toBe(false);
  });
});

describe('«Rinuncia» con il rimborso', () => {
  const anteprima = (extra: Partial<AnteprimaRinuncia> = {}): AnteprimaRinuncia => ({
    abbonamentoId: 'ab1', pagato: 150, percentuale: 40, scaglioneFinoAl: '2027-12-31', proposto: 60, modo: 'BORSELLINO', regolaAccesa: true, iscrizioneIniziata: true,
    ultimoGiorno: '2027-10-05', puoCorreggere: false, ...extra,
  });
  const dati = (extra: Partial<DatiRinuncia> = {}): DatiRinuncia => ({ anteprima: anteprima(), canale: 'TELEFONO', giorno: OGGI, oggi: OGGI, nota: '', importo: '', motivoImporto: '', modo: '', ...extra });

  it('le frasi del rimborso proposto, con due decimali', () => {
    expect(testoProposto(anteprima())).toBe('Recesso al 40%: 60,00 € su 150,00 € pagati.');
    expect(testoProposto(anteprima({ regolaAccesa: false, proposto: 0 }))).toBe('Nessuna regola di recesso accesa: rimborso proposto 0,00 €.');
    expect(testoProposto(anteprima({ pagato: 0, proposto: 0 }))).toBe('Non ha pagato niente: rimborso proposto 0,00 €.');
  });
  it('cosa succede all\'iscrizione', () => {
    expect(testoIscrizione(anteprima())).toBe('L\'iscrizione è già iniziata: finisce il giorno della rinuncia (ultimo giorno 05/10/2027).');
    expect(testoIscrizione(anteprima({ iscrizioneIniziata: false, ultimoGiorno: null }))).toBe('L\'iscrizione non è ancora iniziata: si toglie.');
  });
  it('senza correzione l\'importo è il proposto e non parte nel corpo', () => {
    expect(importoFinale(dati())).toBe(60);
    expect(importoCorretto(dati())).toBe(false);
    expect(mancaRinuncia(dati())).toBe('');
    expect(corpoRinuncia(dati())).toEqual({ canale: 'TELEFONO', giorno: OGGI, nota: null, rimborso: {} });
  });
  it('correggere serve il permesso, il motivo e un importo tra 0 e il pagato', () => {
    expect(mancaRinuncia(dati({ importo: '100' }))).toMatch(/permesso/);
    const ok = { anteprima: anteprima({ puoCorreggere: true }) };
    expect(mancaRinuncia(dati({ ...ok, importo: '100' }))).toBe('Scrivi il motivo della correzione.');
    expect(mancaRinuncia(dati({ ...ok, importo: '100', motivoImporto: 'Gesto di cortesia' }))).toBe('');
    expect(mancaRinuncia(dati({ ...ok, importo: '151', motivoImporto: 'x' }))).toMatch(/da 0,00/);
    expect(mancaRinuncia(dati({ ...ok, importo: '-1', motivoImporto: 'x' }))).toMatch(/da 0,00/);
    expect(mancaRinuncia(dati({ ...ok, importo: 'abc' }))).toBe('Scrivi un importo valido.');
    expect(corpoRinuncia(dati({ ...ok, importo: '100,00', motivoImporto: ' Gesto ' }))).toEqual({ canale: 'TELEFONO', giorno: OGGI, nota: null, rimborso: { importo: 100, nota: 'Gesto' } });
  });
  it('un importo uguale al proposto non è una correzione', () => {
    expect(importoCorretto(dati({ importo: '60,00' }))).toBe(false);
    expect(mancaRinuncia(dati({ importo: '60' }))).toBe('');
  });
  it('«a scelta» chiede dove va il rimborso, ma solo se c\'è qualcosa da rimborsare', () => {
    const scelta = { anteprima: anteprima({ modo: 'A_SCELTA' }) };
    expect(mancaRinuncia(dati(scelta))).toBe('Scegli dove va il rimborso.');
    expect(corpoRinuncia(dati({ ...scelta, modo: 'DENARO' })).rimborso).toEqual({ modo: 'DENARO' });
    expect(mancaRinuncia(dati({ anteprima: anteprima({ modo: 'A_SCELTA', proposto: 0 }) }))).toBe('');
  });
  it('canale, giorno e nota', () => {
    expect(mancaRinuncia(dati({ canale: 'APP' }))).toBe('Scegli come ha avvisato.');
    expect(mancaRinuncia(dati({ giorno: '2027-07-06' }))).toMatch(/futuro/);
    expect(mancaRinuncia(dati({ nota: 'a'.repeat(301) }))).toMatch(/nota/);
  });
  it('il messaggio dopo la rinuncia', () => {
    expect(testoEsitoRinuncia('Nina Prova', dati())).toBe('Nina Prova ha rinunciato: rimborso 60,00 € nel borsellino.');
    expect(testoEsitoRinuncia('Nina Prova', dati({ anteprima: anteprima({ proposto: 0 }) }))).toBe('Nina Prova ha rinunciato: nessun rimborso.');
    expect(testoEsitoRinuncia('Nina Prova', dati({ anteprima: anteprima({ modo: 'A_SCELTA' }), modo: 'DENARO' }))).toBe('Nina Prova ha rinunciato: rimborso 60,00 € da restituire in denaro.');
  });
});

describe('«Chiudi la campagna»', () => {
  const rimaste = { nuoveInGraduatoria: 8, nuoveScadute: 3, riconferme: 2 };
  it('con proposte aperte non si chiude', () => {
    expect(puoChiudere({ proposteAperte: [] })).toBe(true);
    expect(puoChiudere({ proposteAperte: [{} as never] })).toBe(false);
  });
  it('«in attesa» manda le nuove in lista e chiude le riconferme; «chiudi» chiude tutto', () => {
    expect(effettoChiusura({ rimaste }, 'ATTESA')).toEqual({ inAttesa: 11, chiuse: 2 });
    expect(effettoChiusura({ rimaste }, 'CHIUDI')).toEqual({ inAttesa: 0, chiuse: 13 });
  });
  it('la frase dell\'effetto', () => {
    expect(testoEffettoChiusura({ inAttesa: 11, chiuse: 2 })).toBe('11 vanno in lista d\'attesa, 2 si chiudono.');
    expect(testoEffettoChiusura({ inAttesa: 1, chiuse: 1 })).toBe('1 va in lista d\'attesa, 1 si chiude.');
    expect(testoEffettoChiusura({ inAttesa: 0, chiuse: 0 })).toBe('Nessuna richiesta rimasta.');
  });
});

describe('la pagina della campagna', () => {
  const aperta = (azioni = {}) => ({ stato: 'APERTA', azioni });
  it('«Apri i posti liberati» con qualcuno in coda, «Chiudi…» se il server lo permette', () => {
    expect(offerteFineCampagna(aperta({ chiudi: true }), 4, true)).toEqual({ scorrimento: true, chiudi: true });
    expect(offerteFineCampagna(aperta({ chiudi: true }), 0, true)).toEqual({ scorrimento: false, chiudi: true });
    expect(offerteFineCampagna(aperta({ scorrimento: true }), null, true)).toEqual({ scorrimento: true, chiudi: false });
    expect(offerteFineCampagna(aperta({}), 4, false)).toEqual({ scorrimento: false, chiudi: false });
    expect(offerteFineCampagna({ stato: 'CHIUSA', azioni: { chiudi: true, scorrimento: true } }, 4, true)).toEqual({ scorrimento: false, chiudi: false });
  });
});
