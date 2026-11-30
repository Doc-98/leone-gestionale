import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type GiornataBanco, type Me } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Tornello from './Tornello.svelte';

/** Il banco del tornello: niente rotella, due tendine ciascuna in testa alla sua sezione. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI'], admin: false, deveCambiarePassword: false };
const giornata: GiornataBanco = {
  conteggi: { entrati: 0, conCarnet: 0, dentro: null, entrate: 0, uscite: 0, fermati: 0 },
  linea: [], passaggi: [], turni: {}, arrivati: {}, daSistemare: [], sistemati: [],
};

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata);
  vi.spyOn(api, 'statoCreditiBraccialetto').mockRejectedValue(new Error('no'));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Tornello – viste', () => {
  it('non c\'è più la rotella delle viste', async () => {
    render(Tornello);
    await screen.findByRole('combobox', { name: 'Come mostrare i passaggi di oggi' });
    expect(screen.queryByRole('button', { name: 'Scegli come mostrare il banco' })).toBeNull();
  });

  it('due tendine, ciascuna nella sua sezione e non nella barra di pagina', async () => {
    render(Tornello);
    const passaggi = await screen.findByRole('combobox', { name: 'Come mostrare i passaggi di oggi' }) as HTMLSelectElement;
    const sistemare = await screen.findByRole('combobox', { name: 'Come mostrare i da sistemare' }) as HTMLSelectElement;
    expect(passaggi.closest('header')).toBeNull();
    expect(sistemare.closest('header')).toBeNull();
    expect([...passaggi.options].map((o) => o.textContent)).toEqual(['Tessere', 'Tabella', 'Per corso', 'Linea del tempo']);
    expect([...sistemare.options].map((o) => o.textContent)).toEqual(['Schede', 'Righe', 'Pillole', 'Per motivo']);
    expect(within(passaggi.closest('section') as HTMLElement).getByText('Passaggi di oggi')).toBeInTheDocument();
    expect(within(sistemare.closest('section') as HTMLElement).getByText(/^Da sistemare/)).toBeInTheDocument();
  });

  it('la scelta si ricorda per account e dispositivo', async () => {
    const { unmount } = render(Tornello);
    const passaggi = await screen.findByRole('combobox', { name: 'Come mostrare i passaggi di oggi' }) as HTMLSelectElement;
    await fireEvent.change(passaggi, { target: { value: 'tabella' } });
    expect(passaggi.value).toBe('tabella');
    unmount();
    render(Tornello);
    expect((await screen.findByRole('combobox', { name: 'Come mostrare i passaggi di oggi' }) as HTMLSelectElement).value).toBe('tabella');
  });
});
