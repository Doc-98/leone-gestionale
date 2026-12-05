import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me, type PaginaAttesa, type TurnoPosti, type VoceAttesa } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import ListaAttesa from './ListaAttesa.svelte';

/**
 * Liste d'attesa, «Persone in attesa» come `Tabella` (ADR 0034): da 768 px intestazioni che ordinano, sotto schede con il
 * menu «Ordina per» nella barra; l'ordine resta per account e la vecchia scelta `attesa.ordine` si traduce. Dati inventati.
 */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI'], admin: false, deveCambiarePassword: false };
const voce = (nome: string, cognome: string, aggiunta: string): VoceAttesa => ({
  id: `v-${nome}`, personaId: `p-${nome}`, nome, cognome, dataNascita: null, eta: 8, aggiuntaIl: `${aggiunta}T10:00:00Z`, note: null, avvisataIl: null,
  avvisoAVoce: false, rispostaEntro: null, senzaRispostaIl: null, confermaChiestaIl: null, confermataIl: null, posizione: 1, contatti: ['x@esempio.test'], passaggio: false,
});
const turno = (id: string, corso: string, attesa: VoceAttesa[]): TurnoPosti => ({
  lezioneId: id, corsoId: `c-${id}`, corso, tipo: 'SCUOLA_NUOTO', colore: null, etaDa: null, etaA: null, giornoSettimana: 1, inizio: '17:00', fine: '17:45',
  posti: 8, occupati: 8, liberi: 0, liberoDal: null, inAttesa: attesa.length, attesa,
});
// Bruno aspetta da più tempo, poi Chiara, poi Anna; per cognome: Anna Bianchi, Chiara Neri, Bruno Verdi
const PAGINA: PaginaAttesa = {
  oggi: '2026-11-18', societa: 'Società di prova', giorniRisposta: 3, storico: [],
  turni: [
    turno('t1', 'Delfino Verde', [voce('Bruno', 'Verdi', '2026-09-01'), voce('Anna', 'Bianchi', '2026-11-10')]),
    turno('t2', 'Acqua Blu', [voce('Chiara', 'Neri', '2026-10-01')]),
  ],
};
/** I nomi delle persone nell'ordine in cui compaiono */
const nomi = () => [...document.querySelectorAll('.elenco-persone .nome')].map((e) => e.textContent);

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  localStorage.setItem('leone:a1:attesa.vista', 'persone');
  vi.spyOn(api, 'paginaAttesa').mockResolvedValue(PAGINA);
  schermo.media = true;
  schermo.larga = true;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Persone in attesa – tabella da 768 px', () => {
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

describe('Persone in attesa – schede sotto 768 px', () => {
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
