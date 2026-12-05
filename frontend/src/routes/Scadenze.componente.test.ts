import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me, type Scadenze as DatiScadenze } from '../lib/api';
import { ambiente } from '../lib/ambiente.svelte';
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
  ambiente.societa = '';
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

describe('Scadenze – scarica l\'elenco (ADR 0034)', () => {
  const voce = {
    tipo: 'CERTIFICATO', personaId: 'p-anna', nome: 'Anna', cognome: 'Prova', eta: 30, descrizione: 'Certificato "medico" scaduto', corso: null, stagione: null,
    scadenza: '2026-11-10', giorni: -8, riferimento: 'c1', email: null, ultimoPromemoria: null, importo: null,
  };

  it('senza scadenze il pulsante resta nella barra, spento', async () => {
    render(Scadenze);
    await waitFor(() => expect(chiesti).toEqual([30]));
    expect(screen.getByRole('button', { name: "Scarica l'elenco (.csv)" })).toBeDisabled();
  });

  it('scarica «<prefisso>-scadenze-<oggi>.csv» con BOM, «;» e virgolette', async () => {
    ambiente.societa = 'Leone XIII Sport';
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, certificati: [voce as never] });
    const creato = vi.fn(() => 'blob:prova');
    Object.assign(URL, { createObjectURL: creato, revokeObjectURL: vi.fn() });
    const nomi: (string | null)[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nomi.push(this.getAttribute('download')); });
    render(Scadenze);
    const pulsante = await screen.findByRole('button', { name: "Scarica l'elenco (.csv)" });
    await waitFor(() => expect(pulsante).toBeEnabled());
    await fireEvent.click(pulsante);
    expect(nomi).toEqual(['leone-scadenze-2026-11-18.csv']);
    const byte = new Uint8Array(await (creato.mock.calls[0] as unknown as [Blob])[0].arrayBuffer());
    expect([...byte.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const testo = new TextDecoder().decode(byte.slice(3));
    expect(testo).toBe('"Cognome";"Nome";"Età";"Cosa";"Scadenza";"Email";"Ultimo promemoria"\r\n"Prova";"Anna";"30";"Certificato ""medico"" scaduto";"10/11/2026";"";""');
  });
});
