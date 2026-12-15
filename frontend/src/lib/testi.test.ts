import { describe, expect, it } from 'vitest';
import { CARICO } from './testi';

describe('testi comuni', () => {
  it('CARICO usa il carattere puntini «…» (U+2026), non tre punti', () => {
    expect(CARICO).toBe('Carico…');
    expect(CARICO).not.toContain('...');
  });
});
