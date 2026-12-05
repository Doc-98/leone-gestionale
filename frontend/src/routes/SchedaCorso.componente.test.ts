import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Corso, type ElencoIscritti, type Lezione, type SpazioPiano } from '../lib/api';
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

  it('«Modifica il corso…» apre il modulo del corso in un foglio, non cambia scheda', async () => {
    monta([lezione('l1', 1)]);
    await fireEvent.click(screen.getByRole('button', { name: 'Modifica il corso…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Modifica il corso · Delfini' });
    expect(within(foglio).getByRole('button', { name: 'Salva il corso' })).toHaveClass('btn-accent');
    expect(within(foglio).getByRole('button', { name: 'Annulla' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Turni/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('la scheda Dettagli è in sola lettura anche per chi gestisce il corso: il modulo sta nel foglio', async () => {
    monta([lezione('l1', 1)]);
    await fireEvent.click(screen.getByRole('tab', { name: /Dettagli/ }));
    expect(screen.getByRole('heading', { name: 'Dettagli del corso' })).toBeInTheDocument();
    expect(document.querySelector('.dettagli form')).toBeNull();
  });
});

describe('SchedaCorso – la barra di pagina (blocco 7, lotto 2)', () => {
  it('il titolo è uno solo, nella barra; il ritorno è il pulsante-icona «Torna ai corsi» e non c\'è più il link «Corsi»', () => {
    monta([lezione('l1', 1)]);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Delfini' })).toBeInTheDocument();
    const torna = screen.getByRole('link', { name: 'Torna ai corsi' });
    expect(torna).toHaveAttribute('href', '#/corsi');
    expect(torna).toHaveClass('azione', 'cornice');
    expect(screen.queryByRole('link', { name: 'Corsi' })).toBeNull();
    expect(document.querySelector('.riassunto h1')).toBeNull();
  });

  it('il messaggio di chi ci ha portato qui è uno solo, nella card sopra le schede, e sparisce cambiando scheda', async () => {
    render(SchedaCorso, { props: { corso: corso([lezione('l1', 1)]), corsi: [], spazi, fasce: [], personale: [], gestore: true, ricarica: async () => {}, messaggioIniziale: 'Corso creato: ora aggiungi i turni.' } });
    expect(screen.getAllByTestId('messaggio').filter((n) => n.classList.contains('msg'))).toHaveLength(1);
    expect(screen.getByText('Corso creato: ora aggiungi i turni.')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('tab', { name: /Dettagli/ }));
    await waitFor(() => expect(screen.queryByText('Corso creato: ora aggiungi i turni.')).toBeNull());
  });

  it('un turno aggiunto con un avviso del server è un solo avviso (non «Attenzione:» in rosso)', async () => {
    vi.spyOn(api, 'aggiungiLezione').mockResolvedValue({ valore: lezione('l9', 2), avvisi: ['Si sovrappone: Tartarughe.\nControlla: le corsie.'] } as never);
    monta([lezione('l1', 1)]);
    await fireEvent.click(screen.getByRole('button', { name: 'Aggiungi un turno…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Nuovo turno · Delfini' });
    await fireEvent.click(within(foglio).getByRole('button', { name: /Vasca grande/ }));
    await fireEvent.submit(foglio.querySelector('form')!);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nuovo turno · Delfini' })).toBeNull());
    const avviso = await screen.findByText(/Si sovrappone:/);
    expect(avviso.closest('.msg')).not.toHaveAttribute('role');
    expect(document.body.textContent).not.toContain('Attenzione:');
    expect(screen.getByText('Delfini: turno aggiunto.')).toBeInTheDocument();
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

describe('SchedaCorso – gli errori del menu rapido', () => {
  it('fine uguale all\'inizio: dice che il turno non avrebbe durata, su due righe', async () => {
    monta([lezione('l1', 1)]);
    await fireEvent.click(screen.getByRole('button', { name: 'Aggiungi un turno martedì' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nuovo turno' });
    await fireEvent.click(within(dialogo).getByRole('button', { name: 'Altro orario' }));
    await fireEvent.input(within(dialogo).getByLabelText('Dalle'), { target: { value: '18:00' } });
    await fireEvent.input(within(dialogo).getByLabelText('Alle'), { target: { value: '18:00' } });
    await fireEvent.click(within(dialogo).getByRole('button', { name: 'Aggiungi il turno' }));
    const errore = await within(dialogo).findByTestId('messaggio');
    expect(errore).toHaveTextContent('La fine del turno non è dopo l\'inizio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
  });

  it('tutte le corsie occupate: «Cambia orario: scegline un altro o un altro giorno.»', async () => {
    const sorgente = (await import('./SchedaCorso.svelte?raw')).default;
    expect(sorgente).toContain('Cambia orario: scegline un altro o un altro giorno.');
    expect(sorgente).not.toContain('Scegli un altro orario: o un altro giorno');
  });
});

describe('SchedaCorso – il foglio del turno', () => {
  const elenco: ElencoIscritti = {
    lezioneId: 'l1', corsoId: 'k1', corso: 'Delfini', giornoSettimana: 1, inizio: '17:00:00', fine: '17:45:00', data: '2099-01-05', siTiene: true, posti: 8,
    iscritti: [{ iscrizioneId: 'i1', personaId: 'p1', nome: 'Ada', cognome: 'Esempio', dataNascita: null, eta: 7, dal: '2026-09-01', al: null, presente: null }],
    puoSegnarePresenze: true, puoIscrivere: true,
  };
  const apriTurno = async (l: Lezione) => {
    vi.spyOn(api, 'iscritti').mockResolvedValue(elenco);
    vi.spyOn(api, 'attesaDelTurno').mockResolvedValue([]);
    monta([l]);
    await fireEvent.click(screen.getByRole('button', { name: /^lun 17:00–17:45/ }));
    await screen.findByRole('button', { name: 'Salva le presenze' });
    return screen.getByRole('dialog', { name: /Gestisci il turno/ });
  };

  it('mostra iscritti e presenze, con «Modifica il turno…» al posto di «Impostazioni del turno»: il principale è «Salva le presenze»', async () => {
    const foglio = await apriTurno(lezione('l1', 1));
    expect(document.querySelector('details')).toBeNull();
    expect(within(foglio).queryByText('Impostazioni del turno')).toBeNull();
    expect(within(foglio).getByRole('button', { name: 'Modifica il turno…' })).toHaveClass('btn-sm', 'btn-secondary');
    expect(within(foglio).getByRole('button', { name: 'Salva le presenze' })).toHaveClass('btn-accent');
    expect(document.querySelectorAll('.btn-primary, .btn-accent')).toHaveLength(1);
  });

  it('«Modifica il turno…» sostituisce il contenuto con il modulo: Esc e «Annulla» tornano al turno senza chiudere il foglio', async () => {
    const foglio = await apriTurno(lezione('l1', 1));
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Modifica il turno…' }));
    const modulo = await screen.findByRole('dialog', { name: /Modifica il turno · lun 17:00–17:45/ });
    expect(within(modulo).getByRole('button', { name: 'Salva il turno' })).toHaveClass('btn-accent');
    expect(document.querySelectorAll('.btn-primary, .btn-accent')).toHaveLength(1);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    window.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    await screen.findByRole('dialog', { name: /Gestisci il turno · lun/ });
    await fireEvent.click(screen.getByRole('button', { name: 'Modifica il turno…' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla' }));
    expect(await screen.findByRole('dialog', { name: /Gestisci il turno/ })).toBeInTheDocument();
  });

  it('«Salva il turno» chiama modificaLezione con gli stessi dati, torna al turno con il «fatto» e il fuoco su «Modifica il turno…»', async () => {
    const modifica = vi.spyOn(api, 'modificaLezione').mockResolvedValue({ valore: lezione('l1', 1), avvisi: [] } as never);
    const foglio = await apriTurno(lezione('l1', 1));
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Modifica il turno…' }));
    const modulo = await screen.findByRole('dialog', { name: /Modifica il turno/ });
    await waitFor(() => expect(modulo.querySelector('form .inp')).toHaveFocus());
    await fireEvent.input(within(modulo).getByLabelText('Fine'), { target: { value: '18:00' } });
    await fireEvent.click(within(modulo).getByRole('button', { name: 'Salva il turno' }));
    await waitFor(() => expect(modifica).toHaveBeenCalledWith('l1', {
      giornoSettimana: 1, inizio: '17:00', fine: '18:00', validaDal: '2026-09-01', validaAl: null, spazi: ['c1'], istruttori: [], cadenza: 'SETTIMANALE', posti: 8,
    }));
    const torna = await screen.findByRole('dialog', { name: /Gestisci il turno/ });
    expect(await within(torna).findByText('Turno del corso aggiornato.')).toBeInTheDocument();
    await waitFor(() => expect(within(torna).getByRole('button', { name: 'Modifica il turno…' })).toHaveFocus());
  });

  it('turno già iniziato: il cestino è «Termina il turno da domani» e la conferma rossa è «Termina?» (due tocchi)', async () => {
    const togli = vi.spyOn(api, 'togliLezione').mockResolvedValue(undefined);
    const foglio = await apriTurno(lezione('l1', 1, { iniziato: true }));
    expect(within(foglio).queryByRole('button', { name: 'Elimina il turno' })).toBeNull();
    const cestino = within(foglio).getByRole('button', { name: 'Termina il turno da domani' });
    await fireEvent.click(cestino);
    expect(togli).not.toHaveBeenCalled();
    expect(cestino).toHaveTextContent('Termina?');
    await fireEvent.click(cestino);
    await waitFor(() => expect(togli).toHaveBeenCalledWith('l1'));
    expect(await screen.findByText(/Turno terminato: smette da domani/)).toBeInTheDocument();
  });

  it('turno futuro: il cestino è «Elimina il turno» e la conferma è «Elimina?»', async () => {
    const togli = vi.spyOn(api, 'togliLezione').mockResolvedValue(undefined);
    const foglio = await apriTurno(lezione('l1', 1, { iniziato: false, validaDal: '2099-01-05' }));
    expect(within(foglio).queryByRole('button', { name: 'Termina il turno da domani' })).toBeNull();
    const cestino = within(foglio).getByRole('button', { name: 'Elimina il turno' });
    await fireEvent.click(cestino);
    expect(cestino).toHaveTextContent('Elimina?');
    await fireEvent.click(cestino);
    await waitFor(() => expect(togli).toHaveBeenCalledWith('l1'));
    expect(await screen.findByText('Turno eliminato.')).toBeInTheDocument();
  });

  it('con iscritti il server dice 409: il motivo resta nel foglio, su due righe, e il foglio non si chiude', async () => {
    vi.spyOn(api, 'togliLezione').mockRejectedValue(new ErroreApi(409, 'Non si può eliminare: ha 3 iscritti.\nRitira prima gli iscritti: poi potrai eliminarlo.'));
    const foglio = await apriTurno(lezione('l1', 1, { iscritti: 3 }));
    const cestino = within(foglio).getByRole('button', { name: 'Elimina il turno' });
    await fireEvent.click(cestino);
    await fireEvent.click(cestino);
    const errore = await within(foglio).findByTestId('messaggio');
    expect(errore).toHaveTextContent('Non si può eliminare: ha 3 iscritti.');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(screen.getByRole('dialog', { name: /Gestisci il turno/ })).toBeInTheDocument();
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
