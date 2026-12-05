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
    expect(await within(screen.getByRole('dialog')).findByTestId('messaggio')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByLabelText('Nome')).toHaveValue('Elia');
    await fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Crea il cliente' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(nuovo).toHaveBeenCalledTimes(2);
    expect(location.hash).toBe('#/clienti/p9');
  });
});

const giornata = (daSistemare: number) => ({
  conteggi: { entrati: 12, conCarnet: 1, dentro: 5, entrate: 12, uscite: 7, fermati: daSistemare },
  linea: [], passaggi: [], turni: {}, arrivati: {}, sistemati: [],
  daSistemare: Array.from({ length: daSistemare }, (_, i) => ({ passaggioId: `x${i}`, istante: '2026-11-30T10:00:00Z', primaVolta: '2026-11-30T10:00:00Z', volte: 1, codice: 'D1', persona: null, motivi: [] })),
}) as never;

describe('Clienti – «Nuovo cliente…» nella barra di pagina', () => {
  it('sulla pagina iniziale sta nella barra, è l\'unico pulsante principale e non ha il margine negativo', async () => {
    const { container } = render(Clienti, { props: {} });
    const barra = container.querySelector('header')!;
    const nuovo = within(barra).getByRole('button', { name: /Nuovo cliente…/ });
    expect(nuovo).toHaveClass('btn-primary');
    expect(container.querySelectorAll('.btn-primary')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Nuovo cliente…/ })).toHaveLength(1);
    expect(container.querySelector('.testa')).toBeNull();
  });

  it('con una scheda aperta sta nello stesso posto ma è secondario (il principale è della scheda)', async () => {
    location.hash = '#/clienti/p1';
    vi.spyOn(api, 'schedaCliente').mockRejectedValue(new Error('no'));
    const { container } = render(Clienti, { props: {} });
    const barra = container.querySelector('header')!;
    const nuovo = within(barra).getByRole('button', { name: /Nuovo cliente…/ });
    expect(nuovo).toHaveClass('btn-secondary');
    expect(nuovo).not.toHaveClass('btn-primary');
    expect(screen.getAllByRole('button', { name: /Nuovo cliente…/ })).toHaveLength(1);
  });
});

describe('Clienti – riquadri della giornata', () => {
  it('sono i riquadri comuni; solo «Da sistemare» ha il colore, e solo se c\'è qualcosa da fare', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata(2));
    const { container } = render(Clienti, { props: {} });
    await screen.findByText('Entrati oggi');
    expect(container.querySelector('.kpi-oggi')).toBeNull();
    const riep = container.querySelector('.riep')!;
    expect(riep.querySelectorAll('a.tile')).toHaveLength(2);
    expect(screen.getByText('Da sistemare').closest('.tile')).toHaveClass('t-warn');
    expect(screen.getByText('Entrati oggi').closest('.tile')).not.toHaveClass('t-warn');
  });

  it('senza niente da sistemare nessun riquadro è colorato', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata(0));
    const { container } = render(Clienti, { props: {} });
    await screen.findByText('Da sistemare');
    expect(container.querySelectorAll('.tile.t-warn, .tile.t-ferma')).toHaveLength(0);
  });
});
