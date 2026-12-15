import { describe, expect, it } from 'vitest';
import { frecceVisibili, schedaDopoTasto, scorriPerVedere } from './schede';

describe('schedaDopoTasto', () => {
  it('destra e sinistra vanno a giro, Inizio e Fine', () => {
    expect(schedaDopoTasto('ArrowRight', 0, 5)).toBe(1);
    expect(schedaDopoTasto('ArrowRight', 4, 5)).toBe(0);
    expect(schedaDopoTasto('ArrowLeft', 2, 5)).toBe(1);
    expect(schedaDopoTasto('ArrowLeft', 0, 5)).toBe(4);
    expect(schedaDopoTasto('Home', 3, 5)).toBe(0);
    expect(schedaDopoTasto('End', 1, 5)).toBe(4);
  });
  it('gli altri tasti e 0 schede non servono: -1', () => {
    for (const t of ['ArrowUp', 'ArrowDown', 'Tab', 'Enter', ' ', 'Escape', 'a']) {
      expect(schedaDopoTasto(t, 2, 5), t).toBe(-1);
    }
    expect(schedaDopoTasto('ArrowRight', 0, 0)).toBe(-1);
  });
  it('una o due schede e intervallo sempre valido [-1, n-1]', () => {
    expect(schedaDopoTasto('ArrowRight', 0, 2)).toBe(1);
    expect(schedaDopoTasto('ArrowRight', 1, 2)).toBe(0);
    expect([0, -1]).toContain(schedaDopoTasto('ArrowRight', 0, 1));
    for (const t of ['ArrowRight', 'ArrowLeft', 'Home', 'End', 'x'])
      for (let n = 1; n <= 7; n++)
        for (let i = 0; i < n; i++) {
          const r = schedaDopoTasto(t, i, n);
          expect(r).toBeGreaterThanOrEqual(-1);
          expect(r).toBeLessThan(n);
        }
  });
});

describe('frecceVisibili', () => {
  it('tutto in vista (uguale, più stretto o zero): nessuna freccia', () => {
    expect(frecceVisibili(0, 400, 400)).toEqual({ sx: false, dx: false });
    expect(frecceVisibili(0, 390, 250)).toEqual({ sx: false, dx: false });
    expect(frecceVisibili(0, 0, 0)).toEqual({ sx: false, dx: false });
  });
  it('all\'inizio solo la destra, in fondo solo la sinistra, in mezzo tutte e due', () => {
    expect(frecceVisibili(0, 300, 600)).toEqual({ sx: false, dx: true });
    expect(frecceVisibili(300, 300, 600)).toEqual({ sx: true, dx: false });
    expect(frecceVisibili(120, 300, 600)).toEqual({ sx: true, dx: true });
  });
  it('tolleranza di 1 px (anche con valori frazionari da zoom)', () => {
    expect(frecceVisibili(1, 300, 301)).toEqual({ sx: false, dx: false });
    expect(frecceVisibili(0.4, 300, 300.4)).toEqual({ sx: false, dx: false });
    expect(frecceVisibili(1, 300, 700).sx).toBe(false);
    expect(frecceVisibili(2, 300, 700).sx).toBe(true);
    expect(frecceVisibili(0, 300, 302).dx).toBe(true);
    expect(frecceVisibili(399, 300, 700).dx).toBe(false);
    expect(frecceVisibili(398, 300, 700).dx).toBe(true);
    expect(frecceVisibili(299.4, 300, 600)).toEqual({ sx: true, dx: false });
  });
});

describe('scorriPerVedere', () => {
  it('già in vista (anche a filo con margine 0): invariato', () => {
    expect(scorriPerVedere(100, 80, 50, 300)).toBe(50);
    expect(scorriPerVedere(100, 80, 100, 300, 0)).toBe(100);
    expect(scorriPerVedere(320, 80, 100, 300, 0)).toBe(100);
  });
  it('fuori a sinistra o a destra: porta la scheda in vista', () => {
    expect(scorriPerVedere(40, 80, 100, 300)).toBe(40);
    expect(scorriPerVedere(400, 100, 100, 300)).toBe(200);
  });
  it('il margine lascia posto alle frecce da tutti e due i lati e non scende sotto zero', () => {
    expect(scorriPerVedere(110, 80, 100, 300, 44)).toBe(66);
    expect(scorriPerVedere(300, 80, 100, 300, 44)).toBe(124);
    expect(scorriPerVedere(200, 60, 100, 300, 44)).toBe(100);
    expect(scorriPerVedere(10, 80, 30, 300, 44)).toBe(0);
  });
  it('una scheda più larga della vista: vince il suo inizio; dopo lo scorrimento è sempre in vista', () => {
    expect(scorriPerVedere(100, 500, 0, 300)).toBe(100);
    expect(scorriPerVedere(100, 500, 400, 300)).toBe(100);
    for (let inizio = 40; inizio <= 1000; inizio += 37)
      for (let scroll = 0; scroll <= 800; scroll += 53) {
        const r = scorriPerVedere(inizio, 90, scroll, 300, 40);
        expect(inizio - r).toBeGreaterThanOrEqual(0);
        expect(inizio + 90 - r).toBeLessThanOrEqual(300);
      }
  });
});
