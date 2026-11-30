import { describe, expect, it } from 'vitest';
import { intervalloIncassi, periodoDi } from './periodoIncassi';

const OGGI = '2026-11-18'; // mercoledì

describe('periodo degli incassi', () => {
  it('i periodi pronti', () => {
    expect(intervalloIncassi('oggi', OGGI)).toEqual({ da: OGGI, a: OGGI });
    expect(intervalloIncassi('ieri', OGGI)).toEqual({ da: '2026-11-17', a: '2026-11-17' });
    expect(intervalloIncassi('settimana', OGGI)).toEqual({ da: '2026-11-16', a: OGGI });
    expect(intervalloIncassi('mese', OGGI)).toEqual({ da: '2026-11-01', a: OGGI });
    expect(intervalloIncassi('mese-scorso', OGGI)).toEqual({ da: '2026-10-01', a: '2026-10-31' });
    expect(intervalloIncassi('mese-scorso', '2026-01-10')).toEqual({ da: '2025-12-01', a: '2025-12-31' });
  });
  it('«Scegli le date…» non ha un intervallo suo', () => {
    expect(intervalloIncassi('date', OGGI)).toBeNull();
  });
  it('un intervallo che coincide con un periodo pronto lo mostra, altrimenti «date»', () => {
    expect(periodoDi('2026-11-01', OGGI, OGGI, false)).toBe('mese');
    expect(periodoDi('2026-11-03', '2026-11-09', OGGI, false)).toBe('date');
  });
  it('con le date libere resta «date» anche se coincide con un periodo pronto', () => {
    expect(periodoDi(OGGI, OGGI, OGGI, true)).toBe('date');
  });
});
