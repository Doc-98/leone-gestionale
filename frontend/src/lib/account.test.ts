import { describe, expect, it } from 'vitest';
import { accessoBreve, riassuntoAccount } from './account';

const adesso = new Date('2026-11-22T10:00:00Z'); // 11:00 a Roma
describe('account', () => {
  it('accessoBreve', () => {
    expect(accessoBreve('2026-11-22T07:07:00Z', adesso)).toBe('oggi 08:07');
    expect(accessoBreve('2026-11-21T17:05:00Z', adesso)).toBe('ieri 18:05');
    expect(accessoBreve('2026-11-21T22:30:00Z', adesso)).toBe('ieri 23:30');
    expect(accessoBreve('2026-11-20T17:48:00Z', adesso)).toBe('20/11 18:48');
    expect(accessoBreve('2025-11-21T17:48:00Z', adesso)).toBe('21/11/2025');
    expect(accessoBreve(null, adesso)).toBe('nessun accesso');
  });
  it('mezzanotte di Roma', () => {
    // 23:30 UTC del 21 = 00:30 del 22 a Roma: oggi
    expect(accessoBreve('2026-11-21T23:30:00Z', adesso)).toBe('oggi 00:30');
  });
  it('riassuntoAccount', () => {
    const nr = (c: string) => (c === 'COORD' ? 'Coordinatore' : c);
    const ni = (id: string | null) => (id === 'p' ? 'Piscina' : null);
    const base = { deveCambiarePassword: false, ultimoAccesso: '2026-11-21T17:05:00Z' };
    expect(riassuntoAccount({ ...base, ruoli: [{ ruolo: 'COORD', impiantoId: 'p' }] }, nr, ni, adesso)).toBe('Coordinatore · Piscina · ieri 18:05');
    expect(riassuntoAccount({ ...base, ruoli: [{ ruolo: 'COORD', impiantoId: null }, { ruolo: 'X', impiantoId: null }] }, nr, ni, adesso)).toBe('Coordinatore +1 · ieri 18:05');
    expect(riassuntoAccount({ ...base, ruoli: [] }, nr, ni, adesso)).toBe('Nessun ruolo · ieri 18:05');
    expect(riassuntoAccount({ ...base, deveCambiarePassword: true, ruoli: [] }, nr, ni, adesso)).toBe('Nessun ruolo · primo accesso da fare');
  });
});
