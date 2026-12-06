import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me, type Piano } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import { schermo } from '../lib/schermo.svelte';
import { iso } from '../lib/date';
import PianoVasca from './PianoVasca.svelte';

// jsdom non fa scorrere: la striscia delle fasce e la griglia oraria chiedono di scorrere fino alla fascia o all'attività
Element.prototype.scrollIntoView ??= () => {};
HTMLElement.prototype.scrollTo ??= () => {};

/** Il piano vasca (blocco 7, Piscina, lotti 1 e 2): stati vuoti, un solo principale, niente «compatto». Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: [], admin: false, deveCambiarePassword: false };
const vuoto: Piano = { da: '2026-11-30', a: '2026-11-30', spazi: [], fasce: [], occorrenze: [], impiantiGestiti: ['i1'], impiantiIscrizioni: ['i1'] };

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'personale').mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('PianoVasca – stati vuoti e pulsanti', () => {
  it('mentre carica dice «Carico…»', () => {
    vi.spyOn(api, 'piano').mockReturnValue(new Promise(() => {}));
    render(PianoVasca);
    expect(screen.getByRole('status')).toHaveTextContent('Carico…');
  });

  it('un giorno senza niente dice «Niente in programma in questo giorno.» in una riga di StatoVuoto', async () => {
    vi.spyOn(api, 'piano').mockResolvedValue(vuoto);
    render(PianoVasca);
    expect(await screen.findByText('Niente in programma in questo giorno.')).toHaveClass('testo');
  });

  it('«Nuovo evento…» è l\'unico btn-primary e non è «compatto»', async () => {
    schermo.larga = true;
    vi.spyOn(api, 'piano').mockResolvedValue(vuoto);
    const { container } = render(PianoVasca);
    await screen.findByText('Niente in programma in questo giorno.');
    const nuovo = screen.getByRole('button', { name: 'Nuovo evento…' });
    expect(nuovo).not.toHaveClass('compatto');
    expect(container.querySelectorAll('.btn-primary')).toHaveLength(1);
    schermo.larga = false;
  });
});

const oggi = iso(new Date());
const spazi: Piano['spazi'] = [
  { id: 'v1', impiantoId: 'i1', nome: 'Vasca grande', tipo: 'VASCA', padreId: null, assetto: null },
  { id: 'c1', impiantoId: 'i1', nome: 'Corsia 1', tipo: 'CORSIA', padreId: 'v1', assetto: 2 },
  { id: 'c2', impiantoId: 'i1', nome: 'Corsia 2', tipo: 'CORSIA', padreId: 'v1', assetto: 2 },
];
const pienoDiCorsie: Piano = {
  ...vuoto,
  da: oggi, a: oggi,
  spazi,
  occorrenze: [{
    chiave: 'o1', tipo: 'LEZIONE', categoria: 'SCUOLA_NUOTO', colore: null, titolo: 'Delfini', dettaglio: null, data: oggi, inizio: '17:00:00', fine: '17:45:00',
    spazi: ['c1'], istruttore: null, stato: 'REGOLARE', nota: null, lezioneId: 'l1', corsoId: 'k1', eventoId: null, eccezioneId: null, dataOriginale: null,
    conflitti: [], iscritti: 3, posti: 8,
  }],
};
const chiave = (nome: string) => `leone:${utente.accountId}:${nome}`;

describe('PianoVasca – la barra: periodo e vista, scelte ricordate', () => {
  beforeEach(() => {
    vi.spyOn(api, 'piano').mockResolvedValue(pienoDiCorsie);
    vi.spyOn(api, 'corsi').mockResolvedValue([]);
  });
  afterEach(() => {
    schermo.larga = false;
  });

  it('sul computer la vista è una tendina con le quattro letture (non due segmentati), il titolo è nella barra', async () => {
    schermo.larga = true;
    render(PianoVasca);
    expect(await screen.findByRole('heading', { level: 1, name: 'Piano vasca' })).toBeInTheDocument();
    const tendina = screen.getByRole('combobox', { name: 'Come vedere il piano' }) as HTMLSelectElement;
    expect([...tendina.options].map((o) => o.textContent)).toEqual(['Giorno a fasce', 'Giorno intero', 'Settimana a riquadri', 'Settimana per corsia']);
    expect(document.querySelectorAll('.seg')).toHaveLength(0);
    // il periodo ha le sue frecce, in passo giorno
    expect(screen.getByRole('button', { name: 'Giorno successivo' })).toBeInTheDocument();
  });

  it('scegliere una lettura cambia il passo del periodo e si ricorda: alla volta dopo si riparte da lì', async () => {
    schermo.larga = true;
    const { unmount } = render(PianoVasca);
    const tendina = (await screen.findByRole('combobox', { name: 'Come vedere il piano' })) as HTMLSelectElement;
    await fireEvent.change(tendina, { target: { value: 'settimana-corsie' } });
    expect(screen.getByRole('button', { name: 'Settimana successiva' })).toBeInTheDocument();
    expect(localStorage.getItem(chiave('piano.passo'))).toBe('settimana');
    expect(localStorage.getItem(chiave('piano.settimana'))).toBe('corsie');
    unmount();
    render(PianoVasca);
    const dopo = (await screen.findByRole('combobox', { name: 'Come vedere il piano' })) as HTMLSelectElement;
    expect(dopo.value).toBe('settimana-corsie');
    expect(screen.getByRole('button', { name: 'Settimana precedente' })).toBeInTheDocument();
  });

  it('sul telefono resta il solo Giorno / Settimana (segmentato), e la scelta si ricorda', async () => {
    const { unmount } = render(PianoVasca);
    const gruppo = await screen.findByRole('group', { name: 'Giorno o settimana' });
    expect(gruppo).toHaveClass('seg');
    expect(within(gruppo).getAllByRole('button').map((b) => b.textContent)).toEqual(['Giorno', 'Settimana']);
    await fireEvent.click(within(gruppo).getByRole('button', { name: 'Settimana' }));
    expect(localStorage.getItem(chiave('piano.passo'))).toBe('settimana');
    unmount();
    render(PianoVasca);
    expect(await screen.findByRole('button', { name: 'Settimana' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('dalla settimana al giorno si va a oggi, non al lunedì', async () => {
    render(PianoVasca);
    await fireEvent.click(await screen.findByRole('button', { name: 'Settimana' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Giorno' }));
    expect(screen.getByRole('button', { name: 'Torna a oggi' })).toBeDisabled();
  });
});

describe('PianoVasca – la vasca è una tendina nella card della settimana', () => {
  beforeEach(() => {
    schermo.larga = true;
    localStorage.setItem(chiave('piano.passo'), 'settimana');
    vi.spyOn(api, 'piano').mockResolvedValue({
      ...pienoDiCorsie,
      spazi: [...spazi, { id: 'v2', impiantoId: 'i1', nome: 'Vasca piccola', tipo: 'VASCA', padreId: null, assetto: null }],
    });
  });
  afterEach(() => {
    schermo.larga = false;
  });

  it('con più vasche la tendina «Quale vasca» sta dentro la card, non nella barra, e la scelta si ricorda', async () => {
    const { container } = render(PianoVasca);
    const tendina = (await screen.findByRole('combobox', { name: 'Quale vasca' })) as HTMLSelectElement;
    expect(tendina.closest('.card')).not.toBeNull();
    expect(tendina.closest('header')).toBeNull();
    expect([...tendina.options].map((o) => o.textContent)).toEqual(['Vasca grande', 'Vasca piccola', 'Tutte le vasche']);
    expect(container.querySelector('.seg.quale')).toBeNull();
    await fireEvent.change(tendina, { target: { value: 'tutte' } });
    expect(localStorage.getItem(chiave('piano.vasca'))).toBe('tutte');
  });
});

describe('PianoVasca – un messaggio per pagina', () => {
  beforeEach(() => {
    schermo.larga = true;
    vi.spyOn(api, 'corsi').mockResolvedValue([]);
  });
  afterEach(() => {
    schermo.larga = false;
  });

  it('un evento aggiunto con un avviso è un solo messaggio (avviso, non «Attenzione:» in rosso) e sparisce cambiando giorno', async () => {
    vi.spyOn(api, 'piano').mockResolvedValue(vuoto);
    vi.spyOn(api, 'creaEvento').mockResolvedValue({ valore: {}, avvisi: ['Si sovrappone: Delfini.\nControlla: le corsie.'] } as never);
    render(PianoVasca);
    await fireEvent.click(await screen.findByRole('button', { name: 'Nuovo evento…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Nuovo evento' });
    await fireEvent.submit(foglio.querySelector('form')!);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nuovo evento' })).toBeNull());
    const avviso = await screen.findByText(/Si sovrappone:/);
    expect(avviso.closest('.msg')).not.toHaveAttribute('role');
    expect(screen.getByText('Evento aggiunto al piano.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Attenzione:');
    expect(document.querySelectorAll('.msg')).toHaveLength(1);
    await fireEvent.click(screen.getByRole('button', { name: 'Giorno successivo' }));
    await waitFor(() => expect(screen.queryByText(/Si sovrappone:/)).toBeNull());
  });

  it('l\'errore del caricamento è separato da quello di un\'azione, e ha due righe', async () => {
    const { ErroreApi } = await import('../lib/api');
    vi.spyOn(api, 'piano').mockRejectedValue(new ErroreApi(500, 'Non riesco a caricare il piano: il server non risponde.\nRiprova: tra un momento.'));
    render(PianoVasca);
    const errore = await screen.findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(errore.querySelector('b')).toHaveTextContent('Non riesco a caricare il piano:');
  });

  it('un errore dell\'assetto è il messaggio dell\'azione (due righe), diverso da quello del caricamento', async () => {
    const { ErroreApi } = await import('../lib/api');
    const dow = ((new Date().getDay() + 6) % 7) + 1;
    vi.spyOn(api, 'piano').mockResolvedValue({
      ...pienoDiCorsie,
      spazi: [spazi[0], spazi[1], spazi[2],
        { id: 'c3', impiantoId: 'i1', nome: 'Corsia 3', tipo: 'CORSIA', padreId: 'v1', assetto: 4 }, { id: 'c4', impiantoId: 'i1', nome: 'Corsia 4', tipo: 'CORSIA', padreId: 'v1', assetto: 4 }],
      fasce: [{ id: 'f1', vascaId: 'v1', giornoSettimana: dow, inizio: '17:00:00', fine: '17:45:00', assetto: 2, validaDal: '2020-01-01', validaAl: null }],
    });
    vi.spyOn(api, 'cambiaAssetto').mockRejectedValue(new ErroreApi(409, 'Non si può cambiare: ci sono turni sulle corsie.\nSposta i turni: poi riprova.'));
    render(PianoVasca);
    await fireEvent.click(await screen.findByRole('button', { name: '4 corsie' }));
    const errore = await screen.findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(errore).toHaveTextContent('Non si può cambiare:');
    expect(document.querySelectorAll('.msg')).toHaveLength(1);
  });
});

describe('PianoVasca – la casella libera: un menu con due voci che apre il modulo compilato', () => {
  beforeEach(() => {
    schermo.larga = true;
    vi.spyOn(api, 'piano').mockResolvedValue(pienoDiCorsie);
    vi.spyOn(api, 'corsi').mockResolvedValue([]);
  });
  afterEach(() => {
    schermo.larga = false;
  });

  async function apriMenuPianta() {
    render(PianoVasca);
    const libera = await screen.findByRole('button', { name: /^Corsia 2 libera/ });
    libera.focus();
    await fireEvent.click(libera);
    return { libera, menu: await screen.findByRole('menu') };
  }

  it('nella pianta del giorno: due voci, il fuoco sulla prima, freccia giù alla seconda', async () => {
    const { menu } = await apriMenuPianta();
    const voci = within(menu).getAllByRole('menuitem');
    expect(voci.map((v) => v.textContent?.trim())).toEqual(['Nuovo turno…', 'Nuovo evento…']);
    await waitFor(() => expect(document.activeElement).toBe(voci[0]));
    await fireEvent.keyDown(voci[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(voci[1]);
    await fireEvent.keyDown(voci[1], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(voci[0]);
  });

  it('Esc chiude il menu e il fuoco torna alla corsia libera', async () => {
    const { libera, menu } = await apriMenuPianta();
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    await fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(libera);
  });

  it('«Nuovo turno…» apre il turno già compilato (orario e corsia della casella), senza il segmentato che ripete la scelta', async () => {
    const { menu } = await apriMenuPianta();
    await fireEvent.click(within(menu).getByRole('menuitem', { name: 'Nuovo turno…' }));
    const foglio = await screen.findByRole('dialog', { name: /^Nuovo turno · / });
    expect(within(foglio).queryByRole('group', { name: 'Cosa aggiungere' })).toBeNull();
    expect((within(foglio).getByLabelText('Inizio') as HTMLInputElement).value).toBe('17:00');
    expect((within(foglio).getByLabelText('Fine') as HTMLInputElement).value).toBe('17:45');
    expect(within(foglio).getByRole('button', { name: /^2/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(foglio).getByRole('button', { name: 'Aggiungi il turno' })).toHaveClass('btn-accent');
    expect(within(foglio).getByRole('button', { name: 'Annulla' })).toBeInTheDocument();
  });

  it('«Nuovo evento…» apre l\'evento già compilato (giorno, inizio e corsia)', async () => {
    const { menu } = await apriMenuPianta();
    await fireEvent.click(within(menu).getByRole('menuitem', { name: 'Nuovo evento…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Nuovo evento' });
    expect((within(foglio).getByLabelText('Inizio') as HTMLInputElement).value).toBe('17:00');
    expect((foglio.querySelector('input[type="date"]') as HTMLInputElement).value).toBe(oggi);
    expect(within(foglio).getByRole('button', { name: /^2/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('nella settimana per corsia il menu è lo stesso', async () => {
    localStorage.setItem(chiave('piano.passo'), 'settimana');
    localStorage.setItem(chiave('piano.settimana'), 'corsie');
    render(PianoVasca);
    const libera = await screen.findByRole('button', { name: /^Corsia 2 libera/ });
    await fireEvent.click(libera);
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((v) => v.textContent?.trim())).toEqual(['Nuovo turno…', 'Nuovo evento…']);
    await fireEvent.click(within(menu).getByRole('menuitem', { name: 'Nuovo turno…' }));
    expect(await screen.findByRole('dialog', { name: /^Nuovo turno · / })).toBeInTheDocument();
  });

  it('nel giorno intero la casella è un pulsante vero, nel giro del Tab, e apre lo stesso menu', async () => {
    localStorage.setItem(chiave('piano.giorno'), 'orario');
    render(PianoVasca);
    const casella = await screen.findByRole('button', { name: /Corsia 2: aggiungi un turno o un evento/ });
    expect(casella.tagName).toBe('BUTTON');
    expect(casella).toHaveAttribute('tabindex', '0');
    casella.focus();
    await fireEvent.click(casella);
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((v) => v.textContent?.trim())).toEqual(['Nuovo turno…', 'Nuovo evento…']);
    const quando = /(\d\d:\d\d)$/.exec(menu.querySelector('.lbl')!.textContent!)![1];
    await fireEvent.click(within(menu).getByRole('menuitem', { name: 'Nuovo evento…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Nuovo evento' });
    expect((within(foglio).getByLabelText('Inizio') as HTMLInputElement).value).toBe(quando);
    expect(within(foglio).getByRole('button', { name: /^2/ })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('PianoVasca – i dati che partono dalla casella libera', () => {
  const dowOggi = ((new Date().getDay() + 6) % 7) + 1;
  const corso = { id: 'k1', nome: 'Delfini', attivo: true } as never;
  beforeEach(() => {
    schermo.larga = true;
    vi.spyOn(api, 'piano').mockResolvedValue(pienoDiCorsie);
    vi.spyOn(api, 'corsi').mockResolvedValue([corso]);
  });
  afterEach(() => {
    schermo.larga = false;
  });

  it('pianta del giorno, «Nuovo turno…»: aggiungiLezione riceve giorno, orario della fascia e corsia della casella', async () => {
    const aggiungi = vi.spyOn(api, 'aggiungiLezione').mockResolvedValue({ valore: {}, avvisi: [] } as never);
    render(PianoVasca);
    await fireEvent.click(await screen.findByRole('button', { name: /^Corsia 2 libera/ }));
    await fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Nuovo turno…' }));
    const foglio = await screen.findByRole('dialog', { name: /^Nuovo turno · / });
    await fireEvent.change(await within(foglio).findByLabelText('Corso'), { target: { value: 'k1' } });
    await fireEvent.submit(foglio.querySelector('form')!);
    await waitFor(() => expect(aggiungi).toHaveBeenCalledTimes(1));
    expect(aggiungi).toHaveBeenCalledWith('k1', expect.objectContaining({
      giornoSettimana: dowOggi, inizio: '17:00', fine: '17:45', validaDal: oggi, spazi: ['c2'], cadenza: 'SETTIMANALE',
    }));
  });

  it('pianta del giorno, «Nuovo evento…»: creaEvento riceve data, inizio, la fine della fascia (non un\'ora dopo) e la corsia', async () => {
    const crea = vi.spyOn(api, 'creaEvento').mockResolvedValue({ valore: {}, avvisi: [] } as never);
    render(PianoVasca);
    await fireEvent.click(await screen.findByRole('button', { name: /^Corsia 2 libera/ }));
    await fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Nuovo evento…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Nuovo evento' });
    expect((within(foglio).getByLabelText('Fine') as HTMLInputElement).value).toBe('17:45');
    await fireEvent.submit(foglio.querySelector('form')!);
    await waitFor(() => expect(crea).toHaveBeenCalledTimes(1));
    expect(crea).toHaveBeenCalledWith(expect.objectContaining({ data: oggi, inizio: '17:00', fine: '17:45', spazi: ['c2'], impiantoId: 'i1' }));
  });

  it('giorno intero: la fine proposta è 45 minuti dopo l\'inizio, per il turno e per l\'evento', async () => {
    localStorage.setItem(chiave('piano.giorno'), 'orario');
    const crea = vi.spyOn(api, 'creaEvento').mockResolvedValue({ valore: {}, avvisi: [] } as never);
    const aggiungi = vi.spyOn(api, 'aggiungiLezione').mockResolvedValue({ valore: {}, avvisi: [] } as never);
    const piu45 = (h: string) => {
      const m = Number(h.slice(0, 2)) * 60 + Number(h.slice(3)) + 45;
      return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    };
    render(PianoVasca);
    const apri = async (voce: string) => {
      const casella = await screen.findByRole('button', { name: /Corsia 2: aggiungi un turno o un evento/ });
      await fireEvent.click(casella);
      const menu = await screen.findByRole('menu');
      const inizio = /(\d\d:\d\d)$/.exec(menu.querySelector('.lbl')!.textContent!)![1];
      await fireEvent.click(within(menu).getByRole('menuitem', { name: voce }));
      return inizio;
    };
    const inizioEv = await apri('Nuovo evento…');
    const ev = await screen.findByRole('dialog', { name: 'Nuovo evento' });
    await fireEvent.submit(ev.querySelector('form')!);
    await waitFor(() => expect(crea).toHaveBeenCalledTimes(1));
    expect(crea).toHaveBeenCalledWith(expect.objectContaining({ data: oggi, inizio: inizioEv, fine: piu45(inizioEv), spazi: ['c2'] }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const inizioTu = await apri('Nuovo turno…');
    const tu = await screen.findByRole('dialog', { name: /^Nuovo turno · / });
    await fireEvent.change(await within(tu).findByLabelText('Corso'), { target: { value: 'k1' } });
    await fireEvent.submit(tu.querySelector('form')!);
    await waitFor(() => expect(aggiungi).toHaveBeenCalledTimes(1));
    expect(aggiungi).toHaveBeenCalledWith('k1', expect.objectContaining({ giornoSettimana: dowOggi, inizio: inizioTu, fine: piu45(inizioTu), validaDal: oggi, spazi: ['c2'] }));
  });

  it('con «Nuova fascia» aperta nel foglio delle fasce Esc torna all\'elenco e il foglio resta aperto', async () => {
    render(PianoVasca);
    await fireEvent.click(await screen.findByRole('button', { name: /^Fasce del / }));
    const foglio = await screen.findByRole('dialog', { name: /^Modifica le fasce/ });
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Aggiungi una fascia…' }));
    expect(within(foglio).getByRole('button', { name: 'Aggiungi la fascia' })).toBeInTheDocument();
    await fireEvent.keyDown(document.activeElement ?? window, { key: 'Escape' });
    await waitFor(() => expect(within(foglio).queryByRole('button', { name: 'Aggiungi la fascia' })).toBeNull());
    expect(screen.getByRole('dialog', { name: /^Modifica le fasce/ })).toBeInTheDocument();
    expect(within(foglio).getByRole('button', { name: 'Aggiungi una fascia…' })).toBeInTheDocument();
    // un secondo Esc, ora dall'elenco, chiude il foglio
    await fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('PianoVasca – i fogli non si chiudono mentre salvano', () => {
  beforeEach(() => {
    schermo.larga = true;
    vi.spyOn(api, 'piano').mockResolvedValue(vuoto);
  });
  afterEach(() => {
    schermo.larga = false;
  });

  it('«Nuovo evento…»: salvando il pulsante dice «Salvo…» (gerundio) e Esc non chiude; poi il foglio si chiude e il «fatto» va nella pagina', async () => {
    let finisci: (v: unknown) => void = () => {};
    vi.spyOn(api, 'creaEvento').mockReturnValue(new Promise((r) => (finisci = r)) as never);
    render(PianoVasca);
    await fireEvent.click(await screen.findByRole('button', { name: 'Nuovo evento…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Nuovo evento' });
    expect(within(foglio).getByRole('button', { name: "Aggiungi l'evento" })).toHaveClass('btn-accent');
    await fireEvent.submit(foglio.querySelector('form')!);
    await waitFor(() => expect(within(foglio).getByRole('button', { name: 'Aggiungo…' })).toBeDisabled());
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Nuovo evento' })).toBeInTheDocument();
    finisci({ valore: {}, avvisi: [] });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nuovo evento' })).toBeNull());
    expect(await screen.findByText('Evento aggiunto al piano.')).toBeInTheDocument();
  });
});

describe('PianoVasca – posti tenuti', () => {
  afterEach(() => {
    schermo.larga = false;
  });
  const conTenuti = (tenuti: number): Piano => ({ ...pienoDiCorsie, occorrenze: [{ ...pienoDiCorsie.occorrenze[0], iscritti: 6, posti: 8, postiTenuti: tenuti }] });

  it('il blocco del turno dice «N tenuti» e risulta pieno se iscritti e tenuti riempiono i posti', async () => {
    vi.spyOn(api, 'piano').mockResolvedValue(conTenuti(2));
    vi.spyOn(api, 'corsi').mockResolvedValue([]);
    schermo.larga = true;
    render(PianoVasca);
    await fireEvent.change(await screen.findByRole('combobox', { name: 'Come vedere il piano' }), { target: { value: 'settimana-riquadri' } });
    const dove = await waitFor(() => {
      const el = [...document.querySelectorAll('.dove-c')].find((e) => /6\/8/.test(e.textContent ?? ''));
      expect(el).toBeTruthy();
      return el!;
    });
    expect(dove.textContent).toContain('2 tenuti');
    expect(dove).toHaveClass('pieno');
  });

  it('senza posti tenuti niente testo in più e il turno con posti liberi non è pieno', async () => {
    vi.spyOn(api, 'piano').mockResolvedValue(conTenuti(0));
    vi.spyOn(api, 'corsi').mockResolvedValue([]);
    schermo.larga = true;
    render(PianoVasca);
    await fireEvent.change(await screen.findByRole('combobox', { name: 'Come vedere il piano' }), { target: { value: 'settimana-riquadri' } });
    const dove = await waitFor(() => {
      const el = [...document.querySelectorAll('.dove-c')].find((e) => /6\/8/.test(e.textContent ?? ''));
      expect(el).toBeTruthy();
      return el!;
    });
    expect(dove.textContent).not.toContain('tenuti');
    expect(dove).not.toHaveClass('pieno');
  });
});
