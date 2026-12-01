import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type DettaglioLivelli, type PaginaLivelli, type TurnoLivelli } from '../lib/api';
import Livelli from './Livelli.svelte';
import sorgente from './Livelli.svelte?raw';

/** Livelli (blocco 7, Piscina, lotto 1): frecce nel tablist, colori neutri, stati vuoti. Dati inventati. */
const turno = (n: number, giorno: number, extra: Partial<TurnoLivelli> = {}): TurnoLivelli => ({
  lezioneId: `l${n}`, corsoId: 'c1', corso: 'Delfini', colore: null, giornoSettimana: giorno, inizio: '17:00:00', fine: '17:45:00',
  successivoId: 'c2', successivo: 'Tartarughe', coloreSuccessivo: null, iscritti: 2, passano: 0, continuano: 0, mio: true, ...extra,
});
const pagina = (turni: TurnoLivelli[]): PaginaLivelli => ({ stagioneId: 's1', stagione: '2026/27', riferimento: '2026-11-30', tutti: false, turni });
const dettaglio = (t: TurnoLivelli, esiti: ('PASSA' | 'CONTINUA' | null)[] = [null, null]): DettaglioLivelli => ({
  stagioneId: 's1', stagione: '2026/27', turno: t,
  bambini: esiti.map((esito, i) => ({ iscrizioneId: `i${i}`, personaId: `p${i}`, nome: ['Ada', 'Bruno'][i], cognome: 'Esempio', eta: 7, esito, passaggio: null })),
});

const turni = [turno(1, 1), turno(2, 3), turno(3, 5)];
beforeEach(() => {
  vi.spyOn(api, 'turnoLivelli').mockImplementation(async (id) => dettaglio(turni.find((t) => t.lezioneId === id)!));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Livelli – i turni sono un tablist con le frecce', () => {
  it('le frecce spostano da un turno all\'altro (a giro), Inizio e Fine agli estremi, e il fuoco segue', async () => {
    vi.spyOn(api, 'livelli').mockResolvedValue(pagina(turni));
    render(Livelli);
    const lista = await screen.findByRole('tablist', { name: 'Turni' });
    const tab = () => within(lista).getAllByRole('tab');
    await waitFor(() => expect(tab()[0]).toHaveAttribute('aria-selected', 'true'));
    // una sola scheda nel giro del Tab
    expect(tab().map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);

    tab()[0].focus();
    await fireEvent.keyDown(tab()[0], { key: 'ArrowRight' });
    await waitFor(() => expect(tab()[1]).toHaveAttribute('aria-selected', 'true'));
    expect(document.activeElement).toBe(tab()[1]);

    await fireEvent.keyDown(tab()[1], { key: 'End' });
    await waitFor(() => expect(tab()[2]).toHaveAttribute('aria-selected', 'true'));
    expect(document.activeElement).toBe(tab()[2]);

    await fireEvent.keyDown(tab()[2], { key: 'ArrowRight' });
    await waitFor(() => expect(tab()[0]).toHaveAttribute('aria-selected', 'true'));
    await fireEvent.keyDown(tab()[0], { key: 'ArrowLeft' });
    await waitFor(() => expect(tab()[2]).toHaveAttribute('aria-selected', 'true'));
    await fireEvent.keyDown(tab()[2], { key: 'Home' });
    await waitFor(() => expect(tab()[0]).toHaveAttribute('aria-selected', 'true'));
  });

  it('il turno aperto ha il segno «scelto» e il pannello è collegato alla sua scheda', async () => {
    vi.spyOn(api, 'livelli').mockResolvedValue(pagina(turni));
    render(Livelli);
    const lista = await screen.findByRole('tablist', { name: 'Turni' });
    await waitFor(() => expect(within(lista).getAllByRole('tab')[0]).toHaveClass('scelto'));
    const pannello = await screen.findByRole('tabpanel');
    expect(pannello).toHaveAttribute('aria-labelledby', within(lista).getAllByRole('tab')[0].id);
  });
});

describe('Livelli – aria-controls', () => {
  it('ogni scheda punta a un pannello che c\'è sempre, anche mentre il dettaglio carica', async () => {
    vi.spyOn(api, 'livelli').mockResolvedValue(pagina(turni));
    vi.spyOn(api, 'turnoLivelli').mockReturnValue(new Promise(() => {}));
    render(Livelli);
    const lista = await screen.findByRole('tablist', { name: 'Turni' });
    for (const t of within(lista).getAllByRole('tab')) {
      const id = t.getAttribute('aria-controls')!;
      expect(document.getElementById(id), id).not.toBeNull();
      expect(document.getElementById(id)).toHaveAttribute('role', 'tabpanel');
    }
  });
});

describe('Livelli – colori neutri', () => {
  it('«Passa» scelto e la barra degli esiti usano cloro, non `passa`', async () => {
    vi.spyOn(api, 'livelli').mockResolvedValue(pagina([turno(1, 1, { passano: 1, continuano: 0 })]));
    vi.spyOn(api, 'turnoLivelli').mockResolvedValue(dettaglio(turno(1, 1, { passano: 1 }), ['PASSA', null]));
    const { container } = render(Livelli);
    const voci = await screen.findAllByRole('button', { name: /^Passa/ });
    expect(voci[0]).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.pill.passa')).toBeNull();
    // il codice della pagina non usa più i colori del tornello: «Passa» e la barra sono cloro-soft e cloro
    expect(sorgente).not.toMatch(/--passa/);
    expect(sorgente).toMatch(/\.esito button\.passa\[aria-pressed='true'\] \{ background: var\(--cloro-soft\); color: var\(--cloro-ink\); \}/);
  });

  it('i bambini senza esito lo dicono «senza esito» a parole, senza barra laterale', async () => {
    vi.spyOn(api, 'livelli').mockResolvedValue(pagina([turno(1, 1)]));
    render(Livelli);
    expect(await screen.findAllByText(/senza esito/)).not.toHaveLength(0);
  });
});

describe('Livelli – stati vuoti', () => {
  it('mentre carica dice «Carico…»', () => {
    vi.spyOn(api, 'livelli').mockReturnValue(new Promise(() => {}));
    render(Livelli);
    expect(screen.getByRole('status')).toHaveTextContent('Carico…');
  });

  it('senza turni c\'è una riga di StatoVuoto', async () => {
    vi.spyOn(api, 'livelli').mockResolvedValue(pagina([]));
    render(Livelli);
    expect(await screen.findByText('Nessun turno con un livello successivo.')).toHaveClass('testo');
  });

  it('un turno senza iscritti dice «Nessun iscritto in questo turno.»', async () => {
    vi.spyOn(api, 'livelli').mockResolvedValue(pagina([turno(1, 1, { iscritti: 0 })]));
    vi.spyOn(api, 'turnoLivelli').mockResolvedValue({ ...dettaglio(turno(1, 1, { iscritti: 0 })), bambini: [] });
    render(Livelli);
    expect(await screen.findByText('Nessun iscritto in questo turno.')).toHaveClass('testo');
  });
});

describe('Livelli – azioni e orari', () => {
  it('«Fai passare tutti» è un btn-sm con l\'icona e l\'orario è «lunedì 17:00»', async () => {
    vi.spyOn(api, 'livelli').mockResolvedValue(pagina([turno(1, 1)]));
    render(Livelli);
    const tutti = await screen.findByRole('button', { name: 'Fai passare tutti' });
    expect(tutti).toHaveClass('btn-sm');
    expect(tutti.querySelector('svg')).not.toBeNull();
    expect(screen.getByText('lunedì 17:00')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('→');
  });
});
