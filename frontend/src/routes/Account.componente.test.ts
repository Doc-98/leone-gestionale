import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Account as Acc, Me, PaginaRuoli } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Account from './Account.svelte';

type Chiamata = { metodo: string; url: string; corpo: any };
let chiamate: Chiamata[];
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const acc = (id: string, nome: string, cognome: string, extra: Partial<Acc> = {}): Acc => ({
  id, personaId: `p-${id}`, nome, cognome, email: `${nome.toLowerCase()}@esempio.test`, attivo: true, deveCambiarePassword: false,
  ultimoAccesso: '2020-01-05T10:00:00Z', creatoIl: '2020-01-01T10:00:00Z', ruoli: [{ ruolo: 'COORDINATORE', impiantoId: 'i1' }], ...extra,
});
let account: Acc[];
const pagina: PaginaRuoli = {
  permessi: [],
  ruoli: [
    { codice: 'COORDINATORE', nome: 'Coordinatore', descrizione: null, diSistema: true, modificabile: true, eliminabile: false, motivoBlocco: null, eliminazionePesante: true, permessi: [],
      persone: [{ assegnazioneId: 'as1', accountId: 'a2', personaId: 'p-a2', nome: 'Giulia', cognome: 'Rossi', email: 'giulia@esempio.test', impiantoId: 'i1', dal: '2020-01-01' }] },
    { codice: 'STAFF', nome: 'Staff', descrizione: null, diSistema: true, modificabile: true, eliminabile: false, motivoBlocco: null, eliminazionePesante: false, permessi: [], persone: [] },
  ],
  account: [], impianti: [{ id: 'i1', nome: 'Piscina' }],
};
const utente = (permessi: string[]): Me => ({ accountId: 'a1', personaId: 'p1', email: 'io@esempio.test', nome: 'Anna', cognome: 'Prova', ruoli: [], permessi, admin: false, deveCambiarePassword: false } as Me);
const larga0 = schermo.larga;

beforeEach(() => {
  chiamate = [];
  account = [acc('a1', 'Anna', 'Prova'), acc('a2', 'Giulia', 'Rossi'), acc('a3', 'Luca', 'Bianchi', { attivo: false })];
  sessione.utente = utente(['ACCOUNT', 'RUOLI']);
  sessione.pronto = true;
  schermo.larga = true;
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (m === 'GET' && url === '/api/account') return json(200, account);
    if (m === 'GET' && url === '/api/ruoli') return json(200, pagina);
    if (m === 'POST' && url === '/api/account') return json(200, { password: 'Temp-1234', email: 'nuova@esempio.test' });
    if (m === 'POST' && url.endsWith('/password')) return json(200, { password: 'Altra-5678', email: 'giulia@esempio.test' });
    return json(204);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
  schermo.larga = larga0;
});

const pronta = () => screen.findByText('Rossi Giulia');

describe('Account – computer', () => {
  it('nella riga non ci sono più «chiave» e «spegni»: c\'è il menu «Altre azioni per …»', async () => {
    render(Account);
    await pronta();
    expect(screen.queryByRole('button', { name: /Reimposta la password di/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Disattiva l'account di/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Altre azioni per Giulia Rossi' })).toBeTruthy();
  });

  it('il menu ha le tre voci e «Disattiva?» a due tocchi; il proprio account non ha «Disattiva»', async () => {
    render(Account);
    await pronta();
    await userEvent.click(screen.getByRole('button', { name: 'Altre azioni per Giulia Rossi' }));
    expect(screen.getByRole('menuitem', { name: /Reimposta la password…/ })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /Copia l'email/ })).toBeTruthy();
    await userEvent.click(screen.getByRole('menuitem', { name: /Disattiva l'account/ }));
    expect(chiamate.some((c) => c.url.endsWith('/disattiva'))).toBe(false);
    await userEvent.click(screen.getByRole('menuitem', { name: /Disattiva\?/ }));
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'POST' && c.url === '/api/account/a2/disattiva')).toBe(true));
    cleanup();
    render(Account);
    await userEvent.click(await screen.findByRole('button', { name: 'Altre azioni per Anna Prova' }));
    expect(screen.queryByRole('menuitem', { name: /Disattiva/ })).toBeNull();
  });

  it('un account disattivato ha «Riattiva l\'account» senza conferma', async () => {
    render(Account);
    await pronta();
    await userEvent.click(screen.getByRole('switch', { name: 'Mostra i disattivati' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Altre azioni per Luca Bianchi' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Riattiva l'account/ }));
    await waitFor(() => expect(chiamate.some((c) => c.url === '/api/account/a3/riattiva')).toBe(true));
  });

  it('«Nuovo account…» apre il foglio e dopo la creazione mostra la password nel foglio, che si chiude con «L\'ho copiata»', async () => {
    const { rerender } = render(Account, { nuovo: 0 });
    await pronta();
    await rerender({ nuovo: 1 });
    const foglio = await screen.findByRole('dialog', { name: 'Nuovo account' });
    await userEvent.type(within(foglio).getByLabelText('Nome'), 'Elena');
    await userEvent.type(within(foglio).getByLabelText('Cognome'), 'Verdi');
    await userEvent.type(within(foglio).getByLabelText('Email'), 'nuova@esempio.test');
    await userEvent.click(within(foglio).getByRole('button', { name: /Aggiungi l'account/ }));
    expect(await within(foglio).findByText('Temp-1234')).toBeTruthy();
    expect(chiamate.find((c) => c.metodo === 'POST' && c.url === '/api/account')?.corpo).toMatchObject({ nome: 'Elena', cognome: 'Verdi', ruolo: 'STAFF' });
    await userEvent.click(within(foglio).getByRole('button', { name: "L'ho copiata" }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('«Reimposta la password…» apre il foglio con l\'avviso e poi la password temporanea', async () => {
    render(Account);
    await pronta();
    await userEvent.click(screen.getByRole('button', { name: 'Altre azioni per Giulia Rossi' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Reimposta la password…/ }));
    const foglio = await screen.findByRole('dialog', { name: 'Nuova password per Giulia Rossi' });
    expect(within(foglio).getByText('La password attuale smette subito di funzionare')).toBeTruthy();
    await userEvent.click(within(foglio).getByRole('button', { name: 'Reimposta la password' }));
    expect(await within(foglio).findByText('Altra-5678')).toBeTruthy();
  });
});

describe('Account – telefono e tablet', () => {
  it('elenco compatto con il riassunto; il tocco apre il dettaglio con ruoli e accesso, «Torna agli account» chiude', async () => {
    schermo.larga = false;
    render(Account);
    await userEvent.click(await screen.findByRole('button', { name: /Rossi Giulia/ }));
    expect(await screen.findByRole('button', { name: 'Torna agli account' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Ruoli' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Accesso' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rimuovi «Coordinatore · Piscina»' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Torna agli account' }));
    expect(await screen.findByLabelText('Cerca')).toBeTruthy();
  });

  it('nel dettaglio «Aggiungi un ruolo…» apre il foglio e dà il ruolo', async () => {
    schermo.larga = false;
    render(Account);
    await userEvent.click(await screen.findByRole('button', { name: /Rossi Giulia/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Aggiungi un ruolo…/ }));
    const foglio = await screen.findByRole('dialog', { name: 'Dai un ruolo a Giulia Rossi' });
    await userEvent.click(within(foglio).getByRole('button', { name: 'Dai il ruolo' }));
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'POST' && /^\/api\/ruoli\/[A-Z]+\/assegnazioni$/.test(c.url))).toBe(true));
  });
});
