import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import { campagna, entra, installaFetch, json, personaScorr, richiesta, scorrimento, turnoScorr } from '../prova/campagne';
import Scorrimento from './Scorrimento.svelte';

/**
 * «Posti liberati» (brief fase 4, mockup «B · Una persona alla volta» e «B · La bozza della proposta») con un `fetch` finto che segue il contratto:
 * il backend nuovo lo scrivono altri. Persone inventate.
 */
let rete: ReturnType<typeof installaFetch>;
let s: ReturnType<typeof scorrimento>;

const anteprima = { oggetto: 'Un posto per Nina nel corso Delfino Verde', testo: 'Buongiorno,\n\nabbiamo un posto per Nina.', nonScelto: false, serveMotivo: false, scadeIl: '2099-07-07', destinatari: ['Chiara Prova'], poi: { richiestaId: 'r2', nome: 'Leo Campione', posizione: 16 } };
const esito = { richiestaId: 'r1', nome: 'Nina', scadeIl: '2099-07-07', modo: 'EMAIL', email: 'INVIATA', destinatari: ['Chiara Prova'] };
const proponiChiamate = () => rete.chiamate.filter((c) => c.metodo === 'POST' && c.url === '/api/campagne/richieste/r1/scorrimento');

function prepara(rotte: Parameters<typeof installaFetch>[0] = {}) {
  rete = installaFetch({
    'GET /api/campagne/c1': () => campagna(),
    'GET /api/campagne/c1/scorrimento': () => s,
    'POST /api/campagne/richieste/r1/scorrimento/anteprima': () => anteprima,
    'POST /api/campagne/richieste/r1/scorrimento': () => esito,
    'POST /api/campagne/richieste/r1/salta': () => richiesta('r1', 'Nina', 'Prova'),
    ...rotte,
  });
}
const pagina = async () => {
  render(Scorrimento);
  await screen.findByRole('region', { name: 'Da proporre: Nina Prova' });
};

beforeEach(() => {
  s = scorrimento();
  location.hash = '#/campagne/c1/scorrimento';
  entra('ISCRIZIONI', 'CAMPAGNE');
  schermo.larga = true;
  schermo.media = true;
});
afterEach(() => {
  cleanup();
  schermo.larga = false;
  schermo.media = false;
  vi.unstubAllGlobals();
  sessione.utente = null;
});

describe('Posti liberati · la persona corrente', () => {
  it('titolo, contatore «N da proporre», nome, riga dei dati, turni con posto con le scelte e la scadenza', async () => {
    prepara();
    await pagina();
    expect(screen.getByRole('heading', { name: 'Posti liberati' })).toBeTruthy();
    const card = screen.getByRole('region', { name: 'Da proporre: Nina Prova' });
    expect(within(card).getByText('3 da proporre')).toBeTruthy();
    expect(within(card).getByRole('heading', { name: 'Nina Prova' })).toBeTruthy();
    expect(within(card).getByText('15ª in graduatoria')).toBeTruthy();
    expect(within(card).getByText('1ª scelta')).toBeTruthy();
    expect(within(card).getByText('Non l\'aveva scelto')).toBeTruthy();
    expect(within(card).getByText(/La proposta scade/)).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Passa alla prossima' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: /Metti in lista d'attesa/ })).toBeTruthy();
  });

  it('con le sue scelte tutte piene lo dice sopra i turni (e i turni non sono «1ª scelta»)', async () => {
    s = scorrimento({ corrente: personaScorr({ turni: [turnoScorr('l2', 6, '10:00')] }) });
    prepara();
    await pagina();
    expect(screen.getByText('La sua scelta, mer 17:00, è piena')).toBeTruthy();
    expect(screen.queryByText('1ª scelta')).toBeNull();
  });

  it('a lato: «Poi» con le prossime, le saltate «tornano dopo gli altri», «Aspettano risposta»', async () => {
    prepara();
    await pagina();
    const poi = screen.getByRole('region', { name: 'Poi' });
    expect(within(poi).getByText('Leo Campione')).toBeTruthy();
    expect(within(poi).getByText('16ª · Delfino Verde · lun 17:45')).toBeTruthy();
    expect(within(poi).getByText('saltata')).toBeTruthy();
    expect(within(poi).getByText('12ª · torna dopo gli altri')).toBeTruthy();
    expect(screen.getByText('2 proposte · 1 scade oggi')).toBeTruthy();
  });

  it('sola lettura (campagna chiusa o senza «Iscrizioni»): nessun pulsante di azione', async () => {
    s = scorrimento({ modificabile: false });
    prepara();
    await pagina();
    expect(screen.queryByRole('button', { name: /^Proponi/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Passa alla prossima' })).toBeNull();
  });

  it('coda vuota: lo dice', async () => {
    s = scorrimento({ corrente: null, totale: 0, poi: [] });
    prepara();
    render(Scorrimento);
    expect(await screen.findByText('Nessuno da proporre.')).toBeTruthy();
  });

  it('«Passa alla prossima» salta subito, senza conferma, e ricarica la coda', async () => {
    prepara();
    await pagina();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Passa alla prossima' }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.metodo === 'POST' && c.url === '/api/campagne/richieste/r1/salta')).toBe(true));
    expect(await screen.findByText(/passa in fondo alla coda/)).toBeTruthy();
    expect(rete.chiamate.filter((c) => c.url === '/api/campagne/c1/scorrimento').length).toBeGreaterThan(1);
  });
});

describe('Posti liberati · la bozza della proposta', () => {
  it('«Proponi» non salva: apre il pannello con a chi, come avvisare, scadenza, anteprima e «Invia la proposta»', async () => {
    prepara();
    await pagina();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Proponi mer|Proponi lun/ }));
    const pannello = await screen.findByRole('dialog');
    expect(within(pannello).getByText('Proposta di scorrimento')).toBeTruthy();
    expect(within(pannello).getByText('Chiara Prova · madre')).toBeTruthy();
    expect(within(pannello).getByRole('button', { name: 'Email' })).toBeTruthy();
    expect(within(pannello).getByLabelText('Scadenza della proposta')).toHaveValue('2099-07-07');
    expect(await within(pannello).findByText('Un posto per Nina nel corso Delfino Verde')).toBeTruthy();
    expect(within(pannello).getByText('Poi arriva Leo Campione, 16ª in graduatoria')).toBeTruthy();
    expect(proponiChiamate()).toHaveLength(0);
    expect(within(pannello).getByRole('button', { name: 'Invia la proposta' })).toBeEnabled();
  });

  it('un turno scelto non obbliga al motivo: invia turni, modo e nessuna scadenza se non cambiata', async () => {
    prepara();
    await pagina();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Proponi lun 17:45 a Nina Prova' }));
    const pannello = await screen.findByRole('dialog');
    await user.click(within(pannello).getByRole('button', { name: 'Invia la proposta' }));
    await waitFor(() => expect(proponiChiamate()).toHaveLength(1));
    expect(proponiChiamate()[0].corpo).toEqual({ turni: ['l1'], modo: 'EMAIL' });
    expect(await screen.findByText(/Proposta inviata a Chiara Prova per Nina/)).toBeTruthy();
  });

  it('un turno non scelto chiede il motivo (obbligatorio) e lo manda; il messaggio dice che va alla famiglia', async () => {
    prepara({ 'POST /api/campagne/richieste/r1/scorrimento/anteprima': () => ({ ...anteprima, nonScelto: true, serveMotivo: true }) });
    await pagina();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Proponi sab 10:00 a Nina Prova' }));
    const pannello = await screen.findByRole('dialog');
    expect(within(pannello).getByText('Non era tra le sue scelte')).toBeTruthy();
    expect(within(pannello).getByText('Aveva scelto mer 17:00, oggi piena.')).toBeTruthy();
    const invia = within(pannello).getByRole('button', { name: 'Invia la proposta' });
    expect(invia).toBeDisabled();
    await user.type(within(pannello).getByLabelText('Perché questo turno'), 'Il sabato ha posto');
    expect(within(pannello).getByTestId('conta-motivo').textContent).toBe('18/300');
    expect(invia).toBeEnabled();
    await user.click(invia);
    await waitFor(() => expect(proponiChiamate()).toHaveLength(1));
    expect(proponiChiamate()[0].corpo).toMatchObject({ turni: ['l2'], motivo: 'Il sabato ha posto' });
  });

  it('«Avvisata a voce»: il pulsante diventa «Segna avvisata» e parte con canale e giorno', async () => {
    prepara();
    await pagina();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Proponi lun 17:45 a Nina Prova' }));
    const pannello = await screen.findByRole('dialog');
    await user.click(within(pannello).getByRole('button', { name: 'Avvisata a voce' }));
    await user.click(within(pannello).getByRole('button', { name: 'Segna avvisata' }));
    await waitFor(() => expect(proponiChiamate()).toHaveLength(1));
    expect(proponiChiamate()[0].corpo).toMatchObject({ turni: ['l1'], modo: 'A_VOCE', canale: 'TELEFONO' });
  });

  it('con più volte a settimana serve il secondo turno: «1 di 2 turni», poi si invia con tutti e due', async () => {
    s = scorrimento({ corrente: personaScorr({ volte: 2, turni: [turnoScorr('l1', 1, '17:45', { scelto: true, preferenza: 1 }), turnoScorr('l4', 4, '17:45', { scelto: true, preferenza: 2 })] }) });
    prepara();
    await pagina();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Proponi lun 17:45 a Nina Prova' }));
    const pannello = await screen.findByRole('dialog');
    expect(within(pannello).getByTestId('avanzamento').textContent).toBe('1 di 2 turni');
    expect(within(pannello).getByRole('button', { name: 'Invia la proposta' })).toBeDisabled();
    await user.click(within(pannello).getByRole('button', { name: 'Aggiungi gio 17:45 alla proposta' }));
    expect(within(pannello).getByTestId('avanzamento').textContent).toBe('2 di 2 turni');
    await user.click(within(pannello).getByRole('button', { name: 'Invia la proposta' }));
    await waitFor(() => expect(proponiChiamate()).toHaveLength(1));
    expect(proponiChiamate()[0].corpo.turni).toEqual(['l1', 'l4']);
  });

  it('un turno pieno nel frattempo (TURNO_PIENO): spiega e offre «Proponi in soprannumero…» a due tocchi', async () => {
    let n = 0;
    prepara({ 'POST /api/campagne/richieste/r1/scorrimento': () => (n++ === 0 ? json(409, { codice: 'TURNO_PIENO', detail: 'Il turno si è appena riempito.' }) : esito) });
    await pagina();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Proponi lun 17:45 a Nina Prova' }));
    const pannello = await screen.findByRole('dialog');
    await user.click(within(pannello).getByRole('button', { name: 'Invia la proposta' }));
    const sopra = await within(pannello).findByRole('button', { name: /Proponi in soprannumero/ });
    await user.click(sopra);
    await user.click(within(pannello).getByRole('button', { name: /^Proponi\?/ }));
    await waitFor(() => expect(proponiChiamate()).toHaveLength(2));
    expect(proponiChiamate()[1].corpo).toMatchObject({ soprannumero: true });
  });

  it('senza email (SENZA_EMAIL): passa ad «Avvisata a voce» con il messaggio', async () => {
    prepara({ 'POST /api/campagne/richieste/r1/scorrimento': () => json(409, { codice: 'SENZA_EMAIL', detail: 'Nessun indirizzo email per questa famiglia.' }) });
    await pagina();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Proponi lun 17:45 a Nina Prova' }));
    const pannello = await screen.findByRole('dialog');
    await user.click(within(pannello).getByRole('button', { name: 'Invia la proposta' }));
    expect(await within(pannello).findByRole('button', { name: 'Segna avvisata' })).toBeTruthy();
    expect(within(pannello).getByRole('button', { name: 'Avvisata a voce' }).getAttribute('aria-pressed')).toBe('true');
  });
});
