import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.svelte';
import type { Me, Permesso } from './lib/api';
import { ambiente } from './lib/ambiente.svelte';
import { sessione } from './lib/sessione.svelte';

/** La navigazione di App (blocco 8, lotto A): barra in basso, «Altro», «Personalizza la barra», «Il mio account», link «Salta al contenuto». Dati inventati. */
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const utente = (ruoli: string[], permessi: Permesso[] = [], extra: Partial<Me> = {}): Me => ({
  accountId: 'acc-1', personaId: 'p1', email: 'anna@esempio.test', nome: 'Anna', cognome: 'Prova', ruoli: ruoli.map((ruolo) => ({ ruolo, impiantoId: null })), permessi,
  admin: false, deveCambiarePassword: false, ...extra,
});
let chiamate: string[];

function entra(me: Me, hash = '#/mio-account') {
  sessione.utente = me;
  sessione.pronto = true;
  location.hash = hash;
}
const barra = () => screen.getByRole('navigation', { name: 'Sezioni' });
const vociBarra = () => [...barra().querySelectorAll('a, button')].map((el) => el.querySelector('.nome')?.textContent?.trim());

beforeEach(() => {
  chiamate = [];
  localStorage.clear();
  ambiente.menuAltro = false;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push(`${init?.method ?? 'GET'} ${url}`);
    if (url === '/api/ambiente') return json(200, { societa: 'Società di prova' });
    if (url === '/api/me') return json(200, sessione.utente);
    if (url === '/api/livelli') return json(200, { turni: [] });
    return json(200, []);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
  location.hash = '';
  localStorage.clear();
});

describe('App – la barra in basso', () => {
  it('lo staff ha Turni · Richieste · Ore · Piano e «Altro», con icona e nome', async () => {
    entra(utente(['STAFF']));
    render(App);
    await waitFor(() => expect(vociBarra()).toEqual(['Turni', 'Richieste', 'Ore', 'Piano', 'Altro']));
    expect(barra().querySelectorAll('svg.ic')).toHaveLength(5);
  });

  it('la segreteria ha Tornello · Clienti · Incassi · Piano', async () => {
    entra(utente(['SEGRETERIA'], ['CLIENTI', 'PAGAMENTI']));
    render(App);
    await waitFor(() => expect(vociBarra()).toEqual(['Tornello', 'Clienti', 'Incassi', 'Piano', 'Altro']));
  });

  it('il coordinatore ha «Da gestire» per le richieste della gestione', async () => {
    entra(utente(['COORDINATORE'], ['PIANIFICAZIONE', 'APPROVAZIONI']));
    render(App);
    await waitFor(() => expect(vociBarra()).toEqual(['Pianifica', 'Da gestire', 'Turni', 'Piano', 'Altro']));
  });

  it('le voci non permesse si saltano: una «segreteria» senza Clienti e Incassi ha comunque quattro voci', async () => {
    entra(utente(['SEGRETERIA'], []));
    render(App);
    await waitFor(() => expect(vociBarra()).toEqual(['Tornello', 'Piano', 'Turni', 'Richieste', 'Altro']));
  });

  it('la pagina aperta è la voce corrente', async () => {
    localStorage.setItem('leone:acc-1:barra', 'turni,richieste,ore,mio-account');
    entra(utente(['STAFF']), '#/mio-account');
    render(App);
    await waitFor(() => expect(within(barra()).getByRole('link', { name: /Account/ })).toHaveAttribute('aria-current', 'page'));
    expect(within(barra()).getByRole('link', { name: /Turni/ })).not.toHaveAttribute('aria-current');
  });
});

describe('App – «Altro»', () => {
  it('si apre come foglio dal basso, il fuoco va alla prima voce; Esc lo chiude e il fuoco torna a «Altro»', async () => {
    entra(utente(['STAFF']));
    render(App);
    const altro = await within(await screen.findByRole('navigation', { name: 'Sezioni' })).findByRole('button', { name: /Altro/ });
    altro.focus();
    await userEvent.click(altro);
    const foglio = await screen.findByRole('dialog', { name: 'Altro' });
    expect(foglio).toHaveClass('dal-basso');
    const voci = within(foglio).getAllByRole('menuitem');
    await waitFor(() => expect(voci[0]).toHaveFocus());
    expect(voci.map((v) => v.textContent?.trim())).toEqual(expect.arrayContaining(['Personalizza la barra', 'Esci']));
    // non c'è più «Cambia password» nel menu: sta in «Il mio account»
    expect(within(foglio).queryByText('Cambia password')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Altro' })).toBeNull());
    await waitFor(() => expect(altro).toHaveFocus());
  });

  it('il tocco fuori (il velo) lo chiude', async () => {
    entra(utente(['STAFF']));
    render(App);
    await userEvent.click(await within(await screen.findByRole('navigation', { name: 'Sezioni' })).findByRole('button', { name: /Altro/ }));
    await screen.findByRole('dialog', { name: 'Altro' });
    await fireEvent.click(document.querySelector('.velo')!);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Altro' })).toBeNull());
  });

  it('contiene le voci che non stanno nella barra, le impostazioni e «Il mio account»', async () => {
    entra(utente(['STAFF'], ['IMPOSTAZIONI', 'CLIENTI']));
    render(App);
    await userEvent.click(await within(await screen.findByRole('navigation', { name: 'Sezioni' })).findByRole('button', { name: /Altro/ }));
    const foglio = await screen.findByRole('dialog', { name: 'Altro' });
    const nomi = within(foglio).getAllByRole('menuitem').map((v) => v.textContent?.trim());
    expect(nomi).toContain('Clienti');
    expect(nomi).toContain('Impostazioni');
    expect(nomi).toContain('Il mio account');
    expect(nomi).not.toContain('Turni');
  });
});

describe('App – «Personalizza la barra»', () => {
  const apri = async () => {
    await userEvent.click(await within(await screen.findByRole('navigation', { name: 'Sezioni' })).findByRole('button', { name: /Altro/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Personalizza la barra' }));
    return screen.findByRole('dialog', { name: 'Personalizza la barra' });
  };

  it('si sceglie, si salva sul dispositivo per questo account e la barra cambia; per un altro account restano le predefinite', async () => {
    entra(utente(['STAFF']));
    const { unmount } = render(App);
    const foglio = await apri();
    // l'Altro si è chiuso, i chip mostrano la barra com'è
    expect(screen.queryByRole('dialog', { name: 'Altro' })).toBeNull();
    const chip = (n: string) => within(foglio).getByRole('button', { name: n });
    expect(chip('Ore')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(chip('Ore'));
    await userEvent.click(chip('Account'));
    await userEvent.click(within(foglio).getByRole('button', { name: 'Salva la barra' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Personalizza la barra' })).toBeNull());
    expect(vociBarra()).toEqual(['Turni', 'Richieste', 'Piano', 'Account', 'Altro']);
    expect(localStorage.getItem('leone:acc-1:barra')).toBe('turni,richieste,piano,mio-account');
    // il fuoco torna a «Altro»
    await waitFor(() => expect(within(barra()).getByRole('button', { name: /Altro/ })).toHaveFocus());

    unmount();
    cleanup();
    entra(utente(['STAFF'], [], { accountId: 'acc-2' }));
    render(App);
    await waitFor(() => expect(vociBarra()).toEqual(['Turni', 'Richieste', 'Ore', 'Piano', 'Altro']));
  });

  it('chiudere senza salvare (Annulla o Esc) non cambia niente', async () => {
    entra(utente(['STAFF']));
    render(App);
    let foglio = await apri();
    await userEvent.click(within(foglio).getByRole('button', { name: 'Ore' }));
    await userEvent.click(within(foglio).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Personalizza la barra' })).toBeNull());
    expect(vociBarra()).toEqual(['Turni', 'Richieste', 'Ore', 'Piano', 'Altro']);
    expect(localStorage.length).toBe(0);

    foglio = await apri();
    await userEvent.click(within(foglio).getByRole('button', { name: 'Ore' }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Personalizza la barra' })).toBeNull());
    expect(localStorage.length).toBe(0);
  });

  it('«Ripristina» e salva: torna alle predefinite e non resta niente di salvato', async () => {
    localStorage.setItem('leone:acc-1:barra', 'ore,turni,piano,mio-account');
    entra(utente(['STAFF']));
    render(App);
    await waitFor(() => expect(vociBarra()).toEqual(['Ore', 'Turni', 'Piano', 'Account', 'Altro']));
    const foglio = await apri();
    await userEvent.click(within(foglio).getByRole('button', { name: 'Ripristina' }));
    await userEvent.click(within(foglio).getByRole('button', { name: 'Salva la barra' }));
    await waitFor(() => expect(vociBarra()).toEqual(['Turni', 'Richieste', 'Ore', 'Piano', 'Altro']));
    expect(localStorage.getItem('leone:acc-1:barra')).toBeNull();
  });
});

describe('App – «Il mio account»', () => {
  it('si apre dall\'avatar nella testata e raccoglie Cambia password, Aspetto ed Esci', async () => {
    entra(utente(['STAFF']), '#/mio-account');
    render(App);
    const avatar = await screen.findByRole('link', { name: /Il mio account: Anna Prova/ });
    expect(avatar).toHaveAttribute('href', '#/mio-account');
    expect(await screen.findByRole('heading', { level: 1, name: 'Il mio account' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Cambia password' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Tema' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Esci' })).toBeInTheDocument();
    // un solo nome: «Cambia password» (il pulsante di salvataggio dice un'altra cosa)
    expect(screen.getAllByText('Cambia password')).toHaveLength(1);
  });
});

describe('App – salto al contenuto e fuoco al titolo', () => {
  it('«Salta al contenuto» è il primo elemento, porta il fuoco sul contenuto e non cambia pagina', async () => {
    entra(utente(['STAFF']));
    render(App);
    const salta = await screen.findByRole('link', { name: 'Salta al contenuto' });
    expect(document.querySelector('.guscio')!.firstElementChild).toBe(salta);
    await userEvent.click(salta);
    expect(document.getElementById('contenuto')).toHaveFocus();
    expect(location.hash).toBe('#/mio-account');
  });

  it('al cambio di pagina il fuoco va al titolo della pagina nuova', async () => {
    // dall'avatar a «Il mio account» e poi a «Impostazioni»: ogni volta il fuoco va al titolo della pagina nuova
    entra(utente(['STAFF'], ['IMPOSTAZIONI']), '#/mio-account');
    render(App);
    expect(await screen.findByRole('heading', { level: 1, name: 'Il mio account' })).not.toHaveFocus();
    location.hash = '#/impostazioni';
    await fireEvent(window, new HashChangeEvent('hashchange'));
    const titolo = await screen.findByRole('heading', { level: 1, name: 'Impostazioni' });
    await waitFor(() => expect(titolo).toHaveFocus());
    expect(titolo).toHaveAttribute('tabindex', '-1');
  });
});

describe('App – scorciatoie da tastiera («?»)', () => {
  const NOME = 'Scorciatoie da tastiera';
  const dialogo = () => screen.queryByRole('dialog', { name: NOME });
  const premi = (key: string, init: KeyboardEventInit = {}, su: Document | Node | Window | Element = document.body) =>
    fireEvent.keyDown(su, { key, bubbles: true, ...init });

  it('«?» apre e richiude il foglio; Escape lo chiude', async () => {
    entra(utente(['SEGRETERIA'], ['CLIENTI']));
    render(App);
    await screen.findByRole('navigation', { name: 'Sezioni' });
    expect(dialogo()).toBeNull();
    await premi('?');
    expect(await screen.findByRole('dialog', { name: NOME })).toBeInTheDocument();
    await premi('?');
    await waitFor(() => expect(dialogo()).toBeNull());

    await premi('?');
    await screen.findByRole('dialog', { name: NOME });
    await premi('Escape');
    await waitFor(() => expect(dialogo()).toBeNull());
  });

  it.each([['ctrlKey'], ['metaKey'], ['altKey']] as const)('«?» con %s premuto non apre il foglio', async (modificatore) => {
    entra(utente(['SEGRETERIA'], ['CLIENTI']));
    render(App);
    await screen.findByRole('navigation', { name: 'Sezioni' });
    await premi('?', { [modificatore]: true });
    expect(dialogo()).toBeNull();
  });

  it.each(['input', 'textarea', 'select'] as const)('«?» con il fuoco su <%s> non apre il foglio', async (tag) => {
    entra(utente(['SEGRETERIA'], ['CLIENTI']));
    render(App);
    await screen.findByRole('navigation', { name: 'Sezioni' });
    const campo = document.createElement(tag);
    document.body.appendChild(campo);
    campo.focus();
    await premi('?', {}, campo);
    expect(dialogo()).toBeNull();
    campo.remove();
  });

  it('«?» con il fuoco su un elemento contentEditable non apre il foglio', async () => {
    entra(utente(['SEGRETERIA'], ['CLIENTI']));
    render(App);
    await screen.findByRole('navigation', { name: 'Sezioni' });
    const div = document.createElement('div');
    div.setAttribute('contenteditable', 'true');
    div.tabIndex = 0;
    Object.defineProperty(div, 'isContentEditable', { value: true });
    document.body.appendChild(div);
    div.focus();
    await premi('?', {}, div);
    expect(dialogo()).toBeNull();
    div.remove();
  });

  it('con la Command Palette aperta «?» non apre il foglio, ma la voce della palette lo apre', async () => {
    entra(utente(['SEGRETERIA'], ['CLIENTI']));
    render(App);
    await screen.findByRole('navigation', { name: 'Sezioni' });
    await premi('k', { ctrlKey: true });
    const cerca = await screen.findByLabelText('Cerca ovunque');
    await premi('?');
    expect(dialogo()).toBeNull();

    await fireEvent.input(cerca, { target: { value: 'Scorciatoie' } });
    await fireEvent.click(await screen.findByText(NOME, { selector: '*:not([role="dialog"])' }));
    expect(await screen.findByRole('dialog', { name: NOME })).toBeInTheDocument();
  });
});
