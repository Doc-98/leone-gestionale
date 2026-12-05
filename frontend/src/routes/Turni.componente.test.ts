import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Richiesta, type Turno } from '../lib/api';
import Turni from './Turni.svelte';

/** I miei turni e il foglio «Chiedi un cambio» (blocco 7, Il mio lavoro, lotto 2). Dati inventati; oggi è mer 2/12/2026. */
const t = (id: string, data: string, inizio: string, fine: string, o: Partial<Turno> = {}): Turno => ({
  id, data, inizio: `${inizio}:00`, fine: `${fine}:00`, ore: 4, impiantoId: 'i', postazioneId: 'p', mansione: 'Assistente spogliatoio',
  postazione: 'Spogliatoio M · postazione 1', stato: 'PIANIFICATO', note: null, persona: null, ...o,
});
const mioOggi = t('t1', '2026-12-02', '15:00', '19:00');
const mioSabato = t('t2', '2026-12-05', '09:30', '13:15');
const collega = t('t3', '2026-12-03', '16:00', '19:00', { persona: { id: 'g', nome: 'Giulia Esempio' } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-02T12:00:00'));
  localStorage.clear();
  vi.spyOn(api, 'turniMiei').mockResolvedValue([mioOggi, mioSabato]);
  vi.spyOn(api, 'turniStaff').mockResolvedValue([mioOggi, mioSabato, collega]);
  vi.spyOn(api, 'richiesteMie').mockResolvedValue([]);
  vi.spyOn(api, 'richiesteAperte').mockResolvedValue([]);
  vi.spyOn(api, 'riepilogoMio').mockResolvedValue({ righe: [] } as never);
  vi.spyOn(api, 'colleghi').mockResolvedValue([{ id: 'g', nome: 'Giulia Esempio' }]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Il nome del foglio come si legge (gli spazi insecabili e i legami del titolo non contano). */
const nome = (el: HTMLElement) => (el.getAttribute('aria-label') ?? '').replace(/\u00a0/g, ' ').replace(/\u2060/g, '');
const apriFoglio = async () => {
  render(Turni);
  // il prossimo turno (hero) e le righe della settimana: il primo «Chiedi un cambio…» è quello del prossimo turno
  const bottoni = await screen.findAllByRole('button', { name: /Chiedi un cambio/ });
  await fireEvent.click(bottoni[0]);
  return await screen.findByRole('dialog');
};

describe('Turni – il foglio «Chiedi un cambio»', () => {
  it('il titolo dice data e orario del turno; «Annulla» chiude', async () => {
    const foglio = await apriFoglio();
    expect(nome(foglio)).toBe('Chiedi un cambio · mer 2/12 15:00–19:00');
    // prima la scelta del tipo, con «Annulla» e senza principale
    expect(within(foglio).getByRole('button', { name: /Sostituzione/ })).toBeInTheDocument();
    expect(within(foglio).queryByRole('button', { name: /^Chiedi a tutti$/ })).toBeNull();
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('scelto il tipo: segmentato a tre voci, principale `btn-accent` e «Annulla»', async () => {
    const foglio = await apriFoglio();
    await fireEvent.click(within(foglio).getByRole('button', { name: /Sostituzione/ }));
    const tipo = within(foglio).getByRole('group', { name: 'Tipo di richiesta' });
    expect(tipo).toHaveClass('seg');
    expect(within(tipo).getAllByRole('button').map((b) => b.textContent)).toEqual(['Sostituzione', 'Scambio', 'Cambio orario']);
    expect(within(foglio).getByRole('button', { name: 'Chiedi a tutti' })).toHaveClass('btn-accent');
    expect(within(foglio).getByRole('button', { name: 'Annulla' })).toHaveClass('btn-secondary');
    // il collega scelto ha `.scelto`
    const giulia = await within(foglio).findByRole('radio', { name: /Giulia Esempio/ });
    await fireEvent.click(giulia);
    expect(giulia).toHaveClass('scelto');
    expect(within(foglio).getByRole('radio', { name: /Chiunque sia libero/ })).not.toHaveClass('scelto');
    // la spiegazione non è più una riga di pagina: sta nel fumetto
    expect(within(foglio).getByRole('button', { name: 'Spiega la sostituzione' })).toBeInTheDocument();
    expect(foglio).not.toHaveTextContent('Se un collega accetta');
  });

  it('mentre salva è bloccato (principale «Mando…», «Annulla» spento, Esc non chiude); poi il «fatto» sta nella card del turno', async () => {
    let finisci: () => void = () => {};
    vi.spyOn(api, 'creaRichiesta').mockImplementation(() => new Promise((r) => { finisci = () => r({} as Richiesta); }));
    const foglio = await apriFoglio();
    await fireEvent.click(within(foglio).getByRole('button', { name: /Sostituzione/ }));
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Chiedi a tutti' }));
    await waitFor(() => expect(within(foglio).getByRole('button', { name: 'Mando…' })).toBeDisabled());
    expect(within(foglio).getByRole('button', { name: 'Annulla' })).toBeDisabled();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    finisci();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // il messaggio è nella card del prossimo turno (da dove si era aperto), uno solo in tutta la pagina
    const stato = screen.getByTestId('messaggio');
    expect(stato).toHaveTextContent('Richiesta pubblicata: la vede chi è libero in quell\'orario.');
    expect(stato.closest('.prossimo')).not.toBeNull();
    expect(document.querySelectorAll('p.msg')).toHaveLength(1);
  });

  it('un errore del salvataggio resta nel foglio, con quello che si era scritto; la pagina non ha messaggi', async () => {
    vi.spyOn(api, 'creaRichiesta').mockRejectedValue(new ErroreApi(409, 'Richiesta non inviata: hai già un\'altra richiesta su questo turno.\nControlla: le tue richieste.'));
    const foglio = await apriFoglio();
    await fireEvent.click(within(foglio).getByRole('button', { name: /Sostituzione/ }));
    await fireEvent.input(within(foglio).getByLabelText('Messaggio (facoltativo)'), { target: { value: 'ho un esame' } });
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Chiedi a tutti' }));
    const errore = await within(foglio).findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(foglio).getByLabelText('Messaggio (facoltativo)')).toHaveValue('ho un esame');
    expect(document.querySelectorAll('p.msg')).toHaveLength(1); // solo quello del foglio
  });

  it('dalla riga della settimana il «fatto» va in quella riga', async () => {
    vi.spyOn(api, 'creaRichiesta').mockResolvedValue({} as Richiesta);
    render(Turni);
    const bottoni = await screen.findAllByRole('button', { name: /Chiedi un cambio · sab 5/ });
    await fireEvent.click(bottoni[0]);
    const foglio = await screen.findByRole('dialog');
    expect(nome(foglio)).toBe('Chiedi un cambio · sab 5/12 09:30–13:15');
    await fireEvent.click(within(foglio).getByRole('button', { name: /Cambio orario/ }));
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Chiedi il cambio orario' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const stato = screen.getByTestId('messaggio');
    expect(stato).toHaveTextContent('Richiesta inviata: ora la deve approvare il coordinatore.');
    expect(stato.closest('[role=listitem]')).toHaveTextContent('09:30–13:15');
  });
});

describe('Turni – la pagina', () => {
  it('un solo «Chiedi un cambio…» per turno futuro (prossimo turno e righe), mai «Sostituzione…/Scambio…/Cambio orario…»', async () => {
    render(Turni);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Chiedi un cambio/ })).toHaveLength(3)); // prossimo + due righe
    expect(screen.queryByRole('button', { name: /^(Sostituzione|Scambio|Cambio orario)…$/ })).toBeNull();
  });

  it('«Ore» è un pulsante secondario con la freccia, non una card-link', async () => {
    vi.spyOn(api, 'riepilogoMio').mockResolvedValue({ righe: [{ ore: 10.75, compenso: 150 }] } as never);
    render(Turni);
    const ore = await screen.findByRole('link', { name: 'Ore' });
    expect(ore).toHaveClass('btn', 'btn-secondary', 'btn-sm');
    expect(ore.querySelector('svg')).not.toBeNull();
    expect(ore.closest('.card')).not.toBe(ore);
  });

  it('un errore di caricamento è un messaggio di blocco sotto la barra', async () => {
    vi.spyOn(api, 'turniMiei').mockRejectedValue(new ErroreApi(500, 'Non riesco a caricare i turni.'));
    render(Turni);
    const errore = await screen.findByTestId('messaggio');
    expect(errore).toHaveTextContent('Non riesco a caricare i turni.');
  });

  it('mentre carica la settimana dice «Carico…» (anche nel sottotitolo del periodo)', async () => {
    vi.spyOn(api, 'turniMiei').mockImplementation(() => new Promise(() => {}));
    vi.spyOn(api, 'turniStaff').mockImplementation(() => new Promise(() => {}));
    render(Turni);
    expect((await screen.findAllByText('Carico…')).length).toBeGreaterThanOrEqual(2);
  });
});

describe('Turni – i messaggi delle card', () => {
  it('cambiando vista o periodo il «fatto» di una card non resta (né «prossimo» né `turno:<id>`)', async () => {
    vi.spyOn(api, 'creaRichiesta').mockResolvedValue({} as Richiesta);
    const foglio = await apriFoglio();
    await fireEvent.click(within(foglio).getByRole('button', { name: /Sostituzione/ }));
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Chiedi a tutti' }));
    await waitFor(() => expect(screen.getByTestId('messaggio')).toHaveTextContent('Richiesta pubblicata'));
    // il periodo cambia: il messaggio va via
    await fireEvent.click(screen.getByRole('button', { name: /successiv|avanti|Settimana dopo|Periodo successivo/i }));
    await waitFor(() => expect(screen.queryByTestId('messaggio')).toBeNull());
  });

  it('cambiando vista (Sett./Mese) il messaggio di una riga se ne va', async () => {
    vi.spyOn(api, 'creaRichiesta').mockResolvedValue({} as Richiesta);
    render(Turni);
    const bottoni = await screen.findAllByRole('button', { name: /Chiedi un cambio · sab 5/ });
    await fireEvent.click(bottoni[0]);
    const foglio = await screen.findByRole('dialog');
    await fireEvent.click(within(foglio).getByRole('button', { name: /Cambio orario/ }));
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Chiedi il cambio orario' }));
    await waitFor(() => expect(screen.getByTestId('messaggio')).toHaveTextContent('Richiesta inviata'));
    await fireEvent.click(screen.getByRole('button', { name: /^(Il mese|Mese)$/ }));
    await waitFor(() => expect(screen.queryByTestId('messaggio')).toBeNull());
  });
});
