import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type GiornataBanco, type Me } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Tornello from './Tornello.svelte';

/** Tornello: riquadri comuni (colore solo sopra zero), stati vuoti, caricamento e messaggio nella card del lettore. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI'], admin: false, deveCambiarePassword: false };
const vuota: GiornataBanco = {
  conteggi: { entrati: 0, conCarnet: 0, dentro: null, entrate: 0, uscite: 0, fermati: 0 },
  linea: [], passaggi: [], turni: {}, arrivati: {}, daSistemare: [], sistemati: [],
};
const fuori = { passaggioId: 'x1', istante: '2026-11-18T16:00:00Z', primaVolta: '2026-11-18T16:00:00Z', volte: 1, codice: 'AB12CD34', persona: null, motivi: [] };

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'statoCreditiBraccialetto').mockRejectedValue(new Error('no'));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const tile = (nome: string) => [...document.querySelectorAll('.riep .tile')].find((t) => t.querySelector('.lbl')?.textContent === nome) as HTMLElement;

describe('Tornello – riquadri', () => {
  it('sono i riquadri comuni e «Da sistemare» non è ambra a zero', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(vuota);
    render(Tornello);
    await screen.findByText('Entrati oggi');
    expect(document.querySelectorAll('.riep .tile').length).toBe(3);
    expect(tile('Da sistemare')).not.toHaveClass('t-warn');
    expect(document.querySelector('.kpi-oggi, .k')).toBeNull();
  });

  it('«Da sistemare» è ambra solo se c\'è qualcuno rimasto fuori', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue({ ...vuota, daSistemare: [fuori] });
    render(Tornello);
    await screen.findByText('Entrati oggi');
    expect(tile('Da sistemare')).toHaveClass('t-warn');
    expect(tile('Entrati oggi')).not.toHaveClass('t-warn');
  });
});

describe('Tornello – stati vuoti', () => {
  it('«Nessun passaggio oggi.» e «Nessuno è rimasto fuori.» sono righe grigie in una card', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(vuota);
    render(Tornello);
    for (const t of ['Nessun passaggio oggi.', 'Nessuno è rimasto fuori.']) {
      const riga = (await screen.findByText(t)).closest('.stato-vuoto');
      expect(riga, t).not.toBeNull();
      expect(riga?.parentElement).toHaveClass('card');
    }
  });

  it('mentre carica i passaggi dice «Carico…», e non «Carico i passaggi…»', async () => {
    vi.spyOn(api, 'giornataBanco').mockReturnValue(new Promise(() => {}));
    render(Tornello);
    // i fumetti «i» hanno il loro `status` vuoto: si cerca quello che dice «Carico…»
    expect(screen.getAllByRole('status').some((e) => e.textContent?.includes('Carico…'))).toBe(true);
    expect(screen.queryByText(/Carico i passaggi/)).toBeNull();
  });

  it('se la giornata non arriva dice «Non riesco a caricare i passaggi.», non «Carico…» per sempre', async () => {
    vi.spyOn(api, 'giornataBanco').mockRejectedValue(new Error('no'));
    render(Tornello);
    expect(await screen.findByText('Non riesco a caricare i passaggi.')).toBeInTheDocument();
    expect(screen.queryByText('Carico…')).toBeNull();
  });

  it('«Da sistemare» ha il titolo in un <div>, non un <h2> dentro uno <span>', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(vuota);
    render(Tornello);
    const h2 = await screen.findByText(/^Da sistemare ·/);
    expect(h2.parentElement?.tagName).toBe('DIV');
  });

  it('«In attesa di un braccialetto» resta un riquadro fermo, senza tratteggio', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(vuota);
    render(Tornello);
    const attesa = (await screen.findByText('In attesa di un braccialetto')).closest('.attesa') as HTMLElement;
    expect(attesa).toHaveClass('card');
  });
});

describe('Tornello – messaggio', () => {
  it('un codice non valido è un messaggio nella card del lettore, non in cima alla pagina', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(vuota);
    render(Tornello);
    const campo = await screen.findByLabelText('Codice del braccialetto');
    await fireEvent.input(campo, { target: { value: 'x' } });
    await fireEvent.submit(campo.closest('form') as HTMLFormElement);
    const allarme = await screen.findByTestId('messaggio');
    expect(allarme).toHaveTextContent('Codice non valido.');
    expect(allarme.closest('form')).not.toBeNull();
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });
});
