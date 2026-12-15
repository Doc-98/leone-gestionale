import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Me, type PersonaStaff, type Postazione, type Turno } from '../lib/api';
import { aggiungiGiorni, iso, lunedi } from '../lib/date';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Pianifica from './Pianifica.svelte';

/** Pianificazione: barra di pagina con periodo e vista, riquadri, un solo messaggio nella card toccata. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['PIANIFICAZIONE', 'APPROVAZIONI'], admin: false, deveCambiarePassword: false };
const personale: PersonaStaff[] = [{ id: 'l', nome: 'Luca Bianchi', sesso: 'M' }, { id: 'g', nome: 'Giulia Conti', sesso: 'F' }];
const postazioni: Postazione[] = [{ id: 'm1', nome: 'Spogliatoio M · Postazione 1', mansione: 'Assistente spogliatoio', impiantoId: 'i' }];
const oggi = iso(new Date());
const turno = (id: string, persona: Turno['persona']): Turno => ({
  id, data: lunedi(oggi), inizio: '16:00', fine: '19:00', ore: 3, impiantoId: 'i', postazioneId: 'm1', mansione: 'Assistente spogliatoio',
  postazione: 'Spogliatoio M · Postazione 1', stato: 'PIANIFICATO', note: null, persona,
});

const schermo0 = { larga: schermo.larga, media: schermo.media, telefono: schermo.telefono };
beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  schermo.larga = true;
  vi.spyOn(api, 'postazioni').mockResolvedValue(postazioni);
  vi.spyOn(api, 'personale').mockResolvedValue(personale);
  vi.spyOn(api, 'turniTutti').mockResolvedValue([turno('t1', null)]);
  vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  Object.assign(schermo, schermo0);
});

const tile = (nome: string) => [...document.querySelectorAll('.riep .tile')].find((t) => t.querySelector('.lbl')?.textContent === nome) as HTMLElement;

describe('Pianificazione – barra di pagina', () => {
  it('periodo e vista stanno nella barra; niente frecce a mano', async () => {
    render(Pianifica);
    const barra = screen.getByRole('heading', { level: 1, name: 'Pianificazione' }).closest('header')!;
    expect(within(barra).getByRole('button', { name: 'Settimana precedente' })).toBeInTheDocument();
    expect(within(barra).getByRole('button', { name: 'Settimana successiva' })).toBeInTheDocument();
    const vista = within(barra).getByRole('group', { name: 'Come vedere la settimana' });
    expect(within(vista).getAllByRole('button').map((b) => b.textContent)).toEqual(['Per postazione', 'Per persona', 'Pianta']);
    expect(document.querySelector('.tondo')).toBeNull();
    await screen.findByText('Scoperti');
  });

  it('sul telefono il periodo è uno solo, con la riga dei turni sotto la scritta', async () => {
    schermo.larga = false;
    render(Pianifica);
    expect(screen.getAllByRole('button', { name: 'Settimana precedente' })).toHaveLength(1);
    await waitFor(() => expect(document.querySelector('.periodo .s')?.textContent).toMatch(/1 turno.*1 scoperto/));
    expect(screen.queryByRole('group', { name: 'Come vedere la settimana' })).toBeNull();
  });

  it('sul telefono «Genera un mese» c\'è una volta sola (nel link in fondo, non nel «⋯»)', async () => {
    schermo.larga = false;
    render(Pianifica);
    await screen.findByText('Settimana tipo e genera un mese');
    expect(screen.queryByRole('button', { name: 'Altre azioni' })).toBeNull();
  });

  it('«Genera un mese» sta nel menu «⋯»', async () => {
    render(Pianifica);
    await fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
    expect(await screen.findByRole('menuitem', { name: /Genera un mese/ })).toBeInTheDocument();
  });
});

describe('Pianificazione – riquadri', () => {
  it('«Scoperti» è neutro a zero e t-ferma sopra zero; mentre carica dice «Carico…»', async () => {
    vi.spyOn(api, 'turniTutti').mockResolvedValue([turno('t1', { id: 'l', nome: 'Luca Bianchi' })]);
    render(Pianifica);
    expect(tile('Turni').querySelector('.v')?.textContent).toBe('Carico…');
    await waitFor(() => expect(tile('Turni').querySelector('.v')?.textContent).toBe('1'));
    expect(tile('Scoperti')).not.toHaveClass('t-ferma');
    expect(tile('Scoperti')).not.toHaveClass('t-passa');
  });

  it('con un turno scoperto è t-ferma e la nota non ha la freccia', async () => {
    render(Pianifica);
    await waitFor(() => expect(tile('Scoperti')).toHaveClass('t-ferma'));
    expect(tile('Scoperti').textContent).not.toContain('→');
  });

  it('«Richieste in attesa» elenca da decidere e da coprire senza freccia', async () => {
    const base = turno('t1', null);
    vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([
      { id: 'r1', tipo: 'SOSTITUZIONE', stato: 'IN_ATTESA_COLLEGA', turno: base, turnoCollega: null, richiedente: { id: 'l', nome: 'Luca Bianchi' }, collega: null, nuovoInizio: null, nuovoFine: null,
        messaggio: null, creataIl: '2026-11-02T10:00:00Z', decisaIl: null, notaDecisione: null, propostaDa: null },
    ]);
    render(Pianifica);
    await waitFor(() => expect(tile('Richieste in attesa').textContent).toContain('1 da coprire'));
    expect(tile('Richieste in attesa').textContent).not.toContain('→');
  });
});

describe('Pianificazione – un solo messaggio', () => {
  it('dopo un\'assegnazione il messaggio sta nel pannello, uno solo, e sparisce cambiando settimana', async () => {
    vi.spyOn(api, 'modificaTurno').mockResolvedValue(turno('t1', { id: 'l', nome: 'Luca Bianchi' }));
    render(Pianifica);
    await fireEvent.click(await screen.findByRole('button', { name: /^Assegna il turno di/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna a Luca Bianchi' }));
    const stato = await screen.findByText('Assegnato a Luca Bianchi.');
    expect(stato.closest('.pann')).not.toBeNull();
    expect(document.querySelectorAll('.msg')).toHaveLength(1);
    expect(document.querySelector('.fatto')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Settimana successiva' }));
    await waitFor(() => expect(screen.queryByText('Assegnato a Luca Bianchi.')).toBeNull());
  });

  it('un errore del server sta nel pannello su due righe, non in cima alla pagina', async () => {
    vi.spyOn(api, 'modificaTurno').mockRejectedValue(new ErroreApi(400, 'Non si può assegnare: Luca è in ferie.\nPuoi scegliere un altro: chi è libero.'));
    render(Pianifica);
    await fireEvent.click(await screen.findByRole('button', { name: /^Assegna il turno di/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna a Luca Bianchi' }));
    const errore = await screen.findByTestId('messaggio');
    expect(errore.closest('.pann')).not.toBeNull();
    expect(errore.querySelectorAll('b')).toHaveLength(2);
    expect(document.querySelectorAll('.msg')).toHaveLength(1);
  });

  it('un accavallamento chiede conferma con la barra comune («Lascia stare», «Assegna comunque»)', async () => {
    const err = new ErroreApi(409, 'Attenzione: Luca ha già un turno.\nPuoi confermare lo stesso: si accavallano.', true);
    vi.spyOn(api, 'modificaTurno').mockRejectedValueOnce(err);
    render(Pianifica);
    await fireEvent.click(await screen.findByRole('button', { name: /^Assegna il turno di/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna a Luca Bianchi' }));
    const barra = await screen.findByTestId('messaggio');
    expect(within(barra).getByRole('button', { name: 'Lascia stare' })).toHaveClass('btn-sm');
    expect(within(barra).getByRole('button', { name: 'Assegna comunque' })).toHaveClass('btn-sm');
    expect(barra.querySelectorAll('b')).toHaveLength(2);
  });
});

describe('Pianificazione – stati vuoti', () => {
  it('«Niente da sistemare.» è una riga grigia dentro la card', async () => {
    vi.spyOn(api, 'turniTutti').mockResolvedValue([turno('t1', { id: 'l', nome: 'Luca Bianchi' })]);
    render(Pianifica);
    const riga = (await screen.findByText('Niente da sistemare.')).closest('.stato-vuoto');
    expect(riga?.closest('.pann')).not.toBeNull();
  });

  it('sul telefono «Nessun turno in questo giorno.» è uno stato vuoto in una card', async () => {
    schermo.larga = false;
    vi.spyOn(api, 'turniTutti').mockResolvedValue([]);
    render(Pianifica);
    const riga = (await screen.findByText('Nessun turno in questo giorno.')).closest('.stato-vuoto');
    expect(riga?.parentElement).toHaveClass('card');
  });

  it('sul telefono «Tutti / Scoperti» è un segmentato con --n', async () => {
    schermo.larga = false;
    render(Pianifica);
    const g = await screen.findByRole('group', { name: 'Quali turni' });
    expect(g).toHaveClass('seg');
    expect(g.style.getPropertyValue('--n')).toBe('2');
  });
});

describe('Pianificazione – periodo e vista', () => {
  const lun = lunedi(oggi);

  it('«Settimana successiva» chiede i turni da lunedì+7 a domenica+7', async () => {
    const turni = vi.spyOn(api, 'turniTutti');
    render(Pianifica);
    await waitFor(() => expect(turni).toHaveBeenCalledWith(lun, aggiungiGiorni(lun, 6)));
    await fireEvent.click(screen.getByRole('button', { name: 'Settimana successiva' }));
    await waitFor(() => expect(turni).toHaveBeenLastCalledWith(aggiungiGiorni(lun, 7), aggiungiGiorni(lun, 13)));
  });

  it('un mercoledì scelto dal calendario porta al suo lunedì', async () => {
    const turni = vi.spyOn(api, 'turniTutti');
    render(Pianifica);
    await waitFor(() => expect(turni).toHaveBeenCalled());
    const campo = document.querySelector('input.cal') as HTMLInputElement;
    const prossimo = aggiungiGiorni(lun, 9); // un mercoledì della settimana dopo
    await fireEvent.change(campo, { target: { value: prossimo } });
    await waitFor(() => expect(turni).toHaveBeenLastCalledWith(aggiungiGiorni(lun, 7), aggiungiGiorni(lun, 13)));
  });

  it('la vista scelta si ritrova dopo un nuovo disegno della pagina', async () => {
    render(Pianifica);
    await fireEvent.click(screen.getByRole('button', { name: 'Per persona' }));
    cleanup();
    render(Pianifica);
    expect(screen.getByRole('button', { name: 'Per persona' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Pianificazione – conferma dell\'accavallamento', () => {
  const avviso = () => new ErroreApi(409, 'Attenzione: Luca ha già un turno.\nPuoi confermare lo stesso: si accavallano.', true);

  it('dal pannello: «Assegna comunque» ripete con forza, «Lascia stare» non chiama niente', async () => {
    const mod = vi.spyOn(api, 'modificaTurno').mockRejectedValueOnce(avviso()).mockRejectedValueOnce(avviso()).mockResolvedValue(turno('t1', { id: 'l', nome: 'Luca Bianchi' }));
    render(Pianifica);
    await fireEvent.click(await screen.findByRole('button', { name: /^Assegna il turno di/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna a Luca Bianchi' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Lascia stare' }));
    expect(mod).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Assegna comunque' })).toBeNull();
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna a Luca Bianchi' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna comunque' }));
    await waitFor(() => expect(mod).toHaveBeenCalledTimes(3));
    expect(mod.mock.calls.at(-1)![1]).toMatchObject({ forza: true });
  });

  it('per persona: la conferma sta nella vista e «Assegna comunque» ripete con forza', async () => {
    const mod = vi.spyOn(api, 'modificaTurno').mockRejectedValueOnce(avviso()).mockResolvedValue(turno('t1', { id: 'l', nome: 'Luca Bianchi' }));
    render(Pianifica);
    await fireEvent.click(screen.getByRole('button', { name: 'Per persona' }));
    await fireEvent.click(await screen.findByRole('button', { name: /^Scoperto:/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna qui: Luca Bianchi' }));
    const barra = await screen.findByTestId('messaggio');
    expect(barra.querySelectorAll('b')).toHaveLength(2);
    await fireEvent.click(within(barra).getByRole('button', { name: 'Assegna comunque' }));
    await waitFor(() => expect(mod).toHaveBeenCalledTimes(2));
    expect(mod.mock.calls[1][1]).toMatchObject({ forza: true });
  });

  it('per persona: un errore sta nella vista, uno solo, e cambiando vista sparisce', async () => {
    vi.spyOn(api, 'modificaTurno').mockRejectedValue(new ErroreApi(400, 'Non si può assegnare: Luca è in ferie.\nPuoi scegliere un altro: chi è libero.'));
    render(Pianifica);
    await fireEvent.click(screen.getByRole('button', { name: 'Per persona' }));
    await fireEvent.click(await screen.findByRole('button', { name: /^Scoperto:/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna qui: Luca Bianchi' }));
    await screen.findByTestId('messaggio');
    expect(document.querySelectorAll('.msg')).toHaveLength(1);
    await fireEvent.click(screen.getByRole('button', { name: 'Pianta' }));
    await waitFor(() => expect(screen.queryByTestId('messaggio')).toBeNull());
  });
});

describe('Pianificazione – il pannello del turno si comporta come un foglio', () => {
  const apri = async () => fireEvent.click(await screen.findByRole('button', { name: /^Assegna il turno di/ }));

  it('ha un titolo con verbo e oggetto, il fuoco va al titolo e «Chiudi» è il pulsante-icona', async () => {
    render(Pianifica);
    await apri();
    const titolo = await screen.findByRole('heading', { level: 2, name: /^Assegna il turno di \w{3} \d+\/\d+$/ });
    expect(titolo.closest('.pann')).not.toBeNull();
    expect(titolo).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Chiudi' })).toHaveClass('azione', 'cornice');
    expect(document.querySelector('.x-btn')).toBeNull();
    expect(document.querySelector('.mini-btn')).toBeNull();
  });

  it('Esc chiude il pannello quando non sta lavorando', async () => {
    render(Pianifica);
    await apri();
    await screen.findByRole('button', { name: 'Assegna a Luca Bianchi' });
    await fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Assegna a Luca Bianchi' })).toBeNull());
    expect(screen.getByRole('heading', { level: 2, name: 'Da sistemare' })).toBeInTheDocument();
  });

  it('mentre salva né Esc né «Chiudi» chiudono; a salvataggio finito sì', async () => {
    let finisci: (t: Turno) => void = () => {};
    vi.spyOn(api, 'modificaTurno').mockReturnValue(new Promise<Turno>((r) => (finisci = r)));
    render(Pianifica);
    await apri();
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna a Luca Bianchi' }));
    await fireEvent.keyDown(window, { key: 'Escape' });
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(screen.getByRole('button', { name: 'Chiudi' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /^Assegna il turno di/ })).toBeInTheDocument();
    finisci(turno('t1', { id: 'l', nome: 'Luca Bianchi' }));
    await screen.findByText('Assegnato a Luca Bianchi.');
    await fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Assegnato a Luca Bianchi.', { selector: '.pann *' })).toBeNull());
  });

  it('alla chiusura il fuoco torna al turno da cui si era partiti', async () => {
    render(Pianifica);
    await screen.findByRole('button', { name: /^Assegna il turno di/ });
    const blocco = document.querySelector('.blk') as HTMLElement;
    blocco.focus();
    await fireEvent.click(blocco);
    await screen.findByRole('button', { name: 'Chiudi' });
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Chiudi' })).toBeNull());
    expect(blocco).toHaveFocus();
  });

  it('«Annulla il turno» chiede «Annulla?» e accanto c\'è «Torna indietro»; l\'API è chiamata con l\'id', async () => {
    vi.spyOn(api, 'turniTutti').mockResolvedValue([turno('t1', { id: 'l', nome: 'Luca Bianchi' })]);
    const annulla = vi.spyOn(api, 'annullaTurno').mockResolvedValue(turno('t1', null));
    render(Pianifica);
    await screen.findByRole('button', { name: /^Assegna il turno di|Turno|Luca/ }).catch(() => {});
    await waitFor(() => expect(document.querySelector('.blk')).not.toBeNull());
    await fireEvent.click(document.querySelector('.blk') as HTMLElement);
    expect(await screen.findByRole('heading', { level: 2, name: /^Modifica il turno di/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Torna indietro' })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Annulla il turno' }));
    expect(annulla).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: /^Annulla\?/ }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('t1'));
  });

  it('sul telefono il turno si apre nel foglio, con lo stesso titolo', async () => {
    schermo.larga = false;
    render(Pianifica);
    const giorni = await screen.findByRole('group', { name: 'Giorno' });
    await fireEvent.click(within(giorni).getAllByRole('button')[0]); // il lunedì, dove sta il turno
    await waitFor(() => expect(document.querySelector('.rt')).not.toBeNull());
    await fireEvent.click(document.querySelector('.rt') as HTMLElement);
    const foglio = await screen.findByRole('dialog');
    expect(foglio).toHaveAccessibleName(/^Assegna il turno di \w{3} \d+\/\d+$/);
    expect(within(foglio).getByRole('button', { name: 'Torna indietro' })).toBeInTheDocument();
  });
});

describe('Pianificazione – un solo selettore del giorno', () => {
  it('sul telefono e nella pianta è lo stesso gruppo «Giorno» di sette giorni', async () => {
    schermo.larga = false;
    const { unmount } = render(Pianifica);
    const tel = await screen.findByRole('group', { name: 'Giorno' });
    expect(within(tel).getAllByRole('button')).toHaveLength(7);
    unmount();
    schermo.larga = true;
    render(Pianifica);
    await fireEvent.click(screen.getByRole('button', { name: 'Pianta' }));
    const pianta = await screen.findByRole('group', { name: 'Giorno' });
    expect(within(pianta).getAllByRole('button')).toHaveLength(7);
    expect(document.querySelectorAll('[aria-label="Giorno"]')).toHaveLength(1);
  });
});

describe('Pianificazione – pannello e salvataggio', () => {
  it('mentre il pannello salva, toccare un altro turno non lo distrugge: l\'errore resta', async () => {
    vi.spyOn(api, 'turniTutti').mockResolvedValue([turno('t1', null), { ...turno('t2', { id: 'g', nome: 'Giulia Conti' }), data: aggiungiGiorni(lunedi(oggi), 1) }]);
    let fallisci: (e: Error) => void = () => {};
    vi.spyOn(api, 'modificaTurno').mockReturnValue(new Promise<Turno>((_, r) => (fallisci = r)));
    render(Pianifica);
    await fireEvent.click(await screen.findByRole('button', { name: /^Assegna il turno di/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna a Luca Bianchi' }));
    await fireEvent.click(document.querySelectorAll('.blk')[1] as HTMLElement);
    expect(screen.getByRole('heading', { level: 2, name: /^Assegna il turno di/ })).toBeInTheDocument();
    fallisci(new ErroreApi(400, 'Non si può assegnare: Luca è in ferie.\nPuoi scegliere un altro: chi è libero.'));
    const errore = await screen.findByTestId('messaggio');
    expect(errore.closest('.pann')).not.toBeNull();
    // finito il salvataggio, un altro turno si apre
    await fireEvent.click(document.querySelectorAll('.blk')[1] as HTMLElement);
    expect(await screen.findByRole('heading', { level: 2, name: /^Modifica il turno di/ })).toBeInTheDocument();
  });

  it('un turno nuovo creato chiude il pannello: niente doppione', async () => {
    const crea = vi.spyOn(api, 'creaTurno').mockResolvedValue(turno('t9', null));
    render(Pianifica);
    await screen.findByRole('button', { name: /^Assegna il turno di/ });
    await fireEvent.click(document.querySelector('.piu-c') as HTMLElement);
    await fireEvent.click(await screen.findByRole('button', { name: 'Crea scoperto' }));
    await waitFor(() => expect(crea).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Crea scoperto' })).toBeNull());
    expect(await screen.findByText('Turno scoperto creato.')).toBeInTheDocument();
  });

  it('aperto da «Da sistemare», alla chiusura il fuoco va al blocco del turno nella griglia', async () => {
    render(Pianifica);
    await fireEvent.click(await screen.findByRole('button', { name: /^Assegna il turno di/ }));
    await screen.findByRole('button', { name: 'Chiudi' });
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Chiudi' })).toBeNull());
    expect(document.querySelector('[data-blocco="t1"]')).toHaveFocus();
  });
});

describe('Pianificazione – titoli delle card e testi corti (blocco 7, lotto 3)', () => {
  it('«Da sistemare» e «Ore della settimana» hanno il titolo in grassetto semplice; «tocca per evidenziare» è nel fumetto', async () => {
    vi.spyOn(api, 'turniTutti').mockResolvedValue([turno('t1', null), turno('t2', { id: 'l', nome: 'Luca Bianchi' })]);
    render(Pianifica);
    const ore = await screen.findByRole('heading', { level: 2, name: 'Ore della settimana' });
    expect(ore).toHaveClass('titolo-card');
    expect(screen.getByRole('heading', { level: 2, name: 'Da sistemare' })).toHaveClass('titolo-card');
    expect(screen.queryByText('tocca per evidenziare')).toBeNull();
    const intesta = ore.closest('.intesta') as HTMLElement;
    expect(within(intesta).getByRole('button', { name: 'Spiega le ore della settimana' })).toBeInTheDocument();
    // il titolo sta su una riga, accanto alla «i»: niente a capo
    expect(ore).toHaveClass('nowrap');
  });
});

describe('Pianificazione – tablet', () => {
  beforeEach(() => {
    Object.assign(schermo, { larga: false, media: true, telefono: false });
  });

  it('mostra la griglia per postazione, non la lista del giorno', async () => {
    render(Pianifica);
    expect(await screen.findByRole('grid', { name: 'Turni della settimana per postazione' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Giorno' })).toBeNull();
  });

  it('ha le tre viste nella barra e «Genera un mese» nel «⋯»', async () => {
    render(Pianifica);
    const vista = await screen.findByRole('group', { name: 'Come vedere la settimana' });
    expect(within(vista).getAllByRole('button').map((b) => b.textContent)).toEqual(['Per postazione', 'Per persona', 'Pianta']);
    await fireEvent.click(screen.getByRole('button', { name: 'Altre azioni' }));
    expect(await screen.findByRole('menuitem', { name: /Genera un mese/ })).toBeInTheDocument();
  });

  it('il turno si apre in un foglio (dialogo), non nel pannello a lato', async () => {
    render(Pianifica);
    await fireEvent.click(await screen.findByRole('button', { name: /Spogliatoio M · Postazione 1, .*scoperto/ }));
    const foglio = await screen.findByRole('dialog');
    expect(foglio).toHaveAccessibleName(/^Assegna il turno di /);
    expect(document.querySelector('aside.lato-p')).toBeNull();
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('«Da sistemare» sta sotto la griglia', async () => {
    render(Pianifica);
    await screen.findByRole('grid');
    expect(await screen.findByRole('heading', { name: 'Da sistemare' })).toBeInTheDocument();
  });

  it('sotto i 768 px resta la lista del giorno', async () => {
    Object.assign(schermo, { media: false, telefono: true });
    render(Pianifica);
    expect(await screen.findByRole('group', { name: 'Giorno' })).toBeInTheDocument();
    expect(screen.queryByRole('grid')).toBeNull();
  });

  it('dopo l\'assegnazione il foglio si chiude e il messaggio sta sopra la griglia', async () => {
    vi.spyOn(api, 'modificaTurno').mockResolvedValue(turno('t1', { id: 'l', nome: 'Luca Bianchi' }));
    render(Pianifica);
    await fireEvent.click(await screen.findByRole('button', { name: /Spogliatoio M · Postazione 1, .*scoperto/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna a Luca Bianchi' }));
    const stato = await screen.findByText('Assegnato a Luca Bianchi.');
    expect(screen.queryByRole('dialog')).toBeNull();
    const colonna = stato.closest('.princ')!;
    expect(colonna.querySelector('[role="grid"]')).not.toBeNull();
    expect(colonna.firstElementChild!.contains(stato)).toBe(true);
  });

  it('Esc chiude il foglio e il fuoco torna al blocco del turno nella griglia', async () => {
    render(Pianifica);
    await fireEvent.click(await screen.findByRole('button', { name: /Spogliatoio M · Postazione 1, .*scoperto/ }));
    await screen.findByRole('dialog');
    await fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-blocco', 't1'));
  });
});

describe('Pianificazione – scalabilità 300 staff (PerPersona e Ore della settimana)', () => {
  const moltiStaff = (n: number): PersonaStaff[] =>
    Array.from({ length: n }, (_, i) => ({ id: `s${i}`, nome: `Staff ${String(i + 1).padStart(3, '0')}`, sesso: i % 2 === 0 ? 'M' : 'F' }));

  it('PerPersona: barra ricerca, filtro «Solo con turni», contatore e paginazione progressiva a 40 righe', async () => {
    const staff = moltiStaff(55);
    vi.spyOn(api, 'personale').mockResolvedValue(staff);
    vi.spyOn(api, 'turniTutti').mockResolvedValue([
      turno('t1', { id: 's0', nome: 'Staff 001' }),
      turno('t2', { id: 's1', nome: 'Staff 002' }),
    ]);
    render(Pianifica);
    await fireEvent.click(screen.getByRole('button', { name: 'Per persona' }));

    expect(await screen.findByText('Mostrate 40 di 55 persone')).toBeInTheDocument();
    expect(document.querySelectorAll('.gp .riga .avatar')).toHaveLength(40);
    expect(document.querySelector('.av')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Mostra tutti' }));
    expect(screen.getByText('Mostrate 55 di 55 persone')).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'Solo con turni' }));
    expect(screen.getByText('Mostrate 2 di 2 persone')).toBeInTheDocument();

    await fireEvent.input(screen.getByRole('searchbox', { name: 'Cerca una persona' }), { target: { value: '002' } });
    expect(screen.getByText('Mostrate 1 di 1 persone')).toBeInTheDocument();
    expect(screen.getByText('Staff 002')).toBeInTheDocument();
  });

  it('Ore della settimana: con > 15 persone mostra ricerca, paginazione a 25 e scala dinamica sul massimo reale', async () => {
    const staff = moltiStaff(30);
    vi.spyOn(api, 'personale').mockResolvedValue(staff);
    vi.spyOn(api, 'turniTutti').mockResolvedValue(
      staff.map((p, i) => ({
        ...turno(`t${i}`, { id: p.id, nome: p.nome }),
        inizio: '08:00',
        fine: i === 0 ? '18:00' : '13:00',
        ore: i === 0 ? 40 : 5,
      })),
    );
    // aggiunge altri turni a Staff 001 per portare il totale oltre 20h (es. 40h -> 4 turni da 10h)
    vi.spyOn(api, 'turniTutti').mockResolvedValue([
      ...staff.map((p, i) => ({ ...turno(`t${i}`, { id: p.id, nome: p.nome }), inizio: '08:00', fine: '18:00', ore: 10 })),
      { ...turno('t0b', { id: 's0', nome: 'Staff 001' }), data: aggiungiGiorni(lunedi(oggi), 1), inizio: '08:00', fine: '18:00', ore: 10 },
      { ...turno('t0c', { id: 's0', nome: 'Staff 001' }), data: aggiungiGiorni(lunedi(oggi), 2), inizio: '08:00', fine: '18:00', ore: 10 },
      { ...turno('t0d', { id: 's0', nome: 'Staff 001' }), data: aggiungiGiorni(lunedi(oggi), 3), inizio: '08:00', fine: '18:00', ore: 10 },
    ]);
    render(Pianifica);
    const cerca = await screen.findByRole('searchbox', { name: 'Cerca nelle ore della settimana' });
    expect(document.querySelectorAll('.persone-o button')).toHaveLength(25);

    // max reale = 40h: Staff 001 = 100%, chi ha 10h = 25% (non 50% di /20)
    const barre = document.querySelectorAll('.persone-o .barra-o i');
    expect((barre[0] as HTMLElement).style.width).toBe('100%');
    expect((barre[1] as HTMLElement).style.width).toBe('25%');

    await fireEvent.click(screen.getByRole('button', { name: 'Mostra altri' }));
    expect(document.querySelectorAll('.persone-o button')).toHaveLength(30);

    await fireEvent.input(cerca, { target: { value: 'Staff 029' } });
    expect(document.querySelectorAll('.persone-o button')).toHaveLength(1);
    expect(screen.getByText('Staff 029')).toBeInTheDocument();
  });
});
