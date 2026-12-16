import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Me, type PaginaAttesa, type TurnoPosti, type VoceAttesa } from '../lib/api';
import { annunciCorrenti } from '../lib/annuncia';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import ListaAttesa from './ListaAttesa.svelte';

/**
 * Liste d'attesa: messaggi nella scheda/riga, soprannumero, riquadri, stati vuoti,
 * tabella/schede e ordinamento «Persone in attesa» (ADR 0034), fogli di avviso e conferma interesse,
 * pulsanti secondari, barra selezione multipla, «Rimuovi?» e plurali. Dati inventati.
 */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI'], admin: false, deveCambiarePassword: false };
const voce = (n: string, pos: number, o: Partial<VoceAttesa> = {}): VoceAttesa => ({
  id: `v-${n}`, personaId: `p-${n}`, nome: n, cognome: 'Prova', dataNascita: null, eta: 8, aggiuntaIl: '2026-11-01T10:00:00Z', note: null, avvisataIl: null,
  avvisoAVoce: false, rispostaEntro: null, senzaRispostaIl: null, confermaChiestaIl: null, confermataIl: null, posizione: pos, contatti: ['x@esempio.test'], passaggio: false, ...o,
});
const turno = (id: string, corso: string, liberoDal: string | null, attesa: VoceAttesa[], extra: Partial<TurnoPosti> = {}): TurnoPosti => ({
  lezioneId: id, corsoId: `c-${id}`, corso, tipo: null, colore: null, etaDa: null, etaA: null, giornoSettimana: 1, inizio: '17:00', fine: '17:45',
  posti: 8, occupati: liberoDal ? 7 : 8, liberi: liberoDal ? 1 : 0, liberoDal, inAttesa: attesa.length, attesa, ...extra,
});
const pagina = (turni: TurnoPosti[]): PaginaAttesa => ({ oggi: '2026-11-18', societa: 'Società di prova', giorniRisposta: 3, turni, storico: [] });
const conPosto = () => pagina([turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1), voce('Bruno', 2), voce('Carla', 3)])]);

const schermo0 = { media: schermo.media, larga: schermo.larga };
beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  Object.assign(schermo, schermo0);
});

const tile = (nome: string) => [...document.querySelectorAll('.riep .tile')].find((t) => t.querySelector('.lbl')?.textContent === nome) as HTMLElement;
const foglio = () => screen.getByRole('dialog');
const escDalFoglio = () => fireEvent.keyDown(window, { key: 'Escape' });

describe('Liste d\'attesa – messaggio nella scheda del turno', () => {
  it('«Iscrivi in soprannumero» e l\'errore stanno nella scheda del turno, non in cima alla pagina', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1)]), turno('t2', 'Acquagym', '2026-11-18', [voce('Bruno', 1)])]));
    vi.spyOn(api, 'iscriviDaAttesa').mockRejectedValue(new ErroreApi(409, 'Il turno è al completo: chi si iscrive va in soprannumero.', false, 'TURNO_PIENO'));
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi Bruno Prova' }));
    const allarme = await screen.findByTestId('messaggio');
    const scheda = allarme.closest('article') as HTMLElement;
    expect(scheda.textContent).toContain('Acquagym');
    expect(scheda.querySelector('button.btn-secondary:not(.btn-sm)')?.textContent).toBe('Iscrivi in soprannumero');
    expect(document.querySelectorAll('.msg').length).toBe(1);
    expect(document.querySelector('section.page > .msg')).toBeNull();
  });

  it('un\'azione su un\'altra scheda sposta il messaggio: ce n\'è sempre uno solo', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1)]), turno('t2', 'Acquagym', '2026-11-18', [voce('Bruno', 1)])]));
    const iscrivi = vi.spyOn(api, 'iscriviDaAttesa');
    iscrivi.mockRejectedValueOnce(new ErroreApi(409, 'Il turno è al completo.', false, 'TURNO_PIENO'));
    iscrivi.mockResolvedValueOnce({} as never);
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi Bruno Prova' }));
    await screen.findByTestId('messaggio');
    await fireEvent.click(screen.getByRole('button', { name: 'Iscrivi Anna Prova' }));
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    expect(document.querySelector('.msg.ok')?.closest('article')?.textContent).toContain('Scuola nuoto');
    expect(document.querySelector('.msg.err')).toBeNull();
    await waitFor(() => expect(annunciCorrenti().status).toContain('Scuola nuoto')); // l'esito va nella regione cortese
    expect(screen.queryByText('Iscrivi in soprannumero')).toBeNull();
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });
});

describe('Liste d\'attesa – soprannumero e cambi', () => {
  it('«Iscrivi in soprannumero» forza e il «fatto» sta nella stessa scheda', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1)])]));
    const iscrivi = vi.spyOn(api, 'iscriviDaAttesa');
    iscrivi.mockRejectedValueOnce(new ErroreApi(409, 'Il turno è al completo.', false, 'TURNO_PIENO'));
    iscrivi.mockResolvedValueOnce({} as never);
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi Anna Prova' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi in soprannumero' }));
    await waitFor(() => expect(iscrivi).toHaveBeenCalledTimes(2));
    expect(iscrivi.mock.calls[1][1]).toMatchObject({ forza: true });
    const ok = await waitFor(() => {
      const m = document.querySelector('.msg.ok');
      expect(m).not.toBeNull();
      return m as HTMLElement;
    });
    expect(ok).toHaveTextContent(', in soprannumero.');
    expect(ok.closest('article')?.textContent).toContain('Scuola nuoto');
  });

  it('vista Persone: il messaggio di «Iscrivi al turno» sta nella riga della persona', async () => {
    localStorage.setItem('leone:a1:attesa.vista', 'persone');
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1)]), turno('t2', 'Acquagym', null, [voce('Bruno', 1)])]));
    vi.spyOn(api, 'iscriviDaAttesa').mockResolvedValue({} as never);
    render(ListaAttesa);
    await screen.findByText('Bruno Prova');
    await fireEvent.click(screen.getByRole('button', { name: 'Altre azioni per Anna Prova' }));
    await fireEvent.click(await screen.findByRole('menuitem', { name: 'Iscrivi al turno' }));
    const ok = await waitFor(() => {
      const m = document.querySelector('.msg.ok');
      expect(m).not.toBeNull();
      return m as HTMLElement;
    });
    const riga = ok.closest('.riga') as HTMLElement;
    expect(riga.textContent).toContain('Anna');
    expect(riga.textContent).not.toContain('Bruno');
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });

  it('un messaggio e un cambio di vista: il messaggio non resta', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1)])]));
    vi.spyOn(api, 'iscriviDaAttesa').mockResolvedValue({} as never);
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi Anna Prova' }));
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    await fireEvent.click(within(screen.getByRole('group', { name: "Come mostrare le liste d'attesa" })).getByRole('button', { name: /Persone/ }));
    await waitFor(() => expect(document.querySelectorAll('.msg').length).toBe(0));
  });

  it('tolto l\'ultimo del turno al completo il «fatto» resta, sopra la riga vuota', async () => {
    const spia = vi.spyOn(api, 'paginaAttesa');
    spia.mockResolvedValueOnce(pagina([turno('t2', 'Acquagym', null, [voce('Bruno', 1)])]));
    spia.mockResolvedValue(pagina([]));
    vi.spyOn(api, 'rinunciaAttesa').mockResolvedValue(undefined);
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('button', { name: /Acquagym/ }));
    await fireEvent.click(screen.getByRole('button', { name: /Rimuovi/ }));
    await fireEvent.click(screen.getByRole('button', { name: /Rimuovi/ }));
    await screen.findByText('Nessun turno al completo.');
    await waitFor(() => expect(document.querySelector('.msg.ok')).toHaveTextContent("Bruno Prova rimosso dalla lista d'attesa."));
  });
});

describe('Liste d\'attesa – riquadri', () => {
  it('il primo riquadro è il comune scuro; «Senza risposta» non è ambra senza scaduti', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1)])]));
    render(ListaAttesa);
    await screen.findByText('Posti da assegnare', { selector: '.lbl' });
    expect(tile('Posti da assegnare')).toHaveClass('t-hero');
    expect(tile('Senza risposta')).not.toHaveClass('t-warn');
    expect(document.querySelector('.hero-t')).toBeNull();
  });

  it('con un avviso scaduto «Senza risposta» è ambra', async () => {
    const scaduta: VoceAttesa = { ...voce('Anna', 1), avvisataIl: '2026-11-10T10:00:00Z', rispostaEntro: '2026-11-13' };
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([turno('t1', 'Scuola nuoto', '2026-11-18', [scaduta])]));
    render(ListaAttesa);
    await screen.findByText('Posti da assegnare', { selector: '.lbl' });
    expect(tile('Senza risposta')).toHaveClass('t-warn');
  });
});

describe('Liste d\'attesa – stati vuoti e caricamento', () => {
  it('senza turni: righe grigie (StatoVuoto) dentro una card, niente riquadri tratteggiati', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([]));
    render(ListaAttesa);
    for (const t of ['Nessun posto libero.', 'Nessun turno al completo.', 'Ancora niente.']) {
      const riga = (await screen.findByText(t)).closest('.stato-vuoto');
      expect(riga, t).not.toBeNull();
    }
    expect(screen.getByText('Nessun posto libero.').closest('.stato-vuoto')?.parentElement).toHaveClass('card');
    expect(document.querySelector('.vuoto')).toBeNull();
  });

  it('mentre carica dice «Carico…»', () => {
    vi.spyOn(api, 'paginaAttesa').mockReturnValue(new Promise(() => {}));
    render(ListaAttesa);
    expect(screen.getByRole('status')).toHaveTextContent('Carico…');
  });

  it('se il caricamento fallisce c\'è un solo messaggio', async () => {
    vi.spyOn(api, 'paginaAttesa').mockRejectedValue(new Error('no'));
    render(ListaAttesa);
    expect(await screen.findByTestId('messaggio')).toHaveTextContent('Non riesco a caricare le liste d\'attesa.');
    expect(document.querySelectorAll('.msg').length).toBe(1);
    expect(screen.queryByText('Carico…')).toBeNull();
  });
});

describe('Persone in attesa – ordine e tabella (ADR 0034)', () => {
  // Bruno aspetta da più tempo, poi Chiara, poi Anna; per cognome: Anna Bianchi, Chiara Neri, Bruno Verdi
  const paginaOrdine: PaginaAttesa = pagina([
    turno('t1', 'Delfino Verde', null, [
      voce('Bruno', 1, { cognome: 'Verdi', aggiuntaIl: '2026-09-01T10:00:00Z' }),
      voce('Anna', 1, { cognome: 'Bianchi', aggiuntaIl: '2026-11-10T10:00:00Z' }),
    ], { tipo: 'SCUOLA_NUOTO' }),
    turno('t2', 'Acqua Blu', null, [
      voce('Chiara', 1, { cognome: 'Neri', aggiuntaIl: '2026-10-01T10:00:00Z' }),
    ], { tipo: 'SCUOLA_NUOTO' }),
  ]);
  const nomi = () => [...document.querySelectorAll('.elenco-persone .nome')].map((e) => e.textContent);

  beforeEach(() => {
    localStorage.setItem('leone:a1:attesa.vista', 'persone');
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(paginaOrdine);
    schermo.media = true;
    schermo.larga = true;
  });

  describe('tabella da 768 px', () => {
    it('parte da «Da quanto», dal più lungo; le intestazioni ordinano con aria-sort e il secondo tocco inverte', async () => {
      render(ListaAttesa);
      await screen.findByText('Bruno Verdi');
      expect(nomi()).toEqual(['Bruno Verdi', 'Chiara Neri', 'Anna Bianchi']);
      const th = (n: string) => screen.getAllByRole('columnheader').find((h) => h.textContent?.includes(n))!;
      expect(th('Da quanto')).toHaveAttribute('aria-sort', 'descending');
      const u = userEvent.setup();
      await u.click(within(th('Persona')).getByRole('button'));
      expect(nomi()).toEqual(['Anna Bianchi', 'Chiara Neri', 'Bruno Verdi']);
      expect(th('Persona')).toHaveAttribute('aria-sort', 'ascending');
      await u.click(within(th('Persona')).getByRole('button'));
      expect(nomi()).toEqual(['Bruno Verdi', 'Chiara Neri', 'Anna Bianchi']);
      await u.click(within(th('Aspetta')).getByRole('button'));
      expect(nomi()).toEqual(['Chiara Neri', 'Bruno Verdi', 'Anna Bianchi']); // «Acqua Blu» prima di «Delfino Verde»
      expect(localStorage.getItem('leone:a1:ordine.attesa.persone')).toBe('corso:su');
    });

    it('con la tabella il menu «Ordina per» non c\'è', async () => {
      render(ListaAttesa);
      await screen.findByText('Bruno Verdi');
      expect(screen.queryByRole('button', { name: /^Ordina per/ })).toBeNull();
    });

    it('la scelta salvata si ritrova alla visita dopo', async () => {
      localStorage.setItem('leone:a1:ordine.attesa.persone', 'persona:giu');
      render(ListaAttesa);
      await screen.findByText('Bruno Verdi');
      expect(nomi()).toEqual(['Bruno Verdi', 'Chiara Neri', 'Anna Bianchi']);
    });

    it('la vecchia scelta «attesa.ordine» si traduce una volta e poi sparisce', async () => {
      localStorage.setItem('leone:a1:attesa.ordine', 'nome');
      render(ListaAttesa);
      await screen.findByText('Bruno Verdi');
      expect(nomi()).toEqual(['Anna Bianchi', 'Chiara Neri', 'Bruno Verdi']);
      expect(localStorage.getItem('leone:a1:ordine.attesa.persone')).toBe('persona:su');
      expect(localStorage.getItem('leone:a1:attesa.ordine')).toBeNull();
    });
  });

  describe('schede sotto 768 px', () => {
    beforeEach(() => {
      schermo.media = false;
      schermo.larga = false;
    });

    it('una scheda per persona: nome in alto, «Da quanto» e «Aspetta» sotto; niente intestazioni', async () => {
      render(ListaAttesa);
      await screen.findByText('Bruno Verdi');
      expect(screen.queryByRole('table')).toBeNull();
      const schede = within(screen.getByRole('list', { name: 'Persone in attesa' })).getAllByRole('listitem');
      expect(schede).toHaveLength(3);
      expect(schede[0].querySelector('.nome-s')).toHaveTextContent('Bruno Verdi');
      expect(within(schede[0]).getByText('Da quanto')).toBeInTheDocument();
      expect(within(schede[0]).getByText('Aspetta')).toBeInTheDocument();
      expect(within(schede[0]).getByText('Delfino Verde')).toBeInTheDocument();
    });

    it('l\'ordine si sceglie dal menu «Ordina per» nella barra e vale anche per la tabella', async () => {
      render(ListaAttesa);
      await screen.findByText('Bruno Verdi');
      const u = userEvent.setup();
      const pulsante = screen.getByRole('button', { name: 'Ordina per: Da quanto, dal più lungo' });
      expect(pulsante.closest('header')).not.toBeNull();
      await u.click(pulsante);
      await u.click(screen.getByRole('menuitemradio', { name: 'Persona' }));
      await waitFor(() => expect(nomi()).toEqual(['Anna Bianchi', 'Chiara Neri', 'Bruno Verdi']));
      expect(screen.getByRole('button', { name: 'Ordina per: Persona, dalla A alla Z' })).toBeInTheDocument();
      expect(localStorage.getItem('leone:a1:ordine.attesa.persone')).toBe('persona:su');
    });

    it('il menu non c\'è nella vista «Posti da assegnare»', async () => {
      localStorage.setItem('leone:a1:attesa.vista', 'posti');
      render(ListaAttesa);
      await screen.findByRole('heading', { level: 1, name: "Liste d'attesa" });
      expect(screen.queryByRole('button', { name: /^Ordina per/ })).toBeNull();
    });
  });
});

/** Le due viste aprono lo stesso foglio: ognuna dal suo pulsante */
const DALLE_VISTE: [string, string, () => Promise<void>][] = [
  ['Posti da assegnare', 'posti', async () => { await fireEvent.click(await screen.findByRole('button', { name: 'Avvisa del posto…' })); }],
  ['Persone in attesa', 'persone', async () => { await fireEvent.click(await screen.findByRole('button', { name: 'Avvisa' })); }],
];

describe.each(DALLE_VISTE)('Avviso nel foglio · vista %s', (_vista, preferenza, apri) => {
  beforeEach(() => localStorage.setItem('leone:a1:attesa.vista', preferenza));

  it('si apre nel foglio con «Manda l\'avviso» pieno, «Annulla» e «Avvisato a voce» sotto; Esc chiude', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    await apri();
    const f = within(foglio());
    expect(f.getByRole('heading', { name: 'Avviso ad Anna Prova' })).toBeInTheDocument();
    expect(f.getByRole('button', { name: "Manda l'avviso" })).toHaveClass('btn-accent');
    expect(f.getByRole('button', { name: 'Annulla' })).toBeInTheDocument();
    const aVoce = f.getByRole('button', { name: 'Avvisato a voce' });
    // «Avvisato a voce» sta nello spazio sotto i pulsanti principali
    expect(aVoce.compareDocumentPosition(f.getByRole('button', { name: "Manda l'avviso" })) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(document.querySelector('form.card.avviso')).toBeNull();
    await escDalFoglio();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('mentre manda il foglio non si chiude (Esc non fa niente); poi si chiude e il «fatto» sta nella riga', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    let finisci!: (v: { emailId: string; stato: 'INVIATA'; errore: null }) => void;
    vi.spyOn(api, 'avvisaAttesa').mockReturnValue(new Promise((ok) => { finisci = ok; }));
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    await waitFor(() => expect(within(foglio()).getByRole('button', { name: 'Mando…' })).toBeDisabled());
    // durante l'invio nessun altro pulsante del foglio lavora: né «Avvisato a voce» né «Annulla»
    expect(within(foglio()).getByRole('button', { name: 'Avvisato a voce' })).toBeDisabled();
    expect(within(foglio()).getByRole('button', { name: 'Annulla' })).toBeDisabled();
    await escDalFoglio();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    finisci({ emailId: 'e1', stato: 'INVIATA', errore: null });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const ok = await waitFor(() => {
      const m = document.querySelector('.msg.ok');
      expect(m).not.toBeNull();
      return m as HTMLElement;
    });
    expect(ok).toHaveTextContent('Avviso inviato a x@esempio.test.');
    expect(ok.closest('article, .riga')?.textContent).toContain(_vista === 'Posti da assegnare' ? 'Scuola nuoto' : 'Anna');
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });

  it('un errore resta nel foglio, su due righe con l\'attacco in grassetto, col testo scritto; il «fatto» non c\'è', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'avvisaAttesa').mockRejectedValue(new ErroreApi(500, 'il server di posta non risponde.'));
    render(ListaAttesa);
    await apri();
    const oggetto = within(foglio()).getByLabelText('Oggetto');
    await fireEvent.input(oggetto, { target: { value: 'Oggetto cambiato' } });
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    const errore = await within(foglio()).findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(errore.querySelector('b')).toHaveTextContent('Avviso non partito:');
    expect(errore).toHaveTextContent('il server di posta non risponde.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(foglio()).getByLabelText('Oggetto')).toHaveValue('Oggetto cambiato');
    expect(document.querySelectorAll('.msg').length).toBe(1);
    expect(foglio().querySelector('p.msg')).toBe(errore);
  });

  it('«Avvisato a voce» chiude il foglio e scrive il «fatto» con i giorni per rispondere', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    const aVoce = vi.spyOn(api, 'avvisataAVoce').mockResolvedValue(undefined);
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Avvisato a voce' }));
    await waitFor(() => expect(aVoce).toHaveBeenCalledWith('v-Anna'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Anna Prova: avviso a voce segnato, ha 3 giorni per rispondere.')).toBeInTheDocument();
  });
});

describe.each(DALLE_VISTE)('Avviso non partito · vista %s', (_vista, preferenza, apri) => {
  beforeEach(() => localStorage.setItem('leone:a1:attesa.vista', preferenza));
  it('se la posta non parte il foglio si chiude e la card ha un avviso ambra su due righe, non un «fatto» verde', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'avvisaAttesa').mockResolvedValue({ emailId: 'e1', stato: 'NON_INVIATA', errore: null });
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const m = await waitFor(() => {
      const x = document.querySelector('.msg.err');
      expect(x).not.toBeNull();
      return x as HTMLElement;
    });
    expect(document.querySelector('.msg.ok')).toBeNull();
    expect(m).not.toHaveAttribute('role');
    expect(m.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(m.querySelector('b')).toHaveTextContent('Avviso registrato, non partito:');
    // è già registrato: la seconda riga dice che il conto è partito, senza chiedere «Avvisato a voce»
    expect(m.querySelectorAll('.riga-b')[1]).toHaveTextContent('Telefona alla famiglia: ha 3 giorni per rispondere da oggi.');
    expect(m).not.toHaveTextContent('Avvisato a voce');
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });
});

describe.each(DALLE_VISTE)('Avviso: «Avvisato a voce» e invii non riusciti · vista %s', (_vista, preferenza, apri) => {
  beforeEach(() => localStorage.setItem('leone:a1:attesa.vista', preferenza));

  it('durante «Avvisato a voce» il foglio non si chiude: «Annulla», «Manda l\'avviso» e Esc non fanno niente', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    let finisci!: () => void;
    vi.spyOn(api, 'avvisataAVoce').mockReturnValue(new Promise<void>((ok) => { finisci = ok; }));
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Avvisato a voce' }));
    await waitFor(() => expect(within(foglio()).getByRole('button', { name: 'Avvisato a voce' })).toBeDisabled());
    expect(within(foglio()).getByRole('button', { name: 'Annulla' })).toBeDisabled();
    expect(within(foglio()).getByRole('button', { name: "Manda l'avviso" })).toBeDisabled();
    await escDalFoglio();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    finisci();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('senza email o con l\'invio fallito niente è registrato: l\'errore resta nel foglio su due righe, col testo scritto', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'avvisaAttesa').mockResolvedValue({ emailId: 'e1', stato: 'ERRORE', errore: 'casella piena' });
    render(ListaAttesa);
    await apri();
    await fireEvent.input(within(foglio()).getByLabelText('Oggetto'), { target: { value: 'Oggetto cambiato' } });
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    const errore = await within(foglio()).findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(errore.querySelector('b')).toHaveTextContent('Avviso non partito:');
    expect(errore).toHaveTextContent('casella piena');
    expect(within(foglio()).getByLabelText('Oggetto')).toHaveValue('Oggetto cambiato');
    expect(within(foglio()).getByRole('button', { name: "Manda l'avviso" })).toBeEnabled();
    expect(within(foglio()).getByRole('button', { name: 'Avvisato a voce' })).toBeEnabled();
    expect(document.querySelectorAll('.msg').length).toBe(1);
    expect(foglio().querySelector('p.msg')).toBe(errore);
  });

  it('se «Avvisato a voce» non riesce l\'errore è il suo, su due righe, e non resta quello dell\'email', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'avvisaAttesa').mockRejectedValue(new ErroreApi(500, 'la posta non risponde.'));
    vi.spyOn(api, 'avvisataAVoce').mockRejectedValue(new ErroreApi(500, 'il server non risponde.'));
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    expect(await within(foglio()).findByTestId('messaggio')).toHaveTextContent('Avviso non partito:');
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Avvisato a voce' }));
    await waitFor(() => expect(within(foglio()).getByTestId('messaggio')).toHaveTextContent('Avviso a voce non segnato:'));
    const errore = within(foglio()).getByTestId('messaggio');
    expect(errore).not.toHaveTextContent('la posta non risponde');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(errore.querySelectorAll('.riga-b')[1]).toHaveTextContent('Puoi riprovare tra poco.');
    expect(within(foglio()).getAllByTestId('messaggio')).toHaveLength(1);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('dopo un avviso riuscito il fuoco è sulla card, anche se il pulsante da cui si era aperto non c\'è più', async () => {
    const dopo = conPosto();
    dopo.turni[0].attesa[0] = { ...dopo.turni[0].attesa[0], avvisataIl: '2026-11-18T10:00:00Z', rispostaEntro: '2026-11-21' };
    const spia = vi.spyOn(api, 'paginaAttesa');
    spia.mockResolvedValueOnce(conPosto());
    spia.mockResolvedValue(dopo);
    vi.spyOn(api, 'avvisaAttesa').mockResolvedValue({ emailId: 'e1', stato: 'INVIATA', errore: null });
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    await waitFor(() => expect(document.querySelector('.msg.ok')).not.toBeNull());
    const scheda = document.querySelector('.msg.ok')!.closest('[data-card]') as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(scheda));
  });

  it('l\'invio non riesce ma l\'avviso è già registrato dal server: ambra nella card giusta anche se nel frattempo si è aperto un altro foglio', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    let finisci!: (v: { emailId: string; stato: 'NON_INVIATA'; errore: null }) => void;
    vi.spyOn(api, 'avvisaAttesa').mockReturnValue(new Promise((ok) => { finisci = ok; }));
    render(ListaAttesa);
    await apri();
    await fireEvent.click(within(foglio()).getByRole('button', { name: "Manda l'avviso" }));
    finisci({ emailId: 'e1', stato: 'NON_INVIATA', errore: null });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.querySelectorAll('.msg').length).toBe(1));
    expect((document.querySelector('.msg') as HTMLElement).closest('[data-card]')?.textContent).toContain(_vista === 'Posti da assegnare' ? 'Scuola nuoto' : 'Anna');
  });
});

describe('Pulsanti delle schede e delle righe', () => {
  it('Posti da assegnare: nessun pulsante scuro (`btn-primary`) nelle schede, in nessuno dei quattro casi', async () => {
    const nuovo = voce('Anna', 1);
    const avvisata = voce('Bruno', 1, { avvisataIl: '2026-11-17T10:00:00Z', rispostaEntro: '2026-11-20' });
    const scaduta = voce('Carla', 1, { avvisataIl: '2026-11-10T10:00:00Z', rispostaEntro: '2026-11-13' });
    const scadutaSola = voce('Dario', 1, { avvisataIl: '2026-11-10T10:00:00Z', rispostaEntro: '2026-11-13' });
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([
      turno('t1', 'Uno', '2026-11-18', [nuovo]), turno('t2', 'Due', '2026-11-18', [avvisata]),
      turno('t3', 'Tre', '2026-11-18', [scaduta, voce('Elena', 2)]), turno('t4', 'Quattro', '2026-11-18', [scadutaSola]),
    ]));
    render(ListaAttesa);
    await screen.findByRole('button', { name: 'Avvisa del posto…' });
    expect(screen.getByRole('button', { name: 'Proponi a Elena' })).toBeInTheDocument();
    expect(document.querySelectorAll('article.posto').length).toBe(4);
    expect(document.querySelector('.btn-primary')).toBeNull();
    for (const b of document.querySelectorAll<HTMLElement>('article.posto .bottoni .btn:not(.btn-quieto)')) expect(b).toHaveClass('btn-secondary');
  });

  it('Persone in attesa: nessun pulsante scuro nelle righe, nemmeno «Avvisa»', async () => {
    localStorage.setItem('leone:a1:attesa.vista', 'persone');
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    const avvisa = await screen.findByRole('button', { name: 'Avvisa' });
    expect(avvisa).toHaveClass('btn-secondary');
    expect(document.querySelector('.btn-primary')).toBeNull();
  });
});

describe('Rimuovi?', () => {
  it('«Ha rinunciato» chiede «Rimuovi?» in due tocchi, e al secondo toglie dalla lista', async () => {
    const avvisata = voce('Bruno', 1, { avvisataIl: '2026-11-17T10:00:00Z', rispostaEntro: '2026-11-20' });
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([turno('t2', 'Due', '2026-11-18', [avvisata])]));
    const rinuncia = vi.spyOn(api, 'rinunciaAttesa').mockResolvedValue(undefined);
    render(ListaAttesa);
    const b = await screen.findByRole('button', { name: 'Ha rinunciato' });
    await fireEvent.click(b);
    expect(rinuncia).not.toHaveBeenCalled();
    const armato = screen.getByRole('button', { name: /^Rimuovi\?/ });
    expect(armato).toHaveTextContent('Rimuovi?');
    expect(armato).toHaveClass('conf-armata');
    expect(screen.queryByText('Ha rinunciato?')).toBeNull();
    await fireEvent.click(armato);
    await waitFor(() => expect(rinuncia).toHaveBeenCalledWith('v-Bruno'));
  });
});

describe('Persone in attesa · selezione multipla', () => {
  const vistaPersone = () => localStorage.setItem('leone:a1:attesa.vista', 'persone');

  it('la casella sta dentro una label da 44px (area di tocco), con il quadro che si vede', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    const casella = await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' });
    const label = casella.closest('label');
    expect(label).toHaveClass('casella');
    expect(label?.querySelector('.quadro')).not.toBeNull();
  });

  it('la barra scura sta sopra l\'elenco (non fra i filtri), con il conto, l\'azione e «Deseleziona tutto»', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    expect(document.querySelector('.selezione')).toBeNull();
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    const barra = screen.getByRole('region', { name: 'Azioni sulle persone scelte' });
    expect(barra).toHaveTextContent('1 persona selezionata');
    expect(within(barra).getByRole('button', { name: 'Chiedi se sono interessati' })).toBeInTheDocument();
    expect(barra.closest('.barra')).toBeNull();
    expect(barra.compareDocumentPosition(document.querySelector('.elenco-persone')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Seleziona Bruno Prova' }));
    expect(barra).toHaveTextContent('2 persone selezionate');
    await fireEvent.click(within(barra).getByRole('button', { name: 'Deseleziona tutto' }));
    expect(screen.queryByRole('region', { name: 'Azioni sulle persone scelte' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Annulla' })).toBeNull();
  });

  it('«Chiedi se sono interessati» apre il foglio; Esc chiude e la selezione resta', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Chiedi se sono interessati' }));
    const f = within(foglio());
    expect(f.getByRole('heading', { name: 'Chiedi se sono interessati' })).toBeInTheDocument();
    expect(f.getByRole('button', { name: 'Manda le email' })).toHaveClass('btn-accent');
    expect(f.getByRole('button', { name: 'Annulla' })).toBeInTheDocument();
    expect(document.querySelector('form.conferma')).toBeNull();
    await escDalFoglio();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('region', { name: 'Azioni sulle persone scelte' })).toBeInTheDocument();
  });

  it('mandate le email il foglio si chiude, la selezione si toglie e il «fatto» sta sopra la tabella', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    const chiedi = vi.spyOn(api, 'chiediConfermaAttesa').mockResolvedValue({ inviate: 2, nonInviate: 0, daChiamare: [] });
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Seleziona Bruno Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Chiedi se sono interessati' }));
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Manda le email' }));
    await waitFor(() => expect(chiedi).toHaveBeenCalled());
    expect(chiedi.mock.calls[0][0].ids.sort()).toEqual(['v-Anna', 'v-Bruno']);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('2 email partite.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Azioni sulle persone scelte' })).toBeNull();
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });

  it('se le email non partono l\'errore resta nel foglio, su due righe, e la selezione resta', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'chiediConfermaAttesa').mockRejectedValue(new ErroreApi(500, 'il server di posta non risponde.'));
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Chiedi se sono interessati' }));
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Manda le email' }));
    const errore = await within(foglio()).findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(errore.querySelector('b')).toHaveTextContent('Email non partite:');
    expect(screen.getByRole('region', { name: 'Azioni sulle persone scelte' })).toBeInTheDocument();
  });
});

describe('Persone in attesa · esiti delle domande e fuoco', () => {
  const vistaPersone = () => localStorage.setItem('leone:a1:attesa.vista', 'persone');
  const scegliDue = async () => {
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Seleziona Bruno Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Chiedi se sono interessati' }));
  };

  it('se qualche email non parte il foglio si chiude e la pagina ha l\'ambra su due righe: quante non sono partite e chi chiamare', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'chiediConfermaAttesa').mockResolvedValue({ inviate: 1, nonInviate: 1, daChiamare: ['Bruno Prova'] });
    render(ListaAttesa);
    await scegliDue();
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Manda le email' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const m = await waitFor(() => {
      const x = document.querySelector('.msg.err');
      expect(x).not.toBeNull();
      return x as HTMLElement;
    });
    expect(document.querySelector('.msg.ok')).toBeNull();
    expect(m.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(m.querySelector('b')).toHaveTextContent('1 email partita, ma non per 1 persona:');
    expect(m.querySelectorAll('.riga-b')[1]).toHaveTextContent('Da chiamare: Bruno Prova.');
  });

  it('se nessuna email parte l\'ambra dice «Email non partite per 2 persone:»', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'chiediConfermaAttesa').mockResolvedValue({ inviate: 0, nonInviate: 2, daChiamare: ['Anna Prova', 'Bruno Prova'] });
    render(ListaAttesa);
    await scegliDue();
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Manda le email' }));
    const m = await waitFor(() => {
      const x = document.querySelector('.msg.err');
      expect(x).not.toBeNull();
      return x as HTMLElement;
    });
    expect(m.querySelector('b')).toHaveTextContent('Email non partite per 2 persone:');
  });

  it('dopo «Deseleziona tutto» e dopo l\'invio delle domande il fuoco è sulla prima casella della tabella', async () => {
    vistaPersone();
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    vi.spyOn(api, 'chiediConfermaAttesa').mockResolvedValue({ inviate: 2, nonInviate: 0, daChiamare: [] });
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleziona Anna Prova' }));
    const barra = screen.getByRole('region', { name: 'Azioni sulle persone scelte' });
    expect(barra.querySelector('[aria-live="polite"]')).toHaveTextContent('1 persona selezionata');
    await fireEvent.click(within(barra).getByRole('button', { name: 'Deseleziona tutto' }));
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('.elenco-persone .spunta')));
    (document.activeElement as HTMLElement).blur();
    await scegliDue();
    await fireEvent.click(within(foglio()).getByRole('button', { name: 'Manda le email' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('.elenco-persone .spunta')));
  });
});

describe('Posti da assegnare · pulsante dell\'avviso', () => {
  it('«Avvisa del posto…» annuncia che apre una finestra (`aria-haspopup`), non è un interruttore', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    const b = await screen.findByRole('button', { name: 'Avvisa del posto…' });
    expect(b).toHaveAttribute('aria-haspopup', 'dialog');
    expect(b).not.toHaveAttribute('aria-pressed');
    expect(b).toHaveClass('btn-secondary');
  });

  it('«Avvisato a voce» è un pulsante quieto, come l\'altro dello spazio `sotto`', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(conPosto());
    render(ListaAttesa);
    await fireEvent.click(await screen.findByRole('button', { name: 'Avvisa del posto…' }));
    expect(within(foglio()).getByRole('button', { name: 'Avvisato a voce' })).toHaveClass('btn-quieto');
  });
});

describe('Plurali e orari', () => {
  it('chi viene dopo sta in una riga con i due nomi, senza «altri»; il primo in attesa è «da N giorni», non «gg»', async () => {
    const quattro = turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1), voce('Bruno', 2), voce('Carla', 3)]);
    const pieno = turno('t2', 'Acquagym', null, [voce('Dario', 1)]);
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([quattro, pieno]));
    render(ListaAttesa);
    expect(await screen.findByText(/Poi: Bruno Prova, Carla Prova$/)).toBeInTheDocument();
    expect(screen.queryByText(/altri 1/)).toBeNull();
    expect(screen.getByText('il primo da 17 giorni')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d gg\b/);
  });

  it('con quattro in lista, chi tocca e tre dopo, compare «e un altro»', async () => {
    const t = turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1), voce('Bruno', 2), voce('Carla', 3), voce('Dario', 4)]);
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([t]));
    render(ListaAttesa);
    expect(await screen.findByText('Poi: Bruno Prova, Carla Prova e un altro')).toBeInTheDocument();
  });

  it('l\'orario del turno sta in un suo pezzo (`.ora`) col testo intero, nella scheda', async () => {
    vi.spyOn(api, 'paginaAttesa').mockResolvedValue(pagina([turno('t1', 'Scuola nuoto', '2026-11-18', [voce('Anna', 1)]), turno('t2', 'Acquagym', null, [voce('Dario', 1)])]));
    render(ListaAttesa);
    await screen.findByText('Scuola nuoto');
    expect(document.querySelector('article.posto .ora')).toHaveTextContent('lunedì 17:00');
  });

  it('durante il caricamento iniziale mostra lo skeleton accessibile con «Carico…»', () => {
    vi.spyOn(api, 'paginaAttesa').mockReturnValue(new Promise(() => {}));
    render(ListaAttesa);
    const scheletro = screen.getAllByRole('status').find((s) => s.getAttribute('aria-busy') === 'true');
    expect(scheletro).toBeDefined();
    expect(scheletro!.textContent).toContain('Carico…');
  });
});
