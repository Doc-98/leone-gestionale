import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Postazioni from '../routes/Postazioni.svelte';
import type { Me } from './api';
import { leggiPreferenza } from './preferenze';
import { schermo } from './schermo.svelte';
import { sessione } from './sessione.svelte';

/**
 * Specifica (brief coerenza blocco 7, lotto 5, «Mansioni e tariffe» e «Eliminazione di postazioni e mansioni», ADR 0030):
 * la pagina routes/Postazioni.svelte. Si prova solo con ruoli ed etichette accessibili. Il server è un `fetch` finto che
 * segue il contratto:
 *   GET /api/staff/mansioni|tariffe|spazi|impianti|persone, /api/foglio-ore/voci
 *   PUT /api/staff/postazioni/ordine {ids} (tutte le postazioni dell'impianto); PUT /api/staff/postazioni/{id}
 *   -> {postazione, turniFuturi}; POST /api/staff/mansioni/{id}/postazioni
 *   GET /api/staff/postazioni/{id}/eliminazione; DELETE /api/staff/postazioni/{id}[?pesante=true]
 *   GET /api/staff/mansioni/{id}/eliminazione; DELETE /api/staff/mansioni/{id}[?pesante=true]
 *   POST /api/staff/mansioni; PUT /api/staff/mansioni/{id}; POST /api/staff/tariffe; PUT /api/staff/tariffe/{id}
 *
 * IPOTESI (dal brief, dove i testi non sono dati esatti): foglio con titolo = nome intero; campi «Nome», «Spazio»,
 * «Chi ci può lavorare», «Ore da coprire a settimana», «Colonna nel foglio ore», «Per», «Dal», «Fino al»,
 * «€ all'ora, per tutti» (nella correzione «€ all'ora»); pulsanti «Annulla», «Salva la postazione», «Aggiungi la postazione»,
 * «Salva la tariffa», «Salva la correzione», «Salva la mansione», «Aggiungi la mansione», «Elimina la postazione»,
 * «Elimina la mansione», «Nuova mansione…», «Nuova area…», «Aggiungi una postazione…», «Aggiungi un'eccezione»;
 * il segmentato ha i pulsanti «Elenco» e «Tessere». La finestra pesante di una mansione ha un titolo che comincia con
 * «Eliminare la mansione».
 * Date delle tariffe nel passato (2020-…) perché «valida oggi» non dipenda dal giorno in cui si esegue il test.
 */
type Chiamata = { metodo: string; url: string; corpo: any };

let chiamate: Chiamata[];
let mansioni: any[];
let tariffe: any[];
let eliminazioniP: Record<string, any>;
let eliminazioniM: Record<string, any>;
let forzate: Record<string, { status: number; corpo?: unknown }>;
let turniFuturiAlSalvataggio: number;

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

function utente(permessi: Me['permessi']): Me {
  return { accountId: 'a1', personaId: 'p1', email: 'prova@example.test', nome: 'Anna', cognome: 'Prova', ruoli: [], permessi, admin: false, deveCambiarePassword: false };
}
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

const ordinate = (m: any) => ({ ...m, postazioni: [...m.postazioni].sort((a: any, b: any) => a.ordine - b.ordine) });
const tuttePostazioni = () => mansioni.flatMap((m) => m.postazioni);

beforeEach(() => {
  chiamate = [];
  forzate = {};
  turniFuturiAlSalvataggio = 0;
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
      const creata = pz('p-nuova', nuovaP, corpo.nome, 99, { ...corpo, turni: 0 });
      mansioni = mansioni.map((x) => (x.id === nuovaP ? { ...x, postazioni: [...x.postazioni, creata] } : x));
      return json(201, creata);
    }
    if (m === 'POST' && url === '/api/staff/mansioni') {
      const creata = { id: 'm-nuova', impiantoId: corpo.impiantoId, codice: 'NUOVA', nome: corpo.nome, voceFoglioOre: corpo.voceFoglioOre, coordinatori: [], postazioni: [], eliminabile: true, motivoBlocco: null, eliminazionePesante: false, turni: 0 };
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
      const t = { id: 't-nuova', mansione: 'x', persona: corpo.personaId ? personale.find((p) => p.id === corpo.personaId) : null, euroOra: corpo.euroOra, dal: corpo.dal, al: null, mansioneId: corpo.mansioneId };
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
});

const chiamateA = (metodo: string, url: string) => chiamate.filter((c) => c.metodo === metodo && c.url === url);
const scritture = () => chiamate.filter((c) => c.metodo !== 'GET');
const deleteUrl = () => chiamate.filter((c) => c.metodo === 'DELETE').map((c) => c.url);
const attendi = async () => { await screen.findByRole('heading', { name: 'Assistente spogliatoio' }); await screen.findByText('Nessuna postazione.'); };
const attendiElenco = async () => { await attendi(); await screen.findByLabelText('Sposta «Spogliatoio M · Postazione 1»'); };
const maniglie = () => screen.queryAllByLabelText(/^Sposta «/).map((e) => e.getAttribute('aria-label')!.replace(/^Sposta «|»$/g, ''));
const riga = (nome: string, radice: HTMLElement | Document = document) => within(radice as HTMLElement).getByLabelText(`Sposta «${nome}»`).closest('li') as HTMLElement;
const vistaTessere = async (user: ReturnType<typeof userEvent.setup>) => { await user.click(screen.getByRole('button', { name: 'Tessere' })); await waitFor(() => expect(maniglie()).toEqual([])); };
/** Il campo (input, select) di un'etichetta: se l'etichetta contiene anche il fumetto «i», `getByLabelText` può dare il pulsante. */
const campo = (radice: HTMLElement, rx: RegExp): HTMLInputElement => {
  const trovati = within(radice).getAllByLabelText(rx) as HTMLElement[];
  const tipi = ['INPUT', 'SELECT', 'TEXTAREA'];
  let c = trovati.find((e) => tipi.includes(e.tagName));
  // Se l'etichetta contiene il fumetto, il «controllo» dell'etichetta è il pulsante e il campo resta senza nome: lo cerchiamo
  // dentro la stessa etichetta, così gli altri test provano il comportamento; la mancanza del nome la prova `nomiDeiCampi`.
  if (!c) c = trovati.map((e) => e.closest('label')?.querySelector<HTMLElement>('input, select, textarea')).find(Boolean) ?? undefined;
  if (!c) throw new Error(`Nessun campo con l'etichetta ${rx}: trovati ${trovati.map((e) => e.tagName).join(', ')}`);
  return c as HTMLInputElement;
};
/** Un testo che può stare spezzato in più elementi: il primo elemento il cui testo normalizzato è esattamente `t`. */
const testoIntero = (t: string) => screen.getAllByText((_, el) => !!el && el.textContent?.replace(/\s+/g, ' ').trim() === t && ![...el.children].some((c) => c.textContent?.replace(/\s+/g, ' ').trim() === t));
const finestraPesante = () => screen.findByRole('alertdialog');
/** Il pulsante rosso della finestra pesante: all'inizio dice «Azione (5)», a conto finito «Azione». */
const aspettaRosso = async (f: HTMLElement, nome: RegExp) => {
  const base = nome.source.replace(/^\^|\$$/g, '');
  const rosso = within(f).getByRole('button', { name: new RegExp(`^${base}( \\(\\d+\\))?$`) });
  await waitFor(() => expect(rosso).toBeEnabled(), { timeout: 7000 });
  return rosso;
};

const prima = { larga: schermo.larga };
afterEach(() => { schermo.larga = prima.larga; });

describe('Mansioni – intestazione e struttura', () => {
  it('ogni mansione ha il titolo; «Nuova mansione…» e «Nuova area…» sono pulsanti, non .mini-btn', async () => {
    render(Postazioni);
    await attendi();
    for (const n of ['Assistente spogliatoio', 'Bagnino', 'Segreteria']) expect(screen.getByRole('heading', { name: n })).toBeTruthy();
    const nuova = screen.getByRole('button', { name: /Nuova mansione/ });
    expect(nuova).toHaveClass('btn', 'btn-primary');
    const area = screen.getAllByRole('button', { name: /Nuova area/ })[0];
    expect(area).toHaveClass('btn', 'btn-sm', 'btn-secondary');
  });

  it('la riga in cima: lo switch Elenco/Tessere sta a sinistra di «Nuova mansione…»', async () => {
    render(Postazioni);
    await attendi();
    const elenco = screen.getByRole('button', { name: 'Elenco' });
    const nuova = screen.getByRole('button', { name: /Nuova mansione/ });
    expect(elenco.compareDocumentPosition(nuova) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tessere' })).toBeTruthy();
  });

  it('un breve riassunto accanto al titolo: «6 postazioni»', async () => {
    render(Postazioni);
    await attendi();
    expect(screen.getByText('6 postazioni')).toBeTruthy();
  });

  it('il pulsante-icona «Modifica la mansione «X»» c\'è per ogni mansione', async () => {
    render(Postazioni);
    await attendi();
    expect(screen.getByRole('button', { name: 'Modifica la mansione «Assistente spogliatoio»' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Modifica la mansione «Bagnino»' })).toBeTruthy();
  });

  it('la colonna «Come funziona» di destra non c\'è più e non ci sono pannelli aperti', async () => {
    render(Postazioni);
    await attendi();
    expect(screen.queryByText('Come funziona')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.lato-p')).toBeNull();
  });

  it('nessun .mini-btn né .x-btn nella pagina (vista Elenco)', async () => {
    render(Postazioni);
    await attendiElenco();
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
  });
});

describe('Vista Elenco (predefinita)', () => {
  it('«Elenco» è la vista scelta di partenza', async () => {
    render(Postazioni);
    await attendiElenco();
    expect(screen.getByRole('button', { name: 'Elenco' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Tessere' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('ogni postazione ha maniglia, interruttore e cestino con il nome intero nelle etichette', async () => {
    render(Postazioni);
    await attendiElenco();
    expect(maniglie()).toEqual(['Spogliatoio M · Postazione 1', NOME_P2, NOME_P3, 'Spogliatoio F · Postazione 1', 'Spogliatoio F · Postazione 2', 'Atrio', 'Vasca grande · Bagnino 1']);
    const nome = 'Spogliatoio M · Postazione 1';
    expect(screen.getByRole('switch', { name: `Acceso: «${nome}»` })).toBeTruthy();
    expect(screen.getByRole('button', { name: `Elimina «${nome}»` })).toBeTruthy();
  });

  it('nella riga il nome è quello dentro l\'area («Postazione 1»), non il nome intero', async () => {
    render(Postazioni);
    await attendiElenco();
    const r = riga('Spogliatoio M · Postazione 1');
    expect(within(r).getByText('Postazione 1')).toBeTruthy();
    expect(within(r).queryByText('Spogliatoio M · Postazione 1')).toBeNull();
  });

  it('sotto il nome, su una riga, il riassunto: ore da coprire e spazio', async () => {
    render(Postazioni);
    await attendiElenco();
    expect(within(riga('Spogliatoio M · Postazione 1')).getByText('20 h da coprire · Spogliatoio maschile')).toBeTruthy();
    expect(within(riga('Spogliatoio F · Postazione 1')).getByText('7,5 h da coprire · Spogliatoio femminile')).toBeTruthy();
  });

  it('l\'interruttore riflette «attiva»', async () => {
    render(Postazioni);
    await attendiElenco();
    expect(screen.getByRole('switch', { name: 'Acceso: «Spogliatoio M · Postazione 1»' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Acceso: «Atrio»' })).toHaveAttribute('aria-checked', 'false');
  });

  it('l\'intestazione dell\'area dice «solo uomini» / «solo donne» quando l\'area è riservata', async () => {
    render(Postazioni);
    await attendiElenco();
    expect(screen.getByText(/solo uomini/)).toBeTruthy();
    expect(screen.getByText(/solo donne/)).toBeTruthy();
  });

  it('ogni area ha la sua riga «Aggiungi una postazione…»', async () => {
    render(Postazioni);
    await attendiElenco();
    // aree: Spogliatoio M, Spogliatoio F, Atrio, Vasca grande, + la mansione vuota
    expect(screen.getAllByRole('button', { name: /Aggiungi una postazione/ }).length).toBeGreaterThanOrEqual(5);
  });

  it('una mansione senza postazioni: «Nessuna postazione.» e la riga «Aggiungi una postazione…»', async () => {
    render(Postazioni);
    await attendi();
    expect(screen.getByText('Nessuna postazione.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Aggiungi una postazione/ }).length).toBeGreaterThanOrEqual(1);
  });
});

describe('Vista Elenco – riordino', () => {
  it('freccia giù su una maniglia: UNA sola PUT /ordine con TUTTE le postazioni dell\'impianto nel nuovo ordine', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    screen.getByLabelText('Sposta «Spogliatoio M · Postazione 1»').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/ordine')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/postazioni/ordine')[0].corpo).toEqual({ ids: ['p2', 'p1', 'p3', 'p4', 'p5', 'p6', 'p7'] });
    await waitFor(() => expect(maniglie().slice(0, 3)).toEqual([NOME_P2, 'Spogliatoio M · Postazione 1', NOME_P3]));
    expect(scritture()).toHaveLength(1);
  });

  it('se il server risponde con un errore l\'elenco torna com\'era', async () => {
    forzate['PUT /api/staff/postazioni/ordine'] = { status: 500 };
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    screen.getByLabelText('Sposta «Spogliatoio M · Postazione 1»').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/ordine')).toHaveLength(1));
    await waitFor(() => expect(maniglie().slice(0, 3)).toEqual(['Spogliatoio M · Postazione 1', NOME_P2, NOME_P3]));
  });

  it('il primo dell\'area in su non chiama il server', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    screen.getByLabelText('Sposta «Spogliatoio M · Postazione 1»').focus();
    await user.keyboard('{ArrowUp}');
    expect(chiamateA('PUT', '/api/staff/postazioni/ordine')).toHaveLength(0);
  });

  it('l\'ultimo dell\'area in giù non esce dall\'area (non passa a un\'altra area)', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    screen.getByLabelText(`Sposta «${NOME_P3}»`).focus();
    await user.keyboard('{ArrowDown}');
    expect(chiamateA('PUT', '/api/staff/postazioni/ordine')).toHaveLength(0);
    expect(maniglie().slice(0, 4)).toEqual(['Spogliatoio M · Postazione 1', NOME_P2, NOME_P3, 'Spogliatoio F · Postazione 1']);
  });
});

describe('Vista Elenco – interruttore', () => {
  it('spegne subito: PUT con il resto dei dati salvati e attiva=false, senza barra di salvataggio', async () => {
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
  });

  it('riaccende una postazione spenta (attiva=true)', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('switch', { name: 'Acceso: «Atrio»' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/p6')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/postazioni/p6')[0].corpo).toMatchObject({ nome: 'Atrio', attiva: true });
  });
});

describe('Eliminare una postazione senza conseguenze (due tocchi)', () => {
  it('il primo tocco mostra «Elimina?» e non cancella nulla', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: `Elimina «${NOME_P3}»` }));
    expect(screen.getByRole('button', { name: /Elimina\?/ })).toBeTruthy();
    expect(deleteUrl()).toEqual([]);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('il secondo tocco: DELETE senza «pesante», la riga sparisce e il messaggio dice che i turni restano nello storico', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: `Elimina «${NOME_P3}»` }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(deleteUrl()).toEqual(['/api/staff/postazioni/p3']));
    await waitFor(() => expect(screen.queryByLabelText(`Sposta «${NOME_P3}»`)).toBeNull());
    expect(await screen.findByText('«Spogliatoio M · Postazione 3» eliminata: i suoi 120 turni restano nello storico.')).toBeTruthy();
  });

  it('una postazione mai usata: messaggio breve «eliminata.»', async () => {
    mansioni[0].postazioni[5] = { ...mansioni[0].postazioni[5], turni: 0 };
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: 'Elimina «Atrio»' }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(deleteUrl()).toEqual(['/api/staff/postazioni/p6']));
    expect(await screen.findByText('«Atrio» eliminata.')).toBeTruthy();
  });

  it('con un solo turno nello storico: «il suo turno resta nello storico»', async () => {
    mansioni[0].postazioni[5] = { ...mansioni[0].postazioni[5], turni: 1 };
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: 'Elimina «Atrio»' }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    expect(await screen.findByText('«Atrio» eliminata: il suo turno resta nello storico.')).toBeTruthy();
  });
});

describe('Eliminare una postazione con conseguenze (finestra pesante)', () => {
  it('il cestino finisce con i puntini e apre la finestra con le conseguenze, senza «Elimina?»', async () => {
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
    expect(deleteUrl()).toEqual([]);
  });

  it('«Annulla» chiude la finestra senza cancellare', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: `Elimina «${NOME_P2}»…` }));
    const f = await finestraPesante();
    await user.click(within(f).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(deleteUrl()).toEqual([]);
    expect(screen.getByLabelText(`Sposta «${NOME_P2}»`)).toBeTruthy();
  });

  it('dopo 5 secondi «Elimina la postazione» fa DELETE ?pesante=true, ricarica e dice che i turni restano nello storico', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: `Elimina «${NOME_P2}»…` }));
    const f = await finestraPesante();
    const rosso = await aspettaRosso(f, /^Elimina la postazione$/);
    await user.click(rosso);
    await waitFor(() => expect(deleteUrl()).toEqual([`/api/staff/postazioni/p2?pesante=true`]));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.queryByLabelText(`Sposta «${NOME_P2}»`)).toBeNull();
    expect(await screen.findByText(`«${NOME_P2}» eliminata: i suoi 120 turni restano nello storico.`)).toBeTruthy();
  }, 15000);

  it('un 409 del server dalla finestra: resta aperta con il messaggio a due righe', async () => {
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

  it('un 409 al primo tocco (senza «pesante») compare sotto la riga e la riga resta', async () => {
    mansioni[0].postazioni[2] = { ...mansioni[0].postazioni[2], eliminazionePesante: false };
    forzate[`DELETE /api/staff/postazioni/p3`] = { status: 409, corpo: { detail: 'Non si può eliminare così: «Spogliatoio M · Postazione 3» ha 1 turno da adesso in poi.\nUsa di nuovo il cestino: si apre la finestra con le conseguenze.' } };
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getByRole('button', { name: `Elimina «${NOME_P3}»` }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await screen.findByText('Non si può eliminare così:');
    expect(screen.getByText('Usa di nuovo il cestino:')).toBeTruthy();
    expect(screen.getByLabelText(`Sposta «${NOME_P3}»`)).toBeTruthy();
  });
});

describe('Il foglio della postazione', () => {
  const apri = async (user: ReturnType<typeof userEvent.setup>, nome = 'Spogliatoio M · Postazione 1') => {
    await user.click(within(riga(nome)).getByText(nome.split(' · ')[1] ?? nome));
    return screen.findByRole('dialog', { name: nome });
  };

  it('il tocco sul contenuto della riga apre il foglio con il nome intero per titolo', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user);
    expect(within(f).getByRole('heading', { name: 'Spogliatoio M · Postazione 1' })).toBeTruthy();
    expect(scritture()).toHaveLength(0);
  });

  it('ha il riquadro acceso per primo, i campi, «Annulla» e «Salva la postazione» (disabilitato finché non cambia nulla)', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user);
    const interruttore = within(f).getByRole('switch', { name: 'Acceso: «Spogliatoio M · Postazione 1»' });
    expect(interruttore).toHaveAttribute('aria-checked', 'true');
    const nome = campo(f, /^Nome/) as HTMLInputElement;
    expect(nome.value).toBe('Spogliatoio M · Postazione 1');
    expect(interruttore.compareDocumentPosition(nome) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(campo(f, /^Spazio/)).toBeTruthy();
    expect(within(f).getByRole('button', { name: 'Solo uomini' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(f).getByRole('button', { name: 'Tutti' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(f).getByRole('button', { name: 'Solo donne' })).toBeTruthy();
    expect((campo(f, /Ore da coprire a settimana/) as HTMLInputElement).value).toBe('20');
    expect(within(f).getByRole('button', { name: 'Annulla' })).toBeTruthy();
    expect(within(f).getByRole('button', { name: 'Salva la postazione' })).toBeDisabled();
  });

  it('in vista Elenco non c\'è la sezione «Ordine nell\'area»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user);
    expect(within(f).queryByText(/Ordine nell'area/)).toBeNull();
  });

  it('in fondo, per una postazione salvata, il cestino «Elimina la postazione»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user);
    expect(within(f).getByRole('button', { name: /^Elimina la postazione/ })).toBeTruthy();
  });

  it('cambiando le ore (virgola italiana) e salvando: PUT con il numero, senza barra, il foglio si chiude', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user);
    const ore = campo(f, /Ore da coprire a settimana/);
    await user.clear(ore);
    await user.type(ore, '7,5');
    const salva = within(f).getByRole('button', { name: 'Salva la postazione' });
    await waitFor(() => expect(salva).toBeEnabled());
    await user.click(salva);
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/p1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/postazioni/p1')[0].corpo).toMatchObject({ nome: 'Spogliatoio M · Postazione 1', oreSettimanali: 7.5, attiva: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText(/da salvare/)).toBeNull();
  });

  it('ore a zero o oltre 168: campo non valido e salvataggio disabilitato', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user);
    const ore = campo(f, /Ore da coprire a settimana/);
    for (const v of ['0', '169']) {
      await user.clear(ore);
      await user.type(ore, v);
      expect(within(f).getByRole('button', { name: 'Salva la postazione' })).toBeDisabled();
    }
    await user.clear(ore); // vuoto = non indicato: valido
    await user.type(campo(f, /^Nome/), ' bis');
    await waitFor(() => expect(within(f).getByRole('button', { name: 'Salva la postazione' })).toBeEnabled());
  });

  it('nome vuoto: «Salva la postazione» disabilitato', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user);
    await user.clear(campo(f, /^Nome/));
    expect(within(f).getByRole('button', { name: 'Salva la postazione' })).toBeDisabled();
  });

  it('il riquadro acceso di una postazione salvata cambia SUBITO lo stato sui dati salvati, non sulla bozza', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user);
    await user.type(campo(f, /^Nome/), ' MODIFICATO');
    await user.click(within(f).getByRole('switch', { name: 'Acceso: «Spogliatoio M · Postazione 1»' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/p1')).toHaveLength(1));
    const c = chiamateA('PUT', '/api/staff/postazioni/p1')[0].corpo;
    expect(c).toMatchObject({ nome: 'Spogliatoio M · Postazione 1', attiva: false, oreSettimanali: 20 });
    // la riga dietro il foglio si è spenta
    await waitFor(() => expect(within(riga('Spogliatoio M · Postazione 1')).getByRole('switch')).toHaveAttribute('aria-checked', 'false'));
  });

  it('spegnendo una postazione con turni futuri, sotto il riquadro: «Ha ancora 12 turni da oggi in poi: restano validi.»', async () => {
    turniFuturiAlSalvataggio = 12;
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user, NOME_P2);
    await user.click(within(f).getByRole('switch', { name: `Acceso: «${NOME_P2}»` }));
    expect(await within(f).findByText('Ha ancora 12 turni da oggi in poi: restano validi.')).toBeTruthy();
  });

  it('il foglio di una postazione spenta porta la pillola «spenta»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user, 'Atrio');
    expect(within(f).getByText('spenta')).toBeTruthy();
  });

  it('«Annulla» chiude il foglio senza scrivere', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user);
    await user.type(campo(f, /^Nome/), ' x');
    await user.click(within(f).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(scritture()).toHaveLength(0);
  });

  it('il cestino del foglio si comporta come quello della riga: senza conseguenze due tocchi e DELETE', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user, NOME_P3);
    await user.click(within(f).getByRole('button', { name: /^Elimina la postazione/ }));
    await user.click(within(f).getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(deleteUrl()).toEqual(['/api/staff/postazioni/p3']));
    expect(await screen.findByText(/«Spogliatoio M · Postazione 3» eliminata/)).toBeTruthy();
  });

  it('il cestino del foglio con conseguenze apre la finestra pesante', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    const f = await apri(user, NOME_P2);
    await user.click(within(f).getByRole('button', { name: /^Elimina la postazione/ }));
    const w = await finestraPesante();
    expect(within(w).getAllByRole('listitem').map((l) => l.textContent)).toEqual(eliminazioniP.p2.conseguenze);
    expect(deleteUrl()).toEqual([]);
  });
});

describe('Accessibilità dei campi dei fogli', () => {
  /** Un campo senza nome accessibile non lo legge lo screen reader: l'etichetta con il fumetto «i» dentro non deve sottrarre il campo. */
  const ilCampoHaIlNome = (f: HTMLElement, rx: RegExp) => {
    const tipi = ['INPUT', 'SELECT', 'TEXTAREA'];
    const trovati = within(f).getAllByLabelText(rx) as HTMLElement[];
    expect(trovati.some((e) => tipi.includes(e.tagName)), `«${rx}»: l'etichetta porta a ${trovati.map((e) => e.tagName).join(', ')} e non al campo`).toBe(true);
  };

  it('foglio della postazione: «Nome», «Spazio» e «Ore da coprire a settimana» hanno il campo come controllo dell\'etichetta', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(within(riga('Spogliatoio M · Postazione 1')).getByText('Postazione 1'));
    const f = await screen.findByRole('dialog', { name: 'Spogliatoio M · Postazione 1' });
    for (const rx of [/^Nome/, /^Spazio/, /Ore da coprire a settimana/]) ilCampoHaIlNome(f, rx);
  });

  it('foglio della tariffa: «€ all\'ora, per tutti» e «Dal»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    for (const rx of [/all'ora, per tutti/, /^Dal/]) ilCampoHaIlNome(f, rx);
  });
});

describe('Nuova postazione e nuova area', () => {
  it('«Aggiungi una postazione…» di un\'area: foglio «Nuova postazione» col nome proposto; «Aggiungi la postazione» crea', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    // la prima riga «Aggiungi» è quella dell'area «Spogliatoio M»
    await user.click(screen.getAllByRole('button', { name: /Aggiungi una postazione/ })[0]);
    const f = await screen.findByRole('dialog', { name: 'Nuova postazione' });
    const nome = campo(f, /^Nome/) as HTMLInputElement;
    expect(nome.value).toMatch(/^Spogliatoio M · postazione 4$/i);
    expect(within(f).queryByRole('button', { name: /^Elimina la postazione/ })).toBeNull();
    expect(within(f).queryByText(/Ordine nell'area/)).toBeNull();
    await user.click(within(f).getByRole('button', { name: 'Aggiungi la postazione' }));
    await waitFor(() => expect(chiamateA('POST', '/api/staff/mansioni/m1/postazioni')).toHaveLength(1));
    expect(chiamateA('POST', '/api/staff/mansioni/m1/postazioni')[0].corpo.nome).toMatch(/^Spogliatoio M · postazione 4$/i);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('«Nuova area…» apre il foglio con il nome vuoto: «Aggiungi la postazione» disabilitato finché manca il nome', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getAllByRole('button', { name: /Nuova area/ })[0]);
    const f = await screen.findByRole('dialog', { name: 'Nuova postazione' });
    expect((campo(f, /^Nome/) as HTMLInputElement).value).toBe('');
    const aggiungi = within(f).getByRole('button', { name: 'Aggiungi la postazione' });
    expect(aggiungi).toBeDisabled();
    await user.type(campo(f, /^Nome/), 'Tornelli · Postazione 1');
    await waitFor(() => expect(aggiungi).toBeEnabled());
    await user.click(aggiungi);
    await waitFor(() => expect(chiamateA('POST', '/api/staff/mansioni/m1/postazioni')).toHaveLength(1));
    expect(chiamateA('POST', '/api/staff/mansioni/m1/postazioni')[0].corpo.nome).toBe('Tornelli · Postazione 1');
  });

  it('una nuova postazione si può creare spenta dal riquadro acceso del foglio (nessuna chiamata finché non si salva)', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await user.click(screen.getAllByRole('button', { name: /Nuova area/ })[0]);
    const f = await screen.findByRole('dialog', { name: 'Nuova postazione' });
    await user.type(campo(f, /^Nome/), 'Tornelli · Postazione 1');
    const sw = within(f).getByRole('switch', { name: /^Acceso/ });
    await user.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(scritture()).toHaveLength(0);
  });
});

describe('La tariffa', () => {
  it('la riga «Tariffa» mostra importo, dal quando vale e le eccezioni', async () => {
    render(Postazioni);
    await attendi();
    expect(screen.getAllByText('Tariffa').length).toBeGreaterThanOrEqual(1);
    expect(testoIntero('dal 01/09/2020 · 1 eccezione').length).toBeGreaterThanOrEqual(1);
    const b = screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»: 9,00\s€ all'ora$/ });
    expect(b).toHaveClass('btn', 'btn-sm', 'btn-secondary');
    expect(b.textContent).toMatch(/9,00\s€\/h/);
  });

  it('senza tariffa: «manca: i compensi non si calcolano» e «Imposta la tariffa…»', async () => {
    render(Postazioni);
    await attendi();
    expect(screen.getAllByText('manca: i compensi non si calcolano').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('button', { name: /Imposta la tariffa/ }).length).toBeGreaterThanOrEqual(1);
  });

  it('il tocco apre il foglio col nome della mansione per titolo; senza cestino, con la riga «Aggiungi un\'eccezione»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    expect(campo(f, /all'ora, per tutti/)).toBeTruthy();
    expect(campo(f, /^Dal/)).toBeTruthy();
    expect(within(f).getByText('Nel tempo')).toBeTruthy();
    expect(within(f).getByRole('button', { name: /Aggiungi un'eccezione/ })).toBeTruthy();
    // le tariffe non hanno cestino: si chiudono con «Fino al» o si correggono
    expect(within(f).queryByRole('button', { name: /Elimina|Rimuovi|Cestino/i })).toBeNull();
    expect(within(f).getByRole('button', { name: 'Annulla' })).toBeTruthy();
    expect(within(f).getByRole('button', { name: 'Salva la tariffa' })).toBeTruthy();
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
  });

  it('lo storico elenca le tariffe, ciascuna con il pulsante-icona «Correggi la tariffa di … dal …»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    expect(within(f).getByRole('button', { name: /^Correggi la tariffa di 9,00\s€ dal 01\/09\/2020$/ })).toBeTruthy();
    expect(within(f).getByRole('button', { name: /^Correggi la tariffa di 10,50\s€ dal 01\/03\/2021$/ })).toBeTruthy();
  });

  it('una tariffa nuova: POST con mansione, nessuna persona, importo e data', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    const importo = campo(f, /all'ora, per tutti/);
    await user.clear(importo);
    await user.type(importo, '10');
    await fireEvent.input(campo(f, /^Dal/), { target: { value: '2026-12-01' } });
    await user.click(within(f).getByRole('button', { name: 'Salva la tariffa' }));
    await waitFor(() => expect(chiamateA('POST', '/api/staff/tariffe')).toHaveLength(1));
    expect(chiamateA('POST', '/api/staff/tariffe')[0].corpo).toEqual({ mansioneId: 'm1', personaId: null, euroOra: 10, dal: '2026-12-01' });
  });

  it('un importo con la virgola vale come decimale', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    const importo = campo(f, /all'ora, per tutti/);
    await user.clear(importo);
    await user.type(importo, '9,50');
    await user.click(within(f).getByRole('button', { name: 'Salva la tariffa' }));
    await waitFor(() => expect(chiamateA('POST', '/api/staff/tariffe')).toHaveLength(1));
    expect(chiamateA('POST', '/api/staff/tariffe')[0].corpo.euroOra).toBe(9.5);
  });

  it('un importo non valido (negativo) non si salva', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    const importo = campo(f, /all'ora, per tutti/);
    await user.clear(importo);
    await user.type(importo, '-3');
    expect(within(f).getByRole('button', { name: 'Salva la tariffa' })).toBeDisabled();
  });

  it('la correzione: «€ all\'ora» e «Fino al»; «Salva la correzione» fa PUT sulla tariffa', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    await user.click(within(f).getByRole('button', { name: /^Correggi la tariffa di 9,00\s€ dal 01\/09\/2020$/ }));
    await waitFor(() => campo(f, /all'ora/));
    const importo = campo(f, /all'ora/);
    await user.clear(importo);
    await user.type(importo, '9,50');
    await fireEvent.input(campo(f, /^Fino al/), { target: { value: '2026-12-31' } });
    await user.click(within(f).getByRole('button', { name: 'Salva la correzione' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/tariffe/t1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/tariffe/t1')[0].corpo).toEqual({ euroOra: 9.5, al: '2026-12-31' });
    expect(chiamateA('POST', '/api/staff/tariffe')).toHaveLength(0);
  });

  it('«Aggiungi un\'eccezione» apre nello stesso foglio i campi «Per», importo e «Dal»; la tendina elenca lo staff', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    await user.click(within(f).getByRole('button', { name: /Aggiungi un'eccezione/ }));
    await waitFor(() => campo(f, /^Per$/));
    const per = campo(f, /^Per$/);
    const nomi = within(per).getAllByRole('option').map((o) => o.textContent);
    expect(nomi.join('|')).toMatch(/Giulia Rossi/);
    expect(nomi.join('|')).toMatch(/Luca Verdi/);
    expect(campo(f, /^Dal/)).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Assistente spogliatoio' })).toBe(f); // lo stesso foglio, non un altro
  });

  it('un\'eccezione: POST con la persona scelta', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    await user.click(within(f).getByRole('button', { name: /Aggiungi un'eccezione/ }));
    await waitFor(() => campo(f, /^Per$/));
    const per = campo(f, /^Per$/);
    await user.selectOptions(per, within(per).getByRole('option', { name: /Luca Verdi/ }));
    // IPOTESI: l'importo dell'eccezione è l'ultimo campo con «all'ora» nell'etichetta
    const importi = (within(f).getAllByLabelText(/all'ora/) as HTMLElement[]).filter((e) => e.tagName === 'INPUT');
    const importo = importi[importi.length - 1] as HTMLInputElement;
    await user.clear(importo);
    await user.type(importo, '11');
    await fireEvent.input(campo(f, /^Dal/), { target: { value: '2026-12-01' } });
    await user.click(within(f).getByRole('button', { name: /^Salva la tariffa$/ }));
    await waitFor(() => expect(chiamateA('POST', '/api/staff/tariffe')).toHaveLength(1));
    expect(chiamateA('POST', '/api/staff/tariffe')[0].corpo).toEqual({ mansioneId: 'm1', personaId: 'pe2', euroOra: 11, dal: '2026-12-01' });
  });

  it('«Annulla» chiude il foglio della tariffa senza scrivere', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    await user.click(screen.getByRole('button', { name: /^Tariffa di «Assistente spogliatoio»/ }));
    const f = await screen.findByRole('dialog', { name: 'Assistente spogliatoio' });
    await user.click(within(f).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(scritture()).toHaveLength(0);
  });
});

describe('Vista Tessere', () => {
  it('lo switch cambia vista: spariscono le maniglie e le tessere si toccano per aprire il foglio', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    expect(screen.getByRole('button', { name: 'Tessere' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryAllByRole('switch', { name: /^Acceso: «/ })).toHaveLength(0);
    expect(screen.queryAllByRole('button', { name: /^Elimina «/ })).toHaveLength(0);
    expect(screen.getAllByText('Postazione 1').length).toBeGreaterThanOrEqual(2);
  });

  it('la scelta resta sul dispositivo per l\'account', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    expect(leggiPreferenza('vista-postazioni', 'x')).not.toBe('x');
    cleanup();
    render(Postazioni);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tessere' })).toHaveAttribute('aria-pressed', 'true'));
    await screen.findByRole('heading', { name: 'Assistente spogliatoio' });
    expect(maniglie()).toEqual([]);
  });

  it('si può tornare a «Elenco»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    await user.click(screen.getByRole('button', { name: 'Elenco' }));
    await waitFor(() => expect(maniglie()).toHaveLength(7));
  });

  it('una tessera ha il nome nell\'area e sotto lo spazio o le ore; la tessera spenta porta la pillola «spenta»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    expect(screen.getAllByText(/20 h da coprire|Spogliatoio maschile/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('spenta')).toBeTruthy();
  });

  it('la tessera tratteggiata «Aggiungi una postazione…» apre il foglio della nuova postazione', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    await user.click(screen.getAllByRole('button', { name: /Aggiungi una postazione/ })[0]);
    expect(await screen.findByRole('dialog', { name: 'Nuova postazione' })).toBeTruthy();
  });

  it('mansione senza postazioni: «Nessuna postazione.» e la tessera «Aggiungi una postazione…»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    expect(screen.getByText('Nessuna postazione.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Aggiungi una postazione/ }).length).toBeGreaterThanOrEqual(5);
  });

  it('il foglio di una postazione salvata ha la sezione «Ordine nell\'area» con le postazioni dell\'area, solo maniglia e nome', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    await user.click(screen.getAllByText('Postazione 1')[0]);
    const f = await screen.findByRole('dialog', { name: 'Spogliatoio M · Postazione 1' });
    expect(within(f).getByText(/Ordine nell'area/)).toBeTruthy();
    const m = (n: string) => within(f).getByLabelText(`Sposta «${n}»`);
    expect(within(f).queryAllByLabelText(/^Sposta «/).map((e) => e.getAttribute('aria-label'))).toEqual([
      'Sposta «Spogliatoio M · Postazione 1»', `Sposta «${NOME_P2}»`, `Sposta «${NOME_P3}»`,
    ]);
    // la riga di questa postazione porta la pillola «questa»; senza interruttore né cestino né «Aggiungi» nella sezione
    expect(within(m('Spogliatoio M · Postazione 1').closest('li') as HTMLElement).getByText('questa')).toBeTruthy();
    expect(within(m(NOME_P2).closest('li') as HTMLElement).queryByText('questa')).toBeNull();
    expect(within(m(NOME_P2).closest('li') as HTMLElement).queryByRole('switch')).toBeNull();
    expect(within(m(NOME_P2).closest('li') as HTMLElement).queryByRole('button', { name: /^Elimina/ })).toBeNull();
    // l'unico interruttore del foglio è il riquadro acceso della postazione
    expect(within(f).getAllByRole('switch')).toHaveLength(1);
    expect(within(f).getByRole('button', { name: /^Elimina la postazione/ })).toBeTruthy();
  });

  it('riordinare dal foglio: UNA sola PUT /ordine con tutte le postazioni dell\'impianto', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    await user.click(screen.getAllByText('Postazione 1')[0]);
    const f = await screen.findByRole('dialog', { name: 'Spogliatoio M · Postazione 1' });
    within(f).getByLabelText('Sposta «Spogliatoio M · Postazione 1»').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/postazioni/ordine')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/postazioni/ordine')[0].corpo).toEqual({ ids: ['p2', 'p1', 'p3', 'p4', 'p5', 'p6', 'p7'] });
  });

  it('il foglio di una postazione NUOVA non ha «Ordine nell\'area»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    await user.click(screen.getAllByRole('button', { name: /Aggiungi una postazione/ })[0]);
    const f = await screen.findByRole('dialog', { name: 'Nuova postazione' });
    expect(within(f).queryByText(/Ordine nell'area/)).toBeNull();
  });

  it('il cestino del foglio con conseguenze apre la finestra pesante (stesso comportamento della riga)', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    await user.click(screen.getAllByText('Postazione 2')[0]);
    const f = await screen.findByRole('dialog', { name: NOME_P2 });
    await user.click(within(f).getByRole('button', { name: /^Elimina la postazione/ }));
    const w = await finestraPesante();
    const rosso = await aspettaRosso(w, /^Elimina la postazione$/);
    await user.click(rosso);
    await waitFor(() => expect(deleteUrl()).toEqual(['/api/staff/postazioni/p2?pesante=true']));
  }, 15000);

  it('nessun .mini-btn né .x-btn (con un foglio aperto)', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendiElenco();
    await vistaTessere(user);
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
    await user.click(screen.getAllByText('Postazione 1')[0]);
    await screen.findByRole('dialog');
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
  });
});

describe('Il foglio della mansione', () => {
  const apri = async (user: ReturnType<typeof userEvent.setup>, nome = 'Assistente spogliatoio') => {
    await user.click(screen.getByRole('button', { name: `Modifica la mansione «${nome}»` }));
    return screen.findByRole('dialog', { name: nome });
  };

  it('mostra nome, colonna nel foglio ore e i coordinatori come elenco con «Rimuovi …»', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    const f = await apri(user);
    expect((campo(f, /^Nome/) as HTMLInputElement).value).toBe('Assistente spogliatoio');
    expect((campo(f, /Colonna nel foglio ore/) as unknown as HTMLSelectElement).value).toBe('Assistenti');
    expect(within(f).getByRole('button', { name: 'Rimuovi Giulia Rossi dai coordinatori' })).toBeTruthy();
    // al posto delle caselle: una tendina «Aggiungi un coordinatore…» che non offre chi coordina già
    const aggiungi = within(f).getByRole('combobox', { name: /Aggiungi un coordinatore/ });
    const nomi = within(aggiungi).getAllByRole('option').map((o) => o.textContent ?? '');
    expect(nomi.join('|')).toMatch(/Luca Verdi/);
    expect(nomi.join('|')).not.toMatch(/Giulia Rossi/);
    expect(within(f).queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(f).getByRole('button', { name: 'Annulla' })).toBeTruthy();
    expect(within(f).getByRole('button', { name: 'Salva la mansione' })).toBeDisabled();
  });

  it('«Impianto» non compare con un solo impianto', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    const f = await apri(user);
    expect(within(f).queryByLabelText(/^Impianto/)).toBeNull();
  });

  it('togliere e aggiungere coordinatori lavora sulla bozza; «Salva la mansione» manda l\'elenco nuovo', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    const f = await apri(user);
    await user.click(within(f).getByRole('button', { name: 'Rimuovi Giulia Rossi dai coordinatori' }));
    await user.click(within(f).getByRole('button', { name: /Rimuovi\?/ }));
    await waitFor(() => expect(within(f).queryByRole('button', { name: 'Rimuovi Giulia Rossi dai coordinatori' })).toBeNull());
    expect(scritture()).toHaveLength(0);
    const aggiungi = within(f).getByRole('combobox', { name: /Aggiungi un coordinatore/ });
    await user.selectOptions(aggiungi, within(aggiungi).getByRole('option', { name: /Luca Verdi/ }));
    await within(f).findByRole('button', { name: 'Rimuovi Luca Verdi dai coordinatori' });
    expect(scritture()).toHaveLength(0);
    const salva = within(f).getByRole('button', { name: 'Salva la mansione' });
    await waitFor(() => expect(salva).toBeEnabled());
    await user.click(salva);
    await waitFor(() => expect(chiamateA('PUT', '/api/staff/mansioni/m1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/staff/mansioni/m1')[0].corpo).toEqual({ nome: 'Assistente spogliatoio', voceFoglioOre: 'Assistenti', coordinatori: ['pe2'] });
  });

  it('«Nuova mansione…»: foglio «Nuova mansione», «Aggiungi la mansione» disabilitato finché manca il nome; POST', async () => {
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

  it('il cestino «Elimina la mansione» c\'è in fondo al foglio di una mansione salvata', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    const f = await apri(user);
    expect(within(f).getByRole('button', { name: /^Elimina la mansione/ })).toBeTruthy();
  });
});

describe('Eliminare una mansione (ADR 0030, D2-A: si elimina sempre)', () => {
  const apri = async (user: ReturnType<typeof userEvent.setup>, nome: string) => {
    await user.click(screen.getByRole('button', { name: `Modifica la mansione «${nome}»` }));
    return screen.findByRole('dialog', { name: nome });
  };

  it('una mansione vuota si elimina con i due tocchi: DELETE senza «pesante»', async () => {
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

  it('una mansione con postazioni apre la finestra pesante con le conseguenze del server', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    const f = await apri(user, 'Assistente spogliatoio');
    await user.click(within(f).getByRole('button', { name: /^Elimina la mansione/ }));
    const w = await finestraPesante();
    expect(chiamateA('GET', '/api/staff/mansioni/m1/eliminazione')).toHaveLength(1);
    expect(within(w).getByRole('heading').textContent).toMatch(/^Eliminare la mansione/);
    expect(within(w).getByRole('heading').textContent).toContain('Assistente spogliatoio');
    expect(within(w).getAllByRole('listitem').map((l) => l.textContent)).toEqual(eliminazioniM.m1.conseguenze);
    expect(deleteUrl()).toEqual([]);
  });

  it('confermando dopo 5 secondi: DELETE ?pesante=true, la mansione sparisce dalla pagina', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    const f = await apri(user, 'Assistente spogliatoio');
    await user.click(within(f).getByRole('button', { name: /^Elimina la mansione/ }));
    const w = await finestraPesante();
    const rosso = await aspettaRosso(w, /^Elimina la mansione$/);
    await user.click(rosso);
    await waitFor(() => expect(deleteUrl()).toEqual(['/api/staff/mansioni/m1?pesante=true']));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Assistente spogliatoio' })).toBeNull());
    expect(await screen.findByText(/«Assistente spogliatoio» eliminat[ao]/)).toBeTruthy();
  }, 15000);

  it('«Annulla» nella finestra non cancella niente', async () => {
    const user = userEvent.setup();
    render(Postazioni);
    await attendi();
    const f = await apri(user, 'Assistente spogliatoio');
    await user.click(within(f).getByRole('button', { name: /^Elimina la mansione/ }));
    const w = await finestraPesante();
    await user.click(within(w).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(deleteUrl()).toEqual([]);
    expect(screen.getAllByRole('heading', { name: 'Assistente spogliatoio' }).length).toBeGreaterThanOrEqual(1);
  });
});
