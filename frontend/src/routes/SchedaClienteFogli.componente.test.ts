import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Abbonamento, type Conto, type MetodoPagamento, type Me, type SchedaAccessi, type SchedaCliente as DatiScheda } from '../lib/api';
import { iso } from '../lib/date';
import { sessione } from '../lib/sessione.svelte';
import SchedaCliente from './SchedaCliente.svelte';

/**
 * I moduli della scheda stanno nei fogli (lotto 2): si aprono dalla riga «Aggiungi…» o dal riassunto, Esc li chiude,
 * dopo il salvataggio si chiudono e il «fatto» sta nella card da cui si erano aperti; un errore resta nel foglio.
 * Persone inventate.
 */
const utente: Me = { accountId: 'a1', personaId: 'p0', email: 'segreteria@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['PAGAMENTI', 'PAGAMENTI_FLESSIBILI'], admin: true, deveCambiarePassword: false };
const oggi = iso(new Date());

const abbonamento = {
  id: 'ab1', tipo: 'CORSO', corsoId: 'c1', corso: 'Nuoto base', volteASettimana: 2, ingressi: null, usati: 0, residui: null, ultimoIngresso: null,
  dal: '2026-09-01', al: '2099-06-30', alEffettivo: null, sospensioni: [], sospesoOggi: false, importo: 300, note: null, valido: true,
  offertaId: null, importoListino: null, motivoImporto: null,
} as Abbonamento;
const scheda = {
  persona: { id: 'p1', nome: 'Elia', cognome: 'Prova', dataNascita: '1990-05-04', eta: 36 },
  anagrafica: { sesso: 'M', luogoNascita: null, codiceFiscale: null },
  contatti: { email: null, telefono: null },
  famiglia: { tutori: [], assistiti: [], fratelli: [], destinatari: [] },
  consensi: [], email: [], certificati: [], tesseramenti: [], abbonamenti: [abbonamento], turni: [], attesa: [],
  stagioneProposta: null, stagioniTesseramento: [], gruppi: [],
} as unknown as DatiScheda;
const accessi = {
  braccialetti: [], blocchi: [], goldenPass: [], autorizzazioni: [], passaggi: [],
  adesso: { verde: true, verso: 'ENTRATA', persona: null, codice: null, motivi: [], goldenPass: false },
} as unknown as SchedaAccessi;
const conto = {
  personaId: 'p1', totali: { daPagare: 50, scaduto: 0, credito: 0, daIncassare: 0 },
  addebiti: [{ id: 'd1', personaId: 'p1', persona: 'Elia Prova', descrizione: 'Quota di prova', importo: 50, pagato: 0, residuo: 50, scadenza: '2099-01-01', stato: 'DA_PAGARE', origine: 'ALTRO',
    riferimentoId: null, rata: null, rate: null, note: null, annullatoIl: null, motivoAnnullamento: null, pagamenti: [] }],
  pagamenti: [], famiglia: [], paganti: [{ personaId: 'p1', nome: 'Elia Prova', relazione: null }], borsellini: [{ personaId: 'p1', euro: 0, crediti: 0 }],
} as unknown as Conto;
const contanti = { id: 'm1', nome: 'Contanti', daIncassare: false, contanti: true, riscontro: false, attivo: true, ordine: 1, borsellino: false } as MetodoPagamento;

function apri(tab: string) {
  sessionStorage.setItem('scheda-cliente', tab);
  render(SchedaCliente, { props: { personaId: 'p1' } });
}
const foglio = (nome: string | RegExp) => screen.findByRole('dialog', { name: nome });
const cardDi = (el: HTMLElement) => el.closest('section') as HTMLElement;

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'schedaCliente').mockResolvedValue(scheda);
  vi.spyOn(api, 'schedaAccessi').mockResolvedValue(accessi);
  vi.spyOn(api, 'corsi').mockResolvedValue([]);
  vi.spyOn(api, 'gruppi').mockResolvedValue([]);
  vi.spyOn(api, 'regoleBorsellino').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'metodiPagamento').mockResolvedValue([contanti]);
  vi.spyOn(api, 'statoCreditiBraccialetto').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'conto').mockResolvedValue(conto);
  vi.spyOn(api, 'borsellino').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'societa').mockResolvedValue({ pagamentiFamiglia: 'A_SCELTA' } as never);
  vi.spyOn(api, 'restituzione').mockResolvedValue(undefined);
  vi.spyOn(api, 'recesso').mockResolvedValue(undefined);
  vi.spyOn(api, 'ricevuteDiPersona').mockResolvedValue([] as never);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('SchedaCliente – i fogli', () => {
  it('la sospensione si apre dall\'icona dell\'abbonamento, Esc la chiude; salvando si chiude e il «fatto» sta nella card degli abbonamenti', async () => {
    vi.spyOn(api, 'sospendi').mockResolvedValue({ id: 's1' });
    apri('corsi');
    await fireEvent.click(await screen.findByRole('button', { name: "Sospendi l'abbonamento Nuoto base" }));
    expect(await foglio("Sospendi l'abbonamento Nuoto base")).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: "Sospendi l'abbonamento Nuoto base" }));
    await foglio("Sospendi l'abbonamento Nuoto base");
    await fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: "Sospendi l'abbonamento" }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.sospendi).toHaveBeenCalledWith('ab1', expect.objectContaining({ dal: oggi }));
    const msg = await screen.findByText(/Abbonamento sospeso:/);
    expect(within(cardDi(msg)).getByRole('button', { name: "Sospendi l'abbonamento Nuoto base" })).toBeInTheDocument();
  });

  it('un errore della sospensione resta nel foglio, che resta aperto', async () => {
    vi.spyOn(api, 'sospendi').mockRejectedValue(new ErroreApi(409, 'Non si può sospendere: lo stop si sovrappone a un altro.\nCambia le date: scegli un periodo libero.'));
    apri('corsi');
    await fireEvent.click(await screen.findByRole('button', { name: "Sospendi l'abbonamento Nuoto base" }));
    await foglio("Sospendi l'abbonamento Nuoto base");
    await fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: "Sospendi l'abbonamento" }));
    const msg = await within(screen.getByRole('dialog')).findByTestId('messaggio');
    expect(msg.querySelector('b')).toHaveTextContent('Non si può sospendere:');
    expect(screen.queryByText(/Abbonamento sospeso:/)).toBeNull();
  });

  it('termina: si apre dal «⋯» della riga, Esc chiude; salvando si chiude con il messaggio nella card; un errore resta nel foglio', async () => {
    const termina = vi.spyOn(api, 'terminaAbbonamento').mockRejectedValueOnce(new ErroreApi(409, 'Non si può terminare: ci sono ingressi domani.\nControlla: il calendario.'));
    apri('corsi');
    await daMenu("Termina l'abbonamento…");
    expect(await foglio("Termina l'abbonamento Nuoto base")).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    await daMenu("Termina l'abbonamento…");
    await foglio("Termina l'abbonamento Nuoto base");
    const primario = () => within(screen.getByRole('dialog')).getByRole('button', { name: "Termina l'abbonamento" });
    await waitFor(() => expect(primario()).toBeEnabled());
    await fireEvent.click(primario());
    expect(await within(screen.getByRole('dialog')).findByTestId('messaggio')).toBeInTheDocument();

    termina.mockResolvedValue({ annullato: 0, rimborso: null } as never);
    await fireEvent.click(primario());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const msg = await screen.findByText('Abbonamento terminato oggi.');
    expect(within(cardDi(msg)).getByRole('button', { name: "Sospendi l'abbonamento Nuoto base" })).toBeInTheDocument();
  });

  /** Una voce del «⋯» dell'abbonamento Nuoto base. */
  const daMenu = async (voce: string) => {
    await fireEvent.click(await screen.findByRole('button', { name: 'Altre azioni per Nuoto base' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: voce }));
  };
  const bottoniPagamento = () => screen.findAllByRole('button', { name: /Registra un pagamento/ });
  /** Nel conto «Registra un pagamento (n)…» compare solo con delle voci spuntate: senza, c'è quello del riassunto. */
  const dalConto = async () => {
    await fireEvent.click(await screen.findByRole('checkbox', { name: /Paga Quota di prova/ }));
    return within(cardDi(await screen.findByRole('heading', { name: 'Pagamenti', level: 3 }))).findByRole('button', { name: /Registra un pagamento/ });
  };

  it('il pagamento si apre dal riassunto e dal conto, Esc chiude; salvando si chiude con il messaggio nella card del conto', async () => {
    vi.spyOn(api, 'registraPagamento').mockResolvedValue({ id: 'g1', ids: ['g1'] });
    apri('pagamenti');
    const dalRiassunto = (await bottoniPagamento())[0];
    expect(dalRiassunto.closest('.riassunto')).not.toBeNull();
    await waitFor(() => expect(dalRiassunto).toBeEnabled());
    await fireEvent.click(dalRiassunto);
    expect(await foglio('Registra un pagamento')).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    await fireEvent.click(await dalConto());
    await foglio('Registra un pagamento');
    await fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Registra il pagamento/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.registraPagamento).toHaveBeenCalledWith(expect.objectContaining({ paganteId: 'p1', addebiti: ['d1'] }));
    const msg = await screen.findByText(/Pagamento di .* registrato\./);
    expect(within(cardDi(msg)).getByRole('heading', { name: 'Pagamenti' })).toBeInTheDocument();
  });

  it('un errore del pagamento resta nel foglio', async () => {
    vi.spyOn(api, 'registraPagamento').mockRejectedValue(new ErroreApi(409, 'Non si può registrare: la cassa è chiusa.\nApri la cassa: dalla pagina Cassa.'));
    apri('pagamenti');
    await fireEvent.click(await dalConto());
    await foglio('Registra un pagamento');
    await fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Registra il pagamento/ }));
    expect(await within(screen.getByRole('dialog')).findByTestId('messaggio')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('l\'addebito si aggiunge dalla riga «Aggiungi un addebito…»; un errore resta nel foglio, il salvataggio lo chiude', async () => {
    const nuovo = vi.spyOn(api, 'nuovoAddebito').mockRejectedValueOnce(new ErroreApi(400, 'Non si può aggiungere: manca la descrizione.\nScrivila: cosa si addebita.')).mockResolvedValue({ id: 'd2' } as never);
    apri('pagamenti');
    await fireEvent.click(await screen.findByRole('button', { name: /Aggiungi un addebito/ }));
    await foglio('Aggiungi un addebito');
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: /Aggiungi un addebito/ }));
    const dialogo = await foglio('Aggiungi un addebito');
    await fireEvent.input(within(dialogo).getByLabelText(/Cosa/), { target: { value: 'Maglietta' } });
    await fireEvent.input(within(dialogo).getByLabelText(/Importo/), { target: { value: '12' } });
    await fireEvent.click(within(dialogo).getByRole('button', { name: "Aggiungi l'addebito" }));
    expect(await within(screen.getByRole('dialog')).findByTestId('messaggio')).toBeInTheDocument();
    await fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: "Aggiungi l'addebito" }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(nuovo).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('Addebito «Maglietta» registrato.')).toBeInTheDocument();
  });

  it('il tutore si aggiunge dalla riga «Aggiungi un tutore…» nella scheda anagrafica', async () => {
    apri('anagrafica');
    await fireEvent.click(await screen.findByRole('button', { name: /Aggiungi un tutore/ }));
    expect(await foglio('Aggiungi un tutore')).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('il nuovo abbonamento si apre dal riassunto («Nuovo abbonamento…») e non lascia un modulo aperto nella pagina', async () => {
    apri('documenti');
    await fireEvent.click(await screen.findByRole('button', { name: /Nuovo abbonamento…/ }));
    expect(await foglio(/abbonamento/i)).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('un solo messaggio in tutta la pagina: il «fatto» di un\'altra card sparisce quando parte un\'azione nel conto', async () => {
    vi.spyOn(api, 'annullaSospensione').mockResolvedValue(undefined as never);
    vi.spyOn(api, 'nuovoAddebito').mockResolvedValue({ id: 'd2' } as never);
    vi.mocked(api.schedaCliente).mockResolvedValue({ ...scheda, abbonamenti: [{ ...abbonamento, sospensioni: [{ id: 's1', dal: '2026-10-01', al: '2026-10-07', motivo: null, giorniAllungati: 7, credito: 0 }] }] } as DatiScheda);
    apri('corsi');
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla la sospensione' }));
    await fireEvent.click(await screen.findByRole('button', { name: /Annulla\?/ }));
    expect(await screen.findByText('Sospensione annullata.')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('tab', { name: /Pagamenti/ }));
    await fireEvent.click(await screen.findByRole('button', { name: /Aggiungi un addebito/ }));
    const dialogo = await foglio('Aggiungi un addebito');
    await fireEvent.input(within(dialogo).getByLabelText(/Cosa/), { target: { value: 'Maglietta' } });
    await fireEvent.input(within(dialogo).getByLabelText(/Importo/), { target: { value: '12' } });
    await fireEvent.click(within(dialogo).getByRole('button', { name: "Aggiungi l'addebito" }));
    await screen.findByText('Addebito «Maglietta» registrato.');
    expect(screen.queryByText('Sospensione annullata.')).toBeNull();
  });
});
