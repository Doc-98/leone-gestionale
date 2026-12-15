import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatiSocieta, EmailBreve, Me, RegolaPromemoria } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Promemoria from './Promemoria.svelte';

type Chiamata = { metodo: string; url: string; corpo: any };

let chiamate: Chiamata[];
let regole: RegolaPromemoria[];
let ultimeEmail: EmailBreve[];
let postaConfigurata: boolean;
let modificabile: boolean | undefined;
let societa: DatiSocieta;
let forzate: Record<string, { status: number; corpo?: unknown }>;

const unaRegola = (id: string, tipo: RegolaPromemoria['tipo'], extra: Partial<RegolaPromemoria> = {}): RegolaPromemoria => ({
  id, tipo, giorni: 7, maxInvii: null, attivo: true, oggetto: `Oggetto ${id}`, testo: `Testo ${id}`, ...extra,
});
const utente = (permessi: Me['permessi']): Me => ({
  accountId: 'a1', personaId: 'p1', email: 'prova@example.test', nome: 'Anna', cognome: 'Prova',
  ruoli: [], permessi, admin: false, deveCambiarePassword: false,
});
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  chiamate = [];
  forzate = {};
  postaConfigurata = true;
  modificabile = undefined;
  ultimeEmail = [];
  regole = [
    unaRegola('r1', 'CERTIFICATO', { giorni: 30 }),
    unaRegola('r2', 'ABBONAMENTO', { giorni: 7, attivo: false }),
    unaRegola('r4', 'PAGAMENTO', { giorni: 7, maxInvii: 3 }),
  ];
  societa = {
    nome: 'Società di prova', ragioneSociale: null, partitaIva: null, codiceFiscale: null, indirizzo: null, cap: null, citta: null, provincia: null,
    email: null, telefono: null, giorniAnticipo: 30, pagamentiFamiglia: 'A_SCELTA', giorniRispostaAttesa: 3,
  } as DatiSocieta;
  sessione.utente = utente(['CLIENTI', 'IMPOSTAZIONI']);
  sessione.pronto = true;

  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url, corpo });
    const f = forzate[`${m} ${url}`];
    if (f) return json(f.status, f.corpo);

    if (m === 'GET' && url === '/api/promemoria') {
      return json(200, { regole, ultimeEmail, postaConfigurata, orario: '9:00', ...(modificabile !== undefined ? { modificabile } : {}) });
    }
    if (m === 'GET' && url === '/api/societa') return json(200, societa);
    if (m === 'GET') return json(200, {});

    const tipo = url.match(/^\/api\/promemoria\/tipi\/([^/]+)$/)?.[1];
    if (tipo && m === 'PUT') {
      regole = regole.map((r) => (r.tipo === tipo ? { ...r, attivo: corpo.attivo } : r));
      return json(200, regole);
    }
    if (m === 'POST' && url === '/api/promemoria/esegui') return json(200, { email: 0, inviate: 0, nonInviate: 0, senzaEmail: 0, errori: 0 });
    const id = url.match(/^\/api\/promemoria\/([^/]+)$/)?.[1];
    if (id && m === 'PUT') {
      const i = regole.findIndex((r) => r.id === id);
      regole[i] = { ...regole[i], ...corpo };
      return json(200, regole[i]);
    }
    if (m === 'PUT' && url === '/api/societa') { societa = { ...societa, ...corpo }; return json(200, societa); }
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
const attendi = async () => { await screen.findByRole('switch', { name: 'Acceso: «Certificato medico»' }); };
const editor = () => screen.getByRole('region', { name: "Testo dell'email" });

describe('Interruttore del tipo – una chiamata sola', () => {
  it('spegne e riaccende con UNA PUT /api/promemoria/tipi/{tipo}, non rilegge GET e conserva la bozza aperta', async () => {
    const user = userEvent.setup();
    render(Promemoria);
    await attendi();
    const oggetto = within(editor()).getByLabelText('Oggetto') as HTMLInputElement;
    expect(oggetto.value).toBe('Oggetto r1');
    await user.type(oggetto, ' (bozza)');

    const cert = screen.getByRole('switch', { name: 'Acceso: «Certificato medico»' });
    expect(cert).toHaveAttribute('aria-checked', 'true');
    await user.click(cert);
    await waitFor(() => expect(chiamateA('PUT', '/api/promemoria/tipi/CERTIFICATO')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/promemoria/tipi/CERTIFICATO')[0].corpo).toEqual({ attivo: false });
    expect(chiamate.filter((c) => c.metodo === 'PUT' && /^\/api\/promemoria\/(?!tipi\/)[^/]+$/.test(c.url))).toHaveLength(0);
    await waitFor(() => expect(cert).toHaveAttribute('aria-checked', 'false'));
    expect(chiamateA('GET', '/api/promemoria')).toHaveLength(1);
    expect((within(editor()).getByLabelText('Oggetto') as HTMLInputElement).value).toBe('Oggetto r1 (bozza)');
    expect(within(editor()).getByRole('button', { name: 'Salva il promemoria' })).toBeEnabled();

    const abb = screen.getByRole('switch', { name: 'Acceso: «Abbonamento»' });
    expect(abb).toHaveAttribute('aria-checked', 'false');
    await user.click(abb);
    await waitFor(() => expect(chiamateA('PUT', '/api/promemoria/tipi/ABBONAMENTO')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/promemoria/tipi/ABBONAMENTO')[0].corpo).toEqual({ attivo: true });
    await waitFor(() => expect(abb).toHaveAttribute('aria-checked', 'true'));
  });

  it('con più regole nello stesso tipo fa comunque una sola PUT; per tipi senza regole è disabilitato', async () => {
    regole = [...regole, unaRegola('r1b', 'CERTIFICATO', { giorni: 7 })];
    const user = userEvent.setup();
    render(Promemoria);
    await attendi();
    const vuoto = screen.getByRole('switch', { name: 'Acceso: «Tesseramento in scadenza»' });
    expect(vuoto).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Acceso: «Tesseramento mancante»' })).toBeDisabled();
    await user.click(vuoto);
    expect(chiamate.filter((c) => c.metodo === 'PUT')).toHaveLength(0);

    await user.click(screen.getByRole('switch', { name: 'Acceso: «Certificato medico»' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/promemoria/tipi/CERTIFICATO')).toHaveLength(1));
    expect(chiamate.filter((c) => c.metodo === 'PUT')).toHaveLength(1);
  });

  it('errore 500 lascia l\'interruttore com\'era e mostra il messaggio', async () => {
    forzate['PUT /api/promemoria/tipi/CERTIFICATO'] = { status: 500 };
    const user = userEvent.setup();
    render(Promemoria);
    await attendi();
    await user.click(screen.getByRole('switch', { name: 'Acceso: «Certificato medico»' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/promemoria/tipi/CERTIFICATO')).toHaveLength(1));
    await screen.findByTestId('messaggio');
    expect(screen.getByRole('switch', { name: 'Acceso: «Certificato medico»' })).toHaveAttribute('aria-checked', 'true');
  });
});

describe('Editor – Acceso immediato, salvataggio e avviso segnaposto', () => {
  it('«Acceso» nell\'editor salva subito i dati salvati (non la bozza); «Salva il promemoria» è disabilitato senza modifiche', async () => {
    const user = userEvent.setup();
    render(Promemoria);
    await attendi();
    const salva = within(editor()).getByRole('button', { name: 'Salva il promemoria' });
    expect(salva).toBeDisabled();
    const oggetto = within(editor()).getByLabelText('Oggetto') as HTMLInputElement;
    await user.type(oggetto, ' (bozza)');
    expect(screen.queryByText(/da salvare/)).toBeNull();

    await user.click(within(editor()).getByRole('switch', { name: /^Acceso/ }));
    await waitFor(() => expect(chiamateA('PUT', '/api/promemoria/r1')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/promemoria/r1')[0].corpo).toMatchObject({ attivo: false, oggetto: 'Oggetto r1', testo: 'Testo r1', giorni: 30 });
    expect(oggetto.value).toBe('Oggetto r1 (bozza)');

    await user.clear(oggetto);
    await user.type(oggetto, 'Certificato in scadenza');
    await waitFor(() => expect(salva).toBeEnabled());
    await user.click(salva);
    await waitFor(() => expect(chiamateA('PUT', '/api/promemoria/r1')).toHaveLength(2));
    expect(chiamateA('PUT', '/api/promemoria/r1')[1].corpo).toMatchObject({ giorni: 30, oggetto: 'Certificato in scadenza', testo: 'Testo r1' });
  });

  it('avviso ambra se testo o oggetto hanno ancora «…» o «...»; non blocca il salvataggio', async () => {
    const user = userEvent.setup();
    render(Promemoria);
    await attendi();
    expect(screen.queryByText(/ha ancora dei «…» da completare/)).toBeNull();
    const testo = within(editor()).getByLabelText('Testo');
    await user.clear(testo);
    await user.type(testo, 'Buongiorno, ... {{societa}');
    expect(screen.getByText(/ha ancora dei «…» da completare/)).toBeTruthy();
    expect(within(editor()).getByRole('button', { name: 'Salva il promemoria' })).toBeEnabled();
    await user.clear(testo);
    await user.type(testo, 'Buongiorno {{nome}');
    expect(screen.queryByText(/ha ancora dei «…» da completare/)).toBeNull();
    await user.type(within(editor()).getByLabelText('Oggetto'), ' …');
    expect(screen.getByText(/ha ancora dei «…» da completare/)).toBeTruthy();
  });
});

describe('«Manda i promemoria di oggi» e permessi', () => {
  it('un solo pulsante (con o senza posta), senza conferma, chiama POST /esegui, mostra l\'esito e preserva la bozza', async () => {
    const user = userEvent.setup();
    render(Promemoria);
    await attendi();
    expect(screen.getByText('Posta configurata')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Prepara adesso|Manda adesso/ })).toBeNull();
    await user.type(within(editor()).getByLabelText('Oggetto'), '!');
    const pulsanti = screen.getAllByRole('button', { name: 'Manda i promemoria di oggi' });
    expect(pulsanti).toHaveLength(1);
    await user.click(pulsanti[0]);
    await waitFor(() => expect(chiamateA('POST', '/api/promemoria/esegui')).toHaveLength(1));
    expect(screen.queryByRole('button', { name: /\?$/ })).toBeNull();
    expect(await screen.findByText("Oggi non c'era nessun promemoria da preparare.")).toBeTruthy();
    expect((within(editor()).getByLabelText('Oggetto') as HTMLInputElement).value).toBe('Oggetto r1!');

    cleanup();
    postaConfigurata = false;
    render(Promemoria);
    await attendi();
    expect(screen.getByText('Il server di posta non è configurato')).toBeTruthy();
    expect(screen.queryByText('Posta configurata')).toBeNull();
    const p2 = screen.getAllByRole('button', { name: 'Manda i promemoria di oggi' });
    expect(p2).toHaveLength(1);
    await user.click(p2[0]);
    await waitFor(() => expect(chiamateA('POST', '/api/promemoria/esegui')).toHaveLength(2));
  });

  it('modificabile: false → sola lettura; modificabile assente/true → modificabile', async () => {
    render(Promemoria);
    await attendi();
    expect(screen.queryByText(/Per cambiarli serve il permesso/)).toBeNull();
    expect(screen.getByRole('button', { name: /Manda i promemoria di oggi/ })).toBeTruthy();

    cleanup();
    modificabile = false;
    render(Promemoria);
    await attendi();
    expect(screen.getByText(/Per cambiarli serve il permesso «Promemoria email»/)).toBeTruthy();
    for (const sw of screen.getAllByRole('switch', { name: /^Acceso/ })) expect((sw as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /^Aggiungi un'email/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salva il promemoria' })).toBeNull();
    expect(screen.queryByText('Elimina il promemoria')).toBeNull();
    expect(screen.queryByRole('button', { name: /Manda i promemoria di oggi/ })).toBeNull();
    expect(within(editor()).getByLabelText('Testo').matches(':disabled')).toBe(true);
  });
});

describe('Ultime email', () => {
  it('senza email: «Nessuna email finora.»; con email: pillola «non spedita» su una riga', async () => {
    render(Promemoria);
    await attendi();
    expect(screen.getByRole('region', { name: 'Ultime email' })).toBeInTheDocument();
    expect(screen.getByText('Nessuna email finora.')).toBeTruthy();

    cleanup();
    ultimeEmail = [{ id: 'e1', personaId: null, destinatario: 'famiglia.prova@example.test', oggetto: 'Certificato in scadenza', testo: 'x', stato: 'NON_INVIATA', errore: null, creataIl: '2026-11-20T09:00:00Z' }];
    const { container } = render(Promemoria);
    await attendi();
    expect(screen.queryByText('Nessuna email finora.')).toBeNull();
    const pillola = screen.getByText('non spedita');
    expect(pillola.textContent).toBe('non spedita');
    expect(pillola.querySelector('br')).toBeNull();
    expect(container.querySelector('.stato br')).toBeNull();
  });

  it('senza il permesso «Clienti» (solo «Promemoria email») la sezione «Ultime email» non compare', async () => {
    sessione.utente = utente(['PROMEMORIA']);
    render(Promemoria);
    await waitFor(() => expect(chiamate.some((c) => c.url === '/api/promemoria')).toBe(true));
    expect(screen.queryByRole('region', { name: 'Ultime email' })).toBeNull();
  });
});

describe('Giorni della lista d\'attesa e pulizia DOM', () => {
  const campo = () => screen.getByLabelText('Giorni per rispondere') as HTMLInputElement;

  it('passa dalla barra (Salva → PUT /api/societa, Annulla ripristina), valida 1–30 e non ha «Salva i giorni» né .mini-btn', async () => {
    const user = userEvent.setup();
    const { container } = render(Promemoria);
    await attendi();
    await waitFor(() => expect(campo().value).toBe('3'));
    expect(container.querySelectorAll('.mini-btn')).toHaveLength(0);
    expect(screen.queryByText('Salva i giorni')).toBeNull();
    expect(screen.queryByText(/da salvare/)).toBeNull();

    await user.clear(campo());
    await user.type(campo(), '31');
    expect(campo()).toHaveAttribute('aria-invalid', 'true');
    expect(await screen.findByRole('button', { name: 'Salva' })).toBeDisabled();
    await user.clear(campo());
    await user.type(campo(), '0');
    expect(campo()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Salva' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(campo().value).toBe('3'));
    expect(screen.queryByText(/da salvare/)).toBeNull();
    expect(chiamateA('PUT', '/api/societa')).toHaveLength(0);

    await user.clear(campo());
    await user.type(campo(), '5');
    expect(await screen.findByText('1 modifica da salvare')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(chiamateA('PUT', '/api/societa')).toHaveLength(1));
    expect(chiamateA('PUT', '/api/societa')[0].corpo).toMatchObject({ nome: 'Società di prova', giorniAnticipo: 30, giorniRispostaAttesa: 5 });
    await waitFor(() => expect(screen.queryByText(/da salvare/)).toBeNull());
  });

  it('senza IMPOSTAZIONI il valore è solo testo (nessun campo né «Salva»)', async () => {
    sessione.utente = utente(['CLIENTI']);
    render(Promemoria);
    await attendi();
    expect(screen.queryByLabelText('Giorni per rispondere')).toBeNull();
    expect(screen.queryByRole('spinbutton', { name: /Giorni per rispondere/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salva' })).toBeNull();
  });
});
