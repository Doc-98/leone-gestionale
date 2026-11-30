import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me, type Scadenze as DatiScadenze } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Scadenze from './Scadenze.svelte';

/** La barra di pagina delle Scadenze: vista nella barra, «entro» un segmentato a tre voci che si impila. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI'], admin: false, deveCambiarePassword: false };
const vuote: DatiScadenze = { oggi: '2026-11-18', entro: 30, certificati: [], abbonamenti: [], tesseramento: [], pagamenti: [], postaConfigurata: true };

let chiesti: number[];
beforeEach(() => {
  chiesti = [];
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'scadenze').mockImplementation(async (entro: number) => {
    chiesti.push(entro);
    return { ...vuote, entro };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Scadenze – barra e «entro»', () => {
  it('«Entro quanti giorni» ha tre voci (7, 30, 60) e parte da 30', async () => {
    render(Scadenze);
    const gruppo = await screen.findByRole('group', { name: 'Entro quanti giorni' });
    const voci = within(gruppo).getAllByRole('button');
    expect(voci.map((b) => b.textContent)).toEqual(['7 giorni', '30 giorni', '60 giorni']);
    expect(within(gruppo).getByRole('button', { name: '30 giorni' })).toHaveAttribute('aria-pressed', 'true');
    expect(gruppo).toHaveClass('seg');
    expect(gruppo.style.getPropertyValue('--n')).toBe('3');
    await waitFor(() => expect(chiesti).toEqual([30]));
  });

  it('scegliere 60 chiede le scadenze a 60 giorni', async () => {
    render(Scadenze);
    const gruppo = await screen.findByRole('group', { name: 'Entro quanti giorni' });
    await fireEvent.click(within(gruppo).getByRole('button', { name: '60 giorni' }));
    await waitFor(() => expect(chiesti.at(-1)).toBe(60));
    expect(within(gruppo).getByRole('button', { name: '60 giorni' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('la vista sta nella barra di pagina e nella barra c\'è un solo segmentato', async () => {
    render(Scadenze);
    expect(screen.getByRole('heading', { level: 1, name: 'Scadenze' })).toBeInTheDocument();
    const vista = screen.getByRole('group', { name: 'Come mostrare le scadenze' });
    expect(vista.closest('header')).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Entro quanti giorni' }).closest('header')).toBeNull();
    await fireEvent.click(within(vista).getByRole('button', { name: 'Calendario' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Entro quanti giorni' })).toBeNull());
  });
});

describe('Scadenze – caselle', () => {
  it('la casella di ogni riga sta dentro una label (area di tocco da 44px)', async () => {
    const voce = {
      tipo: 'CERTIFICATO', personaId: 'p-anna', nome: 'Anna', cognome: 'Prova', eta: 30, descrizione: 'Certificato scaduto', corso: null, stagione: null,
      scadenza: '2026-11-10', giorni: -8, riferimento: 'c1', email: null, ultimoPromemoria: null, importo: null,
    };
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, certificati: [voce as never] });
    render(Scadenze);
    const casella = await screen.findByRole('checkbox', { name: 'Scegli Anna Prova' });
    const label = casella.closest('label');
    expect(label).toHaveClass('casella');
    expect(label?.querySelector('.quadro')).not.toBeNull();
  });
});
