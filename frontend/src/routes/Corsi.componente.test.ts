import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Corso, type Lezione, type Piano } from '../lib/api';
import Corsi from './Corsi.svelte';

/** L'elenco dei corsi (blocco 7, Piscina, lotto 1): stati vuoti, un solo principale, pillole, chip con la ✓. Dati inventati. */
const lezione = (inAttesa: number): Lezione => ({
  id: 'l1', giornoSettimana: 1, inizio: '17:00:00', fine: '17:45:00', validaDal: '2026-09-01', validaAl: null, spazi: [], istruttore: null, istruttori: [],
  cadenza: 'SETTIMANALE', posti: 8, iscritti: 3, inAttesa, iniziato: false,
});
const corso = (id: string, nome: string, inAttesa: number, attivo = true): Corso => ({
  id, impiantoId: 'i1', nome, tipo: 'SCUOLA_NUOTO', livello: null, etaDa: null, etaA: null, istruttore: { id: 'p1', nome: 'Marta Esempio' },
  istruttori: [{ id: 'p1', nome: 'Marta Esempio' }], note: null, attivo, colore: null, lezioni: [lezione(inAttesa)], livelloSuccessivoId: null,
});
const piano: Piano = { da: '2026-11-30', a: '2026-11-30', spazi: [], fasce: [], occorrenze: [], impiantiGestiti: ['i1'], impiantiIscrizioni: ['i1'] };

beforeEach(() => {
  location.hash = '#/corsi';
  vi.spyOn(api, 'piano').mockResolvedValue(piano);
  vi.spyOn(api, 'personale').mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  location.hash = '';
});

describe('Corsi – stati vuoti e caricamento', () => {
  it('mentre carica c\'è «Carico…» (StatoVuoto) e non «Caricamento…»', () => {
    vi.spyOn(api, 'corsi').mockReturnValue(new Promise(() => {}));
    render(Corsi);
    expect(screen.getByRole('status')).toHaveTextContent('Carico…');
    expect(document.body.textContent).not.toContain('Caricamento…');
  });

  it('un corso che non c\'è dice «Corso non trovato.» e il ritorno è un btn-sm con la freccia indietro', async () => {
    location.hash = '#/corsi/inesistente';
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    render(Corsi);
    expect(await screen.findByText('Corso non trovato.')).toHaveClass('testo');
    const ritorno = screen.getByRole('link', { name: 'Torna ai corsi' });
    expect(ritorno).toHaveClass('btn-sm');
    expect(ritorno.querySelector('svg')).not.toBeNull();
    expect(ritorno.textContent).not.toContain('→');
  });

  it('con i filtri che non lasciano niente: una riga «Nessun corso con questi filtri.»', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    render(Corsi);
    await screen.findByText('Delfini');
    await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(await screen.findByText('Nessun corso con questi filtri.')).toHaveClass('testo');
  });
});

describe('Corsi – pulsanti, pillole e chip', () => {
  it('«Nuovo corso…» è l\'unico btn-primary e non è più «compatto»', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    const { container } = render(Corsi);
    const nuovo = await screen.findByRole('button', { name: 'Nuovo corso…' });
    expect(nuovo).toHaveClass('btn-primary');
    expect(nuovo).not.toHaveClass('compatto');
    expect(container.querySelectorAll('.btn-primary')).toHaveLength(1);
  });

  it('«in attesa» e «non attivo» sono pillole (`.pill`), non classi locali', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 2), corso('k2', 'Tartarughe', 0, false)]);
    render(Corsi);
    await screen.findByText('Delfini');
    expect(screen.getByText('2 in attesa')).toHaveClass('pill', 'warn');
    await fireEvent.click(screen.getByRole('button', { name: 'Tutti' }));
    expect(await screen.findByText('non attivo')).toHaveClass('pill');
    expect(document.querySelector('.attesa-t, .tag.t-altro')).toBeNull();
  });

  it('il chip «Con lista d\'attesa» porta la ✓ quando è acceso', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 2)]);
    render(Corsi);
    const chip = await screen.findByRole('button', { name: /Con lista d'attesa/ });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    const prima = chip.querySelector('svg')?.innerHTML;
    await fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(chip.querySelector('svg')?.innerHTML).not.toBe(prima));
    expect(chip.querySelector('svg path')?.getAttribute('d')).toBe('m5 12 4 4 10-10');
  });

  it('i plurali passano da quanti(): «1 turno», «1 corso attivo»', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    render(Corsi);
    expect(await screen.findByText(/1 corso attivo · 1 turno · 3 iscrizioni/)).toBeInTheDocument();
  });
});
