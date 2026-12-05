import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroreApi } from '../lib/api';
import type { Ambito, VoceScelta } from '../lib/annullo';
import FoglioAnnulla from './FoglioAnnulla.svelte';

/** Il foglio con un `fetch` finto: le voci per ambito, come le manda `GET /api/annullamenti/motivi`. */
let voci: Record<string, VoceScelta[]>;
let chiamate: string[];
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  chiamate = [];
  voci = {
    PAGAMENTO: [
      { id: 'v1', testo: 'Registrato due volte', conTesto: false },
      { id: 'v2', testo: 'Importo sbagliato', conTesto: false },
      { id: 'altro', testo: 'Altro', conTesto: true },
    ],
    ABBONAMENTO: [
      { id: 'a1', testo: 'Date sbagliate', conTesto: false },
      { id: 'a-altro', testo: 'Altro', conTesto: true },
    ],
    CERTIFICATO: [{ id: 'c1', testo: 'Tipo sbagliato', conTesto: false }],
  };
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push(url);
    const ambito = new URL(url, 'http://x').searchParams.get('ambito') ?? '';
    return json(200, voci[ambito] ?? []);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const apri = (ambito: Ambito, extra: Record<string, unknown> = {}) => {
  const onannulla = vi.fn().mockResolvedValue(undefined);
  const chiudi = vi.fn();
  render(FoglioAnnulla, { props: { ambito, titolo: 'Annullare il pagamento di 45,00 €, contanti, 12/11?', chiudi, onannulla, ...extra } });
  return { onannulla, chiudi };
};
const rosso = () => screen.getByRole('button', { name: /^Annulla (il|l'|la )/ });

describe('FoglioAnnulla', () => {
  it('il titolo è la domanda intera; le voci dell\'ambito sono tessere; «Torna indietro» e il rosso', async () => {
    apri('PAGAMENTO');
    expect(screen.getByRole('heading', { name: /Annullare il pagamento di 45,00/ })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Importo sbagliato' })).toHaveClass('tessera');
    expect(chiamate).toEqual(['/api/annullamenti/motivi?ambito=PAGAMENTO']);
    expect(screen.getByRole('button', { name: 'Torna indietro' })).toHaveClass('btn-secondary');
    expect(rosso()).toHaveClass('btn-danger');
  });

  it('obbligatorio: rosso spento finché non si sceglie; poi pieno; la tessera scelta ha `.scelto` e un secondo tocco non la toglie', async () => {
    const { onannulla, chiudi } = apri('PAGAMENTO');
    const tessera = await screen.findByRole('button', { name: 'Importo sbagliato' });
    expect(rosso()).toBeDisabled();
    expect(rosso()).not.toHaveClass('pieno');
    expect(screen.queryByText('facoltativo')).toBeNull();
    await userEvent.click(tessera);
    expect(tessera).toHaveClass('scelto');
    expect(tessera).toHaveAttribute('aria-pressed', 'true');
    expect(rosso()).toBeEnabled();
    expect(rosso()).toHaveClass('pieno');
    await userEvent.click(tessera);
    expect(tessera).toHaveClass('scelto');
    await userEvent.click(rosso());
    await waitFor(() => expect(chiudi).toHaveBeenCalled());
    expect(onannulla).toHaveBeenCalledWith({ motivoId: 'v2', testo: null });
  });

  it('«Altro» fa comparire il campo di testo, obbligatorio; contatore solo da 250 caratteri', async () => {
    const { onannulla } = apri('PAGAMENTO');
    expect(screen.queryByLabelText('Scrivi il motivo')).toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: 'Altro' }));
    const campo = screen.getByLabelText('Scrivi il motivo');
    expect(rosso()).toBeDisabled();
    await userEvent.type(campo, 'Pagato due volte');
    expect(rosso()).toBeEnabled();
    expect(screen.queryByText(/\/300$/)).toBeNull();
    await userEvent.clear(campo);
    await userEvent.click(campo);
    await userEvent.paste('a'.repeat(250));
    expect(screen.getByText('250/300')).toBeInTheDocument();
    await userEvent.click(rosso());
    await waitFor(() => expect(onannulla).toHaveBeenCalledWith({ motivoId: 'altro', testo: 'a'.repeat(250) }));
  });

  it('cambiando voce il testo scritto non parte', async () => {
    const { onannulla } = apri('PAGAMENTO');
    await userEvent.click(await screen.findByRole('button', { name: 'Altro' }));
    await userEvent.type(screen.getByLabelText('Scrivi il motivo'), 'prova');
    await userEvent.click(screen.getByRole('button', { name: 'Registrato due volte' }));
    expect(screen.queryByLabelText('Scrivi il motivo')).toBeNull();
    await userEvent.click(rosso());
    await waitFor(() => expect(onannulla).toHaveBeenCalledWith({ motivoId: 'v1', testo: null }));
  });

  it('facoltativo: «facoltativo» accanto a «Motivo», si annulla senza voce, un secondo tocco toglie la scelta', async () => {
    const { onannulla } = apri('ABBONAMENTO');
    const tessera = await screen.findByRole('button', { name: 'Date sbagliate' });
    expect(screen.getByText('facoltativo')).toBeInTheDocument();
    expect(rosso()).toBeEnabled();
    await userEvent.click(tessera);
    expect(tessera).toHaveClass('scelto');
    await userEvent.click(tessera);
    expect(tessera).not.toHaveClass('scelto');
    expect(tessera).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(rosso());
    await waitFor(() => expect(onannulla).toHaveBeenCalledWith({ motivoId: null, testo: null }));
  });

  it('certificato: niente testo né «Altro», nemmeno se una voce lo chiedesse', async () => {
    voci.CERTIFICATO.push({ id: 'c-altro', testo: 'Altro', conTesto: true });
    const { onannulla } = apri('CERTIFICATO');
    await userEvent.click(await screen.findByRole('button', { name: 'Altro' }));
    expect(screen.queryByLabelText('Scrivi il motivo')).toBeNull();
    await userEvent.click(rosso());
    await waitFor(() => expect(onannulla).toHaveBeenCalledWith({ motivoId: 'c-altro', testo: null }));
  });

  it('elenco vuoto per un ambito facoltativo: il foglio non chiede il motivo e si annulla lo stesso', async () => {
    const { onannulla } = apri('TESSERAMENTO');
    await waitFor(() => expect(chiamate).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText('Motivo')).toBeNull());
    await userEvent.click(rosso());
    await waitFor(() => expect(onannulla).toHaveBeenCalledWith({ motivoId: null, testo: null }));
  });

  it('il blocco prende il posto del motivo, su due righe con l\'attacco in grassetto; il rosso è spento e le voci non si caricano', async () => {
    apri('PAGAMENTO', { blocco: 'Non si può più annullare: il pagamento è in una cassa già chiusa.\nChiedi a chi può annullare senza limite di tempo: di solito la direzione.' });
    const msg = screen.getByTestId('messaggio');
    expect(msg.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(msg.querySelector('b')?.textContent).toBe('Non si può più annullare:');
    expect(screen.queryByText('Motivo')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Altro' })).toBeNull();
    expect(rosso()).toBeDisabled();
    expect(chiamate).toEqual([]);
  });

  it('la conseguenza è una riga con il resto nel fumetto «i»', async () => {
    apri('PAGAMENTO', { conseguenza: [{ testo: 'Escono 45 € dalla cassa di oggi.', dettaglio: 'Il pagamento è già in una chiusura del 12/11.', icona: 'incassi' }] });
    expect(await screen.findByText('Escono 45 € dalla cassa di oggi.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Spiega/ })).toBeInTheDocument();
  });

  it('un errore dopo l\'invio sta dentro il foglio, che resta aperto con la scelta; il testo del rosso si può cambiare', async () => {
    voci.RICEVUTA = [{ id: 'r1', testo: 'Dati sbagliati', conTesto: false }];
    const onannulla = vi.fn().mockRejectedValue(new ErroreApi(409, 'Non si può annullare: la cassa è chiusa.\nChiedi: alla direzione.'));
    const chiudi = vi.fn();
    render(FoglioAnnulla, { props: { ambito: 'RICEVUTA', titolo: 'Annullare la ricevuta 2026-0042?', chiudi, onannulla, primario: 'Annulla e rifai' } });
    await userEvent.click(await screen.findByRole('button', { name: 'Dati sbagliati' }));
    await userEvent.click(screen.getByRole('button', { name: 'Annulla e rifai' }));
    const msg = await screen.findByTestId('messaggio');
    expect(msg.textContent).toContain('Non si può annullare:');
    expect(chiudi).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Dati sbagliati' })).toHaveClass('scelto');
  });

  it('il pezzo `extra` sta nel foglio, sopra i pulsanti', async () => {
    const extra = createRawSnippet(() => ({ render: () => '<p>Rifalla subito (pezzo proprio)</p>' }));
    apri('PAGAMENTO', { extra });
    expect(await screen.findByText('Rifalla subito (pezzo proprio)')).toBeInTheDocument();
  });
});
