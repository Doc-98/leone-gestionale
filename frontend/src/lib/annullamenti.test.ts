import { describe, expect, it } from 'vitest';
import {
  catenaDellaRiga, chiDellaRiga, cosaDellaRiga, importoDellaRiga, motivoDellaRiga, operatoreValido, opzioniTipo, parametriAnnullamenti,
  quandoRiga, restituitoDellaRiga, urlCsvAnnullamenti, urlElencoAnnullamenti,
} from './annullamenti';

const f = { dal: '2026-11-01', al: '2026-11-30', operatore: '', tipo: '' };

describe('tipi e filtri', () => {
  it('con «Clienti» ci sono tutti i tipi, senza solo i soldi', () => {
    expect(opzioniTipo(true).map((t) => t.nome)).toEqual(['Tutti i tipi', 'Pagamento', 'Addebito', 'Ricevuta', 'Abbonamento', 'Tesseramento', 'Certificato', 'Sospensione']);
    expect(opzioniTipo(false).map((t) => t.nome)).toEqual(['Tutti i tipi', 'Pagamento', 'Addebito', 'Ricevuta']);
  });
  it('operatore e tipo vuoti non vanno nella richiesta; scelti sì, uguali per elenco e CSV', () => {
    expect(parametriAnnullamenti(f)).toBe('dal=2026-11-01&al=2026-11-30');
    const g = { ...f, operatore: 'p1', tipo: 'PAGAMENTO' };
    expect(urlElencoAnnullamenti(g)).toBe('/api/annullamenti?dal=2026-11-01&al=2026-11-30&operatore=p1&tipo=PAGAMENTO');
    expect(urlCsvAnnullamenti(g)).toBe('/api/annullamenti.csv?dal=2026-11-01&al=2026-11-30&operatore=p1&tipo=PAGAMENTO');
  });
  it('un operatore che non c\'è più nel periodo torna a «tutti»', () => {
    expect(operatoreValido([{ id: 'a' }], 'a')).toBe('a');
    expect(operatoreValido([{ id: 'a' }], 'b')).toBe('');
  });
});

describe('le parole di una riga', () => {
  it('cosa: l\'addebito prende il nome del tipo, gli altri hanno già il loro', () => {
    expect(cosaDellaRiga({ tipo: 'ADDEBITO', descrizione: 'Lezione di prova' })).toBe('Addebito · Lezione di prova');
    expect(cosaDellaRiga({ tipo: 'RICEVUTA', descrizione: 'Ricevuta 2026-0042' })).toBe('Ricevuta 2026-0042');
  });
  it('chi: il nome, «In automatico» senza autore a catena', () => {
    expect(chiDellaRiga({ da: 'Giulia Rossi', automatico: false })).toBe('Giulia Rossi');
    expect(chiDellaRiga({ da: null, automatico: true })).toBe('In automatico');
    expect(chiDellaRiga({ da: null, automatico: false })).toBe('–');
  });
  it('il testo del motivo c\'è solo se c\'è (con «Altro»); un annullo vecchio ha solo il testo', () => {
    expect(motivoDellaRiga({ motivoVoce: 'Persona sbagliata', motivoTesto: null })).toBe('Persona sbagliata');
    expect(motivoDellaRiga({ motivoVoce: 'Altro', motivoTesto: 'rifatto sul turno del giovedì' })).toBe('Altro: rifatto sul turno del giovedì');
    expect(motivoDellaRiga({ motivoVoce: null, motivoTesto: 'scritto a mano' })).toBe('scritto a mano');
  });
  it('importo a due decimali, trattino senza', () => {
    expect(importoDellaRiga({ importo: 45 })).toBe('45,00\u00a0€');
    expect(importoDellaRiga({ importo: null })).toBe('–');
  });
  it('restituiti: solo se i contanti sono usciti', () => {
    const oggi = '2026-11-30';
    expect(restituitoDellaRiga({ restituito: 45, quando: '2026-11-30T09:12:00Z' }, oggi)).toBe('45,00\u00a0€ restituiti dalla cassa di oggi');
    expect(restituitoDellaRiga({ restituito: 45, quando: '2026-11-19T17:40:00Z' }, oggi)).toBe('45,00\u00a0€ restituiti dalla cassa del 19/11');
    expect(restituitoDellaRiga({ restituito: null, quando: '2026-11-30T09:12:00Z' }, oggi)).toBeNull();
  });
  it('catena: «annullata» per ricevute e sospensioni, «annullato» per gli altri', () => {
    expect(catenaDellaRiga({ tipo: 'RICEVUTA', descrizione: 'Ricevuta 2026-0041' })).toBe('Ricevuta 2026-0041 · annullata a catena');
    expect(catenaDellaRiga({ tipo: 'ADDEBITO', descrizione: 'Rata di gennaio' })).toBe('Addebito · Rata di gennaio · annullato a catena');
  });
  it('quando: «oggi · ora» o la data', () => {
    expect(quandoRiga('2026-11-30T09:12:00Z', '2026-11-30')).toBe('oggi · 10:12');
    expect(quandoRiga('2026-11-19T17:40:00Z', '2026-11-30')).toBe('19/11/2026 · 18:40');
  });
});
