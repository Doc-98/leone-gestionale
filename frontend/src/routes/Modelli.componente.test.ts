import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Me, type Modello, type PersonaStaff, type Postazione } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Modelli from './Modelli.svelte';
import fonteModelli from './Modelli.svelte?raw';

/** Settimana tipo: tendina nella barra, «Nuova settimana tipo…», periodo del mese, un solo messaggio. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['PIANIFICAZIONE'], admin: false, deveCambiarePassword: false };
const personale: PersonaStaff[] = [{ id: 'l', nome: 'Luca Bianchi', sesso: 'M' }];
const postazioni: Postazione[] = [{ id: 'm1', nome: 'Spogliatoio M · Postazione 1', mansione: 'Assistente spogliatoio', impiantoId: 'i' }];
const riga = (id: string, giorno: number) => ({ id, postazioneId: 'm1', postazione: postazioni[0].nome, giornoSettimana: giorno, inizio: '16:00', fine: '19:00', persona: null });
const modello = (id: string, nome: string, righe = [riga(`${id}-1`, 1), riga(`${id}-2`, 2), riga(`${id}-3`, 3)]): Modello => ({ id, impiantoId: 'i', nome, validoDal: '2000-01-01', validoAl: null, righe });

const larga0 = schermo.larga;
beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  schermo.larga = true;
  vi.spyOn(api, 'modelli').mockResolvedValue([modello('a', 'Inverno'), modello('b', 'Estate')]);
  vi.spyOn(api, 'postazioni').mockResolvedValue(postazioni);
  vi.spyOn(api, 'personale').mockResolvedValue(personale);
  vi.spyOn(api, 'chiusure').mockResolvedValue({ impiantiGestiti: [], chiusure: [] });
  vi.spyOn(api, 'turniTutti').mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  schermo.larga = larga0;
});

describe('Settimana tipo – barra', () => {
  it('la scelta è una tendina nella barra, non i chip, con «Nuova settimana tipo…» accanto', async () => {
    render(Modelli);
    const barra = screen.getByRole('heading', { level: 1, name: 'Settimana tipo' }).closest('header')!;
    const tendina = await within(barra).findByRole('combobox', { name: 'Quale settimana tipo' });
    await waitFor(() => expect(tendina.querySelectorAll('option')).toHaveLength(2));
    expect([...tendina.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Inverno', 'Estate']);
    const nuova = within(barra).getByRole('button', { name: /Nuova settimana tipo…/ });
    expect(nuova).toHaveClass('btn-sm');
    expect(nuova.querySelector('svg')).not.toBeNull();
    expect(document.querySelector('.chip')).toBeNull();
    for (const n of [/^Rinomina/, /^Duplica/, /^Elimina/]) expect(within(barra).getByRole('button', { name: n })).toBeInTheDocument();
  });

  it('scegliere un\'altra settimana tipo dalla tendina la mostra', async () => {
    render(Modelli);
    const tendina = await screen.findByRole('combobox', { name: 'Quale settimana tipo' });
    await waitFor(() => expect(tendina.querySelectorAll('option')).toHaveLength(2));
    await fireEvent.change(tendina, { target: { value: 'b' } });
    expect((tendina as HTMLSelectElement).value).toBe('b');
  });

  it('senza settimane tipo: «Nessuna settimana tipo.» è uno stato vuoto', async () => {
    vi.spyOn(api, 'modelli').mockResolvedValue([]);
    render(Modelli);
    const riga = (await screen.findByText('Nessuna settimana tipo.')).closest('.stato-vuoto');
    expect(riga?.parentElement).toHaveClass('card');
  });
});

describe('Settimana tipo – genera un mese', () => {
  it('il mese ha il periodo comune', async () => {
    render(Modelli);
    await screen.findByRole('button', { name: 'Mese precedente' });
    expect(screen.getByRole('button', { name: 'Mese precedente' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mese successivo' })).toBeInTheDocument();
    expect(document.querySelector('.tondo')).toBeNull();
  });

  it('l\'esito è un messaggio ok con «Apri la pianificazione» btn-sm con freccia', async () => {
    vi.spyOn(api, 'generaMese').mockResolvedValue({ creati: 9, scoperti: 0, giaPresenti: 0, chiusi: 0, avvisi: [] } as never);
    render(Modelli);
    await fireEvent.click(await screen.findByRole('button', { name: /^Genera \d+ turni/ }));
    const ok = await screen.findByText(/Fatto: 9 turni creati/);
    expect(ok.closest('.msg')).toHaveClass('ok');
    const apri = screen.getByRole('link', { name: 'Apri la pianificazione' });
    expect(apri).toHaveClass('btn', 'btn-sm');
    expect(apri.textContent).not.toContain('→');
  });

  it('gli avvisi della generazione sono un avviso, non un errore, nello stesso messaggio', async () => {
    vi.spyOn(api, 'generaMese').mockResolvedValue({ creati: 8, scoperti: 1, giaPresenti: 0, chiusi: 0, avvisi: ['Attenzione: un turno non ha postazione.'] } as never);
    render(Modelli);
    await fireEvent.click(await screen.findByRole('button', { name: /^Genera \d+ turni/ }));
    await waitFor(() => expect(screen.getByText(/Attenzione:/)).toBeInTheDocument());
    expect(document.querySelectorAll('.msg')).toHaveLength(1);
    expect(screen.getByTestId('messaggio')).not.toHaveAttribute('role'); // un avviso, non un allarme
  });
});

describe('Settimana tipo – «Nuova settimana tipo…» si apre in un foglio', () => {
  const apri = async () => {
    render(Modelli);
    const tendina = await screen.findByRole('combobox', { name: 'Quale settimana tipo' });
    await waitFor(() => expect(tendina.querySelectorAll('option')).toHaveLength(2));
    await fireEvent.click(screen.getByRole('button', { name: /Nuova settimana tipo…/ }));
    return screen.findByRole('dialog', { name: 'Nuova settimana tipo' });
  };

  it('sul computer e sul telefono è un Foglio con «Crea la settimana tipo» (btn-accent) e «Annulla»', async () => {
    for (const larga of [true, false]) {
      schermo.larga = larga;
      const f = await apri();
      expect(within(f).getByRole('button', { name: 'Crea la settimana tipo' })).toHaveClass('btn-accent');
      expect(within(f).getByRole('button', { name: 'Annulla' })).toBeInTheDocument();
      expect(document.querySelector('.mini-btn')).toBeNull();
      cleanup();
    }
  });

  it('«Parti da» è un segmentato a due con --n; «Copia di «Inverno»» è la scelta di partenza', async () => {
    const f = await apri();
    const g = within(f).getByRole('group', { name: 'Parti da' });
    expect(g).toHaveClass('seg');
    expect(g.style.getPropertyValue('--n')).toBe('2');
    expect(within(g).getByRole('button', { name: 'Copia di «Inverno»' })).toHaveAttribute('aria-pressed', 'true');
    await fireEvent.click(within(g).getByRole('button', { name: 'Vuota' }));
    expect(within(g).getByRole('button', { name: 'Vuota' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('crea con gli stessi dati di prima, poi si chiude e il «fatto» sta nella griglia', async () => {
    const crea = vi.spyOn(api, 'creaModello').mockResolvedValue(modello('c', 'Estate 2'));
    const f = await apri();
    await fireEvent.input(within(f).getByLabelText('Nome'), { target: { value: 'Estate 2' } });
    await fireEvent.click(within(f).getByRole('button', { name: 'Crea la settimana tipo' }));
    await waitFor(() => expect(crea).toHaveBeenCalledWith({ impiantoId: 'i', nome: 'Estate 2', validoDal: '2000-01-01', validoAl: null, copiaDa: 'a' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Settimana tipo «Estate 2» creata.')).toBeInTheDocument();
  });

  it('«Parti da: Vuota» crea senza copiare (copiaDa null, valida da sempre)', async () => {
    const crea = vi.spyOn(api, 'creaModello').mockResolvedValue(modello('c', 'Estate 2'));
    const f = await apri();
    await fireEvent.click(within(f).getByRole('button', { name: 'Vuota' }));
    await fireEvent.input(within(f).getByLabelText('Nome'), { target: { value: 'Estate 2' } });
    await fireEvent.click(within(f).getByRole('button', { name: 'Crea la settimana tipo' }));
    await waitFor(() => expect(crea).toHaveBeenCalledWith({ impiantoId: 'i', nome: 'Estate 2', validoDal: '2000-01-01', validoAl: null, copiaDa: null }));
  });

  it('un errore resta nel foglio su due righe, che non si chiude; Esc chiude se non lavora', async () => {
    vi.spyOn(api, 'creaModello').mockRejectedValue(new ErroreApi(400, 'Non si può creare: il nome c\'è già.\nPuoi scegliere un altro nome: ad esempio con l\'anno.'));
    const f = await apri();
    await fireEvent.click(within(f).getByRole('button', { name: 'Crea la settimana tipo' }));
    const errore = await within(f).findByTestId('messaggio');
    expect(errore.querySelectorAll('b')).toHaveLength(2);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('mentre crea né Esc né «Annulla» chiudono il foglio', async () => {
    let finisci: (m: Modello) => void = () => {};
    vi.spyOn(api, 'creaModello').mockReturnValue(new Promise<Modello>((r) => (finisci = r)));
    const f = await apri();
    await fireEvent.click(within(f).getByRole('button', { name: 'Crea la settimana tipo' }));
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(f).getByRole('button', { name: 'Annulla' })).toBeDisabled();
    finisci(modello('c', 'Nuova'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('Settimana tipo – rinomina, pannello della riga, pulsanti', () => {
  it('«Rinomina» apre il campo in pagina con «Salva il nome» (btn-sm secondario) e «Annulla»; salva con gli stessi dati', async () => {
    const mod = vi.spyOn(api, 'modificaModello').mockResolvedValue(modello('a', 'Inverno 2'));
    render(Modelli);
    await fireEvent.click(await screen.findByRole('button', { name: /^Rinomina/ }));
    const salva = screen.getByRole('button', { name: 'Salva il nome' });
    expect(salva).toHaveClass('btn-sm', 'btn-secondary');
    expect(salva).not.toHaveClass('btn-primary');
    expect(screen.getByRole('button', { name: 'Annulla' })).toHaveClass('btn-sm');
    expect(document.querySelector('.mini-btn')).toBeNull();
    await fireEvent.input(screen.getByLabelText('Nome della settimana tipo'), { target: { value: 'Inverno 2' } });
    await fireEvent.click(salva);
    await waitFor(() => expect(mod).toHaveBeenCalledWith('a', { impiantoId: 'i', nome: 'Inverno 2', validoDal: '2000-01-01', validoAl: null }));
  });

  it('«Annulla» e «Salva il nome» rimandano il fuoco al pulsante «Rinomina»', async () => {
    vi.spyOn(api, 'modificaModello').mockResolvedValue(modello('a', 'Inverno 2'));
    render(Modelli);
    await fireEvent.click(await screen.findByRole('button', { name: /^Rinomina/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Rinomina/ })).toHaveFocus());
    await fireEvent.click(screen.getByRole('button', { name: /^Rinomina/ }));
    await fireEvent.input(screen.getByLabelText('Nome della settimana tipo'), { target: { value: 'Inverno 2' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Salva il nome' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Rinomina/ })).toHaveFocus());
  });

  const apriRiga = async () => {
    render(Modelli);
    await waitFor(() => expect(document.querySelector('.blk')).not.toBeNull());
    await fireEvent.click(document.querySelector('.blk') as HTMLElement);
    return screen.findByRole('heading', { level: 2, name: 'Modifica il turno della settimana tipo' });
  };

  it('sul computer la riga è il pannello a destra con titolo, «Chiudi» con cornice, Esc e fuoco al titolo', async () => {
    const titolo = await apriRiga();
    expect(titolo.closest('.pann')).not.toBeNull();
    expect(titolo).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Chiudi' })).toHaveClass('cornice');
    expect(document.querySelector('.x-btn')).toBeNull();
    expect(screen.getByRole('button', { name: 'Salva il turno' })).toHaveClass('btn-accent');
    expect(screen.getByRole('button', { name: 'Annulla' })).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Modifica il turno della settimana tipo' })).toBeNull());
  });

  it('«Genera N turni» è l\'unico pulsante scuro della vista', async () => {
    render(Modelli);
    await screen.findByRole('button', { name: /^Genera \d+ turni/ });
    expect(document.querySelectorAll('.btn-primary')).toHaveLength(1);
  });

  it('«Si ripete» sono chip con ✓ quando scelti; senza giorni «Salva il turno» è spento e c\'è la riga d\'aiuto', async () => {
    await apriRiga();
    const g = screen.getByRole('group', { name: 'Si ripete' });
    const scelti = within(g).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true');
    expect(scelti.length).toBeGreaterThan(0);
    for (const b of scelti) expect(b.querySelector('svg')).not.toBeNull();
    for (const b of within(g).getAllByRole('button')) expect(b).toHaveClass('chip');
    expect(screen.queryByText('Scegli almeno un giorno per poter salvare.')).toBeNull();
    for (const b of scelti) await fireEvent.click(b);
    expect(scelti[0].querySelector('svg')).toBeNull();
    expect(screen.getByRole('button', { name: 'Salva il turno' })).toBeDisabled();
    expect(screen.getByText('Scegli almeno un giorno per poter salvare.')).toBeInTheDocument();
  });

  it('salvando una riga chiama aggiungiRiga/modificaRiga con gli stessi dati e poi il pannello si chiude', async () => {
    const modifica = vi.spyOn(api, 'modificaRiga').mockResolvedValue(modello('a', 'Inverno'));
    const aggiungi = vi.spyOn(api, 'aggiungiRiga').mockResolvedValue(modello('a', 'Inverno'));
    await apriRiga();
    await fireEvent.click(screen.getByRole('button', { name: /^giovedì$/i })); // un giorno in più: nasce una riga
    await fireEvent.input(screen.getByLabelText('Fine'), { target: { value: '20:00' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Salva il turno' }));
    const base = { postazioneId: 'm1', inizio: '16:00', fine: '20:00', personaId: null };
    await waitFor(() => expect(modifica).toHaveBeenCalledTimes(3));
    expect(modifica).toHaveBeenNthCalledWith(1, 'a', 'a-1', { ...base, giornoSettimana: 1 });
    expect(modifica).toHaveBeenNthCalledWith(2, 'a', 'a-2', { ...base, giornoSettimana: 2 });
    expect(modifica).toHaveBeenNthCalledWith(3, 'a', 'a-3', { ...base, giornoSettimana: 3 });
    expect(aggiungi).toHaveBeenCalledTimes(1);
    expect(aggiungi).toHaveBeenCalledWith('a', { ...base, giornoSettimana: 4 });
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Modifica il turno della settimana tipo' })).toBeNull());
    expect(await screen.findByText('Settimana tipo aggiornata: vale dai prossimi mesi che generi.')).toBeInTheDocument();
  });

  it('mentre salva la riga non si chiude (Esc e «Chiudi»), e un altro turno toccato non la distrugge', async () => {
    let finisci: (m: Modello) => void = () => {};
    vi.spyOn(api, 'modificaRiga').mockReturnValue(new Promise<Modello>((r) => (finisci = r)));
    await apriRiga();
    await fireEvent.click(screen.getByRole('button', { name: 'Salva il turno' }));
    await fireEvent.keyDown(window, { key: 'Escape' });
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    const blocchi = document.querySelectorAll('.blk');
    await fireEvent.click(blocchi[1] as HTMLElement);
    expect(screen.getByRole('heading', { name: 'Modifica il turno della settimana tipo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvo…' })).toBeDisabled();
    finisci(modello('a', 'Inverno'));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Modifica il turno della settimana tipo' })).toBeNull());
  });

  it('«Duplica» chiude la riga aperta della settimana tipo di prima', async () => {
    vi.spyOn(api, 'creaModello').mockResolvedValue(modello('c', 'Copia di Inverno'));
    await apriRiga();
    await fireEvent.click(screen.getByRole('button', { name: /^Duplica/ }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Modifica il turno della settimana tipo' })).toBeNull());
  });

  it('«Nuova settimana tipo…» non svuota la bozza della rinomina', async () => {
    render(Modelli);
    await fireEvent.click(await screen.findByRole('button', { name: /^Rinomina/ }));
    await fireEvent.input(screen.getByLabelText('Nome della settimana tipo'), { target: { value: 'Inverno nuovo' } });
    await fireEvent.click(screen.getByRole('button', { name: /Nuova settimana tipo…/ }));
    await screen.findByRole('dialog', { name: 'Nuova settimana tipo' });
    expect((screen.getByLabelText('Nome della settimana tipo') as HTMLInputElement).value).toBe('Inverno nuovo');
  });

  it('«Elimina il turno» chiede «Elimina?»; chiama togliRiga con gli stessi id', async () => {
    const togli = vi.spyOn(api, 'togliRiga').mockResolvedValue(modello('a', 'Inverno', []));
    await apriRiga();
    const el = screen.getByRole('button', { name: 'Elimina il turno' });
    expect(el).toHaveClass('btn-danger');
    await fireEvent.click(el);
    expect(togli).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: /^Elimina\?/ }));
    await waitFor(() => expect(togli).toHaveBeenCalledWith('a', 'a-1'));
  });

  it('sul telefono: «Aggiungi un turno…» in fondo al giorno al posto del «+» nell\'intestazione', async () => {
    schermo.larga = false;
    render(Modelli);
    const righe = await screen.findAllByRole('button', { name: /^Aggiungi un turno di / });
    expect(righe).toHaveLength(7);
    expect(righe[0]).toHaveAccessibleName(/^Aggiungi un turno di lunedì$/i);
    expect(righe[0].textContent).toContain('Aggiungi un turno…');
    expect(righe[0]).toHaveClass('aggiungi-riga');
    await fireEvent.click(righe[0]);
    expect(await screen.findByRole('dialog', { name: 'Nuovo turno della settimana tipo' })).toBeInTheDocument();
  });

  it('nessun .mini-btn, nessun .x-btn nella pagina', async () => {
    render(Modelli);
    await screen.findByRole('button', { name: /^Genera \d+ turni/ });
    expect(document.querySelector('.mini-btn')).toBeNull();
    expect(document.querySelector('.x-btn')).toBeNull();
  });
});

describe('Settimana tipo – testi, lingua e colori (blocco 7, lotto 3)', () => {
  it('sotto la griglia una riga corta con i numeri e il fumetto «i»; il paragrafo non c\'è più', async () => {
    render(Modelli);
    const riga = (await screen.findByText(/3 turni · 9 h a settimana · 3 senza nessuno/)).closest('.riga-corta') as HTMLElement;
    expect(riga).not.toBeNull();
    expect(riga.textContent).not.toContain('Una postazione è una persona alla volta');
    expect(within(riga).getByRole('button', { name: 'Spiega la settimana tipo' })).toBeInTheDocument();
    expect(screen.queryByText(/Una postazione è una persona alla volta/)).toBeNull();
  });

  it('la riga dei numeri si accorcia con i puntini e lascia fuori la «i»: il testo è in uno span a parte', async () => {
    render(Modelli);
    const testo = (await screen.findByText(/3 senza nessuno/)) as HTMLElement;
    expect(testo).toHaveClass('testo-st');
    expect(testo.parentElement).toHaveClass('riga-corta');
    expect(fonteModelli).toMatch(/\.testo-st\s*\{[^}]*min-width:\s*0[^}]*text-overflow:\s*ellipsis/);
    expect(testo.contains(within(testo.parentElement as HTMLElement).getByRole('button', { name: 'Spiega la settimana tipo' }))).toBe(false);
  });

  it('il fumetto della riga porta il resto del testo, in meno di cinque righe (circa 200 caratteri) e senza l\'ovvio della griglia', async () => {
    render(Modelli);
    const riga = (await screen.findByText(/3 senza nessuno/)).closest('.riga-corta') as HTMLElement;
    await fireEvent.click(within(riga).getByRole('button', { name: 'Spiega la settimana tipo' }));
    await waitFor(() => expect(within(riga).getByRole('status')).toHaveTextContent(/Una postazione è una persona alla volta/));
    const testoFumetto = within(riga).getByRole('status').textContent ?? '';
    expect(testoFumetto.length).toBeLessThan(200);
    expect(testoFumetto).not.toMatch(/Tocca un turno/);
  });

  it('«Genera un mese»: plurali con quanti() e riga corta con il fumetto', async () => {
    render(Modelli);
    expect(await screen.findByText(/^\d+ turni nuovi$/, { selector: 'b' })).toBeInTheDocument();
    expect(screen.getByText(/^\d+ resteranno scoperti$/, { selector: 'b' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spiega come si genera un mese' })).toBeInTheDocument();
    expect(screen.queryByText(/Si può rilanciare/)).toBeNull();
  });

  describe('il giorno chiuso nel calendario di «Genera un mese»', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-23T12:00:00'));
      vi.spyOn(api, 'chiusure').mockResolvedValue({ impiantiGestiti: [], chiusure: [
        { id: 'e1', impiantoId: 'i', tipo: 'CHIUSURA', titolo: 'Immacolata', data: '2026-12-08', dataFine: null, inizio: '00:00:00', fine: '23:59:00', spazi: [], istruttore: null, note: null, annullato: false },
      ] } as never);
    });
    afterEach(() => vi.useRealTimers());

    it('è una cella `chiuso` (non `ferma`) e ha il titolo della chiusura', async () => {
      render(Modelli);
      await waitFor(() => expect(document.querySelectorAll('.cal .g.chiuso')).toHaveLength(1));
      const g = document.querySelector('.cal .g.chiuso') as HTMLElement;
      expect(g).toHaveAttribute('title', 'Immacolata');
      expect(g.className).not.toMatch(/ferma/);
      // la cella è corta: «–» a vista, «chiuso: Immacolata» per lo screen reader (e il nome sta nella riga «Saltati dal calendario»)
      expect(g.querySelector('.sr')).toHaveTextContent('chiuso: Immacolata');
      expect(g.querySelector('[aria-hidden="true"]')).toHaveTextContent('–');
      expect(await screen.findByText(/Saltati dal calendario: Immacolata/)).toBeInTheDocument();
    });
  });

  it('il giorno chiuso è grigio tratteggiato: niente `ferma` nello stile del calendario e della legenda', () => {
    const regole = fonteModelli.match(/\.(cal \.g\.chiuso|legenda-g i\.chiuso)\s*\{[^}]*\}/g) ?? [];
    expect(regole).toHaveLength(2);
    for (const r of regole) {
      expect(r).not.toMatch(/ferma/);
      expect(r).toMatch(/dashed/);
    }
  });

  it('niente taglie da 10, 10,5 o 11 px scritte a mano: si usa la scala', () => {
    expect(fonteModelli).not.toMatch(/font-size:\s*1[01](\.5)?px/);
  });
});

describe('Settimana tipo – tablet (768–1023 px)', () => {
  beforeEach(() => { Object.assign(schermo, { larga: false, media: true }); });
  afterEach(() => { schermo.media = false; });

  it('mostra la griglia (non i giorni in lista) e «Genera un mese…» apre un foglio', async () => {
    render(Modelli);
    expect(await screen.findByRole('grid', { name: 'Settimana tipo per postazione' })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Genera un mese…' }));
    expect(await screen.findByRole('dialog', { name: 'Genera un mese' })).toBeInTheDocument();
  });

  it('un turno della griglia si apre in un foglio, non nel pannello a lato', async () => {
    render(Modelli);
    await waitFor(() => expect(document.querySelector('.blk')).not.toBeNull());
    await fireEvent.click(document.querySelector('.blk') as HTMLElement);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(document.querySelector('aside.lato-p')).toBeNull();
  });
});
