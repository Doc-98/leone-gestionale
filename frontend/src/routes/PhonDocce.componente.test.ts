import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dispositivo, Me, RegoleBorsellino, Servizio, StatoCreditiBraccialetto } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import { provaValidazioneATasto } from '../prova/validazione';
import PhonDocce from './PhonDocce.svelte';

type Chiamata = { metodo: string; url: string; corpo: any };

let chiamate: Chiamata[];
let servizi: Servizio[];
let dispositivi: Dispositivo[];
let regole: RegoleBorsellino;
let forzate: Record<string, { status: number; corpo?: unknown }>;

const unServizio = (id: string, nome: string, extra: Partial<Servizio> = {}): Servizio => ({
  id, nome, crediti: 1, gratuitiAlGiorno: 0, minuti: null, attivo: true, ordine: 0, eliminabile: true, motivoBlocco: null, ...extra,
});
const unaMacchina = (id: string, nome: string, extra: Partial<Dispositivo> = {}): Dispositivo => ({
  id, nome, tipo: 'SERVIZIO', servizioId: null, servizio: null, attivo: true, creatoIl: '2026-09-01T08:00:00Z',
  ultimoContatto: new Date().toISOString(), utilizziOggi: 4, eliminabile: true, motivoBlocco: null, ...extra,
});
const utente = (permessi: Me['permessi']): Me => ({
  accountId: 'a1', personaId: 'p1', email: 'prova@example.test', nome: 'Anna', cognome: 'Prova',
  ruoli: [], permessi, admin: false, deveCambiarePassword: false,
});
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

const statoChip: StatoCreditiBraccialetto = { sulBraccialetto: false, formato: 'PROVA', nomeFormato: 'Prova', pronto: true, nota: 'Formato di prova.', accesso: null };

beforeEach(() => {
  chiamate = [];
  forzate = {};
  servizi = [
    unServizio('sv1', 'Phon', { crediti: 1, gratuitiAlGiorno: 1, minuti: 5, ordine: 1, utilizzi: 1240, macchine: 1 }),
    unServizio('sv2', 'Docce', { crediti: 2, ordine: 2 }),
    unServizio('sv3', 'Sauna', { crediti: 3, attivo: false, ordine: 3 }),
  ];
  dispositivi = [
    unaMacchina('d1', 'Phon spogliatoio maschile', { servizioId: 'sv1', servizio: 'Phon', utilizzi: 3410 }),
    unaMacchina('d2', 'Docce spogliatoio femminile', { servizioId: 'sv2', servizio: 'Docce' }),
    unaMacchina('d3', 'Phon atrio', { servizioId: null, servizio: null, ultimoContatto: null, utilizzi: 3410 }),
    unaMacchina('d4', 'Lettore ingresso', { tipo: 'SALDO' }),
  ];
  regole = {
    valoreCredito: 0.2, ricaricaMinima: 5, validitaEuroMesi: 12, trasferibile: true, restituibile: false, cauzione: 5,
    cauzioneRiconsegna: 'DENARO', creditiRiconsegna: true, creditiSmarrimento: 'RESTANO', creditiSu: 'SERVER',
  };
  sessione.utente = utente(['IMPOSTAZIONI', 'BORSELLINO']);
  sessione.pronto = true;

  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url, corpo });
    const f = forzate[`${m} ${url}`];
    if (f) return json(f.status, f.corpo);

    if (m === 'GET' && url === '/api/servizi') return json(200, servizi);
    if (m === 'GET' && url === '/api/dispositivi') return json(200, dispositivi);
    if (m === 'GET' && url === '/api/borsellino/regole') return json(200, regole);
    if (m === 'GET' && url === '/api/crediti-braccialetto/stato') return json(200, statoChip);
    if (m === 'GET') return json(200, {});

    if (m === 'PUT' && url === '/api/borsellino/regole') { regole = { ...regole, ...corpo }; return json(200, regole); }
    if (m === 'PUT' && url === '/api/servizi/ordine') {
      servizi = (corpo.ids as string[]).map((id, i) => ({ ...servizi.find((s) => s.id === id)!, ordine: i + 1 }));
      return json(200, servizi);
    }
    if (m === 'POST' && url === '/api/servizi') {
      const nuovo = unServizio('sv-nuovo', corpo.nome, { ...corpo, ordine: servizi.length + 1 });
      servizi = [...servizi, nuovo];
      return json(201, nuovo);
    }
    const idServizio = url.match(/^\/api\/servizi\/([^/]+)$/)?.[1];
    if (idServizio && m === 'PUT') {
      const i = servizi.findIndex((s) => s.id === idServizio);
      servizi[i] = { ...servizi[i], ...corpo };
      return json(200, servizi[i]);
    }
    if (idServizio && m === 'DELETE') {
      servizi = servizi.filter((s) => s.id !== idServizio);
      dispositivi = dispositivi.map((d) => (d.servizioId === idServizio ? { ...d, servizioId: null, servizio: null } : d));
      return idServizio === 'sv1' ? json(200, { utilizzi: 1300, macchine: 2 }) : json(204);
    }

    if (m === 'POST' && url === '/api/dispositivi') {
      const nuovo = unaMacchina('d-nuova', corpo.nome, { tipo: corpo.tipo ?? 'SERVIZIO', servizioId: corpo.servizioId ?? null, attivo: corpo.attivo ?? true, ultimoContatto: null, utilizziOggi: 0 });
      dispositivi = [...dispositivi, nuovo];
      return json(201, { dispositivo: nuovo, chiave: 'chiave-nuova-0001' });
    }
    const chiave = url.match(/^\/api\/dispositivi\/([^/]+)\/chiave$/)?.[1];
    if (chiave && m === 'POST') return json(200, { dispositivo: dispositivi.find((d) => d.id === chiave), chiave: 'chiave-rigenerata-9999' });
    const idDisp = url.match(/^\/api\/dispositivi\/([^/]+)$/)?.[1];
    if (idDisp && m === 'PUT') {
      const i = dispositivi.findIndex((d) => d.id === idDisp);
      dispositivi[i] = { ...dispositivi[i], ...corpo };
      return json(200, dispositivi[i]);
    }
    if (idDisp && m === 'DELETE') {
      dispositivi = dispositivi.filter((d) => d.id !== idDisp);
      return json(200, { utilizzi: 3500 });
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

const chiamateA = (metodo: string, url: string) => chiamate.filter((c) => c.metodo === metodo && c.url === url);
const scritture = () => chiamate.filter((c) => c.metodo !== 'GET');
const attendi = async () => { await screen.findByLabelText('Sposta «Phon»'); await screen.findByRole('switch', { name: 'Acceso: «Phon spogliatoio maschile»' }); };
const maniglie = () => screen.queryAllByLabelText(/^Sposta «/).map((e) => e.getAttribute('aria-label')!.replace(/^Sposta «|»$/g, ''));

function èGrassetto(el: HTMLElement): boolean {
  if (el.closest('strong, b')) return true;
  const peso = getComputedStyle(el).fontWeight;
  return peso === 'bold' || peso === 'bolder' || Number(peso) >= 600;
}

describe('Servizi – elenco, riordino e interruttore', () => {
  it('ogni servizio ha maniglia, interruttore (stato attivo), cestino, riassunto e ordine del server; nessuna tabella', async () => {
    render(PhonDocce);
    await attendi();
    expect(maniglie()).toEqual(['Phon', 'Docce', 'Sauna']);
    for (const nome of ['Phon', 'Docce', 'Sauna']) {
      expect(screen.getByLabelText(`Sposta «${nome}»`)).toBeTruthy();
      expect(screen.getByRole('switch', { name: `Acceso: «${nome}»` })).toBeTruthy();
      expect(screen.getByRole('button', { name: `Elimina «${nome}»` })).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: /Aggiungi un servizio/ })).toBeTruthy();
    expect(screen.getByText('1 credito · 1 gratis al giorno · 5 minuti')).toBeTruthy();
    expect(screen.getByText('2 crediti')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Acceso: «Phon»' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Acceso: «Sauna»' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByLabelText(/^Crediti per uso, /)).toBeNull();
  });

  it('riordino: UNA PUT /api/servizi/ordine; ai bordi non chiama; errore 500 ripristina', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    screen.getByLabelText('Sposta «Phon»').focus();
    await user.keyboard('{ArrowUp}');
    expect(chiamateA('PUT', '/api/servizi/ordine')).toHaveLength(0);

    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(chiamateA('PUT', '/api/servizi/ordine')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/servizi/ordine')[0].corpo).toEqual({ ids: ['sv2', 'sv1', 'sv3'] });
    await waitFor(() => expect(maniglie()).toEqual(['Docce', 'Phon', 'Sauna']));
    expect(scritture().filter((c) => c.url !== '/api/servizi/ordine')).toHaveLength(0);

    forzate['PUT /api/servizi/ordine'] = { status: 500 };
    screen.getByLabelText('Sposta «Docce»').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(chiamateA('PUT', '/api/servizi/ordine')).toHaveLength(2));
    await waitFor(() => expect(maniglie()).toEqual(['Docce', 'Phon', 'Sauna']));
  });

  it('interruttore: spegne e riaccende subito con PUT /api/servizi/{id} senza far comparire la barra', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByRole('switch', { name: 'Acceso: «Phon»' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/servizi/sv1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/servizi/sv1')[0].corpo).toMatchObject({ nome: 'Phon', crediti: 1, gratuitiAlGiorno: 1, minuti: 5, attivo: false });
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Acceso: «Phon»' })).toHaveAttribute('aria-checked', 'false'));
    expect(screen.queryByText(/da salvare/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salva' })).toBeNull();

    await user.click(screen.getByRole('switch', { name: 'Acceso: «Sauna»' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/servizi/sv3')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/servizi/sv3')[0].corpo).toMatchObject({ nome: 'Sauna', crediti: 3, attivo: true });
  });
});

describe('Servizi – cestino a due tocchi ed eliminazione', () => {
  it('un servizio con macchine si elimina con due tocchi; le sue macchine restano «Senza servizio» e il messaggio riporta i conteggi', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByRole('button', { name: 'Elimina «Phon»' }));
    expect(screen.getByRole('button', { name: /Elimina\?/ })).toBeTruthy();
    expect(scritture()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(chiamateA('DELETE', '/api/servizi/sv1')).toHaveLength(1));
    expect(await screen.findByText(/«Phon» eliminato: i suoi 1\.300 utilizzi restano nello storico\. Le sue 2 macchine restano senza servizio\./)).toBeTruthy();
    await waitFor(() => expect(screen.queryByLabelText('Sposta «Phon»')).toBeNull());
    await waitFor(() => expect(screen.getAllByText('Senza servizio')).toHaveLength(2));
  });

  it('un servizio senza macchine sparisce dopo il secondo tocco', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByRole('button', { name: 'Elimina «Sauna»' }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(chiamateA('DELETE', '/api/servizi/sv3')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByLabelText('Sposta «Sauna»')).toBeNull());
    expect(maniglie()).toEqual(['Phon', 'Docce']);
  });

  it('409 del server: messaggio su due righe con attacco in grassetto sotto la riga; la riga resta', async () => {
    forzate['DELETE /api/servizi/sv2'] = {
      status: 409,
      corpo: { detail: 'Non si può eliminare: «Docce» ha una ricarica ancora aperta.\nConcludila: poi potrai eliminare il servizio.' },
    };
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByRole('button', { name: 'Elimina «Docce»' }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    const blocco = await screen.findByTestId('messaggio');
    const riga = screen.getByLabelText('Sposta «Docce»').closest('li')!;
    const attacco = within(riga).getByText('Non si può eliminare:');
    expect(èGrassetto(attacco)).toBe(true);
    expect(within(blocco).getByText('Non si può eliminare:').tagName).toBe('B');
    const prima = attacco.parentElement!;
    const seconda = within(riga).getByText('Concludila:').parentElement!;
    expect(prima).not.toBe(seconda);
    expect(prima.contains(seconda)).toBe(false);
    expect(seconda.contains(prima)).toBe(false);
    expect(prima.textContent).not.toContain('Concludila');
    expect(screen.getByLabelText('Sposta «Docce»')).toBeTruthy();
  });

  it('eliminabile=false: il secondo tocco mostra motivoBlocco senza chiamare DELETE', async () => {
    servizi = servizi.map((s) =>
      s.id === 'sv2' ? { ...s, eliminabile: false, motivoBlocco: 'Non si può eliminare: «Docce» ha una ricarica ancora aperta.\nConcludila: poi potrai eliminare il servizio.' } : s);
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByRole('button', { name: 'Elimina «Docce»' }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await screen.findByText('Non si può eliminare:');
    expect(screen.getByText('Concludila:')).toBeTruthy();
    expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
  });
});

describe('Servizi – il foglio', () => {
  it('«Aggiungi un servizio…» apre il foglio, disabilita senza nome, crea (POST senza ordine) e non mostra la barra', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByRole('button', { name: /Aggiungi un servizio/ }));
    const foglio = await screen.findByRole('dialog');
    const aggiungi = within(foglio).getByRole('button', { name: 'Aggiungi il servizio' });
    expect(aggiungi).toBeDisabled();
    expect(within(foglio).getByRole('button', { name: 'Annulla' })).toBeTruthy();
    expect(within(foglio).getByLabelText(/^Usi gratuiti al giorno/)).toBeTruthy();
    expect(within(foglio).getByLabelText(/^Minuti sulla macchina/)).toBeTruthy();
    expect(scritture()).toHaveLength(0);

    await user.type(within(foglio).getByLabelText(/^Nome/), 'Idromassaggio');
    const crediti = within(foglio).getByLabelText(/^Crediti per ogni uso/);
    await user.clear(crediti);
    await user.type(crediti, '4');
    await waitFor(() => expect(aggiungi).toBeEnabled());
    await user.click(aggiungi);
    await waitFor(() => expect(chiamateA('POST', '/api/servizi')).toHaveLength(1));
    const c = chiamateA('POST', '/api/servizi')[0].corpo;
    expect(c).toMatchObject({ nome: 'Idromassaggio', crediti: 4 });
    expect(c).not.toHaveProperty('ordine');
    await waitFor(() => expect(screen.getByLabelText('Sposta «Idromassaggio»')).toBeTruthy());
    expect(screen.queryByText(/da salvare/)).toBeNull();
  });

  it('foglio di un servizio salvato: disabilitato finché invariato, bozza non attiva la barra, PUT non tocca le regole', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByText('Docce'));
    const foglio = await screen.findByRole('dialog');
    const salva = within(foglio).getByRole('button', { name: 'Salva il servizio' });
    expect(salva).toBeDisabled();
    const nome = within(foglio).getByLabelText(/^Nome/) as HTMLInputElement;
    expect(nome.value).toBe('Docce');
    await user.clear(nome);
    await user.type(nome, 'Docce calde');
    expect(screen.queryByText(/da salvare/)).toBeNull();
    await waitFor(() => expect(salva).toBeEnabled());
    await user.click(salva);
    await waitFor(() => expect(chiamateA('PUT', '/api/servizi/sv2')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/servizi/sv2')[0].corpo).toMatchObject({ nome: 'Docce calde', crediti: 2 });
    expect(chiamateA('PUT', '/api/borsellino/regole')).toHaveLength(0);
  });

  it('validazione nel foglio: crediti negativi e minuti = 0 invalidi (aria-invalid); minuti vuoto valido; «Annulla» non scrive', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByText('Phon'));
    const foglio = await screen.findByRole('dialog');
    const crediti = within(foglio).getByLabelText(/^Crediti per ogni uso/);
    await user.clear(crediti);
    await user.type(crediti, '-1');
    expect(crediti).toHaveAttribute('aria-invalid', 'true');
    expect(within(foglio).getByRole('button', { name: 'Salva il servizio' })).toBeDisabled();
    await user.clear(crediti);
    await user.type(crediti, '1');

    const minuti = within(foglio).getByLabelText(/^Minuti sulla macchina/);
    await user.clear(minuti);
    await user.type(minuti, '0');
    expect(minuti).toHaveAttribute('aria-invalid', 'true');
    expect(within(foglio).getByRole('button', { name: 'Salva il servizio' })).toBeDisabled();
    await user.clear(minuti);
    expect(minuti).not.toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(within(foglio).getByRole('button', { name: 'Salva il servizio' })).toBeEnabled());

    await user.click(within(foglio).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(scritture()).toHaveLength(0);
  });
});

describe('Impostazioni di pagina – barra e validazione a tasto', () => {
  it('cambiare «Un credito vale» mostra la barra e salva solo le regole; spegnere un servizio non fa aumentare il conteggio; «Annulla» ripristina', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    expect(screen.queryByText(/da salvare/)).toBeNull();
    await user.click(screen.getByRole('switch', { name: 'Acceso: «Docce»' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/servizi/sv2')).toHaveLength(1));

    const campo = screen.getByLabelText('Un credito vale') as HTMLInputElement;
    const prima = campo.value;
    await user.clear(campo);
    await user.type(campo, '0,50');
    expect(await screen.findByText('1 modifica da salvare')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect((screen.getByLabelText('Un credito vale') as HTMLInputElement).value).toBe(prima));
    expect(screen.queryByText(/da salvare/)).toBeNull();

    await user.clear(campo);
    await user.type(campo, '0,25');
    expect(await screen.findByText('1 modifica da salvare')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/borsellino/regole')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/borsellino/regole')[0].corpo.valoreCredito).toBe(0.25);
  });

  it('i campi con validazione a ogni tasto non annunciano: messaggio senza role e aria-describedby sul campo', async () => {
    render(PhonDocce);
    await attendi();
    expect(screen.getByLabelText('Un credito vale')).not.toHaveAttribute('aria-describedby');
    await provaValidazioneATasto(screen.getByLabelText('Un credito vale'), 'abc', '0,25', /^Scrivi quanto vale un credito/);
    await provaValidazioneATasto(screen.getByLabelText('Ricarica minima'), 'abc', '5', /^Scrivi la ricarica minima/);
    await provaValidazioneATasto(screen.getByLabelText('Cauzione'), 'abc', '5', /^Scrivi la cauzione/);
  });
});

describe('Macchine – elenco, tag ed eliminazione', () => {
  it('nessuna maniglia né «Spegni»; interruttore e cestino; nome lungo intero; tag ambra «Senza servizio» solo sulle macchine senza servizio (non sul lettore)', async () => {
    render(PhonDocce);
    await attendi();
    for (const nome of ['Phon spogliatoio maschile', 'Docce spogliatoio femminile', 'Phon atrio', 'Lettore ingresso']) {
      expect(screen.queryByLabelText(`Sposta «${nome}»`)).toBeNull();
      expect(screen.getByRole('switch', { name: `Acceso: «${nome}»` })).toBeTruthy();
      expect(screen.getByRole('button', { name: `Elimina «${nome}»` })).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: /Aggiungi una macchina/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /spegni/i })).toBeNull();
    expect(screen.queryByTitle(/spegni/i)).toBeNull();
    expect(screen.getByText('Docce spogliatoio femminile')).toBeTruthy();

    expect(screen.getAllByText('Senza servizio')).toHaveLength(1);
    const rigaSenza = screen.getByRole('switch', { name: 'Acceso: «Phon atrio»' }).closest('li')!;
    expect(rigaSenza.querySelector('.tag.t-warn')?.textContent).toBe('Senza servizio');
    const rigaPhon = screen.getByRole('switch', { name: 'Acceso: «Phon spogliatoio maschile»' }).closest('li')!;
    expect(rigaPhon.textContent).toContain('phon');
    expect(rigaPhon.textContent).not.toContain('Senza servizio');
    const rigaLettore = screen.getByRole('switch', { name: 'Acceso: «Lettore ingresso»' }).closest('li')!;
    expect(rigaLettore.textContent).not.toContain('Senza servizio');
  });

  it('l\'interruttore spegne subito la macchina senza barra', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByRole('switch', { name: 'Acceso: «Phon spogliatoio maschile»' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/dispositivi/d1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/dispositivi/d1')[0].corpo).toMatchObject({ nome: 'Phon spogliatoio maschile', attivo: false });
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Acceso: «Phon spogliatoio maschile»' })).toHaveAttribute('aria-checked', 'false'));
    expect(screen.queryByText(/da salvare/)).toBeNull();
  });

  it('cestino macchina: due tocchi, DELETE, messaggio con utilizzi del server (e fallback a quelli dell\'elenco se 204)', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByRole('button', { name: 'Elimina «Phon atrio»' }));
    expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(chiamateA('DELETE', '/api/dispositivi/d3')).toHaveLength(1));
    expect(await screen.findByText('«Phon atrio» eliminata: i suoi 3.500 utilizzi restano nello storico.')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Acceso: «Phon atrio»' })).toBeNull();

    forzate['DELETE /api/dispositivi/d1'] = { status: 204 };
    await user.click(screen.getByRole('button', { name: 'Elimina «Phon spogliatoio maschile»' }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    expect(await screen.findByText('«Phon spogliatoio maschile» eliminata: i suoi 3.410 utilizzi restano nello storico.')).toBeTruthy();
  });
});

describe('Macchine – il foglio e la chiave', () => {
  it('foglio di una macchina salvata: tipo solo testo, interruttore immediato, «Nuova chiave» a due tocchi solo dentro il foglio', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    expect(screen.queryByRole('button', { name: /Nuova chiave/ })).toBeNull();

    await user.click(screen.getByText('Phon spogliatoio maschile'));
    const foglio = await screen.findByRole('dialog');
    expect((within(foglio).getByLabelText(/^Nome/) as HTMLInputElement).value).toBe('Phon spogliatoio maschile');
    expect(within(foglio).getByRole('button', { name: 'Salva la macchina' })).toBeDisabled();
    expect(within(foglio).queryByRole('button', { name: 'Lettore del saldo' })).toBeNull();
    expect(scritture()).toHaveLength(0);

    await user.click(within(foglio).getByRole('button', { name: /^Nuova chiave$/ }));
    expect(within(foglio).getByRole('button', { name: /Nuova chiave\?/ })).toBeTruthy();
    expect(chiamateA('POST', '/api/dispositivi/d1/chiave')).toHaveLength(0);
    await user.click(within(foglio).getByRole('button', { name: /Nuova chiave\?/ }));
    await waitFor(() => expect(chiamateA('POST', '/api/dispositivi/d1/chiave')).toHaveLength(1));
    expect(await within(foglio).findByText(/Chiave di «Phon spogliatoio maschile»/)).toBeTruthy();
    expect(within(foglio).getByText('chiave-rigenerata-9999')).toBeTruthy();
    expect(within(foglio).getAllByRole('status').some((e) => /Chiave di/.test(e.textContent ?? ''))).toBe(true);
    expect(within(foglio).getByText(/d1/)).toBeTruthy();
    await user.click(within(foglio).getByRole('button', { name: /L'ho copiata/ }));
    await waitFor(() => expect(within(foglio).queryByText('chiave-rigenerata-9999')).toBeNull());
    expect(within(foglio).queryByText(/Chiave di «/)).toBeNull();

    await user.click(within(foglio).getByRole('switch', { name: /^Acceso/ }));
    await waitFor(() => expect(chiamateA('PUT', '/api/dispositivi/d1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/dispositivi/d1')[0].corpo).toMatchObject({ nome: 'Phon spogliatoio maschile', attivo: false });
  });

  it('«Aggiungi una macchina…» crea (POST) e lascia aperto il foglio con la chiave; «L\'ho copiata» nasconde solo la chiave', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByRole('button', { name: /Aggiungi una macchina/ }));
    const foglio = await screen.findByRole('dialog', { name: 'Nuova macchina' });
    expect(within(foglio).getByRole('button', { name: 'Aggiungi la macchina' })).toBeDisabled();
    expect(within(foglio).queryByRole('button', { name: /Nuova chiave/ })).toBeNull();
    expect(scritture()).toHaveLength(0);

    await user.type(within(foglio).getByLabelText(/^Nome/), 'Docce atrio');
    await user.click(within(foglio).getByRole('button', { name: 'Aggiungi la macchina' }));
    await waitFor(() => expect(chiamateA('POST', '/api/dispositivi')).toHaveLength(1));
    expect(chiamateA('POST', '/api/dispositivi')[0].corpo).toMatchObject({ nome: 'Docce atrio', tipo: 'SERVIZIO' });

    const dopo = await screen.findByRole('dialog', { name: 'Docce atrio' });
    expect(within(dopo).getByText(/Chiave di «Docce atrio»/)).toBeTruthy();
    expect(within(dopo).getByText('chiave-nuova-0001')).toBeTruthy();
    expect(within(dopo).getByRole('button', { name: 'Salva la macchina' })).toBeTruthy();
    expect(within(dopo).queryByRole('button', { name: 'Aggiungi la macchina' })).toBeNull();
    expect(within(dopo).getByRole('button', { name: /Nuova chiave/ })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Acceso: «Docce atrio»' })).toBeTruthy();

    await user.click(within(dopo).getByRole('button', { name: /L'ho copiata/ }));
    await waitFor(() => expect(within(dopo).queryByText('chiave-nuova-0001')).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Docce atrio' })).toBeTruthy();
  });

  it('nuova macchina: «Lettore del saldo» toglie «Servizio» e POSTa tipo SALDO; spegnere «Acceso» resta in bozza e POSTa attivo=false', async () => {
    const user = userEvent.setup();
    render(PhonDocce);
    await attendi();
    await user.click(screen.getByRole('button', { name: /Aggiungi una macchina/ }));
    const foglio = await screen.findByRole('dialog', { name: 'Nuova macchina' });
    expect(within(foglio).getByLabelText(/^Servizio/)).toBeTruthy();
    expect(within(foglio).getByRole('button', { name: 'Macchina' })).toHaveAttribute('aria-pressed', 'true');
    const lettore = within(foglio).getByRole('button', { name: 'Lettore del saldo' });
    await user.click(lettore);
    expect(lettore).toHaveAttribute('aria-pressed', 'true');
    expect(within(foglio).queryByLabelText(/^Servizio/)).toBeNull();
    const acceso = within(foglio).getByRole('switch', { name: /^Acceso/ });
    expect(acceso).toHaveAttribute('aria-checked', 'true');
    await user.click(acceso);
    expect(scritture()).toHaveLength(0);

    await user.type(within(foglio).getByLabelText(/^Nome/), 'Lettore palestra');
    await user.click(within(foglio).getByRole('button', { name: 'Aggiungi la macchina' }));
    await waitFor(() => expect(chiamateA('POST', '/api/dispositivi')).toHaveLength(1));
    expect(chiamateA('POST', '/api/dispositivi')[0].corpo).toMatchObject({ nome: 'Lettore palestra', tipo: 'SALDO', attivo: false });
  });
});

describe('Pulizia e sola lettura senza IMPOSTAZIONI', () => {
  it('nessuna classe locale dei vecchi controlli (.mini-btn, .x-btn, .seg-s, table, .tabella, .serv, .macc, .ico-m)', async () => {
    const user = userEvent.setup();
    const { container } = render(PhonDocce);
    await attendi();
    expect(container.querySelectorAll('.mini-btn, .x-btn, .seg-s, table, .tabella, .serv, .macc, .ico-m')).toHaveLength(0);
    await user.click(screen.getByText('Phon spogliatoio maschile'));
    await screen.findByRole('dialog');
    expect(document.body.querySelectorAll('.mini-btn, .x-btn, .seg-s')).toHaveLength(0);
  });

  it('senza IMPOSTAZIONI niente maniglie, cestini né «Aggiungi»', async () => {
    sessione.utente = utente(['BORSELLINO']);
    render(PhonDocce);
    await screen.findByText('Phon spogliatoio maschile');
    expect(screen.queryByLabelText(/^Sposta «/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Elimina «/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Aggiungi/ })).toBeNull();
  });
});
