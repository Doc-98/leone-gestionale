import { describe, expect, it, vi } from 'vitest';
import { creaControlloInattivita, filtraCifrePin, pinValido } from './inattivita';

describe('validazione PIN (ADR 0040)', () => {
  it('accetta solo PIN numerici da 4 a 6 cifre', () => {
    expect(pinValido('1234')).toBe(true);
    expect(pinValido('12345')).toBe(true);
    expect(pinValido('000000')).toBe(true);
    expect(pinValido('123')).toBe(false);
    expect(pinValido('1234567')).toBe(false);
    expect(pinValido('12a4')).toBe(false);
    expect(pinValido('')).toBe(false);
  });

  it('filtra caratteri non numerici e taglia a 6 cifre', () => {
    expect(filtraCifrePin('12a-34 5678')).toBe('123456');
    expect(filtraCifrePin('abc')).toBe('');
  });
});

describe('creaControlloInattivita (ADR 0040)', () => {
  it('non avvia alcun timer quando i minuti sono 0 o negativi', () => {
    vi.useFakeTimers();
    const blocco = vi.fn();
    const c = creaControlloInattivita(0, blocco);
    c.avvia();
    c.segnalaAttivita();
    vi.advanceTimersByTime(60 * 60_000);
    expect(blocco).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('chiama suBlocco dopo i minuti configurati se non arriva attività', () => {
    vi.useFakeTimers();
    const blocco = vi.fn();
    const c = creaControlloInattivita(5, blocco);
    c.avvia();
    vi.advanceTimersByTime(5 * 60_000 - 1);
    expect(blocco).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(blocco).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('rinvia la scadenza quando arriva attività oltre il throttle', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T10:00:00Z'));
    const blocco = vi.fn();
    const c = creaControlloInattivita(2, blocco, { throttleMs: 1_000 });
    c.avvia();

    // Dopo 90 secondi arriva un'interazione: la scadenza riparte da 2 minuti
    vi.advanceTimersByTime(90_000);
    c.segnalaAttivita();

    // Un secondo evento dopo 200 ms è ignorato dal throttle
    vi.advanceTimersByTime(200);
    c.segnalaAttivita();

    // A 90s + 119s non scatta ancora
    vi.advanceTimersByTime(118_800);
    expect(blocco).not.toHaveBeenCalled();

    // Dopo altri 1000 ms (totale 120s dal reset) scatta
    vi.advanceTimersByTime(1_000);
    expect(blocco).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('ferma cancella il timer e impedisce il blocco', () => {
    vi.useFakeTimers();
    const blocco = vi.fn();
    const c = creaControlloInattivita(1, blocco);
    c.avvia();
    vi.advanceTimersByTime(30_000);
    c.ferma();
    vi.advanceTimersByTime(120_000);
    expect(blocco).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
