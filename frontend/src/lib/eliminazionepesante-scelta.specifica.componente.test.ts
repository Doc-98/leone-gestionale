import { cleanup, render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet, tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EliminazionePesante from '../components/EliminazionePesante.svelte';
import { ErroreApi } from './api';

/**
 * Specifica (brief coerenza 7, lotto 5, A1 «components/EliminazionePesante.svelte»): nuova prop facoltativa
 * `scelta?: Snippet`, disegnata tra il titolo e le conseguenze (per la tendina «Al suo posto» dei ruoli).
 * `conseguenze` resta reattiva: cambia con la scelta e il conto alla rovescia NON riparte. Il resto non cambia:
 * fuoco su «Annulla», Esc, conto 5-4-3…, «Elimino…», errori sotto le conseguenze.
 * Lo snippet di prova è una tendina «Al suo posto».
 */
const TITOLO = 'Eliminare il ruolo «Istruttore senior»?';
const AZIONE = 'Elimina il ruolo';
const SENZA = ['12 persone perdono il ruolo «Istruttore senior»'];
const CON = ['9 persone passano a «Segreteria»', '3 persone hanno già «Segreteria»: tengono quello'];

const tendina = createRawSnippet(() => ({
  render: () => '<label>Al suo posto <select aria-label="Al suo posto"><option value="">Nessun ruolo</option><option value="SEGRETERIA">Segreteria</option></select></label>',
}));

let utente: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  utente = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function monta(extra: Record<string, unknown> = {}) {
  const onconferma = vi.fn();
  const onannulla = vi.fn();
  const r = render(EliminazionePesante, {
    props: { titolo: TITOLO, conseguenze: SENZA, azione: AZIONE, onconferma, onannulla, scelta: tendina, ...extra } as never,
  });
  return { onconferma, onannulla, ...r };
}
const finestra = () => screen.getByRole('alertdialog');
const annulla = () => screen.getByRole('button', { name: 'Annulla' });
const passa = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); await tick(); };
const righe = () => within(within(finestra()).getByRole('list')).getAllByRole('listitem').map((l) => l.textContent?.trim());

describe('EliminazionePesante con `scelta` – posizione', () => {
  it('la tendina compare nella finestra', () => {
    monta();
    expect(within(finestra()).getByRole('combobox', { name: 'Al suo posto' })).toBeInTheDocument();
  });

  it('sta tra il titolo e le conseguenze', () => {
    monta();
    const titolo = screen.getByRole('heading', { name: TITOLO });
    const scelta = within(finestra()).getByRole('combobox', { name: 'Al suo posto' });
    const lista = within(finestra()).getByRole('list');
    expect(titolo.compareDocumentPosition(scelta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scelta.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('le conseguenze restano una lista, una riga ciascuna', () => {
    monta({ conseguenze: CON });
    expect(righe()).toEqual(CON);
  });

  it('senza `scelta` non c\'è nessuna tendina (comportamento di prima)', () => {
    monta({ scelta: undefined });
    expect(within(finestra()).queryByRole('combobox')).toBeNull();
    expect(righe()).toEqual(SENZA);
  });

  it('il nome accessibile resta il titolo', () => {
    monta();
    expect(finestra()).toHaveAccessibleName(TITOLO);
  });
});

describe('EliminazionePesante con `scelta` – conseguenze reattive e conto alla rovescia', () => {
  it('cambiando `conseguenze` l\'elenco si aggiorna', async () => {
    const { rerender } = monta();
    expect(righe()).toEqual(SENZA);
    await rerender({ conseguenze: CON });
    await tick();
    expect(righe()).toEqual(CON);
  });

  it('il conto alla rovescia NON riparte quando le conseguenze cambiano', async () => {
    const { rerender } = monta();
    await passa(3000);
    expect(screen.getByRole('button', { name: `${AZIONE} (2)` })).toBeDisabled();
    await rerender({ conseguenze: CON });
    await tick();
    // sarebbe «(5)» se fosse ripartito
    expect(screen.getByRole('button', { name: `${AZIONE} (2)` })).toBeDisabled();
    await passa(2000);
    expect(screen.getByRole('button', { name: AZIONE })).toBeEnabled();
  });

  it('se il conto è già finito e le conseguenze cambiano, il pulsante resta abilitato', async () => {
    const { rerender, onconferma } = monta();
    await passa(5000);
    await rerender({ conseguenze: CON });
    await tick();
    const b = screen.getByRole('button', { name: AZIONE });
    expect(b).toBeEnabled();
    await utente.click(b);
    expect(onconferma).toHaveBeenCalledTimes(1);
  });

  it('più cambi di fila: sempre un solo conto', async () => {
    const { rerender } = monta();
    await passa(1000);
    await rerender({ conseguenze: CON });
    await rerender({ conseguenze: SENZA });
    await rerender({ conseguenze: CON });
    await tick();
    expect(screen.getByRole('button', { name: `${AZIONE} (4)` })).toBeDisabled();
    await passa(4000);
    expect(screen.getByRole('button', { name: AZIONE })).toBeEnabled();
  });
});

describe('EliminazionePesante con `scelta` – il resto come prima', () => {
  it('all\'apertura il fuoco è su «Annulla», non sulla tendina', async () => {
    monta();
    await tick();
    expect(annulla()).toHaveFocus();
  });

  it('Esc chiama `onannulla` e mai `onconferma`', async () => {
    const { onannulla, onconferma } = monta();
    await tick();
    await utente.keyboard('{Escape}');
    expect(onannulla).toHaveBeenCalledTimes(1);
    expect(onconferma).not.toHaveBeenCalled();
  });

  it('Esc con il fuoco sulla tendina chiude lo stesso', async () => {
    const { onannulla, onconferma } = monta();
    await tick();
    within(finestra()).getByRole('combobox', { name: 'Al suo posto' }).focus();
    await utente.keyboard('{Escape}');
    expect(onannulla).toHaveBeenCalledTimes(1);
    expect(onconferma).not.toHaveBeenCalled();
  });

  it('scegliere dalla tendina non annulla e non conferma', async () => {
    const { onannulla, onconferma } = monta();
    await tick();
    await utente.selectOptions(within(finestra()).getByRole('combobox', { name: 'Al suo posto' }), 'Segreteria');
    expect(onannulla).not.toHaveBeenCalled();
    expect(onconferma).not.toHaveBeenCalled();
    expect(finestra()).toBeInTheDocument();
  });

  it('prima dei 5 secondi il pulsante non conferma; dopo sì, una volta sola', async () => {
    const { onconferma } = monta();
    await passa(4000);
    await utente.click(screen.getByRole('button', { name: `${AZIONE} (1)` }));
    expect(onconferma).not.toHaveBeenCalled();
    await passa(1000);
    await utente.click(screen.getByRole('button', { name: AZIONE }));
    expect(onconferma).toHaveBeenCalledTimes(1);
  });

  it('se la conferma fallisce il messaggio sta sotto le conseguenze e la tendina resta al suo posto', async () => {
    const onconferma = vi.fn(() => Promise.reject(new ErroreApi(409, 'Non si può eliminare così: è il ruolo che ti fa gestire i ruoli.\nScegli al suo posto un ruolo con «Ruoli e permessi».')));
    monta({ onconferma });
    await passa(5000);
    await utente.click(screen.getByRole('button', { name: AZIONE }));
    await vi.waitFor(() => expect(within(finestra()).getByTestId('messaggio')).toBeInTheDocument());
    const f = finestra();
    const ultima = within(f).getAllByRole('listitem').at(-1)!;
    expect(ultima.compareDocumentPosition(within(f).getByTestId('messaggio')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(f).getByRole('combobox', { name: 'Al suo posto' })).toBeInTheDocument();
  });
});
