import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Me, type Postazione, type Richiesta, type Turno } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Approva from './Approva.svelte';

/** Richieste: barra di pagina, riga «da decidere · da coprire», un solo messaggio nel dettaglio, stati vuoti. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['APPROVAZIONI'], admin: false, deveCambiarePassword: false };
const postazioni: Postazione[] = [{ id: 'm1', nome: 'Spogliatoio M · Postazione 1', mansione: 'Assistente spogliatoio', impiantoId: 'i' }];
const turno: Turno = {
  id: 't1', data: '2026-11-18', inizio: '16:00', fine: '19:00', ore: 3, impiantoId: 'i', postazioneId: 'm1', mansione: 'Assistente spogliatoio',
  postazione: 'Spogliatoio M · Postazione 1', stato: 'PIANIFICATO', note: null, persona: { id: 'l', nome: 'Luca Bianchi' },
};
const richiesta: Richiesta = {
  id: 'r1', tipo: 'SOSTITUZIONE', stato: 'IN_ATTESA_COLLEGA', turno, turnoCollega: null, richiedente: { id: 'l', nome: 'Luca Bianchi' }, collega: null,
  nuovoInizio: null, nuovoFine: null, messaggio: null, creataIl: '2026-11-16T10:00:00Z', decisaIl: null, notaDecisione: null, propostaDa: null,
};

const larga0 = schermo.larga;
beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  schermo.larga = true;
  vi.spyOn(api, 'postazioni').mockResolvedValue(postazioni);
  vi.spyOn(api, 'turniTutti').mockResolvedValue([turno]);
  vi.spyOn(api, 'candidati').mockResolvedValue([]);
  location.hash = '#/approva';
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  schermo.larga = larga0;
});

describe('Richieste – barra e righe', () => {
  it('titolo nella barra e riga «da decidere · da coprire» sotto', async () => {
    vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([richiesta]);
    render(Approva);
    expect(screen.getByRole('heading', { level: 1, name: 'Richieste' }).closest('header')).not.toBeNull();
    expect(await screen.findByText('0 da decidere · 1 da coprire')).toBeInTheDocument();
  });

  it('senza richieste: «Nessuna richiesta.» è uno stato vuoto in una card; mentre carica «Carico…»', async () => {
    vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([]);
    render(Approva);
    expect(screen.getAllByText('Carico…').length).toBeGreaterThan(0);
    const riga = (await screen.findByText('Nessuna richiesta.')).closest('.stato-vuoto');
    expect(riga?.parentElement).toHaveClass('card');
  });

  it('sul telefono «Nessuna richiesta.» è lo stesso stato vuoto', async () => {
    schermo.larga = false;
    vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([]);
    render(Approva);
    expect((await screen.findByText('Nessuna richiesta.')).closest('.stato-vuoto')).not.toBeNull();
  });
});

describe('Richieste – un solo messaggio', () => {
  it('«Lascia scoperto» scrive l\'esito in cima alla pagina (la richiesta è uscita), uno solo; scegliere un\'altra richiesta lo toglie', async () => {
    const altra: Richiesta = { ...richiesta, id: 'r2', turno: { ...turno, id: 't2', data: '2026-11-19' } };
    const lista = vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([richiesta, altra]);
    vi.spyOn(api, 'senzaSostituto').mockImplementation(async () => { lista.mockResolvedValue([altra]); return undefined as never; });
    render(Approva);
    await fireEvent.click(await screen.findByRole('button', { name: 'Lascia scoperto' }));
    const ok = await screen.findByText(/Il turno resta da assegnare/);
    expect(ok.closest('.dettaglio')).toBeNull();
    expect(document.querySelectorAll('.msg')).toHaveLength(1);
    expect(document.querySelector('.msg.err')).toBeNull();
    await fireEvent.click(document.querySelector('.elenco button') as HTMLElement);
    await waitFor(() => expect(screen.queryByText(/Il turno resta da assegnare/)).toBeNull());
  });

  it('l\'ultima richiesta: l\'esito resta visibile anche con l\'elenco vuoto', async () => {
    const lista = vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([richiesta]);
    vi.spyOn(api, 'senzaSostituto').mockImplementation(async () => { lista.mockResolvedValue([]); return undefined as never; });
    render(Approva);
    await fireEvent.click(await screen.findByRole('button', { name: 'Lascia scoperto' }));
    expect(await screen.findByText(/Il turno resta da assegnare/)).toBeInTheDocument();
    expect(screen.getByText('Nessuna richiesta.')).toBeInTheDocument();
  });

  it('azione riuscita ma elenco non aggiornato: l\'esito c\'è, come avviso su due righe', async () => {
    const lista = vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([richiesta]);
    vi.spyOn(api, 'senzaSostituto').mockImplementation(async () => { lista.mockRejectedValue(new ErroreApi(500, 'Errore del server.')); return undefined as never; });
    render(Approva);
    await fireEvent.click(await screen.findByRole('button', { name: 'Lascia scoperto' }));
    const m = (await screen.findByText(/Non riesco ad aggiornare l'elenco/)).closest('.msg')!;
    expect(m.textContent).toContain('Il turno resta da assegnare');
    expect(m.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(m.querySelectorAll('b')).toHaveLength(1); // solo l'avviso ha l'attacco in grassetto: il «fatto» è normale
    expect(document.querySelectorAll('.msg')).toHaveLength(1);
  });

  it('«Proponi comunque» ripete con true; «Lascia stare» non chiama niente', async () => {
    vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([richiesta]);
    vi.spyOn(api, 'candidati').mockResolvedValue([{ persona: { id: 'g', nome: 'Giulia Conti' }, occupato: null }]);
    const proponi = vi.spyOn(api, 'proponi').mockRejectedValueOnce(new ErroreApi(409, 'Attenzione: Giulia ha già un turno.\nPuoi confermare lo stesso: si accavallano.', true)).mockRejectedValueOnce(new ErroreApi(409, 'Attenzione: Giulia ha già un turno.\nPuoi confermare lo stesso: si accavallano.', true)).mockResolvedValue(undefined as never);
    render(Approva);
    await fireEvent.click(await screen.findByRole('radio', { name: /Giulia Conti/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Proponi a Giulia' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Lascia stare' }));
    expect(proponi).toHaveBeenCalledTimes(1);
    await fireEvent.click(screen.getByRole('button', { name: 'Proponi a Giulia' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Proponi comunque' }));
    await waitFor(() => expect(proponi).toHaveBeenCalledTimes(3));
    expect(proponi).toHaveBeenLastCalledWith('r1', 'g', true);
  });

  it('un errore del server sta nel dettaglio su due righe', async () => {
    vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([richiesta]);
    vi.spyOn(api, 'senzaSostituto').mockRejectedValue(new ErroreApi(400, 'Non si può lasciare scoperto: il turno è già passato.\nPuoi annullarlo: dalla pianificazione.'));
    render(Approva);
    await fireEvent.click(await screen.findByRole('button', { name: 'Lascia scoperto' }));
    const errore = await screen.findByRole('alert');
    expect(errore.closest('.dettaglio')).not.toBeNull();
    expect(errore.querySelectorAll('b')).toHaveLength(2);
  });
});

describe('Richieste – pulsanti e scelte del design system', () => {
  const candidati = [
    { persona: { id: 'g', nome: 'Giulia Conti' }, occupato: null },
    { persona: { id: 'm', nome: 'Marco Sironi' }, occupato: '16:00–19:00' },
  ];

  it('«Lascia scoperto» è btn-sm secondario con l\'icona; «Proponi a un collega» senza i puntini', async () => {
    vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([richiesta]);
    render(Approva);
    const l = await screen.findByRole('button', { name: 'Lascia scoperto' });
    expect(l).toHaveClass('btn', 'btn-sm', 'btn-secondary');
    expect(l.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Proponi a un collega' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Proponi a…/ })).toBeNull();
  });

  it('«Mostra anche chi è già in turno» ha aria-expanded e la freccia, e mostra gli occupati', async () => {
    vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([richiesta]);
    vi.spyOn(api, 'candidati').mockResolvedValue(candidati);
    render(Approva);
    await screen.findByRole('radio', { name: /Giulia Conti/ });
    const b = screen.getByRole('button', { name: 'Mostra anche chi è già in turno (1)' });
    expect(b).toHaveClass('btn-sm', 'btn-quieto');
    expect(b).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('radio', { name: /Marco Sironi/ })).toBeNull();
    await fireEvent.click(b);
    expect(screen.getByRole('button', { name: 'Nascondi chi è già in turno' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('radio', { name: /Marco Sironi/ })).toBeInTheDocument();
  });

  it('la richiesta e il candidato scelti hanno `.scelto`, non la barra laterale', async () => {
    vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([richiesta]);
    vi.spyOn(api, 'candidati').mockResolvedValue(candidati);
    render(Approva);
    const voce = await waitFor(() => {
      const v = document.querySelector('.elenco > button.scelto');
      expect(v).not.toBeNull();
      return v!;
    });
    expect(voce).toHaveAttribute('aria-pressed', 'true');
    const g = await screen.findByRole('radio', { name: /Giulia Conti/ });
    expect(g).not.toHaveClass('scelto');
    await fireEvent.click(g);
    expect(g).toHaveClass('scelto');
  });

  it('sul telefono il foglio ha il titolo con verbo e oggetto e il principale è btn-accent', async () => {
    schermo.larga = false;
    vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([richiesta]);
    render(Approva);
    await fireEvent.click(await screen.findByRole('button', { name: 'Proponi a…' }));
    const f = await screen.findByRole('dialog');
    expect(f).toHaveAccessibleName('Decidi la sostituzione di mer 18/11');
    expect(f.querySelector('.azioni .btn-accent')).not.toBeNull();
    expect(f.querySelector('.btn-primary')).toBeNull();
  });

  it('nessun .mini-btn nella pagina', async () => {
    vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([richiesta]);
    vi.spyOn(api, 'candidati').mockResolvedValue(candidati);
    render(Approva);
    await screen.findByRole('radio', { name: /Giulia Conti/ });
    expect(document.querySelector('.mini-btn')).toBeNull();
  });
});
