import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Ruoli from '../routes/Ruoli.svelte';
import type { Me, PaginaRuoli } from './api';
import { schermo } from './schermo.svelte';
import { sessione } from './sessione.svelte';

/**
 * Specifica (brief coerenza blocco 7, lotto 5, «Ruoli», D5 e contratto API «Ruoli»): la pagina routes/Ruoli.svelte.
 * Il server è un `fetch` finto che segue il contratto:
 *   GET /api/ruoli; POST /api/ruoli/{codice}/assegnazioni; DELETE /api/assegnazioni/{id}
 *   GET /api/ruoli/{codice}/eliminazione?sostituto=CODICE (sostituto facoltativo)
 *   DELETE /api/ruoli/{codice}?sostituto=CODICE&pesante=true  (UNA sola chiamata: niente POST di assegnazioni)
 *   GET /api/me (per `sessione.aggiorna()` dopo l'eliminazione)
 *
 * IPOTESI sulle etichette (dal brief): «Aggiungi una persona…»; foglio «Dai il ruolo «Segreteria»» con «Persona», «Dove»
 * (solo con più impianti) e «Dai il ruolo»; cestino delle persone «Rimuovi «Segreteria» a Giulia Rossi» (primo tocco
 * «Rimuovi?»); cestino del ruolo «Elimina il ruolo «X»» (con i puntini «…» se il ruolo ha persone); finestra pesante con
 * la tendina «Al suo posto» (gli altri ruoli tranne Admin, più «Nessun ruolo») e pulsante rosso «Elimina il ruolo»;
 * titolo della finestra «Eliminare il ruolo «X»?»; messaggio finale ««X» eliminato: N persone hanno ora «S».».
 * La pagina parte dal primo ruolo dell'elenco (qui Admin) e si sceglie un ruolo toccandolo nella lista di sinistra.
 */
type Chiamata = { metodo: string; url: string; corpo: any };
let chiamate: Chiamata[];
let pagina: PaginaRuoli;
let forzate: Record<string, { status: number; corpo?: unknown }>;
let bloccata: boolean;

const persona = (assegnazioneId: string, accountId: string, nome: string, cognome: string, impiantoId: string | null = null) =>
  ({ assegnazioneId, accountId, personaId: `p-${accountId}`, nome, cognome, email: `${nome.toLowerCase()}.${cognome.toLowerCase()}@example.test`, impiantoId, dal: '2026-09-01' });
const ruolo = (codice: string, nome: string, extra: Record<string, unknown> = {}) => ({
  codice, nome, descrizione: null, diSistema: false, modificabile: true, permessi: ['CLIENTI'], persone: [] as ReturnType<typeof persona>[],
  eliminabile: true, motivoBlocco: null, eliminazionePesante: false, ...extra,
});

function dati() {
  pagina = {
    permessi: [
      { codice: 'CLIENTI', gruppo: 'Clienti e accessi', nome: 'Clienti', descrizione: 'Vedere e modificare i clienti', potere: false },
      { codice: 'RUOLI', gruppo: 'Clienti e accessi', nome: 'Ruoli e permessi', descrizione: 'Creare ruoli e cambiarne i permessi', potere: true },
    ],
    ruoli: [
      ruolo('ADMIN', 'Admin', { diSistema: true, modificabile: false, permessi: ['CLIENTI', 'RUOLI'], persone: [persona('as0', 'a-me', 'Anna', 'Bianchi')], eliminabile: false,
        motivoBlocco: 'Non si può eliminare: «Admin» è un ruolo predefinito.\nPuoi cambiargli nome e permessi.' }),
      ruolo('SEGRETERIA', 'Segreteria', { persone: [persona('as1', 'a1', 'Giulia', 'Rossi')], eliminazionePesante: true }),
      ruolo('ISTRUTTORE_SENIOR', 'Istruttore senior', { persone: [persona('as2', 'a2', 'Luca', 'Verdi', 'i1'), persona('as3', 'a3', 'Marta', 'Neri')], eliminazionePesante: true }),
      ruolo('VUOTO', 'Ruolo vuoto'),
    ],
    account: [
      { accountId: 'a-me', personaId: 'p-a-me', nome: 'Anna', cognome: 'Bianchi', email: 'anna.bianchi@example.test', attivo: true },
      { accountId: 'a1', personaId: 'p-a1', nome: 'Giulia', cognome: 'Rossi', email: 'giulia.rossi@example.test', attivo: true },
      { accountId: 'a2', personaId: 'p-a2', nome: 'Luca', cognome: 'Verdi', email: 'luca.verdi@example.test', attivo: true },
      { accountId: 'a3', personaId: 'p-a3', nome: 'Marta', cognome: 'Neri', email: 'marta.neri@example.test', attivo: true },
      { accountId: 'a4', personaId: 'p-a4', nome: 'Paolo', cognome: 'Gialli', email: 'paolo.gialli@example.test', attivo: true },
      { accountId: 'a5', personaId: 'p-a5', nome: 'Elena', cognome: 'Blu', email: 'elena.blu@example.test', attivo: false },
    ],
    impianti: [{ id: 'i1', nome: 'Piscina' }, { id: 'i2', nome: 'Palestra' }],
  } as unknown as PaginaRuoli;
}

const utente = (): Me => ({ accountId: 'a-me', personaId: 'p-a-me', email: 'anna.bianchi@example.test', nome: 'Anna', cognome: 'Bianchi', ruoli: [], permessi: ['RUOLI', 'ACCOUNT'], admin: true, deveCambiarePassword: false });
const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

function eliminazione(codice: string, sostituto: string | null) {
  if (codice !== 'ISTRUTTORE_SENIOR') return { ruolo: pagina.ruoli.find((r) => r.codice === codice)?.nome, pesante: false, bloccata: false, motivoBlocco: null, persone: 0, giaSostituto: 0, senzaRuoli: 0, assegnazioniPassate: 0, conseguenze: [] };
  if (bloccata) {
    return { ruolo: 'Istruttore senior', pesante: true, bloccata: true, motivoBlocco: 'Non si può eliminare così: è il ruolo che ti fa gestire i ruoli.\nScegli al suo posto un ruolo con «Ruoli e permessi», o fatti dare prima un altro ruolo.',
      persone: 12, giaSostituto: 0, senzaRuoli: 0, assegnazioniPassate: 0, conseguenze: ['12 persone perdono il ruolo «Istruttore senior»'] };
  }
  return sostituto
    ? { ruolo: 'Istruttore senior', pesante: true, bloccata: false, motivoBlocco: null, persone: 12, giaSostituto: 3, senzaRuoli: 0, assegnazioniPassate: 30,
        conseguenze: ['9 persone passano a «Segreteria»', '3 persone hanno già «Segreteria»: tengono quello', '30 assegnazioni passate restano nello storico con il nome «Istruttore senior»'] }
    : { ruolo: 'Istruttore senior', pesante: true, bloccata: false, motivoBlocco: null, persone: 12, giaSostituto: 0, senzaRuoli: 2, assegnazioniPassate: 30,
        conseguenze: ['12 persone perdono il ruolo «Istruttore senior»', '2 persone restano senza nessun ruolo: non vedono più il gestionale', '30 assegnazioni passate restano nello storico con il nome «Istruttore senior»'] };
}

beforeEach(() => {
  chiamate = [];
  forzate = {};
  bloccata = false;
  dati();
  sessione.utente = utente();
  sessione.pronto = true;
  schermo.larga = true;

  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const m = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo: m, url, corpo });
    const f = forzate[`${m} ${url}`];
    if (f) return json(f.status, f.corpo);
    const u = new URL(url, 'http://prova.test');

    if (m === 'GET' && u.pathname === '/api/ruoli') return json(200, pagina);
    if (m === 'GET' && u.pathname === '/api/me') return json(200, utente());
    const el = u.pathname.match(/^\/api\/ruoli\/([^/]+)\/eliminazione$/)?.[1];
    if (el && m === 'GET') return json(200, eliminazione(el, u.searchParams.get('sostituto')));
    if (m === 'GET') return json(200, []);

    const ass = u.pathname.match(/^\/api\/ruoli\/([^/]+)\/assegnazioni$/)?.[1];
    if (ass && m === 'POST') {
      const r = pagina.ruoli.find((x) => x.codice === ass)!;
      const a = pagina.account.find((x) => x.accountId === corpo.accountId)!;
      r.persone.push(persona('as-nuova', a.accountId, a.nome, a.cognome, corpo.impiantoId ?? null) as never);
      return json(201, { id: 'as-nuova' });
    }
    const togli = u.pathname.match(/^\/api\/assegnazioni\/([^/]+)$/)?.[1];
    if (togli && m === 'DELETE') {
      for (const r of pagina.ruoli) r.persone = r.persone.filter((p) => p.assegnazioneId !== togli) as never;
      return json(204);
    }
    const del = u.pathname.match(/^\/api\/ruoli\/([^/]+)$/)?.[1];
    if (del && m === 'DELETE') {
      pagina.ruoli = pagina.ruoli.filter((r) => r.codice !== del);
      return json(204);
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

const chiamateA = (metodo: string, prefisso: string) => chiamate.filter((c) => c.metodo === metodo && c.url.split('?')[0] === prefisso);
const scritture = () => chiamate.filter((c) => c.metodo !== 'GET');
const parametri = (url: string) => Object.fromEntries(new URL(url, 'http://prova.test').searchParams.entries());
const apriRuolo = async (user: ReturnType<typeof userEvent.setup>, nome: string) => {
  await screen.findByRole('button', { name: new RegExp(`^${nome}`) });
  await user.click(screen.getByRole('button', { name: new RegExp(`^${nome}`) }));
  await waitFor(() => expect(screen.getByRole('heading', { name: nome })).toBeTruthy());
};
const opzioni = (sel: HTMLElement) => within(sel).getAllByRole('option').map((o) => o.textContent ?? '');
const èGrassetto = (el: HTMLElement) => !!el.closest('strong, b') || Number(getComputedStyle(el).fontWeight) >= 600 || ['bold', 'bolder'].includes(getComputedStyle(el).fontWeight);

describe('Ruoli – pulsanti e struttura', () => {
  it('nessun .mini-btn né .x-btn', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await apriRuolo(user, 'Segreteria');
    expect(document.querySelector('.mini-btn, .x-btn')).toBeNull();
  });

  it('«Confronta i ruoli» è un `btn btn-sm`; diventa «Chiudi il confronto» e si torna indietro', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await screen.findByRole('button', { name: 'Confronta i ruoli' });
    const b = screen.getByRole('button', { name: 'Confronta i ruoli' });
    expect(b).toHaveClass('btn', 'btn-sm');
    await user.click(b);
    const chiudi = await screen.findByRole('button', { name: 'Chiudi il confronto' });
    expect(chiudi).toHaveClass('btn', 'btn-sm');
    await user.click(chiudi);
    expect(await screen.findByRole('button', { name: 'Confronta i ruoli' })).toBeTruthy();
  });

  it('«Dai il ruolo» non è più un pulsante in pagina: si apre dal foglio «Aggiungi una persona…»', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await apriRuolo(user, 'Segreteria');
    expect(screen.queryByRole('button', { name: 'Dai il ruolo' })).toBeNull();
    expect(screen.getByRole('button', { name: /Aggiungi una persona/ })).toBeTruthy();
  });

  it('la descrizione di un permesso non sta in chiaro sotto il nome: si legge nel fumetto accanto al nome', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await apriRuolo(user, 'Segreteria');
    expect(screen.queryByText('Vedere e modificare i clienti')).toBeNull();
    const fumetto = screen.getByRole('button', { name: /^Spiega .*Clienti/i });
    await user.click(fumetto);
    await waitFor(() => expect(screen.getAllByText('Vedere e modificare i clienti').length).toBeGreaterThanOrEqual(1));
  });
});

describe('Chi lo ha', () => {
  it('ogni persona ha nome e «in tutti gli impianti» / «solo nell\'impianto Piscina»', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await apriRuolo(user, 'Istruttore senior');
    expect(await screen.findByText('Luca Verdi')).toBeTruthy();
    expect(screen.getByText('solo nell\'impianto Piscina')).toBeTruthy();
    expect(screen.getByText('Marta Neri')).toBeTruthy();
    expect(screen.getByText('in tutti gli impianti')).toBeTruthy();
  });

  it('ogni riga ha il cestino «Rimuovi «Ruolo» a Nome Cognome», senza maniglia né interruttore', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await apriRuolo(user, 'Segreteria');
    expect(screen.getByRole('button', { name: 'Rimuovi «Segreteria» a Giulia Rossi' })).toBeTruthy();
    expect(screen.queryByLabelText(/^Sposta «/)).toBeNull();
    expect(screen.queryByRole('switch', { name: /Giulia/ })).toBeNull();
  });

  it('«Rimuovi?» a due tocchi: DELETE /api/assegnazioni/{id}', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await apriRuolo(user, 'Segreteria');
    await user.click(screen.getByRole('button', { name: 'Rimuovi «Segreteria» a Giulia Rossi' }));
    expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /Rimuovi\?/ }));
    await waitFor(() => expect(chiamateA('DELETE', '/api/assegnazioni/as1')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Rimuovi «Segreteria» a Giulia Rossi' })).toBeNull());
  });

  it('un 409 (togliersi il ruolo di admin) compare sotto la riga, su due righe, e la riga resta', async () => {
    forzate['DELETE /api/assegnazioni/as0'] = { status: 409, corpo: { detail: 'Non si può rimuovere: è il tuo ruolo di admin.\nChiedi a un altro admin di togliertelo.' } };
    const user = userEvent.setup();
    render(Ruoli);
    await screen.findByRole('button', { name: 'Rimuovi «Admin» a Anna Bianchi' });
    await user.click(screen.getByRole('button', { name: 'Rimuovi «Admin» a Anna Bianchi' }));
    await user.click(screen.getByRole('button', { name: /Rimuovi\?/ }));
    await screen.findByText('Non si può rimuovere:');
    const attacco = screen.getByText('Non si può rimuovere:');
    const secondo = screen.getByText('Chiedi a un altro admin di togliertelo.', { exact: false });
    expect(èGrassetto(attacco)).toBe(true);
    expect(attacco.parentElement).not.toBe(secondo.parentElement);
    expect(screen.getByRole('button', { name: 'Rimuovi «Admin» a Anna Bianchi' })).toBeTruthy();
  });
});

describe('«Aggiungi una persona…» e il foglio «Dai il ruolo»', () => {
  const apriFoglio = async (user: ReturnType<typeof userEvent.setup>) => {
    await apriRuolo(user, 'Segreteria');
    await user.click(screen.getByRole('button', { name: /Aggiungi una persona/ }));
    return screen.findByRole('dialog', { name: 'Dai il ruolo «Segreteria»' });
  };

  it('apre il foglio con «Persona», «Dove» (più impianti), «Annulla» e «Dai il ruolo» disabilitato', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const f = await apriFoglio(user);
    expect(within(f).getByLabelText(/^Persona/)).toBeTruthy();
    expect(within(f).getByLabelText(/^Dove/)).toBeTruthy();
    expect(within(f).getByRole('button', { name: 'Annulla' })).toBeTruthy();
    expect(within(f).getByRole('button', { name: 'Dai il ruolo' })).toBeDisabled();
    expect(scritture()).toHaveLength(0);
  });

  it('la tendina «Persona» offre gli account attivi che non hanno già il ruolo', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const f = await apriFoglio(user);
    const nomi = opzioni(within(f).getByLabelText(/^Persona/)).join('|');
    expect(nomi).toMatch(/Luca/);
    expect(nomi).toMatch(/Paolo/);
    expect(nomi).not.toMatch(/Giulia/); // lo ha già
    expect(nomi).not.toMatch(/Elena/); // disattivato
  });

  it('con un solo impianto «Dove» non compare', async () => {
    pagina.impianti = [{ id: 'i1', nome: 'Piscina' }];
    const user = userEvent.setup();
    render(Ruoli);
    const f = await apriFoglio(user);
    expect(within(f).queryByLabelText(/^Dove/)).toBeNull();
  });

  it('«Dai il ruolo»: POST /api/ruoli/SEGRETERIA/assegnazioni con la persona scelta, il foglio si chiude, la persona compare', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const f = await apriFoglio(user);
    const persona = within(f).getByLabelText(/^Persona/);
    await user.selectOptions(persona, within(persona).getByRole('option', { name: /Paolo/ }));
    await user.click(within(f).getByRole('button', { name: 'Dai il ruolo' }));
    await waitFor(() => expect(chiamateA('POST', '/api/ruoli/SEGRETERIA/assegnazioni')).toHaveLength(1));
    expect(chiamateA('POST', '/api/ruoli/SEGRETERIA/assegnazioni')[0].corpo).toMatchObject({ accountId: 'a4' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Paolo Gialli')).toBeTruthy();
  });

  it('«Dove»: scegliendo un impianto il POST porta quell\'impianto', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const f = await apriFoglio(user);
    const persona = within(f).getByLabelText(/^Persona/);
    await user.selectOptions(persona, within(persona).getByRole('option', { name: /Paolo/ }));
    const dove = within(f).getByLabelText(/^Dove/);
    await user.selectOptions(dove, within(dove).getByRole('option', { name: /Piscina/ }));
    await user.click(within(f).getByRole('button', { name: 'Dai il ruolo' }));
    await waitFor(() => expect(chiamateA('POST', '/api/ruoli/SEGRETERIA/assegnazioni')).toHaveLength(1));
    expect(chiamateA('POST', '/api/ruoli/SEGRETERIA/assegnazioni')[0].corpo).toEqual({ accountId: 'a4', impiantoId: 'i1' });
  });

  it('«Annulla» chiude senza scrivere', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const f = await apriFoglio(user);
    await user.click(within(f).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(scritture()).toHaveLength(0);
  });
});

describe('Eliminare un ruolo senza persone', () => {
  it('cestino a due tocchi: DELETE /api/ruoli/VUOTO senza sostituto né «pesante», nessuna finestra', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await apriRuolo(user, 'Ruolo vuoto');
    await user.click(screen.getByRole('button', { name: /^Elimina il ruolo «Ruolo vuoto»/ }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(chiamate.filter((c) => c.metodo === 'DELETE').map((c) => c.url)).toEqual(['/api/ruoli/VUOTO']));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Ruolo vuoto/ })).toBeNull());
  });

  it('non resta il vecchio riquadro `.conferma`', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    await apriRuolo(user, 'Ruolo vuoto');
    await user.click(screen.getByRole('button', { name: /^Elimina il ruolo «Ruolo vuoto»/ }));
    expect(document.querySelector('.conferma')).toBeNull();
  });
});

describe('Eliminare un ruolo che ha persone (D5: finestra pesante con «Al suo posto»)', () => {
  const apriFinestra = async (user: ReturnType<typeof userEvent.setup>) => {
    await apriRuolo(user, 'Istruttore senior');
    await user.click(screen.getByRole('button', { name: 'Elimina il ruolo «Istruttore senior»…' }));
    return screen.findByRole('alertdialog');
  };

  it('il cestino finisce con i puntini, apre la finestra e chiede le conseguenze al server', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    expect(within(w).getByRole('heading').textContent).toBe('Eliminare il ruolo «Istruttore senior»?');
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'GET' && c.url.startsWith('/api/ruoli/ISTRUTTORE_SENIOR/eliminazione'))).toBe(true));
    expect(screen.queryByRole('button', { name: /Elimina\?/ })).toBeNull();
    expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
  });

  it('la tendina «Al suo posto» offre gli altri ruoli tranne Admin, più «Nessun ruolo»; non offre il ruolo stesso', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    const nomi = opzioni(within(w).getByRole('combobox', { name: /Al suo posto/ }));
    expect(nomi).toContain('Nessun ruolo');
    expect(nomi).toContain('Segreteria');
    expect(nomi).toContain('Ruolo vuoto');
    expect(nomi).not.toContain('Admin');
    expect(nomi).not.toContain('Istruttore senior');
  });

  it('la tendina sta tra il titolo e le conseguenze', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    await within(w).findAllByRole('listitem');
    const tit = within(w).getByRole('heading');
    const sel = within(w).getByRole('combobox', { name: /Al suo posto/ });
    const lista = within(w).getByRole('list');
    expect(tit.compareDocumentPosition(sel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sel.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('scegliendo un sostituto le conseguenze si aggiornano con quelle del server (GET …?sostituto=SEGRETERIA)', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    const sel = within(w).getByRole('combobox', { name: /Al suo posto/ });
    await user.selectOptions(sel, within(sel).getByRole('option', { name: 'Segreteria' }));
    await waitFor(() => expect(chiamate.some((c) => c.metodo === 'GET' && c.url.startsWith('/api/ruoli/ISTRUTTORE_SENIOR/eliminazione') && parametri(c.url).sostituto === 'SEGRETERIA')).toBe(true));
    await waitFor(() => expect(within(w).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      '9 persone passano a «Segreteria»', '3 persone hanno già «Segreteria»: tengono quello', '30 assegnazioni passate restano nello storico con il nome «Istruttore senior»',
    ]));
  });

  it('tornando a «Nessun ruolo» le conseguenze dicono che le persone perdono il ruolo (GET senza sostituto)', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    const sel = within(w).getByRole('combobox', { name: /Al suo posto/ });
    await user.selectOptions(sel, within(sel).getByRole('option', { name: 'Segreteria' }));
    await waitFor(() => expect(within(w).getAllByRole('listitem')[0].textContent).toBe('9 persone passano a «Segreteria»'));
    await user.selectOptions(sel, within(sel).getByRole('option', { name: 'Nessun ruolo' }));
    await waitFor(() => expect(within(w).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      '12 persone perdono il ruolo «Istruttore senior»', '2 persone restano senza nessun ruolo: non vedono più il gestionale',
      '30 assegnazioni passate restano nello storico con il nome «Istruttore senior»',
    ]));
  });

  it('confermando con il sostituto: UNA sola DELETE …?sostituto=SEGRETERIA&pesante=true e nessuna POST di assegnazioni', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    const sel = within(w).getByRole('combobox', { name: /Al suo posto/ });
    await user.selectOptions(sel, within(sel).getByRole('option', { name: 'Segreteria' }));
    await waitFor(() => expect(within(w).getAllByRole('listitem')[0].textContent).toBe('9 persone passano a «Segreteria»'));
    const rosso = within(w).getByRole('button', { name: /^Elimina il ruolo( \(\d\))?$/ });
    await waitFor(() => expect(rosso).toBeEnabled(), { timeout: 7000 });
    await user.click(rosso);
    await waitFor(() => expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(1));
    const d = chiamate.filter((c) => c.metodo === 'DELETE')[0];
    expect(d.url.split('?')[0]).toBe('/api/ruoli/ISTRUTTORE_SENIOR');
    expect(parametri(d.url)).toEqual({ sostituto: 'SEGRETERIA', pesante: 'true' });
    expect(chiamate.filter((c) => c.metodo === 'POST')).toHaveLength(0);
    expect(scritture()).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  }, 15000);

  it('dopo l\'eliminazione: messaggio ««X» eliminato: 12 persone hanno ora «Segreteria».», lista ricaricata, sessione riletta', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    const sel = within(w).getByRole('combobox', { name: /Al suo posto/ });
    await user.selectOptions(sel, within(sel).getByRole('option', { name: 'Segreteria' }));
    await waitFor(() => expect(within(w).getAllByRole('listitem')[0].textContent).toBe('9 persone passano a «Segreteria»'));
    const rosso = within(w).getByRole('button', { name: /^Elimina il ruolo( \(\d\))?$/ });
    await waitFor(() => expect(rosso).toBeEnabled(), { timeout: 7000 });
    await user.click(rosso);
    expect(await screen.findByText('«Istruttore senior» eliminato: 12 persone hanno ora «Segreteria».')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Istruttore senior/ })).toBeNull());
    expect(chiamate.filter((c) => c.metodo === 'GET' && c.url === '/api/me').length).toBeGreaterThanOrEqual(1);
    expect(chiamate.filter((c) => c.metodo === 'GET' && c.url === '/api/ruoli').length).toBeGreaterThanOrEqual(2);
  }, 15000);

  it('«Nessun ruolo»: la DELETE non porta il sostituto', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    const sel = within(w).getByRole('combobox', { name: /Al suo posto/ });
    await user.selectOptions(sel, within(sel).getByRole('option', { name: 'Segreteria' }));
    await user.selectOptions(sel, within(sel).getByRole('option', { name: 'Nessun ruolo' }));
    await waitFor(() => expect(within(w).getAllByRole('listitem')[0].textContent).toBe('12 persone perdono il ruolo «Istruttore senior»'));
    const rosso = within(w).getByRole('button', { name: /^Elimina il ruolo( \(\d\))?$/ });
    await waitFor(() => expect(rosso).toBeEnabled(), { timeout: 7000 });
    await user.click(rosso);
    await waitFor(() => expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(1));
    const d = chiamate.filter((c) => c.metodo === 'DELETE')[0];
    expect(parametri(d.url).sostituto).toBeUndefined();
    expect(parametri(d.url).pesante).toBe('true');
  }, 15000);

  it('«Annulla» non cancella né assegna niente', async () => {
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    const sel = within(w).getByRole('combobox', { name: /Al suo posto/ });
    await user.selectOptions(sel, within(sel).getByRole('option', { name: 'Segreteria' }));
    await user.click(within(w).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(scritture()).toHaveLength(0);
  });

  it('se l\'eliminazione è bloccata: messaggio a due righe e pulsante rosso spento anche dopo i 5 secondi', async () => {
    bloccata = true;
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    await within(w).findByText(/è il ruolo che ti fa gestire i ruoli\./);
    expect(within(w).getByText(/Scegli al suo posto un ruolo con «Ruoli e permessi»/)).toBeTruthy();
    const grassetti = [...w.querySelectorAll('b, strong')].map((e) => e.textContent?.trim());
    expect(grassetti.join('|')).toContain('Non si può eliminare così:');
    const rosso = within(w).getByRole('button', { name: /^Elimina il ruolo/ });
    expect(rosso).toBeDisabled();
    await new Promise((r) => setTimeout(r, 5600));
    expect(within(w).getByRole('button', { name: /^Elimina il ruolo/ })).toBeDisabled();
    expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
  }, 15000);

  it('un 409 del server alla conferma lascia la finestra aperta con il messaggio', async () => {
    forzate['DELETE /api/ruoli/ISTRUTTORE_SENIOR?pesante=true'] = { status: 409, corpo: { detail: 'Non si può eliminare così: è il ruolo che ti fa gestire i ruoli.\nScegli al suo posto un ruolo con «Ruoli e permessi».' } };
    const user = userEvent.setup();
    render(Ruoli);
    const w = await apriFinestra(user);
    await within(w).findAllByRole('listitem');
    const rosso = within(w).getByRole('button', { name: /^Elimina il ruolo( \(\d\))?$/ });
    await waitFor(() => expect(rosso).toBeEnabled(), { timeout: 7000 });
    await user.click(rosso);
    await within(w).findByText(/è il ruolo che ti fa gestire i ruoli\./);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Istruttore senior/ })).toBeTruthy();
  }, 15000);
});
