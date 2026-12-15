import { describe, expect, it } from 'vitest';
import { MAX_VOCI_MENU, ordinaVoci, voceDopoTasto } from './menu';

const v = (testo: string, extra: { elimina?: string; rossa?: boolean } = {}) => ({ testo, ...extra });

describe('ordinaVoci', () => {
  it('lascia l\'ordine dato se nessuna voce chiude il menu; vuoto o singola voce restano uguali', () => {
    expect(ordinaVoci([])).toEqual([]);
    expect(ordinaVoci([v('solo')]).map((x) => x.testo)).toEqual(['solo']);
    expect(ordinaVoci([v('solo', { elimina: 'Elimina?' })]).map((x) => x.testo)).toEqual(['solo']);
    expect(ordinaVoci([v('a'), v('b'), v('c')]).map((x) => x.testo)).toEqual(['a', 'b', 'c']);
  });
  it('porta in fondo la voce che elimina (anche dal mezzo), dopo la voce rossa', () => {
    const r = ordinaVoci([v('elimina', { elimina: 'Elimina?' }), v('banna', { rossa: true }), v('a'), v('b')]);
    expect(r.map((x) => x.testo)).toEqual(['a', 'b', 'banna', 'elimina']);
    expect(ordinaVoci([v('a'), v('elimina', { elimina: 'Rimuovi?' }), v('b')]).map((x) => x.testo)).toEqual(['a', 'b', 'elimina']);
  });
  it('non cambia la lista data e restituisce gli stessi oggetti', () => {
    const e = v('x', { elimina: 'Rimuovi?' });
    const dato = [e, v('y')];
    const fuori = ordinaVoci(dato);
    expect(dato.map((x) => x.testo)).toEqual(['x', 'y']);
    expect(fuori[fuori.length - 1]).toBe(e);
  });
  it('accetta sette voci (anche con eliminazione) e rifiuta otto', () => {
    const sette = Array.from({ length: MAX_VOCI_MENU }, (_, i) => v(`v${i}`));
    expect(ordinaVoci(sette)).toHaveLength(7);
    expect(ordinaVoci([...sette.slice(0, 6), v('x', { elimina: 'Elimina?' })])).toHaveLength(7);
    expect(() => ordinaVoci([...sette, v('troppo')])).toThrow(/al massimo 7/);
  });
  it('rifiuta più di una voce che elimina', () => {
    expect(() => ordinaVoci([v('a', { elimina: 'Elimina?' }), v('b', { elimina: 'Rimuovi?' })])).toThrow(/una voce che elimina/);
  });
});

describe('voceDopoTasto', () => {
  it('giù e su vanno a giro (anche con una sola voce)', () => {
    expect(voceDopoTasto('ArrowDown', 0, 3)).toBe(1);
    expect(voceDopoTasto('ArrowDown', 2, 3)).toBe(0);
    expect(voceDopoTasto('ArrowUp', 1, 3)).toBe(0);
    expect(voceDopoTasto('ArrowUp', 0, 3)).toBe(2);
    expect(voceDopoTasto('ArrowDown', 0, 1)).toBe(0);
    expect(voceDopoTasto('ArrowUp', 0, 1)).toBe(0);
  });
  it('Inizio, Fine e partenza senza focus (-1)', () => {
    expect(voceDopoTasto('Home', 2, 4)).toBe(0);
    expect(voceDopoTasto('End', 0, 4)).toBe(3);
    expect(voceDopoTasto('ArrowDown', -1, 4)).toBe(0);
    expect(voceDopoTasto('ArrowUp', -1, 4)).toBe(3);
  });
  it('salta le voci spente, anche a giro, anche Inizio e Fine', () => {
    const spente = new Set([1, 3]);
    expect(voceDopoTasto('ArrowDown', 0, 5, spente)).toBe(2);
    expect(voceDopoTasto('ArrowDown', 4, 5, spente)).toBe(0);
    expect(voceDopoTasto('ArrowDown', 3, 5, new Set([4, 0]))).toBe(1);
    expect(voceDopoTasto('ArrowUp', 2, 5, spente)).toBe(0);
    expect(voceDopoTasto('ArrowUp', 0, 5, spente)).toBe(4);
    expect(voceDopoTasto('Home', 4, 5, new Set([0, 1]))).toBe(2);
    expect(voceDopoTasto('End', 0, 5, new Set([4]))).toBe(3);
    expect(voceDopoTasto('ArrowDown', 0, 3, new Set())).toBe(1);
  });
  it('tasti estranei e menu senza voci accese: -1', () => {
    for (const t of ['a', 'Tab', 'Enter', ' ', 'Escape', 'ArrowLeft', 'ArrowRight', '']) {
      expect(voceDopoTasto(t, 0, 3), t).toBe(-1);
    }
    expect(voceDopoTasto('ArrowDown', 0, 0)).toBe(-1);
    expect(voceDopoTasto('Home', 0, 0)).toBe(-1);
    expect(voceDopoTasto('ArrowDown', 0, 2, new Set([0, 1]))).toBe(-1);
  });
  it('con una sola voce accesa resta lì e il risultato sta sempre tra -1 e n-1', () => {
    expect(voceDopoTasto('ArrowDown', 1, 3, new Set([0, 2]))).toBe(1);
    expect(voceDopoTasto('ArrowUp', 1, 3, new Set([0, 2]))).toBe(1);
    for (const t of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'x'])
      for (let n = 1; n <= 7; n++)
        for (let i = 0; i < n; i++) {
          const r = voceDopoTasto(t, i, n);
          expect(r).toBeGreaterThanOrEqual(-1);
          expect(r).toBeLessThan(n);
        }
  });
});
