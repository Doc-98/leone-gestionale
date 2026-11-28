import { describe, expect, it } from 'vitest';
import { scostamento } from './scorri';

describe('scostamento', () => {
  it('un modulo già in vista, nella parte alta dell\'area libera, non muove la pagina', () => {
    expect(scostamento(120, 0, 800)).toBe(0);
    expect(scostamento(0, 0, 800)).toBe(0);
  });
  it('un modulo sotto il bordo della finestra, o troppo vicino alla fine, richiede di scorrere', () => {
    expect(scostamento(900, 0, 844)).toBeGreaterThan(0);
    expect(scostamento(700, 0, 800)).toBeGreaterThan(0);
  });
  it('la barra in basso restringe l\'area: un modulo a 700 px con la barra da 60 px non è più «in vista»', () => {
    expect(scostamento(700, 0, 900)).toBe(0);
    expect(scostamento(700, 0, 840)).toBeGreaterThan(0);
  });
  it('un modulo passato sopra la finestra, o sotto la testata, richiede di scorrere all\'indietro', () => {
    expect(scostamento(-40, 0, 800)).toBeLessThan(0);
    expect(scostamento(20, 64, 800)).toBeLessThan(0);
  });
  it('il modulo si ferma sotto la testata, con un po\' di respiro', () => {
    expect(scostamento(900, 64, 800)).toBe(900 - 64 - 12);
  });
});
