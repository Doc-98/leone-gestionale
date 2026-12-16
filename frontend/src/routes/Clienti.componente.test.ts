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
  vi.spyOn(api, 'cercaPersonePaginata').mockResolvedValue({ risultati: [], totale: 0, limite: 20, offset: 0 });
  vi.spyOn(api, 'elencoClienti').mockRejectedValue(new Error('no'));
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

describe('Clienti – ricerca paginata con debounce e disambiguazione', () => {
  it('applica debounce 200ms, usa cercaPersonePaginata, mostra email/telefono e «Mostra altri»', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const cercaPag = vi.spyOn(api, 'cercaPersonePaginata')
      .mockResolvedValueOnce({
        risultati: [
          { id: 'p1', nome: 'Mario', cognome: 'Rossi', dataNascita: '1990-05-04', email: 'mario1@esempio.test', telefono: '3331111111' },
          { id: 'p2', nome: 'Mario', cognome: 'Rossi', dataNascita: '1985-01-10', email: 'mario2@esempio.test', telefono: null },
        ],
        totale: 25,
        limite: 20,
        offset: 0,
      })
      .mockResolvedValueOnce({
        risultati: [
          { id: 'p3', nome: 'Marco', cognome: 'Rossi', dataNascita: null, email: null, telefono: '3332222222' },
        ],
        totale: 25,
        limite: 20,
        offset: 2,
      });

    render(Clienti, { props: {} });
    const campo = screen.getByRole('searchbox', { name: 'Cerca un cliente' });
    await fireEvent.input(campo, { target: { value: 'Ro' } });
    await fireEvent.input(campo, { target: { value: 'Ros' } });
    await fireEvent.input(campo, { target: { value: 'Rossi' } });

    expect(cercaPag).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    await waitFor(() => expect(cercaPag).toHaveBeenCalledTimes(1));
    expect(cercaPag).toHaveBeenCalledWith('Rossi', 20, 0);

    expect(await screen.findByText(/mario1@esempio\.test/)).toBeInTheDocument();
    expect(screen.getByText(/3331111111/)).toBeInTheDocument();
    expect(screen.getByText('Mostrati 2 di 25 risultati')).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'Mostra altri' }));
    await waitFor(() => expect(cercaPag).toHaveBeenCalledWith('Rossi', 20, 2));
    expect(await screen.findByText(/3332222222/)).toBeInTheDocument();
    expect(screen.getByText('Mostrati 3 di 25 risultati')).toBeInTheDocument();

    vi.useRealTimers();
  });

  it('nella home chiama api.scadenze con limite 6', async () => {
    sessione.utente = { ...utente, permessi: ['CLIENTI'] };
    const scad = vi.spyOn(api, 'scadenze').mockResolvedValue({ oggi: '2026-11-18', entro: 7, certificati: [], abbonamenti: [], tesseramento: [], pagamenti: [], postaConfigurata: true });
    render(Clienti, { props: {} });
    await waitFor(() => expect(scad).toHaveBeenCalledWith(7, 6));
  });

  it('mostra la directory clienti filtrabile con chip e paginazione', async () => {
    sessione.utente = { ...utente, permessi: ['CLIENTI'] };
    const dir = vi.spyOn(api, 'elencoClienti')
      .mockResolvedValueOnce({
        risultati: [
          { id: 'c1', nome: 'Elena', cognome: 'Bianchi', dataNascita: '2016-05-01', eta: 10, email: 'elena@esempio.test', telefono: null, attivo: true, certificatoStato: 'VALIDO', tesserato: true, debito: 0 },
        ],
        totale: 40, limite: 25, offset: 0,
      })
      .mockResolvedValueOnce({
        risultati: [
          { id: 'c2', nome: 'Marco', cognome: 'Verdi', dataNascita: '2015-01-01', eta: 11, email: null, telefono: '333999', attivo: true, certificatoStato: 'SCADUTO', tesserato: false, debito: 60 },
        ],
        totale: 1, limite: 25, offset: 0,
      });

    render(Clienti, { props: {} });
    expect(await screen.findByText('Bianchi Elena')).toBeInTheDocument();
    expect(dir).toHaveBeenCalledWith('', 'tutti', 25, 0);

    await fireEvent.click(screen.getByRole('button', { name: 'Con debito' }));
    await waitFor(() => expect(dir).toHaveBeenCalledWith('', 'debito', 25, 0));
    expect(await screen.findByText('Verdi Marco')).toBeInTheDocument();
    expect(screen.getByText('Cert. scaduto')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Esporta CSV/i })).toBeInTheDocument();
  });

  it('con #/clienti?nuovo=1 apre subito il foglio Nuovo cliente', async () => {
    location.hash = '#/clienti?nuovo=1';
    render(Clienti, { props: {} });
    expect(await screen.findByRole('dialog', { name: 'Nuovo cliente' })).toBeInTheDocument();
  });
});
