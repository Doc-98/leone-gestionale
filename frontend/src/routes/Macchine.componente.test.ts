import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Dispositivo, type Me, type Utilizzo } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Macchine from './Macchine.svelte';

// Orologio fermo a metà giornata: «oggi» dei dati di prova coincide con «oggi» a Roma anche tra le 23 e le 24 UTC
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-18T11:00:00Z'));

/** Phon e docce al banco: stati vuoti, titolo «Da ricaricare», messaggi, pulsanti, simulatore e spiegazioni nel fumetto. Dati inventati. */
const utente = (permessi: Me['permessi'] = ['CLIENTI']): Me => ({ accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi, admin: false, deveCambiarePassword: false });
const finiti = (): Utilizzo => ({
  id: 'u1', istante: new Date().toISOString(), dispositivoId: 'd1', dispositivo: 'Phon spogliatoio', servizio: 'Phon', codice: 'AB12CD34',
  personaId: 'p-anna', persona: 'Anna Prova', esito: 'CREDITI_FINITI', crediti: 0, postazione: null, simulato: false,
});
const macchina: Dispositivo = { id: 'd1', nome: 'Phon spogliatoio', tipo: 'SERVIZIO', attivo: true, servizioId: 's1', ultimoContatto: null } as never;
const cliente = {
  persona: { id: 'p-anna', nome: 'Anna', cognome: 'Prova', eta: 30, dataNascita: null },
  famiglia: { tutori: [] }, tesseramenti: [], certificati: [], abbonamenti: [],
};

beforeEach(() => {
  sessione.utente = utente();
  sessione.pronto = true;
  vi.spyOn(api, 'statoCreditiBraccialetto').mockResolvedValue({ sulBraccialetto: false } as never);
  vi.spyOn(api, 'dispositivi').mockResolvedValue([]);
  vi.spyOn(api, 'servizi').mockResolvedValue([]);
});
afterEach(() => {
  schermo.stretta = false;
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const titolo = () => [...document.querySelectorAll('h2')].find((h) => h.textContent?.startsWith('Da ricaricare')) as HTMLElement;
const primari = () => [...document.querySelectorAll('.btn-primary')].filter((b) => !b.closest('details:not([open])'));

describe('Phon e docce – stati vuoti e colore', () => {
  it('niente da ricaricare: riga grigia in una card e titolo non ambra; nessuna card grande con icona', async () => {
    vi.spyOn(api, 'utilizzi').mockResolvedValue([]);
    render(Macchine);
    await waitFor(() => expect(titolo()).toBeTruthy());
    const riga = screen.getByText('Nessuno da ricaricare.').closest('.stato-vuoto');
    expect(riga?.parentElement).toHaveClass('card');
    expect(titolo()).not.toHaveClass('arancio');
    expect(screen.getByText('Nessun cliente al banco.').closest('.stato-vuoto')).not.toBeNull();
    expect(screen.queryByText('Passa il braccialetto sul lettore')).toBeNull();
    expect(document.querySelector('.vuoto')).toBeNull();
  });

  it('con qualcuno da ricaricare il titolo è ambra e la riga vuota non c\'è', async () => {
    vi.spyOn(api, 'utilizzi').mockResolvedValue([finiti()]);
    render(Macchine);
    await screen.findByText('Anna Prova');
    expect(titolo()).toHaveClass('arancio');
    expect(screen.queryByText('Nessuno da ricaricare.')).toBeNull();
  });
});

describe('Phon e docce – messaggio', () => {
  it('un braccialetto di nessuno è un messaggio sotto la ricerca, uno solo', async () => {
    vi.spyOn(api, 'utilizzi').mockResolvedValue([]);
    vi.spyOn(api, 'braccialettoDiChi').mockResolvedValue({ personaId: null } as never);
    render(Macchine);
    const campo = await screen.findByPlaceholderText('Passa il braccialetto o scrivi un nome');
    await fireEvent.input(campo, { target: { value: 'AB12CD34' } });
    await fireEvent.keyDown(campo, { key: 'Enter' });
    const allarme = await screen.findByTestId('messaggio');
    expect(allarme).toHaveTextContent('non è di nessun cliente');
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });
});

describe('Phon e docce – pulsanti', () => {
  beforeEach(() => {
    sessione.utente = utente(['CLIENTI', 'BORSELLINO', 'IMPOSTAZIONI']);
    vi.spyOn(api, 'dispositivi').mockResolvedValue([macchina]);
    vi.spyOn(api, 'utilizzi').mockResolvedValue([]);
    vi.spyOn(api, 'cercaPersone').mockResolvedValue([{ id: 'p-anna', nome: 'Anna', cognome: 'Prova', dataNascita: null }] as never);
    vi.spyOn(api, 'schedaCliente').mockResolvedValue(cliente as never);
    vi.spyOn(api, 'borsellino').mockResolvedValue({ saldo: { euro: 12, crediti: 3, valoreCrediti: 6, inScadenza: 5, prossimaScadenza: '2099-03-31' }, regole: { valoreCredito: 2, ricaricaMinima: 4, trasferibile: false, restituibile: false }, movimenti: [], trasferibileA: [] } as never);
    vi.spyOn(api, 'metodiPagamento').mockResolvedValue([]);
    vi.spyOn(api, 'braccialettoDiChi').mockRejectedValue(new Error('no'));
  });

  it('«Da ricaricare» è un titolo corto: il resto sta nel fumetto', async () => {
    render(Macchine);
    const h = await screen.findByRole('heading', { name: 'Da ricaricare' });
    expect(h).toHaveTextContent(/^Da ricaricare$/);
    expect(screen.getByRole('button', { name: 'Spiega chi è da ricaricare' })).toBeInTheDocument();
  });

  it('sotto i 480px il segnaposto del codice è «Codice» e «Appoggia» ha la classe a tutta riga', async () => {
    schermo.stretta = true;
    render(Macchine);
    await screen.findByRole('link', { name: 'Impostazioni' });
    (document.querySelector('details.sim') as HTMLDetailsElement).open = true;
    expect(screen.getByLabelText('Codice del braccialetto da provare')).toHaveAttribute('placeholder', 'Codice');
    expect(screen.getByRole('button', { name: 'Appoggia' })).toHaveClass('appoggia');
  });

  it('«Impostazioni» e «Scheda completa» sono pulsanti .btn-sm con l\'icona freccia', async () => {
    render(Macchine);
    const imp = await screen.findByRole('link', { name: 'Impostazioni' });
    expect(imp).toHaveClass('btn', 'btn-sm');
    expect(imp.querySelector('.ic')).not.toBeNull();
    expect(document.querySelector('.link-m')).toBeNull();
    const campo = screen.getByPlaceholderText('Passa il braccialetto o scrivi un nome');
    await fireEvent.input(campo, { target: { value: 'Anna' } });
    await fireEvent.click(await screen.findByRole('button', { name: /Prova Anna/ }));
    const scheda = await screen.findByRole('link', { name: 'Scheda completa' });
    expect(scheda).toHaveClass('btn-sm');
    expect(scheda.querySelector('.ic')).not.toBeNull();
  });

  it('con il simulatore aperto «Appoggia» è secondario e il solo pulsante scuro resta quello del borsellino', async () => {
    render(Macchine);
    await screen.findByRole('link', { name: 'Impostazioni' });
    const campo = screen.getByPlaceholderText('Passa il braccialetto o scrivi un nome');
    await fireEvent.input(campo, { target: { value: 'Anna' } });
    await fireEvent.click(await screen.findByRole('button', { name: /Prova Anna/ }));
    await screen.findByRole('link', { name: 'Scheda completa' });
    (document.querySelector('details.sim') as HTMLDetailsElement).open = true;
    expect(screen.getByRole('button', { name: 'Appoggia' })).toHaveClass('btn-secondary');
    expect(screen.getByRole('button', { name: 'Appoggia' })).not.toHaveClass('btn-primary');
    // il pulsante scuro del borsellino c'è davvero (altrimenti il test passerebbe anche con zero) ed è l'unico
    await screen.findByRole('button', { name: 'Ricarica i crediti…' });
    expect(primari().map((b) => b.textContent?.trim())).toEqual(['Ricarica i crediti…']);
  });

  it('le spiegazioni del simulatore sono una riga corta con il fumetto «i»', async () => {
    render(Macchine);
    const sim = await screen.findByText('Prova una macchina (simulatore)');
    const dettagli = sim.closest('details') as HTMLElement;
    expect(within(dettagli).getByText('Scala davvero i crediti.')).toBeInTheDocument();
    expect(within(dettagli).getByRole('button', { name: 'Spiega il simulatore' })).toBeInTheDocument();
  });
});
