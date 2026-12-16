import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHIAVE_DENSITA } from './densita.svelte';
import { cercaImpostazioni, hrefVoce } from './impostazioni';

describe('la scelta della densità', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function nuovaDensita(salvata: string | null) {
    const memoria = new Map<string, string>(salvata ? [[CHIAVE_DENSITA, salvata]] : []);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => memoria.get(k) ?? null,
      setItem: (k: string, v: string) => memoria.set(k, v),
      removeItem: (k: string) => memoria.delete(k),
    });
    vi.stubGlobal('window', {});
    const html = { dataset: {} as Record<string, string> };
    vi.stubGlobal('document', { documentElement: html });
    vi.resetModules();
    const { densita } = await import('./densita.svelte');
    return { densita, memoria, html };
  }

  it('parte comoda senza attributo data-densita quando non c’è nulla salvato', async () => {
    const { densita, html } = await nuovaDensita(null);
    expect(densita.scelta).toBe('comoda');
    expect(html.dataset.densita).toBeUndefined();
  });

  it('ripristina «compatta» se salvata in localStorage', async () => {
    const { densita, html } = await nuovaDensita('compatta');
    expect(densita.scelta).toBe('compatta');
    expect(html.dataset.densita).toBe('compatta');
  });

  it('imposta e rimuove data-densita e la chiave salvata', async () => {
    const { densita, memoria, html } = await nuovaDensita(null);
    densita.imposta('compatta');
    expect(memoria.get(CHIAVE_DENSITA)).toBe('compatta');
    expect(html.dataset.densita).toBe('compatta');

    densita.imposta('comoda');
    expect(memoria.has(CHIAVE_DENSITA)).toBe(false);
    expect(html.dataset.densita).toBeUndefined();
  });

  it('«ricarica» sincronizza una modifica fatta in un’altra scheda', async () => {
    const { densita, memoria, html } = await nuovaDensita(null);
    memoria.set(CHIAVE_DENSITA, 'compatta');
    densita.ricarica();
    expect(densita.scelta).toBe('compatta');
    expect(html.dataset.densita).toBe('compatta');
  });

  it('la ricerca impostazioni trova la densità con «densità», «densita» e «compatta»', () => {
    for (const q of ['densità', 'densita', 'compatta']) {
      const trovate = cercaImpostazioni(q, ['aspetto']);
      expect(trovate.length, q).toBeGreaterThan(0);
      expect(trovate.map((v) => hrefVoce(v)).join(' '), q).toContain('densita');
    }
  });
});
