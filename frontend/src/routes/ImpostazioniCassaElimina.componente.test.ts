import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cassa, Me } from '../lib/api';
import { annunciCorrenti } from '../lib/annuncia';
import { sessione } from '../lib/sessione.svelte';
import ImpostazioniCassa from './ImpostazioniCassa.svelte';

/** L'eliminazione delle casse (ADR 0030): si elimina sempre, tranne la principale e ciò che è in corso. */
type Chiamata = { metodo: string; url: string };
let chiamate: Chiamata[];
let casse: Cassa[];

const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@example.test', nome: 'Anna', cognome: 'Prova', ruoli: [], permessi: ['IMPOSTAZIONI'], admin: false, deveCambiarePassword: false };

beforeEach(() => {
  chiamate = [];
  casse = [
    { id: 'c1', nome: 'Segreteria', attiva: true, principale: true, ordine: 1, eliminabile: false, motivoBlocco: 'Non si può eliminare: «Segreteria» è la cassa principale.', sessioni: 10 },
    { id: 'c2', nome: 'Segreteria 2', attiva: true, principale: false, ordine: 2, eliminabile: true, motivoBlocco: null, sessioni: 58 },
    { id: 'c3', nome: 'Banco', attiva: true, principale: false, ordine: 3, eliminabile: false, motivoBlocco: 'Non si può eliminare: «Banco» è aperta.\nChiudila e poi potrai eliminarla: le sessioni chiuse restano nello storico con il suo nome.', sessioni: 4 },
  ];
  sessione.utente = utente;
  sessione.pronto = true;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url });
    if (m === 'GET' && url === '/api/cassa')
      return json(200, { impostazioni: { casse: 'PER_POSTAZIONE', fondo: 'FISSO', importoFondo: 100, chiusura: 'TURNO', cieca: false, tolleranza: 0, controllo: 'NESSUNA', spese: true, banca: false, oreAvviso: 12 },
        casse, stati: casse.map((cassa) => ({ cassa, aperta: false })), daRiscontrare: [], avvisi: {} });
    if (m === 'GET' && url === '/api/pagamenti/metodi') return json(200, []);
    if (m === 'DELETE' && url === '/api/cassa/casse/c2') { casse = casse.filter((c) => c.id !== 'c2'); return json(204); }
    return json(200, {});
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
});

describe('Casse – eliminazione', () => {
  it('una cassa con sessioni passate si elimina e il messaggio dice quante restano nello storico', async () => {
    const u = userEvent.setup();
    render(ImpostazioniCassa);
    await u.click(await screen.findByRole('button', { name: 'Elimina «Segreteria 2»' }));
    await u.click(screen.getByRole('button', { name: /^Elimina\?/ }));
    expect(await screen.findByText('«Segreteria 2» eliminata: le sue 58 sessioni restano nello storico.')).toBeInTheDocument();
    expect(chiamate.some((c) => c.metodo === 'DELETE' && c.url === '/api/cassa/casse/c2')).toBe(true);
  });

  it('una cassa aperta (`eliminabile: false`) dice il motivo senza chiamare il server', async () => {
    const u = userEvent.setup();
    render(ImpostazioniCassa);
    await u.click(await screen.findByRole('button', { name: 'Elimina «Banco»' }));
    await u.click(screen.getByRole('button', { name: /^Elimina\?/ }));
    expect(await screen.findByText(/è aperta\./)).toBeInTheDocument();
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'DELETE')).toBe(false));
  });
});

describe('Casse – validazione a ogni tasto', () => {
  it('un fondo sbagliato non è annunciato: il campo lo cita con aria-describedby, e con un fondo giusto non c\'è né messaggio né riferimento', async () => {
    const u = userEvent.setup();
    render(ImpostazioniCassa);
    const campo = await screen.findByLabelText('Importo del fondo');
    expect(campo).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText(/^Scrivi il fondo in euro/)).toBeNull();
    await u.clear(campo);
    await u.type(campo, 'abc');
    const msg = await screen.findByText(/^Scrivi il fondo in euro/);
    expect(msg).not.toHaveAttribute('role');
    expect(msg.id).not.toBe('');
    expect(campo).toHaveAttribute('aria-describedby', msg.id);
    expect(annunciCorrenti().alert).not.toContain('Scrivi il fondo');
    await u.clear(campo);
    await u.type(campo, '100');
    expect(screen.queryByText(/^Scrivi il fondo in euro/)).toBeNull();
    expect(campo).not.toHaveAttribute('aria-describedby');
  });
});
