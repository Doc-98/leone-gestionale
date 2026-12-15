import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Abbonamento, type Conto, type MetodoPagamento, type Me, type SchedaAccessi, type SchedaCliente as DatiScheda } from '../lib/api';
import { iso } from '../lib/date';
import { sessione } from '../lib/sessione.svelte';
import SchedaCliente from './SchedaCliente.svelte';

/**
 * Tutti i fogli della scheda cliente: sospensione, termina, pagamento, addebito, tutore, nuovo abbonamento,
 * annullamento di certificato/tesseramento/abbonamento e stato «non più valido» del certificato (ADR 0031).
 * Persone e date inventate.
 */
const utente: Me = { accountId: 'a1', personaId: 'p0', email: 'segreteria@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['PAGAMENTI', 'PAGAMENTI_FLESSIBILI'], admin: true, deveCambiarePassword: false };
const oggi = iso(new Date());

const certificato = (extra: Record<string, unknown> = {}) => ({
  id: 'k1', tipo: 'NON_AGONISTICO', rilasciatoIl: '2026-09-01', scadenza: '2099-09-01', note: null, firmatoDa: null, valido: true, ...extra,
});
const tesseramento = { id: 't1', stagione: '2026/27', dal: '2026-09-01', al: '2099-08-31', importo: null, pagatoIl: null, valido: true };
const abbonamento = {
  id: 'ab1', tipo: 'CORSO', corsoId: 'c1', corso: 'Nuoto base', volteASettimana: 2, ingressi: null, usati: 0, residui: null, ultimoIngresso: null,
  dal: '2026-09-01', al: '2099-06-30', alEffettivo: null, sospensioni: [], sospesoOggi: false, importo: 300, note: null, valido: true,
  offertaId: null, importoListino: null, motivoImporto: null,
} as Abbonamento;
const dati = (extra: Record<string, unknown> = {}) => ({
  persona: { id: 'p1', nome: 'Elia', cognome: 'Prova', dataNascita: '1990-05-04', eta: 36 },
  anagrafica: { sesso: 'M', luogoNascita: null, codiceFiscale: null },
  contatti: { email: null, telefono: null },
  famiglia: { tutori: [], assistiti: [], fratelli: [], destinatari: [] },
  consensi: [], email: [], certificati: [], tesseramenti: [], abbonamenti: [abbonamento], annullati: [], turni: [], attesa: [],
  stagioneProposta: null, stagioniTesseramento: [], gruppi: [], ...extra,
}) as unknown as DatiScheda;
const accessi = {
  braccialetti: [], blocchi: [], goldenPass: [], autorizzazioni: [], passaggi: [],
  adesso: { verde: true, verso: 'ENTRATA', persona: null, codice: null, motivi: [], goldenPass: false },
} as unknown as SchedaAccessi;
const conto = {
  personaId: 'p1', totali: { daPagare: 50, scaduto: 0, credito: 0, daIncassare: 0 },
  addebiti: [{
    id: 'd1', personaId: 'p1', persona: 'Elia Prova', descrizione: 'Quota di prova', importo: 50, pagato: 0, residuo: 50, scadenza: '2099-01-01', stato: 'DA_PAGARE', origine: 'ALTRO',
    riferimentoId: null, rata: null, rate: null, note: null, annullatoIl: null, motivoAnnullamento: null, pagamenti: [],
  }],
  pagamenti: [], famiglia: [], paganti: [{ personaId: 'p1', nome: 'Elia Prova', relazione: null }], borsellini: [{ personaId: 'p1', euro: 0, crediti: 0 }],
} as unknown as Conto;
const contanti = { id: 'm1', nome: 'Contanti', daIncassare: false, contanti: true, riscontro: false, attivo: true, ordine: 1, borsellino: false } as MetodoPagamento;
const motivi = [{ id: 'm1', testo: 'Date sbagliate', conTesto: false }, { id: 'altro', testo: 'Altro', conTesto: true }];

function apri(tab: string) {
  sessionStorage.setItem('scheda-cliente', tab);
  render(SchedaCliente, { props: { personaId: 'p1' } });
}
async function apriCon(tab: 'documenti' | 'corsi', d: DatiScheda = dati({ certificati: [certificato()], abbonamenti: [] })) {
  sessionStorage.setItem('scheda-cliente', tab);
  vi.spyOn(api, 'schedaCliente').mockResolvedValue(d);
  render(SchedaCliente, { props: { personaId: 'p1' } });
  await waitFor(() => expect(document.querySelector('.riassunto')).not.toBeNull());
}
const foglio = (nome: string | RegExp) => screen.findByRole('dialog', { name: nome });
const cardDi = (el: HTMLElement) => el.closest('section') as HTMLElement;
const card = (titolo: string) => screen.getByRole('heading', { name: titolo, level: 3 }).closest('section') as HTMLElement;
const voci = () => screen.getAllByRole('menuitem').map((v) => v.textContent?.trim());

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'schedaCliente').mockResolvedValue(dati());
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
  vi.spyOn(api, 'motiviAnnullamento').mockResolvedValue(motivi);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('SchedaCliente – i fogli', () => {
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
    vi.mocked(api.schedaCliente).mockResolvedValue(dati({ abbonamenti: [{ ...abbonamento, sospensioni: [{ id: 's1', dal: '2026-10-01', al: '2026-10-07', motivo: null, giorniAllungati: 7, credito: 0 }] }] }));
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

describe('SchedaCliente – fogli del certificato (annullamento e «non più valido»)', () => {
  const segnato = certificato({ valido: false, nonValidoDal: '2026-11-03', nonValidoPerche: 'SOSPESO', nonValidoSegnatoDa: 'Giulia Rossi', nonValidoSegnatoIl: '2026-11-04T09:00:00Z' });

  beforeEach(() => {
    vi.spyOn(api, 'conto').mockRejectedValue(new Error('no'));
    vi.spyOn(api, 'metodiPagamento').mockResolvedValue([]);
  });

  it('il «⋯» del certificato valido: «Annulla il certificato…» e, ultima e rossa, «Segna non più valido…»', async () => {
    await apriCon('documenti');
    await fireEvent.click(await screen.findByRole('button', { name: 'Altre azioni per il certificato non agonistico' }));
    expect(voci()).toEqual(['Annulla il certificato…', 'Segna non più valido…']);
    const items = screen.getAllByRole('menuitem');
    expect(items[1]).toHaveClass('rossa');
    expect(items[0]).not.toHaveClass('rossa');
  });

  it('«Annulla il certificato…» apre il foglio con il motivo facoltativo e niente testo: senza scelta il corpo è vuoto', async () => {
    const annulla = vi.spyOn(api, 'annullaVoce').mockResolvedValue(undefined);
    await apriCon('documenti');
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Annulla il certificato…' }));
    const f = await foglio(/^Annullare il certificato con scadenza/);
    expect(api.motiviAnnullamento).toHaveBeenCalledWith('CERTIFICATO');
    expect(within(f).getByText('facoltativo')).toBeInTheDocument();
    // una voce «Altro» non apre un campo di testo: il certificato non ha testo libero
    await fireEvent.click(await within(f).findByRole('button', { name: 'Altro' }));
    expect(within(f).queryByLabelText('Scrivi il motivo')).toBeNull();
    await fireEvent.click(within(f).getByRole('button', { name: 'Altro' })); // un secondo tocco toglie la scelta
    await fireEvent.click(within(f).getByRole('button', { name: 'Annulla il certificato' }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('certificati', 'k1', { motivoId: null, testo: null }));
    expect(await within(card('Certificato medico')).findByText('Certificato annullato.')).toBeInTheDocument();
  });

  it('«Segna non più valido…» apre il suo foglio: data di oggi, «Sospeso / Revocato» senza scelta, pulsante spento finché manca la causa', async () => {
    const segna = vi.spyOn(api, 'segnaNonValido').mockResolvedValue(undefined);
    await apriCon('documenti');
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Segna non più valido…' }));
    const f = await foglio('Segna il certificato non più valido');
    const data = within(f).getByLabelText('Non vale dal') as HTMLInputElement;
    expect(data.value).toBe(oggi);
    expect(data.min).toBe('2026-09-01');
    const sospeso = within(f).getByRole('button', { name: 'Sospeso' });
    const revocato = within(f).getByRole('button', { name: 'Revocato' });
    expect(sospeso).toHaveAttribute('aria-pressed', 'false');
    expect(revocato).toHaveAttribute('aria-pressed', 'false');
    expect(within(f).getByRole('button', { name: 'Torna indietro' })).toBeInTheDocument();
    expect(within(f).getByText('Non torna valido: serve un certificato nuovo.')).toBeInTheDocument();
    expect(within(f).getByRole('button', { name: 'Spiega questo stato' })).toBeInTheDocument();
    const rosso = within(f).getByRole('button', { name: 'Segna non più valido' });
    expect(rosso).toBeDisabled();
    await fireEvent.click(revocato);
    expect(revocato).toHaveAttribute('aria-pressed', 'true');
    expect(rosso).toBeEnabled();
    await fireEvent.click(rosso);
    await waitFor(() => expect(segna).toHaveBeenCalledWith('k1', oggi, 'REVOCATO'));
    expect(await within(card('Certificato medico')).findByText('Certificato segnato non più valido.')).toBeInTheDocument();
  });

  it('una data prima del rilascio tiene spento il pulsante', async () => {
    await apriCon('documenti');
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Segna non più valido…' }));
    const f = await foglio('Segna il certificato non più valido');
    await fireEvent.click(within(f).getByRole('button', { name: 'Sospeso' }));
    expect(within(f).getByRole('button', { name: 'Segna non più valido' })).toBeEnabled();
    expect(within(f).queryByText(/prima del rilascio/)).toBeNull();
    await fireEvent.input(within(f).getByLabelText('Non vale dal'), { target: { value: '2026-08-01' } });
    expect(within(f).getByRole('button', { name: 'Segna non più valido' })).toBeDisabled();
    // il perché è detto sotto il campo
    expect(within(f).getByText('La data è prima del rilascio (01/09/2026).')).toBeInTheDocument();
    expect(within(f).getByLabelText('Non vale dal')).toHaveAttribute('aria-invalid', 'true');
  });

  it('la causa ancora da scegliere non è un errore della data: nessun messaggio sotto il campo', async () => {
    await apriCon('documenti');
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Segna non più valido…' }));
    const f = await foglio('Segna il certificato non più valido');
    expect(within(f).getByRole('button', { name: 'Segna non più valido' })).toBeDisabled();
    expect(within(f).getByLabelText('Non vale dal')).not.toHaveAttribute('aria-invalid');
    expect(f.querySelector('.msg.err')).toBeNull();
  });

  it('segnato: la pillola «Non più valido dal 03/11/2026» (rossa) e sotto chi e quando; la riga non è sbiadita', async () => {
    await apriCon('documenti', dati({ certificati: [segnato], abbonamenti: [] }));
    const riga = (await screen.findByText('sospeso · segnato il 04/11/2026 da Giulia Rossi')).closest('li') as HTMLElement;
    expect(within(riga).getByText('Non più valido dal 03/11/2026', { selector: '.pill' })).toHaveClass('ferma');
    expect(riga).not.toHaveClass('spento');
  });

  it('segnato: nel menu «Rimuovi lo stato «non più valido»» con la conferma a due tocchi color cloro, non rossa', async () => {
    const toglie = vi.spyOn(api, 'togliNonValido').mockResolvedValue(undefined);
    await apriCon('documenti', dati({ certificati: [segnato], abbonamenti: [] }));
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    expect(voci()).toEqual(['Annulla il certificato…', 'Rimuovi lo stato «non più valido»']);
    expect(screen.queryByRole('menuitem', { name: 'Segna non più valido…' })).toBeNull();
    const voce = screen.getByRole('menuitem', { name: 'Rimuovi lo stato «non più valido»' });
    expect(voce).not.toHaveClass('rossa');
    await fireEvent.click(voce);
    expect(toglie).not.toHaveBeenCalled();
    const armata = screen.getByRole('menuitem', { name: /Rimuovi\?/ });
    expect(armata).toHaveClass('conf-armata', 'conf-cloro');
    await fireEvent.click(armata);
    await waitFor(() => expect(toglie).toHaveBeenCalledWith('k1'));
    expect(await within(card('Certificato medico')).findByText('Stato «non più valido» tolto.')).toBeInTheDocument();
  });

  it('un certificato scaduto non offre «Segna non più valido…»', async () => {
    await apriCon('documenti', dati({ certificati: [certificato({ valido: false, scadenza: '2026-01-01' })], abbonamenti: [] }));
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    expect(voci()).toEqual(['Annulla il certificato…']);
  });
});

describe('SchedaCliente – fogli di annullamento di tesseramento e abbonamento', () => {
  beforeEach(() => {
    vi.spyOn(api, 'conto').mockRejectedValue(new Error('no'));
    vi.spyOn(api, 'metodiPagamento').mockResolvedValue([]);
  });

  it('tesseramento: l\'icona apre il foglio, con la conseguenza; un 409 sta dentro il foglio su due righe', async () => {
    vi.spyOn(api, 'annullaVoce').mockRejectedValue(new ErroreApi(409, 'Non si può annullare: ci sono già dei pagamenti.\nAnnullali prima: dal conto.'));
    await apriCon('documenti', dati({ certificati: [certificato()], tesseramenti: [tesseramento], abbonamenti: [] }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla il tesseramento 2026/27 (registrato per errore)' }));
    const f = await foglio('Annullare il tesseramento 2026/27?');
    expect(api.motiviAnnullamento).toHaveBeenCalledWith('TESSERAMENTO');
    expect(within(f).getByText('Si annullano anche gli addebiti non pagati.')).toBeInTheDocument();
    await fireEvent.click(await within(f).findByRole('button', { name: 'Date sbagliate' }));
    await fireEvent.click(within(f).getByRole('button', { name: 'Annulla il tesseramento' }));
    const msg = await within(f).findByTestId('messaggio');
    expect(msg.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(msg.querySelector('b')).toHaveTextContent('Non si può annullare:');
    expect(api.annullaVoce).toHaveBeenCalledWith('tesseramenti', 't1', { motivoId: 'm1', testo: null });
    expect(within(card('Tesseramento')).queryByTestId('messaggio')).toBeNull();
  });

  it('abbonamento: «Altro» manda il testo; la conseguenza è nel foglio', async () => {
    const annulla = vi.spyOn(api, 'annullaVoce').mockResolvedValue(undefined);
    await apriCon('corsi', dati({ abbonamenti: [abbonamento] }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Altre azioni per Nuoto base' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: "Annulla l'abbonamento…" }));
    const f = await foglio("Annullare l'abbonamento Nuoto base?");
    expect(within(f).getByText('Si annullano anche gli addebiti non pagati.')).toBeInTheDocument();
    await fireEvent.click(await within(f).findByRole('button', { name: 'Altro' }));
    await fireEvent.input(within(f).getByLabelText('Scrivi il motivo'), { target: { value: 'Iscritto al corso sbagliato' } });
    await fireEvent.click(within(f).getByRole('button', { name: "Annulla l'abbonamento" }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('abbonamenti', 'ab1', { motivoId: 'altro', testo: 'Iscritto al corso sbagliato' }));
  });

  it('la sospensione resta a due tocchi, senza foglio', async () => {
    const annulla = vi.spyOn(api, 'annullaSospensione').mockResolvedValue(undefined as never);
    const sosp = { id: 's1', dal: '2026-10-01', al: '2026-10-10', motivo: null, giorniAllungati: 10, credito: 0 };
    await apriCon('corsi', dati({ abbonamenti: [{ ...abbonamento, sospensioni: [sosp] }] }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla la sospensione' }));
    expect(annulla).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.motiviAnnullamento).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: /Annulla\?/ }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('s1'));
  });
});
