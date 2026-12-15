import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '../lib/api';
import { leggiPreferenza } from '../lib/preferenze';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import { provaValidazioneATasto } from '../prova/validazione';
import Postazioni from './Postazioni.svelte';

type Chiamata = { metodo: string; url: string; corpo: any };

let chiamate: Chiamata[];
let mansioni: any[];
let tariffe: any[];
let eliminazioniP: Record<string, any>;
let eliminazioniM: Record<string, any>;
let forzate: Record<string, { status: number; corpo?: unknown }>;
let turniFuturiAlSalvataggio: number;
let seq: number;

const spazi = [
  { id: 's1', impiantoId: 'i1', nome: 'Spogliatoio maschile', tipo: 'SPOGLIATOIO' },
  { id: 's2', impiantoId: 'i1', nome: 'Spogliatoio femminile', tipo: 'SPOGLIATOIO' },
];
const impianti = [{ id: 'i1', nome: 'Piscina' }];
const personale = [{ id: 'pe1', nome: 'Giulia Rossi', sesso: 'F' }, { id: 'pe2', nome: 'Luca Verdi', sesso: 'M' }, { id: 'pe3', nome: 'Marta Neri', sesso: 'F' }];

const pz = (id: string, mansioneId: string, nome: string, ordine: number, extra: Record<string, unknown> = {}) => ({
  id, mansioneId, nome, spazioId: 's1', ordine, attiva: true, soloSesso: null, oreSettimanali: 20,
  eliminabile: true, motivoBlocco: null, eliminazionePesante: false, turni: 120, turniFuturi: 0, ...extra,
});

const NOME_P2 = 'Spogliatoio M · Postazione 2';
const NOME_P3 = 'Spogliatoio M · Postazione 3';

function dati() {
  mansioni = [
    {
      id: 'm1', impiantoId: 'i1', codice: 'ASSISTENTE', nome: 'Assistente spogliatoio', voceFoglioOre: 'Assistenti',
      coordinatori: [{ id: 'pe1', nome: 'Giulia Rossi' }], eliminabile: true, motivoBlocco: null, eliminazionePesante: true, turni: 840,
      postazioni: [
        pz('p1', 'm1', 'Spogliatoio M · Postazione 1', 1, { soloSesso: 'M' }),
        pz('p2', 'm1', NOME_P2, 2, { soloSesso: 'M', eliminazionePesante: true, turniFuturi: 12 }),
        pz('p3', 'm1', NOME_P3, 3, { soloSesso: 'M' }),
        pz('p4', 'm1', 'Spogliatoio F · Postazione 1', 4, { soloSesso: 'F', spazioId: 's2', oreSettimanali: 7.5 }),
        pz('p5', 'm1', 'Spogliatoio F · Postazione 2', 5, { soloSesso: 'F', spazioId: 's2', oreSettimanali: 7.5 }),
        pz('p6', 'm1', 'Atrio', 6, { attiva: false, spazioId: null, oreSettimanali: null, turni: 0 }),
      ],
    },
    {
      id: 'm2', impiantoId: 'i1', codice: 'BAGNINO', nome: 'Bagnino', voceFoglioOre: null, coordinatori: [],
      eliminabile: true, motivoBlocco: null, eliminazionePesante: true, turni: 10,
      postazioni: [pz('p7', 'm2', 'Vasca grande · Bagnino 1', 7, { spazioId: null, oreSettimanali: 30 })],
    },
    {
      id: 'm3', impiantoId: 'i1', codice: 'SEGRETERIA', nome: 'Segreteria', voceFoglioOre: null, coordinatori: [],
      eliminabile: true, motivoBlocco: null, eliminazionePesante: false, turni: 0, postazioni: [],
    },
  ];
  tariffe = [
    { id: 't1', mansioneId: 'm1', mansione: 'Assistente spogliatoio', persona: null, euroOra: 9, dal: '2020-09-01', al: null },
    { id: 't2', mansioneId: 'm1', mansione: 'Assistente spogliatoio', persona: { id: 'pe1', nome: 'Giulia Rossi' }, euroOra: 10.5, dal: '2021-03-01', al: null },
  ];
  eliminazioniP = {
    p2: {
      nome: NOME_P2, pesante: true, bloccata: false, motivoBlocco: null, turniPassati: 120, turniFuturi: 12, turniFuturiAssegnati: 9,
      richiesteAperte: 2, righeSettimaneTipo: 4,
      conseguenze: ['12 turni da oggi in poi verranno annullati: 9 assegnati e 3 scoperti', '2 richieste aperte verranno chiuse',
        '4 righe delle settimane tipo spariscono', `120 turni passati restano nello storico con il nome «${NOME_P2}»`],
    },
  };
  eliminazioniM = {
    m1: {
      nome: 'Assistente spogliatoio', pesante: true, bloccata: false, motivoBlocco: null, postazioni: 6, nomiPostazioni: [], turniPassati: 840,
      turniFuturi: 12, turniFuturiAssegnati: 9, richiesteAperte: 2, righeSettimaneTipo: 4, tariffe: 2, coordinatori: 1,
      conseguenze: ['6 postazioni si eliminano (Spogliatoio M · Postazione 1, Spogliatoio M · Postazione 2, Spogliatoio M · Postazione 3 e altre 3)',
        '12 turni da oggi in poi verranno annullati: 9 assegnati e 3 scoperti', '1 coordinatore non coordina più il gruppo',
        '2 tariffe restano nello storico: ore e compensi dei mesi passati non cambiano',
        '840 turni passati restano nello storico con il nome «Assistente spogliatoio»'],
    },
  };
}

const utente = (permessi: Me['permessi']): Me => ({
  accountId: 'a1', personaId: 'p1', email: 'prova@example.test', nome: 'Anna', cognome: 'Prova',
  ruoli: [], permessi, admin: false, deveCambiarePassword: false,
});
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

const ordinate = (m: any) => ({ ...m, postazioni: [...m.postazioni].sort((a: any, b: any) => a.ordine - b.ordine) });
const larga0 = schermo.larga;

beforeEach(() => {
  chiamate = [];
  forzate = {};
  turniFuturiAlSalvataggio = 0;
  seq = 0;
  dati();
  localStorage.clear();
  sessione.utente = utente(['ANAGRAFICHE_STAFF', 'PIANIFICAZIONE']);
  sessione.pronto = true;

  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url, corpo });
    const f = forzate[`${m} ${url}`];
    if (f) return json(f.status, f.corpo);

    if (m === 'GET') {
      if (url === '/api/staff/mansioni') return json(200, mansioni.map(ordinate));
      if (url === '/api/staff/tariffe') return json(200, tariffe);
      if (url === '/api/staff/spazi') return json(200, spazi);
      if (url === '/api/staff/impianti') return json(200, impianti);
      if (url === '/api/staff/persone') return json(200, personale);
      if (url === '/api/foglio-ore/voci') return json(200, ['Assistenti', 'Bagnini']);
      const ep = url.match(/^\/api\/staff\/postazioni\/([^/]+)\/eliminazione$/)?.[1];
      if (ep) return eliminazioniP[ep] ? json(200, eliminazioniP[ep]) : json(404, { detail: 'Postazione non trovata.' });
      const em = url.match(/^\/api\/staff\/mansioni\/([^/]+)\/eliminazione$/)?.[1];
      if (em) return eliminazioniM[em] ? json(200, eliminazioniM[em]) : json(404, { detail: 'Mansione non trovata.' });
      return json(200, []);
    }

    if (m === 'PUT' && url === '/api/staff/postazioni/ordine') {
      const ids = corpo.ids as string[];
      mansioni = mansioni.map((x) => ({ ...x, postazioni: x.postazioni.map((p: any) => ({ ...p, ordine: ids.indexOf(p.id) + 1 })) }));
      return json(200, mansioni.map(ordinate));
    }
    const idP = url.match(/^\/api\/staff\/postazioni\/([^/?]+)(\?.*)?$/)?.[1];
    if (idP && m === 'PUT') {
      let nuova: any;
      mansioni = mansioni.map((x) => ({ ...x, postazioni: x.postazioni.map((p: any) => (p.id === idP ? (nuova = { ...p, ...corpo }) : p)) }));
      return json(200, { postazione: nuova, turniFuturi: turniFuturiAlSalvataggio });
    }
    if (idP && m === 'DELETE') {
      mansioni = mansioni.map((x) => ({ ...x, postazioni: x.postazioni.filter((p: any) => p.id !== idP) }));
      return json(204);
    }
    const nuovaP = url.match(/^\/api\/staff\/mansioni\/([^/]+)\/postazioni$/)?.[1];
    if (nuovaP && m === 'POST') {
      const creata = pz(`p-nuova-${++seq}`, nuovaP, corpo.nome, 99 + seq, { ...corpo, turni: 0 });
      mansioni = mansioni.map((x) => (x.id === nuovaP ? { ...x, postazioni: [...x.postazioni, creata] } : x));
      return json(201, creata);
    }
    if (m === 'POST' && url === '/api/staff/mansioni') {
      const creata = { id: `m-nuova-${++seq}`, impiantoId: corpo.impiantoId, codice: 'NUOVA', nome: corpo.nome, voceFoglioOre: corpo.voceFoglioOre, coordinatori: [], postazioni: [], eliminabile: true, motivoBlocco: null, eliminazionePesante: false, turni: 0 };
      mansioni = [...mansioni, creata];
      return json(201, creata);
    }
    const idM = url.match(/^\/api\/staff\/mansioni\/([^/?]+)(\?.*)?$/)?.[1];
    if (idM && m === 'PUT') {
      let x: any;
      mansioni = mansioni.map((k) => (k.id === idM ? (x = { ...k, nome: corpo.nome, voceFoglioOre: corpo.voceFoglioOre, coordinatori: (corpo.coordinatori ?? []).map((id: string) => personale.find((p) => p.id === id)) }) : k));
      return json(200, x);
    }
    if (idM && m === 'DELETE') { mansioni = mansioni.filter((k) => k.id !== idM); return json(204); }

    if (m === 'POST' && url === '/api/staff/tariffe') {
      const t = { id: `t-nuova-${++seq}`, mansione: 'x', persona: corpo.personaId ? personale.find((p) => p.id === corpo.personaId) : null, euroOra: corpo.euroOra, dal: corpo.dal, al: null, mansioneId: corpo.mansioneId };
      tariffe = [...tariffe, t];
      return json(201, t);
    }
    const idT = url.match(/^\/api\/staff\/tariffe\/([^/]+)$/)?.[1];
    if (idT && m === 'PUT') {
      tariffe = tariffe.map((t) => (t.id === idT ? { ...t, euroOra: corpo.euroOra, al: corpo.al } : t));
      return json(200, tariffe.find((t) => t.id === idT));
    }
    return json(200, {});
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
  location.hash = '';
  localStorage.clear();
  schermo.larga = larga0;
});

const chiamateA = (metodo: string, url: string) => chiamate.filter((c) => c.metodo === metodo && c.url === url);
const scritture = () => chiamate.filter((c) => c.metodo !== 'GET');
const deleteUrl = () => chiamate.filter((c) => c.metodo === 'DELETE').map((c) => c.url);
const attendi = async () => { await screen.findByRole('heading', { name: 'Assistente spogliatoio' }); await screen.findByText('Nessuna postazione.'); };
const attendiElenco = async () => { await attendi(); await screen.findByLabelText('Sposta «Spogliatoio M · Postazione 1»'); };
const maniglie = () => screen.queryAllByLabelText(/^Sposta «/).map((e) => e.getAttribute('aria-label')!.replace(/^Sposta «|»$/g, ''));
const riga = (nome: string, radice: HTMLElement | Document = document) => within(radice as HTMLElement).getByLabelText(`Sposta «${nome}»`).closest('li') as HTMLElement;
const vistaTessere = async (user: ReturnType<typeof userEvent.setup>) => { await user.click(screen.getByRole('button', { name: 'Tessere' })); await waitFor(() => expect(maniglie()).toEqual([])); };
const campo = (radice: HTMLElement, rx: RegExp): HTMLInputElement => {
  const trovati = within(radice).getAllByLabelText(rx) as HTMLElement[];
  const tipi = ['INPUT', 'SELECT', 'TEXTAREA'];
  let c = trovati.find((e) => tipi.includes(e.tagName));
  if (!c) c = trovati.map((e) => e.closest('label')?.querySelector<HTMLElement>('input, select, textarea')).find(Boolean) ?? undefined;
  if (!c) throw new Error(`Nessun campo con l'etichetta ${rx}: trovati ${trovati.map((e) => e.tagName).join(', ')}`);
  return c as HTMLInputElement;
};
const testoIntero = (t: string) => screen.getAllByText((_, el) => !!el && el.textContent?.replace(/\s+/g, ' ').trim() === t && ![...el.children].some((c) => c.textContent?.replace(/\s+/g, ' ').trim() === t));
const finestraPesante = () => screen.findByRole('alertdialog');
const aspettaRosso = async (f: HTMLElement, nome: RegExp) => {
  const base = nome.source.replace(/^\^|\$$/g, '');
  const rosso = within(f).getByRole('button', { name: new RegExp(`^${base}( \\(\\d+\\))?$`) });
  await waitFor(() => expect(rosso).toBeEnabled(), { timeout: 7000 });
  return rosso;
};

describe('Mansioni – intestazione, struttura e sola lettura', () => {
  it('titoli, pulsanti, switch Elenco/Tessere, riassunto, modifica mansione, nessuna colonna destra né vecchi pulsanti', async () => {
    render(Postazioni);
    await attendiElenco();
    for (const n of ['Assistente spogliatoio', 'Bagnino', 'Segreteria']) expect(screen.getByRole('heading', { name: n })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Come mostrare le postazioni' })).toBeInTheDocument();
    const elenco = screen.getByRole('button', { name: 'Elenco' });
    const nuova = screen.getByRole('button', { name: /Nuova mansione/ });
    expect(elenco.compareDocumentPosition(nuova) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(nuova).toHaveClass('btn', 'btn-primary');
    expect(screen.getAllByRole('button', { name: /Nuova area/ })[0]).toHaveClass('btn', 'btn-sm', 'btn-secondary');
    expect(screen.getByText('6 postazioni')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Modifica la mansione «Assistente spogliatoio»' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Modifica la mansione «Bagnino»' })).toBeTruthy();
    expect(screen.queryByText('Come funziona')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.lato-p')).toBeNull();
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
    expect(screen.queryByText(/Per cambiarle serve il permesso/)).toBeNull();
  });

  it('con la sola PIANIFICAZIONE (sola lettura): avviso permesso, «Spento», nessun controllo di modifica', async () => {
    sessione.utente = utente(['PIANIFICAZIONE']);
    mansioni = mansioni.map((m) => ({
      ...m, eliminabile: null, eliminazionePesante: null,
      postazioni: m.postazioni.map((p: any) => ({ ...p, eliminabile: null })),
    }));
    render(Postazioni);
    await screen.findAllByText('Postazione 1');
    expect(await screen.findByText('Per cambiarle serve il permesso «Anagrafiche staff».')).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Sposta/)).toBeNull();
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Elimina/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Aggiungi/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nuova area…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nuova mansione…' })).toBeNull();
    expect(screen.getByText('Spento')).toBeInTheDocument();
  });
});

describe('Vista Elenco (predefinita) – righe, riordino e interruttore', () => {
  it('parte in Elenco: maniglia/interruttore/cestino col nome intero, riga col nome nell\'area, riassunto, aree riservate e «Aggiungi»', async () => {
    render(Postazioni);
    await attendiElenco();
    expect(screen.getByRole('button', { name: 'Elenco' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Tessere' })).toHaveAttribute('aria-pressed', 'false');
    expect(maniglie()).toEqual(['Spogliatoio M · Postazione 1', NOME_P2, NOME_P3, 'Spogliatoio F · Postazione 1', 'Spogliatoio F · Postazione 2', 'Atrio', 'Vasca grande · Bagnino 1']);
    const r1 = riga('Spogliatoio M · Postazione 1');
    expect(within(r1).getByText('Postazione 1')).toBeTruthy();
    expect(within(r1).queryByText('Spogliatoio M · Postazione 1')).toBeNull();
    expect(within(r1).getByText('20 h da coprire · Spogliatoio maschile')).toBeTruthy();
    expect(within(riga('Spogliatoio F · Postazione 1')).getByText('7,5 h da coprire · Spogliatoio femminile')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Acceso: «Spogliatoio M · Postazione 1»' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Acceso: «Atrio»' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: 'Elimina «Spogliatoio M · Postazione 1»' })).toBeTruthy();
    expect(screen.getByText(/solo uomini/)).toBeTruthy();
    expect(screen.getByText(/solo donne/)).toBeTruthy();
    expect(screen.getByText('Nessuna postazione.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Aggiungi una postazione/ }).length).toBeGreaterThanOrEqual(5);
  });

  it('riordino: UNA PUT /ordine con tutte le postazioni; bordi d\'area rispettati; 500 ripristina', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    screen.getByLabelText('Sposta «Spogliatoio M · Postazione 1»').focus();
    await user.keyboard('{ArrowUp}');
    expect(chiamateA('PUT', '/api/staff/postazioni/ordine')).toHaveLength(0);

    screen.getByLabelText(`Sposta «${NOME_P3}»`).focus();
    await user.keyboard('{ArrowDown}');
    expect(chiamateA('PUT', '/api/staff/postazioni/ordine')).toHaveLength(0);

    screen.getByLabelText('Sposta «Spogliatoio M · Postazione 1»').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/ordine')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/postazioni/ordine')[0].corpo).toEqual({ ids: ['p2', 'p1', 'p3', 'p4', 'p5', 'p6', 'p7'] });
    await waitFor(() => expect(maniglie().slice(0, 3)).toEqual([NOME_P2, 'Spogliatoio M · Postazione 1', NOME_P3]));
    expect(scritture()).toHaveLength(1);

    forzate['PUT /api/staff/postazioni/ordine'] = { status: 500 };
    screen.getByLabelText(`Sposta «${NOME_P2}»`).focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/ordine')).toHaveLength(2));
    await waitFor(() => expect(maniglie().slice(0, 3)).toEqual([NOME_P2, 'Spogliatoio M · Postazione 1', NOME_P3]));
  });

  it('interruttore: spegne e riaccende subito con PUT dei dati salvati, senza barra di salvataggio', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('switch', { name: 'Acceso: «Spogliatoio M · Postazione 1»' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/p1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/postazioni/p1')[0].corpo).toMatchObject({
      nome: 'Spogliatoio M · Postazione 1', spazioId: 's1', attiva: false, soloSesso: 'M', oreSettimanali: 20,
    });
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Acceso: «Spogliatoio M · Postazione 1»' })).toHaveAttribute('aria-checked', 'false'));
    expect(screen.queryByText(/da salvare/)).toBeNull();

    await user.click(screen.getByRole('switch', { name: 'Acceso: «Atrio»' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/p6')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/postazioni/p6')[0].corpo).toMatchObject({ nome: 'Atrio', attiva: true });
  });
});

describe('Eliminare una postazione (due tocchi e finestra pesante)', () => {
  it('senza conseguenze: due tocchi, DELETE senza «pesante», messaggi per molti/1/0 turni nello storico', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: `Elimina «${NOME_P3}»` }));
    expect(screen.getByRole('button', { name: /Elimina\?/ })).toBeTruthy();
    expect(deleteUrl()).toEqual([]);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(deleteUrl()).toEqual(['/api/staff/postazioni/p3']));
    await waitFor(() => expect(screen.queryByLabelText(`Sposta «${NOME_P3}»`)).toBeNull());
    expect(await screen.findByText('«Spogliatoio M · Postazione 3» eliminata: i suoi 120 turni restano nello storico.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Elimina «Atrio»' }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    expect(await screen.findByText('«Atrio» eliminata.')).toBeTruthy();

    cleanup();
    dati();
    mansioni[0].postazioni[5] = { ...mansioni[0].postazioni[5], turni: 1 };
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: 'Elimina «Atrio»' }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    expect(await screen.findByText('«Atrio» eliminata: il suo turno resta nello storico.')).toBeTruthy();
  });

  it('409 al secondo tocco senza «pesante»: compare sotto la riga e la riga resta', async () => {
    forzate['DELETE /api/staff/postazioni/p3'] = { status: 409, corpo: { detail: 'Non si può eliminare così: «Spogliatoio M · Postazione 3» ha 1 turno da adesso in poi.\nUsa di nuovo il cestino: si apre la finestra con le conseguenze.' } };
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: `Elimina «${NOME_P3}»` }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await screen.findByText('Non si può eliminare così:');
    expect(screen.getByText('Usa di nuovo il cestino:')).toBeTruthy();
    expect(screen.getByLabelText(`Sposta «${NOME_P3}»`)).toBeTruthy();
  });

  it('con conseguenze: cestino «…» apre la finestra, «Annulla» non cancella, dopo 5s DELETE ?pesante=true e messaggio', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: `Elimina «${NOME_P2}»…` }));
    const f = await finestraPesante();
    expect(chiamateA('GET', '/api/staff/postazioni/p2/eliminazione')).toHaveLength(1);
    expect(within(f).getByRole('heading', { name: `Eliminare la postazione «${NOME_P2}»?` })).toBeTruthy();
    expect(within(f).getAllByRole('listitem').map((l) => l.textContent)).toEqual(eliminazioniP.p2.conseguenze);
    expect(within(f).getByRole('button', { name: 'Elimina la postazione (5)' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Elimina\?/ })).toBeNull();
    await user.click(within(f).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(deleteUrl()).toEqual([]);

    await user.click(screen.getByRole('button', { name: `Elimina «${NOME_P2}»…` }));
    const f2 = await finestraPesante();
    await user.click(await aspettaRosso(f2, /^Elimina la postazione$/));
    await waitFor(() => expect(deleteUrl()).toEqual(['/api/staff/postazioni/p2?pesante=true']));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.queryByLabelText(`Sposta «${NOME_P2}»`)).toBeNull();
    expect(await screen.findByText(`«${NOME_P2}» eliminata: i suoi 120 turni restano nello storico.`)).toBeTruthy();
  }, 15000);

  it('409 dalla finestra pesante: resta aperta con il messaggio a due righe', async () => {
    forzate['DELETE /api/staff/postazioni/p2?pesante=true'] = { status: 409, corpo: { detail: 'Non si può eliminare: qualcosa è cambiato.\nRiprova dal cestino.' } };
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: `Elimina «${NOME_P2}»…` }));
    const f = await finestraPesante();
    await user.click(await aspettaRosso(f, /^Elimina la postazione$/));
    await within(f).findByText(/qualcosa è cambiato\./);
    expect(within(f).getByText(/Riprova dal cestino\./)).toBeTruthy();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByLabelText(`Sposta «${NOME_P2}»`)).toBeTruthy();
  }, 15000);
});

describe('Il foglio della postazione, nuova postazione e nuova area', () => {
  const apri = async (user: ReturnType<typeof userEvent.setup>, nome = 'Spogliatoio M · Postazione 1') => {
    await user.click(within(riga(nome)).getByText(nome.split(' · ')[1] ?? nome));
    return screen.findByRole('dialog', { name: nome });
  };

  it('struttura del foglio, accessibilità delle etichette, validazione ore/nome, salvataggio con virgola e «Annulla»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user);
    expect(within(f).getByRole('heading', { name: 'Spogliatoio M · Postazione 1' })).toBeTruthy();
    expect(scritture()).toHaveLength(0);
    const interruttore = within(f).getByRole('switch', { name: 'Acceso: «Spogliatoio M · Postazione 1»' });
    expect(interruttore).toHaveAttribute('aria-checked', 'true');
    const nome = campo(f, /^Nome/);
    expect(nome.value).toBe('Spogliatoio M · Postazione 1');
    expect(interruttore.compareDocumentPosition(nome) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const rx of [/^Nome/, /^Spazio/, /Ore da coprire a settimana/]) {
      const trovati = within(f).getAllByLabelText(rx) as HTMLElement[];
      expect(trovati.some((e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.tagName))).toBe(true);
    }
    expect(within(f).getByRole('button', { name: 'Solo uomini' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(f).getByRole('button', { name: 'Tutti' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(f).getByRole('button', { name: 'Solo donne' })).toBeTruthy();
    expect(within(f).queryByText(/Ordine nell'area/)).toBeNull();
    expect(within(f).getByRole('button', { name: /^Elimina la postazione/ })).toBeTruthy();
    expect(within(f).getByRole('button', { name: 'Salva la postazione' })).toBeDisabled();

    const ore = campo(f, /Ore da coprire a settimana/);
    expect(ore.value).toBe('20');
    for (const v of ['0', '169']) {
      await user.clear(ore);
      await user.type(ore, v);
      expect(within(f).getByRole('button', { name: 'Salva la postazione' })).toBeDisabled();
    }
    await user.clear(nome);
    expect(within(f).getByRole('button', { name: 'Salva la postazione' })).toBeDisabled();
    await user.click(within(f).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(scritture()).toHaveLength(0);

    const f2 = await apri(user);
    const ore2 = campo(f2, /Ore da coprire a settimana/);
    await user.clear(ore2);
    await user.type(ore2, '7,5');
    const salva = within(f2).getByRole('button', { name: 'Salva la postazione' });
    await waitFor(() => expect(salva).toBeEnabled());
    await user.click(salva);
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/p1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/postazioni/p1')[0].corpo).toMatchObject({ nome: 'Spogliatoio M · Postazione 1', oreSettimanali: 7.5, attiva: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText(/da salvare/)).toBeNull();
  });

  it('riquadro acceso nel foglio: agisce subito sui dati salvati (non sulla bozza), avvisa sui turni futuri; postazione spenta ha pillola «spenta»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user);
    await user.type(campo(f, /^Nome/), ' MODIFICATO');
    await user.click(within(f).getByRole('switch', { name: 'Acceso: «Spogliatoio M · Postazione 1»' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/p1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/postazioni/p1')[0].corpo).toMatchObject({ nome: 'Spogliatoio M · Postazione 1', attiva: false, oreSettimanali: 20 });
    await waitFor(() => expect(within(riga('Spogliatoio M · Postazione 1')).getByRole('switch')).toHaveAttribute('aria-checked', 'false'));
    await user.click(within(f).getByRole('button', { name: 'Annulla' }));

    turniFuturiAlSalvataggio = 12;
    const f2 = await apri(user, NOME_P2);
    await user.click(within(f2).getByRole('switch', { name: `Acceso: «${NOME_P2}»` }));
    expect(await within(f2).findByText('Ha ancora 12 turni da oggi in poi: restano validi.')).toBeTruthy();
    await user.click(within(f2).getByRole('button', { name: 'Annulla' }));

    const f3 = await apri(user, 'Atrio');
    expect(within(f3).getByText('spenta')).toBeTruthy();
  });

  it('cestino dentro il foglio: due tocchi senza conseguenze, finestra pesante con conseguenze', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user, NOME_P3);
    await user.click(within(f).getByRole('button', { name: /^Elimina la postazione/ }));
    await user.click(within(f).getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(deleteUrl()).toEqual(['/api/staff/postazioni/p3']));
    expect(await screen.findByText(/«Spogliatoio M · Postazione 3» eliminata/)).toBeTruthy();

    const f2 = await apri(user, NOME_P2);
    await user.click(within(f2).getByRole('button', { name: /^Elimina la postazione/ }));
    const w = await finestraPesante();
    expect(within(w).getAllByRole('listitem').map((l) => l.textContent)).toEqual(eliminazioniP.p2.conseguenze);
  });

  it('«Aggiungi una postazione…» propone il nome; «Nuova area…» parte vuota e l\'interruttore resta in bozza', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getAllByRole('button', { name: /Aggiungi una postazione/ })[0]);
    const f = await screen.findByRole('dialog', { name: 'Nuova postazione' });
    expect(campo(f, /^Nome/).value).toMatch(/^Spogliatoio M · postazione 4$/i);
    expect(within(f).queryByRole('button', { name: /^Elimina la postazione/ })).toBeNull();
    expect(within(f).queryByText(/Ordine nell'area/)).toBeNull();
    await user.click(within(f).getByRole('button', { name: 'Aggiungi la postazione' }));
    await waitFor(() => expect(chiamateA('POST', '/api/staff/mansioni/m1/postazioni')).toHaveLength(1));
    expect(chiamateA('POST', '/api/staff/mansioni/m1/postazioni')[0].corpo.nome).toMatch(/^Spogliatoio M · postazione 4$/i);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getAllByRole('button', { name: /Nuova area/ })[0]);
    const f2 = await screen.findByRole('dialog', { name: 'Nuova postazione' });
    expect(campo(f2, /^Nome/).value).toBe('');
    const aggiungi = within(f2).getByRole('button', { name: 'Aggiungi la postazione' });
    expect(aggiungi).toBeDisabled();
    const sw = within(f2).getByRole('switch', { name: /^Acceso/ });
    await user.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(chiamateA('POST', '/api/staff/mansioni/m1/postazioni')).toHaveLength(1);
    await user.type(campo(f2, /^Nome/), 'Tornelli · Postazione 1');
    await waitFor(() => expect(aggiungi).toBeEnabled());
    await user.click(aggiungi);
    await waitFor(() => expect(chiamateA('POST', '/api/staff/mansioni/m1/postazioni')).toHaveLength(2));
    expect(chiamateA('POST', '/api/staff/mansioni/m1/postazioni')[1].corpo.nome).toBe('Tornelli · Postazione 1');
  });
});

describe('La tariffa', () => {
  it('riga Tariffa, mansioni senza tariffa, foglio senza cestino, accessibilità dei campi, storico e «Annulla»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    expect(screen.getAllByText('Tariffa').length).toBeGreaterThanOrEqual(1);
    expect(testoIntero('dal 01/09/2020 · 1 eccezione').length).toBeGreaterThanOrEqual(1);
    const b = screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»: 9,00\s€ all'ora$/ });
    expect(b).toHaveClass('btn', 'btn-sm', 'btn-secondary');
    expect(b.textContent).toMatch(/9,00\s€\/h/);
    expect(screen.getAllByText('manca: i compensi non si calcolano').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('button', { name: /Imposta la tariffa/ }).length).toBeGreaterThanOrEqual(1);

    await user.click(b);
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    for (const rx of [/all'ora, per tutti/, /^Dal/]) {
      const trovati = within(f).getAllByLabelText(rx) as HTMLElement[];
      expect(trovati.some((e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.tagName))).toBe(true);
    }
    expect(within(f).getByText('Nel tempo')).toBeTruthy();
    expect(within(f).getByRole('button', { name: /Aggiungi un'eccezione/ })).toBeTruthy();
    expect(within(f).queryByRole('button', { name: /Elimina|Rimuovi|Cestino/i })).toBeNull();
    expect(within(f).getByRole('button', { name: /^Correggi la tariffa di 9,00\s€ dal 01\/09\/2020$/ })).toBeTruthy();
    expect(within(f).getByRole('button', { name: /^Correggi la tariffa di 10,50\s€ dal 01\/03\/2021$/ })).toBeTruthy();
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();

    await user.click(within(f).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(scritture()).toHaveLength(0);
  });

  it('nuova tariffa (virgola, negativo invalido), correzione (PUT + validazione a tasto) ed eccezione (POST con personaId)', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    const importo = campo(f, /all'ora, per tutti/);
    await user.clear(importo);
    await user.type(importo, '-3');
    expect(within(f).getByRole('button', { name: 'Salva la tariffa' })).toBeDisabled();
    await user.clear(importo);
    await user.type(importo, '9,50');
    await fireEvent.input(campo(f, /^Dal/), { target: { value: '2026-12-01' } });
    await user.click(within(f).getByRole('button', { name: 'Salva la tariffa' }));
    await waitFor(() => expect(chiamateA('POST', '/api/staff/tariffe')).toHaveLength(1));
    expect(chiamateA('POST', '/api/staff/tariffe')[0].corpo).toEqual({ mansioneId: 'm1', personaId: null, euroOra: 9.5, dal: '2026-12-01' });

    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f2 = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    await user.click(within(f2).getByRole('button', { name: /^Correggi la tariffa di 9,00\s€ dal 01\/09\/2020$/ }));
    await provaValidazioneATasto(await within(f2).findByLabelText("€ all'ora"), 'abc', '9,50', /^Scrivi la tariffa in euro/);
    await fireEvent.input(campo(f2, /^Fino al/), { target: { value: '2026-12-31' } });
    await user.click(within(f2).getByRole('button', { name: 'Salva la correzione' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/tariffe/t1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/tariffe/t1')[0].corpo).toEqual({ euroOra: 9.5, al: '2026-12-31' });

    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f3 = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    await user.click(within(f3).getByRole('button', { name: /Aggiungi un'eccezione/ }));
    await waitFor(() => campo(f3, /^Per$/));
    const per = campo(f3, /^Per$/);
    expect(screen.getByRole('dialog', { name: 'Assistente spogliatoio' })).toBe(f3);
    const nomi = within(per).getAllByRole('option').map((o) => o.textContent).join('|');
    expect(nomi).toMatch(/Giulia Rossi/);
    expect(nomi).toMatch(/Luca Verdi/);
    await user.selectOptions(per, within(per).getByRole('option', { name: /Luca Verdi/ }));
    const importi = (within(f3).getAllByLabelText(/all'ora/) as HTMLElement[]).filter((e) => e.tagName === 'INPUT');
    const impEcc = importi[importi.length - 1] as HTMLInputElement;
    await user.clear(impEcc);
    await user.type(impEcc, '11');
    await fireEvent.input(campo(f3, /^Dal/), { target: { value: '2026-12-01' } });
    await user.click(within(f3).getByRole('button', { name: /^Salva la tariffa$/ }));
    await waitFor(() => expect(chiamateA('POST', '/api/staff/tariffe')).toHaveLength(2));
    expect(chiamateA('POST', '/api/staff/tariffe')[1].corpo).toEqual({ mansioneId: 'm1', personaId: 'pe2', euroOra: 11, dal: '2026-12-01' });
  });
});

describe('Vista Tessere', () => {
  it('cambia vista, salva la preferenza, la ricorda al rimontaggio e permette di tornare a Elenco', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    expect(screen.getByRole('button', { name: 'Tessere' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryAllByRole('switch', { name: /^Acceso: «/ })).toHaveLength(0);
    expect(screen.queryAllByRole('button', { name: /^Elimina «/ })).toHaveLength(0);
    expect(screen.getAllByText(/20 h da coprire|Spogliatoio maschile/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('spenta')).toBeTruthy();
    expect(screen.getByText('Nessuna postazione.')).toBeTruthy();
    expect(leggiPreferenza('vista-postazioni', 'x')).toBe('tessere');
    expect(localStorage.getItem('leone:a1:vista-postazioni')).toBe('tessere');
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();

    cleanup();
    render(Postazioni);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tessere' })).toHaveAttribute('aria-pressed', 'true'));
    await screen.findByRole('heading', { name: 'Assistente spogliatoio' });
    expect(maniglie()).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Elenco' }));
    await waitFor(() => expect(maniglie()).toHaveLength(7));
  });

  it('foglio da Tessere: «Ordine nell\'area» solo per postazioni salvate (non nuove), riordino PUT e nessun .mini-btn', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    await user.click(screen.getAllByRole('button', { name: /Aggiungi una postazione/ })[0]);
    const fNuova = await screen.findByRole('dialog', { name: 'Nuova postazione' });
    expect(within(fNuova).queryByText(/Ordine nell'area/)).toBeNull();
    await user.click(within(fNuova).getByRole('button', { name: 'Annulla' }));

    await user.click(screen.getAllByText('Postazione 1')[0]);
    const f = await screen.findByRole('dialog', { name: 'Spogliatoio M · Postazione 1' });
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
    expect(within(f).getByText(/Ordine nell'area/)).toBeTruthy();
    const m = (n: string) => within(f).getByLabelText(`Sposta «${n}»`);
    expect(within(f).queryAllByLabelText(/^Sposta «/).map((e) => e.getAttribute('aria-label'))).toEqual([
      'Sposta «Spogliatoio M · Postazione 1»', `Sposta «${NOME_P2}»`, `Sposta «${NOME_P3}»`,
    ]);
    expect(within(m('Spogliatoio M · Postazione 1').closest('li') as HTMLElement).getByText('questa')).toBeTruthy();
    expect(within(m(NOME_P2).closest('li') as HTMLElement).queryByText('questa')).toBeNull();
    expect(within(m(NOME_P2).closest('li') as HTMLElement).queryByRole('switch')).toBeNull();
    expect(within(m(NOME_P2).closest('li') as HTMLElement).queryByRole('button', { name: /^Elimina/ })).toBeNull();
    expect(within(f).getAllByRole('switch')).toHaveLength(1);
    expect(within(f).getByRole('button', { name: /^Elimina la postazione/ })).toBeTruthy();

    m('Spogliatoio M · Postazione 1').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/ordine')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/postazioni/ordine')[0].corpo).toEqual({ ids: ['p2', 'p1', 'p3', 'p4', 'p5', 'p6', 'p7'] });
  });

  it('cestino del foglio in Tessere con conseguenze apre la finestra pesante e fa DELETE ?pesante=true', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    await user.click(screen.getAllByText('Postazione 2')[0]);
    const f = await screen.findByRole('dialog', { name: NOME_P2 });
    await user.click(within(f).getByRole('button', { name: /^Elimina la postazione/ }));
    const w = await finestraPesante();
    await user.click(await aspettaRosso(w, /^Elimina la postazione$/));
    await waitFor(() => expect(deleteUrl()).toEqual(['/api/staff/postazioni/p2?pesante=true']));
  }, 15000);
});

describe('Il foglio della mansione ed eliminazione mansione', () => {
  const apri = async (user: ReturnType<typeof userEvent.setup>, nome = 'Assistente spogliatoio') => {
    await user.click(screen.getByRole('button', { name: `Modifica la mansione «${nome}»` }));
    return screen.findByRole('dialog', { name: nome });
  };

  it('campi, coordinatori come elenco (con avviso se resta senza gruppi), nessuna casella, niente Impianto con 1 solo impianto, salvataggio PUT', async () => {
    mansioni[0].coordinatori = [{ id: 'pe1', nome: 'Giulia Rossi' }, { id: 'pe2', nome: 'Luca Verdi' }];
    mansioni[1].coordinatori = [{ id: 'pe2', nome: 'Luca Verdi' }];
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    const f = await apri(user);
    expect(campo(f, /^Nome/).value).toBe('Assistente spogliatoio');
    expect((campo(f, /Colonna nel foglio ore/) as unknown as HTMLSelectElement).value).toBe('Assistenti');
    expect(within(f).queryByLabelText(/^Impianto/)).toBeNull();
    expect(within(f).queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(f).getByRole('button', { name: 'Salva la mansione' })).toBeDisabled();
    expect(within(f).getByRole('button', { name: /^Elimina la mansione/ })).toBeTruthy();

    const aggiungi = within(f).getByRole('combobox', { name: /Aggiungi un coordinatore/ });
    const opzioni = within(aggiungi).getAllByRole('option').map((o) => o.textContent ?? '').join('|');
    expect(opzioni).toMatch(/Marta Neri/);
    expect(opzioni).not.toMatch(/Giulia Rossi/);

    await user.click(within(f).getByRole('button', { name: 'Rimuovi Luca Verdi dai coordinatori' }));
    await user.click(within(f).getByRole('button', { name: /Rimuovi\?/ }));
    expect(within(f).queryByText(/Resterà senza gruppi/)).toBeNull();

    await user.click(within(f).getByRole('button', { name: 'Rimuovi Giulia Rossi dai coordinatori' }));
    await user.click(within(f).getByRole('button', { name: /Rimuovi\?/ }));
    expect(within(f).getByText('Resterà senza gruppi: non vedrà più le ore dello staff.')).toBeInTheDocument();
    expect(scritture()).toHaveLength(0);

    await user.selectOptions(aggiungi, within(aggiungi).getByRole('option', { name: /Marta Neri/ }));
    await within(f).findByRole('button', { name: 'Rimuovi Marta Neri dai coordinatori' });
    const salva = within(f).getByRole('button', { name: 'Salva la mansione' });
    await waitFor(() => expect(salva).toBeEnabled());
    await user.click(salva);
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/mansioni/m1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/mansioni/m1')[0].corpo).toEqual({ nome: 'Assistente spogliatoio', voceFoglioOre: 'Assistenti', coordinatori: ['pe3'] });
  });

  it('«Nuova mansione…»: disabilitato senza nome, nessun cestino, POST crea e compare in pagina', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /Nuova mansione/ }));
    const f = await screen.findByRole('dialog', { name: 'Nuova mansione' });
    const aggiungi = within(f).getByRole('button', { name: 'Aggiungi la mansione' });
    expect(aggiungi).toBeDisabled();
    expect(within(f).queryByRole('button', { name: /^Elimina la mansione/ })).toBeNull();
    await user.type(campo(f, /^Nome/), 'Addetto pulizie');
    await waitFor(() => expect(aggiungi).toBeEnabled());
    await user.click(aggiungi);
    await waitFor(() => expect(chiamateA('POST', '/api/staff/mansioni')).toHaveLength(1));
    expect(chiamateA('POST', '/api/staff/mansioni')[0].corpo).toMatchObject({ impiantoId: 'i1', nome: 'Addetto pulizie' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByRole('heading', { name: 'Addetto pulizie' })).toBeTruthy();
  });

  it('mansione vuota si elimina a due tocchi senza «pesante»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    const f = await apri(user, 'Segreteria');
    await user.click(within(f).getByRole('button', { name: /^Elimina la mansione/ }));
    expect(deleteUrl()).toEqual([]);
    await user.click(within(f).getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(deleteUrl()).toEqual(['/api/staff/mansioni/m3']));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Segreteria' })).toBeNull());
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('mansione pesante: finestra con conseguenze (e riga coordinatori senza gruppi), «Annulla», poi DELETE ?pesante=true dopo 5s', async () => {
    eliminazioniM.m1.coordinatoriSenzaGruppi = ['Giulia Rossi'];
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    const f = await apri(user, 'Assistente spogliatoio');
    await user.click(within(f).getByRole('button', { name: /^Elimina la mansione/ }));
    const w = await finestraPesante();
    expect(chiamateA('GET', '/api/staff/mansioni/m1/eliminazione')).toHaveLength(1);
    expect(within(w).getByRole('heading').textContent).toMatch(/^Eliminare la mansione/);
    expect(within(w).getByRole('heading').textContent).toContain('Assistente spogliatoio');
    expect(within(w).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      ...eliminazioniM.m1.conseguenze,
      'Giulia Rossi resterà senza gruppi e non vedrà più le ore dello staff.',
    ]);
    await user.click(within(w).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(deleteUrl()).toEqual([]);

    await user.click(within(f).getByRole('button', { name: /^Elimina la mansione/ }));
    const w2 = await finestraPesante();
    await user.click(await aspettaRosso(w2, /^Elimina la mansione$/));
    await waitFor(() => expect(deleteUrl()).toEqual(['/api/staff/mansioni/m1?pesante=true']));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Assistente spogliatoio' })).toBeNull());
    expect(await screen.findByText(/«Assistente spogliatoio» eliminat[ao]/)).toBeTruthy();
  }, 15000);
});
