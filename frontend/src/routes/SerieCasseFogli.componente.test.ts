import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cassa, Me, MetodoPagamento, SerieRicevute } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import ImpostazioniCassa from './ImpostazioniCassa.svelte';
import ImpostazioniRicevute from './ImpostazioniRicevute.svelte';

type Chiamata = { metodo: string; url: string; corpo: any };
type SerieDto = SerieRicevute & { eliminabile?: boolean | null; motivoBlocco?: string | null };
type CassaDto = Cassa & { eliminabile?: boolean | null; motivoBlocco?: string | null };

let chiamate: Chiamata[];
let serie: SerieDto[];
let casse: CassaDto[];
let metodi: MetodoPagamento[];
let forzate: Record<string, { status: number; corpo?: unknown }>;

const BLOCCO_SERIE =
  'Non si può eliminare: la serie «Ricevute» ha emesso 412 ricevute.\nPuoi spegnerla: le ricevute restano con il loro numero, ma la serie non verrà più usata per le nuove.';
const BLOCCO_CASSA =
  'Non si può eliminare: la cassa «Piscina» ha 58 sessioni nello storico.\nPuoi spegnerla: le sessioni restano com\'erano, ma la cassa non verrà più proposta per le nuove.';

const unaSerie = (id: string, nome: string, extra: Partial<SerieDto> = {}): SerieDto => ({
  id, nome, tipo: 'RICEVUTA', attiva: true, formato: '{stagione}-{numero}', cifre: 4, riparte: 'STAGIONE', prossimoNumero: null,
  periodo: '2026/27', emesse: 0, prossima: '2026/27-0001', eliminabile: true, motivoBlocco: null, ...extra,
});
const unaCassa = (id: string, nome: string, extra: Partial<CassaDto> = {}): CassaDto => ({
  id, nome, attiva: true, principale: false, ordine: 0, eliminabile: true, motivoBlocco: null, ...extra,
});
const unMetodo = (id: string, nome: string, extra: Partial<MetodoPagamento> = {}): MetodoPagamento => ({
  id, nome, daIncassare: false, contanti: false, riscontro: false, attivo: true, ordine: 0, borsellino: false,
  eliminabile: true, motivoBlocco: null, ...extra,
});
const utente = (permessi: Me['permessi']): Me => ({
  accountId: 'a1', personaId: 'p1', email: 'prova@example.test', nome: 'Anna', cognome: 'Prova',
  ruoli: [], permessi, admin: false, deveCambiarePassword: false,
});
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

const impostazioniRicevute = {
  intestata: 'PAGANTE', codiciFiscali: true, bollo: false, bolloSoglia: 77.47, bolloImporto: 2, dicitura: null, firma: false, dopo: 'CHIEDI', email: true, famiglia: 'CHIEDI',
};
const impostazioniCassa = {
  casse: 'PER_POSTAZIONE', fondo: 'FISSO', importoFondo: 100, chiusura: 'TURNO', cieca: false, tolleranza: 0, controllo: 'NESSUNA', spese: true, banca: false, oreAvviso: 12,
};
const aggiornaOrdine = <T extends { id: string; ordine?: number }>(lista: T[], ids: string[]): T[] =>
  ids.map((id, i) => ({ ...lista.find((x) => x.id === id)!, ordine: i + 1 }));

beforeEach(() => {
  chiamate = [];
  forzate = {};
  serie = [
    unaSerie('s1', 'Ricevute', { emesse: 3, prossima: '2026/27-0004', eliminabile: false, motivoBlocco: BLOCCO_SERIE }),
    unaSerie('s2', 'Ricevute estate'),
    unaSerie('s3', 'Ricevute vecchie', { attiva: false }),
  ].map((s, i) => ({ ...s, ordine: i + 1 }) as SerieDto);
  casse = [
    unaCassa('c1', 'Segreteria', { principale: true, ordine: 1, eliminabile: false, motivoBlocco: 'La cassa principale non si elimina' }),
    unaCassa('c2', 'Piscina', { ordine: 2, eliminabile: false, motivoBlocco: BLOCCO_CASSA }),
    unaCassa('c3', 'Palestra', { ordine: 3 }),
  ];
  metodi = [
    unMetodo('m1', 'Contanti', { contanti: true, ordine: 1 }),
    unMetodo('m2', 'Carta', { riscontro: true, ordine: 2 }),
    unMetodo('m3', 'Satispay', { riscontro: true, ordine: 3 }),
    unMetodo('m4', 'Bonifico', { daIncassare: true, ordine: 4 }),
  ];
  sessione.utente = utente(['IMPOSTAZIONI', 'PAGAMENTI']);
  sessione.pronto = true;

  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url, corpo });
    const f = forzate[`${m} ${url}`];
    if (f) return json(f.status, f.corpo);

    if (m === 'GET' && url === '/api/ricevute/impostazioni') return json(200, { impostazioni: impostazioniRicevute, serie, mancaIntestazione: [] });
    if (m === 'GET' && url === '/api/cassa') {
      return json(200, {
        impostazioni: impostazioniCassa,
        casse,
        stati: casse.map((cassa) => ({ cassa, aperta: false, apertaDaTroppo: false, corrente: {}, ultimaChiusa: null, fondoProposto: 100 })),
        daRiscontrare: metodi.filter((x) => x.riscontro).map((x) => ({ id: x.id, nome: x.nome })),
        avvisi: {},
      });
    }
    if (m === 'GET' && url === '/api/pagamenti/metodi') return json(200, metodi);
    if (m === 'GET') return json(200, {});

    if (m === 'POST' && url === '/api/ricevute/serie') {
      const n = unaSerie('s9', corpo.nome, { tipo: corpo.tipo, attiva: false, emesse: 0 });
      serie = [...serie, n];
      return json(200, n);
    }
    if (m === 'POST' && url === '/api/cassa/casse') {
      const n = unaCassa('c9', corpo.nome, { ordine: casse.length + 1 });
      casse = [...casse, n];
      return json(200, n);
    }
    if (m === 'PUT' && url === '/api/ricevute/serie/ordine') {
      serie = aggiornaOrdine(serie, corpo.ids);
      return json(200, serie);
    }
    if (m === 'PUT' && url === '/api/cassa/casse/ordine') {
      casse = aggiornaOrdine(casse, corpo.ids);
      return json(200, casse);
    }
    const idSerie = url.match(/^\/api\/ricevute\/serie\/([^/]+)$/)?.[1];
    if (idSerie && m === 'DELETE') { serie = serie.filter((x) => x.id !== idSerie); return json(204); }
    if (idSerie && m === 'PUT') {
      const i = serie.findIndex((x) => x.id === idSerie);
      serie[i] = { ...serie[i], ...corpo };
      return json(200, serie[i]);
    }
    const idCassa = url.match(/^\/api\/cassa\/casse\/([^/]+)$/)?.[1];
    if (idCassa && m === 'DELETE') { casse = casse.filter((x) => x.id !== idCassa); return json(204); }
    if (idCassa && m === 'PUT') {
      if (corpo.principale) casse = casse.map((c) => ({ ...c, principale: c.id === idCassa }));
      const i = casse.findIndex((x) => x.id === idCassa);
      casse[i] = { ...casse[i], ...corpo };
      return json(200, casse[i]);
    }
    return json(200, {});
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
  location.hash = '';
});

const put = (url: string) => chiamate.filter((c) => c.metodo === 'PUT' && c.url === url);
const scritture = () => chiamate.filter((c) => c.metodo !== 'GET');
const cancellazioni = () => chiamate.filter((c) => c.metodo === 'DELETE');
const ordineRighe = () => screen.queryAllByLabelText(/^Sposta «/).map((e) => e.getAttribute('aria-label')!.replace(/^Sposta «|»$/g, ''));
const interruttoriRiga = () => screen.queryAllByRole('switch', { name: /^Acceso: «/ });
const attendiSerie = () => screen.findByLabelText('Sposta «Ricevute»');
const attendiCasse = () => screen.findByLabelText('Sposta «Piscina»');

function èGrassetto(el: HTMLElement): boolean {
  if (el.closest('strong, b')) return true;
  const peso = getComputedStyle(el).fontWeight;
  return peso === 'bold' || peso === 'bolder' || Number(peso) >= 600;
}

function verificaBloccoADueRighe(nomeRiga: string, dettaglio: RegExp) {
  const riga = screen.getByLabelText(`Sposta «${nomeRiga}»`).closest('li')!;
  expect(riga).toBeTruthy();
  const attacco = within(riga).getByText('Non si può eliminare:');
  expect(èGrassetto(attacco)).toBe(true);
  const primaRiga = attacco.parentElement!;
  expect(primaRiga.textContent).toMatch(dettaglio);
  expect(primaRiga.textContent).not.toContain('Puoi spegnerla');
  const secondaRiga = within(riga).getByText('Puoi spegnerla:').parentElement!;
  expect(secondaRiga).not.toBe(primaRiga);
  expect(secondaRiga.contains(primaRiga)).toBe(false);
  expect(primaRiga.contains(secondaRiga)).toBe(false);
  expect(primaRiga.compareDocumentPosition(secondaRiga) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getAllByText('Non si può eliminare:')).toHaveLength(1);
}

describe('Ricevute – righe, serie di base, ultima attiva e sola lettura', () => {
  it('righe nell\'ordine del server, interruttori immediati, «Di base» e riga «nel periodo»', async () => {
    const user = userEvent.setup();
    render(ImpostazioniRicevute);
    await attendiSerie();
    expect(ordineRighe()).toEqual(['Ricevute', 'Ricevute estate', 'Ricevute vecchie']);
    for (const nome of ['Ricevute', 'Ricevute estate', 'Ricevute vecchie']) {
      expect(screen.getByLabelText(`Sposta «${nome}»`)).toBeTruthy();
      expect(screen.getByRole('switch', { name: `Acceso: «${nome}»` })).toBeTruthy();
      expect(screen.getByRole('button', { name: `Elimina «${nome}»` })).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: /Aggiungi una serie/ })).toBeTruthy();
    expect(within(screen.getByText('Ricevute').closest('li')!).getByText('Di base')).toBeTruthy();
    expect(within(screen.getByText('Ricevute estate').closest('li')!).queryByText('Di base')).toBeNull();
    expect(screen.getByText(/Prossima 2026\/27-0004 · 3 nel periodo/)).toBeTruthy();

    expect(screen.getByRole('switch', { name: 'Acceso: «Ricevute estate»' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Acceso: «Ricevute vecchie»' })).toHaveAttribute('aria-checked', 'false');
    await user.click(screen.getByRole('switch', { name: 'Acceso: «Ricevute estate»' }));
    await waitFor(() => expect(put('/api/ricevute/serie/s2')).toHaveLength(1));
    expect(put('/api/ricevute/serie/s2')[0].corpo.attiva).toBe(false);
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Acceso: «Ricevute estate»' })).toHaveAttribute('aria-checked', 'false'));

    await user.click(screen.getByRole('switch', { name: 'Acceso: «Ricevute vecchie»' }));
    await waitFor(() => expect(put('/api/ricevute/serie/s3')).toHaveLength(1));
    expect(put('/api/ricevute/serie/s3')[0].corpo.attiva).toBe(true);
  });

  it('ultima serie attiva: «Richiesta dal sistema», senza cestino né interruttore; riaccesa un\'altra tornano', async () => {
    serie = serie.map((s) => (s.id === 's2' ? { ...s, attiva: false } : s));
    render(ImpostazioniRicevute);
    await attendiSerie();
    const riga1 = screen.getByText('Ricevute').closest('li')!;
    expect(within(riga1).getByText('Richiesta dal sistema')).toBeTruthy();
    expect(within(riga1).queryByText('Di base')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Elimina «Ricevute»' })).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Acceso: «Ricevute»' })).toBeNull();
    expect(screen.getByRole('switch', { name: 'Acceso: «Ricevute estate»' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Elimina «Ricevute estate»' })).toBeTruthy();

    cleanup();
    serie = serie.map((s) => (s.id === 's2' ? { ...s, attiva: true } : s));
    render(ImpostazioniRicevute);
    await attendiSerie();
    expect(screen.getByRole('switch', { name: 'Acceso: «Ricevute»' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Elimina «Ricevute»' })).toBeTruthy();
  });

  it('riordino serie: PUT /ordine (giù/su), bordi ignorati, errore 500 ripristina', async () => {
    const user = userEvent.setup();
    render(ImpostazioniRicevute);
    await attendiSerie();
    screen.getByLabelText('Sposta «Ricevute»').focus();
    await user.keyboard('{ArrowUp}');
    expect(put('/api/ricevute/serie/ordine')).toHaveLength(0);

    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(put('/api/ricevute/serie/ordine')).toHaveLength(1));
    expect(put('/api/ricevute/serie/ordine')[0].corpo).toEqual({ ids: ['s2', 's1', 's3'] });
    await waitFor(() => expect(ordineRighe()).toEqual(['Ricevute estate', 'Ricevute', 'Ricevute vecchie']));

    screen.getByLabelText('Sposta «Ricevute vecchie»').focus();
    await user.keyboard('{ArrowUp}');
    await waitFor(() => expect(put('/api/ricevute/serie/ordine')).toHaveLength(2));
    expect(put('/api/ricevute/serie/ordine')[1].corpo).toEqual({ ids: ['s2', 's3', 's1'] });

    forzate['PUT /api/ricevute/serie/ordine'] = { status: 500 };
    const prima = ordineRighe();
    screen.getByLabelText('Sposta «Ricevute estate»').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(put('/api/ricevute/serie/ordine')).toHaveLength(3));
    await waitFor(() => expect(ordineRighe()).toEqual(prima));
  });

  it('cestino serie a due tocchi: DELETE rimuove la riga; 409 mostra blocco a due righe in grassetto', async () => {
    forzate['DELETE /api/ricevute/serie/s1'] = { status: 409, corpo: { detail: BLOCCO_SERIE } };
    const user = userEvent.setup();
    render(ImpostazioniRicevute);
    await attendiSerie();
    await user.click(screen.getByRole('button', { name: 'Elimina «Ricevute vecchie»' }));
    expect(screen.getByRole('button', { name: /Elimina\?/ })).toBeTruthy();
    expect(cancellazioni()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(cancellazioni().map((c) => c.url)).toEqual(['/api/ricevute/serie/s3']));
    await waitFor(() => expect(screen.queryByLabelText('Sposta «Ricevute vecchie»')).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Elimina «Ricevute»' }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await screen.findByText('Non si può eliminare:');
    verificaBloccoADueRighe('Ricevute', /la serie «Ricevute» ha emesso 412 ricevute\./);
    expect(screen.getByText(/le ricevute restano con il loro numero/)).toBeTruthy();
    expect(ordineRighe()).toContain('Ricevute');
  });

  it('senza IMPOSTAZIONI (solo PAGAMENTI): sola lettura', async () => {
    sessione.utente = utente(['PAGAMENTI']);
    render(ImpostazioniRicevute);
    await screen.findByText('Ricevute estate');
    expect(screen.getByText('Ricevute vecchie')).toBeTruthy();
    expect(screen.queryByLabelText(/^Sposta «/)).toBeNull();
    expect(interruttoriRiga()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Elimina «/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Aggiungi/ })).toBeNull();
  });
});

describe('Ricevute – foglio della serie e barra di salvataggio', () => {
  it('foglio serie esistente: apre senza scrivere, valida cifre 1–8 e «Salva la serie» manda PUT senza accendere la barra', async () => {
    const user = userEvent.setup();
    render(ImpostazioniRicevute);
    await attendiSerie();
    await user.click(screen.getByText('Ricevute vecchie'));
    const foglio = await screen.findByRole('dialog');
    expect(within(foglio).getByDisplayValue('Ricevute vecchie')).toBeTruthy();
    expect(scritture()).toHaveLength(0);

    const cifre = within(foglio).getByLabelText('Cifre del numero');
    await user.clear(cifre);
    await user.type(cifre, '9');
    expect(cifre).toHaveAttribute('aria-invalid', 'true');
    expect(within(foglio).getByText('Da 1 a 8 cifre.')).toBeTruthy();
    expect(within(foglio).getByRole('button', { name: 'Salva la serie' })).toBeDisabled();
    await user.clear(cifre);
    await user.type(cifre, '4');

    const nome = within(foglio).getByLabelText('Nome');
    await user.clear(nome);
    await user.type(nome, 'Estate 2027');
    await user.click(within(foglio).getByRole('button', { name: 'Salva la serie' }));
    await waitFor(() => expect(scritture()).toHaveLength(1));
    expect(scritture()[0]).toMatchObject({
      metodo: 'PUT', url: '/api/ricevute/serie/s3',
      corpo: { nome: 'Estate 2027', attiva: false, formato: '{stagione}-{numero}', cifre: 4, riparte: 'STAGIONE' },
    });
    expect(screen.queryByText(/modific[ah]e? da salvare/)).toBeNull();
  });

  it('serie nuova: «Aggiungi una serie…» apre senza scrivere; «Aggiungi la serie» fa POST poi PUT (nasce spenta)', async () => {
    const user = userEvent.setup();
    render(ImpostazioniRicevute);
    await attendiSerie();
    await user.click(screen.getByRole('button', { name: /Aggiungi una serie/ }));
    const foglio = await screen.findByRole('dialog');
    expect(scritture()).toHaveLength(0);
    await user.type(within(foglio).getByLabelText('Nome'), 'Fatture aziende');
    await user.selectOptions(within(foglio).getByLabelText('Tipo'), 'FATTURA');
    await user.click(within(foglio).getByRole('button', { name: 'Aggiungi la serie' }));
    await waitFor(() => expect(scritture()).toHaveLength(2));
    expect(scritture()[0]).toMatchObject({ metodo: 'POST', url: '/api/ricevute/serie', corpo: { nome: 'Fatture aziende', tipo: 'FATTURA' } });
    expect(scritture()[1]).toMatchObject({ metodo: 'PUT', url: '/api/ricevute/serie/s9', corpo: { attiva: false, formato: 'F{anno}/{numero}', riparte: 'ANNO' } });
  });

  it('barra di salvataggio pagina: salva bollo/dicitura/firma insieme; soglia mal scritta disabilita «Salva»', async () => {
    const user = userEvent.setup();
    render(ImpostazioniRicevute);
    await attendiSerie();
    await user.click(screen.getByRole('switch', { name: 'Marca da bollo' }));
    const soglia = screen.getByLabelText('Soglia della marca da bollo in euro');
    await user.clear(soglia);
    await user.type(soglia, 'abc');
    expect(soglia).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Salva' })).toBeDisabled();
    expect(scritture()).toHaveLength(0);

    await user.clear(soglia);
    await user.type(soglia, '77,47');
    await user.type(screen.getByLabelText('Dicitura in fondo alla ricevuta'), 'Detraibile');
    await user.click(screen.getByRole('switch', { name: 'Spazio per la firma' }));
    expect(screen.getByText('3 modifiche da salvare')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(scritture()).toHaveLength(1));
    expect(scritture()[0]).toMatchObject({
      metodo: 'PUT', url: '/api/ricevute/impostazioni',
      corpo: { bollo: true, bolloSoglia: 77.47, bolloImporto: 2, dicitura: 'Detraibile', firma: true, intestata: 'PAGANTE' },
    });
  });
});

describe('Cassa – righe, riordino, cestino, POS e sola lettura', () => {
  it('casse nell\'ordine del server, principale senza cestino/interruttore, interruttore immediato', async () => {
    const user = userEvent.setup();
    render(ImpostazioniCassa);
    await attendiCasse();
    expect(ordineRighe()).toEqual(['Segreteria', 'Piscina', 'Palestra']);
    expect(screen.queryByRole('button', { name: 'Elimina «Segreteria»' })).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Acceso: «Segreteria»' })).toBeNull();
    for (const nome of ['Piscina', 'Palestra']) {
      expect(screen.getByRole('switch', { name: `Acceso: «${nome}»` })).toBeTruthy();
      expect(screen.getByRole('button', { name: `Elimina «${nome}»` })).toBeTruthy();
    }
    await user.click(screen.getByRole('switch', { name: 'Acceso: «Palestra»' }));
    await waitFor(() => expect(put('/api/cassa/casse/c3')).toHaveLength(1));
    expect(put('/api/cassa/casse/c3')[0].corpo.attiva).toBe(false);
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Acceso: «Palestra»' })).toHaveAttribute('aria-checked', 'false'));
  });

  it('riordino casse: PUT /ordine e ripristino su errore 500', async () => {
    const user = userEvent.setup();
    render(ImpostazioniCassa);
    await attendiCasse();
    screen.getByLabelText('Sposta «Piscina»').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(put('/api/cassa/casse/ordine')).toHaveLength(1));
    expect(put('/api/cassa/casse/ordine')[0].corpo).toEqual({ ids: ['c1', 'c3', 'c2'] });
    await waitFor(() => expect(ordineRighe()).toEqual(['Segreteria', 'Palestra', 'Piscina']));

    forzate['PUT /api/cassa/casse/ordine'] = { status: 500 };
    const prima = ordineRighe();
    screen.getByLabelText('Sposta «Palestra»').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(put('/api/cassa/casse/ordine')).toHaveLength(2));
    await waitFor(() => expect(ordineRighe()).toEqual(prima));
  });

  it('cestino casse: due tocchi DELETE rimuove la riga; 409 mostra blocco a due righe in grassetto', async () => {
    forzate['DELETE /api/cassa/casse/c2'] = { status: 409, corpo: { detail: BLOCCO_CASSA } };
    const user = userEvent.setup();
    render(ImpostazioniCassa);
    await attendiCasse();
    await user.click(screen.getByRole('button', { name: 'Elimina «Palestra»' }));
    expect(screen.getByRole('button', { name: /Elimina\?/ })).toBeTruthy();
    expect(cancellazioni()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(cancellazioni().map((c) => c.url)).toEqual(['/api/cassa/casse/c3']));
    await waitFor(() => expect(screen.queryByLabelText('Sposta «Palestra»')).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Elimina «Piscina»' }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await screen.findByText('Non si può eliminare:');
    verificaBloccoADueRighe('Piscina', /la cassa «Piscina» ha 58 sessioni nello storico\./);
  });

  it('riscontro POS in sola lettura: elenca i metodi, nessun chip cliccabile, link a #/metodi senza scrivere; vuoto dice «Nessun metodo»', async () => {
    const user = userEvent.setup();
    const rigaRiscontro = async () => {
      const etichetta = await screen.findByText(/Si riscontrano/);
      let el: HTMLElement | null = etichetta;
      for (let i = 0; i < 3 && el; i += 1, el = el.parentElement) {
        const t = (el.textContent ?? '').replace(/\s+/g, ' ');
        if (/Si riscontrano:?\s*(Carta|Nessun metodo)/.test(t)) return t;
      }
      return (etichetta.textContent ?? '').replace(/\s+/g, ' ');
    };
    render(ImpostazioniCassa);
    expect(await rigaRiscontro()).toContain('Si riscontrano: Carta, Satispay');
    await attendiCasse();
    for (const nome of ['Carta', 'Satispay', 'Contanti', 'Bonifico']) expect(screen.queryByRole('button', { name: nome })).toBeNull();
    const link = screen.queryByRole('link', { name: /Metodi di pagamento/ }) ?? screen.queryByRole('button', { name: /Metodi di pagamento/ });
    expect(link).toBeTruthy();
    if (link!.tagName === 'A') expect(link).toHaveAttribute('href', '#/metodi');
    await user.click(link!);
    if (link!.tagName !== 'A') expect(location.hash).toBe('#/metodi');
    expect(scritture()).toHaveLength(0);

    cleanup();
    metodi = metodi.map((m) => ({ ...m, riscontro: false }));
    render(ImpostazioniCassa);
    expect(await rigaRiscontro()).toMatch(/Si riscontrano:?\s*Nessun metodo/);
  });

  it('senza IMPOSTAZIONI (solo PAGAMENTI): sola lettura', async () => {
    sessione.utente = utente(['PAGAMENTI']);
    render(ImpostazioniCassa);
    await screen.findByText('Piscina');
    expect(screen.getByText('Palestra')).toBeTruthy();
    expect(screen.queryByLabelText(/^Sposta «/)).toBeNull();
    expect(interruttoriRiga()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Elimina «/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Aggiungi/ })).toBeNull();
  });
});

describe('Cassa – foglio della cassa', () => {
  it('cassa nuova scelta come principale: accende e blocca «Acceso», fa POST poi PUT principale=true', async () => {
    const user = userEvent.setup();
    render(ImpostazioniCassa);
    await attendiCasse();
    await user.click(screen.getByRole('button', { name: /Aggiungi una cassa/ }));
    const foglio = await screen.findByRole('dialog');
    expect(scritture()).toHaveLength(0);
    const acceso = within(foglio).getByRole('switch', { name: /^Acceso/ });
    await user.click(acceso);
    expect(acceso).toHaveAttribute('aria-checked', 'false');
    await user.click(within(foglio).getByRole('switch', { name: 'Cassa principale' }));
    expect(acceso).toHaveAttribute('aria-checked', 'true');
    expect(acceso).toBeDisabled();

    await user.type(within(foglio).getByLabelText('Nome'), 'Bar');
    await user.click(within(foglio).getByRole('button', { name: 'Aggiungi la cassa' }));
    await waitFor(() => expect(scritture()).toHaveLength(2));
    expect(scritture()[0]).toMatchObject({ metodo: 'POST', url: '/api/cassa/casse', corpo: { nome: 'Bar' } });
    expect(scritture()[1]).toMatchObject({ metodo: 'PUT', url: '/api/cassa/casse/c9', corpo: { principale: true } });
  });

  it('la principale nel foglio: niente riquadro «Acceso», «Cassa principale» acceso e bloccato', async () => {
    const user = userEvent.setup();
    render(ImpostazioniCassa);
    await attendiCasse();
    await user.click(screen.getByText('Segreteria'));
    const foglio = await screen.findByRole('dialog');
    expect(within(foglio).queryByRole('switch', { name: /^Acceso/ })).toBeNull();
    const principale = within(foglio).getByRole('switch', { name: 'Cassa principale' });
    expect(principale).toHaveAttribute('aria-checked', 'true');
    expect(principale).toBeDisabled();
  });
});
