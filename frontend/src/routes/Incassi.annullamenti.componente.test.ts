import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Incassi as DatiIncassi, type Me, type Permesso, type SessioneCassa } from '../lib/api';
import type { ElencoAnnullamenti, RigaAnnullamento } from '../lib/annullamenti';
import ChiusuraRiga from '../components/cassa/ChiusuraRiga.svelte';
import { iso } from '../lib/date';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Incassi from './Incassi.svelte';

// Orologio fermo a metà giornata: «oggi» dei dati di prova coincide con «oggi» a Roma anche tra le 23 e le 24 UTC
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-18T11:00:00Z'));

/** Incassi › Annullamenti: la vista col permesso, i filtri, la riga con catena e restituzione, il vuoto, il 400, la pillola grigia. Dati inventati. */
const oggi = iso(new Date());
const utente = (permessi: Permesso[]): Me => ({ accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi, admin: false, deveCambiarePassword: false });
const nessuno: DatiIncassi = { da: oggi, a: oggi, totale: 0, perMetodo: [], pagamenti: [], uscite: [] };

const riga = (extra: Partial<RigaAnnullamento> = {}): RigaAnnullamento => ({
  id: 'r1', quando: new Date().toISOString(), tipo: 'PAGAMENTO', descrizione: 'Pagamento del 12/11 · Contanti', importo: 45, personaId: 'c1', persona: 'Marta Prova', daId: 'o1', da: 'Giulia Verdi',
  motivoVoce: 'Registrato due volte', motivoTesto: null, automatico: false, restituito: null, collegateTesto: null, collegate: [], ...extra,
});
const elenco = (righe: RigaAnnullamento[]): ElencoAnnullamenti => ({ dal: oggi, al: oggi, righe, operatori: [{ id: 'o1', nome: 'Giulia Verdi' }, { id: 'o2', nome: 'Paolo Neri' }] });

function prepara(permessi: Permesso[], vista: string | null = 'annullamenti') {
  sessione.utente = utente(permessi);
  sessione.pronto = true;
  if (vista) localStorage.setItem('leone:a1:incassi.vista', vista);
  vi.spyOn(api, 'incassi').mockResolvedValue(nessuno);
  vi.spyOn(api, 'daIncassare').mockResolvedValue([]);
  vi.spyOn(api, 'chiusureCassa').mockResolvedValue([]);
  vi.spyOn(api, 'avvisiCassa').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'cassa').mockRejectedValue(new Error('no'));
}

beforeEach(() => { schermo.larga = true; });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('la vista «Annullamenti»', () => {
  it('c\'è nella tendina solo con il permesso', async () => {
    prepara(['PAGAMENTI', 'ANNULLAMENTI_ELENCO'], 'cassa');
    render(Incassi);
    const tendina = (await screen.findByLabelText('Come mostrare gli incassi')) as HTMLSelectElement;
    expect([...tendina.options].map((o) => o.text)).toContain('Annullamenti');
    cleanup();
    prepara(['PAGAMENTI'], 'cassa');
    render(Incassi);
    const senza = (await screen.findByLabelText('Come mostrare gli incassi')) as HTMLSelectElement;
    expect([...senza.options].map((o) => o.text)).not.toContain('Annullamenti');
  });

  it('senza permesso una scelta salvata torna alla vista di partenza e non chiede l\'elenco', async () => {
    prepara(['PAGAMENTI']);
    const elencoApi = vi.spyOn(api, 'annullamenti');
    render(Incassi);
    expect(await screen.findByLabelText('Come mostrare gli incassi')).toHaveValue('cassa');
    expect(elencoApi).not.toHaveBeenCalled();
  });

  it('i filtri finiscono nella richiesta e nel link del CSV, con lo stesso periodo', async () => {
    prepara(['PAGAMENTI', 'CLIENTI', 'ANNULLAMENTI_ELENCO']);
    const chiama = vi.spyOn(api, 'annullamenti').mockResolvedValue(elenco([riga()]));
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
    prepara(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elenco([riga()]));
    render(Incassi);
    const tipi = (await screen.findByLabelText('Tipo')) as HTMLSelectElement;
    expect([...tipi.options].map((o) => o.text)).toEqual(['Tutti i tipi', 'Pagamento', 'Addebito', 'Ricevuta']);
  });

  it('la riga ha la catena (si apre) e i contanti restituiti; la persona è un link alla scheda', async () => {
    prepara(['PAGAMENTI', 'CLIENTI', 'ANNULLAMENTI_ELENCO']);
    const ric = (id: string, n: string, importo: number) => riga({ id, tipo: 'RICEVUTA', descrizione: `Ricevuta ${n}`, importo, automatico: true, da: null, personaId: null, persona: null });
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elenco([riga({ restituito: 45, collegateTesto: 'con 2 ricevute', collegate: [ric('c1', '2026-0041', 30), ric('c2', '2026-0042', 15)] })]));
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
    prepara(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elenco([riga()]));
    render(Incassi);
    expect(await screen.findByText('Marta Prova')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Marta Prova' })).toBeNull();
  });

  it('il testo del motivo si legge solo con «Altro»; un annullo automatico senza autore dice «In automatico»', async () => {
    prepara(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elenco([
      riga({ id: 'a', motivoVoce: 'Persona sbagliata' }),
      riga({ id: 'b', motivoVoce: 'Altro', motivoTesto: 'rifatto sul turno del giovedì' }),
      riga({ id: 'c', tipo: 'RICEVUTA', descrizione: 'Ricevuta 2026-0050', da: null, automatico: true }),
    ]));
    render(Incassi);
    expect(await screen.findByText('Persona sbagliata')).toBeInTheDocument();
    expect(screen.getByText('Altro: rifatto sul turno del giovedì')).toBeInTheDocument();
    expect(screen.getByText('In automatico')).toBeInTheDocument();
    expect(screen.getByText('3 annullamenti')).toBeInTheDocument();
  });

  it('sotto i 1024 px le righe sono schede, con la stessa catena', async () => {
    schermo.larga = false;
    prepara(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elenco([riga({ collegateTesto: 'con 1 ricevuta', collegate: [riga({ id: 'c1', tipo: 'RICEVUTA', descrizione: 'Ricevuta 2026-0041', importo: 45 })] })]));
    render(Incassi);
    await screen.findByText('Registrato due volte');
    expect(document.querySelector('table')).toBeNull();
    expect(document.querySelectorAll('.scheda').length).toBe(1);
    await fireEvent.click(screen.getByRole('button', { name: 'con 1 ricevuta' }));
    expect(screen.getByText('Ricevuta 2026-0041 · annullata a catena')).toBeInTheDocument();
  });

  it('vuoto: «Nessun annullamento nel periodo.» e CSV spento; caricamento: «Carico…»', async () => {
    prepara(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elenco([]));
    render(Incassi);
    expect(screen.getByText('Carico…')).toBeInTheDocument();
    expect(await screen.findByText('Nessun annullamento nel periodo.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scarica gli annullamenti (.csv)' })).toBeDisabled();
  });

  it('il 400 del periodo sta dentro la card, su due righe', async () => {
    prepara(['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockRejectedValue(new ErroreApi(400, 'Al massimo un anno alla volta.\nAccorcia il periodo.'));
    render(Incassi);
    const allarme = await screen.findByTestId('messaggio');
    expect(allarme.closest('.card')).not.toBeNull();
    expect(allarme.querySelectorAll('.riga-b').length).toBe(2);
    expect(allarme).toHaveTextContent('Al massimo un anno alla volta.');
    expect(allarme).toHaveTextContent('Accorcia il periodo.');
  });
});

describe('contanti restituiti e pillola grigia', () => {
  it('Incassi del giorno: il pagamento annullato con restituzione resta, con la pillola, e l\'uscita si legge per intero', async () => {
    prepara(['PAGAMENTI'], 'cassa');
    const metodo = { id: 'mu1', metodoId: 'm1', metodo: 'Contanti', importo: 45, daIncassare: false, contanti: true, incassatoIl: null, riferimento: null };
    vi.spyOn(api, 'incassi').mockResolvedValue({
      da: oggi, a: oggi, totale: 45, perMetodo: [{ metodoId: 'm1', metodo: 'Contanti', importo: 45, daIncassare: 0, uscite: 45 }],
      pagamenti: [{ id: 'p1', data: oggi, importo: 45, paganteId: 'c1', pagante: 'Marta Prova', metodi: [metodo], voci: [], note: null, registratoDa: null, registratoIl: new Date().toISOString(), annullatoIl: new Date().toISOString(), motivoAnnullamento: null, annullatoDopo: true }],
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
    const conti = { fondo: 0, entrati: 45, usciti: 0, versamenti: 0, spese: 0, aggiunte: 0, attesi: 45, perMetodo: [], pagamenti: 1, quanteEntrate: 1, quanteUscite: 0 };
    const chiusura = { id: 's1', cassaId: 'k1', cassa: 'Segreteria', dal: '2026-11-12T08:00:00Z', apertaIl: null, apertaDa: null, esplicita: false, fondo: 0, fondoAtteso: null, chiusaIl: '2026-11-12T19:30:00Z', chiusaDa: 'Paolo Neri', attesi: 45, contati: 45, differenza: 0,
      lasciato: 0, versato: 45, note: null, conti, contanti: null, movimenti: null, nascosti: false, primoConteggio: null, riscontri: null, daControllare: false, controllataIl: null, controllataDa: null, notaControllo: null, perCassaforte: 45, inBanca: false } as unknown as SessioneCassa;
    const voce = { id: 'v1', tipo: 'ENTRATA' as const, istante: '2026-11-12T10:30:00Z', metodo: 'Contanti', importo: 45, chi: 'Marta Prova', descrizione: 'Abbonamento', operatore: null, aCassaChiusa: false, annullatoDopo: true, pagamentoId: null };
    vi.spyOn(api, 'chiusuraCassa').mockResolvedValue({ ...chiusura, contanti: [voce, { ...voce, id: 'v2', annullatoDopo: false, chi: 'Chiara Bruno' }] });
    render(ChiusuraRiga, { chiusura });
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
