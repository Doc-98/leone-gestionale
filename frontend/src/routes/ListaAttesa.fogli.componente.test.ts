import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Me, type PaginaAttesa, type TurnoPosti, type VoceAttesa } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import ListaAttesa from './ListaAttesa.svelte';

/**
 * Liste d'attesa, lotto 3 del blocco Accessi: l'avviso e «Chiedi se sono interessati» nel foglio (uguali dalle due viste),
 * pulsanti tutti secondari, la barra scura della selezione, «Rimuovi?», plurali. Dati inventati.
 */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI'], admin: false, deveCambiarePassword: false };
const voce = (n: string, pos: number, o: Partial<VoceAttesa> = {}): VoceAttesa => ({
  id: `v-${n}`, personaId: `p-${n}`, nome: n, cognome: 'Prova', dataNascita: null, eta: 8, aggiuntaIl: '2026-11-01T10:00:00Z', note: null, avvisataIl: null,
  avvisoAVoce: false, rispostaEntro: null, senzaRispostaIl: null, confermaChiestaIl: null, confermataIl: null, posizione: pos, contatti: ['x@esempio.test'], passaggio: false, ...o,
});
const turno = (id: string, corso: string, liberoDal: string | null, attesa: VoceAttesa[]): TurnoPosti => ({
  lezioneId: id, corsoId: `c-${id}`, corso, tipo: null, colore: null, etaDa: null, etaA: null, giornoSettimana: 1, inizio: '17:00', fine: '17:45',
  posti: 8, occupati: liberoDal ? 7 : 8, liberi: liberoDal ? 1 : 0, liberoDal, inAttesa: attesa.length, attesa,
});
const pagina = (turni: TurnoPosti[]): PaginaAttesa => ({ oggi: '2026-11-18', societa: 'Società di prova', giorniRisposta: 3, turni, storico: [] });
const conPosto = () => pagina([turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1), voce('Bruno', 2), voce('Carla', 3)])]);

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const foglio = () => screen.getByRole('dialog');
const escDalFoglio = () => fireEvent.keyDown(window, { key: 'Escape' });

/** Le due viste aprono lo stesso foglio: ognuna dal suo pulsante */
const DALLE_VISTE: [string, string, () => Promise<void>][] = [
  ['Posti da assegnare', 'posti', async () => { await fireEvent.click(await screen.findByRole('button', { name: 'Avvisa del posto…' })); }],
  ['Persone in attesa', 'persone', async () => { await fireEvent.click(await screen.findByRole('button', { name: 'Avvisa' })); }],
];

describe.each(DALLE_VISTE)('Avviso nel foglio · vista %s', (_vista, preferenza, apri) => {
  beforeEach(() => localStorage.setItem('leone:a1:attesa.vista', preferenza));

  it('si apre nel foglio con «Manda l\'avviso» pieno, «Annulla» e «Avvisato a voce» sotto; Esc chiude', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    await apri();
    const f = within(foglio());
    expect(f.getByRole('heading', { name: 'Avviso ad Anna Prova' })).toBeInTheDocument();
    expect(f.getByRole('button', { name: "Manda l'avviso" })).toHaveClass('btn-accent');
    expect(f.getByRole('button', { name: 'Annulla' })).toBeInTheDocument();
    const aVoce = f.getByRole('button', { name: 'Avvisato a voce' });
    // «Avvisato a voce» sta nello spazio sotto i pulsanti principali
    expect(aVoce.compareDocumentPosition(f.getByRole('button', { name: "Manda l'avviso" })) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(document.querySelector('form.card.avviso')).toBeNull();
    await escDalFoglio();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('mentre manda il foglio non si chiude (Esc non fa niente); poi si chiude e il «fatto» sta nella riga', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    let finisci!: (v: { emailId: string; stato: 'INVIATA'; errore: null }) => void;
    vi.spyOn(api, 'avvisaAttesa').mockReturnValue(new Promise((ok) => { finisci = ok; }));
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    await waitFor(() => expect(within(foglio()).getByRole('button', { name: 'Mando…' })).toBeDisabled());
    // durante l'invio nessun altro pulsante del foglio lavora: né «Avvisato a voce» né «Annulla»
    expect(within(foglio()).getByRole('button', { name: 'Avvisato a voce' })).toBeDisabled();
    expect(within(foglio()).getByRole('button', { name: 'Annulla' })).toBeDisabled();
    await escDalFoglio();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    finisci({ emailId: 'e1', stato: 'INVIATA', errore: null });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const ok = await waitFor(() => {
      const m = document.querySelector('.msg.ok');
      expect(m).not.toBeNull();
      return m as HTMLElement;
    });
    expect(ok).toHaveTextContent('Avviso inviato a x@esempio.test.');
    expect(ok.closest('article, .riga')?.textContent).toContain(_vista === 'Posti da assegnare' ? 'Scuola nuoto' : 'Anna');
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });

  it('un errore resta nel foglio, su due righe con l\'attacco in grassetto, col testo scritto; il «fatto» non c\'è', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'avvisaAttesa').mockRejectedValue(new ErroreApi(500, 'il server di posta non risponde.'));
    render(ListaAttesa);
    await apri();
    const oggetto = within(foglio()).getByLabelText('Oggetto');
    await fireEvent.input(oggetto, { target: { value: 'Oggetto cambiato' } });
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    const errore = await within(foglio()).findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(errore.querySelector('b')).toHaveTextContent('Avviso non partito:');
    expect(errore).toHaveTextContent('il server di posta non risponde.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(foglio()).getByLabelText('Oggetto')).toHaveValue('Oggetto cambiato');
    expect(document.querySelectorAll('.msg').length).toBe(1);
    expect(foglio().querySelector('p.msg')).toBe(errore);
  });

  it('«Avvisato a voce» chiude il foglio e scrive il «fatto» con i giorni per rispondere', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    const aVoce = vi.spyOn(api, 'avvisataAVoce').mockResolvedValue(undefined);
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Avvisato a voce' }));
    await waitFor(() => expect(aVoce).toHaveBeenCalledWith('v-Anna'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Anna Prova: avviso a voce segnato, ha 3 giorni per rispondere.')).toBeInTheDocument();
  });
});

describe.each(DALLE_VISTE)('Avviso non partito · vista %s', (_vista, preferenza, apri) => {
  beforeEach(() => localStorage.setItem('leone:a1:attesa.vista', preferenza));
  it('se la posta non parte il foglio si chiude e la card ha un avviso ambra su due righe, non un «fatto» verde', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'avvisaAttesa').mockResolvedValue({ emailId: 'e1', stato: 'NON_INVIATA', errore: null });
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const m = await waitFor(() => {
      const x = document.querySelector('.msg.err');
      expect(x).not.toBeNull();
      return x as HTMLElement;
    });
    expect(document.querySelector('.msg.ok')).toBeNull();
    expect(m).not.toHaveAttribute('role');
    expect(m.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(m.querySelector('b')).toHaveTextContent('Avviso registrato, non partito:');
    // è già registrato: la seconda riga dice che il conto è partito, senza chiedere «Avvisato a voce»
    expect(m.querySelectorAll('.riga-b')[1]).toHaveTextContent('Telefona alla famiglia: ha 3 giorni per rispondere da oggi.');
    expect(m).not.toHaveTextContent('Avvisato a voce');
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });
});

describe.each(DALLE_VISTE)('Avviso: «Avvisato a voce» e invii non riusciti · vista %s', (_vista, preferenza, apri) => {
  beforeEach(() => localStorage.setItem('leone:a1:attesa.vista', preferenza));

  it('durante «Avvisato a voce» il foglio non si chiude: «Annulla», «Manda l\'avviso» e Esc non fanno niente', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    let finisci!: () => void;
    vi.spyOn(api, 'avvisataAVoce').mockReturnValue(new Promise<void>((ok) => { finisci = ok; }));
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Avvisato a voce' }));
    await waitFor(() => expect(within(foglio()).getByRole('button', { name: 'Avvisato a voce' })).toBeDisabled());
    expect(within(foglio()).getByRole('button', { name: 'Annulla' })).toBeDisabled();
    expect(within(foglio()).getByRole('button', { name: "Manda l'avviso" })).toBeDisabled();
    await escDalFoglio();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    finisci();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('senza email o con l\'invio fallito niente è registrato: l\'errore resta nel foglio su due righe, col testo scritto', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'avvisaAttesa').mockResolvedValue({ emailId: 'e1', stato: 'ERRORE', errore: 'casella piena' });
    render(ListaAttesa);
    await apri();
    await fireEvent.input(within(foglio()).getByLabelText('Oggetto'), { target: { value: 'Oggetto cambiato' } });
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    const errore = await within(foglio()).findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(errore.querySelector('b')).toHaveTextContent('Avviso non partito:');
    expect(errore).toHaveTextContent('casella piena');
    expect(within(foglio()).getByLabelText('Oggetto')).toHaveValue('Oggetto cambiato');
    expect(within(foglio()).getByRole('button', { name: "Manda l'avviso" })).toBeEnabled();
    expect(within(foglio()).getByRole('button', { name: 'Avvisato a voce' })).toBeEnabled();
    expect(document.querySelectorAll('.msg').length).toBe(1);
    expect(foglio().querySelector('p.msg')).toBe(errore);
  });

  it('se «Avvisato a voce» non riesce l\'errore è il suo, su due righe, e non resta quello dell\'email', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'avvisaAttesa').mockRejectedValue(new ErroreApi(500, 'la posta non risponde.'));
    vi.spyOn(api, 'avvisataAVoce').mockRejectedValue(new ErroreApi(500, 'il server non risponde.'));
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    expect(await within(foglio()).findByTestId('messaggio')).toHaveTextContent('Avviso non partito:');
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Avvisato a voce' }));
    await waitFor(() => expect(within(foglio()).getByTestId('messaggio')).toHaveTextContent('Avviso a voce non segnato:'));
    const errore = within(foglio()).getByTestId('messaggio');
    expect(errore).not.toHaveTextContent('la posta non risponde');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(errore.querySelectorAll('.riga-b')[1]).toHaveTextContent('Puoi riprovare tra poco.');
    expect(within(foglio()).getAllByTestId('messaggio')).toHaveLength(1);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('dopo un avviso riuscito il fuoco è sulla card, anche se il pulsante da cui si era aperto non c\'è più', async () => {
    const dopo = conPosto();
    dopo.turni[0].attesa[0] = { ...dopo.turni[0].attesa[0], avvisataIl: '2026-11-18T10:00:00Z', rispostaEntro: '2026-11-21' };
    const spia = vi.spyOn(api, 'paginaAttesa');
    spia.mockResolvedValueOnce(conPosto());
    spia.mockResolvedValue(dopo);
    vi.spyOn(api, 'avvisaAttesa').mockResolvedValue({ emailId: 'e1', stato: 'INVIATA', errore: null });
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    const scheda = document.querySelector('.msg.ok')!.closest('[data-card]') as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(scheda));
  });

  it('l\'invio non riesce ma l\'avviso è già registrato dal server: ambra nella card giusta anche se nel frattempo si è aperto un altro foglio', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    let finisci!: (v: { emailId: string; stato: 'NON_INVIATA'; errore: null }) => void;
    vi.spyOn(api, 'avvisaAttesa').mockReturnValue(new Promise((ok) => { finisci = ok; }));
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    finisci({ emailId: 'e1', stato: 'NON_INVIATA', errore: null });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.querySelectorAll('.msg').length).toBe(1));
    expect((document.querySelector('.msg') as HTMLElement).closest('[data-card]')?.textContent).toContain(_vista === 'Posti da assegnare' ? 'Scuola nuoto' : 'Anna');
  });
});

describe('Pulsanti delle schede e delle righe', () => {
  it('Posti da assegnare: nessun pulsante scuro (`btn-primary`) nelle schede, in nessuno dei quattro casi', async () => {
    const nuovo = voce('Anna', 1);
    const avvisata = voce('Bruno', 1, { avvisataIl: '2026-11-17T10:00:00Z', rispostaEntro: '2026-11-20' });
    const scaduta = voce('Carla', 1, { avvisataIl: '2026-11-10T10:00:00Z', rispostaEntro: '2026-11-13' });
    const scadutaSola = voce('Dario', 1, { avvisataIl: '2026-11-10T10:00:00Z', rispostaEntro: '2026-11-13' });
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([
      turno('t1', 'Uno', '2026-11-18', [nuovo]), turno('t2', 'Due', '2026-11-18', [avvisata]),
      turno('t3', 'Tre', '2026-11-18', [scaduta, voce('Elena', 2)]), turno('t4', 'Quattro', '2026-11-18', [scadutaSola]),
    ]));
    render(ListaAttesa);
    await screen.findByRole('button', { name: 'Avvisa del posto…' });
    expect(screen.getByRole('button', { name: 'Proponi a Elena' })).toBeInTheDocument();
    expect(document.querySelectorAll('article.posto').length).toBe(4);
    expect(document.querySelector('.btn-primary')).toBeNull();
    for (const b of document.querySelectorAll<HTMLElement>('article.posto .bottoni .btn:not(.btn-quieto)')) expect(b).toHaveClass('btn-secondary');
  });

  it('Persone in attesa: nessun pulsante scuro nelle righe, nemmeno «Avvisa»', async () => {
    localStorage.setItem('leone:a1:attesa.vista', 'persone');
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    const avvisa = await screen.findByRole('button', { name: 'Avvisa' });
    expect(avvisa).toHaveClass('btn-secondary');
    expect(document.querySelector('.btn-primary')).toBeNull();
  });
});

describe('Rimuovi?', () => {
  it('«Ha rinunciato» chiede «Rimuovi?» in due tocchi, e al secondo toglie dalla lista', async () => {
    const avvisata = voce('Bruno', 1, { avvisataIl: '2026-11-17T10:00:00Z', rispostaEntro: '2026-11-20' });
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([turno('t2', 'Due', '2026-11-18', [avvisata])]));
    const rinuncia = vi.spyOn(api, 'rinunciaAttesa').mockResolvedValue(undefined);
    render(ListaAttesa);
    const b = await screen.findByRole('button', { name: 'Ha rinunciato' });
    await fireEvent.click(b);
    expect(rinuncia).not.toHaveBeenCalled();
    const armato = screen.getByRole('button', { name: /^Rimuovi\?/ });
    expect(armato).toHaveTextContent('Rimuovi?');
    expect(armato).toHaveClass('conf-armata');
    expect(screen.queryByText('Ha rinunciato?')).toBeNull();
    await fireEvent.click(armato);
    await waitFor(() => expect(rinuncia).toHaveBeenCalledWith('v-Bruno'));
  });
});

describe('Persone in attesa · selezione multipla', () => {
  const vistaPersone = () => localStorage.setItem('leone:a1:attesa.vista', 'persone');

  it('la casella sta dentro una label da 44px (area di tocco), con il quadro che si vede', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    const casella = await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' });
    const label = casella.closest('label');
    expect(label).toHaveClass('casella');
    expect(label?.querySelector('.quadro')).not.toBeNull();
  });

  it('la barra scura sta sopra l\'elenco (non fra i filtri), con il conto, l\'azione e «Deseleziona tutto»', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    expect(document.querySelector('.selezione')).toBeNull();
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    const barra = screen.getByRole('region', { name: 'Azioni sulle persone scelte' });
    expect(barra).toHaveTextContent('1 persona selezionata');
    expect(within(barra).getByRole('button', { name: 'Chiedi se sono interessati' })).toBeInTheDocument();
    expect(barra.closest('.barra')).toBeNull();
    expect(barra.compareDocumentPosition(document.querySelector('.elenco-persone')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Seleziona Bruno Prova' }));
    expect(barra).toHaveTextContent('2 persone selezionate');
    await fireEvent.click(within(barra).getByRole('button', { name: 'Deseleziona tutto' }));
    expect(screen.queryByRole('region', { name: 'Azioni sulle persone scelte' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Annulla' })).toBeNull();
  });

  it('«Chiedi se sono interessati» apre il foglio; Esc chiude e la selezione resta', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Chiedi se sono interessati' }));
    const f = within(foglio());
    expect(f.getByRole('heading', { name: 'Chiedi se sono interessati' })).toBeInTheDocument();
    expect(f.getByRole('button', { name: 'Manda le email' })).toHaveClass('btn-accent');
    expect(f.getByRole('button', { name: 'Annulla' })).toBeInTheDocument();
    expect(document.querySelector('form.conferma')).toBeNull();
    await escDalFoglio();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('region', { name: 'Azioni sulle persone scelte' })).toBeInTheDocument();
  });

  it('mandate le email il foglio si chiude, la selezione si toglie e il «fatto» sta sopra la tabella', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    const chiedi = vi.spyOn(api, 'chiediConfermaAttesa').mockResolvedValue({ inviate: 2, nonInviate: 0, daChiamare: [] });
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Seleziona Bruno Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Chiedi se sono interessati' }));
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Manda le email' }));
    await waitFor(() => expect(chiedi).toHaveBeenCalled());
    expect(chiedi.mock.calls[0][0].ids.sort()).toEqual(['v-Anna', 'v-Bruno']);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('2 email partite.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Azioni sulle persone scelte' })).toBeNull();
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });

  it('se le email non partono l\'errore resta nel foglio, su due righe, e la selezione resta', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'chiediConfermaAttesa').mockRejectedValue(new ErroreApi(500, 'il server di posta non risponde.'));
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Chiedi se sono interessati' }));
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Manda le email' }));
    const errore = await within(foglio()).findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(errore.querySelector('b')).toHaveTextContent('Email non partite:');
    expect(screen.getByRole('region', { name: 'Azioni sulle persone scelte' })).toBeInTheDocument();
  });
});

describe('Persone in attesa · esiti delle domande e fuoco', () => {
  const vistaPersone = () => localStorage.setItem('leone:a1:attesa.vista', 'persone');
  const scegliDue = async () => {
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Seleziona Bruno Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Chiedi se sono interessati' }));
  };

  it('se qualche email non parte il foglio si chiude e la pagina ha l\'ambra su due righe: quante non sono partite e chi chiamare', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'chiediConfermaAttesa').mockResolvedValue({ inviate: 1, nonInviate: 1, daChiamare: ['Bruno Prova'] });
    render(ListaAttesa);
    await scegliDue();
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Manda le email' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const m = await waitFor(() => {
      const x = document.querySelector('.msg.err');
      expect(x).not.toBeNull();
      return x as HTMLElement;
    });
    expect(document.querySelector('.msg.ok')).toBeNull();
    expect(m.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(m.querySelector('b')).toHaveTextContent('1 email partita, ma non per 1 persona:');
    expect(m.querySelectorAll('.riga-b')[1]).toHaveTextContent('Da chiamare: Bruno Prova.');
  });

  it('se nessuna email parte l\'ambra dice «Email non partite per 2 persone:»', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'chiediConfermaAttesa').mockResolvedValue({ inviate: 0, nonInviate: 2, daChiamare: ['Anna Prova', 'Bruno Prova'] });
    render(ListaAttesa);
    await scegliDue();
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Manda le email' }));
    const m = await waitFor(() => {
      const x = document.querySelector('.msg.err');
      expect(x).not.toBeNull();
      return x as HTMLElement;
    });
    expect(m.querySelector('b')).toHaveTextContent('Email non partite per 2 persone:');
  });

  it('dopo «Deseleziona tutto» e dopo l\'invio delle domande il fuoco è sulla prima casella della tabella', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'chiediConfermaAttesa').mockResolvedValue({ inviate: 2, nonInviate: 0, daChiamare: [] });
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    const barra = screen.getByRole('region', { name: 'Azioni sulle persone scelte' });
    expect(barra.querySelector('[aria-live="polite"]')).toHaveTextContent('1 persona selezionata');
    await fireEvent.click(within(barra).getByRole('button', { name: 'Deseleziona tutto' }));
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('.elenco-persone .spunta')));
    (document.activeElement as HTMLElement).blur();
    await scegliDue();
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Manda le email' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('.elenco-persone .spunta')));
  });
});

describe('Posti da assegnare · pulsante dell\'avviso', () => {
  it('«Avvisa del posto…» annuncia che apre una finestra (`aria-haspopup`), non è un interruttore', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    const b = await screen.findByRole('button', { name: 'Avvisa del posto…' });
    expect(b).toHaveAttribute('aria-haspopup', 'dialog');
    expect(b).not.toHaveAttribute('aria-pressed');
    expect(b).toHaveClass('btn-secondary');
  });

  it('«Avvisato a voce» è un pulsante quieto, come l\'altro dello spazio `sotto`', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('button', { name: 'Avvisa del posto…' }));
    expect(within(foglio()).getByRole('button', { name: 'Avvisato a voce' })).toHaveClass('btn-quieto');
  });
});

describe('Plurali e orari', () => {
  it('chi viene dopo sta in una riga con i due nomi, senza «altri»; il primo in attesa è «da N giorni», non «gg»', async () => {
    const quattro = turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1), voce('Bruno', 2), voce('Carla', 3)]);
    const pieno = turno('t2', 'Acquagym', null, [voce('Dario', 1)]);
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([quattro, pieno]));
    render(ListaAttesa);
    expect(await screen.findByText(/Poi: Bruno Prova, Carla Prova$/)).toBeInTheDocument();
    expect(screen.queryByText(/altri 1/)).toBeNull();
    expect(screen.getByText('il primo da 17 giorni')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d gg\b/);
  });

  it('con quattro in lista, chi tocca e tre dopo, compare «e un altro»', async () => {
    const t = turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1), voce('Bruno', 2), voce('Carla', 3), voce('Dario', 4)]);
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([t]));
    render(ListaAttesa);
    expect(await screen.findByText('Poi: Bruno Prova, Carla Prova e un altro')).toBeInTheDocument();
  });

  it('l\'orario del turno sta in un suo pezzo (`.ora`) col testo intero, nella scheda', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1)]), turno('t2', 'Acquagym', null, [voce('Dario', 1)])]));
    render(ListaAttesa);
    await screen.findByText('Scuola nuoto');
    expect(document.querySelector('article.posto .ora')).toHaveTextContent('lunedì 17:00');
  });
});
