import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me, type Piano } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import { schermo } from '../lib/schermo.svelte';
import { iso } from '../lib/date';
import PianoVasca from './PianoVasca.svelte';

/** Il piano vasca (blocco 7, Piscina, lotto 1): stati vuoti, un solo principale, niente «compatto». Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: [], admin: false, deveCambiarePassword: false };
const vuoto: Piano = { da: '2026-11-30', a: '2026-11-30', spazi: [], fasce: [], occorrenze: [], impiantiGestiti: ['i1'], impiantiIscrizioni: ['i1'] };

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'personale').mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('PianoVasca – stati vuoti e pulsanti', () => {
  it('mentre carica dice «Carico…»', () => {
    vi.spyOn(api, 'piano').mockReturnValue(new Promise(() => {}));
    render(PianoVasca);
    expect(screen.getByRole('status')).toHaveTextContent('Carico…');
  });

  it('un giorno senza niente dice «Niente in programma in questo giorno.» in una riga di StatoVuoto', async () => {
    vi.spyOn(api, 'piano').mockResolvedValue(vuoto);
    render(PianoVasca);
    expect(await screen.findByText('Niente in programma in questo giorno.')).toHaveClass('testo');
  });

  it('«Nuovo evento…» è l\'unico btn-primary e non è «compatto»', async () => {
    vi.spyOn(api, 'piano').mockResolvedValue(vuoto);
    const { container } = render(PianoVasca);
    await screen.findByText('Niente in programma in questo giorno.');
    const nuovo = screen.getByRole('button', { name: 'Nuovo evento…' });
    expect(nuovo).not.toHaveClass('compatto');
    expect(container.querySelectorAll('.btn-primary')).toHaveLength(1);
  });
});

describe('PianoVasca – menu rapido su una corsia libera', () => {
  const oggi = iso(new Date());
  const pienoDiCorsie: Piano = {
    ...vuoto,
    da: oggi, a: oggi,
    spazi: [
      { id: 'v1', impiantoId: 'i1', nome: 'Vasca grande', tipo: 'VASCA', padreId: null, assetto: null },
      { id: 'c1', impiantoId: 'i1', nome: 'Corsia 1', tipo: 'CORSIA', padreId: 'v1', assetto: 2 },
      { id: 'c2', impiantoId: 'i1', nome: 'Corsia 2', tipo: 'CORSIA', padreId: 'v1', assetto: 2 },
    ],
    occorrenze: [{
      chiave: 'o1', tipo: 'LEZIONE', categoria: 'SCUOLA_NUOTO', colore: null, titolo: 'Delfini', dettaglio: null, data: oggi, inizio: '17:00:00', fine: '17:45:00',
      spazi: ['c1'], istruttore: null, stato: 'REGOLARE', nota: null, lezioneId: 'l1', corsoId: 'k1', eventoId: null, eccezioneId: null, dataOriginale: null,
      conflitti: [], iscritti: 3, posti: 8,
    }],
  };

  beforeEach(() => {
    schermo.larga = true;
    localStorage.setItem(`leone:${utente.accountId}:piano.settimana`, 'corsie');
    vi.spyOn(api, 'piano').mockResolvedValue(pienoDiCorsie);
    vi.spyOn(api, 'corsi').mockResolvedValue([]);
  });
  afterEach(() => {
    schermo.larga = false;
  });

  async function apriMenu() {
    render(PianoVasca);
    await fireEvent.click(await screen.findByRole('button', { name: 'Settimana' }));
    const libera = await screen.findByRole('button', { name: /^Corsia 2 libera/ });
    libera.focus();
    await fireEvent.click(libera);
    return { libera, menu: await screen.findByRole('menu') };
  }

  it('si apre con il fuoco sulla prima voce; freccia giù passa alla seconda', async () => {
    const { menu } = await apriMenu();
    const voci = within(menu).getAllByRole('menuitem');
    expect(voci.map((v) => v.textContent?.trim())).toEqual(['Turno di un corso…', 'Evento…']);
    await waitFor(() => expect(document.activeElement).toBe(voci[0]));
    await fireEvent.keyDown(voci[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(voci[1]);
    await fireEvent.keyDown(voci[1], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(voci[0]);
  });

  it('Esc chiude il menu e il fuoco torna alla corsia libera', async () => {
    const { libera, menu } = await apriMenu();
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    await fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(libera);
  });
});
