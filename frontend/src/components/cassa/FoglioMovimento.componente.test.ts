import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErroreApi } from '../../lib/api';
import { MOVIMENTI } from '../../lib/cassa';
import FoglioMovimento from './FoglioMovimento.svelte';

/**
 * Versamento o spesa oltre i contanti attesi (ADR 0035): il server risponde 409 con `avviso` e `codice CASSA_OLTRE_ATTESI`; il foglio
 * mostra l'avviso ambra con il testo del server, sopra i pulsanti. «Registra comunque» ripete con `forza`; «Lascia stare» toglie l'avviso
 * e lascia il foglio com'è; cambiare tipo o importo lo toglie. Importi inventati.
 */
afterEach(() => cleanup());

const TESTO = 'Nel cassetto dovrebbero esserci 120,00 €: il versamento di 150,00 € li supera.\nSe lo registri lo stesso, la differenza si vedrà alla chiusura.';
const oltreAttesi = () => new ErroreApi(409, TESTO, true, 'CASSA_OLTRE_ATTESI');

function monta(onregistra = vi.fn().mockRejectedValueOnce(oltreAttesi()).mockResolvedValue(undefined)) {
  const chiudi = vi.fn();
  render(FoglioMovimento, { props: { tipi: MOVIMENTI, chiudi, onregistra } });
  return { chiudi, onregistra };
}
const scrivi = (importo: string) => fireEvent.input(screen.getByLabelText('Importo'), { target: { value: importo } });
const registra = () => fireEvent.click(screen.getByRole('button', { name: 'Registra il movimento' }));
const avviso = () => screen.queryByTestId('messaggio');

describe('FoglioMovimento – oltre i contanti attesi', () => {
  it('l\'avviso compare nel foglio con il testo del server, il foglio resta aperto e i campi restano', async () => {
    const { chiudi } = monta();
    await scrivi('150');
    await registra();
    expect(await screen.findByRole('button', { name: 'Registra comunque' })).toBeInTheDocument();
    expect(avviso()).toHaveTextContent('Nel cassetto dovrebbero esserci 120,00 €');
    expect(screen.getByRole('button', { name: 'Lascia stare' })).toBeInTheDocument();
    expect(chiudi).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Importo')).toHaveValue('150');
  });

  it('«Registra comunque» ripete con forza, poi il foglio si chiude', async () => {
    const { chiudi, onregistra } = monta();
    await scrivi('150');
    await registra();
    await fireEvent.click(await screen.findByRole('button', { name: 'Registra comunque' }));
    await waitFor(() => expect(chiudi).toHaveBeenCalled());
    expect(onregistra).toHaveBeenNthCalledWith(1, 'VERSAMENTO', 150, '');
    expect(onregistra).toHaveBeenNthCalledWith(2, 'VERSAMENTO', 150, '', true);
  });

  it('«Lascia stare» toglie l\'avviso e lascia il foglio aperto con i campi scritti', async () => {
    const { chiudi, onregistra } = monta();
    await scrivi('150');
    await registra();
    await fireEvent.click(await screen.findByRole('button', { name: 'Lascia stare' }));
    expect(screen.queryByRole('button', { name: 'Registra comunque' })).toBeNull();
    expect(chiudi).not.toHaveBeenCalled();
    expect(onregistra).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Importo')).toHaveValue('150');
  });

  it('cambiare l\'importo toglie l\'avviso', async () => {
    monta();
    await scrivi('150');
    await registra();
    await screen.findByRole('button', { name: 'Registra comunque' });
    await scrivi('100');
    expect(screen.queryByRole('button', { name: 'Registra comunque' })).toBeNull();
  });

  it('cambiare il tipo toglie l\'avviso', async () => {
    monta();
    await scrivi('150');
    await registra();
    await screen.findByRole('button', { name: 'Registra comunque' });
    await fireEvent.click(screen.getByRole('button', { name: MOVIMENTI[1].nome }));
    expect(screen.queryByRole('button', { name: 'Registra comunque' })).toBeNull();
  });

  it('un altro errore resta dov\'è: nel foglio, come messaggio, senza avviso di conferma', async () => {
    monta(vi.fn().mockRejectedValue(new ErroreApi(409, 'La cassa è cambiata.\nRicarica la pagina.')));
    await scrivi('150');
    await registra();
    expect(await screen.findByText(/La cassa è cambiata/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registra comunque' })).toBeNull();
  });

  it('se anche «Registra comunque» fallisce l\'errore sta nel foglio, che resta aperto', async () => {
    const { chiudi } = monta(vi.fn().mockRejectedValueOnce(oltreAttesi()).mockRejectedValueOnce(new ErroreApi(409, 'La cassa è cambiata.\nRicarica la pagina.')));
    await scrivi('150');
    await registra();
    await fireEvent.click(await screen.findByRole('button', { name: 'Registra comunque' }));
    expect(await screen.findByText(/La cassa è cambiata/)).toBeInTheDocument();
    expect(chiudi).not.toHaveBeenCalled();
  });
});
