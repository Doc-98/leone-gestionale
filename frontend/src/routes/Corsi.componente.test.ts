import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Corso, type Lezione, type Piano } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import Corsi from './Corsi.svelte';

/** L'elenco dei corsi (blocco 7, Piscina, lotto 1): stati vuoti, un solo principale, pillole, chip con la ✓. Dati inventati. */
const lezione = (inAttesa: number): Lezione => ({
  id: 'l1', giornoSettimana: 1, inizio: '17:00:00', fine: '17:45:00', validaDal: '2026-09-01', validaAl: null, spazi: [], istruttore: null, istruttori: [],
  cadenza: 'SETTIMANALE', posti: 8, iscritti: 3, inAttesa, iniziato: false,
});
const corso = (id: string, nome: string, inAttesa: number, attivo = true): Corso => ({
  id, impiantoId: 'i1', nome, tipo: 'SCUOLA_NUOTO', livello: null, etaDa: null, etaA: null, istruttore: { id: 'p1', nome: 'Marta Esempio' },
  istruttori: [{ id: 'p1', nome: 'Marta Esempio' }], note: null, attivo, colore: null, lezioni: [lezione(inAttesa)], livelloSuccessivoId: null,
});
const piano: Piano = { da: '2026-11-30', a: '2026-11-30', spazi: [], fasce: [], occorrenze: [], impiantiGestiti: ['i1'], impiantiIscrizioni: ['i1'] };

beforeEach(() => {
  location.hash = '#/corsi';
  vi.spyOn(api, 'piano').mockResolvedValue(piano);
  vi.spyOn(api, 'personale').mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  location.hash = '';
});

describe('Corsi – stati vuoti e caricamento', () => {
  it('mentre carica c\'è «Carico…» (StatoVuoto) e non «Caricamento…»', () => {
    vi.spyOn(api, 'corsi').mockReturnValue(new Promise(() => {}));
    render(Corsi);
    expect(screen.getByRole('status')).toHaveTextContent('Carico…');
    expect(document.body.textContent).not.toContain('Caricamento…');
  });

  it('un corso che non c\'è dice «Corso non trovato.» e il ritorno è il pulsante-icona «Torna ai corsi» nella barra', async () => {
    location.hash = '#/corsi/inesistente';
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    render(Corsi);
    expect(await screen.findByText('Corso non trovato.')).toHaveClass('testo');
    const ritorno = screen.getByRole('link', { name: 'Torna ai corsi' });
    expect(ritorno).toHaveClass('azione', 'cornice');
    expect(ritorno).toHaveAttribute('href', '#/corsi');
    expect(ritorno.querySelector('svg')).not.toBeNull();
    expect(ritorno.textContent).not.toContain('→');
  });

  it('con i filtri che non lasciano niente: una riga «Nessun corso con questi filtri.»', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    render(Corsi);
    await screen.findByText('Delfini');
    await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(await screen.findByText('Nessun corso con questi filtri.')).toHaveClass('testo');
  });
});

describe('Corsi – rimando ai percorsi', () => {
  it('nella barra c\'è il rimando «Percorsi dei corsi» (pulsante secondario con l\'icona; sul telefono pulsante-icona)', async () => {
    schermo.larga = true;
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    render(Corsi);
    const rimando = await screen.findByRole('link', { name: 'Percorsi dei corsi' });
    expect(rimando).toHaveAttribute('href', '#/percorsi');
    expect(rimando).toHaveClass('btn', 'btn-secondary');
    expect(rimando.querySelector('svg')).not.toBeNull();
    cleanup();
    schermo.larga = false;
    render(Corsi);
    const icona = await screen.findByRole('link', { name: 'Percorsi dei corsi' });
    expect(icona).toHaveClass('azione', 'cornice');
    expect(icona).toHaveAttribute('href', '#/percorsi');
  });
});

describe('Corsi – pulsanti, pillole e chip', () => {
  it('«Nuovo corso…» è l\'unico btn-primary e non è più «compatto»', async () => {
    schermo.larga = true;
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    const { container } = render(Corsi);
    const nuovo = await screen.findByRole('button', { name: 'Nuovo corso…' });
    expect(nuovo).toHaveClass('btn-primary');
    expect(nuovo).not.toHaveClass('compatto');
    expect(container.querySelectorAll('.btn-primary')).toHaveLength(1);
    schermo.larga = false;
  });

  it('«Solo attivi» e «Tutte» accesi sono chip chiari con la ✓, non due pulsanti scuri (niente `--fill` nei filtri)', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    render(Corsi);
    await screen.findByText('Delfini');
    const attivi = screen.getByRole('button', { name: 'Solo attivi' });
    const tutte = screen.getByRole('button', { name: /^Tutte/ });
    for (const chip of [attivi, tutte]) {
      expect(chip).toHaveAttribute('aria-pressed', 'true');
      expect(chip.querySelector('svg')).not.toBeNull();
    }
    const sorgente = (await import('./Corsi.svelte?raw')).default;
    const regola = /\.filtri \.chip\[aria-pressed='true'\] \{([^}]*)\}/.exec(sorgente)![1];
    expect(regola).toContain('--cloro-soft');
    expect(regola).not.toContain('--fill');
  });

  it('«in attesa» e «non attivo» sono pillole (`.pill`), non classi locali', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 2), corso('k2', 'Tartarughe', 0, false)]);
    render(Corsi);
    await screen.findByText('Delfini');
    expect(screen.getByText('2 in attesa')).toHaveClass('pill', 'warn');
    await fireEvent.click(screen.getByRole('button', { name: 'Solo attivi' }));
    expect(await screen.findByText('non attivo')).toHaveClass('pill');
    expect(document.querySelector('.attesa-t, .tag.t-altro')).toBeNull();
  });

  it('il chip «Con lista d\'attesa» porta la ✓ quando è acceso', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 2)]);
    render(Corsi);
    const chip = await screen.findByRole('button', { name: /Con lista d'attesa/ });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    const prima = chip.querySelector('svg')?.innerHTML;
    await fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(chip.querySelector('svg')?.innerHTML).not.toBe(prima));
    expect(chip.querySelector('svg path')?.getAttribute('d')).toBe('m5 12 4 4 10-10');
  });

  it('i plurali passano da quanti(): «1 turno», «1 corso attivo»', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    render(Corsi);
    expect(await screen.findByText(/1 corso attivo · 1 turno · 3 iscrizioni/)).toBeInTheDocument();
  });
});

describe('Corsi – la barra di pagina (blocco 7, lotto 2)', () => {
  afterEach(() => {
    schermo.larga = false;
  });

  it('il titolo è nella barra; sul telefono «Nuovo corso…» è un pulsante-icona con cornice', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    render(Corsi);
    expect(await screen.findByRole('heading', { level: 1, name: 'Corsi' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Nuovo corso…' })).toHaveClass('azione', 'cornice');
  });

  it('Categorie / Elenco sono la vista della barra (un solo segmentato, ricordato) e «Attivi / Tutti» non è più un segmentato', async () => {
    schermo.larga = true;
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    render(Corsi);
    const vista = await screen.findByRole('group', { name: 'Come mostrare i corsi' });
    expect(vista).toHaveClass('seg');
    expect(document.querySelectorAll('.seg')).toHaveLength(1);
    expect(screen.queryByRole('group', { name: 'Quali corsi' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Elenco' }));
    expect(Object.values({ ...localStorage })).toContain('elenco');
  });

  it('«Solo attivi» è un chip premuto nella fila dei filtri: toglierlo mostra anche i corsi non attivi', async () => {
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0), corso('k2', 'Tartarughe', 0, false)]);
    render(Corsi);
    const chip = await screen.findByRole('button', { name: 'Solo attivi' });
    expect(chip).toHaveClass('chip');
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Tartarughe')).toBeNull();
    await fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    expect(await screen.findByText('Tartarughe')).toBeInTheDocument();
  });

  it('il «Nuovo corso…» apre un foglio con un solo principale accent, «Annulla» accanto, e non si chiude mentre salva', async () => {
    schermo.larga = true;
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0)]);
    let finisci: (c: Corso) => void = () => {};
    const crea = vi.spyOn(api, 'creaCorso').mockReturnValue(new Promise((r) => (finisci = r)));
    render(Corsi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Nuovo corso…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Nuovo corso' });
    expect(foglio.querySelectorAll('.btn-primary')).toHaveLength(0);
    expect(foglio.querySelector('.btn-accent')).toHaveTextContent('Aggiungi il corso');
    await fireEvent.input(foglio.querySelector('input[maxlength="120"]')!, { target: { value: 'Pinguini' } });
    await fireEvent.submit(foglio.querySelector('form')!);
    await waitFor(() => expect(crea).toHaveBeenCalled());
    // sta salvando: il pulsante lo dice, «Annulla» è spento, Esc non chiude
    expect(foglio.querySelector('.btn-accent')).toHaveTextContent('Aggiungo…');
    expect(screen.getByRole('button', { name: 'Annulla' })).toBeDisabled();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Nuovo corso' })).toBeInTheDocument();
    finisci({ ...corso('k9', 'Pinguini', 0) });
  });
});

describe('Corsi – la tabella (blocco 7, lotto 3)', () => {
  it('l\'elenco è una tabella con intestazioni .lbl e righe alternate dentro ogni gruppo; l\'ordine resta il menu «Ordina per»', async () => {
    schermo.larga = true;
    localStorage.setItem('corsi.vista', 'elenco');
    vi.spyOn(api, 'corsi').mockResolvedValue([corso('k1', 'Delfini', 0), corso('k2', 'Aquile', 0), corso('k3', 'Balene', 0)]);
    render(Corsi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Elenco' }));
    await screen.findByRole('link', { name: /Delfini/ });
    const teste = [...document.querySelectorAll('.tab-c thead th')].filter((th) => th.textContent?.trim() && !th.querySelector('.sr'));
    expect(teste.length).toBeGreaterThanOrEqual(6);
    for (const th of teste) expect(th).toHaveClass('lbl');
    const righe = [...document.querySelectorAll('tr.riga')];
    expect(righe).toHaveLength(3);
    expect(righe.map((r) => r.classList.contains('alt'))).toEqual([false, true, false]);
    expect(screen.getByLabelText(/Ordina per/)).toBeInTheDocument();
  });
});
