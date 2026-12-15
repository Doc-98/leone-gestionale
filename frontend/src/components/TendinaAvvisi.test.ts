import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TendinaAvvisi from './TendinaAvvisi.svelte';
import type { AvvisoStaff, ElencoAvvisi, RiepilogoAvvisi } from '../lib/api';
import { avvisiStato } from '../lib/avvisi.svelte';

/** La tendina degli avvisi: riga «Da fare», «Da leggere», «Già letti», stato vuoto e lettura al tocco. Dati inventati. */
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const av = (id: string, extra: Partial<AvvisoStaff> = {}): AvvisoStaff => ({
  id, tipo: 'RICHIESTA_DA_GESTIRE', categoria: 'SERVIZIO', titolo: `Giulia Prova chiede un cambio ${id}`, testo: 'sab 19/12 · 08:00–13:00 · Bagnino', luogo: 'Piscina',
  creatoIl: new Date().toISOString(), letto: false, lettoIl: null, collegamento: { sezione: 'approva', rif: id }, ...extra,
});
const riepilogo = (extra: Partial<RiepilogoAvvisi> = {}): RiepilogoAvvisi => ({
  ora: new Date().toISOString(), daLeggere: 1, urgentiDaLeggere: 0, daFare: [], nuoviUrgenti: [], aggiornaTraSecondi: 30, ...extra,
});
let elenco: ElencoAvvisi;
let chiamate: string[];

beforeEach(() => {
  chiamate = [];
  avvisiStato.riepilogo = null;
  avvisiStato.elenco = null;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push(`${init?.method ?? 'GET'} ${url}`);
    if (url === '/api/avvisi') return json(200, elenco);
    return json(204);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('TendinaAvvisi', () => {
  it('senza niente: «Niente da gestire.» e «Nessun avviso.», nessuna sezione «Già letti»', async () => {
    elenco = { daLeggere: [], altriDaLeggere: 0, giaLetti: [] };
    avvisiStato.riepilogo = riepilogo({ daLeggere: 0 });
    render(TendinaAvvisi);
    expect(screen.getByText('Niente da gestire.')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Nessun avviso.')).toBeTruthy());
    expect(screen.queryByText('Già letti')).toBeNull();
  });

  it('stato vuoto completo, anche nella vista del telefono: nessun riquadro, nessun avviso, nessun «Già letti»', async () => {
    elenco = { daLeggere: [], altriDaLeggere: 0, giaLetti: [] };
    avvisiStato.riepilogo = riepilogo({ daLeggere: 0, daFare: [{ codice: 'CASSA', etichetta: 'Cassa', numero: 0, sezione: 'incassi', azione: 'Vai alla cassa' }] });
    render(TendinaAvvisi, { vista: true });
    await waitFor(() => expect(screen.getByText('Nessun avviso.')).toBeTruthy());
    expect(screen.getByText('Niente da gestire.')).toBeTruthy();
    expect(screen.getByText('Da leggere')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText('Già letti')).toBeNull();
  });

  it('mostra i riquadri «Da fare» con il conto, gli avvisi da leggere e quelli già letti', async () => {
    elenco = { daLeggere: [av('r1'), av('r2')], altriDaLeggere: 3, giaLetti: [av('g1', { letto: true, titolo: 'La tua richiesta è stata approvata' })] };
    avvisiStato.riepilogo = riepilogo({ daFare: [{ codice: 'RICHIESTE_TURNI', etichetta: 'Richieste turni', numero: 3, sezione: 'approva', azione: 'Da gestire' }, { codice: 'CASSA', etichetta: 'Cassa', numero: 0, sezione: 'incassi', azione: 'Vai alla cassa' }] });
    render(TendinaAvvisi);
    await waitFor(() => expect(screen.getByText('Da leggere · 5')).toBeTruthy());
    const riquadro = screen.getByRole('link', { name: /Richieste turni/ });
    expect(riquadro.getAttribute('href')).toBe('#/approva');
    expect(screen.queryByText('Vai alla cassa')).toBeNull();
    expect(screen.getByText('e altri 3 da leggere')).toBeTruthy();
    expect(screen.getByText('La tua richiesta è stata approvata')).toBeTruthy();
  });

  it('il tocco su un avviso lo segna letto e chiude la tendina; aprirla non segna niente', async () => {
    elenco = { daLeggere: [av('r1')], altriDaLeggere: 0, giaLetti: [] };
    avvisiStato.riepilogo = riepilogo();
    const chiudi = vi.fn();
    render(TendinaAvvisi, { chiudi });
    await waitFor(() => expect(screen.getByRole('link', { name: /Giulia Prova chiede un cambio r1/ })).toBeTruthy());
    expect(chiamate.some((c) => c.startsWith('POST'))).toBe(false);
    await fireEvent.click(screen.getByRole('link', { name: /Giulia Prova chiede un cambio r1/ }));
    expect(chiudi).toHaveBeenCalled();
    await waitFor(() => expect(chiamate).toContain('POST /api/avvisi/r1/letto'));
    expect(avvisiStato.riepilogo?.daLeggere).toBe(0);
    expect(avvisiStato.elenco?.giaLetti.map((a) => a.id)).toEqual(['r1']);
  });
});
