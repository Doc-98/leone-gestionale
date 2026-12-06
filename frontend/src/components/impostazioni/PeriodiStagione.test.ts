import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { entra, installaFetch, json } from '../../prova/campagne';
import PeriodiStagione from './PeriodiStagione.svelte';

const stagione = { id: 's1', nome: '2027/28', dal: '2027-09-01', al: '2028-08-31', quota: 35, quotaRimborsabile: false };
let rete: ReturnType<typeof installaFetch>;
beforeEach(() => {
  entra('IMPOSTAZIONI');
  rete = installaFetch({
    'GET /api/stagioni/s1/periodi': () => [
      { id: 'p2', stagioneId: 's1', nome: '2° periodo', dal: '2028-01-21', al: '2028-06-10', campagne: 0, eliminabile: true, motivoBlocco: null },
      { id: 'p1', stagioneId: 's1', nome: '1° periodo', dal: '2027-09-14', al: '2028-01-20', campagne: 1, eliminabile: false, motivoBlocco: 'Non si può eliminare: il periodo è usato da una campagna.\nElimina prima la campagna.' },
    ],
    'POST /api/stagioni/s1/periodi': (c) => ({ id: 'p3', ...c }),
    'DELETE /api/stagioni/s1/periodi/p2': () => json(204),
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('PeriodiStagione', () => {
  it('elenca i periodi in ordine di data, con la riga «Senza periodi la stagione è un periodo solo»', async () => {
    render(PeriodiStagione, { stagione, modificabile: true });
    await screen.findByText('1° periodo');
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)[0]).toContain('1° periodo');
    expect(screen.getByText('Senza periodi la stagione è un periodo solo.')).toBeTruthy();
  });

  it('un periodo usato non si elimina: sotto la riga il motivo su due righe, senza chiamare il server', async () => {
    render(PeriodiStagione, { stagione, modificabile: true });
    await screen.findByText('1° periodo');
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «1° periodo»' }));
    await userEvent.click(screen.getByRole('button', { name: /Elimina\?/ }));
    expect(await screen.findByText('Non si può eliminare:')).toBeTruthy();
    expect(rete.chiamate.some((c) => c.metodo === 'DELETE')).toBe(false);
  });

  it('un periodo libero si elimina con i due tocchi', async () => {
    render(PeriodiStagione, { stagione, modificabile: true });
    await screen.findByText('2° periodo');
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «2° periodo»' }));
    await userEvent.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(rete.chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(1));
  });

  it('«Aggiungi un periodo…» crea con nome e date dentro la stagione; fuori stagione resta spento', async () => {
    render(PeriodiStagione, { stagione, modificabile: true });
    await screen.findByText('1° periodo');
    await userEvent.click(screen.getByRole('button', { name: /Aggiungi un periodo/ }));
    const foglio = await screen.findByRole('dialog', { name: 'Aggiungi un periodo' });
    const aggiungi = within(foglio).getByRole('button', { name: 'Aggiungi il periodo' });
    expect(aggiungi).toBeDisabled();
    await userEvent.type(within(foglio).getByLabelText('Nome del periodo'), '3° periodo');
    await userEvent.clear(within(foglio).getByLabelText('Primo giorno del periodo'));
    await userEvent.type(within(foglio).getByLabelText('Primo giorno del periodo'), '2027-08-01');
    expect(within(foglio).getByText('Le date devono stare dentro la stagione.')).toBeTruthy();
    expect(aggiungi).toBeDisabled();
    await userEvent.clear(within(foglio).getByLabelText('Primo giorno del periodo'));
    await userEvent.type(within(foglio).getByLabelText('Primo giorno del periodo'), '2028-06-11');
    await userEvent.click(aggiungi);
    await waitFor(() => expect(rete.chiamate.filter((c) => c.metodo === 'POST')).toHaveLength(1));
    expect(rete.chiamate.find((c) => c.metodo === 'POST')!.corpo).toEqual({ nome: '3° periodo', dal: '2028-06-11', al: '2028-08-31' });
  });

  it('senza permesso niente «Aggiungi» e niente cestino', async () => {
    render(PeriodiStagione, { stagione, modificabile: false });
    await screen.findByText('1° periodo');
    expect(screen.queryByRole('button', { name: /Aggiungi un periodo/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Elimina/ })).toBeNull();
  });
});
