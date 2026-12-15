import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Conto, type Me } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import ContoCliente from './ContoCliente.svelte';

/**
 * Conto del cliente:
 * - annullamenti (ADR 0031): «Annulla il pagamento…» e «Annulla l'addebito…» aprono il foglio comune (`FoglioAnnulla`) con il motivo
 *   obbligatorio, il blocco del limite prende il posto dei motivi, le righe annullate sono sbiadite con la pillola e lo storico;
 * - «Registra un pagamento…» dal genitore (ADR 0035): propone gli addebiti aperti propri e dei figli (ASSISTITO), non di tutori e fratelli.
 * Persone e importi inventati.
 */
const utente = (permessi: Me['permessi']): Me => ({ accountId: 'a1', personaId: 'p0', email: 'segreteria@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi, admin: false, deveCambiarePassword: false });

const addebito = (extra: Record<string, unknown> = {}) => ({
  id: 'd1', personaId: 'p1', persona: 'Elia Prova', descrizione: 'Cuffia', importo: 5, pagato: 0, residuo: 5, scadenza: '2099-01-01', stato: 'DA_PAGARE', origine: 'ALTRO',
  riferimentoId: null, rata: null, rate: null, note: null, annullatoIl: null, motivoAnnullamento: null, pagamenti: [], ...extra,
});
const pagamento = (extra: Record<string, unknown> = {}) => ({
  id: 'pg1', data: '2026-11-12', importo: 45, paganteId: 'p1', pagante: 'Elia Prova',
  metodi: [{ id: 'mu1', metodoId: 'm1', metodo: 'Contanti', importo: 45, daIncassare: false, contanti: true, incassatoIl: null, riferimento: null }],
  voci: [{ addebitoId: 'd9', descrizione: 'Corso di nuoto', personaId: 'p1', persona: 'Elia Prova', importo: 45 }], note: null, registratoDa: null, registratoIl: '2026-11-12T10:00:00Z',
  annullatoIl: null, motivoAnnullamento: null, ...extra,
});
const conto = (addebiti: unknown[], pagamenti: unknown[] = []) => ({
  personaId: 'p1', totali: { daPagare: 0, scaduto: 0, credito: 0, daIncassare: 0 }, addebiti, pagamenti, famiglia: [],
  paganti: [{ personaId: 'p1', nome: 'Elia Prova', relazione: null }], borsellini: [{ personaId: 'p1', euro: 0, crediti: 0 }],
}) as unknown as Conto;

const motivi = [
  { id: 'v1', testo: 'Registrato due volte', conTesto: false },
  { id: 'v2', testo: 'Importo sbagliato', conTesto: false },
  { id: 'altro', testo: 'Altro', conTesto: true },
];
const rosso = (foglio: HTMLElement, nome: string) => within(foglio).getByRole('button', { name: nome });

beforeEach(() => {
  sessione.utente = utente(['PAGAMENTI', 'PAGAMENTI_ANNULLA']);
  sessione.pronto = true;
  vi.spyOn(api, 'metodiPagamento').mockResolvedValue([]);
  vi.spyOn(api, 'societa').mockResolvedValue({ pagamentiFamiglia: 'A_SCELTA' } as never);
  vi.spyOn(api, 'ricevuteDiPersona').mockResolvedValue([]);
  vi.spyOn(api, 'motiviAnnullamento').mockResolvedValue(motivi);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Conto – annullare un pagamento', () => {
  it('«Annulla il pagamento» apre il foglio con la domanda intera e i motivi; niente modulo nella card', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(conto([], [pagamento()]));
    render(ContoCliente, { props: { personaId: 'p1' } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla il pagamento' }));
    const foglio = await screen.findByRole('dialog', { name: /^Annullare il pagamento di 45,00.*contanti, 12\/11\?$/ });
    expect(api.motiviAnnullamento).toHaveBeenCalledWith('PAGAMENTO');
    expect(await within(foglio).findByRole('button', { name: 'Importo sbagliato' })).toHaveClass('tessera');
    expect(screen.queryByLabelText('Motivo', { selector: 'input' })).toBeNull();
    expect(rosso(foglio, 'Annulla il pagamento')).toBeDisabled();
    expect(within(foglio).getByText('Si annullano anche le sue ricevute.')).toBeInTheDocument();
  });

  it('con un motivo parte `{motivoId, testo}`, il conto si ricarica e il «fatto» sta nella card', async () => {
    const leggi = vi.spyOn(api, 'conto').mockResolvedValue(conto([], [pagamento()]));
    const annulla = vi.spyOn(api, 'annullaPagamento').mockResolvedValue(undefined);
    render(ContoCliente, { props: { personaId: 'p1' } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla il pagamento' }));
    const foglio = await screen.findByRole('dialog');
    await fireEvent.click(await within(foglio).findByRole('button', { name: 'Registrato due volte' }));
    await fireEvent.click(rosso(foglio, 'Annulla il pagamento'));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('pg1', { motivoId: 'v1', testo: null }));
    await waitFor(() => expect(leggi).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Pagamento annullato.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('con «Altro» il testo è obbligatorio e parte nel corpo', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(conto([], [pagamento()]));
    const annulla = vi.spyOn(api, 'annullaPagamento').mockResolvedValue(undefined);
    render(ContoCliente, { props: { personaId: 'p1' } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla il pagamento' }));
    const foglio = await screen.findByRole('dialog');
    await fireEvent.click(await within(foglio).findByRole('button', { name: 'Altro' }));
    expect(rosso(foglio, 'Annulla il pagamento')).toBeDisabled();
    await fireEvent.input(within(foglio).getByLabelText('Scrivi il motivo'), { target: { value: ' Pagato due volte ' } });
    await fireEvent.click(rosso(foglio, 'Annulla il pagamento'));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('pg1', { motivoId: 'altro', testo: 'Pagato due volte' }));
  });

  it('il blocco del limite di tempo prende il posto dei motivi, su due righe, e il pulsante resta spento', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(conto([], [pagamento({ annullabile: false, bloccoAnnullo: 'Non si può più annullare: il pagamento è in una cassa già chiusa.\nChiedi a chi può annullare senza limite di tempo: di solito la direzione.' })]));
    render(ContoCliente, { props: { personaId: 'p1' } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla il pagamento' }));
    const foglio = await screen.findByRole('dialog');
    const blocco = within(foglio).getByTestId('messaggio');
    expect(blocco.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(blocco.querySelector('b')).toHaveTextContent('Non si può più annullare:');
    expect(within(foglio).queryByRole('button', { name: 'Registrato due volte' })).toBeNull();
    expect(api.motiviAnnullamento).not.toHaveBeenCalled();
    expect(rosso(foglio, 'Annulla il pagamento')).toBeDisabled();
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Torna indietro' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('un errore dell\'annullo resta dentro il foglio, che resta aperto', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(conto([], [pagamento()]));
    vi.spyOn(api, 'annullaPagamento').mockRejectedValue(new ErroreApi(409, 'Non si può più annullare: il pagamento è in una cassa già chiusa.\nChiedi a chi può: di solito la direzione.'));
    render(ContoCliente, { props: { personaId: 'p1' } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla il pagamento' }));
    const foglio = await screen.findByRole('dialog');
    await fireEvent.click(await within(foglio).findByRole('button', { name: 'Registrato due volte' }));
    await fireEvent.click(rosso(foglio, 'Annulla il pagamento'));
    expect(await within(foglio).findByTestId('messaggio')).toHaveTextContent('Non si può più annullare');
    expect(screen.queryByText('Pagamento annullato.')).toBeNull();
  });

  it('senza «Annullare pagamenti» la voce non c\'è', async () => {
    sessione.utente = utente(['PAGAMENTI']);
    vi.spyOn(api, 'conto').mockResolvedValue(conto([addebito()], [pagamento()]));
    render(ContoCliente, { props: { personaId: 'p1' } });
    await screen.findByText('Pagamenti registrati');
    expect(screen.queryByRole('button', { name: /^Annulla il pagamento/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Annulla l'addebito/ })).toBeNull();
  });
});

describe('Conto – annullare un addebito', () => {
  it('apre il foglio dell\'addebito (ambito ADDEBITO, obbligatorio) e manda `{motivoId, testo}`', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(conto([addebito()]));
    const annulla = vi.spyOn(api, 'annullaAddebito').mockResolvedValue(undefined);
    render(ContoCliente, { props: { personaId: 'p1' } });
    await fireEvent.click(await screen.findByRole('button', { name: /^Annulla l'addebito «Cuffia»/ }));
    const foglio = await screen.findByRole('dialog', { name: /^Annullare l'addebito «Cuffia» di 5,00/ });
    expect(api.motiviAnnullamento).toHaveBeenCalledWith('ADDEBITO');
    expect(rosso(foglio, "Annulla l'addebito")).toBeDisabled();
    await fireEvent.click(await within(foglio).findByRole('button', { name: 'Importo sbagliato' }));
    await fireEvent.click(rosso(foglio, "Annulla l'addebito"));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('d1', { motivoId: 'v2', testo: null }));
    expect(await screen.findByText('Addebito annullato.')).toBeInTheDocument();
  });

  it('con il limite superato il foglio si apre con il blocco', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(conto([addebito({ annullabile: false, bloccoAnnullo: 'Non si può più annullare: è passato il giorno.\nChiedi a chi può: di solito la direzione.' })]));
    render(ContoCliente, { props: { personaId: 'p1' } });
    await fireEvent.click(await screen.findByRole('button', { name: /^Annulla l'addebito/ }));
    const foglio = await screen.findByRole('dialog');
    expect(within(foglio).getByTestId('messaggio').querySelector('b')).toHaveTextContent('Non si può più annullare:');
    expect(rosso(foglio, "Annulla l'addebito")).toBeDisabled();
  });
});

describe('Conto – righe annullate', () => {
  it('il pagamento annullato è sbiadito, con la pillola «Annullato» e la riga dello storico', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(conto([], [pagamento({ annullatoIl: '2026-11-12T14:00:00Z', annullatoDa: 'Giulia Rossi', motivoVoce: 'Metodo di pagamento sbagliato', motivoTesto: null })]));
    render(ContoCliente, { props: { personaId: 'p1' } });
    const riga = (await screen.findByText('annullato il 12/11 da Giulia Rossi · Metodo di pagamento sbagliato')).closest('li') as HTMLElement;
    expect(riga).toHaveClass('spento');
    expect(within(riga).getByText('Annullato', { selector: '.pill' })).toBeInTheDocument();
    expect(within(riga).queryByRole('button', { name: 'Annulla il pagamento' })).toBeNull();
    expect(screen.getByText(/^annullato il 12\/11/)).toHaveClass('riga-annullo', 'nome-2r');
  });

  it('il testo libero compare solo con «Altro»; un annullo vecchio si legge come prima', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(conto([], [
      pagamento({ id: 'a', annullatoIl: '2026-11-12T14:00:00Z', annullatoDa: 'Giulia Rossi', motivoVoce: 'Altro', motivoTesto: 'Pagato due volte' }),
      pagamento({ id: 'b', annullatoIl: '2026-10-01T14:00:00Z', annullatoDa: null, motivoVoce: null, motivoTesto: null, motivoAnnullamento: 'registrato per sbaglio' }),
    ]));
    render(ContoCliente, { props: { personaId: 'p1' } });
    expect(await screen.findByText('annullato il 12/11 da Giulia Rossi · Altro: Pagato due volte')).toBeInTheDocument();
    expect(screen.getByText('annullato il 01/10 · registrato per sbaglio')).toBeInTheDocument();
  });

  it('un addebito annullato con il suo abbonamento dice «con l\'abbonamento» al posto dell\'autore', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(conto([
      addebito({ stato: 'ANNULLATO', origine: 'ABBONAMENTO', annullatoIl: '2026-11-12T14:00:00Z', annullatoDa: 'Giulia Rossi', annulloAutomatico: true, motivoVoce: 'Abbonamento annullato', motivoTesto: 'Date sbagliate' }),
      addebito({ id: 'd3', descrizione: 'Rata di dicembre', stato: 'ANNULLATO', origine: 'ABBONAMENTO', annullatoIl: '2026-12-01T09:00:00Z', annullatoDa: 'Giulia Rossi', annulloAutomatico: true, motivoVoce: 'Recesso', motivoTesto: 'Recesso dal 01/12/2026' }),
      addebito({ id: 'd2', descrizione: 'Cuffia inserita due volte', stato: 'ANNULLATO', annullatoIl: '2026-11-12T15:00:00Z', annullatoDa: 'Giulia Rossi', motivoVoce: 'Registrato due volte' }),
    ]));
    render(ContoCliente, { props: { personaId: 'p1' } });
    await fireEvent.click(await screen.findByText(/^Pagati, crediti e annullati/));
    expect(await screen.findByText("annullato il 12/11 con l'abbonamento · Date sbagliate")).toBeInTheDocument();
    // una rata chiusa dal recesso ha la stessa origine ma non è annullata con l'abbonamento
    expect(screen.getByText('annullato in automatico il 01/12 · Recesso: Recesso dal 01/12/2026')).toBeInTheDocument();
    const riga = screen.getByText('annullato il 12/11 da Giulia Rossi · Registrato due volte').closest('li') as HTMLElement;
    expect(riga).toHaveClass('spento');
    expect(within(riga).getByText('Annullato', { selector: '.pill' })).toBeInTheDocument();
  });
});

describe('Conto – «Registra un pagamento…» dal genitore', () => {
  const familiare = (legame: string, personaId: string, nome: string, aperti: unknown[]) => ({
    personaId, nome, relazione: null, legame, totali: { daPagare: 0, scaduto: 0, credito: 0, daIncassare: 0 }, aperti,
  });
  const addebitoDi = (id: string, personaId: string, persona: string, descrizione: string, residuo: number, stato = 'DA_PAGARE') =>
    addebito({ id, personaId, persona, descrizione, importo: residuo, residuo, stato });
  const contoFamiglia = () => ({
    ...conto([addebitoDi('d1', 'p1', 'Elia Prova', 'Quota propria', 20)]),
    totali: { daPagare: 20, scaduto: 0, credito: 0, daIncassare: 0 },
    famiglia: [
      familiare('ASSISTITO', 'f1', 'Gaia Prova', [addebitoDi('d2', 'f1', 'Gaia Prova', 'Corso della figlia', 260), addebitoDi('d3', 'f1', 'Gaia Prova', 'Gita della figlia', 15, 'SCADUTO')]),
      familiare('TUTORE', 't1', 'Nonna Prova', [addebitoDi('d4', 't1', 'Nonna Prova', 'Spesa della nonna', 900)]),
      familiare('FRATELLO', 'r1', 'Luca Prova', [addebitoDi('d5', 'r1', 'Luca Prova', 'Corso del fratello', 40)]),
    ],
  }) as unknown as Conto;

  beforeEach(() => {
    sessione.utente = utente(['PAGAMENTI']);
    vi.spyOn(api, 'conto').mockResolvedValue(contoFamiglia());
  });

  async function apriDalRiassunto() {
    const { component } = render(ContoCliente, { props: { personaId: 'p1' } });
    await screen.findByText('Quota propria');
    (component as unknown as { avviaPagamento: () => void }).avviaPagamento();
    return screen.findByRole('dialog', { name: 'Registra un pagamento' });
  }

  it('propone gli addebiti propri e quelli dei figli; tutori e fratelli restano fuori', async () => {
    const foglio = await apriDalRiassunto();
    expect(await within(foglio).findByText('Quota propria')).toBeInTheDocument();
    expect(within(foglio).getByText('Gaia Prova · Corso della figlia')).toBeInTheDocument();
    expect(within(foglio).getByText('Gaia Prova · Gita della figlia')).toBeInTheDocument();
    expect(within(foglio).queryByText(/Spesa della nonna/)).toBeNull();
    expect(within(foglio).queryByText(/Corso del fratello/)).toBeNull();
    // 20 + 260 + 15: il pulsante porta il totale
    expect(within(foglio).getByRole('button', { name: /Registra il pagamento · 295/ })).toBeInTheDocument();
  });

  it('i familiari che non sono figli restano nell\'elenco «In famiglia», da spuntare a mano', async () => {
    render(ContoCliente, { props: { personaId: 'p1' } });
    await screen.findByText('Quota propria');
    expect(screen.getByText('In famiglia')).toBeInTheDocument();
    expect(screen.getByText(/Spesa della nonna/)).toBeInTheDocument();
    expect(screen.getByText(/Corso del fratello/)).toBeInTheDocument();
  });
});
