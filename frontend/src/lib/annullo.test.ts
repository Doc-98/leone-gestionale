import { describe, expect, it } from 'vitest';
import {
  alternaAmbito, ammetteTesto, corpoAnnullo, corpoVoce, erroreScelta, erroreVoce, etichetteAmbiti, giornoMese, motivoInRiga, motivoObbligatorio,
  mostraContatore, rigaStorico, titoloAnnullo, type VoceScelta,
  conCosaAddebito, conseguenzaAnnullo, erroreNonValido, pillolaNonValido, rigaNonValido, storicoDi,
} from './annullo';

const NB = ' ';
const voci: VoceScelta[] = [
  { id: 'v1', testo: 'Registrato due volte', conTesto: false },
  { id: 'v2', testo: 'Importo sbagliato', conTesto: false },
  { id: 'altro', testo: 'Altro', conTesto: true },
];

describe('titolo della domanda', () => {
  it('pagamento: importo con due decimali, metodo minuscolo e data breve', () => {
    expect(titoloAnnullo('PAGAMENTO', { importo: 45, metodo: 'Contanti', data: '2026-11-12' })).toBe(`Annullare il pagamento di 45,00${NB}€, contanti, 12/11?`);
  });
  it('pagamento: un dato che manca si salta', () => {
    expect(titoloAnnullo('PAGAMENTO', { importo: 18.5 })).toBe(`Annullare il pagamento di 18,50${NB}€?`);
    expect(titoloAnnullo('PAGAMENTO')).toBe('Annullare il pagamento?');
  });
  it('addebito, ricevuta, abbonamento, tesseramento, certificato', () => {
    expect(titoloAnnullo('ADDEBITO', { descrizione: 'Cuffia e occhialini', importo: 5 })).toBe(`Annullare l'addebito «Cuffia e occhialini» di 5,00${NB}€?`);
    expect(titoloAnnullo('RICEVUTA', { numero: '2026-0042' })).toBe('Annullare la ricevuta 2026-0042?');
    expect(titoloAnnullo('RICEVUTA', { numero: 'F-12', documento: 'fattura' })).toBe('Annullare la fattura F-12?');
    expect(titoloAnnullo('ABBONAMENTO', { descrizione: 'Delfino giallo 2026/27' })).toBe("Annullare l'abbonamento Delfino giallo 2026/27?");
    expect(titoloAnnullo('TESSERAMENTO', { stagione: '2026/27' })).toBe('Annullare il tesseramento 2026/27?');
    expect(titoloAnnullo('CERTIFICATO', { scadenza: '2027-03-31' })).toBe('Annullare il certificato con scadenza 31/03?');
  });
});

describe('regole per ambito', () => {
  it('il motivo è obbligatorio per i soldi, facoltativo per la scheda', () => {
    expect(['PAGAMENTO', 'ADDEBITO', 'RICEVUTA'].every((a) => motivoObbligatorio(a as never))).toBe(true);
    expect(['ABBONAMENTO', 'TESSERAMENTO', 'CERTIFICATO'].some((a) => motivoObbligatorio(a as never))).toBe(false);
  });
  it('il certificato non ammette testo', () => {
    expect(ammetteTesto('CERTIFICATO')).toBe(false);
    expect(ammetteTesto('PAGAMENTO')).toBe(true);
  });
});

describe('validazione della scelta', () => {
  it('obbligatorio: senza voce non si annulla', () => {
    expect(erroreScelta('PAGAMENTO', voci, { motivoId: null, testo: '' })).toBeTruthy();
    expect(erroreScelta('PAGAMENTO', voci, { motivoId: 'v1', testo: '' })).toBeNull();
  });
  it('una voce che non c\'è più (o non è di questo ambito) vale come nessuna scelta', () => {
    expect(erroreScelta('RICEVUTA', voci, { motivoId: 'sparita', testo: '' })).toBeTruthy();
  });
  it('facoltativo: senza voce va bene', () => {
    expect(erroreScelta('ABBONAMENTO', voci, { motivoId: null, testo: '' })).toBeNull();
  });
  it('«Altro» chiede il testo, non vuoto e al massimo 300 caratteri', () => {
    expect(erroreScelta('PAGAMENTO', voci, { motivoId: 'altro', testo: '   ' })).toBeTruthy();
    expect(erroreScelta('PAGAMENTO', voci, { motivoId: 'altro', testo: 'ok' })).toBeNull();
    expect(erroreScelta('PAGAMENTO', voci, { motivoId: 'altro', testo: 'a'.repeat(300) })).toBeNull();
    expect(erroreScelta('PAGAMENTO', voci, { motivoId: 'altro', testo: 'a'.repeat(301) })).toBeTruthy();
  });
  it('certificato: anche se una voce chiedesse il testo, non lo chiede', () => {
    expect(erroreScelta('CERTIFICATO', voci, { motivoId: 'altro', testo: '' })).toBeNull();
  });
});

describe('corpo della richiesta', () => {
  it('voce senza testo: il testo è null anche se prima si era scritto qualcosa', () => {
    expect(corpoAnnullo('PAGAMENTO', voci, { motivoId: 'v2', testo: 'avanzo' })).toEqual({ motivoId: 'v2', testo: null });
  });
  it('«Altro»: il testo ripulito', () => {
    expect(corpoAnnullo('PAGAMENTO', voci, { motivoId: 'altro', testo: '  Pagato due volte ' })).toEqual({ motivoId: 'altro', testo: 'Pagato due volte' });
  });
  it('senza voce: tutto null; certificato: mai testo', () => {
    expect(corpoAnnullo('TESSERAMENTO', voci, { motivoId: null, testo: 'x' })).toEqual({ motivoId: null, testo: null });
    expect(corpoAnnullo('CERTIFICATO', voci, { motivoId: 'altro', testo: 'diagnosi' })).toEqual({ motivoId: 'altro', testo: null });
  });
});

describe('contatore', () => {
  it('compare solo da 250 caratteri', () => {
    expect(mostraContatore('a'.repeat(249))).toBe(false);
    expect(mostraContatore('a'.repeat(250))).toBe(true);
  });
});

describe('riga dello storico', () => {
  it('data breve, chi e voce', () => {
    expect(giornoMese('2026-11-12')).toBe('12/11');
    expect(rigaStorico({ annullatoIl: '2026-11-12T10:30:00Z', annullatoDa: 'Giulia Rossi', motivoVoce: 'Persona sbagliata' })).toBe('annullato il 12/11 da Giulia Rossi · Persona sbagliata');
  });
  it('«Altro» con il testo dopo i due punti; annullo vecchio con solo il testo', () => {
    expect(motivoInRiga({ motivoVoce: 'Altro', motivoTesto: 'Pagato due volte' })).toBe('Altro: Pagato due volte');
    expect(motivoInRiga({ motivoVoce: null, motivoTesto: 'registrato due volte' })).toBe('registrato due volte');
  });
  it('senza motivo e senza autore la riga finisce con la data; femminile e a catena', () => {
    expect(rigaStorico({ annullatoIl: '2026-11-12T10:30:00Z' })).toBe('annullato il 12/11');
    expect(rigaStorico({ annullatoIl: '2026-11-12T10:30:00Z', annullatoDa: 'Giulia Rossi', femminile: true, motivoVoce: 'Dati sbagliati' })).toBe('annullata il 12/11 da Giulia Rossi · Dati sbagliati');
    expect(rigaStorico({ annullatoIl: '2026-11-12T10:30:00Z', annullatoDa: 'Giulia Rossi', automatico: true, motivoVoce: 'Pagamento annullato' })).toBe('annullato in automatico il 12/11 · Pagamento annullato');
  });
  it('la data è quella di Roma (a mezzanotte e mezza è già il giorno dopo)', () => {
    expect(rigaStorico({ annullatoIl: '2026-11-11T23:30:00Z' })).toBe('annullato il 12/11');
  });
});

describe('riga dello storico di pagamenti, addebiti e ricevute', () => {
  const base = { annullatoIl: '2026-11-12T10:30:00Z', annullatoDa: 'Giulia Rossi' };
  it('non annullata: niente riga', () => {
    expect(storicoDi({ annullatoIl: null })).toBeNull();
    expect(storicoDi({})).toBeNull();
  });
  it('la voce; il testo libero solo con «Altro»', () => {
    expect(storicoDi({ ...base, motivoVoce: 'Registrato due volte' })).toBe('annullato il 12/11 da Giulia Rossi · Registrato due volte');
    expect(storicoDi({ ...base, motivoVoce: 'Altro', motivoTesto: 'Pagato due volte' }, { femminile: true })).toBe('annullata il 12/11 da Giulia Rossi · Altro: Pagato due volte');
  });
  it('un annullo vecchio ha solo il testo libero di prima; una voce senza testo non lo prende dal campo vecchio', () => {
    expect(storicoDi({ ...base, motivoAnnullamento: 'registrato due volte' })).toBe('annullato il 12/11 da Giulia Rossi · registrato due volte');
    expect(storicoDi({ ...base, motivoVoce: 'Importo sbagliato', motivoAnnullamento: 'Importo sbagliato' })).toBe('annullato il 12/11 da Giulia Rossi · Importo sbagliato');
  });
  it('a catena: «con il pagamento» al posto dell\'autore, col solo testo della causa', () => {
    const catena = { ...base, annulloAutomatico: true, motivoVoce: 'Pagamento annullato', motivoTesto: 'Importo sbagliato' };
    expect(storicoDi({ ...catena }, { femminile: true, conCosa: 'il pagamento' })).toBe('annullata il 12/11 con il pagamento · Importo sbagliato');
    expect(storicoDi({ ...base, annulloAutomatico: true, motivoVoce: 'Abbonamento annullato', motivoTesto: null }, { conCosa: "l'abbonamento" })).toBe("annullato il 12/11 con l'abbonamento");
    // senza sapere con cosa, resta «in automatico»
    expect(storicoDi({ ...base, annulloAutomatico: true, motivoVoce: 'Pagamento annullato' })).toBe('annullato in automatico il 12/11 · Pagamento annullato');
  });
  it('con cosa si annulla un addebito', () => {
    expect(conCosaAddebito('ABBONAMENTO', 'Abbonamento annullato')).toBe("l'abbonamento");
    expect(conCosaAddebito('TESSERAMENTO', 'Tesseramento annullato')).toBe('il tesseramento');
    expect(conCosaAddebito('ALTRO', 'Abbonamento annullato')).toBeNull();
    // le rate chiuse dal recesso hanno la stessa origine ma non sono annullate con l'abbonamento
    expect(conCosaAddebito('ABBONAMENTO', 'Recesso')).toBeNull();
    expect(conCosaAddebito('ABBONAMENTO')).toBeNull();
    expect(storicoDi({ annullatoIl: '2026-12-01T10:00:00Z', annulloAutomatico: true, motivoVoce: 'Recesso', motivoTesto: 'Recesso dal 01/12/2026' }, { conCosa: conCosaAddebito('ABBONAMENTO', 'Recesso') }))
      .toBe('annullato in automatico il 01/12 · Recesso: Recesso dal 01/12/2026');
  });
});

describe('la conseguenza nel foglio', () => {
  it('una riga corta per tipo, il resto nel fumetto', () => {
    expect(conseguenzaAnnullo('ABBONAMENTO')?.testo).toBe('Si annullano anche gli addebiti non pagati.');
    expect(conseguenzaAnnullo('TESSERAMENTO')?.testo).toBe('Si annullano anche gli addebiti non pagati.');
    expect(conseguenzaAnnullo('RICEVUTA')?.testo).toBe('Il numero resta usato.');
    expect(conseguenzaAnnullo('PAGAMENTO')?.testo).toBe('Si annullano anche le sue ricevute.');
    expect(conseguenzaAnnullo('PAGAMENTO', { contanti: true })?.dettaglio).toContain('cassa di oggi');
  });
  it('addebito e certificato non hanno niente da aggiungere', () => {
    expect(conseguenzaAnnullo('ADDEBITO')).toBeUndefined();
    expect(conseguenzaAnnullo('CERTIFICATO')).toBeUndefined();
  });
});

describe('certificato «non più valido»', () => {
  it('serve la data, non prima del rilascio, e la causa scelta', () => {
    expect(erroreNonValido({ dal: '', perche: 'SOSPESO' })).toBeTruthy();
    expect(erroreNonValido({ dal: '2026-08-31', perche: 'SOSPESO', rilasciatoIl: '2026-09-01' })).toContain('01/09/2026');
    expect(erroreNonValido({ dal: '2026-12-03', perche: null, rilasciatoIl: '2026-09-01' })).toBeTruthy();
    expect(erroreNonValido({ dal: '2026-12-03', perche: 'REVOCATO', rilasciatoIl: '2026-09-01' })).toBeNull();
    expect(erroreNonValido({ dal: '2026-12-03', perche: 'REVOCATO', rilasciatoIl: null })).toBeNull();
  });
  it('la pillola e la riga sotto', () => {
    expect(pillolaNonValido('2026-12-03')).toBe('Non più valido dal 03/12/2026');
    expect(rigaNonValido({ nonValidoPerche: 'SOSPESO', nonValidoSegnatoIl: '2026-12-04T09:00:00Z', nonValidoSegnatoDa: 'Giulia Rossi' })).toBe('sospeso · segnato il 04/12/2026 da Giulia Rossi');
    expect(rigaNonValido({ nonValidoPerche: 'REVOCATO' })).toBe('revocato');
  });
});

describe('impostazioni: voci', () => {
  it('«Tutti i tipi» quando vale per tutti e sei; altrimenti i nomi nell\'ordine di sempre', () => {
    expect(etichetteAmbiti(['CERTIFICATO', 'PAGAMENTO', 'ADDEBITO', 'RICEVUTA', 'ABBONAMENTO', 'TESSERAMENTO'])).toEqual(['Tutti i tipi']);
    expect(etichetteAmbiti(['RICEVUTA', 'PAGAMENTO', 'ADDEBITO'])).toEqual(['Pagamento', 'Addebito', 'Ricevuta']);
  });
  it('alterna un ambito restando nell\'ordine', () => {
    expect(alternaAmbito(['RICEVUTA'], 'PAGAMENTO')).toEqual(['PAGAMENTO', 'RICEVUTA']);
    expect(alternaAmbito(['PAGAMENTO', 'RICEVUTA'], 'PAGAMENTO')).toEqual(['RICEVUTA']);
  });
  it('la bozza vuole un testo (≤ 80), almeno un tipo, e col certificato niente testo da scrivere', () => {
    expect(erroreVoce({ testo: ' ', ambiti: ['PAGAMENTO'], conTesto: false })).toBeTruthy();
    expect(erroreVoce({ testo: 'a'.repeat(81), ambiti: ['PAGAMENTO'], conTesto: false })).toBeTruthy();
    expect(erroreVoce({ testo: 'Date sbagliate', ambiti: [], conTesto: false })).toBeTruthy();
    expect(erroreVoce({ testo: 'Altro', ambiti: ['CERTIFICATO'], conTesto: true })).toBeTruthy();
    expect(erroreVoce({ testo: 'Date sbagliate', ambiti: ['CERTIFICATO'], conTesto: false })).toBeNull();
  });
  it('il corpo spegne «chiede un testo» con il certificato e mette gli ambiti in ordine', () => {
    expect(corpoVoce({ testo: ' Altro ', ambiti: ['CERTIFICATO', 'ABBONAMENTO'], conTesto: true }, true)).toEqual({ testo: 'Altro', ambiti: ['ABBONAMENTO', 'CERTIFICATO'], conTesto: false, attivo: true });
  });
});
