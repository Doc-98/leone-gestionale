import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me, type Modello, type PersonaStaff, type Postazione } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Modelli from './Modelli.svelte';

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
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
