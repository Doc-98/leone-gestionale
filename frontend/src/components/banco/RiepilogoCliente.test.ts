import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../lib/api';
import RiepilogoCliente from './RiepilogoCliente.svelte';

/** Il riepilogo al banco: gli stessi riquadri della scheda cliente (colore solo se c'è qualcosa), «Carico…» al posto di «…». Dati inventati. */
const cliente = { tesseramenti: [], certificati: [], abbonamenti: [] };
const accessi = { braccialetti: [{ codice: 'AB12CD34', stato: 'ATTIVO', statoDal: '2026-09-01T10:00:00Z' }], goldenPass: [] };
const borsellino = { saldo: { euro: 5, crediti: 3, valoreCrediti: 0.6, inScadenza: 0, prossimaScadenza: null } };
const conto = (daPagare: number, scaduto: number) => ({ totali: { daPagare, scaduto }, famiglia: [], addebiti: [] });

beforeEach(() => {
  vi.spyOn(api, 'schedaCliente').mockResolvedValue(cliente as never);
  vi.spyOn(api, 'schedaAccessi').mockResolvedValue(accessi as never);
  vi.spyOn(api, 'borsellino').mockResolvedValue(borsellino as never);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const tile = (nome: string) => [...document.querySelectorAll('.riep .tile')].find((t) => t.querySelector('.lbl')?.textContent === nome) as HTMLElement;

describe('RiepilogoCliente – riquadri comuni', () => {
  it('niente da pagare: «Da pagare» senza colore, «In regola»', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(conto(0, 0) as never);
    render(RiepilogoCliente, { props: { personaId: 'p1', turni: [] } });
    await waitFor(() => expect(tile('Da pagare')).toHaveTextContent('In regola'));
    expect(tile('Da pagare')).not.toHaveClass('t-warn');
    expect(tile('Da pagare')).not.toHaveClass('t-ferma');
  });

  it('da pagare ma non scaduto: ambra; scaduto: rosso', async () => {
    const spia = vi.spyOn(api, 'conto').mockResolvedValue(conto(40, 0) as never);
    const { unmount } = render(RiepilogoCliente, { props: { personaId: 'p1', turni: [] } });
    await waitFor(() => expect(tile('Da pagare')).toHaveClass('t-warn'));
    unmount();
    spia.mockResolvedValue(conto(40, 40) as never);
    render(RiepilogoCliente, { props: { personaId: 'p2', turni: [] } });
    await waitFor(() => expect(tile('Da pagare')).toHaveClass('t-ferma'));
    expect(tile('Da pagare')).toHaveTextContent('scaduti');
  });

  it('mentre i dati arrivano i riquadri dicono «Carico…», mai «…»', () => {
    vi.spyOn(api, 'conto').mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, 'borsellino').mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, 'schedaCliente').mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, 'schedaAccessi').mockReturnValue(new Promise(() => {}));
    render(RiepilogoCliente, { props: { personaId: 'p1', turni: [] } });
    expect(tile('Da pagare')).toHaveTextContent('Carico…');
    expect(screen.queryByText('…')).toBeNull();
    expect(document.querySelector('.kpi')).toBeNull();
  });

  it('«Nessun corso oggi.» è una riga grigia (StatoVuoto)', () => {
    vi.spyOn(api, 'conto').mockResolvedValue(conto(0, 0) as never);
    render(RiepilogoCliente, { props: { personaId: 'p1', turni: [] } });
    expect(screen.getByText('Nessun corso oggi.').closest('.stato-vuoto')).not.toBeNull();
  });
});
