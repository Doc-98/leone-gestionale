import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHIAVE_BARRA_LATO } from './barraLato.svelte';

describe('la barra laterale ridotta (specifica)', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function nuova(salvata: string | null) {
    const memoria = new Map<string, string>(salvata ? [[CHIAVE_BARRA_LATO, salvata]] : []);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => memoria.get(k) ?? null,
      setItem: (k: string, v: string) => void memoria.set(k, v),
      removeItem: (k: string) => void memoria.delete(k),
    });
    vi.resetModules();
    const { barraLato } = await import('./barraLato.svelte');
    return { barraLato, memoria };
  }

  it('la chiave è leone:barra-lato', () => {
    expect(CHIAVE_BARRA_LATO).toBe('leone:barra-lato');
  });

  it('di partenza è aperta e non salva nulla', async () => {
    const { barraLato, memoria } = await nuova(null);
    expect(barraLato.ridotta).toBe(false);
    expect(memoria.has(CHIAVE_BARRA_LATO)).toBe(false);
  });

  it('riduce salvando «ridotta», riapre togliendo la chiave', async () => {
    const { barraLato, memoria } = await nuova(null);
    barraLato.inverti();
    expect(barraLato.ridotta).toBe(true);
    expect(memoria.get(CHIAVE_BARRA_LATO)).toBe('ridotta');
    barraLato.inverti();
    expect(barraLato.ridotta).toBe(false);
    expect(memoria.has(CHIAVE_BARRA_LATO)).toBe(false);
  });

  it('ricorda la scelta al ricaricamento', async () => {
    const { barraLato } = await nuova('ridotta');
    expect(barraLato.ridotta).toBe(true);
  });

  it('un valore sconosciuto salvato vale «aperta»', async () => {
    const { barraLato } = await nuova('qualcosa');
    expect(barraLato.ridotta).toBe(false);
  });

  it('se il localStorage non è disponibile la scelta vale per la sessione e non solleva errori', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('negato'); },
      setItem: () => { throw new Error('negato'); },
      removeItem: () => { throw new Error('negato'); },
    });
    vi.resetModules();
    const { barraLato } = await import('./barraLato.svelte');
    expect(barraLato.ridotta).toBe(false);
    expect(() => barraLato.inverti()).not.toThrow();
    expect(barraLato.ridotta).toBe(true);
  });
});
