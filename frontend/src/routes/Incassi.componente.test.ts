import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type DaIncassare, type Incassi as DatiIncassi, type Me } from '../lib/api';
import { iso } from '../lib/date';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Incassi from './Incassi.svelte';

/** Incassi: il messaggio sta nella card «Da incassare»; riquadri e stati vuoti comuni. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['PAGAMENTI'], admin: false, deveCambiarePassword: false };
const oggi = iso(new Date());
const nessuno: DatiIncassi = { da: oggi, a: oggi, totale: 0, perMetodo: [], pagamenti: [], uscite: [] };
const bonifico: DaIncassare = { id: 'm1', pagamentoId: 'pg1', data: oggi, paganteId: 'c1', pagante: 'Luca Prova', metodo: 'Bonifico', importo: 120, riferimento: null, per: ['Abbonamento'] };

function prepara(vista: 'periodo' | 'registro' | 'chiusure', aperti: DaIncassare[]) {
  localStorage.setItem('leone:a1:incassi.vista', vista);
  vi.spyOn(api, 'incassi').mockResolvedValue(nessuno);
  vi.spyOn(api, 'daIncassare').mockResolvedValue(aperti);
  vi.spyOn(api, 'chiusureCassa').mockResolvedValue([]);
  vi.spyOn(api, 'avvisiCassa').mockRejectedValue(new Error('no'));
}

beforeEach(() => {
  schermo.larga = true; // tabelle (da 768 px); le schede hanno i loro test
  sessione.utente = utente;
  sessione.pronto = true;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const tile = (nome: string) => [...document.querySelectorAll('.riep .tile')].find((t) => t.querySelector('.lbl')?.textContent === nome) as HTMLElement;

/** La card «Da incassare»: la sezione con quel titolo */
const cardDaIncassare = () => [...document.querySelectorAll('h2')].find((h) => h.textContent?.startsWith('Da incassare'))!.closest('section') as HTMLElement;

describe('Incassi – messaggio nella card giusta', () => {
  it('«segnato incassato» compare nella card «Da incassare», uno solo, non in cima', async () => {
    prepara('periodo', [bonifico]);
    vi.spyOn(api, 'incassa').mockResolvedValue(undefined);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: /Segna incassato/ }));
    const daIncassare = cardDaIncassare();
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    expect(daIncassare.contains(document.querySelector('.msg.ok'))).toBe(true);
    expect(document.querySelector('.msg.ok')).toHaveTextContent('Bonifico di 120 € da Luca Prova segnato incassato.');
    expect(document.querySelectorAll('.msg').length).toBe(1);
    expect(document.querySelector('.pagina > .msg')).toBeNull();
  });

  it('un errore di «Segna incassato» sta nella stessa card, e sostituisce il precedente', async () => {
    prepara('periodo', [bonifico]);
    vi.spyOn(api, 'incassa').mockRejectedValue(new Error('no'));
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: /Segna incassato/ }));
    const allarme = await screen.findByTestId('messaggio');
    expect(allarme.closest('section')).toBe(cardDaIncassare());
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });

  it('se il caricamento fallisce c\'è un solo messaggio', async () => {
    prepara('periodo', []);
    vi.spyOn(api, 'incassi').mockRejectedValue(new Error('no'));
    render(Incassi);
    expect(await screen.findByTestId('messaggio')).toHaveTextContent('Non riesco a caricare gli incassi.');
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });
});

describe('Incassi – un solo messaggio in tutta la vista cassa', () => {
  it('l\'errore della cassa di oggi viene tolto da «segnato incassato» in «Da incassare», e viceversa', async () => {
    prepara('periodo', [bonifico]);
    localStorage.setItem('leone:a1:incassi.vista', 'cassa');
    vi.spyOn(api, 'cassa').mockRejectedValue(new Error('no'));
    vi.spyOn(api, 'incassa').mockResolvedValue(undefined);
    render(Incassi);
    const allarme = await screen.findByText('Non riesco a caricare la cassa.');
    expect(allarme.closest('section')?.getAttribute('aria-label')).toBe('La cassa');
    expect(screen.queryByText('Carico…')).toBeNull();
    expect(document.querySelectorAll('.msg').length).toBe(1);

    await fireEvent.click(await screen.findByRole('button', { name: /Segna incassato/ }));
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    expect(cardDaIncassare().contains(document.querySelector('.msg.ok'))).toBe(true);
    // anche se la cassa ricarica (e fallisce di nuovo) il «fatto» dell'altra card resta: uno solo in pagina
    await waitFor(() => expect(vi.mocked(api.cassa).mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(document.querySelector('.msg.ok')).not.toBeNull();
    expect(screen.queryByText('Non riesco a caricare la cassa.')).toBeNull();
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });
});

describe('Incassi – il messaggio non resta dopo un cambio', () => {
  it('«fatto», poi cambio di vista: nessun messaggio', async () => {
    prepara('periodo', [bonifico]);
    vi.spyOn(api, 'incassa').mockResolvedValue(undefined);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: /Segna incassato/ }));
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    await fireEvent.change(screen.getByRole('combobox', { name: 'Come mostrare gli incassi' }), { target: { value: 'registro' } });
    await waitFor(() => expect(document.querySelectorAll('.msg').length).toBe(0));
  });

  it('«fatto», poi cambio di giorno nella cassa: nessun messaggio', async () => {
    prepara('periodo', [bonifico]);
    localStorage.setItem('leone:a1:incassi.vista', 'cassa');
    vi.spyOn(api, 'cassa').mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, 'incassa').mockResolvedValue(undefined);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: /Segna incassato/ }));
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    await fireEvent.click(screen.getByRole('button', { name: 'Giorno precedente' }));
    await waitFor(() => expect(document.querySelectorAll('.msg').length).toBe(0));
  });

  it('chiusure di un giorno passato: la cifra dei contanti resta visibile nella riga vuota', async () => {
    prepara('periodo', []);
    localStorage.setItem('leone:a1:incassi.vista', 'cassa');
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Giorno precedente' }));
    const riga = (await screen.findByText('Nessuna chiusura in questo giorno.')).closest('.stato-vuoto') as HTMLElement;
    expect(riga).toHaveTextContent('Contanti del giorno: 0 €');
  });
});

describe('Incassi – riquadri', () => {
  it('senza niente da incassare «Da incassare» non è ambra; con un bonifico sì', async () => {
    prepara('periodo', []);
    const { unmount } = render(Incassi);
    await screen.findByText('Nessun pagamento nel periodo.');
    expect(tile('Da incassare')).not.toHaveClass('t-warn');
    unmount();
    cleanup();
    vi.restoreAllMocks();
    prepara('periodo', [bonifico]);
    render(Incassi);
    await screen.findByText('Luca Prova');
    expect(tile('Da incassare')).toHaveClass('t-warn');
  });

  it('il totale è il riquadro comune scuro (.tile.t-hero) e l\'etichetta del periodo è corta', async () => {
    prepara('periodo', []);
    render(Incassi);
    await screen.findByText('Nessun pagamento nel periodo.');
    const primo = document.querySelector('.riep .tile') as HTMLElement;
    expect(primo).toHaveClass('t-hero');
    expect(primo.querySelector('.lbl')?.textContent).toMatch(/^(Il|Dal) \d{2}\/\d{2}( al \d{2}\/\d{2})?$/);
    expect(document.querySelector('.hero-t')).toBeNull();
  });

  it('nel registro «Contanti» è il riquadro scuro', async () => {
    prepara('registro', []);
    render(Incassi);
    await screen.findByText('Nessun movimento nel periodo.');
    expect(tile('Contanti')).toHaveClass('t-hero');
  });
});

describe('Incassi – stati vuoti', () => {
  it('«Niente da incassare.» è una riga grigia in una card, senza tratteggio', async () => {
    prepara('periodo', []);
    render(Incassi);
    const riga = (await screen.findByText('Niente da incassare.')).closest('.stato-vuoto');
    expect(riga).not.toBeNull();
    expect(riga?.parentElement).toHaveClass('card');
  });

  it('le tabelle vuote usano StatoVuoto (riga di tabella) e il caricamento dice «Carico…»', async () => {
    prepara('periodo', []);
    vi.spyOn(api, 'incassi').mockReturnValue(new Promise(() => {}));
    const { unmount } = render(Incassi);
    expect(screen.getByRole('status')).toHaveTextContent('Carico…');
    unmount();
    cleanup();
    vi.restoreAllMocks();
    prepara('periodo', []);
    render(Incassi);
    const riga = (await screen.findByText('Nessun pagamento nel periodo.')).closest('tr');
    expect(riga).toHaveClass('stato-vuoto');
  });

  it('le chiusure vuote: «Nessuna chiusura nel periodo.»', async () => {
    prepara('chiusure', []);
    render(Incassi);
    expect((await screen.findByText('Nessuna chiusura nel periodo.')).closest('li')).toHaveClass('stato-vuoto');
  });
});
