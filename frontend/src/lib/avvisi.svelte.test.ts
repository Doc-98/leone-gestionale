// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AvvisoStaff, RiepilogoAvvisi } from './api';
import { avvisiStato } from './avvisi.svelte';

/** Lo stato vivo degli avvisi: cambio operatore (stessa pagina, altro account) e blocco per inattività. Dati inventati. */
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const urgente = (id: string): AvvisoStaff => ({
  id, tipo: 'PERSONA_SOTTO_CONTROLLO', categoria: 'URGENTE', titolo: `Tommaso Esempio · entrata ${id}`, testo: null, luogo: null,
  creatoIl: '2026-12-15T10:00:00Z', letto: false, lettoIl: null, collegamento: null,
});
const riep = (daLeggere: number, nuovi: AvvisoStaff[] = []): RiepilogoAvvisi => ({ ora: '2026-12-15T10:00:00Z', daLeggere, urgentiDaLeggere: 0, daFare: [], nuoviUrgenti: nuovi, aggiornaTraSecondi: 30 });
let url: string[];
let risposte: RiepilogoAvvisi[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  url = [];
  risposte = [];
  vi.stubGlobal('fetch', async (u: string) => {
    url.push(u);
    if (u.startsWith('/api/avvisi/riepilogo')) return json(200, risposte.shift() ?? riep(0));
    return json(200, { daLeggere: [], altriDaLeggere: 0, giaLetti: [] });
  });
});
afterEach(() => {
  avvisiStato.ferma();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('avvisiStato', () => {
  it('cambiando account si azzera tutto e si riparte senza «dopo» (niente fumetti degli altri)', async () => {
    risposte = [riep(3), riep(1, [urgente('u1')]), riep(5)];
    avvisiStato.avvia('acc-1');
    await vi.waitFor(() => expect(avvisiStato.riepilogo?.daLeggere).toBe(3));
    await avvisiStato.aggiorna();
    expect(avvisiStato.fumetto.map((a) => a.id)).toEqual(['u1']);
    expect(url[1]).toContain('dopo=');

    avvisiStato.avvia('acc-2');
    expect(avvisiStato.riepilogo).toBeNull();
    expect(avvisiStato.fumetto).toEqual([]);
    await vi.waitFor(() => expect(avvisiStato.riepilogo?.daLeggere).toBe(5));
    expect(url.at(-1)).not.toContain('dopo=');
  });

  it('stesso account: avviare di nuovo non fa niente', async () => {
    avvisiStato.avvia('acc-1');
    await vi.waitFor(() => expect(url.length).toBe(1));
    avvisiStato.avvia('acc-1');
    expect(url.length).toBe(1);
  });

  it('con il blocco (si ferma) non si interroga più e lo stato è vuoto', async () => {
    risposte = [riep(2)];
    avvisiStato.avvia('acc-1');
    await vi.waitFor(() => expect(avvisiStato.riepilogo?.daLeggere).toBe(2));
    avvisiStato.ferma();
    expect(avvisiStato.riepilogo).toBeNull();
    const n = url.length;
    await vi.advanceTimersByTimeAsync(120000);
    expect(url.length).toBe(n);
  });
});
