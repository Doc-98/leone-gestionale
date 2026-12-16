import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Corso, type Piano } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import Percorsi from './Percorsi.svelte';

/** La pagina «Percorsi dei corsi» (ADR 0033): mappa, card per percorso, senza percorso, mosse e errori. Dati inventati. */
const corso = (id: string, nome: string, successivo: string | null = null, extra: Partial<Corso> = {}): Corso => ({
  id, impiantoId: 'i1', nome, tipo: 'SCUOLA_NUOTO', livello: null, etaDa: 5, etaA: 7, istruttore: null, istruttori: [], note: null,
  attivo: true, colore: null, lezioni: [], livelloSuccessivoId: successivo, ...extra,
});
const CORSI = (): Corso[] => [
  corso('d1', 'Delfino Uno', 'd2', { colore: '#2E9E5B' }),
  corso('d2', 'Delfino Due', 'd3'),
  corso('d3', 'Delfino Tre'),
  corso('g1', 'Gabbiano', 'd2'), // confluisce in «Delfino Due»
  corso('s1', 'Medusa'),
  corso('s2', 'Spigola', null, { attivo: false }),
  corso('x1', 'Altro impianto', null, { impiantoId: 'i2' }),
];
const piano = (gestiti = ['i1']): Piano => ({ da: '2026-12-05', a: '2026-12-05', spazi: [], fasce: [], occorrenze: [], impiantiGestiti: gestiti, impiantiIscrizioni: gestiti });

let salva: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  schermo.larga = false;
  vi.spyOn(api, 'corsi').mockResolvedValue(CORSI());
  vi.spyOn(api, 'piano').mockResolvedValue(piano());
  vi.spyOn(api, 'impianti').mockResolvedValue([{ id: 'i1', nome: 'Piscina' }, { id: 'i2', nome: 'Palestra' }]);
  salva = vi.spyOn(api, 'salvaPercorsi').mockImplementation(async (input) => ({ impiantoId: input.impiantoId, collegamenti: input.collegamenti }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  schermo.larga = false;
});

const monta = async () => {
  render(Percorsi);
  await screen.findByRole('heading', { name: 'Delfino Uno → Delfino Tre' });
};
const nomiBinario = () => screen.getAllByLabelText(/^Sposta «/).map((e) => e.getAttribute('aria-label')!.slice(8, -1));

describe('Percorsi – come si presenta', () => {
  it('mappa, una card per percorso, ramo sotto la sua fermata e corsi senza percorso con lo spento in fondo', async () => {
    await monta();
    expect(screen.getByText('1 percorso · 4 corsi collegati · 2 senza percorso')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vai al percorso «Delfino Uno → Delfino Tre»' })).toBeInTheDocument();
    expect(nomiBinario()).toEqual(['Delfino Uno', 'Delfino Due', 'Delfino Tre']);
    expect(screen.getByText(/arriva anche in «Delfino Due»/)).toBeInTheDocument();
    const senza = screen.getByRole('region', { name: 'Senza percorso' });
    const righe = within(senza).getAllByRole('listitem');
    expect(righe[0]).toHaveTextContent('Medusa');
    expect(righe[1]).toHaveTextContent('Spigola');
    expect(righe[1]).toHaveTextContent('Spento');
    expect(screen.queryByText('Altro impianto')).not.toBeInTheDocument();
  });

  it('«età · N turni» sotto il nome, senza interruttori né colori scritti a mano nei pallini senza colore', async () => {
    await monta();
    expect(screen.getAllByText('5–7 anni · 0 turni').length).toBeGreaterThan(0);
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
  });

  it('la tendina «Impianto» c\'è solo con più impianti gestiti', async () => {
    await monta();
    expect(screen.queryByLabelText('Impianto')).not.toBeInTheDocument();
    cleanup();
    vi.mocked(api.piano).mockResolvedValue(piano(['i1', 'i2']));
    await monta();
    const tendina = screen.getByLabelText('Impianto');
    await userEvent.selectOptions(tendina, 'Palestra');
    expect(await screen.findByText('Nessun percorso.', { selector: '.testo' })).toBeInTheDocument();
  });

  it('un tocco sulla mappa mette il fuoco sul titolo del percorso', async () => {
    await monta();
    await userEvent.click(screen.getByRole('button', { name: 'Vai al percorso «Delfino Uno → Delfino Tre»' }));
    const titolo = screen.getByRole('heading', { name: 'Delfino Uno → Delfino Tre' });
    expect(titolo).toHaveAttribute('tabindex', '-1');
    expect(titolo).toHaveFocus();
  });

  it('senza permesso sull\'impianto è in sola lettura: niente maniglie, cestini, «+» né «Nuovo percorso»', async () => {
    vi.mocked(api.piano).mockResolvedValue(piano([]));
    await monta();
    expect(screen.queryAllByLabelText(/^Sposta «/)).toHaveLength(0);
    expect(screen.queryAllByLabelText(/^Rimuovi «/)).toHaveLength(0);
    expect(screen.queryByLabelText(/^Aggiungi «/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nuovo percorso/ })).not.toBeInTheDocument();
  });
});

describe('Percorsi – ogni mossa salva subito', () => {
  it('freccia giù sulla maniglia: una chiamata con solo le coppie che cambiano e l\'annuncio dello spostamento', async () => {
    await monta();
    screen.getByLabelText('Sposta «Delfino Due»').focus();
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(salva).toHaveBeenCalledTimes(1));
    const { impiantoId, collegamenti } = salva.mock.calls[0][0] as { impiantoId: string; collegamenti: { corsoId: string; successivoId: string | null }[] };
    expect(impiantoId).toBe('i1');
    expect(collegamenti).toHaveLength(3); // d1 → d3, d3 → d2, d2 → null; il ramo (g1 → d2) non cambia e segue la sua fermata
    expect(collegamenti).toEqual(expect.arrayContaining([{ corsoId: 'd1', successivoId: 'd3' }, { corsoId: 'd3', successivoId: 'd2' }, { corsoId: 'd2', successivoId: null }]));
    expect(screen.getByText('Delfino Due spostato al posto 3 di 3')).toBeInTheDocument();
    expect(nomiBinario()).toEqual(['Delfino Uno', 'Delfino Tre', 'Delfino Due']);
    expect(screen.getByText(/arriva anche in «Delfino Due»/)).toBeInTheDocument();
    expect(screen.queryByTestId('messaggio')).not.toBeInTheDocument();
  });

  it('se il server dice no l\'ordine torna com\'era e il motivo sta nell\'unico messaggio sotto la barra', async () => {
    salva.mockRejectedValue(new ErroreApi(409, 'Non si può salvare: i corsi girerebbero in tondo.\nCosa fare: ricarica la pagina.', false, 'LIVELLI_IN_TONDO'));
    await monta();
    screen.getByLabelText('Sposta «Delfino Due»').focus();
    await userEvent.keyboard('{ArrowDown}');
    const avviso = await screen.findByTestId('messaggio');
    expect(avviso).toHaveTextContent('Non si può salvare:');
    expect(avviso.querySelector('b')).toHaveTextContent('Non si può salvare:');
    expect(screen.getAllByTestId('messaggio')).toHaveLength(1);
    await waitFor(() => expect(nomiBinario()).toEqual(['Delfino Uno', 'Delfino Due', 'Delfino Tre']));
  });

  it('il cestino «Rimuovi?» chiede conferma, poi stacca il corso: chi lo seguiva passa al successivo', async () => {
    await monta();
    const cestino = screen.getByRole('button', { name: 'Rimuovi «Delfino Due» dal percorso' });
    await userEvent.click(cestino);
    expect(salva).not.toHaveBeenCalled();
    expect(cestino).toHaveTextContent('Rimuovi?');
    await userEvent.click(cestino);
    await waitFor(() => expect(salva).toHaveBeenCalledTimes(1));
    const { collegamenti } = salva.mock.calls[0][0] as { collegamenti: { corsoId: string; successivoId: string | null }[] };
    expect(collegamenti).toEqual(expect.arrayContaining([{ corsoId: 'd1', successivoId: 'd3' }, { corsoId: 'g1', successivoId: 'd3' }, { corsoId: 'd2', successivoId: null }]));
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Senza percorso' })).getByText('Delfino Due')).toBeInTheDocument());
  });

  it('il cestino di un ramo toglie solo quel corso', async () => {
    await monta();
    const cestino = screen.getByRole('button', { name: 'Rimuovi «Gabbiano» dal percorso' });
    await userEvent.click(cestino);
    await userEvent.click(cestino);
    await waitFor(() => expect(salva).toHaveBeenCalledWith({ impiantoId: 'i1', collegamenti: [{ corsoId: 'g1', successivoId: null }] }));
  });

  it('un errore nel togliere un corso lo lascia dov\'era e lo dice', async () => {
    salva.mockRejectedValue(new ErroreApi(403, 'Non puoi modificare i percorsi.\nCosa fare: chiedi il permesso.'));
    await monta();
    const cestino = screen.getByRole('button', { name: 'Rimuovi «Delfino Tre» dal percorso' });
    await userEvent.click(cestino);
    await userEvent.click(cestino);
    expect(await screen.findByTestId('messaggio')).toHaveTextContent('Non puoi modificare i percorsi.');
    expect(nomiBinario()).toContain('Delfino Tre');
  });
});

describe('Percorsi – errori, coda e fuoco', () => {
  it('dopo un errore si ricarica dal server, così la mossa dopo parte dallo stato vero', async () => {
    salva.mockRejectedValueOnce(new ErroreApi(409, 'Non si può salvare: i livelli girerebbero in tondo.\nCosa fare: togli un collegamento.', false, 'LIVELLI_IN_TONDO'));
    await monta();
    const prima = vi.mocked(api.corsi).mock.calls.length;
    screen.getByLabelText('Sposta «Delfino Due»').focus();
    await userEvent.keyboard('{ArrowDown}');
    await screen.findByTestId('messaggio');
    expect(vi.mocked(api.corsi).mock.calls.length).toBe(prima + 1);
    await waitFor(() => expect(nomiBinario()).toEqual(['Delfino Uno', 'Delfino Due', 'Delfino Tre']));
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(salva).toHaveBeenCalledTimes(2));
  });

  it('se una mossa fallisce, le mosse già in coda dopo di lei si scartano senza chiamare il server', async () => {
    let rifiuta!: (e: unknown) => void;
    salva.mockImplementationOnce(() => new Promise((_, no) => { rifiuta = no; }));
    await monta();
    screen.getByLabelText('Sposta «Delfino Due»').focus();
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{ArrowUp}'); // seconda mossa, in coda dietro la prima
    await waitFor(() => expect(salva).toHaveBeenCalledTimes(1));
    rifiuta(new ErroreApi(400, 'Non si può salvare: corso inesistente.\nCosa fare: ricarica la pagina.'));
    expect(await screen.findByTestId('messaggio')).toHaveTextContent('Non si può salvare: corso inesistente.');
    await waitFor(() => expect(nomiBinario()).toEqual(['Delfino Uno', 'Delfino Due', 'Delfino Tre']));
    expect(salva).toHaveBeenCalledTimes(1);
  });

  it('togliendo il corso con l\'id più piccolo la card resta la stessa (il titolo è lo stesso elemento)', async () => {
    await monta();
    const titolo = screen.getByRole('heading', { name: 'Delfino Uno → Delfino Tre' });
    const cestino = screen.getByRole('button', { name: 'Rimuovi «Gabbiano» dal percorso' });
    await userEvent.click(cestino);
    await userEvent.click(cestino);
    await waitFor(() => expect(screen.queryByText(/arriva anche in/)).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Delfino Uno → Delfino Tre' })).toBe(titolo);
  });

  it('chi non può modificare non legge «cestino» nel messaggio dei giri', async () => {
    vi.mocked(api.piano).mockResolvedValue(piano([]));
    vi.mocked(api.corsi).mockResolvedValue([corso('a', 'Orca', 'b'), corso('b', 'Narvalo', 'a')]);
    render(Percorsi);
    expect(await screen.findByTestId('messaggio')).not.toHaveTextContent(/cestino/);
  });

  it('la riga del ramo ha lo spazio prima del «·» e la mappa evidenzia la riga scelta', async () => {
    await monta();
    expect(screen.getByText(/arriva anche in «Delfino Due» · 5–7 anni/)).toBeInTheDocument();
    const riga = screen.getByRole('button', { name: 'Vai al percorso «Delfino Uno → Delfino Tre»' });
    expect(riga).not.toHaveClass('scelto');
    await userEvent.click(riga);
    expect(riga).toHaveClass('scelto');
    expect(riga).toHaveAttribute('aria-current', 'true');
  });
});

describe('Percorsi – i fogli', () => {
  it('«+» su un corso senza percorso: percorso e «Dove» (in fondo di base), salva e si chiude', async () => {
    await monta();
    await userEvent.click(screen.getByRole('button', { name: 'Aggiungi «Medusa» a un percorso…' }));
    const foglio = await screen.findByRole('dialog');
    expect(within(foglio).getByRole('button', { name: 'In fondo' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(foglio).getByRole('button', { name: 'Aggiungi il corso' }));
    await waitFor(() => expect(salva).toHaveBeenCalledWith({ impiantoId: 'i1', collegamenti: [{ corsoId: 'd3', successivoId: 's1' }] }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(nomiBinario()).toEqual(['Delfino Uno', 'Delfino Due', 'Delfino Tre', 'Medusa']);
  });

  it('«Arriva anche in…» con la fermata: un ramo nuovo; si può aggiungere anche un corso spento', async () => {
    await monta();
    await userEvent.click(screen.getByRole('button', { name: 'Aggiungi «Spigola» a un percorso…' }));
    const foglio = await screen.findByRole('dialog');
    await userEvent.click(within(foglio).getByRole('button', { name: 'Arriva anche in…' }));
    await userEvent.selectOptions(within(foglio).getByLabelText('Fermata'), 'Delfino Tre');
    await userEvent.click(within(foglio).getByRole('button', { name: 'Aggiungi il corso' }));
    await waitFor(() => expect(salva).toHaveBeenCalledWith({ impiantoId: 'i1', collegamenti: [{ corsoId: 's2', successivoId: 'd3' }] }));
  });

  it('«Aggiungi un corso…» dentro un percorso sceglie il corso tra i senza percorso; l\'errore resta nel foglio', async () => {
    salva.mockRejectedValue(new ErroreApi(400, 'Non si può salvare: il corso è di un altro impianto.\nCosa fare: ricarica la pagina.'));
    await monta();
    await userEvent.click(screen.getByRole('button', { name: 'Aggiungi un corso…' }));
    const foglio = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(foglio).getByLabelText('Corso'), 'Spigola');
    await userEvent.click(within(foglio).getByRole('button', { name: "All'inizio" }));
    await userEvent.click(within(foglio).getByRole('button', { name: 'Aggiungi il corso' }));
    expect(await within(foglio).findByTestId('messaggio')).toHaveTextContent('Non si può salvare:');
    expect(screen.getByRole('dialog')).toBeInTheDocument(); // il foglio resta aperto
    expect(screen.queryByRole('region', { name: 'Senza percorso' })!.textContent).toContain('Spigola'); // e lo stato è tornato com'era
  });

  it('«Nuovo percorso…»: primo corso e «Poi», tra i corsi senza percorso', async () => {
    schermo.larga = true;
    await monta();
    await userEvent.click(screen.getByRole('button', { name: 'Nuovo percorso…' }));
    const foglio = await screen.findByRole('dialog');
    expect(within(foglio).getByLabelText('Primo corso')).toHaveValue('s1');
    expect(within(foglio).getByLabelText('Poi')).toHaveValue('s2');
    await userEvent.click(within(foglio).getByRole('button', { name: 'Crea il percorso' }));
    await waitFor(() => expect(salva).toHaveBeenCalledWith({ impiantoId: 'i1', collegamenti: [{ corsoId: 's1', successivoId: 's2' }] }));
    expect(await screen.findByRole('heading', { name: 'Medusa → Spigola' })).toBeInTheDocument();
  });

  it('«Sciogli il percorso…» dice cosa succede e poi slega tutti i corsi (anche il ramo)', async () => {
    await monta();
    await userEvent.click(screen.getByRole('button', { name: /Altre azioni del percorso/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sciogli il percorso…' }));
    const foglio = await screen.findByRole('dialog');
    expect(foglio).toHaveTextContent('I 4 corsi tornano senza percorso');
    await userEvent.click(within(foglio).getByRole('button', { name: 'Sciogli il percorso' }));
    await waitFor(() => expect(salva).toHaveBeenCalledTimes(1));
    const { collegamenti } = salva.mock.calls[0][0] as { collegamenti: { corsoId: string; successivoId: string | null }[] };
    expect(collegamenti.map((c) => c.corsoId).sort()).toEqual(['d1', 'd2', 'g1']);
    expect(collegamenti.every((c) => c.successivoId === null)).toBe(true);
    expect(await screen.findByText('Nessun percorso.', { selector: '.testo' })).toBeInTheDocument();
  });

  it('«Attacca un altro percorso in coda…» porta l\'ultimo corso al primo dell\'altro', async () => {
    vi.mocked(api.corsi).mockResolvedValue([...CORSI(), corso('a1', 'Squalo Uno', 'a2'), corso('a2', 'Squalo Due')]);
    await monta();
    await userEvent.click(screen.getAllByRole('button', { name: /Altre azioni del percorso/ })[0]);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Attacca un altro percorso in coda…' }));
    const foglio = await screen.findByRole('dialog');
    await userEvent.click(within(foglio).getByRole('button', { name: 'Attacca il percorso' }));
    await waitFor(() => expect(salva).toHaveBeenCalledTimes(1));
    const { collegamenti } = salva.mock.calls[0][0] as { collegamenti: { corsoId: string; successivoId: string | null }[] };
    expect(collegamenti).toHaveLength(1);
    expect(['d3', 'a2']).toContain(collegamenti[0].corsoId);
  });
});

describe('Percorsi – dati vecchi', () => {
  it('i corsi che girano in tondo stanno in una card con i soli cestini, e il messaggio è uno solo', async () => {
    vi.mocked(api.corsi).mockResolvedValue([corso('a', 'Orca', 'b'), corso('b', 'Narvalo', 'a'), corso('c', 'Foca')]);
    render(Percorsi);
    const card = await screen.findByRole('region', { name: 'Corsi che girano in tondo' });
    expect(within(card).getAllByRole('listitem')).toHaveLength(2);
    expect(within(card).queryAllByLabelText(/^Sposta/)).toHaveLength(0);
    expect(screen.getAllByTestId('messaggio')).toHaveLength(1);
    expect(screen.getByTestId('messaggio')).toHaveTextContent('Non si possono ordinare:');
    const cestino = within(card).getByRole('button', { name: 'Rimuovi «Orca» dal percorso' });
    await userEvent.click(cestino);
    await userEvent.click(cestino);
    await waitFor(() => expect(salva).toHaveBeenCalledWith({ impiantoId: 'i1', collegamenti: [{ corsoId: 'b', successivoId: null }, { corsoId: 'a', successivoId: null }] }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Corsi che girano in tondo' })).not.toBeInTheDocument());
  });

  it('durante il caricamento iniziale mostra lo skeleton accessibile con «Carico…»', () => {
    vi.mocked(api.corsi).mockReturnValue(new Promise(() => {}));
    render(Percorsi);
    const scheletro = screen.getAllByRole('status').find((s) => s.getAttribute('aria-busy') === 'true');
    expect(scheletro).toBeDefined();
    expect(scheletro!.textContent).toContain('Carico…');
  });
});
