import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me, type Utilizzo } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Macchine from './Macchine.svelte';

// Orologio fermo a metà giornata: «oggi» dei dati di prova coincide con «oggi» a Roma anche tra le 23 e le 24 UTC
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-18T11:00:00Z'));

/** Phon e docce al banco: stati vuoti comuni, titolo «Da ricaricare» ambra solo se c'è qualcuno, errori nella card giusta. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI'], admin: false, deveCambiarePassword: false };
const finiti = (): Utilizzo => ({
  id: 'u1', istante: new Date().toISOString(), dispositivoId: 'd1', dispositivo: 'Phon spogliatoio', servizio: 'Phon', codice: 'AB12CD34',
  personaId: 'p-anna', persona: 'Anna Prova', esito: 'CREDITI_FINITI', crediti: 0, postazione: null, simulato: false,
});

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'statoCreditiBraccialetto').mockResolvedValue({ sulBraccialetto: false } as never);
  vi.spyOn(api, 'dispositivi').mockResolvedValue([]);
  vi.spyOn(api, 'servizi').mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const titolo = () => [...document.querySelectorAll('h2')].find((h) => h.textContent?.startsWith('Da ricaricare')) as HTMLElement;

describe('Phon e docce – stati vuoti e colore', () => {
  it('niente da ricaricare: riga grigia in una card e titolo non ambra; nessuna card grande con icona', async () => {
    vi.spyOn(api, 'utilizzi').mockResolvedValue([]);
    render(Macchine);
    await waitFor(() => expect(titolo()).toBeTruthy());
    const riga = screen.getByText('Nessuno da ricaricare.').closest('.stato-vuoto');
    expect(riga?.parentElement).toHaveClass('card');
    expect(titolo()).not.toHaveClass('arancio');
    expect(screen.getByText('Nessun cliente al banco.').closest('.stato-vuoto')).not.toBeNull();
    expect(screen.queryByText('Passa il braccialetto sul lettore')).toBeNull();
    expect(document.querySelector('.vuoto')).toBeNull();
  });

  it('con qualcuno da ricaricare il titolo è ambra e la riga vuota non c\'è', async () => {
    vi.spyOn(api, 'utilizzi').mockResolvedValue([finiti()]);
    render(Macchine);
    await screen.findByText('Anna Prova');
    expect(titolo()).toHaveClass('arancio');
    expect(screen.queryByText('Nessuno da ricaricare.')).toBeNull();
  });
});

describe('Phon e docce – messaggio', () => {
  it('un braccialetto di nessuno è un messaggio sotto la ricerca, uno solo', async () => {
    vi.spyOn(api, 'utilizzi').mockResolvedValue([]);
    vi.spyOn(api, 'braccialettoDiChi').mockResolvedValue({ personaId: null } as never);
    render(Macchine);
    const campo = await screen.findByPlaceholderText('Passa il braccialetto o scrivi un nome');
    await fireEvent.input(campo, { target: { value: 'AB12CD34' } });
    await fireEvent.keyDown(campo, { key: 'Enter' });
    const allarme = await screen.findByTestId('messaggio');
    expect(allarme).toHaveTextContent('non è di nessun cliente');
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });
});
