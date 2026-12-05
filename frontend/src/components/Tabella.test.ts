import { cleanup, render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { creaOrdine, perNumero, perTesto, type Ordine } from '../lib/ordine.svelte';
import Tabella, { type ColonnaTabella } from './Tabella.svelte';

/** Tabella o schede lo decide `schermo.media` (da 768 px): qui un oggetto da cambiare tra un test e l'altro. */
const schermo = vi.hoisted(() => ({ media: true, larga: true }));
vi.mock('../lib/schermo.svelte', () => ({ schermo }));

interface Riga { id: string; nome: string; corso: string; giorni: number | null }
const RIGHE: Riga[] = [
  { id: 'a', nome: 'Giulia Rossi', corso: 'Acquagym', giorni: 12 },
  { id: 'b', nome: 'Marco Bianchi', corso: 'Nuoto base', giorni: 40 },
  { id: 'c', nome: 'Anna Verdi', corso: 'Agonismo', giorni: null },
];
const testo = (campo: (r: Riga) => string) => createRawSnippet((r: () => Riga) => ({ render: () => `<span>${campo(r())}</span>` }));
const colonne: ColonnaTabella<Riga>[] = [
  { id: 'nome', titolo: 'Persona', cella: testo((r) => r.nome), principale: true },
  { id: 'corso', titolo: 'Aspetta · per corso', breve: 'Aspetta', cella: testo((r) => r.corso), larga: true },
  { id: 'giorni', titolo: 'Da quanto', cella: testo((r) => (r.giorni == null ? '' : `${r.giorni} giorni`)), allinea: 'dx' },
  { id: 'nota', titolo: 'Nota', cella: testo(() => 'solo tabella'), soloTabella: true },
];
const azioni = createRawSnippet((r: () => Riga) => ({ render: () => `<button type="button">Azioni per ${r().nome}</button>` }));
const sotto = createRawSnippet((r: () => Riga) => ({ render: () => `<p>Messaggio per ${r().nome}</p>` }));

const creaOrdineProva = (): Ordine<Riga> => creaOrdine<Riga>('prova', [
  { id: 'nome', titolo: 'Persona', confronta: perTesto((r) => r.nome) },
  { id: 'giorni', titolo: 'Da quanto', confronta: perNumero((r) => r.giorni), versoIniziale: 'giu', tipo: 'numero' },
], { colonna: 'nome' });

function monta(extra: Record<string, unknown> = {}) {
  return render(Tabella<Riga>, { props: { colonne, righe: RIGHE, chiave: (r: Riga) => r.id, etichetta: 'Persone in attesa', ...extra } });
}

beforeEach(() => {
  schermo.media = true;
  schermo.larga = true;
  const memoria = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => memoria.set(k, v), removeItem: (k: string) => memoria.delete(k) });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Tabella – da 768 px è una tabella', () => {
  it('ha il nome, le intestazioni e una riga per elemento', () => {
    monta();
    const t = screen.getByRole('table', { name: 'Persone in attesa' });
    expect(within(t).getAllByRole('columnheader').map((h) => h.textContent?.trim())).toEqual(['Persona', 'Aspetta · per corso', 'Da quanto', 'Nota']);
    expect(within(t).getAllByRole('row')).toHaveLength(4); // intestazione + 3
    expect(within(t).getAllByText('solo tabella')).toHaveLength(3);
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('azioni in fondo alla riga, casella davanti, riga «sotto» a tutta larghezza', () => {
    const prima = createRawSnippet((r: () => Riga) => ({ render: () => `<input type="checkbox" aria-label="Seleziona ${r().nome}">` }));
    monta({ azioni, prima, sotto, haSotto: (r: Riga) => r.id === 'a' });
    const righe = screen.getAllByRole('row');
    const prima1 = within(righe[1]).getAllByRole('cell');
    expect(within(prima1[0]).getByRole('checkbox', { name: 'Seleziona Giulia Rossi' })).toBeInTheDocument();
    expect(within(prima1.at(-1)!).getByRole('button', { name: 'Azioni per Giulia Rossi' })).toBeInTheDocument();
    expect(screen.getAllByText(/^Messaggio per/)).toHaveLength(1);
    expect(screen.getByText('Messaggio per Giulia Rossi').closest('td')).toHaveAttribute('colspan', '6');
  });

  it('senza righe mostra il testo vuoto dentro la tabella, con l\'intestazione', () => {
    monta({ righe: [], testoVuoto: 'Nessuno in lista.' });
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText('Nessuno in lista.')).toBeInTheDocument();
  });

  it('idRiga mette data-card sulla riga e la rende raggiungibile col fuoco da codice', () => {
    monta({ idRiga: (r: Riga) => `persona:${r.id}` });
    const riga = document.querySelector<HTMLElement>('[data-card="persona:b"]')!;
    expect(riga).toHaveAttribute('tabindex', '-1');
    riga.focus();
    expect(riga).toHaveFocus();
  });
});

describe('Tabella – ordinamento dalle intestazioni', () => {
  it('con un ordine le intestazioni ordinabili sono pulsanti con aria-sort; le altre no', () => {
    const ordine = creaOrdineProva();
    monta({ ordine });
    const th = (nome: string) => screen.getAllByRole('columnheader').find((h) => h.textContent?.includes(nome))!;
    expect(th('Persona')).toHaveAttribute('aria-sort', 'ascending');
    expect(th('Da quanto')).toHaveAttribute('aria-sort', 'none');
    expect(within(th('Persona')).getByRole('button', { name: 'Persona' })).toBeInTheDocument();
    expect(th('Aspetta')).not.toHaveAttribute('aria-sort');
    expect(within(th('Aspetta')).queryByRole('button')).toBeNull();
  });

  it('un tocco cambia colonna dal suo verso iniziale, il secondo inverte, e aria-sort lo dice', async () => {
    const ordine = creaOrdineProva();
    monta({ ordine });
    const u = userEvent.setup();
    const th = (nome: string) => screen.getAllByRole('columnheader').find((h) => h.textContent?.includes(nome))!;
    await u.click(within(th('Da quanto')).getByRole('button'));
    expect(th('Da quanto')).toHaveAttribute('aria-sort', 'descending');
    expect(th('Persona')).toHaveAttribute('aria-sort', 'none');
    await u.click(within(th('Da quanto')).getByRole('button'));
    expect(th('Da quanto')).toHaveAttribute('aria-sort', 'ascending');
  });

  it('si ordina anche con la tastiera (Invio e Spazio sul pulsante dell\'intestazione)', async () => {
    const ordine = creaOrdineProva();
    monta({ ordine });
    const u = userEvent.setup();
    await u.tab();
    const primo = screen.getByRole('button', { name: 'Persona' });
    expect(primo).toHaveFocus();
    await u.keyboard('{Enter}');
    expect(ordine.verso).toBe('giu');
    await u.keyboard(' ');
    expect(ordine.verso).toBe('su');
    await u.tab();
    expect(screen.getByRole('button', { name: 'Da quanto' })).toHaveFocus();
  });

  it('la freccia c\'è solo sulla colonna scelta', () => {
    monta({ ordine: creaOrdineProva() });
    expect(screen.getByRole('button', { name: 'Persona' }).querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Da quanto' }).querySelector('svg')).toBeNull();
  });

  it('con una colonna sola da ordinare le intestazioni restano testo', () => {
    const ordine = creaOrdine<Riga>('sola', [{ id: 'nome', titolo: 'Persona', confronta: perTesto((r) => r.nome) }], { colonna: 'nome' });
    monta({ ordine });
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getAllByRole('columnheader').some((h) => h.hasAttribute('aria-sort'))).toBe(false);
  });
});

describe('Tabella – sotto 768 px ogni riga è una scheda', () => {
  beforeEach(() => {
    schermo.media = false;
    schermo.larga = false;
  });

  it('un elenco di schede, senza tabella, con il nome in alto e gli altri valori con la loro etichetta', () => {
    monta();
    expect(screen.queryByRole('table')).toBeNull();
    const schede = within(screen.getByRole('list', { name: 'Persone in attesa' })).getAllByRole('listitem');
    expect(schede).toHaveLength(3);
    const prima = schede[0];
    expect(prima.querySelector('.nome-s')).toHaveTextContent('Giulia Rossi');
    // l'etichetta breve per la scheda; «Nota» è solo della tabella
    expect(within(prima).getByText('Aspetta')).toBeInTheDocument();
    expect(within(prima).queryByText('Aspetta · per corso')).toBeNull();
    expect(within(prima).getByText('Da quanto')).toBeInTheDocument();
    expect(within(prima).queryByText('Nota')).toBeNull();
    expect(within(prima).queryByText('solo tabella')).toBeNull();
  });

  it('i valori stanno in una griglia a due colonne; quelli «larghi» occupano tutta la riga', () => {
    monta();
    const valori = [...document.querySelectorAll('.scheda:first-child .valore')];
    expect(valori).toHaveLength(2);
    expect(valori[0]).not.toHaveClass('larga'); // «Da quanto»
    expect(valori[1]).toHaveClass('larga'); // «Aspetta»: l'elenco dei corsi
  });

  it('le azioni stanno nella testa della scheda, la riga «sotto» in fondo', () => {
    monta({ azioni, sotto });
    const scheda = screen.getAllByRole('listitem')[0];
    expect(scheda.querySelector('.testa-s')).toContainElement(within(scheda).getByRole('button', { name: 'Azioni per Giulia Rossi' }));
    expect(scheda.querySelector('.sotto-s')).toHaveTextContent('Messaggio per Giulia Rossi');
  });

  it('senza nessuna colonna «principale» il nome è la prima colonna', () => {
    monta({ colonne: colonne.map((c) => ({ ...c, principale: false })) });
    expect(document.querySelector('.scheda .nome-s')).toHaveTextContent('Giulia Rossi');
  });

  it('non ci sono intestazioni da toccare: l\'ordine si sceglie dal menu nella barra', () => {
    monta({ ordine: creaOrdineProva() });
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('senza righe, lo stato vuoto in una card', () => {
    monta({ righe: [], testoVuoto: 'Nessuno in lista.' });
    expect(screen.getByText('Nessuno in lista.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
  });
});

describe('Tabella – scelte per la scheda', () => {
  beforeEach(() => {
    schermo.media = false;
    schermo.larga = false;
  });

  it('i valori «larghi» vanno per ultimi, dopo quelli a mezza riga', () => {
    monta();
    const etichette = [...document.querySelectorAll('.scheda:first-child .etichetta-s')].map((e) => e.textContent);
    expect(etichette).toEqual(['Da quanto', 'Aspetta']);
  });

  it('mostraSe toglie il valore (e la sua etichetta) dalla scheda quando non c\'è; soloScheda aggiunge una colonna che la tabella non ha', () => {
    const importo = createRawSnippet((r: () => Riga) => ({ render: () => `<span>${r().giorni} €</span>` }));
    const cols: ColonnaTabella<Riga>[] = [
      ...colonne,
      { id: 'importo', titolo: 'Importo', cella: importo, soloScheda: true, mostraSe: (r) => r.giorni != null },
    ];
    monta({ colonne: cols });
    const schede = screen.getAllByRole('listitem');
    expect(within(schede[0]).getByText('Importo')).toBeInTheDocument();
    expect(within(schede[2]).queryByText('Importo')).toBeNull(); // Anna Verdi: nessun valore
    cleanup();
    schermo.media = true;
    monta({ colonne: cols });
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent?.trim())).not.toContain('Importo');
  });
});

describe('Tabella – sempre tabella (schede={false}, cornice={false})', () => {
  it('sotto i 768 px resta una tabella, senza card intorno', () => {
    schermo.media = false;
    schermo.larga = false;
    monta({ schede: false, cornice: false });
    expect(screen.getByRole('table', { name: 'Persone in attesa' })).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
    expect(document.querySelector('.card')).toBeNull();
  });
});
