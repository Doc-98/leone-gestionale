import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessione } from '../../lib/sessione.svelte';
import { anteprimaNuova, campagna, entra, installaFetch, json, nuova, turno } from '../../prova/campagne';
import FoglioNuovaRichiesta from './FoglioNuovaRichiesta.svelte';

/** «Nuova richiesta» (3B) e «Modifica la richiesta»: persona, corso, tessere in ordine, anteprima, registrazione con il codice. */
let rete: ReturnType<typeof installaFetch>;
let aperta: ReturnType<typeof vi.spyOn>;
const posti = () => [
  turno({ lezioneId: 'l1', giornoSettimana: 1, inizio: '17:45:00', liberi: 2 }),
  turno({ lezioneId: 'l2', giornoSettimana: 2, inizio: '17:00:00', liberi: 0 }),
];
const persona = { id: 'p7', nome: 'Greta', cognome: 'Esempio', dataNascita: '2019-03-02' };
const apri = (props: Record<string, unknown> = {}, fatto = vi.fn()) => {
  render(FoglioNuovaRichiesta, { campagna: campagna(), corsoIniziale: 'k2', chiudi: vi.fn(), fatto, ...props });
  return fatto;
};
const scegliPersona = async () => {
  await userEvent.type(screen.getByRole('textbox', { name: 'Cerca la persona' }), 'Gre');
  await userEvent.click(await screen.findByRole('button', { name: /Greta Esempio/ }));
};
beforeEach(() => {
  entra('ISCRIZIONI');
  aperta = vi.spyOn(window, 'open').mockImplementation(() => null);
  rete = installaFetch({
    'GET /api/persone\\?q=.*': () => [persona],
    'GET /api/campagne/c1/posti\\?corsoId=.*': () => posti(),
    'POST /api/campagne/c1/richieste/anteprima': () => anteprimaNuova(),
    'POST /api/campagne/c1/richieste': () => nuova('n9', 'Greta', 'Esempio', { codice: 'ISC27-K7QH4M', posizione: 7, totaleInGraduatoria: 8 }),
  });
});
afterEach(() => { cleanup(); aperta.mockRestore(); vi.unstubAllGlobals(); sessione.utente = null; });

describe('FoglioNuovaRichiesta', () => {
  it('parte con il corso indicato e «Registra» spento finché manca qualcosa', async () => {
    apri();
    expect(screen.getByRole('combobox', { name: 'Corso' })).toHaveValue('k2');
    expect(screen.getByRole('button', { name: 'Registra e stampa la ricevuta' })).toBeDisabled();
  });

  it('i turni si toccano in ordine e portano il numero; «Qualsiasi turno» li spegne', async () => {
    apri();
    await scegliPersona();
    const l1 = await screen.findByRole('button', { name: /lun/ });
    await userEvent.click(l1);
    expect(l1).toHaveAttribute('aria-pressed', 'true');
    expect(within(l1).getByText('1')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Qualsiasi turno' }));
    expect(l1).toBeDisabled();
  });

  it('l\'anteprima del server compare con i posti per i nuovi e la posizione', async () => {
    apri();
    await scegliPersona();
    await userEvent.click(await screen.findByRole('button', { name: 'Qualsiasi turno' }));
    expect(await screen.findByText(/sarebbe 7ª|7ª/, {}, { timeout: 2000 })).toBeTruthy();
  });

  it('registra con canale scelto: apre la ricevuta in un\'altra scheda e mostra il codice senza chiudere il foglio', async () => {
    const fatto = apri();
    await scegliPersona();
    await userEvent.click(await screen.findByRole('button', { name: 'Qualsiasi turno' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Canale' }), 'SPORTELLO');
    await userEvent.click(screen.getByRole('button', { name: 'Registra e stampa la ricevuta' }));
    expect(await screen.findByTestId('codice-domanda')).toHaveTextContent('ISC27-K7QH4M');
    expect(aperta).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: /Apri la ricevuta/ })).toHaveAttribute('href', '/api/campagne/richieste/n9/ricevuta.pdf');
    expect(fatto).toHaveBeenCalled();
    const corpo = rete.chiamate.find((c) => c.metodo === 'POST' && c.url === '/api/campagne/c1/richieste')!.corpo;
    expect(corpo).toMatchObject({ persona: { personaId: 'p7' }, corsoId: 'k2', volte: 1, qualsiasiTurno: true, canale: 'SPORTELLO', arrivataIl: null });
  });

  it('409 GIA_RICHIESTA resta nel foglio e mostra il messaggio del server', async () => {
    rete.scrivi('POST /api/campagne/c1/richieste', () => json(409, { codice: 'GIA_RICHIESTA', detail: 'Greta ha già una richiesta in questa campagna.' }));
    apri();
    await scegliPersona();
    await userEvent.click(await screen.findByRole('button', { name: 'Qualsiasi turno' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Canale' }), 'TELEFONO');
    await userEvent.click(screen.getByRole('button', { name: 'Registra e stampa la ricevuta' }));
    expect(await screen.findByText(/ha già una richiesta/)).toBeTruthy();
    expect(screen.queryByTestId('codice-domanda')).toBeNull();
  });

  it('«Modifica la richiesta» non chiede persona né corso e salva con PUT/PATCH sulla richiesta', async () => {
    rete.scrivi('PUT /api/campagne/richieste/n4', () => nuova('n4', 'Alice', 'Saggio'));
    rete.scrivi('PATCH /api/campagne/richieste/n4', () => nuova('n4', 'Alice', 'Saggio'));
    const fatto = apri({ richiesta: nuova('n4', 'Alice', 'Saggio', { qualsiasiTurno: true }), corsoIniziale: '' });
    expect(screen.queryByRole('textbox', { name: 'Cerca la persona' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Corso' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Salva le modifiche' }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    expect(rete.chiamate.some((c) => /richieste\/n4$/.test(c.url) && c.metodo !== 'GET')).toBe(true);
  });

  it('POSIZIONI_PEGGIORANO: con CAMPAGNE chiede conferma; senza spiega e si può correggere; cambiando un campo il blocco sparisce', async () => {
    rete.scrivi('POST /api/campagne/c1/richieste', () => json(409, { codice: 'POSIZIONI_PEGGIORANO', detail: 'Scendono 2 richieste.', peggiorano: 2 }));
    apri();
    await scegliPersona();
    await userEvent.click(await screen.findByRole('button', { name: 'Qualsiasi turno' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Canale' }), 'TELEFONO');
    await userEvent.click(screen.getByRole('button', { name: 'Registra e stampa la ricevuta' }));
    expect(await screen.findByText(/Solo chi gestisce le campagne può confermare/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Registra comunque/ })).toBeNull();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Canale' }), 'EMAIL');
    expect(screen.queryByText(/Solo chi gestisce le campagne/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Registra e stampa la ricevuta' })).toBeEnabled();
  });

  it('con CAMPAGNE il blocco ha «Registra comunque»', async () => {
    entra('ISCRIZIONI', 'CAMPAGNE');
    rete.scrivi('POST /api/campagne/c1/richieste', () => json(409, { codice: 'POSIZIONI_PEGGIORANO', detail: 'Scendono 2 richieste.', peggiorano: 2 }));
    apri();
    await scegliPersona();
    await userEvent.click(await screen.findByRole('button', { name: 'Qualsiasi turno' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Canale' }), 'TELEFONO');
    await userEvent.click(screen.getByRole('button', { name: 'Registra e stampa la ricevuta' }));
    expect(await screen.findByRole('button', { name: /Registra comunque/ })).toBeTruthy();
  });

  it('in modifica le volte reali (fino a 7) non si riducono in silenzio', () => {
    apri({ richiesta: nuova('n4', 'Alice', 'Saggio', { volte: 5, qualsiasiTurno: true }), corsoIniziale: '' });
    expect(screen.getByRole('combobox', { name: 'Volte a settimana' })).toHaveValue('5');
  });
});
