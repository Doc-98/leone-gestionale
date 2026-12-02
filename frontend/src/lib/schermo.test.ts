// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

/** Un `matchMedia` finto per una larghezza, con le query `min-width` / `max-width` e gli eventi di cambio. */
function finto(larghezza: number) {
  const ascoltatori = new Map<string, Set<(e: { matches: boolean }) => void>>();
  const vale = (q: string) => {
    const min = /min-width:\s*(\d+)px/.exec(q);
    const max = /max-width:\s*(\d+)px/.exec(q);
    return (!min || larghezza >= Number(min[1])) && (!max || larghezza <= Number(max[1]));
  };
  const mm = (q: string) => ({
    get matches() { return vale(q); },
    addEventListener: (_: string, f: (e: { matches: boolean }) => void) => { ascoltatori.set(q, (ascoltatori.get(q) ?? new Set()).add(f)); },
  });
  const cambia = (nuova: number) => {
    larghezza = nuova;
    for (const [q, fs] of ascoltatori) for (const f of fs) f({ matches: vale(q) });
  };
  return { mm, cambia };
}

async function carica(larghezza: number) {
  vi.resetModules();
  const f = finto(larghezza);
  Object.defineProperty(window, 'matchMedia', { value: f.mm, configurable: true, writable: true });
  const { schermo } = await import('./schermo.svelte');
  return { schermo, cambia: f.cambia };
}

afterEach(() => { Reflect.deleteProperty(window, 'matchMedia'); });

describe('schermo.media (da 768 px)', () => {
  it.each([[390, false], [767, false], [768, true], [834, true], [1023, true], [1194, true], [1440, true]])('a %i px è %s', async (px, atteso) => {
    const { schermo } = await carica(px);
    expect(schermo.media).toBe(atteso);
  });

  it('è tra telefono e computer: a 834 px non è né telefono né larga', async () => {
    const { schermo } = await carica(834);
    expect([schermo.telefono, schermo.media, schermo.larga]).toEqual([false, true, false]);
  });

  it('segue il cambio di larghezza (ruotando il tablet)', async () => {
    const { schermo, cambia } = await carica(834);
    cambia(1194);
    expect([schermo.media, schermo.larga]).toEqual([true, true]);
    cambia(600);
    expect([schermo.media, schermo.larga, schermo.telefono]).toEqual([false, false, true]);
  });
});
