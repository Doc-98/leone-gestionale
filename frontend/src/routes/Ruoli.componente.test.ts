import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me, PaginaRuoli } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Ruoli from './Ruoli.svelte';

type Chiamata = { metodo: string; url: string; corpo: any };
let chiamate: Chiamata[];
let pagina: PaginaRuoli;
let forzate: Record<string, { status: number; corpo?: unknown }>;
let bloccata: boolean;

const persona = (assegnazioneId: string, accountId: string, nome: string, cognome: string, impiantoId: string | null = null) =>
  ({ assegnazioneId, accountId, personaId: `p-${accountId}`, nome, cognome, email: `${nome.toLowerCase()}.${cognome.toLowerCase()}@example.test`, impiantoId, dal: '2026-09-01' });
const ruolo = (codice: string, nome: string, extra: Partial<PaginaRuoli['ruoli'][number]> = {}): PaginaRuoli['ruoli'][number] => ({
  codice, nome, descrizione: null, diSistema: false, modificabile: true, permessi: ['CLIENTI'], persone: [],
  eliminabile: true, motivoBlocco: null, eliminazionePesante: false, ...extra,
});

function dati() {
  pagina = {
    permessi: [
      { codice: 'CLIENTI', gruppo: 'Clienti e accessi', nome: 'Clienti', descrizione: 'Vedere e modificare i clienti', potere: false },
      { codice: 'RUOLI', gruppo: 'Clienti e accessi', nome: 'Ruoli e permessi', descrizione: 'Creare ruoli e cambiarne i permessi', potere: true },
    ],
    ruoli: [
      ruolo('ADMIN', 'Admin', { diSistema: true, modificabile: false, permessi: ['CLIENTI', 'RUOLI'], persone: [persona('as0', 'a-me', 'Anna', 'Bianchi')], eliminabile: false,
        motivoBlocco: 'Non si può eliminare: «Admin» è un ruolo predefinito.\nPuoi cambiargli nome e permessi.' }),
      ruolo('SEGRETERIA', 'Segreteria', { persone: [persona('as1', 'a1', 'Giulia', 'Rossi')], eliminazionePesante: true }),
      ruolo('ISTRUTTORE_SENIOR', 'Istruttore senior', { persone: [persona('as2', 'a2', 'Luca', 'Verdi', 'i1'), persona('as3', 'a3', 'Marta', 'Neri')], eliminazionePesante: true }),
      ruolo('VUOTO', 'Ruolo vuoto'),
    ],
    account: [
      { accountId: 'a-me', personaId: 'p-a-me', nome: 'Anna', cognome: 'Bianchi', email: 'anna.bianchi@example.test', attivo: true },
      { accountId: 'a1', personaId: 'p-a1', nome: 'Giulia', cognome: 'Rossi', email: 'giulia.rossi@example.test', attivo: true },
      { accountId: 'a2', personaId: 'p-a2', nome: 'Luca', cognome: 'Verdi', email: 'luca.verdi@example.test', attivo: true },
      { accountId: 'a3', personaId: 'p-a3', nome: 'Marta', cognome: 'Neri', email: 'marta.neri@example.test', attivo: true },
      { accountId: 'a4', personaId: 'p-a4', nome: 'Paolo', cognome: 'Gialli', email: 'paolo.gialli@example.test', attivo: true },
      { accountId: 'a5', personaId: 'p-a5', nome: 'Elena', cognome: 'Blu', email: 'elena.blu@example.test', attivo: false },
    ],
    impianti: [{ id: 'i1', nome: 'Piscina' }, { id: 'i2', nome: 'Palestra' }],
  };
}

const utente = (): Me => ({ accountId: 'a-me', personaId: 'p-a-me', email: 'anna.bianchi@example.test', nome: 'Anna', cognome: 'Bianchi', ruoli: [], permessi: ['RUOLI', 'ACCOUNT'], admin: true, deveCambiarePassword: false });
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

function eliminazione(codice: string, sostituto: string | null) {
  if (codice !== 'ISTRUTTORE_SENIOR') return { ruolo: pagina.ruoli.find((r) => r.codice === codice)?.nome, pesante: false, bloccata: false, motivoBlocco: null, persone: 0, giaSostituto: 0, senzaRuoli: 0, assegnazioniPassate: 0, conseguenze: [] };
  if (bloccata) {
    return { ruolo: 'Istruttore senior', pesante: true, bloccata: true, motivoBlocco: 'Non si può eliminare così: è il ruolo che ti fa gestire i ruoli.\nScegli al suo posto un ruolo con «Ruoli e permessi», o fatti dare prima un altro ruolo.',
      persone: 12, giaSostituto: 0, senzaRuoli: 0, assegnazioniPassate: 0, conseguenze: ['12 persone perdono il ruolo «Istruttore senior»'] };
  }
  return sostituto
    ? { ruolo: 'Istruttore senior', pesante: true, bloccata: false, motivoBlocco: null, persone: 12, giaSostituto: 3, senzaRuoli: 0, assegnazioniPassate: 30,
        conseguenze: ['9 persone passano a «Segreteria»', '3 persone hanno già «Segreteria»: tengono quello', '30 assegnazioni passate restano nello storico con il nome «Istruttore senior»'] }
    : { ruolo: 'Istruttore senior', pesante: true, bloccata: false, motivoBlocco: null, persone: 12, giaSostituto: 0, senzaRuoli: 2, assegnazioniPassate: 30,
        conseguenze: ['12 persone perdono il ruolo «Istruttore senior»', '2 persone restano senza nessun ruolo: non vedono più il gestionale', '30 assegnazioni passate restano nello storico con il nome «Istruttore senior»'] };
}

const larga0 = schermo.larga;
beforeEach(() => {
  chiamate = [];
  forzate = {};
  bloccata = false;
  dati();
  sessione.utente = utente();
  sessione.pronto = true;
  schermo.larga = true;

  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url, corpo });
    const f = forzate[`${m} ${url}`];
    if (f) return json(f.status, f.corpo);
    const u = new URL(url, 'http://prova.test');

    if (m === 'GET' && u.pathname === '/api/ruoli') return json(200, pagina);
    if (m === 'GET' && u.pathname === '/api/me') return json(200, utente());
    const el = u.pathname.match(/^\/api\/ruoli\/([^/]+)\/eliminazione$/)?.[1];
    if (el && m === 'GET') return json(200, eliminazione(el, u.searchParams.get('sostituto')));
    if (m === 'GET') return json(200, []);

    const ass = u.pathname.match(/^\/api\/ruoli\/([^/]+)\/assegnazioni$/)?.[1];
    if (ass && m === 'POST') {
      const r = pagina.ruoli.find((x) => x.codice === ass)!;
      const a = pagina.account.find((x) => x.accountId === corpo.accountId)!;
      r.persone.push(persona('as-nuova', a.accountId, a.nome, a.cognome, corpo.impiantoId ?? null));
      return json(201, { id: 'as-nuova' });
    }
    const togli = u.pathname.match(/^\/api\/assegnazioni\/([^/]+)$/)?.[1];
    if (togli && m === 'DELETE') {
      for (const r of pagina.ruoli) r.persone = r.persone.filter((p) => p.assegnazioneId !== togli);
      return json(204);
    }
    const del = u.pathname.match(/^\/api\/ruoli\/([^/]+)$/)?.[1];
    if (del && m === 'DELETE') {
      pagina.ruoli = pagina.ruoli.filter((r) => r.codice !== del);
      return json(204);
    }
    return json(200, {});
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
  location.hash = '';
  schermo.larga = larga0;
});

const chiamateA = (metodo: string, prefisso: string) => chiamate.filter((c) => c.metodo === metodo && c.url.split('?')[0] === prefisso);
const scritture = () => chiamate.filter((c) => c.metodo !== 'GET');
const parametri = (url: string) => Object.fromEntries(new URL(url, 'http://prova.test').searchParams.entries());
const apriRuolo = async (user: ReturnType<typeof userEvent.setup>, nome: string) => {
  await screen.findByRole('button', { name: new RegExp(`^${nome}`) });
  await user.click(screen.getByRole('button', { name: new RegExp(`^${nome}`) }));
  await waitFor(() => expect(screen.getByRole('heading', { name: nome })).toBeTruthy());
};
const opzioni = (sel: HTMLElement) => within(sel).getAllByRole('option').map((o) => o.textContent ?? '');
const èGrassetto = (el: HTMLElement) => !!el.closest('strong, b') || Number(getComputedStyle(el).fontWeight) >= 600 || ['bold', 'bolder'].includes(getComputedStyle(el).fontWeight);

describe('Ruoli – pulsanti, confronto e fumetti', () => {
  it('nessun .mini-btn/.x-btn, «Confronta i ruoli» è btn-sm e alterna con «Chiudi il confronto», «Dai il ruolo» è nel foglio, descrizioni nei fumetti', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await apriRuolo(user, 'Segreteria');
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dai il ruolo' })).toBeNull();
    expect(screen.getByRole('button', { name: /Aggiungi una persona/ })).toBeTruthy();

    expect(screen.queryByText('Vedere e modificare i clienti')).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Spiega .*Clienti/i }));
    await waitFor(() => expect(screen.getAllByText('Vedere e modificare i clienti').length).toBeGreaterThanOrEqual(1));

    const b = screen.getByRole('button', { name: 'Confronta i ruoli' });
    expect(b).toHaveClass('btn', 'btn-sm');
    await user.click(b);
    const chiudi = await screen.findByRole('button', { name: 'Chiudi il confronto' });
    expect(chiudi).toHaveClass('btn', 'btn-sm');
    await user.click(chiudi);
    expect(await screen.findByRole('button', { name: 'Confronta i ruoli' })).toBeTruthy();
  });
});

describe('Chi lo ha', () => {
  it('ogni persona ha impianto e solo il cestino «Rimuovi …» (niente maniglia né interruttore); due tocchi fa DELETE; 409 su due righe', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await apriRuolo(user, 'Istruttore senior');
    expect(await screen.findByText('Luca Verdi')).toBeTruthy();
    expect(screen.getByText("solo nell'impianto Piscina")).toBeTruthy();
    expect(screen.getByText('Marta Neri')).toBeTruthy();
    expect(screen.getByText('in tutti gli impianti')).toBeTruthy();

    await apriRuolo(user, 'Segreteria');
    expect(screen.queryByLabelText(/^Sposta «/)).toBeNull();
    expect(screen.queryByRole('switch', { name: /Giulia/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Rimuovi «Segreteria» a Giulia Rossi' }));
    expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /Rimuovi\?/ }));
    await waitFor(() => expect(chiamateA('DELETE', '/api/assegnazioni/as1')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Rimuovi «Segreteria» a Giulia Rossi' })).toBeNull());

    forzate['DELETE /api/assegnazioni/as0'] = { status: 409, corpo: { detail: 'Non si può rimuovere: è il tuo ruolo di admin.\nChiedi a un altro admin di togliertelo.' } };
    await apriRuolo(user, 'Admin');
    await user.click(await screen.findByRole('button', { name: 'Rimuovi «Admin» a Anna Bianchi' }));
    await user.click(screen.getByRole('button', { name: /Rimuovi\?/ }));
    const attacco = await screen.findByText('Non si può rimuovere:');
    const secondo = screen.getByText('Chiedi a un altro admin di togliertelo.', { exact: false });
    expect(èGrassetto(attacco)).toBe(true);
    expect(attacco.parentElement).not.toBe(secondo.parentElement);
    expect(screen.getByRole('button', { name: 'Rimuovi «Admin» a Anna Bianchi' })).toBeTruthy();
  });
});

describe('«Aggiungi una persona…» e il foglio «Dai il ruolo»', () => {
  const apriFoglio = async (user: ReturnType<typeof userEvent.setup>) => {
    await apriRuolo(user, 'Segreteria');
    await user.click(screen.getByRole('button', { name: /Aggiungi una persona/ }));
    return screen.findByRole('dialog', { name: 'Dai il ruolo «Segreteria»' });
  };

  it('campi, filtra gli account attivi senza il ruolo, «Annulla» non scrive, «Dai il ruolo» POSTa con impianto', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const f = await apriFoglio(user);
    expect(within(f).getByLabelText(/^Dove/)).toBeTruthy();
    expect(within(f).getByRole('button', { name: 'Dai il ruolo' })).toBeDisabled();
    const nomi = opzioni(within(f).getByLabelText(/^Persona/)).join('|');
    expect(nomi).toMatch(/Luca/);
    expect(nomi).toMatch(/Paolo/);
    expect(nomi).not.toMatch(/Giulia/);
    expect(nomi).not.toMatch(/Elena/);
    await user.click(within(f).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(scritture()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: /Aggiungi una persona/ }));
    const f2 = await screen.findByRole('dialog', { name: 'Dai il ruolo «Segreteria»' });
    const personaSel = within(f2).getByLabelText(/^Persona/);
    await user.selectOptions(personaSel, within(personaSel).getByRole('option', { name: /Paolo/ }));
    const dove = within(f2).getByLabelText(/^Dove/);
    await user.selectOptions(dove, within(dove).getByRole('option', { name: /Piscina/ }));
    await user.click(within(f2).getByRole('button', { name: 'Dai il ruolo' }));
    await waitFor(() => expect(chiamateA('POST', '/api/ruoli/SEGRETERIA/assegnazioni')).toHaveLength(1));
    expect(chiamateA('POST', '/api/ruoli/SEGRETERIA/assegnazioni')[0].corpo).toEqual({ accountId: 'a4', impiantoId: 'i1' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Paolo Gialli')).toBeTruthy();
  });

  it('con un solo impianto «Dove» non compare e il POST invia impiantoId: null', async () => {
    pagina.impianti = [{ id: 'i1', nome: 'Piscina' }];
    const user = userEvent.setup();
    render(Ruoli);
    const f = await apriFoglio(user);
    expect(within(f).queryByLabelText(/^Dove/)).toBeNull();
    const personaSel = within(f).getByLabelText(/^Persona/);
    await user.selectOptions(personaSel, within(personaSel).getByRole('option', { name: /Paolo/ }));
    await user.click(within(f).getByRole('button', { name: 'Dai il ruolo' }));
    await waitFor(() => expect(chiamateA('POST', '/api/ruoli/SEGRETERIA/assegnazioni')).toHaveLength(1));
    expect(chiamateA('POST', '/api/ruoli/SEGRETERIA/assegnazioni')[0].corpo).toEqual({ accountId: 'a4', impiantoId: null });
  });
});

describe('Eliminare un ruolo (senza e con persone)', () => {
  const apriFinestra = async (user: ReturnType<typeof userEvent.setup>) => {
    await apriRuolo(user, 'Istruttore senior');
    await user.click(screen.getByRole('button', { name: 'Elimina il ruolo «Istruttore senior»…' }));
    return screen.findByRole('alertdialog');
  };

  it('ruolo senza persone: due tocchi, DELETE semplice senza sostituto né «pesante», nessun `.conferma`', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await apriRuolo(user, 'Ruolo vuoto');
    await user.click(screen.getByRole('button', { name: /^Elimina il ruolo «Ruolo vuoto»/ }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.querySelector('.conferma')).toBeNull();
    expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(chiamate.filter((c) => c.metodo === 'DELETE').map((c) => c.url)).toEqual(['/api/ruoli/VUOTO']));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Ruolo vuoto/ })).toBeNull());
  });

  it('ruolo con persone: tendina «Al suo posto» (senza Admin né sé stesso) tra titolo e conseguenze, aggiorna via GET, «Annulla» non scrive', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    expect(within(w).getByRole('heading').textContent).toBe('Eliminare il ruolo «Istruttore senior»?');
    await within(w).findAllByRole('listitem');
    expect(screen.queryByRole('button', { name: /Elimina\?/ })).toBeNull();

    const sel = within(w).getByRole('combobox', { name: /Al suo posto|ruolo da dare al posto di «Istruttore senior»/ });
    const nomi = opzioni(sel);
    expect(nomi).toEqual(['Nessun ruolo', 'Segreteria', 'Ruolo vuoto']);
    expect(within(w).getByRole('heading').compareDocumentPosition(sel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sel.compareDocumentPosition(within(w).getByRole('list')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.selectOptions(sel, within(sel).getByRole('option', { name: 'Segreteria' }));
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'GET' && c.url.startsWith('/api/ruoli/ISTRUTTORE_SENIOR/eliminazione') && parametri(c.url).sostituto === 'SEGRETERIA')).toBe(true));
    await waitFor(() => expect(within(w).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      '9 persone passano a «Segreteria»', '3 persone hanno già «Segreteria»: tengono quello', '30 assegnazioni passate restano nello storico con il nome «Istruttore senior»',
    ]));

    await user.selectOptions(sel, within(sel).getByRole('option', { name: 'Nessun ruolo' }));
    await waitFor(() => expect(within(w).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      '12 persone perdono il ruolo «Istruttore senior»', '2 persone restano senza nessun ruolo: non vedono più il gestionale',
      '30 assegnazioni passate restano nello storico con il nome «Istruttore senior»',
    ]));

    await user.click(within(w).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(scritture()).toHaveLength(0);
  });

  it('confermando con sostituto: UNA DELETE ?sostituto=SEGRETERIA&pesante=true, nessuna POST, messaggio finale, lista e /api/me ricaricati', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    const sel = within(w).getByRole('combobox', { name: /Al suo posto|ruolo da dare al posto di/ });
    await user.selectOptions(sel, within(sel).getByRole('option', { name: 'Segreteria' }));
    await waitFor(() => expect(within(w).getAllByRole('listitem')[0].textContent).toBe('9 persone passano a «Segreteria»'));
    const rosso = within(w).getByRole('button', { name: /^Elimina il ruolo( \(\d\))?$/ });
    await waitFor(() => expect(rosso).toBeEnabled(), { timeout: 7000 });
    await user.click(rosso);

    await waitFor(() => expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(1));
    const d = chiamate.filter((c) => c.metodo === 'DELETE')[0];
    expect(d.url.split('?')[0]).toBe('/api/ruoli/ISTRUTTORE_SENIOR');
    expect(parametri(d.url)).toEqual({ sostituto: 'SEGRETERIA', pesante: 'true' });
    expect(chiamate.filter((c) => c.metodo === 'POST')).toHaveLength(0);
    expect(scritture()).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(await screen.findByText('«Istruttore senior» eliminato: 12 persone hanno ora «Segreteria».')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Istruttore senior/ })).toBeNull());
    expect(chiamate.filter((c) => c.metodo === 'GET' && c.url === '/api/me').length).toBeGreaterThanOrEqual(1);
    expect(chiamate.filter((c) => c.metodo === 'GET' && c.url === '/api/ruoli').length).toBeGreaterThanOrEqual(2);
  }, 15000);

  it('«Nessun ruolo»: la DELETE non porta il sostituto', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    await within(w).findAllByRole('listitem');
    const rosso = within(w).getByRole('button', { name: /^Elimina il ruolo( \(\d\))?$/ });
    await waitFor(() => expect(rosso).toBeEnabled(), { timeout: 7000 });
    await user.click(rosso);
    await waitFor(() => expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(1));
    const d = chiamate.filter((c) => c.metodo === 'DELETE')[0];
    expect(parametri(d.url).sostituto).toBeUndefined();
    expect(parametri(d.url).pesante).toBe('true');
  }, 15000);

  it('eliminazione bloccata: messaggio a due righe e pulsante rosso spento anche dopo i 5 secondi', async () => {
    bloccata = true;
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    await within(w).findByText(/è il ruolo che ti fa gestire i ruoli\./);
    expect(within(w).getByText(/Scegli al suo posto un ruolo con «Ruoli e permessi»/)).toBeTruthy();
    const grassetti = [...w.querySelectorAll('b, strong')].map((e) => e.textContent?.trim());
    expect(grassetti.join('|')).toContain('Non si può eliminare così:');
    expect(within(w).getByRole('button', { name: /^Elimina il ruolo/ })).toBeDisabled();
    await new Promise((r) => setTimeout(r, 5600));
    expect(within(w).getByRole('button', { name: /^Elimina il ruolo/ })).toBeDisabled();
    expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
  }, 15000);

  it('un 409 del server alla conferma lascia la finestra aperta con il messaggio', async () => {
    forzate['DELETE /api/ruoli/ISTRUTTORE_SENIOR?pesante=true'] = { status: 409, corpo: { detail: 'Non si può eliminare così: è il ruolo che ti fa gestire i ruoli.\nScegli al suo posto un ruolo con «Ruoli e permessi».' } };
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    await within(w).findAllByRole('listitem');
    const rosso = within(w).getByRole('button', { name: /^Elimina il ruolo( \(\d\))?$/ });
    await waitFor(() => expect(rosso).toBeEnabled(), { timeout: 7000 });
    await user.click(rosso);
    await within(w).findByText(/è il ruolo che ti fa gestire i ruoli\./);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Istruttore senior/ })).toBeTruthy();
  }, 15000);
});
