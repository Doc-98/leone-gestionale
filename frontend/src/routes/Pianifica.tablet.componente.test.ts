import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me, type PersonaStaff, type Postazione, type Turno } from '../lib/api';
import { iso, lunedi } from '../lib/date';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Pianifica from './Pianifica.svelte';

/** Pianificazione sul tablet (768–1023 px): la griglia e le tre viste come al computer, il turno in un foglio. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['PIANIFICAZIONE', 'APPROVAZIONI'], admin: false, deveCambiarePassword: false };
const personale: PersonaStaff[] = [{ id: 'l', nome: 'Luca Bianchi', sesso: 'M' }];
const postazioni: Postazione[] = [{ id: 'm1', nome: 'Spogliatoio M · Postazione 1', mansione: 'Assistente spogliatoio', impiantoId: 'i' }];
const turno: Turno = {
  id: 't1', data: lunedi(iso(new Date())), inizio: '16:00', fine: '19:00', ore: 3, impiantoId: 'i', postazioneId: 'm1', mansione: 'Assistente spogliatoio',
  postazione: 'Spogliatoio M · Postazione 1', stato: 'PIANIFICATO', note: null, persona: null,
};

const prima = { larga: schermo.larga, media: schermo.media, telefono: schermo.telefono };
beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  Object.assign(schermo, { larga: false, media: true, telefono: false });
  vi.spyOn(api, 'postazioni').mockResolvedValue(postazioni);
  vi.spyOn(api, 'personale').mockResolvedValue(personale);
  vi.spyOn(api, 'turniTutti').mockResolvedValue([turno]);
  vi.spyOn(api, 'richiesteDaGestire').mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  Object.assign(schermo, prima);
});

describe('Pianificazione – tablet', () => {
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
    vi.spyOn(api, 'modificaTurno').mockResolvedValue({ ...turno, persona: { id: 'l', nome: 'Luca Bianchi' } });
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
