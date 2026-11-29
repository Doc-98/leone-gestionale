import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Me } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Clienti from './Clienti.svelte';

/** «Nuovo cliente» è un foglio: Esc lo chiude, un errore resta nel foglio, salvando si apre la scheda. Persone inventate. */
const utente: Me = { accountId: 'a1', personaId: 'p0', email: 'segreteria@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: [], admin: true, deveCambiarePassword: false };

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  location.hash = '#/clienti';
  vi.spyOn(api, 'giornataBanco').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'scadenze').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'incassi').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'cercaPersone').mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  location.hash = '';
});

describe('Clienti – Nuovo cliente', () => {
  it('si apre da «Nuovo cliente…», Esc lo chiude', async () => {
    render(Clienti, { props: {} });
    await fireEvent.click((await screen.findAllByRole('button', { name: /Nuovo cliente…/ }))[0]);
    expect(await screen.findByRole('dialog', { name: 'Nuovo cliente' })).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('un errore resta nel foglio con ciò che si era scritto; salvando il foglio si chiude e si apre la scheda', async () => {
    const nuovo = vi.spyOn(api, 'nuovoCliente').mockRejectedValueOnce(new ErroreApi(409, 'Non si può creare: esiste già un cliente uguale.\nCercalo: dalla ricerca.')).mockResolvedValue({ id: 'p9', nome: 'Elia', cognome: 'Prova', dataNascita: null, eta: null } as never);
    render(Clienti, { props: {} });
    await fireEvent.click((await screen.findAllByRole('button', { name: /Nuovo cliente…/ }))[0]);
    const dialogo = await screen.findByRole('dialog', { name: 'Nuovo cliente' });
    await fireEvent.input(within(dialogo).getByLabelText('Nome'), { target: { value: 'Elia' } });
    await fireEvent.input(within(dialogo).getByLabelText('Cognome'), { target: { value: 'Prova' } });
    await fireEvent.click(within(dialogo).getByRole('button', { name: 'Crea il cliente' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByLabelText('Nome')).toHaveValue('Elia');
    await fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Crea il cliente' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(nuovo).toHaveBeenCalledTimes(2);
    expect(location.hash).toBe('#/clienti/p9');
  });
});
