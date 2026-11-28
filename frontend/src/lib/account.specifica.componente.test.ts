import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Account from '../routes/Account.svelte';
import type { Account as AccountDto, Me, PaginaRuoli } from './api';
import { schermo } from './schermo.svelte';
import { sessione } from './sessione.svelte';

/**
 * Specifica (brief coerenza blocco 7, lotto 5, «Account», D7 e D9): la pagina routes/Account.svelte.
 * Gli account non si eliminano: si disattivano. Il server è un `fetch` finto che segue il contratto:
 *   GET /api/account; GET /api/ruoli (con il permesso RUOLI); POST /api/account -> {accountId, email, password}
 *   POST /api/account/{id}/password -> stesso corpo; POST /api/account/{id}/disattiva|riattiva
 *   POST /api/ruoli/{codice}/assegnazioni; DELETE /api/assegnazioni/{id}
 *
 * IPOTESI (dal brief): foglio «Nuovo account» con «Nome», «Cognome», «Email», «Ruolo», «Dove», pulsanti «Annulla» e
 * «Aggiungi l'account»; riquadro della password con `role="status"`, «Copia la password», «L'ho copiata»; menu di riga
 * con pulsante «Altre azioni per Nome Cognome» e voci «Reimposta la password…», «Copia l'email», «Disattiva l'account»
 * (due tocchi: «Disattiva?») / «Riattiva l'account»; foglio «Nuova password per Nome Cognome» con «Reimposta la password»;
 * interruttore «Mostra i disattivati» (`.switch.tap44`); sotto i 1024 px elenco compatto con ricerca e dettaglio
 * («Torna agli account», sezioni «Ruoli» e «Accesso», «Aggiungi un ruolo…», foglio «Dai un ruolo a Nome Cognome»).
 * Il layout stretto si decide con `schermo.larga` e `window.innerWidth` (nei test si impostano insieme).
 * Giorno fermo: venerdì 27/11/2026 21:30 a Roma.
 */
type Chiamata = { metodo: string; url: string; corpo: any };
let chiamate: Chiamata[];
let account: AccountDto[];
let ruoli: PaginaRuoli;
let forzate: Record<string, { status: number; corpo?: unknown }>;
let permessi: Me['permessi'];

const ADESSO = new Date('2026-11-27T20:30:00Z');
const acc = (id: string, nome: string, cognome: string, extra: Partial<AccountDto> = {}): AccountDto => ({
  id, personaId: `p-${id}`, nome, cognome, email: `${nome.toLowerCase()}.${cognome.toLowerCase()}@example.test`, attivo: true,
  deveCambiarePassword: false, ultimoAccesso: '2026-11-27T19:07:00Z', creatoIl: '2026-09-01T08:00:00Z', ruoli: [], ...extra,
});

function dati() {
  account = [
    acc('a-me', 'Anna', 'Bianchi', { ruoli: [{ ruolo: 'ADMIN', impiantoId: null }] }),
    acc('a1', 'Giulia', 'Rossi', { ruoli: [{ ruolo: 'COORDINATORE', impiantoId: 'i1' }], ultimoAccesso: '2026-11-26T17:05:00Z' }),
    acc('a2', 'Luca', 'Verdi', { deveCambiarePassword: true, ultimoAccesso: null }),
    acc('a3', 'Elena', 'Neri', { attivo: false, ruoli: [{ ruolo: 'STAFF', impiantoId: null }] }),
  ];
  const r = (codice: string, nome: string, persone: unknown[] = []) => ({ codice, nome, descrizione: null, diSistema: false, modificabile: true, permessi: [], persone });
  ruoli = {
    permessi: [],
    ruoli: [
      r('ADMIN', 'Admin'),
      r('COORDINATORE', 'Coordinatore', [{ assegnazioneId: 'as1', accountId: 'a1', personaId: 'p-a1', nome: 'Giulia', cognome: 'Rossi', email: 'giulia.rossi@example.test', impiantoId: 'i1', dal: '2026-09-01' }]),
      r('STAFF', 'Staff'),
    ],
    account: [],
    impianti: [{ id: 'i1', nome: 'Piscina' }, { id: 'i2', nome: 'Palestra' }],
  } as unknown as PaginaRuoli;
}

const utente = (): Me => ({ accountId: 'a-me', personaId: 'p-a-me', email: 'anna.bianchi@example.test', nome: 'Anna', cognome: 'Bianchi', ruoli: [], permessi, admin: true, deveCambiarePassword: false });
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

function larghezza(px: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: px });
  schermo.larga = px >= 1024;
}
const innerWidth0 = window.innerWidth;
const larga0 = schermo.larga;

beforeEach(() => {
  chiamate = [];
  forzate = {};
  permessi = ['ACCOUNT', 'RUOLI'];
  dati();
  larghezza(1280);
  sessione.utente = utente();
  sessione.pronto = true;

  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url, corpo });
    const f = forzate[`${m} ${url}`];
    if (f) return json(f.status, f.corpo);
    if (m === 'GET' && url === '/api/account') return json(200, account);
    if (m === 'GET' && url === '/api/ruoli') return json(200, ruoli);
    if (m === 'GET' && url === '/api/me') return json(200, utente());
    if (m === 'GET') return json(200, []);
    if (m === 'POST' && url === '/api/account') {
      account = [...account, acc('a-nuovo', corpo.nome, corpo.cognome, { email: corpo.email, deveCambiarePassword: true, ultimoAccesso: null })];
      return json(201, { accountId: 'a-nuovo', email: corpo.email, password: 'Temp-Prova-482' });
    }
    const pw = url.match(/^\/api\/account\/([^/]+)\/password$/)?.[1];
    if (pw && m === 'POST') return json(200, { accountId: pw, email: account.find((a) => a.id === pw)?.email, password: 'Nuova-Temp-913' });
    const dis = url.match(/^\/api\/account\/([^/]+)\/(disattiva|riattiva)$/);
    if (dis && m === 'POST') {
      account = account.map((a) => (a.id === dis[1] ? { ...a, attivo: dis[2] === 'riattiva' } : a));
      return json(204);
    }
    if (m === 'POST' && /^\/api\/ruoli\/[^/]+\/assegnazioni$/.test(url)) return json(201, { id: 'as-nuova' });
    if (m === 'DELETE' && /^\/api\/assegnazioni\//.test(url)) return json(204);
    return json(200, {});
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessione.utente = null;
  location.hash = '';
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: innerWidth0 });
  schermo.larga = larga0;
});

const chiamateA = (metodo: string, url: string) => chiamate.filter((c) => c.metodo === metodo && c.url === url);
const scritture = () => chiamate.filter((c) => c.metodo !== 'GET');
const attendi = () => screen.findByText(/Rossi|Giulia/);
const menu = async (user: ReturnType<typeof userEvent.setup>, nome: string) => {
  await user.click(await screen.findByRole('button', { name: `Altre azioni per ${nome}` }));
  return screen.findByRole('menu');
};
const voci = () => screen.queryAllByRole('menuitem').map((v) => v.textContent?.trim());

describe('Account – «Nuovo account…» apre un foglio', () => {
  it('la prop `nuovo` che cresce apre il foglio «Nuovo account» con i campi e i pulsanti', async () => {
    const { rerender } = render(Account, { nuovo: 0 });
    await attendi();
    expect(screen.queryByRole('dialog')).toBeNull();
    await rerender({ nuovo: 1 });
    const f = await screen.findByRole('dialog', { name: 'Nuovo account' });
    for (const c of ['Nome', 'Cognome', 'Email', 'Ruolo', 'Dove']) expect(within(f).getByLabelText(new RegExp(`^${c}`))).toBeTruthy();
    expect(within(f).getByText(/Si crea con una password temporanea\./)).toBeTruthy();
    expect(within(f).getByRole('button', { name: 'Annulla' })).toBeTruthy();
    expect(within(f).getByRole('button', { name: "Aggiungi l'account" })).toBeDisabled();
    expect(scritture()).toHaveLength(0);
    // non c'è più il modulo nella card
    expect(document.querySelector('form.modulo')).toBeNull();
  });

  it('senza il permesso RUOLI non ci sono «Ruolo» né «Dove»', async () => {
    permessi = ['ACCOUNT'];
    sessione.utente = utente();
    const { rerender } = render(Account, { nuovo: 0 });
    await attendi();
    await rerender({ nuovo: 1 });
    const f = await screen.findByRole('dialog', { name: 'Nuovo account' });
    expect(within(f).queryByLabelText(/^Ruolo/)).toBeNull();
    expect(within(f).queryByLabelText(/^Dove/)).toBeNull();
    expect(within(f).getByLabelText(/^Nome/)).toBeTruthy();
  });

  it('«Annulla» chiude il foglio senza scrivere', async () => {
    const user = userEvent.setup();
    const { rerender } = render(Account, { nuovo: 0 });
    await attendi();
    await rerender({ nuovo: 1 });
    const f = await screen.findByRole('dialog', { name: 'Nuovo account' });
    await user.click(within(f).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(scritture()).toHaveLength(0);
  });

  it('«Aggiungi l\'account»: POST /api/account, poi nel foglio la password temporanea con «Copia la password» e «L\'ho copiata»', async () => {
    const user = userEvent.setup();
    const { rerender } = render(Account, { nuovo: 0 });
    await attendi();
    await rerender({ nuovo: 1 });
    const f = await screen.findByRole('dialog', { name: 'Nuovo account' });
    await user.type(within(f).getByLabelText(/^Nome/), 'Mario');
    await user.type(within(f).getByLabelText(/^Cognome/), 'Prova');
    await user.type(within(f).getByLabelText(/^Email/), 'mario.prova@example.test');
    const ruolo = within(f).getByLabelText(/^Ruolo/);
    await user.selectOptions(ruolo, within(ruolo).getByRole('option', { name: 'Coordinatore' }));
    const dove = within(f).getByLabelText(/^Dove/);
    await user.selectOptions(dove, within(dove).getByRole('option', { name: /Piscina/ }));
    const aggiungi = within(f).getByRole('button', { name: "Aggiungi l'account" });
    await waitFor(() => expect(aggiungi).toBeEnabled());
    await user.click(aggiungi);
    await waitFor(() => expect(chiamateA('POST', '/api/account')).toHaveLength(1));
    expect(chiamateA('POST', '/api/account')[0].corpo).toMatchObject({ nome: 'Mario', cognome: 'Prova', email: 'mario.prova@example.test', ruolo: 'COORDINATORE', impiantoId: 'i1' });

    // il foglio resta aperto e mostra in cima il riquadro della password
    // più regioni `status` nel foglio (anche quella dei fumetti «i»): il riquadro è quello che porta la password
    const stato = await waitFor(() => {
      const r = within(f).getAllByRole('status').find((e) => e.textContent?.includes('Temp-Prova-482'));
      expect(r).toBeTruthy();
      return r as HTMLElement;
    });
    expect(within(stato).getByText('Temp-Prova-482')).toBeTruthy();
    expect(within(stato).getByText(/mario\.prova@example\.test/)).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Nuovo account' })).toBe(f);
    expect(within(f).getByRole('button', { name: 'Copia la password' })).toHaveClass('btn-sm');
    expect(within(f).getByRole('button', { name: "L'ho copiata" })).toHaveClass('btn-sm');

    await user.click(within(f).getByRole('button', { name: 'Copia la password' }));
    await waitFor(async () => expect(await navigator.clipboard.readText()).toBe('Temp-Prova-482'));

    await user.click(within(f).getByRole('button', { name: "L'ho copiata" }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText('Temp-Prova-482')).toBeNull();
  });

  it('i dati non validi (email senza @) non si inviano', async () => {
    const user = userEvent.setup();
    const { rerender } = render(Account, { nuovo: 0 });
    await attendi();
    await rerender({ nuovo: 1 });
    const f = await screen.findByRole('dialog', { name: 'Nuovo account' });
    await user.type(within(f).getByLabelText(/^Nome/), 'Mario');
    await user.type(within(f).getByLabelText(/^Cognome/), 'Prova');
    await user.type(within(f).getByLabelText(/^Email/), 'mario.prova');
    expect(within(f).getByRole('button', { name: "Aggiungi l'account" })).toBeDisabled();
  });
});

describe('Account – azioni di riga nel menu «⋯»', () => {
  it('sulla riga non ci sono più i pulsanti-icona «chiave» e «spegni»: tutto passa dal menu', async () => {
    render(Account, { nuovo: 0 });
    await attendi();
    expect(screen.queryByRole('button', { name: /^Reimposta la password/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Disattiva l'account/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Altre azioni per Giulia Rossi' })).toBeTruthy();
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
  });

  it('il menu di un account attivo: «Reimposta la password…», «Copia l\'email» e per ultima «Disattiva l\'account»', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await attendi();
    await menu(user, 'Giulia Rossi');
    expect(voci()).toEqual(['Reimposta la password…', "Copia l'email", "Disattiva l'account"]);
  });

  it('«Disattiva l\'account» a due tocchi («Disattiva?»): POST /api/account/{id}/disattiva', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await attendi();
    await menu(user, 'Giulia Rossi');
    await user.click(screen.getByRole('menuitem', { name: "Disattiva l'account" }));
    expect(chiamateA('POST', '/api/account/a1/disattiva')).toHaveLength(0);
    await user.click(screen.getByRole('menuitem', { name: /Disattiva\?/ }));
    await waitFor(() => expect(chiamateA('POST', '/api/account/a1/disattiva')).toHaveLength(1));
  });

  it('«Copia l\'email» copia l\'indirizzo negli appunti, senza chiamare il server', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await attendi();
    await menu(user, 'Giulia Rossi');
    await user.click(screen.getByRole('menuitem', { name: "Copia l'email" }));
    await waitFor(async () => expect(await navigator.clipboard.readText()).toBe('giulia.rossi@example.test'));
    expect(scritture()).toHaveLength(0);
  });

  it('«Reimposta la password…» apre il foglio «Nuova password per Giulia Rossi» e non reimposta ancora', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await attendi();
    await menu(user, 'Giulia Rossi');
    await user.click(screen.getByRole('menuitem', { name: 'Reimposta la password…' }));
    const f = await screen.findByRole('dialog', { name: 'Nuova password per Giulia Rossi' });
    expect(within(f).getByText('La password attuale smette subito di funzionare')).toBeTruthy();
    expect(within(f).getByRole('button', { name: 'Reimposta la password' })).toBeTruthy();
    expect(scritture()).toHaveLength(0);
  });

  it('«Reimposta la password» nel foglio: POST /password, poi la password temporanea nello stesso foglio; «L\'ho copiata» chiude', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await attendi();
    await menu(user, 'Giulia Rossi');
    await user.click(screen.getByRole('menuitem', { name: 'Reimposta la password…' }));
    const f = await screen.findByRole('dialog', { name: 'Nuova password per Giulia Rossi' });
    await user.click(within(f).getByRole('button', { name: 'Reimposta la password' }));
    await waitFor(() => expect(chiamateA('POST', '/api/account/a1/password')).toHaveLength(1));
    const stato = await waitFor(() => {
      const r = within(f).getAllByRole('status').find((e) => e.textContent?.includes('Nuova-Temp-913'));
      expect(r).toBeTruthy();
      return r as HTMLElement;
    });
    expect(within(stato).getByText('Nuova-Temp-913')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Nuova password per Giulia Rossi' })).toBe(f);
    await user.click(within(f).getByRole('button', { name: "L'ho copiata" }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('«Annulla» nel foglio della nuova password non reimposta niente', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await attendi();
    await menu(user, 'Giulia Rossi');
    await user.click(screen.getByRole('menuitem', { name: 'Reimposta la password…' }));
    const f = await screen.findByRole('dialog', { name: 'Nuova password per Giulia Rossi' });
    await user.click(within(f).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(scritture()).toHaveLength(0);
  });

  it('il proprio account non ha «Disattiva l\'account»', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await attendi();
    await menu(user, 'Anna Bianchi');
    expect(voci()).toEqual(['Reimposta la password…', "Copia l'email"]);
  });

  it('un account disattivato non si vede finché non si accende «Mostra i disattivati» (un interruttore .switch.tap44)', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await attendi();
    expect(screen.queryByText(/Neri/)).toBeNull();
    const sw = screen.getByRole('switch', { name: /Mostra i disattivati/ });
    expect(sw).toHaveClass('switch', 'tap44');
    expect(sw).toHaveAttribute('aria-checked', 'false');
    await user.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByText(/Neri/)).toBeTruthy();
  });

  it('un disattivato ha «Riattiva l\'account» al posto di «Disattiva», senza conferma', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await attendi();
    await user.click(screen.getByRole('switch', { name: /Mostra i disattivati/ }));
    await menu(user, 'Elena Neri');
    expect(voci()).toContain("Riattiva l'account");
    expect(voci().join('|')).not.toMatch(/Disattiva/);
    await user.click(screen.getByRole('menuitem', { name: "Riattiva l'account" }));
    await waitFor(() => expect(chiamateA('POST', '/api/account/a3/riattiva')).toHaveLength(1));
  });

  it('la ricerca filtra per nome; nessun risultato: lo stato vuoto', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await attendi();
    await user.type(screen.getByRole('searchbox'), 'verdi');
    await waitFor(() => expect(screen.queryByText(/Rossi/)).toBeNull());
    expect(screen.getByText(/Verdi/)).toBeTruthy();
    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'zzzz');
    expect(await screen.findByText(/Nessun account/)).toBeTruthy();
  });
});

describe('Account – computer: elenco con tutte le colonne', () => {
  it('ogni riga mostra nome, email, ruolo come tag e stato', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ADESSO);
    render(Account, { nuovo: 0 });
    await attendi();
    expect(screen.getByText(/Giulia/)).toBeTruthy();
    expect(screen.getByText('giulia.rossi@example.test')).toBeTruthy();
    expect(screen.getAllByText(/Coordinatore/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/primo accesso/i)).toBeTruthy(); // Luca
    // sul computer non c'è il pulsante «Torna agli account»
    expect(screen.queryByRole('button', { name: 'Torna agli account' })).toBeNull();
  });
});

describe('Account – telefono e tablet (sotto i 1024 px): elenco compatto e dettaglio', () => {
  beforeEach(() => {
    larghezza(600);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ADESSO);
  });

  it('elenco compatto: «Cognome Nome», «(tu)» sul proprio, sotto una riga con ruolo, impianto e ultimo accesso', async () => {
    render(Account, { nuovo: 0 });
    await screen.findByText(/Rossi Giulia/);
    expect(screen.getByText(/Bianchi Anna/).textContent).toMatch(/\(tu\)/);
    expect(screen.getByText('Coordinatore · Piscina · ieri 18:05')).toBeTruthy();
    expect(screen.getByText('Nessun ruolo · primo accesso da fare')).toBeTruthy();
    // la ricerca in cima
    expect(screen.getByRole('searchbox')).toBeTruthy();
    // niente colonne dei computer: nessun menu «Altre azioni» sulle righe dell'elenco
    expect(screen.queryByRole('button', { name: 'Altre azioni per Giulia Rossi' })).toBeNull();
  });

  it('i disattivati con l\'interruttore: riga con la pillola «disattivato»', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await screen.findByText(/Rossi Giulia/);
    expect(screen.queryByText(/Neri Elena/)).toBeNull();
    await user.click(screen.getByRole('switch', { name: /Mostra i disattivati/ }));
    const riga = (await screen.findByText(/Neri Elena/)).closest('li, button, a, div')!;
    expect(within(riga.parentElement as HTMLElement).getAllByText(/disattivato/i).length).toBeGreaterThanOrEqual(1);
  });

  it('il tocco su una riga apre il dettaglio: indietro, nome, email, menu «⋯», sezioni «Ruoli» e «Accesso»', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await user.click(await screen.findByText(/Rossi Giulia/));
    expect(await screen.findByRole('button', { name: 'Torna agli account' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Giulia Rossi' })).toBeTruthy();
    expect(screen.getAllByText('giulia.rossi@example.test').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: 'Altre azioni per Giulia Rossi' })).toBeTruthy();
    expect(screen.getByText('Ruoli')).toBeTruthy();
    expect(screen.getByText('Coordinatore · Piscina')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Aggiungi un ruolo/ })).toBeTruthy();
    expect(screen.getByText('Accesso')).toBeTruthy();
    expect(screen.getByText('Ultimo accesso 26/11/2026 · 18:05')).toBeTruthy();
    expect(screen.getByText('Email')).toBeTruthy();
    // l'elenco non è più visibile
    expect(screen.queryByText(/Verdi Luca/)).toBeNull();
  });

  it('«Torna agli account» riporta all\'elenco', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await user.click(await screen.findByText(/Rossi Giulia/));
    await user.click(await screen.findByRole('button', { name: 'Torna agli account' }));
    expect(await screen.findByText(/Verdi Luca/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Torna agli account' })).toBeNull();
  });

  it('il menu del dettaglio ha le stesse voci (anche sul telefono, in un foglio)', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await user.click(await screen.findByText(/Rossi Giulia/));
    await menu(user, 'Giulia Rossi');
    expect(voci()).toEqual(['Reimposta la password…', "Copia l'email", "Disattiva l'account"]);
  });

  it('«Aggiungi un ruolo…» apre il foglio «Dai un ruolo a Giulia Rossi» con «Ruolo» e «Dove»; POST sull\'assegnazione', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await user.click(await screen.findByText(/Rossi Giulia/));
    await user.click(await screen.findByRole('button', { name: /Aggiungi un ruolo/ }));
    const f = await screen.findByRole('dialog', { name: 'Dai un ruolo a Giulia Rossi' });
    const ruolo = within(f).getByLabelText(/^Ruolo/);
    expect(within(f).getByLabelText(/^Dove/)).toBeTruthy();
    await user.selectOptions(ruolo, within(ruolo).getByRole('option', { name: 'Staff' }));
    await user.click(within(f).getByRole('button', { name: /^Dai il ruolo/ }));
    await waitFor(() => expect(chiamateA('POST', '/api/ruoli/STAFF/assegnazioni')).toHaveLength(1));
    expect(chiamateA('POST', '/api/ruoli/STAFF/assegnazioni')[0].corpo).toMatchObject({ accountId: 'a1' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('un ruolo si toglie dal dettaglio con il cestino a due tocchi «Rimuovi?»: DELETE /api/assegnazioni/{id}', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await user.click(await screen.findByText(/Rossi Giulia/));
    await screen.findByText('Coordinatore · Piscina');
    const cestino = screen.getAllByRole('button', { name: /Rimuovi/ }).find((b) => /Coordinatore/.test(b.getAttribute('aria-label') ?? '') || true)!;
    await user.click(cestino);
    expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /Rimuovi\?/ }));
    await waitFor(() => expect(chiamateA('DELETE', '/api/assegnazioni/as1')).toHaveLength(1));
  });

  it('senza il permesso RUOLI i ruoli sono solo testo: niente «Aggiungi un ruolo…» né cestino', async () => {
    permessi = ['ACCOUNT'];
    sessione.utente = utente();
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await user.click(await screen.findByText(/Rossi Giulia/));
    await screen.findByRole('button', { name: 'Torna agli account' });
    expect(screen.queryByRole('button', { name: /Aggiungi un ruolo/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Rimuovi/ })).toBeNull();
    expect(chiamate.some((c) => c.url === '/api/ruoli')).toBe(false);
  });

  it('nessun .mini-btn né .x-btn', async () => {
    const user = userEvent.setup();
    render(Account, { nuovo: 0 });
    await user.click(await screen.findByText(/Rossi Giulia/));
    await screen.findByRole('button', { name: 'Torna agli account' });
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
  });
});
