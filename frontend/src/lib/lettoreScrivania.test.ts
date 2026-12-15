import { describe, expect, it, vi } from 'vitest';
import { creaCatturaTastiera, invertiByteCodice } from './lettoreScrivania';

describe('invertiByteCodice', () => {
  it('inverte a coppie di byte gli UID esadecimali di lunghezza pari', () => {
    expect(invertiByteCodice('04A1B2C3')).toBe('C3B2A104');
    expect(invertiByteCodice('04112233445566')).toBe('66554433221104');
    expect(invertiByteCodice('04a1b2c3')).toBe('C3B2A104');
  });

  it('lascia invariati i codici non esadecimali o di lunghezza dispari', () => {
    expect(invertiByteCodice('123')).toBe('123');
    expect(invertiByteCodice('XYZ123')).toBe('XYZ123');
    expect(invertiByteCodice('')).toBe('');
  });
});

describe('creaCatturaTastiera', () => {
  function inviaRaffica(
    cattura: ReturnType<typeof creaCatturaTastiera>,
    testo: string,
    avanza: (ms: number) => void,
    deltaMs: number,
    target?: { tagName?: string; isContentEditable?: boolean } | null,
  ) {
    let consumato = false;
    for (const ch of testo) {
      cattura.gestisci({ key: ch, target });
      avanza(deltaMs);
    }
    consumato = cattura.gestisci({ key: 'Enter', target });
    return consumato;
  }

  it('cattura una raffica rapida decimale da 10 cifre seguita da Invio e la normalizza', () => {
    let ora = 1000;
    const letti: string[] = [];
    const cattura = creaCatturaTastiera((c) => letti.push(c), { adesso: () => ora });

    const ok = inviaRaffica(cattura, '0983503556', (ms) => (ora += ms), 15);
    expect(ok).toBe(true);
    expect(letti).toEqual(['3A9F12C4']);
  });

  it('gestisce Shift durante una raffica esadecimale maiuscola', () => {
    let ora = 1000;
    const letti: string[] = [];
    const cattura = creaCatturaTastiera((c) => letti.push(c), { adesso: () => ora });

    for (const ch of ['0', '4', 'Shift', 'A', '1', 'Shift', 'B', '2', 'Shift', 'C', '3']) {
      cattura.gestisci({ key: ch });
      ora += 12;
    }
    expect(cattura.gestisci({ key: 'Enter' })).toBe(true);
    expect(letti).toEqual(['04A1B2C3']);
  });

  it('ignora la digitazione umana lenta', () => {
    let ora = 1000;
    const letti: string[] = [];
    const cattura = creaCatturaTastiera((c) => letti.push(c), { adesso: () => ora });

    const ok = inviaRaffica(cattura, '04A1B2C3', (ms) => (ora += ms), 120);
    expect(ok).toBe(false);
    expect(letti).toEqual([]);
  });

  it('ignora le raffiche quando il fuoco è in un campo modificabile', () => {
    let ora = 1000;
    const letti: string[] = [];
    const cattura = creaCatturaTastiera((c) => letti.push(c), { adesso: () => ora });

    expect(inviaRaffica(cattura, '04A1B2C3', (ms) => (ora += ms), 10, { tagName: 'INPUT' })).toBe(false);
    expect(inviaRaffica(cattura, '04A1B2C3', (ms) => (ora += ms), 10, { tagName: 'TEXTAREA' })).toBe(false);
    expect(inviaRaffica(cattura, '04A1B2C3', (ms) => (ora += ms), 10, { tagName: 'DIV', isContentEditable: true })).toBe(false);
    expect(letti).toEqual([]);
  });

  it('ignora sequenze troppo corte e combinazioni con Ctrl/Alt/Meta', () => {
    let ora = 1000;
    const letti: string[] = [];
    const cattura = creaCatturaTastiera((c) => letti.push(c), { adesso: () => ora });

    expect(inviaRaffica(cattura, 'AB', (ms) => (ora += ms), 10)).toBe(false);
    cattura.gestisci({ key: 'v', ctrlKey: true });
    cattura.gestisci({ key: 'Enter' });
    expect(letti).toEqual([]);
  });

  it('applica il debounce sullo stesso codice ma accetta subito codici diversi', () => {
    let ora = 1000;
    const suCodice = vi.fn();
    const cattura = creaCatturaTastiera(suCodice, { adesso: () => ora, pausaMs: 2500 });

    expect(inviaRaffica(cattura, '04A1B2C3', (ms) => (ora += ms), 10)).toBe(true);
    ora += 500;
    expect(inviaRaffica(cattura, '04A1B2C3', (ms) => (ora += ms), 10)).toBe(false);
    ora += 100;
    expect(inviaRaffica(cattura, '11223344', (ms) => (ora += ms), 10)).toBe(true);
    ora += 2600;
    expect(inviaRaffica(cattura, '11223344', (ms) => (ora += ms), 10)).toBe(true);
    expect(suCodice.mock.calls.map((c) => c[0])).toEqual(['04A1B2C3', '11223344', '11223344']);
  });
});
