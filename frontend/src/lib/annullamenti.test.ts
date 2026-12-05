import { describe, expect, it } from 'vitest';
import type { RigaAnnullamento } from './annullamenti';
import { creaOrdine } from './ordine.svelte';
import {
  COLONNE_ANNULLAMENTI, catenaDellaRiga, chiDellaRiga, cosaDellaRiga, importoDellaRiga, motivoDellaRiga, operatoreValido, opzioniTipo, parametriAnnullamenti,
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

describe('colonne ordinabili (ADR 0034)', () => {
  const r = (id: string, extra: Partial<RigaAnnullamento> = {}): RigaAnnullamento => ({
    id, quando: '2026-11-10T10:00:00Z', tipo: 'PAGAMENTO', descrizione: 'Pagamento del 10/11 · Contanti', importo: 10, personaId: null, persona: 'Anna Prova', daId: null, da: 'Giulia Verdi',
    motivoVoce: null, motivoTesto: null, automatico: false, restituito: null, collegateTesto: null, collegate: [], ...extra,
  });
  const col = (id: string) => COLONNE_ANNULLAMENTI.find((c) => c.id === id)!;
  const righe = [
    r('a', { quando: '2026-11-10T10:00:00Z', importo: 30, da: 'Paolo Neri', persona: 'Zoe Prova' }),
    r('b', { quando: '2026-11-12T10:00:00Z', importo: null, da: null, persona: null, tipo: 'RICEVUTA', descrizione: 'Ricevuta 2026-0042' }),
    r('c', { quando: '2026-11-11T10:00:00Z', importo: 5, da: 'Giulia Verdi', persona: 'Anna Prova' }),
  ];
  const ordinate = (id: string) => creaOrdine('prova-annullamenti', COLONNE_ANNULLAMENTI, { colonna: id, verso: 'su' }).ordina(righe).map((x) => x.id);

  it('si ordinano quando, operatore, cosa, importo e persona; il motivo no', () => {
    expect(COLONNE_ANNULLAMENTI.map((c) => c.id)).toEqual(['quando', 'operatore', 'cosa', 'importo', 'persona']);
    expect(col('quando').versoIniziale).toBe('giu');
  });
  it('quando: nel tempo; importo: come numero; operatore e persona: come testo', () => {
    expect(ordinate('quando')).toEqual(['a', 'c', 'b']);
    expect(ordinate('importo')).toEqual(['c', 'a', 'b']);
    expect(ordinate('operatore')).toEqual(['c', 'a', 'b']);
    expect(ordinate('persona')).toEqual(['c', 'a', 'b']);
    expect(ordinate('cosa')[0]).toBe('a'); // «Pagamento…» prima di «Ricevuta…»
  });
  it('senza importo, operatore o persona la riga è «vuota» e va in fondo (in tutti e due i versi)', () => {
    for (const id of ['importo', 'operatore', 'persona']) expect(col(id).confronta.vuoto?.(righe[1]), id).toBe(true);
    expect(col('importo').confronta.vuoto?.(righe[0])).toBe(false);
    const o = creaOrdine('prova-annullamenti', COLONNE_ANNULLAMENTI, { colonna: 'importo', verso: 'giu' });
    expect(o.ordina(righe).map((x) => x.id)).toEqual(['a', 'c', 'b']);
  });
});
