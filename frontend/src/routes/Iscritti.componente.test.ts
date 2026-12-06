import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type ElencoIscritti, type Iscritto } from '../lib/api';
import Iscritti from './Iscritti.svelte';
import sorgente from './Iscritti.svelte?raw';

/** Iscritti e presenze di un turno (blocco 7, Piscina, lotto 1). Persone inventate. */
const persona = (n: number, nome: string, cognome: string, presente: boolean | null = null): Iscritto => ({
  iscrizioneId: `i${n}`, personaId: `p${n}`, nome, cognome, dataNascita: null, eta: 7, dal: '2026-09-01', al: null, presente,
});
const elenco = (extra: Partial<ElencoIscritti> = {}): ElencoIscritti => ({
  lezioneId: 'l1', corsoId: 'c1', corso: 'Delfini', giornoSettimana: 1, inizio: '17:00:00', fine: '17:45:00', data: '2026-11-30', siTiene: true, posti: 8,
  iscritti: [persona(1, 'Ada', 'Esempio'), persona(2, 'Bruno', 'Finto')], puoSegnarePresenze: true, puoIscrivere: true, ...extra,
});

let salvate: { personaId: string; presente: boolean }[][];
beforeEach(() => {
  salvate = [];
  vi.spyOn(api, 'attesaDelTurno').mockResolvedValue([]);
  vi.spyOn(api, 'segnaPresenze').mockImplementation(async (_l, _d, lista) => {
    salvate.push(lista);
    return elenco({ iscritti: [persona(1, 'Ada', 'Esempio', lista[0]?.presente ?? null), persona(2, 'Bruno', 'Finto')] });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const primari = (c: HTMLElement) => c.querySelectorAll('.btn-primary, .btn-accent');

describe('Iscritti – presenze', () => {
  it('«Presente / Assente» è un segmentato neutro: all\'inizio nessuna voce è scelta', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    const gruppo = await screen.findByRole('group', { name: 'Presenza di Ada Esempio' });
    expect(gruppo).toHaveClass('seg');
    const voci = within(gruppo).getAllByRole('button');
    expect(voci.map((b) => b.textContent)).toEqual(['Presente', 'Assente']);
    voci.forEach((b) => expect(b).toHaveAttribute('aria-pressed', 'false'));
  });

  it('scegliere una voce la accende, senza classi verdi o rosse; «Salva le presenze (n)» conta le modifiche', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    const gruppo = await screen.findByRole('group', { name: 'Presenza di Ada Esempio' });
    expect(screen.getByRole('button', { name: 'Salva le presenze' })).toBeDisabled();
    await fireEvent.click(within(gruppo).getByRole('button', { name: 'Assente' }));
    expect(within(gruppo).getByRole('button', { name: 'Assente' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(gruppo).getByRole('button', { name: 'Presente' })).toHaveAttribute('aria-pressed', 'false');
    // il segmentato non ha colori propri: né verde né rosso nel suo stile
    expect(sorgente).not.toMatch(/--(ok|on-ok|danger|on-danger)\b/);
    expect(screen.getByRole('button', { name: 'Salva le presenze (1)' })).toBeEnabled();
  });

  it('salvare manda le presenze segnate e «Segna tutti presenti» le accende tutte', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    await screen.findByRole('group', { name: 'Presenza di Ada Esempio' });
    await fireEvent.click(screen.getByRole('button', { name: 'Segna tutti presenti' }));
    for (const nome of ['Ada Esempio', 'Bruno Finto']) {
      expect(within(screen.getByRole('group', { name: `Presenza di ${nome}` })).getByRole('button', { name: 'Presente' })).toHaveAttribute('aria-pressed', 'true');
    }
    await fireEvent.click(screen.getByRole('button', { name: 'Salva le presenze (2)' }));
    await waitFor(() => expect(salvate).toHaveLength(1));
    expect(salvate[0]).toEqual([{ personaId: 'p1', presente: true }, { personaId: 'p2', presente: true }]);
  });
});

describe('Iscritti – un solo pulsante principale', () => {
  it('con le presenze aperte il principale è «Salva le presenze» e non c\'è nessun btn-primary', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    const { container } = render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    await screen.findByRole('button', { name: 'Salva le presenze' });
    expect(container.querySelector('.btn-primary')).toBeNull();
    expect(primari(container)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Salva le presenze' })).toHaveClass('btn-accent');
  });

  it('«Iscrivi qualcuno…» apre il modulo al posto dell\'elenco: un solo principale «Iscrivi al turno», «Annulla» torna indietro', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    const { container } = render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi qualcuno…' }));
    expect(screen.getByRole('button', { name: 'Iscrivi al turno' })).toHaveClass('btn-accent');
    expect(screen.queryByRole('button', { name: 'Salva le presenze' })).toBeNull();
    expect(primari(container)).toHaveLength(1);
    await fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(screen.getByRole('button', { name: 'Salva le presenze' })).toHaveClass('btn-accent');
    expect(screen.getByRole('button', { name: 'Iscrivi qualcuno…' })).toBeInTheDocument();
  });

  it('iscrivere una persona nuova: il modulo si chiude e il «fatto» è il messaggio di pagina (`segnala`)', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    vi.spyOn(api, 'iscrivi').mockResolvedValue(persona(3, 'Carla', 'Inventata') as never);
    const segnala = vi.fn();
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30', segnala } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi qualcuno…' }));
    await fireEvent.input(screen.getByLabelText('Nome'), { target: { value: 'Carla' } });
    await fireEvent.input(screen.getByLabelText('Cognome'), { target: { value: 'Inventata' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Iscrivi al turno' }));
    await waitFor(() => expect(segnala).toHaveBeenCalledWith({ dove: 'iscritti', tipo: 'ok', testo: 'Carla Inventata iscritto.' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Iscrivi al turno' })).toBeNull());
  });

  it('se il turno è pieno il messaggio dice le due strade e il modulo si chiude: restano «Metti in lista d\'attesa» e il soprannumero', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    const { ErroreApi } = await import('../lib/api');
    vi.spyOn(api, 'iscrivi').mockRejectedValue(new ErroreApi(409, 'Il turno è al completo: 8 iscritti su 8.\nPuoi aggiungerlo lo stesso: in soprannumero o in lista d\'attesa.', false, 'TURNO_PIENO'));
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi qualcuno…' }));
    await fireEvent.input(screen.getByLabelText('Nome'), { target: { value: 'Carla' } });
    await fireEvent.input(screen.getByLabelText('Cognome'), { target: { value: 'Inventata' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Iscrivi al turno' }));
    expect(await screen.findByTestId('messaggio')).toHaveTextContent('Il turno è al completo:');
    expect(screen.getByRole('button', { name: 'Iscrivi in soprannumero' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Metti in lista d'attesa" })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Iscrivi al turno' })).toBeNull();
  });

  it('«Iscrivi in soprannumero» richiama l\'iscrizione con `forza: true`, per la stessa persona', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    const { ErroreApi } = await import('../lib/api');
    const iscrivi = vi.spyOn(api, 'iscrivi')
      .mockRejectedValueOnce(new ErroreApi(409, 'Il turno è al completo: 8 iscritti su 8.\nPuoi aggiungerlo lo stesso: in soprannumero o in lista d\'attesa.', false, 'TURNO_PIENO'))
      .mockResolvedValue(persona(3, 'Carla', 'Inventata') as never);
    render(Iscritti, { props: { lezioneId: 'l1', data: '2099-01-01' } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi qualcuno…' }));
    await fireEvent.input(screen.getByLabelText('Nome'), { target: { value: 'Carla' } });
    await fireEvent.input(screen.getByLabelText('Cognome'), { target: { value: 'Inventata' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Iscrivi al turno' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi in soprannumero' }));
    await waitFor(() => expect(iscrivi).toHaveBeenCalledTimes(2));
    expect(iscrivi.mock.calls[0][1]).toMatchObject({ nuovaPersona: { nome: 'Carla', cognome: 'Inventata', dataNascita: null }, forza: false });
    expect(iscrivi.mock.calls[1]).toEqual(['l1', expect.objectContaining({ nuovaPersona: { nome: 'Carla', cognome: 'Inventata', dataNascita: null }, forza: true })]);
  });

  it('con il modulo «Iscrivi» aperto Esc torna all\'elenco come «Annulla» (non chiude il foglio)', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    // Esc è prevenuto (così il foglio attorno non lo vede e non si chiude) e il modulo torna all'elenco
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi qualcuno…' }));
    expect(screen.getByRole('button', { name: 'Iscrivi al turno' })).toBeInTheDocument();
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    window.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Iscrivi al turno' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Iscrivi qualcuno…' })).toBeInTheDocument();
  });

  it('una persona trovata: un solo invio (il secondo tocco non fa niente) e mentre lavora il modulo non si chiude', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    vi.spyOn(api, 'cercaPersone').mockResolvedValue([{ id: 'p9', nome: 'Dino', cognome: 'Inventato', dataNascita: null } as never]);
    let finisci: (v: unknown) => void = () => {};
    const iscrivi = vi.spyOn(api, 'iscrivi').mockReturnValue(new Promise((r) => (finisci = r)) as never);
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi qualcuno…' }));
    await fireEvent.input(screen.getByPlaceholderText('Nome e cognome'), { target: { value: 'Din' } });
    const trovata = await screen.findByRole('button', { name: /Inventato Dino/ });
    await fireEvent.click(trovata);
    await fireEvent.click(trovata);
    expect(iscrivi).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Annulla' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Iscrivi al turno' })).toBeDisabled();
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    window.dispatchEvent(esc);
    expect(screen.getByRole('button', { name: 'Iscrivi al turno' })).toBeInTheDocument();
    finisci(persona(9, 'Dino', 'Inventato'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Iscrivi al turno' })).toBeNull());
  });

  it('la riga «Iscrivi qualcuno…» è in fondo all\'elenco, come ogni «Aggiungi…»', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    const riga = await screen.findByRole('button', { name: 'Iscrivi qualcuno…' });
    expect(riga).toHaveClass('aggiungi-riga');
    const elencoUl = document.querySelector('ul.elenco')!;
    expect(elencoUl.compareDocumentPosition(riga) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('Iscritti – principale ceduto', () => {
  it('con `principale` falso «Salva le presenze» è secondario: nel foglio c\'è un altro principale', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco());
    const { container } = render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30', principale: false } });
    expect(await screen.findByRole('button', { name: 'Salva le presenze' })).toHaveClass('btn-secondary');
    expect(container.querySelectorAll('.btn-primary, .btn-accent')).toHaveLength(0);
  });
});

describe('Iscritti – stati vuoti', () => {
  it('mentre carica dice «Carico…» (StatoVuoto)', () => {
    vi.spyOn(api, 'iscritti').mockReturnValue(new Promise(() => {}));
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    expect(screen.getByRole('status')).toHaveTextContent('Carico…');
    expect(screen.queryByText('Caricamento…')).toBeNull();
  });

  it('senza iscritti c\'è «Nessun iscritto.» e sotto la riga per iscrivere', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco({ iscritti: [], puoSegnarePresenze: false }));
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    expect(await screen.findByText('Nessun iscritto.')).toHaveClass('testo');
    expect(screen.getByRole('button', { name: 'Iscrivi qualcuno…' })).toBeInTheDocument();
  });
});

describe('Iscritti – posti tenuti', () => {
  it('«al completo» conta anche i posti tenuti dalle riconferme, e li dice con il fumetto', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco({ posti: 3, postiTenuti: 1 }));
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    await screen.findByRole('group', { name: 'Presenza di Ada Esempio' });
    const riga = screen.getByText(/2 su 3 posti/);
    expect(riga).toHaveTextContent('2 su 3 posti · al completo · 1 posto tenuto');
    expect(screen.getByRole('button', { name: 'Spiega i posti tenuti' })).toBeTruthy();
  });

  it('senza posti tenuti il turno con un posto libero non è al completo', async () => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco({ posti: 3, postiTenuti: 0 }));
    render(Iscritti, { props: { lezioneId: 'l1', data: '2026-11-30' } });
    await screen.findByRole('group', { name: 'Presenza di Ada Esempio' });
    expect(screen.getByText(/2 su 3 posti/)).not.toHaveTextContent('al completo');
    expect(screen.getByText(/2 su 3 posti/)).not.toHaveTextContent('tenut');
  });
});
