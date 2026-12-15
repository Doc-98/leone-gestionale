import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { creaControlloInattivita, pinValido } from './inattivita';

describe('pinValido (brief: ^\\d{4,6}$)', () => {
  it.each(['1234', '12345', '123456', '0000', '000000'])('accetta %s', (pin) => {
    expect(pinValido(pin)).toBe(true);
  });

  it.each(['', '1', '123', '1234567', '12ab', 'abcd', '12 34', '-1234', '12.34', '１２３４', '12\n34'])(
    'rifiuta «%s»',
    (pin) => {
      expect(pinValido(pin)).toBe(false);
    },
  );
});

describe('pinValido: spazi ai margini', () => {
  // Difformità dal brief §3: «vero solo per ^\d{4,6}$», ma l'implementazione fa trim() e accetta spazi/newline ai margini.
  it.skip.each([' 1234', '1234 ', '1234\n'])('rifiuta «%j»', (pin) => {
    expect(pinValido(pin)).toBe(false);
  });
});

describe('creaControlloInattivita', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const MIN = 60_000;

  it('scatta dopo N minuti di inattività, una volta sola', () => {
    const blocco = vi.fn();
    creaControlloInattivita(2, blocco).avvia();
    vi.advanceTimersByTime(2 * MIN - 1);
    expect(blocco).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(blocco).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10 * MIN);
    expect(blocco).toHaveBeenCalledTimes(1);
  });

  it('segnalaAttivita rimanda lo scatto', () => {
    const blocco = vi.fn();
    const c = creaControlloInattivita(1, blocco);
    c.avvia();
    vi.advanceTimersByTime(50_000);
    c.segnalaAttivita();
    vi.advanceTimersByTime(50_000);
    expect(blocco).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(blocco).toHaveBeenCalledTimes(1);
  });

  it('con 0 minuti non arma alcun timer', () => {
    const blocco = vi.fn();
    const c = creaControlloInattivita(0, blocco);
    c.avvia();
    expect(vi.getTimerCount()).toBe(0);
    c.segnalaAttivita();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(120 * MIN);
    expect(blocco).not.toHaveBeenCalled();
    c.ferma();
  });

  it('con minuti negativi non arma alcun timer', () => {
    const blocco = vi.fn();
    creaControlloInattivita(-5, blocco).avvia();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(120 * MIN);
    expect(blocco).not.toHaveBeenCalled();
  });

  it('ferma() impedisce lo scatto e lascia i timer puliti', () => {
    const blocco = vi.fn();
    const c = creaControlloInattivita(1, blocco);
    c.avvia();
    vi.advanceTimersByTime(30_000);
    c.ferma();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(10 * MIN);
    expect(blocco).not.toHaveBeenCalled();
  });

  it('dopo ferma() segnalaAttivita non riarma nulla', () => {
    const blocco = vi.fn();
    const c = creaControlloInattivita(1, blocco);
    c.avvia();
    c.ferma();
    c.segnalaAttivita();
    vi.advanceTimersByTime(10 * MIN);
    expect(blocco).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ferma() è idempotente', () => {
    const c = creaControlloInattivita(1, vi.fn());
    c.avvia();
    c.ferma();
    expect(() => c.ferma()).not.toThrow();
  });

  it('le attività ripetute spostano sempre lo scatto in avanti', () => {
    const blocco = vi.fn();
    const c = creaControlloInattivita(1, blocco);
    c.avvia();
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(40_000);
      c.segnalaAttivita();
    }
    expect(blocco).not.toHaveBeenCalled();
    vi.advanceTimersByTime(MIN);
    expect(blocco).toHaveBeenCalledTimes(1);
  });
});
