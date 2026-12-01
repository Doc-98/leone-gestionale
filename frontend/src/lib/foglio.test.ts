import { describe, expect, it } from 'vitest';
import { lavoroFoglio, statoFoglioIniziale } from './foglio';

describe('lavoroFoglio – due moduli nello stesso foglio', () => {
  it('il foglio resta occupato finché lavora almeno un modulo', () => {
    const stato = statoFoglioIniziale();
    const a = lavoroFoglio(stato);
    const b = lavoroFoglio(stato);
    a.imposta(true);
    b.imposta(true);
    expect(stato.occupato).toBe(true);
    expect(stato.lavori).toBe(2);
    a.imposta(false);
    expect(stato.occupato).toBe(true); // b lavora ancora: un modulo che finisce non libera il foglio
    b.imposta(false);
    expect(stato.occupato).toBe(false);
    expect(stato.lavori).toBe(0);
  });

  it('ogni modulo conta una volta sola, anche se lo dice due volte; e smontarsi da fermo non toglie niente agli altri', () => {
    const stato = statoFoglioIniziale();
    const a = lavoroFoglio(stato);
    const b = lavoroFoglio(stato);
    a.imposta(true);
    a.imposta(true);
    expect(stato.lavori).toBe(1);
    b.imposta(false);
    expect(stato.lavori).toBe(1);
    expect(stato.occupato).toBe(true);
  });

  it('senza foglio attorno non fa niente', () => {
    expect(() => lavoroFoglio(undefined).imposta(true)).not.toThrow();
  });
});
