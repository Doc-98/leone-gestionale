import { describe, expect, it } from 'vitest';
import {
  alternaAmbito, ammetteTesto, corpoAnnullo, corpoVoce, erroreScelta, erroreVoce, etichetteAmbiti, giornoMese, motivoInRiga, motivoObbligatorio,
  mostraContatore, rigaStorico, titoloAnnullo, type VoceScelta,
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
    expect(titoloAnnullo('CERTIFICATO', { scadenza: '2027-03-31' })).toBe('Annullare il certificato medico con scadenza 31/03?');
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
