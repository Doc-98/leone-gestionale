import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import CommandPalette from './CommandPalette.svelte';
import { api, type Me } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';

const utente: Me = {
  accountId: 'a1', personaId: 'p1', email: 'segr@esempio.test',
  nome: 'Sara', cognome: 'Prova', ruoli: [{ ruolo: 'SEGRETERIA', impiantoId: null }],
  permessi: ['CLIENTI', 'PAGAMENTI'], admin: false, deveCambiarePassword: false,
};

const SEZIONI = [
  { id: 'oggi', nome: 'Oggi in piscina', gruppo: 'Il mio lavoro', icona: 'oggi' as const },
  { id: 'clienti', nome: 'Clienti', gruppo: 'Accessi', icona: 'clienti' as const },
  { id: 'tornello', nome: 'Tornello', gruppo: 'Accessi', icona: 'tornello' as const },
];

describe('CommandPalette', () => {
  beforeEach(() => {
    sessione.utente = utente;
    sessione.pronto = true;
    location.hash = '#/oggi';
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
    sessione.utente = null;
    location.hash = '';
  });

  it('filtra sezioni e impostazioni e apre la scelta con clic o tastiera', async () => {
    const chiudi = vi.fn();
    render(CommandPalette, { props: { sezioni: SEZIONI, sezioniImpostazioni: ['aspetto'], chiudi } });

    const input = screen.getByLabelText('Cerca ovunque');
    await fireEvent.input(input, { target: { value: 'densita' } });

    const voce = await screen.findByRole('option', { name: /Densità delle tabelle/i });
    await fireEvent.click(voce);

    expect(chiudi).toHaveBeenCalledOnce();
    expect(location.hash).toBe('#/aspetto/densita');
  });

  it('cerca i clienti dal server con debounce e permette di aprire la scheda', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const spy = vi.spyOn(api, 'cercaPersonePaginata').mockResolvedValue({
      risultati: [{ id: 'p99', nome: 'Matteo', cognome: 'Bianchi', dataNascita: '2016-05-01', email: 'm@esempio.test', telefono: null }],
      totale: 1, limite: 6, offset: 0,
    });
    const chiudi = vi.fn();
    render(CommandPalette, { props: { sezioni: SEZIONI, sezioniImpostazioni: [], chiudi } });

    const input = screen.getByLabelText('Cerca ovunque');
    await fireEvent.input(input, { target: { value: 'Bianchi' } });
    vi.advanceTimersByTime(200);

    await waitFor(() => expect(spy).toHaveBeenCalledWith('Bianchi', 6, 0));
    const opzione = await screen.findByRole('option', { name: /Bianchi Matteo/i });
    await fireEvent.click(opzione);

    expect(chiudi).toHaveBeenCalledOnce();
    expect(location.hash).toBe('#/clienti/p99');
  });

  it('chiude con Escape', async () => {
    const chiudi = vi.fn();
    render(CommandPalette, { props: { sezioni: SEZIONI, sezioniImpostazioni: [], chiudi } });
    await fireEvent.keyDown(screen.getByRole('dialog', { name: 'Ricerca rapida' }), { key: 'Escape' });
    expect(chiudi).toHaveBeenCalledOnce();
  });

  it('porta il fuoco sul campo, mostra un messaggio se non trova nulla e apre con frecce e Invio', async () => {
    vi.spyOn(api, 'cercaPersonePaginata').mockResolvedValue({ risultati: [], totale: 0, limite: 6, offset: 0 });
    const chiudi = vi.fn();
    render(CommandPalette, { props: { sezioni: SEZIONI, sezioniImpostazioni: [], chiudi } });

    const input = screen.getByLabelText('Cerca ovunque');
    await waitFor(() => expect(input).toHaveFocus());

    await fireEvent.input(input, { target: { value: 'zzzzqq' } });
    expect(await screen.findByText(/Nessun risultato/i)).toBeInTheDocument();

    await fireEvent.input(input, { target: { value: 'Tornello' } });
    await fireEvent.keyDown(input, { key: 'ArrowDown' });
    await fireEvent.keyDown(input, { key: 'ArrowUp' });
    await fireEvent.keyDown(input, { key: 'Enter' });
    expect(chiudi).toHaveBeenCalledOnce();
  });
});
