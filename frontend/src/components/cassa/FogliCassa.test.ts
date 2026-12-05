import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErroreApi } from '../../lib/api';
import { MOVIMENTI } from '../../lib/cassa';
import FoglioBanca from './FoglioBanca.svelte';
import FoglioMovimento from './FoglioMovimento.svelte';
import FoglioRiapri from './FoglioRiapri.svelte';

/** I tre fogli della cassa: aprono, Esc li chiude, l'errore sta nel foglio, non si chiudono mentre salvano. */
afterEach(() => cleanup());

const esc = () => fireEvent.keyDown(window, { key: 'Escape' });
/** Una promessa che si risolve (o fallisce) quando lo dice il test */
function sospesa() {
  let ok!: () => void, ko!: (e: unknown) => void;
  const p = new Promise<void>((s, f) => { ok = s; ko = f; });
  return { p, ok, ko };
}
const chiusa = '2026-11-12T17:37:00Z';

describe('FoglioMovimento', () => {
  const monta = (onregistra = vi.fn().mockResolvedValue(undefined)) => {
    const chiudi = vi.fn();
    render(FoglioMovimento, { props: { tipi: MOVIMENTI, chiudi, onregistra } });
    return { chiudi, onregistra };
  };

  it('si apre con il titolo «Registra un movimento», un segmentato a tre e il pulsante spento senza importo', () => {
    monta();
    expect(screen.getByRole('dialog', { name: 'Registra un movimento' })).toBeInTheDocument();
    expect(within3()).toBe(3);
    expect(screen.getByRole('button', { name: 'Registra il movimento' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Annulla' })).toBeInTheDocument();
  });

  it('l\'importo deve essere maggiore di zero', async () => {
    monta();
    const reg = screen.getByRole('button', { name: 'Registra il movimento' });
    for (const v of ['0', '0,00', '-5']) {
      await fireEvent.input(screen.getByLabelText('Importo'), { target: { value: v } });
      expect(reg).toBeDisabled();
    }
    await fireEvent.input(screen.getByLabelText('Importo'), { target: { value: '0,50' } });
    expect(reg).toBeEnabled();
  });

  it('Esc e «Annulla» chiudono', async () => {
    const { chiudi } = monta();
    await esc();
    expect(chiudi).toHaveBeenCalledTimes(1);
    await fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(chiudi).toHaveBeenCalledTimes(2);
  });

  it('registra con tipo, importo e nota, poi si chiude', async () => {
    const { onregistra, chiudi } = monta();
    await fireEvent.click(screen.getByRole('button', { name: 'Spesa' }));
    await fireEvent.input(screen.getByLabelText('Importo'), { target: { value: '12,50' } });
    await fireEvent.input(screen.getByLabelText('Per cosa'), { target: { value: 'cancelleria' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Registra il movimento' }));
    await waitFor(() => expect(chiudi).toHaveBeenCalled());
    expect(onregistra).toHaveBeenCalledWith('SPESA', 12.5, 'cancelleria');
  });

  it('l\'errore sta nel foglio, su due righe, e i campi restano', async () => {
    const { chiudi } = monta(vi.fn().mockRejectedValue(new ErroreApi(409, 'La cassa è chiusa.\nRiaprila per registrare.')));
    await fireEvent.input(screen.getByLabelText('Importo'), { target: { value: '5' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Registra il movimento' }));
    const allarme = await screen.findByTestId('messaggio');
    expect(screen.getByRole('dialog').contains(allarme)).toBe(true);
    expect(chiudi).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Importo')).toHaveValue('5');
  });

  it('mentre salva dice «Registro…» e non si chiude (Esc, velo, «Chiudi»)', async () => {
    const s = sospesa();
    const { chiudi } = monta(vi.fn(() => s.p));
    await fireEvent.input(screen.getByLabelText('Importo'), { target: { value: '5' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Registra il movimento' }));
    expect(await screen.findByRole('button', { name: 'Registro…' })).toBeDisabled();
    await esc();
    await fireEvent.click(document.querySelector('.velo')!);
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(chiudi).not.toHaveBeenCalled();
    s.ok();
    await waitFor(() => expect(chiudi).toHaveBeenCalledTimes(1));
  });
});
const within3 = () => screen.getByRole('group', { name: 'Che movimento' }).querySelectorAll('button').length;

describe('FoglioBanca', () => {
  const monta = (onversa = vi.fn().mockResolvedValue(undefined)) => {
    const chiudi = vi.fn();
    render(FoglioBanca, { props: { totale: 350, chiudi, onversa } });
    return { chiudi, onversa };
  };

  it('si apre con il titolo e il pulsante che porta l\'importo; Esc chiude', async () => {
    const { chiudi } = monta();
    expect(screen.getByRole('dialog', { name: 'Porta i contanti in banca' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Segna i contanti versati · 350/ })).toBeEnabled();
    await esc();
    expect(chiudi).toHaveBeenCalledTimes(1);
  });

  it('versa con il giorno e la distinta, poi si chiude', async () => {
    const { onversa, chiudi } = monta();
    await fireEvent.input(screen.getByLabelText(/Numero della distinta/), { target: { value: ' 4411 ' } });
    await fireEvent.click(screen.getByRole('button', { name: /Segna i contanti versati/ }));
    await waitFor(() => expect(chiudi).toHaveBeenCalled());
    expect(onversa).toHaveBeenCalledWith({ data: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), distinta: '4411' });
  });

  it('errore nel foglio; mentre salva «Segno…» e non si chiude', async () => {
    const { chiudi } = monta(vi.fn().mockRejectedValue(new Error('no')));
    await fireEvent.click(screen.getByRole('button', { name: /Segna i contanti versati/ }));
    expect(screen.getByRole('dialog').contains(await screen.findByTestId('messaggio'))).toBe(true);
    expect(chiudi).not.toHaveBeenCalled();
    cleanup();

    const s = sospesa();
    const m = monta(vi.fn(() => s.p));
    await fireEvent.click(screen.getByRole('button', { name: /Segna i contanti versati/ }));
    expect(await screen.findByRole('button', { name: 'Segno…' })).toBeDisabled();
    await esc();
    expect(m.chiudi).not.toHaveBeenCalled();
    s.ok();
    await waitFor(() => expect(m.chiudi).toHaveBeenCalledTimes(1));
  });
});

describe('FoglioRiapri', () => {
  const monta = (onriapri = vi.fn().mockResolvedValue(undefined)) => {
    const chiudi = vi.fn();
    render(FoglioRiapri, { props: { chiusaIl: chiusa, chiudi, onriapri } });
    return { chiudi, onriapri };
  };

  it('la domanda intera è nel titolo; «Torna indietro» e il rosso spento finché manca il motivo; niente «Lascia chiusa»', () => {
    monta();
    expect(screen.getByRole('dialog', { name: 'Riaprire la chiusura del 12/11 delle 18:37?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Torna indietro' })).toHaveClass('btn-secondary');
    const rosso = screen.getByRole('button', { name: 'Riapri la cassa' });
    expect(rosso).toHaveClass('btn-danger');
    expect(rosso).toBeDisabled();
    expect(rosso).not.toHaveClass('pieno');
    expect(screen.queryByText('Lascia chiusa')).toBeNull();
  });

  it('con il motivo il rosso è pieno; la conseguenza è una riga con il fumetto «i»', async () => {
    monta();
    await fireEvent.input(screen.getByLabelText('Motivo'), { target: { value: 'contati sbagliati' } });
    const rosso = screen.getByRole('button', { name: 'Riapri la cassa' });
    expect(rosso).toBeEnabled();
    expect(rosso).toHaveClass('pieno');
    expect(screen.getByText('La cassa torna aperta, con i soldi passati dopo.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spiega la riapertura' })).toBeInTheDocument();
  });

  it('il contatore è sempre nella pagina (aria-live) ma scrive solo vicino al limite; il campo è su una riga e ha la descrizione', async () => {
    monta();
    const campo = screen.getByLabelText('Motivo');
    expect(campo.tagName).toBe('INPUT');
    expect(document.getElementById(campo.getAttribute('aria-describedby')!)).toHaveTextContent('Resta nella nota della cassa');
    expect(document.querySelector('[aria-live="polite"]')).not.toBeNull();
    await fireEvent.input(campo, { target: { value: 'poche parole' } });
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent('');
    await fireEvent.input(campo, { target: { value: 'x'.repeat(280) } });
    expect(screen.getByText('280/300')).toBeInTheDocument();
  });

  it('Esc e «Torna indietro» chiudono senza riaprire', async () => {
    const { chiudi, onriapri } = monta();
    await esc();
    await fireEvent.click(screen.getByRole('button', { name: 'Torna indietro' }));
    expect(chiudi).toHaveBeenCalledTimes(2);
    expect(onriapri).not.toHaveBeenCalled();
  });

  it('riapre con il motivo scritto, poi si chiude', async () => {
    const { onriapri, chiudi } = monta();
    await fireEvent.input(screen.getByLabelText('Motivo'), { target: { value: '  contati sbagliati ' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Riapri la cassa' }));
    await waitFor(() => expect(chiudi).toHaveBeenCalled());
    expect(onriapri).toHaveBeenCalledWith('contati sbagliati');
  });

  it('errore nel foglio con il motivo ancora scritto; mentre lavora «Riapro…» e non si chiude', async () => {
    const { chiudi } = monta(vi.fn().mockRejectedValue(new ErroreApi(409, 'Non si può riaprire: ci sono già soldi in banca.')));
    await fireEvent.input(screen.getByLabelText('Motivo'), { target: { value: 'contati sbagliati' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Riapri la cassa' }));
    expect(screen.getByRole('dialog').contains(await screen.findByTestId('messaggio'))).toBe(true);
    expect(screen.getByLabelText('Motivo')).toHaveValue('contati sbagliati');
    expect(chiudi).not.toHaveBeenCalled();
    cleanup();

    const s = sospesa();
    const m = monta(vi.fn(() => s.p));
    await fireEvent.input(screen.getByLabelText('Motivo'), { target: { value: 'contati sbagliati' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Riapri la cassa' }));
    expect(await screen.findByRole('button', { name: 'Riapro…' })).toBeDisabled();
    await esc();
    expect(m.chiudi).not.toHaveBeenCalled();
    s.ok();
    await waitFor(() => expect(m.chiudi).toHaveBeenCalledTimes(1));
  });
});
