import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ChiusuraRiga from '../components/cassa/ChiusuraRiga.svelte';
import type { ElencoAnnullamenti, RigaAnnullamento } from '../lib/annullamenti';
import { ambiente } from '../lib/ambiente.svelte';
import { api, ErroreApi, type DaIncassare, type Incassi as DatiIncassi, type Me, type Permesso, type SessioneCassa } from '../lib/api';
import { iso } from '../lib/date';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Incassi from './Incassi.svelte';

// Orologio fermo a metà giornata: «oggi» dei dati di prova coincide con «oggi» a Roma anche tra le 23 e le 24 UTC
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-18T11:00:00Z'));

/**
 * Incassi: messaggi nella card «Da incassare» e vista cassa, riquadri e stati vuoti,
 * vista «Annullamenti» e contanti restituiti, esportazioni CSV e ordinamento tabelle/schede (ADR 0034). Dati inventati.
 */
const oggi = iso(new Date());
const utente = (permessi: Permesso[] = ['PAGAMENTI']): Me => ({
  accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi, admin: false, deveCambiarePassword: false,
});
const nessuno: DatiIncassi = { da: oggi, a: oggi, totale: 0, perMetodo: [], pagamenti: [], uscite: [] };
const bonifico: DaIncassare = { id: 'm1', pagamentoId: 'pg1', data: oggi, paganteId: 'c1', pagante: 'Luca Prova', metodo: 'Bonifico', importo: 120, riferimento: null, per: ['Abbonamento'] };
const metodo = (id: string, nome: string, importo: number) => ({ id, metodoId: nome, metodo: nome, importo, daIncassare: false, contanti: nome === 'Contanti', incassatoIl: null, riferimento: null });
const pagamento = (id: string, pagante: string, importo: number, ora: string, nomeMetodo = 'Contanti') => ({
  id, data: oggi, importo, paganteId: 'c' + id, pagante, note: null, registratoDa: null, registratoIl: `${oggi}T${ora}:00Z`, annullatoIl: null, motivoAnnullamento: null,
  metodi: [metodo('mu' + id, nomeMetodo, importo)], voci: [{ addebitoId: 'a' + id, descrizione: 'Abbonamento', personaId: 'c' + id, persona: pagante, importo }],
});
const tre: DatiIncassi = {
  da: oggi, a: oggi, totale: 90, perMetodo: [{ metodoId: 'Contanti', metodo: 'Contanti', importo: 90, daIncassare: 0, uscite: 0 }],
  pagamenti: [pagamento('p3', 'Chiara Neri', 30, '12:00'), pagamento('p2', 'Bruno Verdi', 50, '11:00', 'POS'), pagamento('p1', 'Anna Bianchi', 10, '10:00')],
  uscite: [{ id: 'u1', data: oggi, personaId: 'c1', persona: 'Anna Bianchi', metodoId: 'Contanti', metodo: 'Contanti', contanti: true, importo: 5, descrizione: 'Cauzione restituita', registratoDa: null, registratoIl: `${oggi}T13:00:00Z`, pagamentoId: null }],
} as unknown as DatiIncassi;
const chiusura = (id: string, da: string, differenza: number): SessioneCassa => ({
  id, cassaId: 'k1', cassa: 'Segreteria', dal: `${oggi}T08:00:00Z`, apertaIl: null, apertaDa: null, esplicita: false, fondo: 0, fondoAtteso: null, chiusaIl: `${oggi}T17:30:00Z`, chiusaDa: da,
  attesi: 45, contati: 45 + differenza, differenza, lasciato: 0, versato: 45, note: null,
  conti: { fondo: 0, entrati: 45, usciti: 0, versamenti: 0, spese: 0, aggiunte: 0, attesi: 45, perMetodo: [], pagamenti: 1, quanteEntrate: 1, quanteUscite: 0 },
  contanti: null, movimenti: null, nascosti: false, primoConteggio: null, riscontri: null, daControllare: false, controllataIl: null, controllataDa: null, notaControllo: null, perCassaforte: 45, inBanca: false,
}) as unknown as SessioneCassa;
const rigaAnnullo = (extra: Partial<RigaAnnullamento> = {}): RigaAnnullamento => ({
  id: 'r1', quando: new Date().toISOString(), tipo: 'PAGAMENTO', descrizione: 'Pagamento del 12/11 · Contanti', importo: 45, personaId: 'c1', persona: 'Marta Prova', daId: 'o1', da: 'Giulia Verdi',
  motivoVoce: 'Registrato due volte', motivoTesto: null, automatico: false, restituito: null, collegateTesto: null, collegate: [], ...extra,
});
const elencoAnnulli = (righe: RigaAnnullamento[]): ElencoAnnullamenti => ({
  dal: oggi, al: oggi, righe, operatori: [{ id: 'o1', nome: 'Giulia Verdi' }, { id: 'o2', nome: 'Paolo Neri' }],
});

function prepara(opts: {
  vista?: string | null;
  dati?: DatiIncassi;
  aperti?: DaIncassare[];
  chiusure?: SessioneCassa[];
  permessi?: Permesso[];
  mockCassaErrore?: boolean;
} = {}) {
  const { vista = 'periodo', dati = nessuno, aperti = [], chiusure = [], permessi = ['PAGAMENTI'], mockCassaErrore = false } = opts;
  sessione.utente = utente(permessi);
  sessione.pronto = true;
  if (vista) localStorage.setItem('leone:a1:incassi.vista', vista);
  vi.spyOn(api, 'incassi').mockResolvedValue(dati);
  vi.spyOn(api, 'daIncassare').mockResolvedValue(aperti);
  vi.spyOn(api, 'chiusureCassa').mockResolvedValue(chiusure);
  vi.spyOn(api, 'avvisiCassa').mockRejectedValue(new Error('no'));
  if (mockCassaErrore) vi.spyOn(api, 'cassa').mockRejectedValue(new Error('no'));
}

const larga0 = schermo.larga;
beforeEach(() => {
  schermo.larga = true; // tabelle (da 768 px); le schede hanno i loro test
  sessione.utente = utente();
  sessione.pronto = true;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  ambiente.societa = '';
  schermo.larga = larga0;
});

const tile = (nome: string) => [...document.querySelectorAll('.riep .tile')].find((t) => t.querySelector('.lbl')?.textContent === nome) as HTMLElement;
const cardDaIncassare = () => [...document.querySelectorAll('h2')].find((h) => h.textContent?.startsWith('Da incassare'))!.closest('section') as HTMLElement;
const pulsanteCsv = (nome: RegExp | string) => screen.findByRole('button', { name: nome });
const nomiTabella = () => [...document.querySelectorAll('table tbody tr td:nth-child(2) strong')].map((e) => e.textContent);

describe('Incassi – messaggio nella card giusta', () => {
  it('«segnato incassato» compare nella card «Da incassare», uno solo, non in cima', async () => {
    prepara({ vista: 'periodo', aperti: [bonifico] });
    vi.spyOn(api, 'incassa').mockResolvedValue(undefined);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: /Segna incassato/ }));
    const daIncassare = cardDaIncassare();
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    expect(daIncassare.contains(document.querySelector('.msg.ok'))).toBe(true);
    expect(document.querySelector('.msg.ok')).toHaveTextContent('Bonifico di 120 € da Luca Prova segnato incassato.');
    expect(document.querySelectorAll('.msg').length).toBe(1);
    expect(document.querySelector('.pagina > .msg')).toBeNull();
  });

  it('un errore di «Segna incassato» sta nella stessa card, e sostituisce il precedente', async () => {
    prepara({ vista: 'periodo', aperti: [bonifico] });
    vi.spyOn(api, 'incassa').mockRejectedValue(new Error('no'));
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: /Segna incassato/ }));
    const allarme = await screen.findByTestId('messaggio');
    expect(allarme.closest('section')).toBe(cardDaIncassare());
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });

  it('se il caricamento fallisce c\'è un solo messaggio', async () => {
    prepara({ vista: 'periodo' });
    vi.spyOn(api, 'incassi').mockRejectedValue(new Error('no'));
    render(Incassi);
    expect(await screen.findByTestId('messaggio')).toHaveTextContent('Non riesco a caricare gli incassi.');
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });
});

describe('Incassi – un solo messaggio in tutta la vista cassa', () => {
  it('l\'errore della cassa di oggi viene tolto da «segnato incassato» in «Da incassare», e viceversa', async () => {
    prepara({ vista: 'cassa', aperti: [bonifico], mockCassaErrore: true });
    vi.spyOn(api, 'incassa').mockResolvedValue(undefined);
    render(Incassi);
    const allarme = await screen.findByText('Non riesco a caricare la cassa.');
    expect(allarme.closest('section')?.getAttribute('aria-label')).toBe('La cassa');
    expect(screen.queryByText('Carico…')).toBeNull();
    expect(document.querySelectorAll('.msg').length).toBe(1);

    await fireEvent.click(await screen.findByRole('button', { name: /Segna incassato/ }));
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    expect(cardDaIncassare().contains(document.querySelector('.msg.ok'))).toBe(true);
    // anche se la cassa ricarica (e fallisce di nuovo) il «fatto» dell'altra card resta: uno solo in pagina
    await waitFor(() => expect(vi.mocked(api.cassa).mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(document.querySelector('.msg.ok')).not.toBeNull();
    expect(screen.queryByText('Non riesco a caricare la cassa.')).toBeNull();
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });
});

describe('Incassi – il messaggio non resta dopo un cambio', () => {
  it('«fatto», poi cambio di vista: nessun messaggio', async () => {
    prepara({ vista: 'periodo', aperti: [bonifico] });
    vi.spyOn(api, 'incassa').mockResolvedValue(undefined);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: /Segna incassato/ }));
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    await fireEvent.change(screen.getByRole('combobox', { name: 'Come mostrare gli incassi' }), { target: { value: 'registro' } });
    await waitFor(() => expect(document.querySelectorAll('.msg').length).toBe(0));
  });

  it('«fatto», poi cambio di giorno nella cassa: nessun messaggio', async () => {
    prepara({ vista: 'cassa', aperti: [bonifico] });
    vi.spyOn(api, 'cassa').mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, 'incassa').mockResolvedValue(undefined);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: /Segna incassato/ }));
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    await fireEvent.click(screen.getByRole('button', { name: 'Giorno precedente' }));
    await waitFor(() => expect(document.querySelectorAll('.msg').length).toBe(0));
  });

  it('chiusure di un giorno passato: la cifra dei contanti resta visibile nella riga vuota', async () => {
    prepara({ vista: 'cassa' });
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Giorno precedente' }));
    const riga = (await screen.findByText('Nessuna chiusura in questo giorno.')).closest('.stato-vuoto') as HTMLElement;
    expect(riga).toHaveTextContent('Contanti del giorno: 0 €');
  });
});

describe('Incassi – riquadri', () => {
  it('senza niente da incassare «Da incassare» non è ambra; con un bonifico sì', async () => {
    prepara({ vista: 'periodo' });
    const { unmount } = render(Incassi);
    await screen.findByText('Nessun pagamento nel periodo.');
    expect(tile('Da incassare')).not.toHaveClass('t-warn');
    unmount();
    cleanup();
    vi.restoreAllMocks();
    prepara({ vista: 'periodo', aperti: [bonifico] });
    render(Incassi);
    await screen.findByText('Luca Prova');
    expect(tile('Da incassare')).toHaveClass('t-warn');
  });

  it('il totale è il riquadro comune scuro (.tile.t-hero) e l\'etichetta del periodo è corta', async () => {
    prepara({ vista: 'periodo' });
    render(Incassi);
    await screen.findByText('Nessun pagamento nel periodo.');
    const primo = document.querySelector('.riep .tile') as HTMLElement;
    expect(primo).toHaveClass('t-hero');
    expect(primo.querySelector('.lbl')?.textContent).toMatch(/^(Il|Dal) \d{2}\/\d{2}( al \d{2}\/\d{2})?$/);
    expect(document.querySelector('.hero-t')).toBeNull();
  });

  it('nel registro «Contanti» è il riquadro scuro', async () => {
    prepara({ vista: 'registro' });
    render(Incassi);
    await screen.findByText('Nessun movimento nel periodo.');
    expect(tile('Contanti')).toHaveClass('t-hero');
  });
});

describe('Incassi – stati vuoti', () => {
  it('«Niente da incassare.» è una riga grigia in una card, senza tratteggio', async () => {
    prepara({ vista: 'periodo' });
    render(Incassi);
    const riga = (await screen.findByText('Niente da incassare.')).closest('.stato-vuoto');
    expect(riga).not.toBeNull();
    expect(riga?.parentElement).toHaveClass('card');
  });

  it('le tabelle vuote usano StatoVuoto (riga di tabella) e il caricamento dice «Carico…»', async () => {
    prepara({ vista: 'periodo' });
    vi.spyOn(api, 'incassi').mockReturnValue(new Promise(() => {}));
    const { unmount } = render(Incassi);
    expect(screen.getByRole('status')).toHaveTextContent('Carico…');
    unmount();
    cleanup();
    vi.restoreAllMocks();
    prepara({ vista: 'periodo' });
    render(Incassi);
    const riga = (await screen.findByText('Nessun pagamento nel periodo.')).closest('tr');
    expect(riga).toHaveClass('stato-vuoto');
  });

  it('le chiusure vuote: «Nessuna chiusura nel periodo.»', async () => {
    prepara({ vista: 'chiusure' });
    render(Incassi);
    expect((await screen.findByText('Nessuna chiusura nel periodo.')).closest('li')).toHaveClass('stato-vuoto');
  });
});

describe('Incassi – la vista «Annullamenti»', () => {
  const preparaAnnulli = (permessi: Permesso[], vista: string | null = 'annullamenti') =>
    prepara({ vista, permessi, mockCassaErrore: true });

  it('c\'è nella tendina solo con il permesso', async () => {
    preparaAnnulli(['PAGAMENTI', 'ANNULLAMENTI_ELENCO'], 'cassa');
    render(Incassi);
    const tendina = (await screen.findByLabelText('Come mostrare gli incassi')) as HTMLSelectElement;
    expect([...tendina.options].map((o) => o.text)).toContain('Annullamenti');
    cleanup();
    preparaAnnulli(['PAGAMENTI'], 'cassa');
    render(Incassi);
    const senza = (await screen.findByLabelText('Come mostrare gli incassi')) as HTMLSelectElement;
    expect([...senza.options].map((o) => o.text)).not.toContain('Annullamenti');
  });

  it('senza permesso una scelta salvata torna alla vista di partenza e non chiede l\'elenco', async () => {
    preparaAnnulli(['PAGAMENTI']);
    const elencoApi = vi.spyOn(api, 'annullamenti');
    render(Incassi);
    expect(await screen.findByLabelText('Come mostrare gli incassi')).toHaveValue('cassa');
    expect(elencoApi).not.toHaveBeenCalled();
  });

  it('i filtri finiscono nella richiesta e nel link del CSV, con lo stesso periodo', async () => {
    preparaAnnulli(['PAGAMENTI', 'CLIENTI', 'ANNULLAMENTI_ELENCO']);
    const chiama = vi.spyOn(api, 'annullamenti').mockResolvedValue(elencoAnnulli([rigaAnnullo()]));
    render(Incassi);
    await screen.findByText('Registrato due volte');
    expect(chiama).toHaveBeenLastCalledWith({ dal: oggi, al: oggi, operatore: '', tipo: '' });
    await fireEvent.change(screen.getByLabelText('Operatore'), { target: { value: 'o2' } });
    await fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'RICEVUTA' } });
    await waitFor(() => expect(chiama).toHaveBeenLastCalledWith({ dal: oggi, al: oggi, operatore: 'o2', tipo: 'RICEVUTA' }));
    const csv = (await screen.findByRole('link', { name: 'Scarica gli annullamenti (.csv)' })) as HTMLAnchorElement;
    expect(csv.getAttribute('href')).toBe(`/api/annullamenti.csv?dal=${oggi}&al=${oggi}&operatore=o2&tipo=RICEVUTA`);
    expect(api.incassi).not.toHaveBeenCalled();
  });

  it('senza «Clienti» la tendina dei tipi ha solo i soldi', async () => {
    preparaAnnulli(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elencoAnnulli([rigaAnnullo()]));
    render(Incassi);
    const tipi = (await screen.findByLabelText('Tipo')) as HTMLSelectElement;
    expect([...tipi.options].map((o) => o.text)).toEqual(['Tutti i tipi', 'Pagamento', 'Addebito', 'Ricevuta']);
  });

  it('la riga ha la catena (si apre) e i contanti restituiti; la persona è un link alla scheda', async () => {
    preparaAnnulli(['PAGAMENTI', 'CLIENTI', 'ANNULLAMENTI_ELENCO']);
    const ric = (id: string, n: string, importo: number) => rigaAnnullo({ id, tipo: 'RICEVUTA', descrizione: `Ricevuta ${n}`, importo, automatico: true, da: null, personaId: null, persona: null });
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elencoAnnulli([rigaAnnullo({ restituito: 45, collegateTesto: 'con 2 ricevute', collegate: [ric('c1', '2026-0041', 30), ric('c2', '2026-0042', 15)] })]));
    render(Incassi);
    expect(await screen.findByText('45,00 € restituiti dalla cassa di oggi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Marta Prova' })).toHaveAttribute('href', '#/clienti/c1');
    expect(screen.queryByText(/2026-0041/)).toBeNull();
    const catena = screen.getByRole('button', { name: 'con 2 ricevute' });
    expect(catena).toHaveAttribute('aria-expanded', 'false');
    await fireEvent.click(catena);
    expect(catena).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Ricevuta 2026-0041 · annullata a catena')).toBeInTheDocument();
    expect(screen.getByText('Ricevuta 2026-0042 · annullata a catena')).toBeInTheDocument();
  });

  it('senza «Clienti» la persona è testo, non un link', async () => {
    preparaAnnulli(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elencoAnnulli([rigaAnnullo()]));
    render(Incassi);
    expect(await screen.findByText('Marta Prova')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Marta Prova' })).toBeNull();
  });

  it('il testo del motivo si legge solo con «Altro»; un annullo automatico senza autore dice «In automatico»', async () => {
    preparaAnnulli(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elencoAnnulli([
      rigaAnnullo({ id: 'a', motivoVoce: 'Persona sbagliata' }),
      rigaAnnullo({ id: 'b', motivoVoce: 'Altro', motivoTesto: 'rifatto sul turno del giovedì' }),
      rigaAnnullo({ id: 'c', tipo: 'RICEVUTA', descrizione: 'Ricevuta 2026-0050', da: null, automatico: true }),
    ]));
    render(Incassi);
    expect(await screen.findByText('Persona sbagliata')).toBeInTheDocument();
    expect(screen.getByText('Altro: rifatto sul turno del giovedì')).toBeInTheDocument();
    expect(screen.getByText('In automatico')).toBeInTheDocument();
    expect(screen.getByText('3 annullamenti')).toBeInTheDocument();
  });

  it('sotto i 1024 px le righe sono schede, con la stessa catena', async () => {
    schermo.larga = false;
    preparaAnnulli(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elencoAnnulli([rigaAnnullo({ collegateTesto: 'con 1 ricevuta', collegate: [rigaAnnullo({ id: 'c1', tipo: 'RICEVUTA', descrizione: 'Ricevuta 2026-0041', importo: 45 })] })]));
    render(Incassi);
    await screen.findByText('Registrato due volte');
    expect(document.querySelector('table')).toBeNull();
    expect(document.querySelectorAll('.scheda').length).toBe(1);
    await fireEvent.click(screen.getByRole('button', { name: 'con 1 ricevuta' }));
    expect(screen.getByText('Ricevuta 2026-0041 · annullata a catena')).toBeInTheDocument();
  });

  it('vuoto: «Nessun annullamento nel periodo.» e CSV spento; caricamento: «Carico…»', async () => {
    preparaAnnulli(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elencoAnnulli([]));
    render(Incassi);
    expect(screen.getByText('Carico…')).toBeInTheDocument();
    expect(await screen.findByText('Nessun annullamento nel periodo.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scarica gli annullamenti (.csv)' })).toBeDisabled();
  });

  it('il 400 del periodo sta dentro la card, su due righe', async () => {
    preparaAnnulli(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockRejectedValue(new ErroreApi(400, 'Al massimo un anno alla volta.\nAccorcia il periodo.'));
    render(Incassi);
    const allarme = await screen.findByTestId('messaggio');
    expect(allarme.closest('.card')).not.toBeNull();
    expect(allarme.querySelectorAll('.riga-b').length).toBe(2);
    expect(allarme).toHaveTextContent('Al massimo un anno alla volta.');
    expect(allarme).toHaveTextContent('Accorcia il periodo.');
  });
});

describe('Incassi – contanti restituiti e pillola grigia', () => {
  it('Incassi del giorno: il pagamento annullato con restituzione resta, con la pillola, e l\'uscita si legge per intero', async () => {
    prepara({ vista: 'cassa', mockCassaErrore: true });
    const m = { id: 'mu1', metodoId: 'm1', metodo: 'Contanti', importo: 45, daIncassare: false, contanti: true, incassatoIl: null, riferimento: null };
    vi.spyOn(api, 'incassi').mockResolvedValue({
      da: oggi, a: oggi, totale: 45, perMetodo: [{ metodoId: 'm1', metodo: 'Contanti', importo: 45, daIncassare: 0, uscite: 45 }],
      pagamenti: [{ id: 'p1', data: oggi, importo: 45, paganteId: 'c1', pagante: 'Marta Prova', metodi: [m], voci: [], note: null, registratoDa: null, registratoIl: new Date().toISOString(), annullatoIl: new Date().toISOString(), motivoAnnullamento: null, annullatoDopo: true }],
      uscite: [{ id: 'u1', data: oggi, personaId: 'c1', persona: 'Marta Prova', metodoId: 'm1', metodo: 'Contanti', contanti: true, importo: 45, descrizione: 'Contanti restituiti · pagamento del 12/11 annullato', registratoDa: null, registratoIl: new Date().toISOString(), pagamentoId: 'p1' }],
    });
    render(Incassi);
    const pillola = await screen.findByText('annullato dopo la chiusura');
    expect(pillola).toHaveClass('pill');
    expect(pillola.closest('li')).not.toHaveClass('annullato');
    expect(screen.getByText('Contanti restituiti · pagamento del 12/11 annullato')).toBeInTheDocument();
    expect(screen.getByText('1 pagamento · 45 € restituiti')).toBeInTheDocument();
  });

  it('chiusura passata: il pagamento annullato dopo resta nei contanti della sessione, con la pillola', async () => {
    sessione.utente = utente(['PAGAMENTI']);
    const ch = chiusura('s1', 'Paolo Neri', 0);
    const voce = { id: 'v1', tipo: 'ENTRATA' as const, istante: '2026-11-12T10:30:00Z', metodo: 'Contanti', importo: 45, chi: 'Marta Prova', descrizione: 'Abbonamento', operatore: null, aCassaChiusa: false, annullatoDopo: true, pagamentoId: null };
    vi.spyOn(api, 'chiusuraCassa').mockResolvedValue({ ...ch, contanti: [voce, { ...voce, id: 'v2', annullatoDopo: false, chi: 'Chiara Bruno' }] });
    render(ChiusuraRiga, { chiusura: ch });
    await fireEvent.click(screen.getByRole('button', { expanded: false }));
    const pillola = await screen.findByText('annullato dopo la chiusura');
    expect(pillola).toHaveClass('pill');
    expect(screen.getByText('Contanti della sessione')).toBeInTheDocument();
    expect(document.querySelectorAll('.voci-cassa li').length).toBe(2);
    expect(document.querySelectorAll('.voci-cassa .pill').length).toBe(1);
  });

  it('un\'uscita annullata dopo la chiusura dice «annullata» al femminile', async () => {
    const voce = { id: 'v1', tipo: 'USCITA' as const, istante: '2026-11-12T10:30:00Z', metodo: 'Contanti', importo: 5, chi: 'Luca Prova', descrizione: 'Spesa', operatore: null, aCassaChiusa: false, annullatoDopo: true, pagamentoId: null };
    const { default: VociContanti } = await import('../components/cassa/VociContanti.svelte');
    render(VociContanti, { voci: [voce] });
    expect(screen.getByText('annullata dopo la chiusura')).toHaveClass('pill');
  });
});

describe('Incassi – file nella barra, spenti se non c\'è niente', () => {
  let file: { nome: string | null; byte: Uint8Array }[];
  const testo = (f: { byte: Uint8Array }) => new TextDecoder().decode(f.byte.slice(3));

  beforeEach(() => {
    ambiente.societa = 'Leone XIII Sport';
    file = [];
    const blob: Blob[] = [];
    Object.assign(URL, { createObjectURL: (b: Blob) => (blob.push(b), `blob:${blob.length - 1}`), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      const i = Number(this.getAttribute('href')?.replace('blob:', ''));
      void blob[i]?.arrayBuffer().then((a) => file.push({ nome: this.getAttribute('download'), byte: new Uint8Array(a) }));
    });
  });

  it.each(['cassa', 'periodo', 'registro'])('vista «%s» senza pagamenti: «Scarica i pagamenti (.csv)» c\'è, spento', async (vista) => {
    prepara({ vista, mockCassaErrore: true });
    render(Incassi);
    expect(await pulsanteCsv('Scarica i pagamenti (.csv)')).toBeDisabled();
  });

  it('chiusure senza chiusure: «Scarica le chiusure (.csv)» c\'è, spento', async () => {
    prepara({ vista: 'chiusure', mockCassaErrore: true });
    render(Incassi);
    expect(await pulsanteCsv('Scarica le chiusure (.csv)')).toBeDisabled();
  });

  it.each(['cassa', 'periodo', 'registro'])('vista «%s»: si scarica «leone-incassi-<giorno>.csv» con BOM, «;» e virgola decimale', async (vista) => {
    prepara({ vista, dati: tre, mockCassaErrore: true });
    render(Incassi);
    const b = await pulsanteCsv('Scarica i pagamenti (.csv)');
    await waitFor(() => expect(b).toBeEnabled());
    await fireEvent.click(b);
    await waitFor(() => expect(file).toHaveLength(1));
    expect(file[0].nome).toBe(`leone-incassi-${oggi}.csv`);
    expect([...file[0].byte.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const righe = testo(file[0]).split('\r\n');
    expect(righe[0]).toBe('"Data";"Importo";"Chi paga";"Metodi";"Per";"Note";"Annullato"');
    expect(righe[1]).toBe(`"${oggi}";"30,00";"Chiara Neri";"Contanti 30,00";"Chiara Neri · Abbonamento";"";""`);
    expect(righe).toHaveLength(5); // intestazione, 3 pagamenti e la restituzione (importo negativo)
    expect(righe[4]).toContain('"-5,00"');
  });

  it('le chiusure: «leone-incassi-chiusure-<giorno>.csv»', async () => {
    prepara({ vista: 'chiusure', chiusure: [chiusura('s1', 'Paolo Neri', 0)], mockCassaErrore: true });
    render(Incassi);
    const b = await pulsanteCsv('Scarica le chiusure (.csv)');
    await waitFor(() => expect(b).toBeEnabled());
    await fireEvent.click(b);
    await waitFor(() => expect(file).toHaveLength(1));
    expect(file[0].nome).toBe(`leone-incassi-chiusure-${oggi}.csv`);
    const righe = testo(file[0]).split('\r\n');
    expect(righe).toHaveLength(2);
    expect(righe[0].startsWith('"Chiusa il";"Cassa";"Chiusa da"')).toBe(true);
    expect(righe[1]).toContain('"Segreteria";"Paolo Neri";"0,00"');
  });

  it('senza nome della società il prefisso è «gestionale»', async () => {
    ambiente.societa = '';
    prepara({ vista: 'registro', dati: tre, mockCassaErrore: true });
    render(Incassi);
    const b = await pulsanteCsv('Scarica i pagamenti (.csv)');
    await waitFor(() => expect(b).toBeEnabled());
    await fireEvent.click(b);
    await waitFor(() => expect(file).toHaveLength(1));
    expect(file[0].nome).toBe(`gestionale-incassi-${oggi}.csv`);
  });
});

describe('Incassi – i pagamenti del periodo si ordinano', () => {
  it('di partenza i più recenti per primi; le intestazioni ordinano e invertono, con aria-sort', async () => {
    prepara({ vista: 'periodo', dati: tre, mockCassaErrore: true });
    render(Incassi);
    await screen.findByText('Chiara Neri');
    expect(nomiTabella()).toEqual(['Chiara Neri', 'Bruno Verdi', 'Anna Bianchi']);
    const th = (n: string) => screen.getAllByRole('columnheader').find((h) => h.textContent?.trim() === n)!;
    expect(th('Data')).toHaveAttribute('aria-sort', 'descending');
    expect(th('Chi paga')).toHaveAttribute('aria-sort', 'none');
    const u = userEvent.setup();
    await u.click(within(th('Chi paga')).getByRole('button'));
    expect(nomiTabella()).toEqual(['Anna Bianchi', 'Bruno Verdi', 'Chiara Neri']);
    await u.click(within(th('Chi paga')).getByRole('button'));
    expect(nomiTabella()).toEqual(['Chiara Neri', 'Bruno Verdi', 'Anna Bianchi']);
    await u.click(within(th('Importo')).getByRole('button'));
    expect(nomiTabella()).toEqual(['Bruno Verdi', 'Chiara Neri', 'Anna Bianchi']); // l'importo parte dal più grande
    await u.click(within(th('Metodo')).getByRole('button'));
    expect(nomiTabella()[0]).toBe('Chiara Neri'); // «Contanti» prima di «POS»; a parità resta l'ordine di prima
    expect(localStorage.getItem('leone:a1:ordine.incassi.pagamenti')).toBe('metodo:su');
  });

  it('sotto i 768 px sono schede e l\'ordine si sceglie dal menu «Ordina per» nella barra', async () => {
    schermo.larga = false;
    prepara({ vista: 'periodo', dati: tre, mockCassaErrore: true });
    render(Incassi);
    await screen.findByText('Chiara Neri');
    expect(screen.queryByRole('table')).toBeNull();
    const schede = within(screen.getByRole('list', { name: 'Pagamenti del periodo' })).getAllByRole('listitem');
    expect(schede).toHaveLength(3);
    expect(schede[0].querySelector('.nome-s')).toHaveTextContent('Chiara Neri');
    expect(within(schede[0]).getByText('Importo')).toBeInTheDocument();
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: 'Ordina per: Data, dal più recente' }));
    await u.click(screen.getByRole('menuitemradio', { name: 'Importo' }));
    await waitFor(() => expect([...document.querySelectorAll('.nome-s')].map((e) => e.textContent?.trim())).toEqual(['Bruno Verdi', 'Chiara Neri', 'Anna Bianchi']));
  });

  it('un pagamento annullato è attenuato e ha il tag «annullato»', async () => {
    const annullato = { ...pagamento('p9', 'Dario Gialli', 20, '09:00'), annullatoIl: `${oggi}T09:30:00Z` };
    prepara({ vista: 'periodo', dati: { ...tre, pagamenti: [...tre.pagamenti, annullato as never] }, mockCassaErrore: true });
    render(Incassi);
    const riga = (await screen.findByText('Dario Gialli')).closest('tbody')!;
    expect(riga).toHaveClass('attenuata');
    expect(within(riga).getByText('Annullato')).toHaveClass('tag', 't-neutro');
  });

  it('la vista cassa e il registro mostrano le righe annullate come la tabella: opacità 0,6 e tag «Annullato»', async () => {
    const annullato = { ...pagamento('p9', 'Dario Gialli', 20, '09:00'), annullatoIl: `${oggi}T09:30:00Z` };
    const dati = { ...tre, pagamenti: [...tre.pagamenti, annullato as never] };
    prepara({ vista: 'cassa', dati, mockCassaErrore: true });
    render(Incassi);
    const li = (await screen.findByText('Dario Gialli')).closest('li')!;
    expect(li).toHaveClass('annullato');
    expect(within(li).getByText('Annullato')).toHaveClass('tag', 't-neutro');
    expect(li.textContent).not.toMatch(/annullato:/);
    cleanup();
    prepara({ vista: 'registro', dati, mockCassaErrore: true });
    render(Incassi);
    const riga = (await screen.findByText('Dario Gialli')).closest('tbody')!;
    expect(riga).toHaveClass('attenuata');
    expect(within(riga).getByText('Annullato')).toHaveClass('tag', 't-neutro');
  });
});

describe('Incassi – il registro di cassa non si ordina', () => {
  it('niente intestazioni da toccare, niente menu «Ordina per» sul telefono; in tabella entrata e uscita sono colonne', async () => {
    prepara({ vista: 'registro', dati: tre, mockCassaErrore: true });
    render(Incassi);
    await screen.findByText('Cauzione restituita', { exact: false });
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent?.trim())).toEqual(['Ora', 'Cosa', 'Metodo', 'Entrata', 'Uscita', 'Contanti']);
    expect(document.querySelector('th[aria-sort]')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Ordina per/ })).toBeNull();
    cleanup();
    schermo.larga = false;
    prepara({ vista: 'registro', dati: tre, mockCassaErrore: true });
    render(Incassi);
    await screen.findByText('Cauzione restituita', { exact: false });
    expect(screen.queryByRole('button', { name: /^Ordina per/ })).toBeNull();
  });

  it('sotto i 768 px le righe sono schede con un solo «Importo» e i contanti progressivi dove ci sono', async () => {
    schermo.larga = false;
    prepara({ vista: 'registro', dati: tre, mockCassaErrore: true });
    render(Incassi);
    await screen.findByText('Cauzione restituita', { exact: false });
    const schede = within(screen.getByRole('list', { name: 'Registro di cassa' })).getAllByRole('listitem');
    expect(schede).toHaveLength(4);
    for (const s of schede) {
      expect(within(s).getByText('Importo')).toBeInTheDocument();
      expect(within(s).queryByText('Entrata')).toBeNull();
      expect(within(s).queryByText('Uscita')).toBeNull();
    }
    const conSoloCard = schede.filter((s) => within(s).queryByText('Contanti', { selector: '.lbl' }));
    expect(conSoloCard.length).toBeGreaterThan(0);
    // il POS non tocca i contanti: la sua scheda non ha l'etichetta «Contanti»
    const pos = schede.find((s) => s.textContent?.includes('Bruno Verdi'))!;
    expect(within(pos).queryByText('Contanti', { selector: '.lbl' })).toBeNull();
  });
});

describe('Incassi – «Chi ha chiuso»', () => {
  const chiusure = [chiusura('s1', 'Paolo Neri', 1), chiusura('s2', 'Anna Bianchi', -2), chiusura('s3', 'Paolo Neri', 0)];
  const persone = () => [...document.querySelectorAll('table[aria-label="Chi ha chiuso"] tbody tr td:first-child')].map((e) => e.textContent?.trim());

  it('è una tabella ordinabile: parte da chi ha più chiusure e le intestazioni ordinano', async () => {
    prepara({ vista: 'chiusure', chiusure, mockCassaErrore: true });
    render(Incassi);
    const tab = await screen.findByRole('table', { name: 'Chi ha chiuso' });
    expect(persone()).toEqual(['Paolo Neri', 'Anna Bianchi']);
    const th = (n: string) => within(tab).getAllByRole('columnheader').find((h) => h.textContent?.trim() === n)!;
    expect(th('Chiusure')).toHaveAttribute('aria-sort', 'descending');
    const u = userEvent.setup();
    await u.click(within(th('Persona')).getByRole('button'));
    expect(persone()).toEqual(['Anna Bianchi', 'Paolo Neri']);
    await u.click(within(th('Differenze')).getByRole('button'));
    expect(persone()).toEqual(['Anna Bianchi', 'Paolo Neri']); // −2,00 € poi +1,00 €
    await u.click(within(th('Differenze')).getByRole('button'));
    expect(persone()).toEqual(['Paolo Neri', 'Anna Bianchi']);
  });

  it('sotto i 768 px resta una tabella (niente schede) e non ha il menu «Ordina per»', async () => {
    schermo.larga = false;
    prepara({ vista: 'chiusure', chiusure, mockCassaErrore: true });
    render(Incassi);
    expect(await screen.findByRole('table', { name: 'Chi ha chiuso' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Ordina per/ })).toBeNull();
  });
});

describe('Incassi – gli annullamenti si ordinano', () => {
  const r = (id: string, quando: string, persona: string, importo: number | null): RigaAnnullamento => ({
    id, quando: `${oggi}T${quando}:00Z`, tipo: 'PAGAMENTO', descrizione: `Pagamento ${id}`, importo, personaId: null, persona, daId: null, da: 'Giulia Verdi', motivoVoce: 'Registrato due volte', motivoTesto: null,
    automatico: false, restituito: null, collegateTesto: null, collegate: [],
  });
  const elenco: ElencoAnnullamenti = {
    dal: oggi, al: oggi, operatori: [{ id: 'o1', nome: 'Giulia Verdi' }],
    righe: [r('a', '12:00', 'Zoe Gialli', 30), r('b', '11:00', 'Anna Bianchi', null), r('c', '10:00', 'Marta Neri', 5)],
  };
  const cose = () => [...document.querySelectorAll('table tbody .cosa-t')].map((e) => e.textContent?.trim());

  it('le intestazioni ordinano; le righe senza importo vanno in fondo anche scendendo; il motivo non si ordina', async () => {
    prepara({ vista: 'annullamenti', permessi: ['PAGAMENTI', 'ANNULLAMENTI_ELENCO'], mockCassaErrore: true });
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elenco);
    render(Incassi);
    await screen.findByText('Pagamento a');
    expect(cose()).toEqual(['Pagamento a', 'Pagamento b', 'Pagamento c']);
    const th = (n: string) => screen.getAllByRole('columnheader').find((h) => h.textContent?.trim() === n)!;
    expect(th('Quando')).toHaveAttribute('aria-sort', 'descending');
    expect(th('Motivo')).not.toHaveAttribute('aria-sort');
    const u = userEvent.setup();
    await u.click(within(th('Importo')).getByRole('button')); // dal più grande
    expect(cose()).toEqual(['Pagamento a', 'Pagamento c', 'Pagamento b']);
    await u.click(within(th('Importo')).getByRole('button'));
    expect(cose()).toEqual(['Pagamento c', 'Pagamento a', 'Pagamento b']);
    await u.click(within(th('Persona')).getByRole('button'));
    expect(cose()).toEqual(['Pagamento b', 'Pagamento c', 'Pagamento a']);
  });

  it('sotto i 768 px: schede e menu «Ordina per» nella barra; il CSV resta nella barra', async () => {
    schermo.larga = false;
    prepara({ vista: 'annullamenti', permessi: ['PAGAMENTI', 'ANNULLAMENTI_ELENCO'], mockCassaErrore: true });
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elenco);
    render(Incassi);
    await screen.findByText('Pagamento a');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getAllByRole('listitem').filter((li) => li.classList.contains('scheda'))).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Ordina per: Quando, dal più recente' }).closest('header')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Scarica gli annullamenti (.csv)' }).closest('header')).not.toBeNull();
  });
});

describe('Incassi – pagante cliccabile e ricerca pagamenti del periodo', () => {
  it('il nome del pagante è un link alla scheda cliente e la ricerca filtra per nome o riferimento/ricevuta', async () => {
    const datiConRic = {
      ...tre,
      pagamenti: [
        { ...pagamento('p3', 'Chiara Neri', 30, '12:00'), note: 'Ricevuta 2026/27-0042' },
        pagamento('p2', 'Bruno Verdi', 50, '11:00', 'POS'),
        pagamento('p1', 'Anna Bianchi', 10, '10:00'),
      ],
    } as unknown as DatiIncassi;
    prepara({ vista: 'periodo', dati: datiConRic, mockCassaErrore: true });
    render(Incassi);
    const link = await screen.findByRole('link', { name: 'Chiara Neri' });
    expect(link).toHaveAttribute('href', '#/clienti/cp3');
    expect(link).toHaveClass('link-cliente');

    const campo = screen.getByRole('searchbox', { name: 'Cerca pagante o ricevuta' });
    await fireEvent.input(campo, { target: { value: 'Verdi' } });
    expect(nomiTabella()).toEqual(['Bruno Verdi']);

    await fireEvent.input(campo, { target: { value: '0042' } });
    expect(nomiTabella()).toEqual(['Chiara Neri']);

    await fireEvent.input(campo, { target: { value: 'nessuno-xyz' } });
    expect(await screen.findByText('Nessun pagamento trovato.')).toBeInTheDocument();
  });
});
