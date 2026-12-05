import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mansione, Me, PostazioneGestione, Tariffa } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Postazioni from './Postazioni.svelte';
import { provaValidazioneATasto } from '../prova/validazione';

/** La pagina con un `fetch` finto che segue il contratto (ADR 0030). Dati inventati. */
type Chiamata = { metodo: string; url: string; corpo: any };
let chiamate: Chiamata[];
let mansioni: Mansione[];
let tariffe: Tariffa[];
let eliminazione: Record<string, unknown>;
let risposte: Record<string, { status: number; corpo?: unknown }>;

const post = (id: string, nome: string, ordine: number, extra: Partial<PostazioneGestione> = {}): PostazioneGestione => ({
  id, mansioneId: 'm1', nome, spazioId: null, ordine, attiva: true, soloSesso: null, oreSettimanali: 20,
  eliminabile: true, motivoBlocco: null, eliminazionePesante: false, turni: 120, turniFuturi: 0, ...extra,
});
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@example.test', nome: 'Anna', cognome: 'Prova', ruoli: [], permessi: ['ANAGRAFICHE_STAFF', 'PIANIFICAZIONE'], admin: false, deveCambiarePassword: false };

beforeEach(() => {
  chiamate = [];
  risposte = {};
  eliminazione = {};
  localStorage.clear();
  mansioni = [{
    id: 'm1', impiantoId: 'i1', codice: 'ASS', nome: 'Assistente spogliatoio', voceFoglioOre: null, coordinatori: [],
    eliminabile: true, motivoBlocco: null, eliminazionePesante: false, turni: 840,
    postazioni: [
      post('p1', 'Spogliatoio M · Postazione 1', 1),
      post('p2', 'Spogliatoio M · Postazione 2', 2, { eliminazionePesante: true, turniFuturi: 12 }),
      post('p3', 'Atrio · Banco', 3),
    ],
  }];
  tariffe = [{ id: 't1', mansioneId: 'm1', mansione: 'Assistente spogliatoio', persona: null, euroOra: 9, dal: '2026-01-01', al: null }];
  sessione.utente = utente;
  sessione.pronto = true;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url, corpo });
    const r = risposte[`${m} ${url}`];
    if (r) return json(r.status, r.corpo);
    if (m === 'GET' && url === '/api/staff/mansioni') return json(200, mansioni);
    if (m === 'GET' && url === '/api/staff/tariffe') return json(200, tariffe);
    if (m === 'GET' && url === '/api/staff/spazi') return json(200, []);
    if (m === 'GET' && url === '/api/staff/impianti') return json(200, [{ id: 'i1', nome: 'Piscina' }]);
    if (m === 'GET' && url === '/api/foglio-ore/voci') return json(200, []);
    if (m === 'GET' && url === '/api/staff/persone') return json(200, [{ id: 'x1', nome: 'Giulia Rossi' }]);
    const el = url.match(/^\/api\/staff\/postazioni\/([^/]+)\/eliminazione$/)?.[1];
    if (m === 'GET' && el) return json(200, eliminazione[el]);
    if (m === 'PUT' && url === '/api/staff/postazioni/ordine') {
      mansioni = [{ ...mansioni[0], postazioni: (corpo.ids as string[]).map((id, i) => ({ ...mansioni[0].postazioni.find((p) => p.id === id)!, ordine: i + 1 })) }];
      return json(200, mansioni);
    }
    const id = url.match(/^\/api\/staff\/postazioni\/([^/?]+)/)?.[1];
    if (m === 'PUT' && id) return json(200, { postazione: { ...mansioni[0].postazioni.find((p) => p.id === id)!, ...corpo }, turniFuturi: 12 });
    if (m === 'DELETE' && id) {
      mansioni = [{ ...mansioni[0], postazioni: mansioni[0].postazioni.filter((p) => p.id !== id) }];
      return json(204);
    }
    return json(200, {});
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
});

const pronta = () => screen.findByLabelText('Sposta «Spogliatoio M · Postazione 1»');

describe('Mansioni e tariffe – pagina', () => {
  it('parte dalla vista Elenco: maniglia, nome nell\'area, interruttore e cestino sulla riga', async () => {
    render(Postazioni);
    await pronta();
    expect(screen.getByRole('group', { name: 'Come mostrare le postazioni' })).toBeInTheDocument();
    expect(screen.getAllByText('Postazione 1').length).toBeGreaterThan(0);
    expect(screen.getByRole('switch', { name: 'Acceso: «Spogliatoio M · Postazione 1»' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elimina «Spogliatoio M · Postazione 1»' })).toBeInTheDocument();
    expect(screen.getAllByText('20 h da coprire').length).toBeGreaterThan(0);
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
  });

  it('lo switch cambia vista e ricorda la scelta; in Tessere il foglio ha «Ordine nell\'area» e il cestino', async () => {
    const u = userEvent.setup();
    render(Postazioni);
    await pronta();
    await u.click(screen.getByRole('button', { name: 'Tessere' }));
    expect(screen.queryByLabelText('Sposta «Spogliatoio M · Postazione 1»')).toBeNull();
    expect(localStorage.getItem('leone:a1:vista-postazioni')).toBe('tessere');
    await u.click(screen.getByRole('button', { name: 'Spogliatoio M · Postazione 1' }));
    const f = screen.getByRole('dialog', { name: 'Spogliatoio M · Postazione 1' });
    expect(within(f).getByText("Ordine nell'area")).toBeInTheDocument();
    expect(within(f).getByText('questa')).toBeInTheDocument();
    expect(within(f).getByRole('button', { name: 'Elimina la postazione' })).toBeInTheDocument();
  });

  it('il riordino in un\'area manda una sola PUT con tutte le postazioni dell\'impianto', async () => {
    render(Postazioni);
    const maniglia = await pronta();
    maniglia.focus();
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(chiamate.filter((c) => c.url === '/api/staff/postazioni/ordine')).toHaveLength(1));
    expect(chiamate.find((c) => c.url === '/api/staff/postazioni/ordine')!.corpo).toEqual({ ids: ['p2', 'p1', 'p3'] });
  });

  it('l\'interruttore manda i dati salvati con `attiva` cambiato', async () => {
    render(Postazioni);
    await pronta();
    await userEvent.click(screen.getByRole('switch', { name: 'Acceso: «Spogliatoio M · Postazione 1»' }));
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'PUT' && c.url === '/api/staff/postazioni/p1')).toBe(true));
    expect(chiamate.find((c) => c.url === '/api/staff/postazioni/p1')!.corpo).toEqual({ nome: 'Spogliatoio M · Postazione 1', spazioId: null, attiva: false, soloSesso: null, oreSettimanali: 20 });
  });

  it('cestino senza conseguenze: «Elimina?» e poi il messaggio con i turni nello storico', async () => {
    const u = userEvent.setup();
    render(Postazioni);
    await pronta();
    await u.click(screen.getByRole('button', { name: 'Elimina «Spogliatoio M · Postazione 1»' }));
    await u.click(screen.getByRole('button', { name: /^Elimina\?/ }));
    expect(await screen.findByText('«Spogliatoio M · Postazione 1» eliminata: i suoi 120 turni restano nello storico.')).toBeInTheDocument();
    expect(chiamate.some((c) => c.metodo === 'DELETE' && c.url === '/api/staff/postazioni/p1')).toBe(true);
  });

  it('cestino con conseguenze: la finestra con i testi del server, poi DELETE ?pesante=true', async () => {
    eliminazione.p2 = { nome: 'Spogliatoio M · Postazione 2', pesante: true, bloccata: false, motivoBlocco: null, turniPassati: 120, turniFuturi: 12, turniFuturiAssegnati: 9, richiesteAperte: 2, righeSettimaneTipo: 4,
      conseguenze: ['12 turni da oggi in poi verranno annullati: 9 assegnati e 3 scoperti', '2 richieste aperte verranno chiuse'] };
    const u = userEvent.setup();
    render(Postazioni);
    await pronta();
    await u.click(screen.getByRole('button', { name: 'Elimina «Spogliatoio M · Postazione 2»…' }));
    const f = await screen.findByRole('alertdialog', { name: 'Eliminare la postazione «Spogliatoio M · Postazione 2»?' });
    expect(within(f).getByText('12 turni da oggi in poi verranno annullati: 9 assegnati e 3 scoperti')).toBeInTheDocument();
    expect(chiamate.some((c) => c.metodo === 'DELETE')).toBe(false);
    const rosso = await within(f).findByRole('button', { name: 'Elimina la postazione' }, { timeout: 7000 });
    await u.click(rosso);
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'DELETE' && c.url === '/api/staff/postazioni/p2?pesante=true')).toBe(true));
  }, 15000);

  it('il foglio della tariffa ha «Aggiungi un\'eccezione» e nessun cestino', async () => {
    const u = userEvent.setup();
    render(Postazioni);
    await pronta();
    await u.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = screen.getByRole('dialog', { name: 'Assistente spogliatoio' });
    expect(within(f).getByRole('button', { name: "Aggiungi un'eccezione" })).toBeInTheDocument();
    expect(within(f).queryByRole('button', { name: /Elimina/ })).toBeNull();
    expect(within(f).getByRole('button', { name: /^Correggi la tariffa di/ })).toBeInTheDocument();
  });

  it('la tariffa sbagliata non è annunciata: messaggio senza role e aria-describedby sul campo, solo mentre il messaggio c\'è', async () => {
    const u = userEvent.setup();
    render(Postazioni);
    await pronta();
    await u.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = screen.getByRole('dialog', { name: 'Assistente spogliatoio' });
    await u.click(within(f).getByRole('button', { name: /^Correggi la tariffa di/ }));
    await provaValidazioneATasto(await within(f).findByLabelText("€ all'ora"), 'abc', '9,50', /^Scrivi la tariffa in euro/);
  });

  it('il foglio della mansione mostra i coordinatori come elenco e il cestino «Elimina la mansione»', async () => {
    mansioni[0].coordinatori = [{ id: 'x1', nome: 'Giulia Rossi' }];
    const u = userEvent.setup();
    render(Postazioni);
    await pronta();
    await u.click(screen.getByRole('button', { name: 'Modifica la mansione «Assistente spogliatoio»' }));
    const f = screen.getByRole('dialog', { name: 'Assistente spogliatoio' });
    expect(within(f).getByRole('button', { name: 'Rimuovi Giulia Rossi dai coordinatori' })).toBeInTheDocument();
    expect(within(f).getByRole('button', { name: 'Elimina la mansione' })).toBeInTheDocument();
    expect(within(f).queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('in sola lettura (eliminabile null) niente maniglia, interruttore, cestino né «Aggiungi»', async () => {
    sessione.utente = { ...utente, permessi: ['PIANIFICAZIONE'] };
    mansioni[0] = { ...mansioni[0], eliminabile: null, eliminazionePesante: null, postazioni: mansioni[0].postazioni.map((p) => ({ ...p, eliminabile: null })) };
    mansioni[0].postazioni[0].attiva = false;
    render(Postazioni);
    await screen.findAllByText('Postazione 1');
    expect(screen.queryByLabelText(/^Sposta/)).toBeNull();
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Elimina/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Aggiungi/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nuova area…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nuova mansione…' })).toBeNull();
    expect(screen.getByText('Spento')).toBeInTheDocument();
  });

  it('mansione senza postazioni ma con coordinatori: la finestra aggiunge la riga di chi resta senza gruppi', async () => {
    mansioni[0] = { ...mansioni[0], eliminazionePesante: true, coordinatori: [{ id: 'x1', nome: 'Paola Rossi' }] };
    risposte['GET /api/staff/mansioni/m1/eliminazione'] = { status: 200, corpo: {
      nome: 'Assistente spogliatoio', pesante: true, bloccata: false, motivoBlocco: null, postazioni: 3, nomiPostazioni: [], turniPassati: 840, turniFuturi: 0, turniFuturiAssegnati: 0,
      richiesteAperte: 0, righeSettimaneTipo: 0, tariffe: 1, coordinatori: 1, coordinatoriSenzaGruppi: ['Paola Rossi'], conseguenze: ['Le sue 3 postazioni vengono eliminate'] } };
    const u = userEvent.setup();
    render(Postazioni);
    await pronta();
    await u.click(screen.getByRole('button', { name: 'Modifica la mansione «Assistente spogliatoio»' }));
    await u.click(within(screen.getByRole('dialog', { name: 'Assistente spogliatoio' })).getByRole('button', { name: 'Elimina la mansione…' }));
    const f = await screen.findByRole('alertdialog', { name: 'Eliminare la mansione «Assistente spogliatoio»?' });
    expect(within(f).getByText('Le sue 3 postazioni vengono eliminate')).toBeInTheDocument();
    expect(within(f).getByText('Paola Rossi resterà senza gruppi e non vedrà più le ore dello staff.')).toBeInTheDocument();
  });

  it('il foglio avvisa se si toglie l\'unico gruppo di un coordinatore, non se coordina anche un\'altra mansione', async () => {
    mansioni[0] = { ...mansioni[0], coordinatori: [{ id: 'x7', nome: 'Paola Rossi' }, { id: 'x2', nome: 'Luca Neri' }] };
    mansioni.push({ ...mansioni[0], id: 'm2', codice: 'BAG', nome: 'Bagnino', postazioni: [], coordinatori: [{ id: 'x2', nome: 'Luca Neri' }] });
    const u = userEvent.setup();
    render(Postazioni);
    await pronta();
    await u.click(screen.getAllByRole('button', { name: 'Modifica la mansione «Assistente spogliatoio»' })[0]);
    const f = screen.getByRole('dialog', { name: 'Assistente spogliatoio' });
    expect(within(f).queryByText(/Resterà senza gruppi/)).toBeNull();
    await u.click(within(f).getByRole('button', { name: 'Rimuovi Luca Neri dai coordinatori' }));
    await u.click(within(f).getByRole('button', { name: /^Rimuovi\?/ }));
    expect(within(f).queryByText(/Resterà senza gruppi/)).toBeNull();
    await u.click(within(f).getByRole('button', { name: 'Rimuovi Paola Rossi dai coordinatori' }));
    await u.click(within(f).getByRole('button', { name: /^Rimuovi\?/ }));
    expect(within(f).getByText('Resterà senza gruppi: non vedrà più le ore dello staff.')).toBeInTheDocument();
  });

  it('con la sola PIANIFICAZIONE: riga «Per cambiarle serve il permesso», niente modifiche', async () => {
    sessione.utente = { ...utente, permessi: ['PIANIFICAZIONE'] };
    mansioni[0] = { ...mansioni[0], eliminabile: null, eliminazionePesante: null, postazioni: mansioni[0].postazioni.map((p) => ({ ...p, eliminabile: null })) };
    render(Postazioni);
    await screen.findAllByText('Postazione 1');
    expect(await screen.findByText('Per cambiarle serve il permesso «Anagrafiche staff».')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuova mansione…' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Elimina/ })).toBeNull();
  });

  it('con ANAGRAFICHE_STAFF la riga di sola lettura non c\'è', async () => {
    render(Postazioni);
    await pronta();
    expect(screen.queryByText(/Per cambiarle serve il permesso/)).toBeNull();
  });
});
