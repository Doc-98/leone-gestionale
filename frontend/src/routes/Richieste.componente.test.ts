import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Me, type Richiesta, type Turno } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Richieste from './Richieste.svelte';
import sorgente from './Richieste.svelte?raw';

/** Le mie richieste: barra con vista, schede con conto, pulsanti delle card, messaggio nella card, stati vuoti. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'io', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: [], admin: false, deveCambiarePassword: false };
const turno = (data: string, inizio = '15:00:00', fine = '18:00:00'): Turno => ({
  id: `t${data}${inizio}`, data, inizio, fine, ore: 3, impiantoId: 'i', postazioneId: 'p', mansione: 'Assistente', postazione: 'Spogliatoio M · postazione 2',
  stato: 'PIANIFICATO', note: null, persona: null,
});
const richiesta = (o: Partial<Richiesta>): Richiesta => ({
  id: 'r', tipo: 'SOSTITUZIONE', stato: 'IN_ATTESA_COLLEGA', turno: turno('2026-11-19'), turnoCollega: null, richiedente: { id: 'luca', nome: 'Luca Bianchi' },
  collega: null, nuovoInizio: null, nuovoFine: null, messaggio: null, creataIl: '2026-11-10T09:00:00Z', decisaIl: null, notaDecisione: null, propostaDa: null, ...o,
});

const perTe = richiesta({ id: 'pt', collega: { id: 'io', nome: 'Sara Prova' } });
const daCoprire = richiesta({ id: 'dc', richiedente: { id: 'marta', nome: 'Marta Ricci' }, turno: turno('2026-11-20') });
const mia = richiesta({ id: 'mia', richiedente: { id: 'io', nome: 'Sara Prova' }, turno: turno('2026-11-23') });
const conclusa = (n: number) => richiesta({ id: `c${n}`, richiedente: { id: 'io', nome: 'Sara Prova' }, stato: 'APPROVATA', collega: { id: 'luca', nome: 'Luca Bianchi' },
  turno: turno(`2026-10-${String(10 + n).padStart(2, '0')}`), decisaIl: `2026-10-${String(10 + n).padStart(2, '0')}T10:00:00Z` });

let mie: Richiesta[];
let aperte: Richiesta[];
beforeEach(() => {
  mie = [perTe, mia];
  aperte = [daCoprire];
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'richiesteMie').mockImplementation(async () => mie);
  vi.spyOn(api, 'richiesteAperte').mockImplementation(async () => aperte);
  vi.spyOn(api, 'turniMiei').mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const passaAlleSchede = async () => {
  await waitFor(() => expect(screen.queryByText('Carico…')).toBeNull());
  const vista = screen.getByRole('group', { name: 'Come mostrare le richieste' });
  await fireEvent.click(within(vista).getByRole('button', { name: 'A schede' }));
};

describe('Le mie richieste – barra e vista', () => {
  it('la vista è un segmentato a due opzioni nella barra di pagina, e la scelta resta', async () => {
    render(Richieste);
    expect(screen.getByRole('heading', { level: 1, name: 'Le mie richieste' })).toBeInTheDocument();
    const vista = await screen.findByRole('group', { name: 'Come mostrare le richieste' });
    expect(vista.closest('header')).not.toBeNull();
    expect(vista).toHaveClass('seg');
    expect(within(vista).getAllByRole('button').map((b) => b.textContent)).toEqual(['Tutto in una pagina', 'A schede']);
    await passaAlleSchede();
    expect(localStorage.getItem('leone:a1:richieste.vista')).toBe('schede');
    expect(await screen.findByRole('tablist', { name: 'Quali richieste' })).toBeInTheDocument();
  });

  it('niente rotella, niente pannello di chip e niente paragrafo «La scelta resta…»', async () => {
    render(Richieste);
    await screen.findByRole('group', { name: 'Come mostrare le richieste' });
    expect(screen.queryByRole('button', { name: /Scegli come mostrare/ })).toBeNull();
    expect(screen.queryByText(/La scelta resta/)).toBeNull();
  });
});

describe('Le mie richieste – schede con conto', () => {
  it('le quattro schede portano il conto: «Per te» ambra, «Da coprire» e «Le mie» neutri', async () => {
    render(Richieste);
    await passaAlleSchede();
    const tabs = within(await screen.findByRole('tablist', { name: 'Quali richieste' })).getAllByRole('tab');
    expect(tabs.map((t) => t.firstChild?.textContent)).toEqual(['Per te', 'Da coprire', 'Le mie', 'Storico']);
    expect(tabs[0].querySelector('.sc-segno')).toHaveClass('warn');
    expect(tabs[0].querySelector('.sc-segno')?.textContent).toBe('1');
    expect(tabs[1].querySelector('.sc-segno')).not.toHaveClass('warn');
    expect(tabs[2].querySelector('.sc-segno')?.textContent).toBe('1');
    expect(tabs[3].querySelector('.sc-segno')).toBeNull();
  });

  it('nella vista a pagina il conto di «Per te» è un .tag.t-warn e quello degli altri un .tag.t-neutro', async () => {
    render(Richieste);
    const titolo = await screen.findByRole('heading', { name: 'Per te' });
    expect(titolo.parentElement!.querySelector('.tag')).toHaveClass('t-warn');
    const coprire = screen.getByRole('heading', { name: 'Turni da coprire' });
    expect(coprire.parentElement!.querySelector('.tag')).toHaveClass('t-neutro');
  });

  it('la spiegazione di ogni scheda sta nel fumetto «i», non in un paragrafo', async () => {
    render(Richieste);
    await passaAlleSchede();
    expect(await screen.findByRole('button', { name: 'Spiega le richieste per te' })).toBeInTheDocument();
    expect(screen.queryByText(/rispondi, poi decide il coordinatore/)).toBeNull();
    await fireEvent.click(screen.getByRole('tab', { name: /Da coprire/ }));
    expect(screen.getByRole('button', { name: 'Spiega i turni da coprire' })).toBeInTheDocument();
  });
});

describe('Le mie richieste – pulsanti delle card', () => {
  it('«Accetto» e «Lo copro io» sono uguali (btn-sm btn-accent), «Non posso» è secondario: nessun btn-primary', async () => {
    render(Richieste);
    const accetto = await screen.findByRole('button', { name: 'Accetto' });
    const copro = screen.getByRole('button', { name: 'Lo copro io' });
    for (const b of [accetto, copro]) expect(b).toHaveClass('btn', 'btn-sm', 'btn-accent');
    expect(screen.getByRole('button', { name: 'Non posso' })).toHaveClass('btn', 'btn-sm', 'btn-secondary');
    expect(document.querySelector('.btn-primary')).toBeNull();
  });

  it('«Annulla la richiesta» è btn-sm secondario con icona; il primo tocco chiede «Annulla?» (rosso) con «Torna indietro» accanto', async () => {
    const annulla = vi.spyOn(api, 'annullaRichiesta').mockResolvedValue(undefined as never);
    render(Richieste);
    const b = await screen.findByRole('button', { name: 'Annulla la richiesta' });
    expect(b).toHaveClass('btn', 'btn-sm', 'btn-secondary');
    expect(b.querySelector('svg')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Torna indietro' })).toBeNull();
    await fireEvent.click(b);
    expect(annulla).not.toHaveBeenCalled();
    const armato = screen.getByRole('button', { name: /Annulla\?/ });
    expect(armato).toHaveClass('conf-armata');
    expect(screen.getByRole('button', { name: 'Torna indietro' })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Torna indietro' }));
    expect(screen.queryByRole('button', { name: 'Torna indietro' })).toBeNull();
    expect(annulla).not.toHaveBeenCalled();
  });

  it('il secondo tocco annulla davvero', async () => {
    const annulla = vi.spyOn(api, 'annullaRichiesta').mockResolvedValue(undefined as never);
    render(Richieste);
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla la richiesta' }));
    await fireEvent.click(screen.getByRole('button', { name: /Annulla\?/ }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('mia'));
  });

  it('«Nuova richiesta» è un btn-sm secondario con la freccia verso I miei turni, testo corto', async () => {
    render(Richieste);
    const a = await screen.findByRole('link', { name: 'Nuova richiesta dai miei turni' });
    expect(a).toHaveClass('btn', 'btn-sm', 'btn-secondary');
    expect(a).toHaveAttribute('href', '#/turni');
    expect(a.textContent).toBe('Dai miei turni');
  });
});

describe('Le mie richieste – messaggio nella card', () => {
  it('un errore del backend compare nella card dove si è agito, su due righe con l\'attacco in grassetto', async () => {
    vi.spyOn(api, 'accetta').mockRejectedValue(new ErroreApi(409, 'Non puoi coprirlo: hai già un turno in quell\'orario.\nScegline un altro.'));
    render(Richieste);
    await fireEvent.click(await screen.findByRole('button', { name: 'Lo copro io' }));
    const msg = await screen.findByTestId('messaggio');
    expect(msg.closest('article')).toHaveTextContent('Marta Ricci');
    expect(msg.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(msg.querySelector('b')?.textContent).toContain('Non puoi coprirlo');
    expect(document.querySelectorAll('[role="alert"], .msg')).toHaveLength(1);
  });

  it('un «fatto» è un solo messaggio, nella card se la richiesta c\'è ancora', async () => {
    vi.spyOn(api, 'rifiuta').mockImplementation(async () => { mie = [mia]; return undefined as never; });
    render(Richieste);
    await fireEvent.click(await screen.findByRole('button', { name: 'Non posso' }));
    expect(await screen.findByText(/Hai risposto che non puoi/)).toBeInTheDocument();
    expect(document.querySelectorAll('.msg')).toHaveLength(1);
    // la richiesta non c'è più: il messaggio sta sopra l'elenco, non dentro una card
    expect(screen.getByText(/Hai risposto che non puoi/).closest('article')).toBeNull();
  });

  it('il messaggio non è forzato verde: usa il «fatto» del sistema (.msg.ok)', async () => {
    vi.spyOn(api, 'accetta').mockResolvedValue(undefined as never);
    render(Richieste);
    await fireEvent.click(await screen.findByRole('button', { name: 'Lo copro io' }));
    const m = await screen.findByText('Grazie! Ora decide il coordinatore.');
    expect(m).toHaveClass('msg', 'ok');
  });

  it('se le richieste non si caricano resta solo il messaggio, senza elenchi vuoti', async () => {
    vi.spyOn(api, 'richiesteMie').mockRejectedValue(new Error('giù'));
    render(Richieste);
    expect(await screen.findByTestId('messaggio')).toHaveTextContent('Non riesco a caricare le richieste.');
    expect(screen.queryByText('Nessuna richiesta.')).toBeNull();
  });
});

describe('Le mie richieste – stati vuoti e caricamento', () => {
  it('mentre carica c\'è «Carico…» in una StatoVuoto', async () => {
    vi.spyOn(api, 'richiesteMie').mockReturnValue(new Promise(() => {}));
    render(Richieste);
    expect(screen.getByRole('status')).toHaveTextContent('Carico…');
    expect(screen.getByRole('status').closest('.stato-vuoto')).not.toBeNull();
  });

  it('senza richieste ogni sezione dice «Nessuna richiesta.» (corto, con punto), mai «…»', async () => {
    mie = [];
    aperte = [];
    render(Richieste);
    await waitFor(() => expect(screen.getAllByText('Nessuna richiesta.')).toHaveLength(3));
    expect(screen.queryByText('…')).toBeNull();
    for (const t of screen.getAllByText('Nessuna richiesta.')) expect(t.closest('.stato-vuoto')).not.toBeNull();
  });

  it('anche nelle schede il vuoto è una StatoVuoto', async () => {
    mie = [];
    aperte = [];
    render(Richieste);
    await passaAlleSchede();
    await waitFor(() => expect(screen.getByText('Nessuna richiesta.').closest('.stato-vuoto')).not.toBeNull());
  });
});

describe('Le mie richieste – tipo, esito, avatar e «Mostra tutto»', () => {
  it('il tipo è un .tag.t-neutro e l\'esito una .pill (ambra se aspetta): niente classi verdi o rosse', async () => {
    render(Richieste);
    await screen.findByText('Accetto');
    const card = screen.getAllByText('Sostituzione', { selector: '.tag' })[1].closest('article')!;
    expect(card.querySelector('.tag')).toHaveClass('t-neutro');
    expect(card.querySelector('.pill')).toHaveClass('warn');
    expect(screen.getByText('Sei libero')).toHaveClass('pill', 'cloro');
    expect(document.querySelector('.stato, .libero, .passa, .ferma')).toBeNull();
  });

  it('l\'avatar di «Per te» è neutro (surface-sunken con ink)', async () => {
    const { container } = render(Richieste);
    await screen.findByText('Accetto');
    expect(container.querySelector('.avatar')).toHaveAttribute('aria-hidden', 'true');
    expect(sorgente).toMatch(/:global\(\.avatar\)[^{]*\{[^}]*surface-sunken/);
  });

  it('le richieste concluse oltre le prime tre si aprono con «Mostra tutto» e si richiudono con «Solo gli ultimi»', async () => {
    mie = [mia, ...[1, 2, 3, 4, 5].map(conclusa)];
    render(Richieste);
    const mostra = await screen.findByRole('button', { name: 'Mostra tutto' });
    expect(mostra).toHaveClass('btn', 'btn-sm', 'btn-quieto');
    expect(mostra).toHaveAttribute('aria-expanded', 'false');
    const conclusi = () => document.querySelectorAll('.conclusa').length;
    expect(conclusi()).toBe(3);
    await fireEvent.click(mostra);
    expect(conclusi()).toBe(5);
    const solo = screen.getByRole('button', { name: 'Solo gli ultimi' });
    expect(solo).toHaveAttribute('aria-expanded', 'true');
    await fireEvent.click(solo);
    expect(conclusi()).toBe(3);
  });

  it('i titoli delle sezioni sono .titolo-card', async () => {
    render(Richieste);
    for (const n of ['Per te', 'Turni da coprire', 'Le tue richieste']) expect((await screen.findByRole('heading', { name: n })).className).toContain('titolo-card');
  });
});

describe('Le mie richieste – correzioni della revisione', () => {
  it('vista a pagina: dopo l\'annullamento «Richiesta annullata.» resta nella card della richiesta annullata', async () => {
    vi.spyOn(api, 'annullaRichiesta').mockImplementation(async () => { mie = [perTe, { ...mia, stato: 'ANNULLATA' }]; return undefined as never; });
    render(Richieste);
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla la richiesta' }));
    await fireEvent.click(screen.getByRole('button', { name: /Annulla\?/ }));
    const m = await screen.findByText('Richiesta annullata.');
    expect(m.closest('.conclusa')).not.toBeNull();
  });

  it('«Torna indietro» si raggiunge con Tab senza disarmare, e con Invio disarma', async () => {
    const annulla = vi.spyOn(api, 'annullaRichiesta').mockResolvedValue(undefined as never);
    render(Richieste);
    await userEvent.click(await screen.findByRole('button', { name: 'Annulla la richiesta' }));
    expect(screen.getByRole('button', { name: /Annulla\?/ })).toHaveClass('conf-armata');
    await userEvent.tab();
    const torna = screen.getByRole('button', { name: 'Torna indietro' });
    expect(torna).toHaveFocus();
    expect(screen.getByRole('button', { name: /Annulla\?/ })).toHaveClass('conf-armata');
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('button', { name: 'Torna indietro' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Annulla la richiesta' })).not.toHaveClass('conf-armata');
    expect(annulla).not.toHaveBeenCalled();
  });

  it('le icone delle righe a schede non sono ambra', async () => {
    const { container } = render(Richieste);
    await passaAlleSchede();
    await screen.findByRole('tablist');
    expect(container.querySelector('.ico.warn-i')).toBeNull();
  });

  it('cambiando scheda il messaggio sparisce', async () => {
    vi.spyOn(api, 'accetta').mockRejectedValue(new ErroreApi(409, 'No.\nRiprova.'));
    render(Richieste);
    await passaAlleSchede();
    await fireEvent.click(await screen.findByRole('tab', { name: /Da coprire/ }));
    await fireEvent.click(await screen.findByRole('button', { name: /sei libero|mar|ven|gio|sab|lun|mer|dom/i }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Lo copro io' }));
    expect(await screen.findByTestId('messaggio')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('tab', { name: /Le mie/ }));
    expect(screen.queryByTestId('messaggio')).toBeNull();
  });

  it('azione riuscita ma ricaricamento fallito: l\'esito resta, con l\'errore come avviso su un\'altra riga', async () => {
    vi.spyOn(api, 'accetta').mockImplementation(async () => { vi.spyOn(api, 'richiesteMie').mockRejectedValue(new Error('giù')); return undefined as never; });
    render(Richieste);
    await fireEvent.click(await screen.findByRole('button', { name: 'Lo copro io' }));
    const m = await screen.findByText(/Non riesco a ricaricare le richieste/);
    expect(m.closest('p')).toHaveTextContent('Grazie! Ora decide il coordinatore.');
    expect(m.closest('article')).not.toBeNull();
  });
});
