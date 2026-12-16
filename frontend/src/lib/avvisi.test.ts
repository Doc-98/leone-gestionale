import { describe, expect, it } from 'vitest';
import {
  attesaProssima, cifraCampanella, etichettaCampanella, indirizzoAvviso, numerinoSezione, quandoAvviso, rigaTre, segnaLettoInLocale,
  titoloDaLeggere, togliAvviso, unisciUrgenti, vociDaFareVisibili, type AvvisoStaff, type VoceDaFare,
} from './avvisi';

const av = (id: string, creatoIl: string, extra: Partial<AvvisoStaff> = {}): AvvisoStaff => ({
  id, tipo: 'RICHIESTA_DA_GESTIRE', categoria: 'SERVIZIO', titolo: `Avviso ${id}`, testo: null, luogo: null, creatoIl, letto: false, lettoIl: null, collegamento: null, ...extra,
});
const voce = (sezione: string, numero: number): VoceDaFare => ({ codice: sezione, etichetta: sezione, numero, sezione, azione: 'Vai' });
const ORA = new Date('2026-12-15T17:00:00Z');

describe('campanella', () => {
  it('cifra', () => {
    expect([0, -1, 4, 99, 100].map(cifraCampanella)).toEqual([null, null, '4', '99', '99+']);
  });
  it('etichetta', () => {
    expect(etichettaCampanella(0, 0)).toBe('Avvisi, nessuno da leggere');
    expect(etichettaCampanella(1, 0)).toBe('Avvisi, 1 da leggere');
    expect(etichettaCampanella(4, 1)).toBe('Avvisi, 4 da leggere, 1 urgente');
    expect(etichettaCampanella(5, 2)).toBe('Avvisi, 5 da leggere, 2 urgenti');
    expect(etichettaCampanella(1200, 0)).toBe('Avvisi, 1.200 da leggere');
  });
  it('titolo', () => {
    expect(titoloDaLeggere(0)).toBe('Da leggere');
    expect(titoloDaLeggere(4)).toBe('Da leggere · 4');
  });
});

describe('indirizzoAvviso', () => {
  it('sezioni note', () => {
    expect(indirizzoAvviso({ sezione: 'approva', rif: 'r1' })).toBe('#/approva/r1');
    expect(indirizzoAvviso({ sezione: 'approva', rif: null })).toBe('#/approva');
    expect(indirizzoAvviso({ sezione: 'richieste', rif: 'r1' })).toBe('#/richieste');
    expect(indirizzoAvviso({ sezione: 'pianifica', rif: '2026-12-17' })).toBe('#/pianifica/2026-12-17');
    expect(indirizzoAvviso({ sezione: 'pianifica', rif: null })).toBe('#/pianifica');
    expect(indirizzoAvviso({ sezione: 'clienti', rif: 'p1' })).toBe('#/clienti/p1');
    expect(indirizzoAvviso({ sezione: 'clienti', rif: null })).toBe('#/clienti');
    expect(indirizzoAvviso({ sezione: 'incassi', rif: 'x' })).toBe('#/incassi');
    expect(indirizzoAvviso({ sezione: 'tornello', rif: null })).toBe('#/tornello');
  });
  it('sconosciuta o assente', () => {
    expect(indirizzoAvviso({ sezione: 'boh', rif: null })).toBeNull();
    expect(indirizzoAvviso(null)).toBeNull();
  });
});

describe('quando', () => {
  it('stesso giorno, altro giorno, altro anno', () => {
    expect(quandoAvviso('2026-12-15T15:42:00Z', ORA)).toBe('16:42');
    expect(quandoAvviso('2026-12-14T17:20:00Z', ORA)).toBe('lun 14/12 · 18:20');
    expect(quandoAvviso('2026-12-14T23:30:00Z', ORA)).toBe('00:30');
    expect(quandoAvviso('2026-12-30T10:00:00Z', new Date('2027-01-02T10:00:00Z'))).toBe('30/12/2026 · 11:00');
  });
  it('cambio d\'ora (25/10/2026) e mezzanotte di Roma', () => {
    expect(quandoAvviso('2026-10-25T01:30:00Z', new Date('2026-10-25T12:00:00Z'))).toBe('02:30');
    expect(quandoAvviso('2026-10-24T22:30:00Z', new Date('2026-10-25T12:00:00Z'))).toBe('00:30');
    expect(quandoAvviso('2026-10-24T21:59:00Z', new Date('2026-10-25T12:00:00Z'))).toBe('sab 24/10 · 23:59');
  });
  it('terza riga', () => {
    expect(rigaTre({ luogo: 'Piscina', creatoIl: '2026-12-15T15:30:00Z' }, ORA)).toBe('Piscina · 16:30');
    expect(rigaTre({ luogo: null, creatoIl: '2026-12-14T17:20:00Z' }, ORA)).toBe('lun 14/12 · 18:20');
  });
});

describe('da fare e numerini', () => {
  it('voci visibili', () => {
    expect(vociDaFareVisibili([voce('approva', 0), voce('incassi', 2)]).map((v) => v.sezione)).toEqual(['incassi']);
  });
  it('numerino per sezione', () => {
    const v = [voce('approva', 3), voce('incassi', 1), voce('altro', 2), voce('vuota', 0)];
    expect(numerinoSezione(v, 'approva')).toEqual({ n: 3, testo: '3 richieste da gestire' });
    expect(numerinoSezione([voce('approva', 1)], 'approva')?.testo).toBe('1 richiesta da gestire');
    expect(numerinoSezione(v, 'incassi')).toEqual({ n: 1, testo: '1 avviso della cassa', avviso: true });
    expect(numerinoSezione(v, 'altro')).toEqual({ n: 2, testo: '2 da fare' });
    expect(numerinoSezione(v, 'vuota')).toBeNull();
    expect(numerinoSezione(v, 'nessuna')).toBeNull();
  });
});

describe('urgenti, tolta, attesa, lettura locale', () => {
  it('unisce senza doppioni e ordina', () => {
    const b = av('b', '2026-12-15T10:00:00Z');
    const c = av('c', '2026-12-15T10:05:00Z');
    expect(unisciUrgenti([b], [c, b]).map((a) => a.id)).toEqual(['c', 'b']);
    const nuovaB = { ...b, titolo: 'nuovo' };
    expect(unisciUrgenti([b], [nuovaB])[0].titolo).toBe('nuovo');
    const otto = Array.from({ length: 8 }, (_, i) => av(`a${i}`, `2026-12-15T10:0${i}:00Z`));
    expect(unisciUrgenti([], otto).map((a) => a.id)).toEqual(['a7', 'a6', 'a5', 'a4', 'a3', 'a2']);
  });
  it('toglie', () => {
    const l = [av('a', '2026-12-15T10:00:00Z')];
    expect(togliAvviso(l, 'a')).toEqual([]);
    const copia = togliAvviso(l, 'x');
    expect(copia).toEqual(l);
    expect(copia).not.toBe(l);
  });
  it('attesa', () => {
    expect(attesaProssima(null, true)).toBeNull();
    expect(attesaProssima({ aggiornaTraSecondi: 15 }, true)).toBeNull();
    expect(attesaProssima(null, false)).toBe(30000);
    expect([5, 15, 30, 600].map((s) => attesaProssima({ aggiornaTraSecondi: s }, false))).toEqual([15000, 15000, 30000, 60000]);
  });
  it('segna letto in locale', () => {
    const a = av('a', '2026-12-15T10:00:00Z');
    const g = av('g', '2026-12-14T10:00:00Z', { letto: true, lettoIl: 'x' });
    const dati = { daLeggere: [a], giaLetti: [g] };
    const r = segnaLettoInLocale(dati, 'a', '2026-12-15T11:00:00Z');
    expect(r.daLeggere).toEqual([]);
    expect(r.giaLetti.map((x) => x.id)).toEqual(['a', 'g']);
    expect(r.giaLetti[0]).toMatchObject({ letto: true, lettoIl: '2026-12-15T11:00:00Z' });
    expect(dati.daLeggere[0].letto).toBe(false);
    expect(segnaLettoInLocale(dati, 'g', 'z')).toEqual(dati);
    expect(segnaLettoInLocale(dati, 'zz', 'z')).toEqual(dati);
  });
});
