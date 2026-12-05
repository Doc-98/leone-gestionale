import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type DaIncassare, type Incassi as DatiIncassi, type Me, type PaginaCassa, type Permesso, type SessioneCassa } from '../lib/api';
import { iso } from '../lib/date';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import { euro } from '../lib/numeri';
import Incassi from './Incassi.svelte';

/**
 * Incassi, cassa e registro (blocco 7 · Accessi · lotto 6): i moduli della cassa nel foglio con il «fatto» nella card,
 * un solo pulsante scuro per vista, «Segna incassato», importi delle uscite col «−» senza colore, pillole globali.
 * Dati inventati; nessuna chiamata di scrittura va al server (tutto è finto).
 */
const oggi = iso(new Date());
const utente = (permessi: Permesso[]): Me => ({ accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi, admin: false, deveCambiarePassword: false });
const nessuno: DatiIncassi = { da: oggi, a: oggi, totale: 0, perMetodo: [], pagamenti: [], uscite: [] };
const bonifico = (id: string, giorni: number): DaIncassare => ({
  id, pagamentoId: 'pg' + id, data: iso(new Date(Date.now() - giorni * 86_400_000)), paganteId: 'c' + id, pagante: 'Luca Prova', metodo: 'Bonifico', importo: 120, riferimento: null, per: ['Abbonamento'],
});

const conti = { fondo: 0, entrati: 45, usciti: 0, versamenti: 0, spese: 0, aggiunte: 0, attesi: 45, perMetodo: [], pagamenti: 1, quanteEntrate: 1, quanteUscite: 0 };
const sessioneCassa = (extra: Partial<SessioneCassa> = {}): SessioneCassa => ({
  id: null, cassaId: 'k1', cassa: 'Segreteria', dal: '2026-11-12T08:00:00Z', apertaIl: null, apertaDa: null, esplicita: false, fondo: 0, fondoAtteso: null, chiusaIl: null, chiusaDa: null,
  attesi: 45, contati: null, differenza: null, lasciato: null, versato: null, note: null, conti, contanti: [], movimenti: [], nascosti: false, primoConteggio: null, riscontri: null,
  daControllare: false, controllataIl: null, controllataDa: null, notaControllo: null, perCassaforte: null, inBanca: false, ...extra,
});
const ultima = sessioneCassa({ id: 's1', chiusaIl: '2026-11-12T17:37:00Z', chiusaDa: 'Paolo Neri', contati: 45, differenza: 0, lasciato: 0, versato: 45, perCassaforte: 45 });
const paginaCassa = (): PaginaCassa => ({
  impostazioni: { casse: 'UNICA', fondo: 'FISSO', importoFondo: 0, chiusura: 'GIORNATA', cieca: false, tolleranza: 0.5, controllo: 'OLTRE', spese: true, banca: true, oreAvviso: 0 },
  casse: [{ id: 'k1', nome: 'Segreteria', attiva: true, principale: true, ordine: 0 }],
  stati: [{ cassa: { id: 'k1', nome: 'Segreteria', attiva: true, principale: true, ordine: 0 }, aperta: false, apertaDaTroppo: false, corrente: sessioneCassa(), ultimaChiusa: ultima, fondoProposto: 0 }],
  daRiscontrare: [],
  avvisi: { daControllare: 0, aperteDaTroppo: [], inCassaforte: 45 },
});

function prepara(vista: string, permessi: Permesso[] = ['PAGAMENTI', 'PAGAMENTI_ANNULLA'], aperti: DaIncassare[] = [], dati: DatiIncassi = nessuno) {
  sessione.utente = utente(permessi);
  sessione.pronto = true;
  localStorage.setItem('leone:a1:incassi.vista', vista);
  vi.spyOn(api, 'incassi').mockResolvedValue(dati);
  vi.spyOn(api, 'daIncassare').mockResolvedValue(aperti);
  vi.spyOn(api, 'chiusureCassa').mockResolvedValue([]);
  vi.spyOn(api, 'avvisiCassa').mockResolvedValue({ daControllare: 0, aperteDaTroppo: [], inCassaforte: 45 });
  vi.spyOn(api, 'cassa').mockResolvedValue(paginaCassa());
  vi.spyOn(api, 'cassaforte').mockResolvedValue({ totale: 45, chiusure: [ultima], versamenti: [] });
}

beforeEach(() => { schermo.larga = true; });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

/** `euro()` usa lo spazio che non va a capo: il testo di un elemento si legge con spazi normali */
const eu = (n: number) => euro(n).replace(/\s/g, ' ');
const esc = () => fireEvent.keyDown(window, { key: 'Escape' });
const cardCassa = () => document.querySelector('section[aria-label="La cassa"]') as HTMLElement;
const sospesa = () => {
  let ok!: () => void;
  const p = new Promise<void>((s) => { ok = s; });
  return { p, ok };
};

describe('Cassa di oggi: i moduli si aprono nel foglio', () => {
  it('«Registra un movimento…» è un pulsante secondario che apre il foglio; Esc lo chiude e niente si registra', async () => {
    prepara('cassa');
    const movimento = vi.spyOn(api, 'movimentoCassa');
    render(Incassi);
    const apri = await screen.findByRole('button', { name: 'Registra un movimento…' });
    expect(apri).toHaveClass('btn-secondary', 'btn-sm');
    expect(apri.querySelector('svg')).not.toBeNull();
    await fireEvent.click(apri);
    expect(screen.getByRole('dialog', { name: 'Registra un movimento' })).toBeInTheDocument();
    expect(cardCassa().querySelector('form.nuovo-mov')).toBeNull();
    await esc();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(movimento).not.toHaveBeenCalled();
  });

  it('registrato: il foglio si chiude e il «fatto» sta nella card della cassa, uno solo in pagina', async () => {
    prepara('cassa');
    vi.spyOn(api, 'movimentoCassa').mockResolvedValue(undefined as never);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Registra un movimento…' }));
    const foglio = screen.getByRole('dialog');
    await fireEvent.input(within(foglio).getByLabelText('Importo'), { target: { value: '50' } });
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Registra il movimento' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.movimentoCassa).toHaveBeenCalledWith('k1', 'VERSAMENTO', 50, undefined);
    const fatto = document.querySelector('.msg.ok') as HTMLElement;
    expect(cardCassa().contains(fatto)).toBe(true);
    expect(fatto).toHaveTextContent(`Versamento di ${eu(50)}: registrato.`);
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });

  it('un errore del server resta nel foglio, che non si chiude', async () => {
    prepara('cassa');
    vi.spyOn(api, 'movimentoCassa').mockRejectedValue(new ErroreApi(409, 'La cassa è cambiata.\nRicarica la pagina.'));
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Registra un movimento…' }));
    const foglio = screen.getByRole('dialog');
    await fireEvent.input(within(foglio).getByLabelText('Importo'), { target: { value: '50' } });
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Registra il movimento' }));
    expect(foglio.contains(await screen.findByTestId('messaggio'))).toBe(true);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(cardCassa().querySelector('.msg')).toBeNull();
  });

  it('«Riepilogo» e «Riapri» sono pulsanti `.btn-sm` con l\'icona, non link', async () => {
    prepara('cassa');
    render(Incassi);
    const stampa = await screen.findByRole('link', { name: 'Stampa il riepilogo' });
    expect(stampa).toHaveClass('btn', 'btn-secondary', 'btn-sm');
    expect(stampa.querySelector('svg')).not.toBeNull();
    const riapri = screen.getByRole('button', { name: 'Riapri…' });
    expect(riapri).toHaveClass('btn', 'btn-secondary', 'btn-sm');
    expect(riapri.querySelector('svg')).not.toBeNull();
    expect(document.querySelector('.ultima .link')).toBeNull();
    expect(screen.queryByText('Riepilogo')).toBeNull();
  });

  it('senza il permesso di annullare non c\'è «Riapri…»', async () => {
    prepara('cassa', ['PAGAMENTI']);
    render(Incassi);
    await screen.findByRole('link', { name: 'Stampa il riepilogo' });
    expect(screen.queryByRole('button', { name: 'Riapri…' })).toBeNull();
  });

  it('«Riapri…» apre il foglio con la domanda intera nel titolo; «Torna indietro» chiude senza riaprire', async () => {
    prepara('cassa');
    const riapri = vi.spyOn(api, 'riapriCassa');
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Riapri…' }));
    expect(screen.getByRole('dialog', { name: 'Riaprire la chiusura del 12/11 delle 18:37?' })).toBeInTheDocument();
    expect(screen.queryByText('Lascia chiusa')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Torna indietro' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(riapri).not.toHaveBeenCalled();
  });

  it('riaperta: il foglio si chiude, il «fatto» sta nella card della cassa e la richiesta porta il motivo', async () => {
    prepara('cassa');
    vi.spyOn(api, 'riapriCassa').mockResolvedValue(sessioneCassa());
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Riapri…' }));
    await fireEvent.input(screen.getByLabelText('Motivo'), { target: { value: 'contati sbagliati' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Riapri la cassa' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.riapriCassa).toHaveBeenCalledWith('s1', 'contati sbagliati');
    const fatto = document.querySelector('.msg.ok') as HTMLElement;
    expect(cardCassa().contains(fatto)).toBe(true);
    expect(fatto).toHaveTextContent('Chiusura del 12/11 delle 18:37 riaperta');
  });

  it('mentre riapre il foglio non si chiude e dice «Riapro…»', async () => {
    prepara('cassa');
    const s = sospesa();
    vi.spyOn(api, 'riapriCassa').mockReturnValue(s.p as never);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Riapri…' }));
    await fireEvent.input(screen.getByLabelText('Motivo'), { target: { value: 'contati sbagliati' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Riapri la cassa' }));
    expect(await screen.findByRole('button', { name: 'Riapro…' })).toBeDisabled();
    await esc();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    s.ok();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('un solo `btn-primary` in tutta la vista: «Chiudi la giornata»; mentre chiude dice «Chiudo…»', async () => {
    prepara('cassa');
    render(Incassi);
    await screen.findByRole('button', { name: 'Chiudi la giornata' });
    const scuri = [...document.querySelectorAll('.btn-primary')];
    expect(scuri.length).toBe(1);
    expect(scuri[0]).toHaveTextContent('Chiudi la giornata');

    const s = sospesa();
    vi.spyOn(api, 'chiudiCassa').mockReturnValue(s.p as never);
    await fireEvent.input(screen.getByLabelText('Contati'), { target: { value: '45' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi la giornata' }));
    expect(await screen.findByRole('button', { name: 'Chiudo…' })).toBeDisabled();
    expect(screen.queryByText('Un momento…')).toBeNull();
    s.ok();
  });
});

describe('Cassa di oggi: gerundi veri mentre lavora', () => {
  it('alla cieca «Confronto…», con la cassa da aprire «Apro…»', async () => {
    prepara('cassa');
    const base = paginaCassa();
    vi.spyOn(api, 'cassa').mockResolvedValue({ ...base, impostazioni: { ...base.impostazioni, cieca: true } });
    const s = sospesa();
    vi.spyOn(api, 'confrontaCassa').mockReturnValue(s.p as never);
    render(Incassi);
    await fireEvent.input(await screen.findByLabelText('Contati'), { target: { value: '45' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Confronta con gli attesi' }));
    expect(await screen.findByRole('button', { name: 'Confronto…' })).toBeDisabled();
    expect(screen.queryByText('Un momento…')).toBeNull();
    s.ok();
    cleanup();

    const da = paginaCassa();
    vi.spyOn(api, 'cassa').mockResolvedValue({ ...da, impostazioni: { ...da.impostazioni, chiusura: 'TURNO' } });
    const apre = sospesa();
    vi.spyOn(api, 'apriCassa').mockReturnValue(apre.p as never);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Apri la cassa' }));
    expect(await screen.findByRole('button', { name: 'Apro…' })).toBeDisabled();
    apre.ok();
  });
});

describe('Cassaforte: «Portati in banca…» nel foglio', () => {
  it('apre il foglio (secondario, non scuro); Esc chiude; il «fatto» sta nella card della cassaforte', async () => {
    prepara('chiusure');
    const versa = vi.spyOn(api, 'versaInBanca').mockResolvedValue({ id: 'vb1', data: oggi, importo: 45, distinta: null, note: null, registratoDa: null, registratoIl: new Date().toISOString(), annullato: false });
    render(Incassi);
    const apri = await screen.findByRole('button', { name: 'Portati in banca…' });
    expect(apri).toHaveClass('btn-secondary');
    expect(document.querySelectorAll('.btn-primary').length).toBe(0);
    await fireEvent.click(apri);
    expect(screen.getByRole('dialog', { name: 'Porta i contanti in banca' })).toBeInTheDocument();
    await esc();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(versa).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByRole('button', { name: 'Portati in banca…' }));
    await fireEvent.click(screen.getByRole('button', { name: /^Segna i contanti versati/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const fatto = document.querySelector('.msg.ok') as HTMLElement;
    expect(document.querySelector('section[aria-label="Contanti in cassaforte"]')!.contains(fatto)).toBe(true);
    expect(fatto).toHaveTextContent(`Versati in banca ${eu(45)}`);
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });

  it('un errore resta nel foglio', async () => {
    prepara('chiusure');
    vi.spyOn(api, 'versaInBanca').mockRejectedValue(new Error('no'));
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Portati in banca…' }));
    await fireEvent.click(screen.getByRole('button', { name: /^Segna i contanti versati/ }));
    expect(screen.getByRole('dialog').contains(await screen.findByTestId('messaggio'))).toBe(true);
  });
});

describe('Da incassare: «Segna incassato»', () => {
  it('il pulsante ha l\'icona e il nome della scheda cliente; mentre lavora dice «Segno…»', async () => {
    prepara('periodo', ['PAGAMENTI'], [bonifico('m1', 0)]);
    const s = sospesa();
    vi.spyOn(api, 'incassa').mockReturnValue(s.p as never);
    render(Incassi);
    const segna = await screen.findByRole('button', { name: 'Segna incassato' });
    expect(segna).toHaveClass('btn-sm');
    expect(segna.querySelector('svg')).not.toBeNull();
    expect(screen.queryByText(/È arrivato/)).toBeNull();
    await fireEvent.click(segna);
    expect(await screen.findByRole('button', { name: 'Segno…' })).toBeDisabled();
    s.ok();
    await waitFor(() => expect(document.querySelector('.msg.ok')).toHaveTextContent('segnato incassato.'));
    expect(document.querySelector('.msg.ok')).not.toHaveTextContent('arrivato');
  });

  it('in attesa da molti giorni la riga è ambra, mai rossa', async () => {
    prepara('periodo', ['PAGAMENTI'], [bonifico('m1', 1), bonifico('m2', 4), bonifico('m3', 12)]);
    render(Incassi);
    await screen.findAllByRole('button', { name: 'Segna incassato' });
    const righe = [...document.querySelectorAll('section h2')].find((h) => h.textContent?.startsWith('Da incassare'))!.closest('section')!.querySelectorAll('li.card');
    expect([...righe].map((r) => r.classList.contains('lunga'))).toEqual([false, true, true]);
    expect(document.querySelector('.vecchio, .medio')).toBeNull();
  });

  it('«Mostra tutto / Mostra meno» (elenco dal più vecchio) è un `btn-quieto` con la freccia e `aria-expanded`', async () => {
    prepara('periodo', ['PAGAMENTI'], [1, 2, 3, 4, 5, 6, 7].map((n) => bonifico('m' + n, 0)));
    render(Incassi);
    expect((await screen.findAllByRole('button', { name: 'Segna incassato' })).length).toBe(5);
    const tutto = screen.getByRole('button', { name: 'Mostra tutto' });
    expect(tutto).toHaveClass('btn-quieto', 'btn-sm');
    expect(tutto).toHaveAttribute('aria-expanded', 'false');
    await fireEvent.click(tutto);
    expect(screen.getAllByRole('button', { name: 'Segna incassato' }).length).toBe(7);
    const poco = screen.getByRole('button', { name: 'Mostra meno' });
    expect(poco).toHaveAttribute('aria-expanded', 'true');
    await fireEvent.click(poco);
    expect(screen.getAllByRole('button', { name: 'Segna incassato' }).length).toBe(5);
  });
});

describe('Registro: importi senza colore, un solo pulsante', () => {
  const dati: DatiIncassi = {
    da: oggi, a: oggi, totale: 45,
    perMetodo: [{ metodoId: 'm1', metodo: 'Contanti', importo: 45, daIncassare: 0, uscite: 5 }],
    pagamenti: [{
      id: 'p1', data: oggi, importo: 45, paganteId: 'c1', pagante: 'Marta Prova', note: null, registratoDa: null, registratoIl: `${oggi}T10:30:00Z`, annullatoIl: null, motivoAnnullamento: null,
      metodi: [{ id: 'mu1', metodoId: 'm1', metodo: 'Contanti', importo: 45, daIncassare: false, contanti: true, incassatoIl: null, riferimento: null }],
      voci: [{ addebitoId: 'a', descrizione: 'Abbonamento', personaId: 'c1', persona: 'Marta Prova', importo: 45 }],
    }],
    uscite: [{ id: 'u1', registratoIl: `${oggi}T11:00:00Z`, importo: 5, persona: 'Marta Prova', descrizione: 'Cauzione restituita', metodoId: 'm1', metodo: 'Contanti', pagamentoId: null }],
  } as unknown as DatiIncassi;

  it('le entrate non sono verdi e le uscite non sono rosse: solo il «−» davanti', async () => {
    prepara('registro', ['PAGAMENTI'], [], dati);
    render(Incassi);
    await screen.findByText('Cauzione restituita', { exact: false });
    const celle = [...document.querySelectorAll('td .imp')];
    expect(celle.length).toBeGreaterThanOrEqual(2);
    for (const c of celle) expect(c.classList.contains('verde') || c.classList.contains('rosso')).toBe(false);
    expect(celle.some((c) => c.textContent?.trim().startsWith('−'))).toBe(true);
    expect(document.querySelector('.verde, .rosso')).toBeNull();
  });

  it('nessun pulsante scuro; «Vai alla cassa di oggi» è un `btn-sm` con la freccia', async () => {
    prepara('registro', ['PAGAMENTI'], [], dati);
    render(Incassi);
    const vai = await screen.findByRole('button', { name: 'Vai alla cassa di oggi' });
    expect(vai).toHaveClass('btn-sm', 'btn-secondary');
    expect(vai.querySelector('svg')).not.toBeNull();
    expect(document.querySelectorAll('.btn-primary').length).toBe(0);
  });

  it('i metodi sono pillole globali (`.pill`), non `.tag-m`', async () => {
    prepara('registro', ['PAGAMENTI'], [], dati);
    render(Incassi);
    await screen.findByText('Cauzione restituita', { exact: false });
    expect(document.querySelector('.tag-m')).toBeNull();
    expect([...document.querySelectorAll('td .pill')].some((p) => p.textContent?.includes('Contanti'))).toBe(true);
  });

  it('la cassa di oggi: i soldi restituiti hanno il «−» e nessuna classe di colore', async () => {
    prepara('cassa', ['PAGAMENTI'], [], dati);
    render(Incassi);
    await screen.findByText('Soldi restituiti');
    const importo = [...document.querySelectorAll('section ul.pagamenti li')].find((li) => li.textContent?.includes('Cauzione'))!.querySelector('.imp')!;
    expect(importo.textContent?.trim().startsWith('−')).toBe(true);
    expect(importo.classList.contains('rosso')).toBe(false);
  });
});

describe('Periodo e registro: «Mostra tutto / Solo i primi 50»', () => {
  const molti = (n: number): DatiIncassi => ({
    da: oggi, a: oggi, totale: n, perMetodo: [{ metodoId: 'm1', metodo: 'Contanti', importo: n, daIncassare: 0, uscite: 0 }],
    pagamenti: Array.from({ length: n }, (_, i) => ({
      id: 'p' + i, data: oggi, importo: 1, paganteId: 'c' + i, pagante: 'Cliente ' + i, note: null, registratoDa: null, registratoIl: `${oggi}T10:${String(i % 60).padStart(2, '0')}:00Z`, annullatoIl: null, motivoAnnullamento: null,
      metodi: [{ id: 'mu' + i, metodoId: 'm1', metodo: 'Contanti', importo: 1, daIncassare: false, contanti: true, incassatoIl: null, riferimento: null }],
      voci: [{ addebitoId: 'a' + i, descrizione: 'Quota', personaId: 'c' + i, persona: 'Cliente ' + i, importo: 1 }],
    })),
    uscite: [],
  }) as unknown as DatiIncassi;

  it('nel periodo la tabella ne mostra 50 e il pulsante quieto li apre tutti', async () => {
    prepara('periodo', ['PAGAMENTI'], [], molti(60));
    render(Incassi);
    // dal più recente: Cliente 59 (10:59) per primo, Cliente 0 (10:00) in fondo ai 60
    await screen.findByText('Cliente 59');
    expect(screen.queryByText('Cliente 0')).toBeNull();
    expect(document.querySelectorAll('table tbody tr').length).toBe(50);
    const tutto = screen.getByRole('button', { name: 'Mostra tutto' });
    expect(tutto).toHaveClass('btn-quieto');
    await fireEvent.click(tutto);
    expect(document.querySelectorAll('table tbody tr').length).toBe(60);
    expect(screen.getByText('Cliente 0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Solo i primi 50' })).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Niente testo cliccabile, niente paragrafi di spiegazione', () => {
  it('«Segna come controllata» è secondario: nessun pulsante scuro nelle chiusure aperte', async () => {
    const ch = { ...ultima, daControllare: true };
    prepara('chiusure');
    vi.spyOn(api, 'chiusureCassa').mockResolvedValue([ch, { ...ch, id: 's2' }]);
    vi.spyOn(api, 'chiusuraCassa').mockImplementation(async (id) => ({ ...ch, id }));
    render(Incassi);
    for (const r of await screen.findAllByRole('button', { expanded: false, name: /Attesi/ })) await fireEvent.click(r);
    const segna = await screen.findAllByRole('button', { name: 'Segna come controllata' });
    expect(segna.length).toBe(2);
    for (const b of segna) expect(b).toHaveClass('btn-secondary');
    expect(document.querySelectorAll('.btn-primary').length).toBe(0);
  });

  it('«Conta per tagli» è un segmentato a due (impilabile), non un link', async () => {
    prepara('cassa');
    render(Incassi);
    const gruppo = await screen.findByRole('group', { name: 'Come contare' });
    expect(gruppo).toHaveClass('seg');
    const tagli = within(gruppo).getByRole('button', { name: 'Conta per tagli' });
    expect(within(gruppo).getByRole('button', { name: 'Scrivi il totale' })).toHaveAttribute('aria-pressed', 'true');
    await fireEvent.click(tagli);
    expect(tagli).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('button.link, a.link')).toBeNull();
  });

  it('«vedi / nascondi» i movimenti è un `btn-quieto btn-sm` con la freccia e `aria-expanded`', async () => {
    prepara('cassa');
    const base = paginaCassa();
    const voce = { id: 'v1', tipo: 'ENTRATA' as const, istante: '2026-11-12T10:30:00Z', metodo: 'Contanti', importo: 45, chi: 'Marta Prova', descrizione: 'Abbonamento', operatore: null, aCassaChiusa: false, annullatoDopo: false, pagamentoId: null };
    base.stati[0].corrente = sessioneCassa({ contanti: [voce] });
    vi.spyOn(api, 'cassa').mockResolvedValue(base);
    render(Incassi);
    const mostra = await screen.findByRole('button', { name: 'Mostra 1 movimento' });
    expect(mostra).toHaveClass('btn-quieto', 'btn-sm');
    expect(mostra.querySelector('svg')).not.toBeNull();
    expect(mostra).toHaveAttribute('aria-expanded', 'false');
    await fireEvent.click(mostra);
    expect(screen.getByRole('button', { name: 'Nascondi i movimenti' })).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelectorAll('.voci-cassa li').length).toBe(1);
  });

  it('la spiegazione del fondo è una riga corta con il fumetto «i»; nelle chiusure e nel registro i paragrafi sono righe corte con «i»', async () => {
    prepara('cassa');
    render(Incassi);
    const riga = (await screen.findByText('Il fondo cassa')).closest('span') as HTMLElement;
    expect(within(riga).getByRole('button', { name: 'Spiega il fondo cassa' })).toBeInTheDocument();
    cleanup();
    prepara('chiusure');
    render(Incassi);
    const r = (await screen.findByText(/Il riepilogo si stampa da ogni chiusura/)).closest('p') as HTMLElement;
    expect(within(r).getByRole('button', { name: 'Spiega le chiusure' })).toBeInTheDocument();
    cleanup();
    prepara('registro');
    render(Incassi);
    const reg = (await screen.findByText(/Gli annullati restano, ma non contano/)).closest('p') as HTMLElement;
    expect(within(reg).getByRole('button', { name: 'Spiega la colonna Contanti' })).toBeInTheDocument();
  });
});

describe('Revisione del lotto 6', () => {
  it('B1: le colonne d\'impaginazione sono `.col-sx`; nessun `div.sx` che dia l\'altezza ai pulsanti', async () => {
    prepara('registro', ['PAGAMENTI']);
    render(Incassi);
    const vai = await screen.findByRole('button', { name: 'Vai alla cassa di oggi' });
    expect(document.querySelector('.col-sx')).not.toBeNull();
    expect(document.querySelector('div.sx')).toBeNull();
    expect(vai.parentElement).not.toHaveClass('col-sx');
    // la freccia sta dopo il testo
    expect(vai.lastElementChild?.tagName.toLowerCase()).toBe('svg');
  });

  it('D1: il pulsante del versamento segue il totale della cassaforte, il «fatto» dice l\'importo versato davvero', async () => {
    prepara('chiusure');
    vi.spyOn(api, 'cassaforte').mockResolvedValue({ totale: 45, chiusure: [ultima], versamenti: [] });
    const versa = vi.spyOn(api, 'versaInBanca').mockResolvedValue({ id: 'vb1', data: oggi, importo: 40, distinta: null, note: null, registratoDa: null, registratoIl: new Date().toISOString(), annullato: false });
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Portati in banca…' }));
    expect(screen.getByRole('button', { name: new RegExp(`^Segna i contanti versati · ${eu(45).replace(/\s/g, '\\s')}`) })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: /^Segna i contanti versati/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(versa).toHaveBeenCalledWith({ data: oggi, distinta: undefined });
    expect(document.querySelector('.msg.ok')).toHaveTextContent(`Versati in banca ${eu(40)}`);
  });

  it('D3: un doppio tocco con la promessa sospesa fa una sola chiamata (movimento, riapertura, versamento, incasso)', async () => {
    prepara('cassa');
    const mov = sospesa();
    const movimento = vi.spyOn(api, 'movimentoCassa').mockReturnValue(mov.p as never);
    const base = paginaCassa();
    base.stati[0].aperta = true;
    vi.spyOn(api, 'cassa').mockResolvedValue(base);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Registra un movimento…' }));
    await fireEvent.input(screen.getByLabelText('Importo'), { target: { value: '5' } });
    const reg = screen.getByRole('button', { name: 'Registra il movimento' });
    await fireEvent.click(reg);
    await fireEvent.click(reg);
    expect(movimento).toHaveBeenCalledTimes(1);
    mov.ok();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    cleanup();

    prepara('cassa');
    const r = sospesa();
    const riapri = vi.spyOn(api, 'riapriCassa').mockReturnValue(r.p as never);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Riapri…' }));
    await fireEvent.input(screen.getByLabelText('Motivo'), { target: { value: 'contati sbagliati' } });
    const rosso = screen.getByRole('button', { name: 'Riapri la cassa' });
    await fireEvent.click(rosso);
    await fireEvent.click(rosso);
    expect(riapri).toHaveBeenCalledTimes(1);
    r.ok();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    cleanup();

    prepara('chiusure');
    const v = sospesa();
    const versa = vi.spyOn(api, 'versaInBanca').mockReturnValue(v.p as never);
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Portati in banca…' }));
    const seg = screen.getByRole('button', { name: /^Segna i contanti versati/ });
    await fireEvent.click(seg);
    await fireEvent.click(seg);
    expect(versa).toHaveBeenCalledTimes(1);
    v.ok();
    cleanup();

    prepara('periodo', ['PAGAMENTI'], [bonifico('m1', 0), bonifico('m2', 0)]);
    const i = sospesa();
    const incassa = vi.spyOn(api, 'incassa').mockReturnValue(i.p as never);
    render(Incassi);
    const [uno, due] = await screen.findAllByRole('button', { name: 'Segna incassato' });
    await fireEvent.click(uno);
    await fireEvent.click(uno);
    await fireEvent.click(due);
    expect(incassa).toHaveBeenCalledTimes(1);
    i.ok();
  });

  it('D3: dopo un 409 la cassa si ricarica e il foglio resta aperto (movimento e riapertura)', async () => {
    prepara('cassa');
    const base = paginaCassa();
    base.stati[0].aperta = true;
    const cassa = vi.spyOn(api, 'cassa').mockResolvedValue(base);
    vi.spyOn(api, 'movimentoCassa').mockRejectedValue(new ErroreApi(409, 'La cassa è cambiata.\nRicarica.'));
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Registra un movimento…' }));
    await fireEvent.input(screen.getByLabelText('Importo'), { target: { value: '5' } });
    const prima = cassa.mock.calls.length;
    await fireEvent.click(screen.getByRole('button', { name: 'Registra il movimento' }));
    await screen.findByTestId('messaggio');
    await waitFor(() => expect(cassa.mock.calls.length).toBeGreaterThan(prima));
    expect(screen.getByRole('dialog', { name: 'Registra un movimento' })).toBeInTheDocument();
    cleanup();

    prepara('cassa');
    const c2 = vi.spyOn(api, 'cassa').mockResolvedValue(paginaCassa());
    vi.spyOn(api, 'riapriCassa').mockRejectedValue(new ErroreApi(409, 'Non si può riaprire.\nCi sono soldi in banca.'));
    render(Incassi);
    await fireEvent.click(await screen.findByRole('button', { name: 'Riapri…' }));
    await fireEvent.input(screen.getByLabelText('Motivo'), { target: { value: 'contati sbagliati' } });
    const p2 = c2.mock.calls.length;
    await fireEvent.click(screen.getByRole('button', { name: 'Riapri la cassa' }));
    await screen.findByTestId('messaggio');
    await waitFor(() => expect(c2.mock.calls.length).toBeGreaterThan(p2));
    expect(screen.getByRole('dialog', { name: /Riaprire la chiusura/ })).toBeInTheDocument();
  });

  it('S1: oltre la tolleranza la riga «La chiusura andrà controllata da un responsabile.» è visibile', async () => {
    prepara('cassa');
    render(Incassi);
    await fireEvent.input(await screen.findByLabelText('Contati'), { target: { value: '10' } });
    expect(await screen.findByText('La chiusura andrà controllata da un responsabile.', { selector: 'small.breve' })).toBeInTheDocument();
  });

  it('riquadri di Chiusure e Registro: etichette corte, stanno intere a 320', async () => {
    prepara('chiusure');
    vi.spyOn(api, 'avvisiCassa').mockResolvedValue({ daControllare: 2, aperteDaTroppo: [], inCassaforte: 45 });
    render(Incassi);
    await screen.findByText('Da rivedere');
    const testi = [...document.querySelectorAll('.riep .tile')].flatMap((t) => [...t.querySelectorAll('.lbl, .n')].map((x) => x.textContent ?? ''));
    expect(testi.every((t) => t.length <= 22)).toBe(true);
    cleanup();
    prepara('registro');
    render(Incassi);
    await screen.findByText('Nessun movimento nel periodo.');
    expect([...document.querySelectorAll('.riep .tile .n')].every((x) => (x.textContent ?? '').length <= 22)).toBe(true);
  });
});
