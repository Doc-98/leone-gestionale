import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from './api';
import { creaOrdine, leggiStato, perData, perNumero, perTesto, poi, scriviStato, type ColonnaOrdine } from './ordine.svelte';
import { sessione } from './sessione.svelte';

interface Riga { id: number; nome: string; cognome: string | null; importo: number | null; quando: string | null }

const righe: Riga[] = [
  { id: 1, nome: 'Anna', cognome: 'Villa', importo: 30, quando: '2026-11-03' },
  { id: 2, nome: 'Bruno', cognome: 'Arosio', importo: 10, quando: '2026-11-05' },
  { id: 3, nome: 'Carla', cognome: null, importo: null, quando: null },
  { id: 4, nome: 'Dario', cognome: 'Ferri', importo: 10, quando: '2026-11-01' },
  { id: 5, nome: 'Elena', cognome: 'àlbero', importo: 20, quando: '2026-11-05' },
];
const colonne: ColonnaOrdine<Riga>[] = [
  { id: 'persona', titolo: 'Persona', confronta: poi(perTesto((r) => r.cognome), perTesto((r) => r.nome)) },
  { id: 'importo', titolo: 'Importo', confronta: perNumero((r) => r.importo), tipo: 'numero' },
  { id: 'quando', titolo: 'Quando', confronta: perData((r) => r.quando), versoIniziale: 'giu', tipo: 'data' },
];
const ids = (rs: Riga[]) => rs.map((r) => r.id);

const memoria = new Map<string, string>();
beforeEach(() => {
  memoria.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memoria.get(k) ?? null,
    setItem: (k: string, v: string) => memoria.set(k, v),
    removeItem: (k: string) => memoria.delete(k),
  });
  sessione.utente = { accountId: 'acc-1' } as Me;
});
afterEach(() => {
  vi.unstubAllGlobals();
  sessione.utente = null;
});

describe('confronti pronti', () => {
  it('il testo si ordina all\'italiana, senza badare ad accenti e maiuscole, e a parità decide il secondo criterio', () => {
    const o = creaOrdine('prova', colonne, { colonna: 'persona' });
    // àlbero (Elena) conta come «albero» e viene prima di Arosio
    expect(ids(o.ordina(righe))).toEqual([5, 2, 4, 1, 3]);
  });
  it('i numeri si ordinano come numeri', () => {
    const o = creaOrdine('prova', colonne, { colonna: 'importo' });
    expect(ids(o.ordina(righe))).toEqual([2, 4, 5, 1, 3]);
  });
  it('le date ISO si ordinano nel tempo', () => {
    const o = creaOrdine('prova', colonne, { colonna: 'quando', verso: 'su' });
    expect(ids(o.ordina(righe))).toEqual([4, 1, 2, 5, 3]);
  });
});

describe('ordina', () => {
  it('i vuoti stanno in fondo in tutti e due i versi', () => {
    const o = creaOrdine('prova', colonne, { colonna: 'importo' });
    expect(o.ordina(righe).at(-1)?.id).toBe(3);
    o.tocca('importo');
    expect(o.verso).toBe('giu');
    expect(ids(o.ordina(righe))).toEqual([1, 5, 2, 4, 3]);
    o.imposta('persona', 'giu');
    expect(o.ordina(righe).at(-1)?.id).toBe(3);
  });
  it('è stabile: a parità resta l\'ordine di partenza, anche scendendo', () => {
    const o = creaOrdine('prova', colonne, { colonna: 'importo' });
    expect(ids(o.ordina(righe)).slice(0, 2)).toEqual([2, 4]);
    o.tocca('importo');
    // 2 e 4 hanno lo stesso importo: restano 2, 4
    expect(ids(o.ordina(righe)).slice(2, 4)).toEqual([2, 4]);
    // le date uguali (2 e 5, il 05/11) restano nell'ordine di partenza in tutti e due i versi
    o.imposta('quando', 'su');
    expect(ids(o.ordina(righe)).slice(2, 4)).toEqual([2, 5]);
    o.imposta('quando', 'giu');
    expect(ids(o.ordina(righe)).slice(0, 2)).toEqual([2, 5]);
  });
  it('non cambia l\'elenco che riceve', () => {
    const o = creaOrdine('prova', colonne, { colonna: 'importo' });
    const copia = [...righe];
    o.ordina(righe);
    expect(righe).toEqual(copia);
  });
  it('un elenco vuoto resta vuoto', () => {
    expect(creaOrdine('prova', colonne, { colonna: 'persona' }).ordina([])).toEqual([]);
  });
});

describe('tocca, imposta, ariaSort', () => {
  it('una colonna nuova parte dal suo verso iniziale (su, o giù se lo dice), la stessa inverte', () => {
    const o = creaOrdine('prova', colonne, { colonna: 'persona' });
    expect(o.ariaSort('persona')).toBe('ascending');
    o.tocca('persona');
    expect(o.verso).toBe('giu');
    expect(o.ariaSort('persona')).toBe('descending');
    o.tocca('importo');
    expect([o.colonna, o.verso]).toEqual(['importo', 'su']);
    o.tocca('quando');
    expect([o.colonna, o.verso]).toEqual(['quando', 'giu']);
    o.tocca('quando');
    expect([o.colonna, o.verso]).toEqual(['quando', 'su']);
  });
  it('le altre colonne hanno aria-sort «none»', () => {
    const o = creaOrdine('prova', colonne, { colonna: 'persona' });
    expect(o.ariaSort('importo')).toBe('none');
    expect(o.ariaSort('non-esiste')).toBe('none');
  });
  it('una colonna che non c\'è non cambia niente', () => {
    const o = creaOrdine('prova', colonne, { colonna: 'persona' });
    o.tocca('altra');
    o.imposta('altra', 'giu');
    expect([o.colonna, o.verso]).toEqual(['persona', 'su']);
  });
  it('il verso iniziale del predefinito è quello della colonna, se non lo si dice', () => {
    expect(creaOrdine('prova', colonne, { colonna: 'quando' }).verso).toBe('giu');
    expect(creaOrdine('prova', colonne, { colonna: 'quando', verso: 'su' }).verso).toBe('su');
  });
  it('un predefinito che non c\'è parte dalla prima colonna', () => {
    expect(creaOrdine('prova', colonne, { colonna: 'boh' }).colonna).toBe('persona');
  });
  it('il verso a parole segue il tipo della colonna', () => {
    const o = creaOrdine('prova', colonne, { colonna: 'persona' });
    expect(o.versoInParole('persona', 'su')).toBe('dalla A alla Z');
    expect(o.versoInParole('quando', 'giu')).toBe('dal più recente');
    expect(o.versoInParole('importo', 'giu')).toBe('dal più grande');
    expect(o.inParole).toBe('Persona, dalla A alla Z');
  });
  it('le parole del verso si possono dire a modo proprio', () => {
    const o = creaOrdine<Riga>('prova', [{ ...colonne[1], versi: { su: 'dal più breve', giu: 'dal più lungo' } }], { colonna: 'importo' });
    expect(o.versoInParole('importo', 'giu')).toBe('dal più lungo');
  });
  it('senza colonne è un errore di programmazione', () => {
    expect(() => creaOrdine('prova', [], { colonna: 'x' })).toThrow();
  });
});

describe('preferenza per account', () => {
  it('ogni tocco si salva come «colonna:verso» sotto «ordine.<nome>» dell\'account', () => {
    const o = creaOrdine('prova', colonne, { colonna: 'persona' });
    expect(memoria.size).toBe(0); // il predefinito non si salva da solo
    o.tocca('importo');
    expect(memoria.get('leone:acc-1:ordine.prova')).toBe('importo:su');
    o.tocca('importo');
    expect(memoria.get('leone:acc-1:ordine.prova')).toBe('importo:giu');
    o.imposta('quando', 'su');
    expect(memoria.get('leone:acc-1:ordine.prova')).toBe('quando:su');
  });
  it('la volta dopo si riparte dalla scelta salvata', () => {
    creaOrdine('prova', colonne, { colonna: 'persona' }).tocca('quando');
    const o = creaOrdine('prova', colonne, { colonna: 'persona' });
    expect([o.colonna, o.verso]).toEqual(['quando', 'giu']);
  });
  it('un altro account ha la sua scelta', () => {
    creaOrdine('prova', colonne, { colonna: 'persona' }).tocca('quando');
    sessione.utente = { accountId: 'acc-2' } as Me;
    const o = creaOrdine('prova', colonne, { colonna: 'persona' });
    expect([o.colonna, o.verso]).toEqual(['persona', 'su']);
  });
  it('un valore sconosciuto torna al predefinito: colonna che non c\'è, verso strano, testo rotto', () => {
    for (const v of ['vecchia:su', 'importo:storto', 'importo', '', ':su', 'importo:']) {
      memoria.set('leone:acc-1:ordine.prova', v);
      const o = creaOrdine('prova', colonne, { colonna: 'persona' });
      expect([o.colonna, o.verso], `«${v}»`).toEqual(['persona', 'su']);
    }
  });
  it('senza memoria del browser vale il predefinito', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('niente'); }, setItem: () => { throw new Error('niente'); } });
    const o = creaOrdine('prova', colonne, { colonna: 'importo' });
    o.tocca('persona');
    expect(o.colonna).toBe('persona');
  });
});

describe('una preferenza di prima (vecchia chiave)', () => {
  const vecchia = { chiave: 'prova.ordine', traduci: (v: string) => (v === 'soldi' ? { colonna: 'importo', verso: 'giu' as const } : v === 'ignoto' ? { colonna: 'non-c-e', verso: 'su' as const } : null) };

  it('si legge una volta: si traduce in quella nuova e si toglie', () => {
    memoria.set('leone:acc-1:prova.ordine', 'soldi');
    const o = creaOrdine('prova', colonne, { colonna: 'persona' }, vecchia);
    expect([o.colonna, o.verso]).toEqual(['importo', 'giu']);
    expect(memoria.get('leone:acc-1:ordine.prova')).toBe('importo:giu');
    expect(memoria.has('leone:acc-1:prova.ordine')).toBe(false);
    // la volta dopo c'è solo la nuova
    expect(creaOrdine('prova', colonne, { colonna: 'persona' }, vecchia).colonna).toBe('importo');
  });
  it('se la scelta nuova c\'è già, vale quella e la vecchia si toglie lo stesso', () => {
    memoria.set('leone:acc-1:prova.ordine', 'soldi');
    memoria.set('leone:acc-1:ordine.prova', 'quando:su');
    const o = creaOrdine('prova', colonne, { colonna: 'persona' }, vecchia);
    expect([o.colonna, o.verso]).toEqual(['quando', 'su']);
    expect(memoria.has('leone:acc-1:prova.ordine')).toBe(false);
  });
  it('un valore che non si capisce, o che porta a una colonna che non c\'è, vale il predefinito', () => {
    for (const v of ['boh', 'ignoto']) {
      memoria.clear();
      memoria.set('leone:acc-1:prova.ordine', v);
      const o = creaOrdine('prova', colonne, { colonna: 'persona' }, vecchia);
      expect([o.colonna, o.verso], v).toEqual(['persona', 'su']);
      expect(memoria.has('leone:acc-1:ordine.prova')).toBe(false);
      expect(memoria.has('leone:acc-1:prova.ordine')).toBe(false);
    }
  });
  it('senza la vecchia scelta non cambia niente', () => {
    expect(creaOrdine('prova', colonne, { colonna: 'persona' }, vecchia).colonna).toBe('persona');
    expect(memoria.size).toBe(0);
  });
});

describe('leggiStato / scriviStato', () => {
  it('vanno avanti e indietro', () => {
    expect(leggiStato(scriviStato({ colonna: 'da-quanto', verso: 'giu' }))).toEqual({ colonna: 'da-quanto', verso: 'giu' });
  });
});
