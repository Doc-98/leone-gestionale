import { describe, expect, it } from 'vitest';
import type { Account } from './api';
import { accessoBreve, riassuntoAccount } from './account';

/**
 * Specifica (brief coerenza blocco 7, lotto 5, A1 «lib/account.ts» e D9): funzioni pure per l'elenco degli account.
 * - `accessoBreve(iso, adesso)`: «oggi 20:07», «ieri 18:05», «21/11 18:48» (stesso anno), «21/11/2025» (anno diverso),
 *   `null` → «nessun accesso». I giorni si contano nel fuso Europe/Rome, qualunque sia il fuso di chi esegue i test.
 * - `riassuntoAccount(a, nomeRuolo, nomeImpianto, adesso)`: il primo ruolo («Coordinatore · Piscina»; più ruoli:
 *   «Coordinatore · Piscina +1»; nessuno: «Nessun ruolo»), poi « · » e lo stato: «primo accesso da fare» se
 *   `deveCambiarePassword`, se no `accessoBreve`.
 * Gli istanti sono in UTC; a novembre Roma è UTC+1, a luglio UTC+2.
 */
describe('accessoBreve', () => {
  // venerdì 27/11/2026, 21:30 a Roma
  const adesso = new Date('2026-11-27T20:30:00Z');

  it('oggi: «oggi HH:mm» con l\'ora di Roma', () => {
    expect(accessoBreve('2026-11-27T19:07:00Z', adesso)).toBe('oggi 20:07');
  });

  it('l\'ora ha lo zero davanti', () => {
    expect(accessoBreve('2026-11-27T08:05:00Z', adesso)).toBe('oggi 09:05');
  });

  it('ieri: «ieri HH:mm»', () => {
    expect(accessoBreve('2026-11-26T17:05:00Z', adesso)).toBe('ieri 18:05');
  });

  it('stesso anno, prima di ieri: «gg/mm HH:mm»', () => {
    expect(accessoBreve('2026-11-21T17:48:00Z', adesso)).toBe('21/11 18:48');
    expect(accessoBreve('2026-01-05T08:00:00Z', adesso)).toBe('05/01 09:00');
  });

  it('anno diverso: solo «gg/mm/aaaa»', () => {
    expect(accessoBreve('2025-11-21T17:48:00Z', adesso)).toBe('21/11/2025');
  });

  it('mai entrato: «nessun accesso»', () => {
    expect(accessoBreve(null, adesso)).toBe('nessun accesso');
  });

  it('a cavallo della mezzanotte di Roma: 23:30 a Roma è ancora il giorno prima anche se in UTC è lo stesso giorno di adesso', () => {
    // adesso = 28/11 00:30 a Roma (27/11 23:30 UTC); l'accesso = 27/11 23:30 a Roma (22:30 UTC)
    expect(accessoBreve('2026-11-27T22:30:00Z', new Date('2026-11-27T23:30:00Z'))).toBe('ieri 23:30');
  });

  it('a cavallo della mezzanotte di Roma: 00:50 a Roma è «oggi» anche se in UTC è il giorno prima', () => {
    // adesso = 28/11 01:10 a Roma (00:10 UTC); l'accesso = 28/11 00:50 a Roma (27/11 23:50 UTC)
    expect(accessoBreve('2026-11-27T23:50:00Z', new Date('2026-11-28T00:10:00Z'))).toBe('oggi 00:50');
  });

  it('con l\'ora legale (luglio, UTC+2) il confine resta quello di Roma', () => {
    // adesso = 16/07 00:30 a Roma (15/07 22:30 UTC); l'accesso = 15/07 23:30 a Roma (21:30 UTC)
    expect(accessoBreve('2026-07-15T21:30:00Z', new Date('2026-07-15T22:30:00Z'))).toBe('ieri 23:30');
    // 16/07 08:00 a Roma, stesso giorno di adesso
    expect(accessoBreve('2026-07-16T06:00:00Z', new Date('2026-07-16T10:00:00Z'))).toBe('oggi 08:00');
  });

  it('a Capodanno: l\'ultimo giorno dell\'anno scorso è «ieri» (IPOTESI: ieri vince sull\'anno diverso)', () => {
    // adesso = 01/01/2027 09:00 a Roma; l'accesso = 31/12/2026 21:00 a Roma
    expect(accessoBreve('2026-12-31T20:00:00Z', new Date('2027-01-01T08:00:00Z'))).toBe('ieri 21:00');
  });

  it('a Capodanno: due giorni prima è di un altro anno: «gg/mm/aaaa»', () => {
    expect(accessoBreve('2026-12-30T20:00:00Z', new Date('2027-01-01T08:00:00Z'))).toBe('30/12/2026');
  });
});

describe('riassuntoAccount', () => {
  const adesso = new Date('2026-11-27T20:30:00Z');
  const nomeRuolo = (c: string) => ({ COORDINATORE: 'Coordinatore', SEGRETERIA: 'Segreteria', STAFF: 'Staff' } as Record<string, string>)[c] ?? c;
  const nomeImpianto = (id: string | null) => (id === 'i1' ? 'Piscina' : id === 'i2' ? 'Palestra' : null);
  const account = (extra: Partial<Account> = {}): Account => ({
    id: 'a1', personaId: 'p1', nome: 'Giulia', cognome: 'Rossi', email: 'giulia.rossi@example.test', attivo: true,
    deveCambiarePassword: false, ultimoAccesso: '2026-11-26T17:05:00Z', creatoIl: '2026-09-01T08:00:00Z',
    ruoli: [{ ruolo: 'COORDINATORE', impiantoId: 'i1' }], ...extra,
  });

  it('un ruolo con impianto: «Ruolo · Impianto · accesso»', () => {
    expect(riassuntoAccount(account(), nomeRuolo, nomeImpianto, adesso)).toBe('Coordinatore · Piscina · ieri 18:05');
  });

  it('un ruolo in tutti gli impianti (impianto null): senza impianto', () => {
    expect(riassuntoAccount(account({ ruoli: [{ ruolo: 'SEGRETERIA', impiantoId: null }] }), nomeRuolo, nomeImpianto, adesso))
      .toBe('Segreteria · ieri 18:05');
  });

  it('più ruoli: il primo, poi «+1»', () => {
    const a = account({ ruoli: [{ ruolo: 'COORDINATORE', impiantoId: 'i1' }, { ruolo: 'SEGRETERIA', impiantoId: null }] });
    expect(riassuntoAccount(a, nomeRuolo, nomeImpianto, adesso)).toBe('Coordinatore · Piscina +1 · ieri 18:05');
  });

  it('tre ruoli: «+2»', () => {
    const a = account({ ruoli: [{ ruolo: 'SEGRETERIA', impiantoId: null }, { ruolo: 'COORDINATORE', impiantoId: 'i1' }, { ruolo: 'STAFF', impiantoId: 'i2' }] });
    expect(riassuntoAccount(a, nomeRuolo, nomeImpianto, adesso)).toBe('Segreteria +2 · ieri 18:05');
  });

  it('nessun ruolo: «Nessun ruolo»', () => {
    expect(riassuntoAccount(account({ ruoli: [] }), nomeRuolo, nomeImpianto, adesso)).toBe('Nessun ruolo · ieri 18:05');
  });

  it('primo accesso da fare: sostituisce l\'ultimo accesso', () => {
    expect(riassuntoAccount(account({ deveCambiarePassword: true }), nomeRuolo, nomeImpianto, adesso))
      .toBe('Coordinatore · Piscina · primo accesso da fare');
    // anche se un ultimo accesso c'è (la password è stata reimpostata dopo)
    expect(riassuntoAccount(account({ deveCambiarePassword: true, ultimoAccesso: '2026-11-27T19:07:00Z' }), nomeRuolo, nomeImpianto, adesso))
      .toBe('Coordinatore · Piscina · primo accesso da fare');
  });

  it('mai entrato e senza password da cambiare: «nessun accesso»', () => {
    expect(riassuntoAccount(account({ ultimoAccesso: null }), nomeRuolo, nomeImpianto, adesso)).toBe('Coordinatore · Piscina · nessun accesso');
  });

  it('nessun ruolo e primo accesso da fare', () => {
    expect(riassuntoAccount(account({ ruoli: [], deveCambiarePassword: true, ultimoAccesso: null }), nomeRuolo, nomeImpianto, adesso))
      .toBe('Nessun ruolo · primo accesso da fare');
  });

  it('usa i nomi dati dalle funzioni, non i codici', () => {
    const r = riassuntoAccount(account({ ruoli: [{ ruolo: 'COORDINATORE', impiantoId: 'i2' }] }), (c) => `«${c.toLowerCase()}»`, (id) => `impianto ${id}`, adesso);
    expect(r).toBe('«coordinatore» · impianto i2 · ieri 18:05');
  });

  it('oggi: l\'accesso di oggi si legge «oggi HH:mm»', () => {
    expect(riassuntoAccount(account({ ultimoAccesso: '2026-11-27T19:07:00Z' }), nomeRuolo, nomeImpianto, adesso)).toBe('Coordinatore · Piscina · oggi 20:07');
  });
});
