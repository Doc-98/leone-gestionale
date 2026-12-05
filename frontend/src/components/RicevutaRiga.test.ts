import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Me, type Ricevuta } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import RicevutaRiga from './RicevutaRiga.svelte';

/** L'annullo della ricevuta (ADR 0031): il foglio comune con il motivo obbligatorio e, nello snippet `extra`, «Rifalla subito». Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p0', email: 'segreteria@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['PAGAMENTI', 'PAGAMENTI_ANNULLA'], admin: false, deveCambiarePassword: false };
const ricevuta = (extra: Record<string, unknown> = {}) => ({
  id: 'r1', numero: '2026-0042', serieId: 's1', serie: 'Ricevute', tipo: 'RICEVUTA', data: '2026-11-10', pagamentoId: 'pg1',
  intestatario: { personaId: 'p1', nome: 'Elia Prova', email: 'elia@esempio.test', codiceFiscale: null }, beneficiari: [{ personaId: 'p1', nome: 'Elia', cognome: 'Prova', email: null, codiceFiscale: null }],
  righe: [{ addebitoId: 'd1', personaId: 'p1', descrizione: 'Quota di prova', per: 'Elia Prova', importo: 50 }], totale: 50, metodi: 'Contanti', bollo: null, dicitura: null,
  creataIl: '2026-11-10T10:00:00Z', annullataIl: null, motivoAnnullamento: null, sostituitaDa: null, sostituitaDaNumero: null, stampataIl: null, inviataIl: null, inviataA: null, ...extra,
}) as unknown as Ricevuta;

const motivi = [
  { id: 'v1', testo: 'Intestata alla persona sbagliata', conTesto: false },
  { id: 'altro', testo: 'Altro', conTesto: true },
];
async function apriIlFoglio(cambiata = vi.fn()) {
  render(RicevutaRiga, { props: { ricevuta: ricevuta(), cambiata } });
  await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per la ricevuta/ }));
  await fireEvent.click(screen.getByRole('menuitem', { name: /Annulla la ricevuta 2026-0042…/ }));
  return { foglio: await screen.findByRole('dialog', { name: 'Annullare la ricevuta 2026-0042?' }), cambiata };
}

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'motiviAnnullamento').mockResolvedValue(motivi);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('RicevutaRiga – annullare', () => {
  it('«Annulla la ricevuta…» apre il foglio (ambito RICEVUTA, obbligatorio) con «Rifalla subito» acceso e «Annulla e rifai»', async () => {
    const { foglio } = await apriIlFoglio();
    expect(api.motiviAnnullamento).toHaveBeenCalledWith('RICEVUTA');
    expect(within(foglio).getByText('Il numero resta usato.')).toBeInTheDocument();
    const rifai = within(foglio).getByRole('switch', { name: 'Rifalla subito' });
    expect(rifai).toBeChecked();
    expect(within(foglio).getByRole('button', { name: 'Annulla e rifai' })).toBeDisabled();
    expect(document.querySelector('form.annulla')).toBeNull(); // il vecchio modulo nella card non c'è più
  });

  it('con «Rifalla subito» il corpo è `{motivoId, testo, rifai: true}`; la riga si aggiorna con le ricevute nuove', async () => {
    const annulla = vi.spyOn(api, 'annullaRicevuta').mockResolvedValue([ricevuta({ id: 'r2' })]);
    const { foglio, cambiata } = await apriIlFoglio();
    await fireEvent.click(await within(foglio).findByRole('button', { name: 'Intestata alla persona sbagliata' }));
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Annulla e rifai' }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('r1', { motivoId: 'v1', testo: null }, true));
    await waitFor(() => expect(cambiata).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('una fattura: il pulsante senza «Rifalla subito» dice «Annulla la fattura»', async () => {
    render(RicevutaRiga, { props: { ricevuta: ricevuta({ tipo: 'FATTURA', numero: 'F2026/0007' }) } });
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per la fattura/ }));
    await fireEvent.click(screen.getByRole('menuitem'));
    const foglio = await screen.findByRole('dialog', { name: 'Annullare la fattura F2026/0007?' });
    await fireEvent.click(within(foglio).getByRole('switch', { name: 'Rifalla subito' }));
    expect(within(foglio).getByRole('button', { name: 'Annulla la fattura' })).toBeInTheDocument();
  });

  it('spento «Rifalla subito» il pulsante dice «Annulla la ricevuta» e `rifai` è falso', async () => {
    const annulla = vi.spyOn(api, 'annullaRicevuta').mockResolvedValue([]);
    const { foglio } = await apriIlFoglio();
    await fireEvent.click(within(foglio).getByRole('switch', { name: 'Rifalla subito' }));
    await fireEvent.click(await within(foglio).findByRole('button', { name: 'Intestata alla persona sbagliata' }));
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Annulla la ricevuta' }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('r1', { motivoId: 'v1', testo: null }, false));
  });

  it('un errore resta dentro il foglio', async () => {
    vi.spyOn(api, 'annullaRicevuta').mockRejectedValue(new ErroreApi(400, 'Manca il motivo: scegline uno.\nRiprova: poi premi Annulla.'));
    const { foglio, cambiata } = await apriIlFoglio();
    await fireEvent.click(await within(foglio).findByRole('button', { name: 'Intestata alla persona sbagliata' }));
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Annulla e rifai' }));
    expect(await within(foglio).findByTestId('messaggio')).toHaveTextContent('Manca il motivo');
    expect(cambiata).not.toHaveBeenCalled();
  });

  it('una ricevuta annullata è sbiadita, con la pillola «Annullata» e la riga dello storico («con il pagamento» se a catena)', () => {
    render(RicevutaRiga, { props: { ricevuta: ricevuta({ annullataIl: '2026-11-12T14:00:00Z', annullatoDa: 'Giulia Rossi', motivoVoce: 'Dati sbagliati' }) } });
    expect(screen.getByText('annullata il 12/11 da Giulia Rossi · Dati sbagliati')).toHaveClass('riga-annullo');
    expect(document.querySelector('.ric')).toHaveClass('annullata');
    expect(screen.getByText('Annullata', { selector: '.pill' })).toBeInTheDocument();
    cleanup();
    render(RicevutaRiga, { props: { ricevuta: ricevuta({ annullataIl: '2026-11-12T14:00:00Z', annullatoDa: 'Giulia Rossi', annulloAutomatico: true, motivoVoce: 'Pagamento annullato', motivoTesto: 'Importo sbagliato' }) } });
    expect(screen.getByText('annullata il 12/11 con il pagamento · Importo sbagliato')).toBeInTheDocument();
  });
});
