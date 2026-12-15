import { cleanup, render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet, tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroreApi } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import EliminazionePesante from './EliminazionePesante.svelte';

const TITOLO = 'Eliminare il gruppo «Agonisti»?';
const CONSEGUENZE = [
  '38 persone escono dal gruppo',
  '1 dichiarazione da verificare si chiude',
  '2 prezzi del listino per questo gruppo spariscono (Scuola nuoto, Nuoto adulti)',
];
const AZIONE = 'Elimina il gruppo';

let utente: ReturnType<typeof userEvent.setup>;
const larga0 = schermo.larga;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  utente = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  schermo.larga = larga0;
});

function monta(extra: Record<string, unknown> = {}) {
  const onconferma = vi.fn();
  const onannulla = vi.fn();
  const r = render(EliminazionePesante, {
    props: { titolo: TITOLO, conseguenze: CONSEGUENZE, azione: AZIONE, onconferma, onannulla, ...extra } as never,
  });
  return { onconferma, onannulla, ...r };
}
const finestra = () => screen.getByRole('alertdialog');
const annulla = () => screen.getByRole('button', { name: 'Annulla' });
const rosso = () => within(finestra()).getByRole('button', { name: new RegExp(`^(${AZIONE}( \\(\\d+\\))?|Elimino…)$`) }) as HTMLButtonElement;
const passa = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); await tick(); };

describe('EliminazionePesante – struttura e accessibilità', () => {
  it('è un alertdialog modale portato in <body>, col titolo come nome e le conseguenze nella lista e in aria-describedby', () => {
    const { container } = monta();
    const f = finestra();
    expect(f).toHaveAttribute('aria-modal', 'true');
    expect(f).toHaveAccessibleName(TITOLO);
    expect(screen.getByRole('heading', { name: TITOLO })).toBeInTheDocument();
    expect(container.contains(f)).toBe(false);
    expect(document.body.contains(f)).toBe(true);
    const lista = within(f).getByRole('list');
    expect(within(lista).getAllByRole('listitem').map((l) => l.textContent?.trim())).toEqual(CONSEGUENZE);
    const d = f.getAttribute('aria-describedby')!;
    expect(d).toBeTruthy();
    const testo = document.getElementById(d)?.textContent ?? '';
    for (const c of CONSEGUENZE) expect(testo).toContain(c);
  });

  it('con una sola conseguenza la lista ha una riga; funziona sia sul computer sia sotto i 1024 px', () => {
    monta({ conseguenze: ['1 persona esce dal gruppo'] });
    expect(within(finestra()).getAllByRole('listitem')).toHaveLength(1);
    cleanup();
    for (const larga of [true, false]) {
      schermo.larga = larga;
      monta();
      expect(finestra()).toHaveAccessibleName(TITOLO);
      expect(annulla()).toBeInTheDocument();
      expect(rosso()).toBeInTheDocument();
      cleanup();
    }
  });
});

describe('EliminazionePesante – fuoco e tastiera', () => {
  it('all\'apertura il fuoco è su «Annulla»; Invio, Esc, clic su «Annulla» e velo chiamano onannulla e mai onconferma', async () => {
    const { onannulla, onconferma } = monta();
    await tick();
    expect(annulla()).toHaveFocus();
    await utente.keyboard('{Enter}');
    expect(onannulla).toHaveBeenCalledTimes(1);
    await utente.keyboard('{Escape}');
    expect(onannulla).toHaveBeenCalledTimes(2);
    await utente.click(annulla());
    expect(onannulla).toHaveBeenCalledTimes(3);
    const velo = document.querySelector('.velo');
    expect(velo).not.toBeNull();
    await utente.click(velo as Element);
    expect(onannulla).toHaveBeenCalledTimes(4);
    expect(onconferma).not.toHaveBeenCalled();
  });

  it('Invio non conferma nemmeno dopo i 5 secondi se il fuoco è rimasto su «Annulla»', async () => {
    const { onconferma } = monta();
    await tick();
    await passa(5000);
    await utente.keyboard('{Enter}');
    expect(onconferma).not.toHaveBeenCalled();
  });

  it('Tab e Maiusc+Tab girano dentro la finestra sia prima sia dopo lo sblocco del pulsante rosso', async () => {
    monta();
    await tick();
    for (let i = 0; i < 4; i++) {
      await utente.tab();
      expect(finestra().contains(document.activeElement)).toBe(true);
    }
    await passa(5000);
    annulla().focus();
    await utente.tab();
    expect(rosso()).toHaveFocus();
    await utente.tab();
    expect(annulla()).toHaveFocus();
    await utente.tab({ shift: true });
    expect(rosso()).toHaveFocus();
  });

  it('alla chiusura il fuoco torna a chi l\'ha aperta', async () => {
    const apre = document.createElement('button');
    apre.textContent = 'Elimina «Agonisti»…';
    document.body.appendChild(apre);
    apre.focus();
    const { unmount } = monta();
    await tick();
    expect(annulla()).toHaveFocus();
    unmount();
    await tick();
    expect(apre).toHaveFocus();
    apre.remove();
  });
});

describe('EliminazionePesante – il conto alla rovescia', () => {
  it('parte da (5) disabilitato (btn-danger, non pieno), scende ogni secondo e solo a 0 si abilita e diventa pieno', async () => {
    const { onconferma, onannulla } = monta();
    const b0 = screen.getByRole('button', { name: 'Elimina il gruppo (5)' });
    expect(b0).toBeDisabled();
    expect(b0).toHaveClass('btn', 'btn-danger');
    expect(b0).not.toHaveClass('pieno');
    for (const n of [4, 3, 2, 1]) {
      await passa(1000);
      expect(screen.getByRole('button', { name: `Elimina il gruppo (${n})` })).toBeDisabled();
    }
    await utente.click(screen.getByRole('button', { name: 'Elimina il gruppo (1)' }));
    expect(onconferma).not.toHaveBeenCalled();
    await passa(1000);
    const b = screen.getByRole('button', { name: 'Elimina il gruppo' });
    expect(b).toBeEnabled();
    expect(b).toHaveClass('pieno');
    expect(screen.queryByRole('button', { name: /\(\d+\)/ })).toBeNull();
    await utente.click(b);
    expect(onconferma).toHaveBeenCalledTimes(1);
    expect(onannulla).not.toHaveBeenCalled();
  });

  it('con `secondi` personalizzato parte da quel numero e riparte da capo a ogni apertura', async () => {
    const { onconferma, unmount } = monta({ secondi: 2 });
    expect(screen.getByRole('button', { name: 'Elimina il gruppo (2)' })).toBeDisabled();
    await passa(1000);
    expect(screen.getByRole('button', { name: 'Elimina il gruppo (1)' })).toBeDisabled();
    await passa(1000);
    await utente.click(screen.getByRole('button', { name: 'Elimina il gruppo' }));
    expect(onconferma).toHaveBeenCalledTimes(1);
    unmount();
    monta();
    expect(screen.getByRole('button', { name: 'Elimina il gruppo (5)' })).toBeDisabled();
  });
});

describe('EliminazionePesante – mentre lavora e se fallisce', () => {
  it('mentre `onconferma` è in corso dice «Elimino…», blocca doppio clic, Annulla, Esc e velo', async () => {
    let finisci!: () => void;
    const onconferma = vi.fn(() => new Promise<void>((r) => (finisci = r)));
    const { onannulla } = monta({ onconferma });
    await passa(5000);
    await utente.click(screen.getByRole('button', { name: 'Elimina il gruppo' }));
    const b = screen.getByRole('button', { name: 'Elimino…' });
    expect(b).toBeDisabled();
    expect(annulla()).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Elimina il gruppo' })).toBeNull();
    await utente.click(b);
    await utente.keyboard('{Escape}');
    await utente.click(document.querySelector('.velo')!);
    expect(onconferma).toHaveBeenCalledTimes(1);
    expect(onannulla).not.toHaveBeenCalled();
    expect(finestra()).toBeInTheDocument();
    finisci();
    await tick();
  });

  it('se ErroreApi fallisce la finestra resta aperta col messaggio su due righe sotto le conseguenze e pulsante ripristinato', async () => {
    const onconferma = vi.fn(() => Promise.reject(new ErroreApi(409, 'Non si può eliminare così: «Agonisti» ha 38 persone.\nUsa di nuovo il cestino: si apre la finestra con le conseguenze.')));
    const { onannulla } = monta({ onconferma });
    await passa(5000);
    await utente.click(screen.getByRole('button', { name: 'Elimina il gruppo' }));
    await vi.waitFor(() => expect(within(finestra()).getByTestId('messaggio')).toBeInTheDocument());

    const f = finestra();
    const msg = within(f).getByTestId('messaggio');
    expect(msg.querySelectorAll('.riga-b, span')).toHaveLength(2);
    expect([...msg.querySelectorAll('b, strong')].map((e) => e.textContent?.trim())).toEqual([
      'Non si può eliminare così:',
      'Usa di nuovo il cestino:',
    ]);
    expect(msg).toHaveTextContent('«Agonisti» ha 38 persone.');
    expect(msg).toHaveTextContent('si apre la finestra con le conseguenze.');
    const ultimaConseguenza = within(f).getAllByRole('listitem').at(-1)!;
    expect(ultimaConseguenza.compareDocumentPosition(msg) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(screen.queryByRole('button', { name: 'Elimino…' })).toBeNull();
    expect(screen.getByRole('button', { name: AZIONE })).toBeEnabled();
    expect(onannulla).not.toHaveBeenCalled();
    await utente.click(annulla());
    expect(onannulla).toHaveBeenCalledTimes(1);
  });

  it('un errore qualunque (non ErroreApi) lascia aperta la finestra con un messaggio generico', async () => {
    const onconferma = vi.fn(() => Promise.reject(new TypeError('boom interno')));
    monta({ onconferma });
    await passa(5000);
    await utente.click(screen.getByRole('button', { name: 'Elimina il gruppo' }));
    await vi.waitFor(() => expect(within(finestra()).getByTestId('messaggio')).toBeInTheDocument());
    expect(finestra()).toBeInTheDocument();
    expect(within(finestra()).getByTestId('messaggio')).not.toHaveTextContent('boom interno');
  });
});

describe('EliminazionePesante con `scelta`', () => {
  const TITOLO_RUOLO = 'Eliminare il ruolo «Istruttore senior»?';
  const AZIONE_RUOLO = 'Elimina il ruolo';
  const SENZA = ['12 persone perdono il ruolo «Istruttore senior»'];
  const CON = ['9 persone passano a «Segreteria»', '3 persone hanno già «Segreteria»: tengono quello'];
  const tendina = createRawSnippet(() => ({
    render: () => '<label>Al suo posto <select aria-label="Al suo posto"><option value="">Nessun ruolo</option><option value="SEGRETERIA">Segreteria</option></select></label>',
  }));
  const montaScelta = (extra: Record<string, unknown> = {}) =>
    monta({ titolo: TITOLO_RUOLO, azione: AZIONE_RUOLO, conseguenze: SENZA, scelta: tendina, ...extra });
  const righe = () => within(within(finestra()).getByRole('list')).getAllByRole('listitem').map((l) => l.textContent?.trim());

  it('la tendina sta tra il titolo e le conseguenze; senza `scelta` non compare', () => {
    montaScelta();
    const titolo = screen.getByRole('heading', { name: TITOLO_RUOLO });
    const sel = within(finestra()).getByRole('combobox', { name: 'Al suo posto' });
    const lista = within(finestra()).getByRole('list');
    expect(finestra()).toHaveAccessibleName(TITOLO_RUOLO);
    expect(titolo.compareDocumentPosition(sel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sel.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    cleanup();
    montaScelta({ scelta: undefined });
    expect(within(finestra()).queryByRole('combobox')).toBeNull();
    expect(righe()).toEqual(SENZA);
  });

  it('le conseguenze si aggiornano reattivamente e il conto alla rovescia NON riparte (nemmeno con più cambi o a conto finito)', async () => {
    const { rerender, onconferma } = montaScelta();
    expect(righe()).toEqual(SENZA);
    await passa(1000);
    await rerender({ conseguenze: CON });
    await rerender({ conseguenze: SENZA });
    await rerender({ conseguenze: CON });
    await tick();
    expect(righe()).toEqual(CON);
    expect(screen.getByRole('button', { name: `${AZIONE_RUOLO} (4)` })).toBeDisabled();
    await passa(2000);
    expect(screen.getByRole('button', { name: `${AZIONE_RUOLO} (2)` })).toBeDisabled();
    await passa(2000);
    await rerender({ conseguenze: SENZA });
    await tick();
    const b = screen.getByRole('button', { name: AZIONE_RUOLO });
    expect(b).toBeEnabled();
    await utente.click(b);
    expect(onconferma).toHaveBeenCalledTimes(1);
  });

  it('fuoco iniziale su «Annulla», scegliere dalla tendina non chiude, Esc dalla tendina chiude', async () => {
    const { onannulla, onconferma } = montaScelta();
    await tick();
    expect(annulla()).toHaveFocus();
    const sel = within(finestra()).getByRole('combobox', { name: 'Al suo posto' });
    await utente.selectOptions(sel, 'Segreteria');
    expect(onannulla).not.toHaveBeenCalled();
    expect(onconferma).not.toHaveBeenCalled();
    expect(finestra()).toBeInTheDocument();
    sel.focus();
    await utente.keyboard('{Escape}');
    expect(onannulla).toHaveBeenCalledTimes(1);
    expect(onconferma).not.toHaveBeenCalled();
  });

  it('se la conferma fallisce il messaggio sta sotto le conseguenze e la tendina resta al suo posto', async () => {
    const onconferma = vi.fn(() => Promise.reject(new ErroreApi(409, 'Non si può eliminare così: è il ruolo che ti fa gestire i ruoli.\nScegli al suo posto un ruolo con «Ruoli e permessi».')));
    montaScelta({ onconferma });
    await passa(5000);
    await utente.click(screen.getByRole('button', { name: AZIONE_RUOLO }));
    await vi.waitFor(() => expect(within(finestra()).getByTestId('messaggio')).toBeInTheDocument());
    const f = finestra();
    const ultima = within(f).getAllByRole('listitem').at(-1)!;
    expect(ultima.compareDocumentPosition(within(f).getByTestId('messaggio')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(f).getByRole('combobox', { name: 'Al suo posto' })).toBeInTheDocument();
  });
});
