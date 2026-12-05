import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type GruppoRiepilogo, type Me, type Riepilogo, type RigaRiepilogo } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Ore from './Ore.svelte';

/** Ore e compensi: i file nella barra di pagina, il messaggio nella card, il caricamento come stato vuoto. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['ORE_STAFF'], admin: false, deveCambiarePassword: false };
const gruppo = (id: string, nome: string): GruppoRiepilogo =>
  ({ id, nome, coordinatori: [], persone: 1, ore: 10, compenso: 90, turniScoperti: 0, tariffeMancanti: 0 });
const riga = (n: number): RigaRiepilogo =>
  ({ persona: { id: `p${n}`, nome: `Persona ${n}` } as never, turni: 2, ore: 10, compenso: 90, tariffaMancante: false, voci: [], gruppoId: 'a', gruppo: 'Atrio' });
const riep = (righe: RigaRiepilogo[], gruppi: GruppoRiepilogo[] = [gruppo('a', 'Atrio'), gruppo('b', 'Bar')]): Riepilogo =>
  ({ mese: '2026-09', righe, totaleOre: righe.length * 10, totaleCompenso: righe.length * 90, turniScoperti: 0, gruppi });

const entraNelloStaff = async () => fireEvent.click(await screen.findByRole('button', { name: 'Lo staff' }));

let scaricati: string[];
beforeEach(() => {
  scaricati = [];
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'riepilogoMio').mockResolvedValue(riep([], []));
  vi.spyOn(api, 'turniMiei').mockResolvedValue([]);
  vi.spyOn(api, 'riepilogo').mockResolvedValue(riep([riga(1), riga(2)]));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { scaricati.push(this.getAttribute('href') ?? ''); });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Ore, file nella barra di pagina', () => {
  it('lo staff ha «Scarica i fogli ore (.zip)» nella barra e il .csv nel «⋯»', async () => {
    render(Ore);
    await entraNelloStaff();
    const zip = await screen.findByRole('link', { name: 'Scarica i fogli ore (.zip)' });
    expect(zip.getAttribute('href')).toMatch(/^\/api\/foglio-ore\/tutti\?mese=\d{4}-\d{2}$/);
    expect(zip.closest('header')).not.toBeNull();
    expect(screen.queryByText('Scarica il riepilogo (.csv)')).toBeNull(); // chiuso: la voce è nel menu
    await fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
    const voce = await screen.findByRole('menuitem', { name: 'Scarica il riepilogo (.csv)' });
    await fireEvent.click(voce);
    await waitFor(() => expect(scaricati).toHaveLength(1));
    expect(scaricati[0]).toMatch(/^\/api\/riepilogo\/csv\?mese=\d{4}-\d{2}$/);
  });

  it('scegliendo un gruppo i file seguono il gruppo', async () => {
    vi.mocked(api.riepilogo).mockImplementation(async (_m, g) => (g ? riep([riga(1)]) : riep([riga(1), riga(2)])));
    render(Ore);
    await entraNelloStaff();
    await screen.findByRole('link', { name: 'Scarica i fogli ore (.zip)' });
    await fireEvent.change(await screen.findByRole('combobox', { name: 'Gruppo di staff' }), { target: { value: 'b' } });
    await waitFor(() => expect(screen.getByRole('link', { name: 'Scarica i fogli ore (.zip)' }).getAttribute('href')).toMatch(/&gruppo=b$/));
  });

  it('senza persone nel mese il .zip resta nella barra, spento (non è un link); nel «⋯» la voce del .csv è spenta', async () => {
    vi.mocked(api.riepilogo).mockResolvedValue(riep([]));
    render(Ore);
    await entraNelloStaff();
    await screen.findByRole('button', { name: 'Altre azioni' });
    expect(screen.queryByRole('link', { name: /Scarica i fogli ore/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Scarica i fogli ore (.zip)' })).toBeDisabled();
    await fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
    const voce = await screen.findByRole('menuitem', { name: 'Scarica il riepilogo (.csv)' });
    expect(voce).toBeDisabled();
    await userEvent.setup().click(voce); // come un dito: una voce spenta non fa niente
    expect(scaricati).toHaveLength(0);
  });

  it('«Le mie ore» non ha né .zip né «⋯»', async () => {
    render(Ore);
    await screen.findByRole('heading', { level: 1, name: 'Ore e compensi' });
    expect(screen.queryByRole('button', { name: 'Altre azioni' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Scarica i fogli ore/ })).toBeNull();
  });
});

describe('Ore, messaggi e caricamento', () => {
  it('un errore di caricamento è un MessaggioBlocco (due righe, role alert), non il vecchio «p.msg» in cima', async () => {
    vi.mocked(api.riepilogoMio).mockRejectedValue(new ErroreApi(500, 'Non riesco a caricare le ore: riprova tra un momento.'));
    const { container } = render(Ore);
    const avviso = await screen.findByTestId('messaggio');
    expect(avviso).toHaveTextContent('Non riesco a caricare le ore');
    expect(avviso.querySelector('.riga-b b')).not.toBeNull();
    expect(container.querySelector('p.msg.err:not(.righe)')).toBeNull();
    expect(screen.queryByText('Carico…')).toBeNull();
  });

  it('mentre carica c\'è lo stato vuoto «Carico…» in una card, per le mie ore e per lo staff', async () => {
    let finisci!: (r: Riepilogo) => void;
    vi.mocked(api.riepilogoMio).mockReturnValue(new Promise((ok) => { finisci = ok; }));
    render(Ore);
    const carico = screen.getByText('Carico…');
    expect(carico.closest('.stato-vuoto')).not.toBeNull();
    expect(carico.closest('.card')).not.toBeNull();
    finisci(riep([], []));
    await waitFor(() => expect(screen.queryByText('Carico…')).toBeNull());
    expect(screen.queryByText('Caricamento…')).toBeNull();

    vi.mocked(api.riepilogo).mockReturnValue(new Promise(() => {}));
    await entraNelloStaff();
    expect(await screen.findByText('Carico…')).toBeInTheDocument();
  });

  it('l\'errore nel caricare un gruppo sta nella card delle persone', async () => {
    vi.mocked(api.riepilogo).mockImplementation(async (_m, g) => {
      if (g) throw new ErroreApi(500, 'Non riesco a caricare il gruppo: riprova.');
      return riep([riga(1)]);
    });
    render(Ore);
    await entraNelloStaff();
    await fireEvent.change(await screen.findByRole('combobox', { name: 'Gruppo di staff' }), { target: { value: 'a' } });
    const avviso = await screen.findByTestId('messaggio');
    expect(avviso).toHaveTextContent('Non riesco a caricare il gruppo');
    expect(avviso.closest('.card.tabella')).not.toBeNull();
    // il gruppo non è arrivato: niente righe, riquadri né .zip di tutti
    expect(screen.queryByText('Persona 1')).toBeNull();
    expect(document.querySelector('.riep')).toBeNull();
    expect(screen.queryByRole('link', { name: /Scarica i fogli ore/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Scarica i fogli ore (.zip)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Altre azioni' })).toBeInTheDocument();
  });

  it('cambiando gruppo il messaggio del gruppo di prima sparisce', async () => {
    vi.mocked(api.riepilogo).mockImplementation(async (_m, g) => {
      if (g === 'a') throw new ErroreApi(500, 'Non riesco a caricare il gruppo: riprova.');
      return g ? riep([riga(1)]) : riep([riga(1), riga(2)]);
    });
    render(Ore);
    await entraNelloStaff();
    const tendina = await screen.findByRole('combobox', { name: 'Gruppo di staff' });
    await fireEvent.change(tendina, { target: { value: 'a' } });
    await screen.findByTestId('messaggio');
    await fireEvent.change(tendina, { target: { value: 'b' } });
    await waitFor(() => expect(screen.queryByTestId('messaggio')).toBeNull());
    await fireEvent.change(tendina, { target: { value: 'a' } });
    await screen.findByTestId('messaggio');
    await fireEvent.change(tendina, { target: { value: '' } });
    await waitFor(() => expect(screen.queryByTestId('messaggio')).toBeNull());
    expect(await screen.findByText('Persona 2')).toBeInTheDocument();
  });

  it('con un gruppo scelto e i suoi dati in arrivo c\'è «Carico…», non i dati di tutti', async () => {
    vi.mocked(api.riepilogo).mockImplementation((_m, g) => (g ? new Promise(() => {}) : Promise.resolve(riep([riga(1), riga(2)]))));
    render(Ore);
    await entraNelloStaff();
    await fireEvent.change(await screen.findByRole('combobox', { name: 'Gruppo di staff' }), { target: { value: 'a' } });
    expect(await screen.findByText('Carico…')).toBeInTheDocument();
    expect(screen.queryByText('Persona 2')).toBeNull();
    expect(document.querySelector('.riep')).toBeNull();
    expect(screen.queryByRole('link', { name: /Scarica i fogli ore/ })).toBeNull();
  });
});
