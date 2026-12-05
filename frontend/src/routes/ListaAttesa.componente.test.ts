import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Me, type PaginaAttesa, type TurnoPosti, type VoceAttesa } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import ListaAttesa from './ListaAttesa.svelte';
import { annunciCorrenti } from '../lib/annuncia';

/** Liste d'attesa: «Iscrivi in soprannumero» nella scheda del turno, un solo messaggio, riquadri comuni, stati vuoti. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI'], admin: false, deveCambiarePassword: false };
const voce = (n: string, pos: number): VoceAttesa => ({
  id: `v-${n}`, personaId: `p-${n}`, nome: n, cognome: 'Prova', dataNascita: null, eta: 8, aggiuntaIl: '2026-11-01T10:00:00Z', note: null, avvisataIl: null,
  avvisoAVoce: false, rispostaEntro: null, senzaRispostaIl: null, confermaChiestaIl: null, confermataIl: null, posizione: pos, contatti: ['x@esempio.test'], passaggio: false,
});
const turno = (id: string, corso: string, liberoDal: string | null, attesa: VoceAttesa[]): TurnoPosti => ({
  lezioneId: id, corsoId: `c-${id}`, corso, tipo: null, colore: null, etaDa: null, etaA: null, giornoSettimana: 1, inizio: '17:00', fine: '17:45',
  posti: 8, occupati: liberoDal ? 7 : 8, liberi: liberoDal ? 1 : 0, liberoDal, inAttesa: attesa.length, attesa,
});
const pagina = (turni: TurnoPosti[]): PaginaAttesa => ({ oggi: '2026-11-18', societa: 'Società di prova', giorniRisposta: 3, turni, storico: [] });

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const tile = (nome: string) => [...document.querySelectorAll('.riep .tile')].find((t) => t.querySelector('.lbl')?.textContent === nome) as HTMLElement;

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
