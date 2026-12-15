import { describe, expect, it } from 'vitest';
import { classePillStagione, ordinaStagioni, stagioneIniziale, statoStagione } from './stagioni';

const s = (id: string, dal: string, al: string) => ({ id, nome: id, dal, al });

describe('statoStagione', () => {
  const st = { dal: '2026-09-01', al: '2027-08-31' };
  it('gli estremi contano: primo e ultimo giorno sono in corso (anche stagione di 1 giorno, bisestile, cambio anno)', () => {
    expect(statoStagione(st, '2026-09-01')).toBe('in corso');
    expect(statoStagione(st, '2027-08-31')).toBe('in corso');
    expect(statoStagione(st, '2027-01-15')).toBe('in corso');
    const uno = { dal: '2026-03-10', al: '2026-03-10' };
    expect(statoStagione(uno, '2026-03-09')).toBe('futura');
    expect(statoStagione(uno, '2026-03-10')).toBe('in corso');
    expect(statoStagione(uno, '2026-03-11')).toBe('finita');
    expect(statoStagione({ dal: '2027-09-01', al: '2028-02-29' }, '2028-02-29')).toBe('in corso');
    expect(statoStagione({ dal: '2027-09-01', al: '2028-02-29' }, '2028-03-01')).toBe('finita');
    expect(statoStagione({ dal: '2025-12-31', al: '2026-01-01' }, '2026-01-01')).toBe('in corso');
  });
  it('prima è futura, dopo è finita', () => {
    expect(statoStagione(st, '2026-08-31')).toBe('futura');
    expect(statoStagione(st, '2027-09-01')).toBe('finita');
  });
});

describe('classePillStagione', () => {
  it('verde, grigia, azzurra', () => {
    expect(classePillStagione('in corso')).toBe('pill passa');
    expect(classePillStagione('finita')).toBe('pill');
    expect(classePillStagione('futura')).toBe('pill futura');
  });
});

describe('ordinaStagioni', () => {
  it('ordina per inizio (non per nome) senza toccare l\'array; vuoto o singolo restano uguali', () => {
    const a = [s('alfa', '2026-09-01', '2027-08-31'), s('zeta', '2025-09-01', '2026-08-31')];
    expect(ordinaStagioni(a).map((x) => x.id)).toEqual(['zeta', 'alfa']);
    expect(a.map((x) => x.id)).toEqual(['alfa', 'zeta']);
    expect(ordinaStagioni([])).toEqual([]);
    expect(ordinaStagioni([a[0]])).toEqual([a[0]]);
  });
});

describe('stagioneIniziale', () => {
  const finita = s('f', '2024-09-01', '2025-08-31');
  const corso = s('c', '2026-09-01', '2027-08-31');
  const futura1 = s('u1', '2027-09-01', '2028-08-31');
  const futura2 = s('u2', '2028-09-01', '2029-08-31');
  it('quella in corso (in qualunque ordine, estremi compresi, senza mutare l\'input)', () => {
    const elenco = [futura1, finita, corso];
    expect(stagioneIniziale(elenco, '2026-11-23')).toBe('c');
    expect(stagioneIniziale([corso, finita, futura1], '2026-09-01')).toBe('c');
    expect(stagioneIniziale(elenco, '2027-08-31')).toBe('c');
    expect(elenco.map((x) => x.id)).toEqual(['u1', 'f', 'c']);
  });
  it('senza una in corso, la futura più vicina (anche in un buco tra finite e future)', () => {
    expect(stagioneIniziale([futura2, futura1, finita], '2026-03-01')).toBe('u1');
    expect(stagioneIniziale([futura2, futura1], '2025-01-01')).toBe('u1');
  });
  it('con solo finite, l\'ultima (in qualunque ordine)', () => {
    const g = s('g', '2025-09-01', '2026-08-31');
    expect(stagioneIniziale([finita, g], '2030-01-01')).toBe('g');
    expect(stagioneIniziale([g, finita], '2026-09-01')).toBe('g');
  });
  it('elenco vuoto: stringa vuota', () => expect(stagioneIniziale([], '2026-11-23')).toBe(''));
});
