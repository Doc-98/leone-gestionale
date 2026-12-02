import { describe, expect, it } from 'vitest';
import type { GruppoRiepilogo, Riepilogo, RigaRiepilogo } from './api';
import { oreConSegno, opzioniGruppi, percentualeConSegno, riquadriStaff, variazionePercentuale } from './ore';

const gruppo = (id: string, nome: string, eliminato?: boolean): GruppoRiepilogo =>
  ({ id, nome, coordinatori: [], persone: 1, ore: 10, compenso: 90, turniScoperti: 0, tariffeMancanti: 0, eliminato });
const riga = (nome: string, turni: number, ore: number, tariffaMancante = false): RigaRiepilogo =>
  ({ persona: { id: nome, nome } as never, turni, ore, compenso: ore * 9, tariffaMancante, voci: [], gruppoId: null, gruppo: null });
const riep = (righe: RigaRiepilogo[], extra: Partial<Riepilogo> = {}): Riepilogo => ({
  mese: '2026-09', righe, totaleOre: righe.reduce((s, x) => s + x.ore, 0), totaleCompenso: righe.reduce((s, x) => s + x.ore * 9, 0),
  turniScoperti: 0, gruppi: [gruppo('a', 'Atrio'), gruppo('b', 'Spogliatoio')], ...extra,
});

describe('segno meno', () => {
  it('le ore in meno hanno il «−» vero, non il trattino', () => {
    expect(oreConSegno(-17.25)).toBe('−17,25 h');
    expect(oreConSegno(-17.25)).not.toContain('-');
  });
  it('le ore in più hanno il «+», e zero resta «0 h» senza segno', () => {
    expect(oreConSegno(2.5)).toBe('+2,5 h');
    expect(oreConSegno(0)).toBe('0 h');
    expect(oreConSegno(-0.001)).toBe('0 h');
  });
  it('l\'arrotondamento è simmetrico: −2,5% come +2,5%', () => {
    expect(percentualeConSegno(-2.5)).toBe('−3%');
    expect(percentualeConSegno(2.5)).toBe('+3%');
    expect(percentualeConSegno(-0.5)).toBe('−1%');
    expect(oreConSegno(-0.125)).toBe('−0,13 h');
    expect(oreConSegno(0.125)).toBe('+0,13 h');
  });
  it('la percentuale: «−24%», «+8%», «0%»', () => {
    expect(percentualeConSegno(-24)).toBe('−24%');
    expect(percentualeConSegno(8.4)).toBe('+8%');
    expect(percentualeConSegno(0.2)).toBe('0%');
  });
  it('la variazione manca se il mese prima non ha compensi', () => {
    expect(variazionePercentuale(100, 0)).toBeNull();
    expect(variazionePercentuale(100, null)).toBeNull();
    expect(variazionePercentuale(76, 100)).toBe(-24);
  });
});

describe('opzioniGruppi', () => {
  it('«Tutti i gruppi» è la prima voce, con id vuoto; poi i gruppi nell\'ordine dato', () => {
    const o = opzioniGruppi([gruppo('a', 'Atrio'), gruppo('b', 'Spogliatoio')]);
    expect(o.map((x) => x.nome)).toEqual(['Tutti i gruppi', 'Atrio', 'Spogliatoio']);
    expect(o[0].id).toBe('');
  });
  it('una mansione eliminata porta «(eliminata)» nel nome', () => {
    expect(opzioniGruppi([gruppo('b', 'Bagnino estivo', true)])[1].nome).toBe('Bagnino estivo (eliminata)');
  });
});

describe('riquadriStaff', () => {
  const base = (r: Riepilogo, extra: Partial<Parameters<typeof riquadriStaff>[0]> = {}) =>
    riquadriStaff({ r, tutti: r, prima: null, gruppo: null, piuGruppi: true, ...extra });

  it('il primo è il riquadro scuro delle ore; gli altri non lo sono', () => {
    const q = base(riep([riga('Mario Verdi', 3, 10)]));
    expect(q.map((x) => x.etichetta)).toEqual(['Ore', 'Compensi', 'Persone', 'Turni scoperti']);
    expect(q.map((x) => !!x.hero)).toEqual([true, false, false, false]);
  });
  it('ambra solo sopra zero: tariffe mancanti e turni scoperti', () => {
    const tutto = base(riep([riga('Mario Verdi', 3, 10)]));
    expect(tutto.filter((x) => x.warn)).toHaveLength(0);
    const guai = base(riep([riga('Mario Verdi', 3, 10, true), riga('Anna Neri', 2, 4)], { turniScoperti: 2 }));
    expect(guai.find((x) => x.etichetta === 'Persone')).toMatchObject({ warn: true, nota: '1 senza tariffa' });
    expect(guai.find((x) => x.etichetta === 'Turni scoperti')).toMatchObject({ warn: true, valore: '2', nota: 'da assegnare' });
  });
  it('il compenso confronta col mese prima, col «−» vero; dentro un gruppo non confronta', () => {
    const adesso = riep([riga('Mario Verdi', 3, 10)]); // 90 €
    const prima = riep([riga('Mario Verdi', 3, 100 / 9 * 1.0)], { mese: '2026-08' }); // ~100 €
    const q = base(adesso, { prima });
    expect(q[1].nota).toBe('−10% su agosto');
    expect(base(adesso, { prima, gruppo: 'a' })[1].nota).toBe('nel mese');
    expect(base(adesso)[1].nota).toBe('nel mese');
  });
  it('la nota delle ore: quota nel gruppo, conto dei gruppi, o dei turni con un gruppo solo', () => {
    const r = riep([riga('Mario Verdi', 1, 5), riga('Anna Neri', 2, 5)]);
    expect(base(r, { gruppo: 'a', r: { ...r, totaleOre: 5 } })[0].nota).toBe('50% di tutte le ore');
    expect(base(r)[0].nota).toBe('2 gruppi');
    expect(base(r, { piuGruppi: false })[0].nota).toBe('3 turni');
    expect(base(riep([riga('Mario Verdi', 1, 5)]), { piuGruppi: false })[0].nota).toBe('1 turno');
  });
  it('le cifre grosse hanno il punto delle migliaia e due decimali', () => {
    const r = riep([riga('Mario Verdi', 3, 800.43)]);
    expect(base(r)[1].valore).toBe('7.203,87 €');
  });
});
