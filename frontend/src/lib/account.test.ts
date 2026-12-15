import { describe, expect, it } from 'vitest';
import { accessoBreve, riassuntoAccount } from './account';

const adesso = new Date('2026-11-22T10:00:00Z'); // 11:00 a Roma

describe('account', () => {
  it('accessoBreve: oggi, ieri, stesso anno, anno diverso e null', () => {
    expect(accessoBreve('2026-11-22T07:07:00Z', adesso)).toBe('oggi 08:07');
    expect(accessoBreve('2026-11-21T17:05:00Z', adesso)).toBe('ieri 18:05');
    expect(accessoBreve('2026-11-21T22:30:00Z', adesso)).toBe('ieri 23:30');
    expect(accessoBreve('2026-11-20T17:48:00Z', adesso)).toBe('20/11 18:48');
    expect(accessoBreve('2026-01-05T08:00:00Z', adesso)).toBe('05/01 09:00');
    expect(accessoBreve('2025-11-21T17:48:00Z', adesso)).toBe('21/11/2025');
    expect(accessoBreve(null, adesso)).toBe('nessun accesso');
  });

  it('accessoBreve: mezzanotte di Roma, ora legale e Capodanno', () => {
    // 23:30 UTC del 21 = 00:30 del 22 a Roma: oggi
    expect(accessoBreve('2026-11-21T23:30:00Z', adesso)).toBe('oggi 00:30');
    // adesso = 28/11 00:30 a Roma (27/11 23:30 UTC); accesso = 27/11 23:30 a Roma: ieri
    expect(accessoBreve('2026-11-27T22:30:00Z', new Date('2026-11-27T23:30:00Z'))).toBe('ieri 23:30');
    // ora legale (luglio, UTC+2)
    expect(accessoBreve('2026-07-15T21:30:00Z', new Date('2026-07-15T22:30:00Z'))).toBe('ieri 23:30');
    expect(accessoBreve('2026-07-16T06:00:00Z', new Date('2026-07-16T10:00:00Z'))).toBe('oggi 08:00');
    // Capodanno: 31/12 è «ieri» (vince sull'anno diverso), 30/12 è «gg/mm/aaaa»
    expect(accessoBreve('2026-12-31T20:00:00Z', new Date('2027-01-01T08:00:00Z'))).toBe('ieri 21:00');
    expect(accessoBreve('2026-12-30T20:00:00Z', new Date('2027-01-01T08:00:00Z'))).toBe('30/12/2026');
  });

  it('riassuntoAccount', () => {
    const nr = (c: string) => (c === 'COORD' ? 'Coordinatore' : c === 'SEGR' ? 'Segreteria' : c);
    const ni = (id: string | null) => (id === 'p' ? 'Piscina' : null);
    const base = { deveCambiarePassword: false, ultimoAccesso: '2026-11-21T17:05:00Z' };
    expect(riassuntoAccount({ ...base, ruoli: [{ ruolo: 'COORD', impiantoId: 'p' }] }, nr, ni, adesso)).toBe('Coordinatore · Piscina · ieri 18:05');
    expect(riassuntoAccount({ ...base, ruoli: [{ ruolo: 'SEGR', impiantoId: null }] }, nr, ni, adesso)).toBe('Segreteria · ieri 18:05');
    expect(riassuntoAccount({ ...base, ruoli: [{ ruolo: 'COORD', impiantoId: 'p' }, { ruolo: 'X', impiantoId: null }] }, nr, ni, adesso)).toBe('Coordinatore · Piscina +1 · ieri 18:05');
    expect(riassuntoAccount({ ...base, ruoli: [{ ruolo: 'COORD', impiantoId: null }, { ruolo: 'X', impiantoId: null }, { ruolo: 'Y', impiantoId: null }] }, nr, ni, adesso)).toBe('Coordinatore +2 · ieri 18:05');
    expect(riassuntoAccount({ ...base, ruoli: [] }, nr, ni, adesso)).toBe('Nessun ruolo · ieri 18:05');
    expect(riassuntoAccount({ ...base, ultimoAccesso: null, ruoli: [{ ruolo: 'COORD', impiantoId: 'p' }] }, nr, ni, adesso)).toBe('Coordinatore · Piscina · nessun accesso');
    expect(riassuntoAccount({ ...base, deveCambiarePassword: true, ruoli: [{ ruolo: 'COORD', impiantoId: 'p' }] }, nr, ni, adesso)).toBe('Coordinatore · Piscina · primo accesso da fare');
    expect(riassuntoAccount({ ...base, deveCambiarePassword: true, ultimoAccesso: null, ruoli: [] }, nr, ni, adesso)).toBe('Nessun ruolo · primo accesso da fare');
  });
});
