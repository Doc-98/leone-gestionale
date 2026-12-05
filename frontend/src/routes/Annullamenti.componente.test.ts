import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '../lib/api';
import type { Ambito, VoceMotivo } from '../lib/annullo';
import { sessione } from '../lib/sessione.svelte';
import Annullamenti from './Annullamenti.svelte';

/** La pagina con un `fetch` finto: voci dei motivi, limite di tempo, e le chiamate fatte. */
type Chiamata = { metodo: string; url: string; corpo: any };
let chiamate: Chiamata[];
let voci: VoceMotivo[];
let limite: string;
let forzate: Record<string, { status: number; corpo?: unknown }>;

const TUTTI: Ambito[] = ['PAGAMENTO', 'ADDEBITO', 'RICEVUTA', 'ABBONAMENTO', 'TESSERAMENTO', 'CERTIFICATO'];
const voce = (id: string, testo: string, ambiti: Ambito[], extra: Partial<VoceMotivo> = {}): VoceMotivo => ({
  id, testo, ambiti, conTesto: false, diSistema: false, ordine: 0, attivo: true, eliminabile: true, motivoBlocco: null, ...extra,
});
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@example.test', nome: 'Anna', cognome: 'Prova', ruoli: [], permessi: ['IMPOSTAZIONI'], admin: false, deveCambiarePassword: false };

beforeEach(() => {
  chiamate = [];
  forzate = {};
  limite = 'SEMPRE';
  voci = [
    voce('v1', 'Registrato due volte', TUTTI),
    voce('v2', 'Importo sbagliato', ['PAGAMENTO', 'ADDEBITO', 'RICEVUTA']),
    voce('v3', 'Date sbagliate', ['ABBONAMENTO', 'TESSERAMENTO', 'CERTIFICATO']),
    voce('v4', 'Altro', ['PAGAMENTO', 'ADDEBITO', 'RICEVUTA'], { conTesto: true, diSistema: true, eliminabile: false, motivoBlocco: 'Non si può eliminare: «Altro» è richiesta dal sistema.\nPuoi rinominarla: non si toglie.' }),
    voce('v5', 'Altro', ['ABBONAMENTO', 'TESSERAMENTO'], { conTesto: true }),
  ].map((v, i) => ({ ...v, ordine: i + 1 }));
  sessione.utente = utente;
  sessione.pronto = true;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url, corpo });
    const f = forzate[`${m} ${url}`];
    if (f) return json(f.status, f.corpo);
    if (m === 'GET' && url === '/api/impostazioni/motivi-annullamento') return json(200, voci);
    if (m === 'GET' && url === '/api/impostazioni/annullamenti') return json(200, { limitePagamenti: limite });
    if (m === 'PUT' && url === '/api/impostazioni/annullamenti') { limite = corpo.limitePagamenti; return json(200, corpo); }
    const id = url.match(/^\/api\/impostazioni\/motivi-annullamento\/([^/]+)$/)?.[1];
    if (m === 'PUT' && id) {
      const i = voci.findIndex((x) => x.id === id);
      voci[i] = { ...voci[i], ...corpo };
      return json(200, voci[i]);
    }
    if (m === 'POST' && url === '/api/impostazioni/motivi-annullamento') {
      const nuova = voce('nuova', corpo.testo, corpo.ambiti, { conTesto: corpo.conTesto, attivo: corpo.attivo, ordine: voci.length + 1 });
      voci.push(nuova);
      return json(201, nuova);
    }
    if (m === 'GET') return json(200, {});
    return json(200, {});
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
});

const attesa = () => screen.findByLabelText('Sposta «Registrato due volte»');
const riga = (nome: string, k = 0) => screen.getAllByText(nome)[k].closest('li') as HTMLElement;

describe('Impostazioni › Annullamenti', () => {
  it('un solo elenco: ogni voce con le etichette dei tipi a cui vale («Tutti i tipi» al posto dei sei)', async () => {
    render(Annullamenti);
    await attesa();
    expect(within(riga('Registrato due volte')).getByText('Tutti i tipi')).toBeInTheDocument();
    const importo = riga('Importo sbagliato');
    expect(['Pagamento', 'Addebito', 'Ricevuta'].every((t) => within(importo).queryByText(t))).toBe(true);
    expect(within(importo).queryByText('Tutti i tipi')).toBeNull();
    expect(within(riga('Date sbagliate')).getByText('Certificato')).toBeInTheDocument();
  });

  it('«Altro» di sistema: tag «Richiesta dal sistema», senza cestino né interruttore; l\'altra «Altro» sì', async () => {
    render(Annullamenti);
    await attesa();
    const sistema = riga('Altro', 0);
    expect(within(sistema).getByText('Richiesta dal sistema')).toBeInTheDocument();
    expect(within(sistema).queryByRole('switch')).toBeNull();
    expect(within(sistema).queryByRole('button', { name: /^Elimina/ })).toBeNull();
    const normale = riga('Altro', 1);
    expect(within(normale).getByRole('switch')).toBeInTheDocument();
    expect(within(normale).getByRole('button', { name: /^Elimina/ })).toBeInTheDocument();
  });

  it('spegnere una voce dalla riga manda solo `attivo`', async () => {
    render(Annullamenti);
    await attesa();
    await userEvent.click(screen.getByRole('switch', { name: 'Acceso: «Importo sbagliato»' }));
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'PUT')).toBe(true));
    expect(chiamate.find((c) => c.metodo === 'PUT')!.corpo).toEqual({ attivo: false });
  });

  it('il foglio della voce: ambiti come chip con la spunta; con «Certificato» l\'interruttore «Chiede di scrivere il motivo» sparisce (e si spegne)', async () => {
    render(Annullamenti);
    await attesa();
    await userEvent.click(screen.getByText('Importo sbagliato'));
    const foglio = await screen.findByRole('dialog');
    const chip = (n: string) => within(foglio).getByRole('button', { name: n });
    expect(chip('Pagamento')).toHaveAttribute('aria-pressed', 'true');
    expect(chip('Pagamento').querySelector('svg')).not.toBeNull();
    expect(chip('Abbonamento')).toHaveAttribute('aria-pressed', 'false');
    expect(chip('Abbonamento').querySelector('svg')).toBeNull();
    expect(within(foglio).getByRole('switch', { name: 'Chiede di scrivere il motivo' })).toBeInTheDocument();
    await userEvent.click(within(foglio).getByRole('switch', { name: 'Chiede di scrivere il motivo' }));
    await userEvent.click(chip('Certificato'));
    expect(within(foglio).queryByRole('switch', { name: 'Chiede di scrivere il motivo' })).toBeNull();
    expect(within(foglio).getByText('Per il certificato non si scrive il motivo.')).toBeInTheDocument();
    await userEvent.click(within(foglio).getByRole('button', { name: 'Salva la voce' }));
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'PUT')).toBe(true));
    expect(chiamate.find((c) => c.metodo === 'PUT')!.corpo).toEqual({ testo: 'Importo sbagliato', ambiti: ['PAGAMENTO', 'ADDEBITO', 'RICEVUTA', 'CERTIFICATO'], conTesto: false, attivo: true });
  });

  it('una voce nuova: serve il testo e almeno un tipo; poi si aggiunge', async () => {
    render(Annullamenti);
    await attesa();
    await userEvent.click(screen.getByRole('button', { name: /Aggiungi una voce/ }));
    const foglio = await screen.findByRole('dialog');
    const salva = within(foglio).getByRole('button', { name: 'Aggiungi la voce' });
    expect(salva).toBeDisabled();
    await userEvent.type(within(foglio).getByLabelText('Testo'), 'Cliente ripensato');
    expect(salva).toBeDisabled();
    await userEvent.click(within(foglio).getByRole('button', { name: 'Tesseramento' }));
    await userEvent.click(within(foglio).getByRole('switch', { name: 'Chiede di scrivere il motivo' }));
    expect(salva).toBeEnabled();
    await userEvent.click(salva);
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'POST')).toBe(true));
    expect(chiamate.find((c) => c.metodo === 'POST')!.corpo).toEqual({ testo: 'Cliente ripensato', ambiti: ['TESSERAMENTO'], conTesto: true, attivo: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Cliente ripensato')).toBeInTheDocument();
  });

  it('«Altro» di sistema nel foglio: si rinomina, ma ambiti e interruttori sono fermi', async () => {
    render(Annullamenti);
    await attesa();
    await userEvent.click(riga('Altro', 0).querySelector('button.apri')!);
    const foglio = await screen.findByRole('dialog');
    expect(within(foglio).queryByRole('switch', { name: /^Acceso/ })).toBeNull();
    expect(within(foglio).getByRole('button', { name: 'Pagamento' })).toBeDisabled();
    expect(within(foglio).getByRole('switch', { name: 'Chiede di scrivere il motivo' })).toBeDisabled();
  });

  it('il cestino di una voce la elimina; un 409 sta sotto la riga su due righe', async () => {
    forzate['DELETE /api/impostazioni/motivi-annullamento/v5'] = { status: 409, corpo: { detail: 'Non si può eliminare: è richiesta.\nPuoi rinominarla: non si toglie.' } };
    render(Annullamenti);
    await attesa();
    const li = riga('Altro', 1);
    await userEvent.click(within(li).getByRole('button', { name: /^Elimina/ }));
    await userEvent.click(within(li).getByRole('button', { name: /^Elimina\?/ }));
    const msg = await within(li).findByTestId('messaggio');
    expect(msg.querySelectorAll('.riga-b')).toHaveLength(2);
  });

  it('il limite di tempo: tre scelte, la barra compare con la modifica e salva', async () => {
    render(Annullamenti);
    await attesa();
    const gruppo = await screen.findByRole('group', { name: 'Fino a quando si annulla un pagamento' });
    const scelte = within(gruppo).getAllByRole('button');
    expect(scelte.map((b) => b.textContent)).toEqual(['Sempre', 'In giornata', 'Fino alla chiusura della cassa']);
    await waitFor(() => expect(scelte[0]).toBeEnabled());
    expect(scelte[0]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('1 modifica da salvare')).toBeNull();
    await userEvent.click(scelte[1]);
    expect(scelte[1]).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('1 modifica da salvare')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Salva/ }));
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'PUT' && c.url === '/api/impostazioni/annullamenti')).toBe(true));
    expect(chiamate.find((c) => c.metodo === 'PUT')!.corpo).toEqual({ limitePagamenti: 'GIORNATA' });
  });

  it('senza «Impostazioni» (sola lettura): niente maniglia, interruttore, cestino né «Aggiungi»; il limite è spento', async () => {
    sessione.utente = { ...utente, permessi: [] };
    render(Annullamenti);
    await screen.findByText('Registrato due volte');
    expect(screen.queryByLabelText('Sposta «Registrato due volte»')).toBeNull();
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Aggiungi una voce/ })).toBeNull();
    const gruppo = screen.getByRole('group', { name: 'Fino a quando si annulla un pagamento' });
    within(gruppo).getAllByRole('button').forEach((b) => expect(b).toBeDisabled());
  });
});
