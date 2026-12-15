import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHIAVE_BARRA_LATO } from './barraLato.svelte';

describe('barraLato', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function crea(salvato: string | null) {
    const memoria = new Map<string, string>(salvato ? [[CHIAVE_BARRA_LATO, salvato]] : []);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => memoria.get(k) ?? null,
      setItem: (k: string, v: string) => memoria.set(k, v),
      removeItem: (k: string) => memoria.delete(k),
    });
    vi.resetModules();
    const { barraLato } = await import('./barraLato.svelte');
    return { barraLato, memoria };
  }

  it('parte espansa se non salvato e ripristina ridotta da localStorage', async () => {
    const a = await crea(null);
    expect(a.barraLato.ridotta).toBe(false);

    const b = await crea('ridotta');
    expect(b.barraLato.ridotta).toBe(true);
  });

  it('inverti() alterna tra ridotta e aperta aggiornando localStorage', async () => {
    const { barraLato, memoria } = await crea(null);
    barraLato.inverti();
    expect(barraLato.ridotta).toBe(true);
    expect(memoria.get(CHIAVE_BARRA_LATO)).toBe('ridotta');

    barraLato.inverti();
    expect(barraLato.ridotta).toBe(false);
    expect(memoria.has(CHIAVE_BARRA_LATO)).toBe(false);
  });
});
