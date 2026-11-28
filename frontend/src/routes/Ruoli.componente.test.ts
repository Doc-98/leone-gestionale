import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EliminazioneRuolo, Me, PaginaRuoli } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Ruoli from './Ruoli.svelte';

type Chiamata = { metodo: string; url: string; corpo: any };
let chiamate: Chiamata[];
let pagina: PaginaRuoli;
let eliminazione: EliminazioneRuolo;
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const ruolo = (codice: string, nome: string, extra: Partial<PaginaRuoli['ruoli'][number]> = {}): PaginaRuoli['ruoli'][number] => ({
  codice, nome, descrizione: null, diSistema: false, modificabile: true, eliminabile: true, motivoBlocco: null, eliminazionePesante: false, permessi: [], persone: [], ...extra,
});
const persona = (n: string, c: string, a: string) => ({ assegnazioneId: `as-${a}`, accountId: a, personaId: `p-${a}`, nome: n, cognome: c, email: `${n}@esempio.test`, impiantoId: null, dal: '2020-01-01' });
const utente = (): Me => ({ accountId: 'a1', personaId: 'p1', email: 'io@esempio.test', nome: 'Anna', cognome: 'Prova', ruoli: [], permessi: ['RUOLI'], admin: false, deveCambiarePassword: false } as Me);

beforeEach(() => {
  chiamate = [];
  pagina = {
    permessi: [{ codice: 'RUOLI', gruppo: 'Sistema', nome: 'Ruoli e permessi', descrizione: 'Gestire i ruoli', potere: true }],
    ruoli: [
      ruolo('COORDINATORE', 'Coordinatore', { diSistema: true, eliminabile: false, persone: [persona('Giulia', 'Rossi', 'a2')] }),
      ruolo('SEGRETERIA', 'Segreteria'),
      ruolo('ISTRUTTORE', 'Istruttore senior', { eliminazionePesante: true, persone: [persona('Luca', 'Bianchi', 'a3'), persona('Elena', 'Verdi', 'a4')] }),
      ruolo('VUOTO', 'Ruolo vuoto'),
      ruolo('ADMIN', 'Admin', { diSistema: true, modificabile: false, eliminabile: false }),
    ],
    account: [{ accountId: 'a5', personaId: 'p-a5', nome: 'Marta', cognome: 'Neri', email: 'marta@esempio.test', attivo: true }],
    impianti: [{ id: 'i1', nome: 'Piscina' }],
  };
  eliminazione = { ruolo: 'Istruttore senior', pesante: true, bloccata: false, motivoBlocco: null, persone: 2, giaSostituto: 0, senzaRuoli: 2, assegnazioniPassate: 0,
    conseguenze: ['2 persone perdono il ruolo «Istruttore senior»'] };
  sessione.utente = utente();
  sessione.pronto = true;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (m === 'GET' && url === '/api/ruoli') return json(200, pagina);
    if (m === 'GET' && url.startsWith('/api/ruoli/ISTRUTTORE/eliminazione'))
      return json(200, url.includes('sostituto=SEGRETERIA') ? { ...eliminazione, conseguenze: ['2 persone passano a «Segreteria»'], senzaRuoli: 0 } : eliminazione);
    if (m === 'GET' && url === '/api/me') return json(200, utente());
    return json(204);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
});

const apri = async (nome: string) => {
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(nome) }));
};

describe('Ruoli', () => {
  it('niente .mini-btn né .x-btn', async () => {
    render(Ruoli);
    await screen.findByText('Segreteria');
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
  });

  it('«Aggiungi una persona…» apre il foglio e chiama POST …/assegnazioni', async () => {
    render(Ruoli);
    await apri('Segreteria');
    await userEvent.click(await screen.findByRole('button', { name: /Aggiungi una persona…/ }));
    const foglio = await screen.findByRole('dialog', { name: 'Dai il ruolo «Segreteria»' });
    await userEvent.selectOptions(within(foglio).getByRole('combobox', { name: 'Persona' }), 'a5');
    await userEvent.click(within(foglio).getByRole('button', { name: 'Dai il ruolo' }));
    await waitFor(() => expect(chiamate.find((c) => c.metodo === 'POST' && c.url === '/api/ruoli/SEGRETERIA/assegnazioni')?.corpo).toEqual({ accountId: 'a5', impiantoId: null }));
  });

  it('«Rimuovi?» a due tocchi chiama DELETE /api/assegnazioni/{id}', async () => {
    render(Ruoli);
    await screen.findByText('Giulia', { exact: false });
    await userEvent.click(await screen.findByRole('button', { name: 'Rimuovi «Coordinatore» a Giulia Rossi' }));
    expect(chiamate.some((c) => c.url.startsWith('/api/assegnazioni'))).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: /Rimuovi\?/ }));
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'DELETE' && c.url === '/api/assegnazioni/as-a2')).toBe(true));
  });

  it('ruolo senza persone: «Elimina?» e DELETE semplice', async () => {
    render(Ruoli);
    await apri('Ruolo vuoto');
    await userEvent.click(await screen.findByRole('button', { name: 'Elimina il ruolo «Ruolo vuoto»' }));
    await userEvent.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'DELETE' && c.url === '/api/ruoli/VUOTO')).toBe(true));
  });

  it('ruolo con persone: finestra con «Al suo posto»; il cambio rilegge le conseguenze; una sola DELETE con pesante e nessuna POST', async () => {
    render(Ruoli);
    await apri('Istruttore senior');
    await userEvent.click(await screen.findByRole('button', { name: 'Elimina il ruolo «Istruttore senior»…' }));
    const finestra = await screen.findByRole('alertdialog');
    expect(within(finestra).getByText('2 persone perdono il ruolo «Istruttore senior»')).toBeTruthy();
    const scelta = within(finestra).getByRole('combobox', { name: /ruolo da dare al posto di «Istruttore senior»/ });
    expect([...(scelta as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Nessun ruolo', 'Coordinatore', 'Segreteria', 'Ruolo vuoto']);
    await userEvent.selectOptions(scelta, 'SEGRETERIA');
    expect(await within(finestra).findByText('2 persone passano a «Segreteria»')).toBeTruthy();
    expect(chiamate.some((c) => c.url === '/api/ruoli/ISTRUTTORE/eliminazione?sostituto=SEGRETERIA')).toBe(true);
    const conferma = within(finestra).getByRole('button', { name: /Elimina il ruolo/ });
    await waitFor(() => expect((conferma as HTMLButtonElement).disabled).toBe(false), { timeout: 7000 });
    await userEvent.click(conferma);
    await waitFor(() => expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(1));
    expect(chiamate.find((c) => c.metodo === 'DELETE')!.url).toBe('/api/ruoli/ISTRUTTORE?sostituto=SEGRETERIA&pesante=true');
    expect(chiamate.some((c) => c.metodo === 'POST')).toBe(false);
  }, 15000);

  it('eliminazione bloccata: messaggio nella finestra e pulsante spento', async () => {
    eliminazione = { ...eliminazione, bloccata: true, motivoBlocco: 'Non si può eliminare così: è il ruolo che ti fa gestire i ruoli.\nScegli al suo posto un altro ruolo.' };
    render(Ruoli);
    await apri('Istruttore senior');
    await userEvent.click(await screen.findByRole('button', { name: 'Elimina il ruolo «Istruttore senior»…' }));
    const finestra = await screen.findByRole('alertdialog');
    expect(within(finestra).getByText(/è il ruolo che ti fa gestire i ruoli/)).toBeTruthy();
    expect((within(finestra).getByRole('button', { name: /Elimina il ruolo/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
