import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Corso, type ElencoIscritti, type Lezione, type SpazioPiano } from '../lib/api';
import SchedaCorso from './SchedaCorso.svelte';

/** La scheda del corso (blocco 7, Piscina, lotto 1): schede con le frecce, un solo principale, righe «Aggiungi…», fuoco nel menu rapido. Dati inventati. */
const spazi: SpazioPiano[] = [
  { id: 'v1', impiantoId: 'i1', nome: 'Vasca grande', tipo: 'VASCA', padreId: null, assetto: null },
  { id: 'c1', impiantoId: 'i1', nome: 'Corsia 1', tipo: 'CORSIA', padreId: 'v1', assetto: 6 },
  { id: 'c2', impiantoId: 'i1', nome: 'Corsia 2', tipo: 'CORSIA', padreId: 'v1', assetto: 6 },
];
const lezione = (id: string, giorno: number, extra: Partial<Lezione> = {}): Lezione => ({
  id, giornoSettimana: giorno, inizio: '17:00:00', fine: '17:45:00', validaDal: '2026-09-01', validaAl: null, spazi: ['c1'], istruttore: null, istruttori: [],
  cadenza: 'SETTIMANALE', posti: 8, iscritti: 3, inAttesa: 0, ...extra, iniziato: extra.iniziato ?? false,
});
const corso = (lezioni: Lezione[]): Corso => ({
  id: 'k1', impiantoId: 'i1', nome: 'Delfini', tipo: 'SCUOLA_NUOTO', livello: null, etaDa: null, etaA: null,
  istruttore: { id: 'p1', nome: 'Marta Esempio' }, istruttori: [{ id: 'p1', nome: 'Marta Esempio' }], note: null, attivo: true, colore: null, lezioni, livelloSuccessivoId: null,
});
const monta = (lezioni: Lezione[], gestore = true) =>
  render(SchedaCorso, { props: { corso: corso(lezioni), corsi: [], spazi, fasce: [], personale: [], gestore, ricarica: async () => {} } });

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('SchedaCorso – schede', () => {
  it('Turni · Lista d\'attesa · Dettagli sono le `Schede` comuni, con i segni e le frecce', async () => {
    monta([lezione('l1', 1), lezione('l2', 3, { inAttesa: 2 })]);
    const lista = screen.getByRole('tablist', { name: 'Sezioni del corso' });
    const tab = () => within(lista).getAllByRole('tab');
    expect(tab().map((t) => t.textContent?.replace(/\s+/g, '').trim())).toEqual(['Turni2', "Listad'attesa2", 'Dettagli']);
    expect(tab()[0]).toHaveAttribute('aria-selected', 'true');
    tab()[0].focus();
    await fireEvent.keyDown(lista, { key: 'ArrowRight' });
    expect(tab()[1]).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('Settimana tipo')).toBeNull();
    expect(screen.getByRole('heading', { name: "Lista d'attesa" })).toBeInTheDocument();
    await fireEvent.keyDown(lista, { key: 'End' });
    expect(tab()[2]).toHaveAttribute('aria-selected', 'true');
  });

  it('la scheda aperta si ricorda per la volta dopo', async () => {
    const { unmount } = monta([lezione('l1', 1)]);
    await fireEvent.click(screen.getByRole('tab', { name: /Dettagli/ }));
    unmount();
    monta([lezione('l1', 1)]);
    expect(screen.getByRole('tab', { name: /Dettagli/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('«Modifica il corso…» porta alla scheda Dettagli', async () => {
    monta([lezione('l1', 1)]);
    await fireEvent.click(screen.getByRole('button', { name: 'Modifica il corso…' }));
    expect(screen.getByRole('tab', { name: /Dettagli/ })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('SchedaCorso – un solo principale', () => {
  it('nel riassunto e nei turni non c\'è nessun btn-primary e «Aggiungi un turno…» è la riga in fondo alla card', () => {
    const { container } = monta([lezione('l1', 1)]);
    expect(container.querySelector('.btn-primary')).toBeNull();
    const riga = screen.getByRole('button', { name: 'Aggiungi un turno…' });
    expect(riga).toHaveClass('aggiungi-riga');
    expect(riga.closest('.card.turni')).not.toBeNull();
    // non c'è più il pulsante grande nel riassunto
    expect(container.querySelector('.riassunto')?.textContent).not.toContain('Aggiungi un turno');
  });

  it('chi non gestisce il corso non ha né la riga né «Modifica il corso…»', () => {
    monta([lezione('l1', 1)], false);
    expect(screen.queryByRole('button', { name: 'Aggiungi un turno…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Modifica il corso…' })).toBeNull();
  });

  it('il menu rapido ha un solo pulsante principale, «Aggiungi il turno» (btn-accent)', async () => {
    const { container } = monta([lezione('l1', 1)]);
    await fireEvent.click(screen.getByRole('button', { name: 'Aggiungi un turno martedì' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nuovo turno' });
    expect(within(dialogo).getByRole('button', { name: 'Aggiungi il turno' })).toHaveClass('btn-accent');
    expect(container.querySelectorAll('.btn-primary, .btn-accent')).toHaveLength(1);
  });
});

describe('SchedaCorso – il foglio del turno', () => {
  it('con «Impostazioni del turno» aperte il principale è «Salva il turno» e «Salva le presenze» è secondario', async () => {
    const elenco: ElencoIscritti = {
      lezioneId: 'l1', corsoId: 'k1', corso: 'Delfini', giornoSettimana: 1, inizio: '17:00:00', fine: '17:45:00', data: '2099-01-05', siTiene: true, posti: 8,
      iscritti: [{ iscrizioneId: 'i1', personaId: 'p1', nome: 'Ada', cognome: 'Esempio', dataNascita: null, eta: 7, dal: '2026-09-01', al: null, presente: null }],
      puoSegnarePresenze: true, puoIscrivere: true,
    };
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco);
    vi.spyOn(api, 'attesaDelTurno').mockResolvedValue([]);
    monta([lezione('l1', 1)]);
    await fireEvent.click(screen.getByRole('button', { name: /^lun 17:00–17:45/ }));
    const presenze = await screen.findByRole('button', { name: 'Salva le presenze' });
    expect(presenze).toHaveClass('btn-accent');
    const dettagli = document.querySelector('details.impostazioni') as HTMLDetailsElement;
    dettagli.open = true;
    dettagli.dispatchEvent(new Event('toggle'));
    await waitFor(() => expect(presenze).toHaveClass('btn-secondary'));
    expect(document.querySelectorAll('.btn-primary, .btn-accent')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Salva il turno' })).toHaveClass('btn-accent');
  });
});

describe('SchedaCorso – stati vuoti', () => {
  it('senza turni dice «Nessun turno.» in una riga di StatoVuoto, con la riga per aggiungerne', () => {
    monta([]);
    expect(screen.getByText('Nessun turno.')).toHaveClass('testo');
    expect(screen.getByRole('button', { name: 'Aggiungi un turno…' })).toBeInTheDocument();
  });

  it('senza lista d\'attesa dice «Nessuno in lista d\'attesa.»', async () => {
    monta([lezione('l1', 1)]);
    await fireEvent.click(screen.getByRole('tab', { name: /Lista d'attesa/ }));
    expect(screen.getByText("Nessuno in lista d'attesa.")).toHaveClass('testo');
  });

  it('i posti liberi con la lista d\'attesa sono pulsanti con la freccia e l\'orario breve', async () => {
    monta([lezione('l1', 1, { inAttesa: 1, iscritti: 3, posti: 8 })]);
    const pulsante = screen.getByRole('button', { name: 'lun 17:00 · 5 liberi' });
    expect(pulsante).toHaveClass('btn-sm');
    expect(pulsante.querySelector('svg')).not.toBeNull();
    expect(screen.getByText(/1 persona aspetta un posto/)).toBeInTheDocument();
  });
});

describe('SchedaCorso – menu rapido: il fuoco resta dentro', () => {
  it('all\'apertura il fuoco entra nel riquadro, Tab gira dentro, alla chiusura torna al pulsante', async () => {
    monta([lezione('l1', 1)]);
    const apri = screen.getByRole('button', { name: 'Aggiungi un turno martedì' });
    apri.focus();
    await fireEvent.click(apri);
    const dialogo = screen.getByRole('dialog', { name: 'Nuovo turno' });
    expect(dialogo.contains(document.activeElement)).toBe(true);
    // il fuoco è sul primo campo, non su «Chiudi»
    expect(document.activeElement).not.toBe(within(dialogo).getByRole('button', { name: 'Chiudi' }));
    expect(dialogo.querySelector('.rapido-corpo')?.contains(document.activeElement)).toBe(true);

    const fuocabili = [...dialogo.querySelectorAll<HTMLElement>('button:not([disabled]), input, select')].filter((el) => el.getAttribute('tabindex') !== '-1');
    const ultimo = fuocabili[fuocabili.length - 1];
    ultimo.focus();
    await fireEvent.keyDown(ultimo, { key: 'Tab' });
    expect(document.activeElement).toBe(fuocabili[0]);
    await fireEvent.keyDown(fuocabili[0], { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(ultimo);

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Nuovo turno' })).toBeNull();
    expect(document.activeElement).toBe(apri);
  });

  it('le chip degli istruttori e dei giorni hanno la ✓ quando sono accese', async () => {
    monta([lezione('l1', 1)]);
    await fireEvent.click(screen.getByRole('button', { name: 'Aggiungi un turno martedì' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nuovo turno' });
    const marta = within(dialogo).getByRole('button', { name: 'Marta Esempio' });
    expect(marta).toHaveAttribute('aria-pressed', 'true');
    expect(marta.querySelector('svg')).not.toBeNull();
    await fireEvent.click(marta);
    expect(marta.querySelector('svg')).toBeNull();
    await fireEvent.click(within(dialogo).getByRole('button', { name: 'Giorni scelti' }));
    const martedi = within(dialogo).getByRole('button', { name: 'martedì' });
    expect(martedi).toHaveAttribute('aria-pressed', 'true');
    expect(martedi.querySelector('svg')).not.toBeNull();
    expect(within(dialogo).getByRole('button', { name: 'mercoledì' }).querySelector('svg')).toBeNull();
  });
});
