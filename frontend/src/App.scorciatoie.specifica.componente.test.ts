import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.svelte';
import type { Me, Permesso } from './lib/api';
import { ambiente } from './lib/ambiente.svelte';
import { sessione } from './lib/sessione.svelte';

/** Brief «Audit UI/UX Ondata 3» §1.1 e §2: il tasto «?» in App apre e chiude «Scorciatoie da tastiera». Dati inventati. */
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const utente = (permessi: Permesso[] = ['CLIENTI']): Me => ({
  accountId: 'acc-1', personaId: 'p1', email: 'anna@esempio.test', nome: 'Anna', cognome: 'Prova',
  ruoli: [{ ruolo: 'SEGRETERIA', impiantoId: null }], permessi, admin: false, deveCambiarePassword: false,
});
const NOME = 'Scorciatoie da tastiera';
const dialogo = () => screen.queryByRole('dialog', { name: NOME });
const premi = (key: string, init: KeyboardEventInit = {}, su: EventTarget = document.body) =>
  fireEvent.keyDown(su, { key, bubbles: true, ...init });

beforeEach(() => {
  localStorage.clear();
  ambiente.menuAltro = false;
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/auth/csrf') return json(204);
    if (url === '/api/ambiente') return json(200, { societa: 'Società di prova' });
    if (url === '/api/me') return json(200, sessione.utente);
    if (url === '/api/livelli') return json(200, { turni: [] });
    return json(200, []);
  });
  sessione.utente = utente();
  sessione.pronto = true;
  location.hash = '#/mio-account';
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessione.utente = null; location.hash = ''; localStorage.clear(); });

describe('App – tasto «?»', () => {
  it('«?» apre il foglio, un secondo «?» lo chiude', async () => {
    render(App);
    await screen.findByRole('navigation', { name: 'Sezioni' });
    expect(dialogo()).toBeNull();
    await premi('?');
    expect(await screen.findByRole('dialog', { name: NOME })).toBeInTheDocument();
    await premi('?');
    await waitFor(() => expect(dialogo()).toBeNull());
  });

  it('Escape chiude il foglio', async () => {
    render(App);
    await screen.findByRole('navigation', { name: 'Sezioni' });
    await premi('?');
    await screen.findByRole('dialog', { name: NOME });
    await premi('Escape');
    await waitFor(() => expect(dialogo()).toBeNull());
  });

  it.each([
    ['ctrlKey'], ['metaKey'], ['altKey'],
  ] as const)('«?» con %s premuto non apre nulla', async (modificatore) => {
    render(App);
    await screen.findByRole('navigation', { name: 'Sezioni' });
    await premi('?', { [modificatore]: true });
    expect(dialogo()).toBeNull();
  });

  it.each(['input', 'textarea', 'select'] as const)('«?» con il fuoco su <%s> non apre il foglio', async (tag) => {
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
    render(App);
    await screen.findByRole('navigation', { name: 'Sezioni' });
    const div = document.createElement('div');
    div.setAttribute('contenteditable', 'true');
    div.tabIndex = 0;
    // jsdom non implementa `isContentEditable`: lo si dichiara come farebbe un browser
    Object.defineProperty(div, 'isContentEditable', { value: true });
    document.body.appendChild(div);
    div.focus();
    await premi('?', {}, div);
    expect(dialogo()).toBeNull();
    div.remove();
  });

  it('con la Command Palette aperta «?» non apre il foglio', async () => {
    render(App);
    await screen.findByRole('navigation', { name: 'Sezioni' });
    await premi('k', { ctrlKey: true });
    await screen.findByLabelText('Cerca ovunque');
    await premi('?');
    expect(dialogo()).toBeNull();
  });

  it('dalla Command Palette si apre «Scorciatoie da tastiera»', async () => {
    render(App);
    await screen.findByRole('navigation', { name: 'Sezioni' });
    await premi('k', { ctrlKey: true });
    const cerca = await screen.findByLabelText('Cerca ovunque');
    await fireEvent.input(cerca, { target: { value: 'Scorciatoie' } });
    await fireEvent.click(await screen.findByText(NOME, { selector: '*:not([role="dialog"])' }));
    expect(await screen.findByRole('dialog', { name: NOME })).toBeInTheDocument();
  });
});
