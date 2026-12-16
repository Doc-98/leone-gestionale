import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Campagna } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import { campagna, campagnaBreve, contatori, corso, entra, installaFetch, json, scorrimento } from '../prova/campagne';
import Campagne from './Campagne.svelte';

/** La pagina delle campagne con un `fetch` finto che segue il contratto (il backend nuovo non c'è ancora nei test). */
const stagioni = [{ id: 's1', nome: '2027/28', dal: '2027-09-01', al: '2028-08-31', quota: 35, quotaRimborsabile: false }];
let c: Campagna;
let altre: ReturnType<typeof campagnaBreve>[];
let rete: ReturnType<typeof installaFetch>;

function prepara(rotte: Parameters<typeof installaFetch>[0] = {}) {
  rete = installaFetch({
    'GET /api/stagioni': () => stagioni,
    'GET /api/campagne\\?stagione=s1': () => [campagnaBreve('c1', c.nome), ...altre],
    'GET /api/campagne/c1': () => c,
    'GET /api/campagne/c2': () => ({ ...c, id: 'c2', nome: 'Piscina · 2° periodo' }),
    'GET /api/staff/impianti': () => [{ id: 'i1', nome: 'Piscina' }],
    'GET /api/corsi': () => [],
    'GET /api/impostazioni/campagne': () => json(404),
    ...rotte,
  });
}

beforeEach(() => {
  location.hash = '#/campagne';
  c = campagna();
  altre = [];
  entra('ISCRIZIONI', 'CAMPAGNE');
});
afterEach(() => {
  cleanup();
  schermo.larga = false;
  vi.unstubAllGlobals();
  sessione.utente = null;
});

describe('Campagne', () => {
  it('mostra la campagna in evidenza: nome, stato, barra delle sei fasi con quella in corso, riga «Adesso:»', async () => {
    prepara();
    render(Campagne);
    expect(await screen.findByRole('heading', { name: 'Piscina · 1° periodo' })).toBeTruthy();
    expect(screen.getByText('aperta')).toHaveClass('pill');
    const fasi = screen.getByRole('list', { name: 'Le fasi della campagna' });
    expect(within(fasi).getAllByRole('listitem')).toHaveLength(6);
    expect(fasi.querySelector('[aria-current="step"]')?.textContent).toContain('Riconferme');
    expect(screen.getByText('Adesso:')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Invia 6 riconferme/ })).toBeTruthy();
  });

  it('la fase 3 «Richieste nuove» porta alla graduatoria, la 4 «Assegnazione» alla griglia; la 5 non è cliccabile e dice che arriva con le prossime versioni', async () => {
    prepara();
    render(Campagne);
    await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
    expect(screen.getByRole('link', { name: /^Richieste nuove: dal 01\/08\/2027/ })).toHaveAttribute('href', '#/campagne/c1/graduatoria');
    expect(screen.getByRole('link', { name: /^Assegnazione: precedenze chiuse 20\/08\/2027/ })).toHaveAttribute('href', '#/campagne/c1/assegnazione');
    const spente = screen.getAllByRole('button', { name: /Arriva con le prossime versioni/ });
    expect(spente).toHaveLength(1);
    expect(spente[0]).toHaveAttribute('aria-disabled', 'true');
    // non è la fase in corso: il pulsante della fase resta quello delle riconferme
    expect(screen.queryByRole('link', { name: 'Assegna i turni' })).toBeNull();
  });

  describe('fase 4 · assegnazione', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-08-25T10:00:00'));
    });
    afterEach(() => vi.useRealTimers());

    it('quando è in corso il pulsante della fase è «Assegna i turni» e porta alla griglia', async () => {
      prepara();
      render(Campagne);
      await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
      expect(screen.getByRole('link', { name: 'Assegna i turni' })).toHaveAttribute('href', '#/campagne/c1/assegnazione');
      expect(screen.getByRole('list', { name: 'Le fasi della campagna' }).querySelector('[aria-current="step"]')?.textContent).toContain('Assegnazione');
    });

    it('senza `azioni.assegna` (campagna chiusa, o permesso mancante) il pulsante non c\'è', async () => {
      c = campagna({ azioni: { ...campagna().azioni, assegna: false } });
      prepara();
      render(Campagne);
      await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
      expect(screen.queryByRole('link', { name: 'Assegna i turni' })).toBeNull();
    });
  });

  it('la card dei corsi ha la colonna «Bozze» e le pagine di ogni corso nel menu', async () => {
    c = campagna({ corsi: [corso('k1', 'Delfino Giallo', { bozze: 3 }), corso('k2', 'Delfino Verde', { bozze: 0 })] });
    schermo.larga = true;
    prepara();
    render(Campagne);
    await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
    const tabella = screen.getByRole('table', { name: 'Corsi della campagna' });
    const intestazioni = within(tabella).getAllByRole('columnheader').map((h) => h.textContent?.trim());
    expect(intestazioni).toContain('Bozze');
    const giallo = within(tabella).getByText('Delfino Giallo').closest('tr')!;
    expect(within(giallo).getByText('3')).toBeTruthy();
    await userEvent.click(within(giallo).getByRole('button', { name: 'Pagine di Delfino Giallo' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Assegnazione' }));
    expect(location.hash).toBe('#/campagne/c1/assegnazione?corso=k1');
  });

  it('i riquadri portano alle code di Riconferme; «Richieste nuove» porta alla graduatoria con la cifra e la nota', async () => {
    prepara();
    render(Campagne);
    await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
    expect(screen.getByText('Aspettano risposta').closest('a')).toHaveAttribute('href', '#/campagne/c1/riconferme?coda=aspettano');
    expect(screen.getByText('Da inviare').closest('a')).toHaveAttribute('href', '#/campagne/c1/riconferme?coda=daInviare');
    expect(screen.getByText('Scadute').closest('a')).toHaveAttribute('href', '#/campagne/c1/riconferme?coda=scadute');
    const nuove = screen.getByText('Richieste nuove', { selector: '.lbl' }).closest('a')!;
    expect(nuove).toHaveAttribute('href', '#/campagne/c1/graduatoria');
    expect(nuove).toHaveTextContent('18');
    expect(nuove).toHaveTextContent('3 proposte · 1 scaduta');
    expect(nuove).toHaveClass('t-warn');
    expect(screen.getByText('2 da chiamare')).toBeTruthy();
  });

  it('la tabella dei corsi ha le colonne del mockup e i posti liberi', async () => {
    schermo.larga = true;
    prepara();
    render(Campagne);
    await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
    const tabella = screen.getByRole('table', { name: 'Corsi della campagna' });
    expect(within(tabella).getAllByRole('columnheader').map((h) => h.textContent?.trim())).toEqual(
      expect.arrayContaining(['Corso', 'Confermati', 'Rinunce', 'Da fare', 'Liberi']));
    expect(within(tabella).getByText('Delfino Giallo')).toBeTruthy();
    expect(within(tabella).getByText('4 da proporre')).toBeTruthy();
    expect(within(tabella).getByText('senza limite')).toBeTruthy();
  });

  it('sul telefono i corsi sono un elenco di schede', async () => {
    prepara();
    render(Campagne);
    await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
    const schede = screen.getByRole('list', { name: 'Corsi della campagna' });
    expect(within(schede).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('in bozza il pulsante è «Prepara le riconferme…» e porta all\'anteprima', async () => {
    c = campagna({ stato: 'BOZZA', apertaIl: null, azioni: { ...campagna().azioni, modifica: true, elimina: true, apri: true, prepara: true, invia: false }, contatori: contatori({ totale: 0, daProporre: 0, daChiamare: 0, proposte: 0, scadute: 0, accettate: 0, iscritte: 0, rinunciate: 0 }) });
    prepara();
    render(Campagne);
    await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
    await userEvent.click(screen.getByRole('button', { name: /Prepara le riconferme/ }));
    expect(location.hash).toBe('#/campagne/c1/riconferme?prepara=1');
  });

  it('«Apri la campagna» chiede la conferma a due tocchi e chiama apri solo al secondo', async () => {
    c = campagna({ stato: 'BOZZA', apertaIl: null, azioni: { ...campagna().azioni, modifica: true, elimina: true, apri: true, prepara: false, invia: false } });
    prepara({ 'POST /api/campagne/c1/apri': () => c });
    render(Campagne);
    await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
    expect(screen.getByText(/le iscrizioni di provenienza finiscono l'ultimo giorno prima del periodo/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /Apri la campagna/ }));
    expect(rete.chiamate.some((x) => x.url === '/api/campagne/c1/apri')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: /Apri\?/ }));
    await waitFor(() => expect(rete.chiamate.filter((x) => x.metodo === 'POST' && x.url === '/api/campagne/c1/apri')).toHaveLength(1));
  });

  it('senza il permesso CAMPAGNE non ci sono «Nuova campagna…» né «Modifica le impostazioni…»', async () => {
    entra('ISCRIZIONI');
    c = campagna({ azioni: { ...campagna().azioni, modifica: false, elimina: false, apri: false, prepara: false, invia: true } });
    prepara();
    render(Campagne);
    await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
    expect(screen.queryByRole('button', { name: /Nuova campagna/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Modifica le impostazioni/ })).toBeNull();
  });

  it('le altre campagne della stagione sono in un riquadro e portano alla loro pagina', async () => {
    altre = [campagnaBreve('c2', 'Piscina · 2° periodo', { stato: 'BOZZA' })];
    prepara();
    render(Campagne);
    await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
    const riquadro = screen.getByRole('region', { name: 'Altre campagne 2027/28' });
    expect(within(riquadro).getByText('Piscina · 2° periodo')).toBeTruthy();
    expect(within(riquadro).getByRole('link', { name: 'Apri Piscina · 2° periodo' })).toHaveAttribute('href', '#/campagne/c2');
  });

  it('senza campagne: stato vuoto con la stagione e «Nuova campagna…» sotto', async () => {
    prepara({ 'GET /api/campagne\\?stagione=s1': () => [] });
    render(Campagne);
    expect(await screen.findByText('Nessuna campagna nella stagione 2027/28.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Nuova campagna/ }).length).toBeGreaterThan(0);
  });

  it('«Nuova campagna…» apre il foglio con i valori di partenza delle impostazioni e crea la campagna', async () => {
    prepara({
      'GET /api/campagne\\?stagione=s1': () => [],
      'GET /api/impostazioni/campagne': () => ({ durataRiconferma: 9, durataNuova: 4, durataScorrimento: 2, scadenzaAutomatica: true, rifiutoTurno: 'RESTA', fratelliStessoTurno: true, prefisso: 'ISC', criteri: [], testi: {} }),
      'GET /api/corsi': () => [{ id: 'k1', impiantoId: 'i1', nome: 'Delfino Giallo', attivo: true, colore: null }],
      'GET /api/stagioni/s1/periodi': () => [],
      'POST /api/campagne': (corpo) => ({ ...c, ...corpo, id: 'c9' }),
    });
    render(Campagne);
    await screen.findByText('Nessuna campagna nella stagione 2027/28.');
    await userEvent.click(screen.getAllByRole('button', { name: /Nuova campagna/ })[0]);
    const foglio = await screen.findByRole('dialog', { name: 'Nuova campagna' });
    await waitFor(() => expect(within(foglio).getByLabelText('Giorni per la riconferma')).toHaveValue('9'));
    await userEvent.type(within(foglio).getByLabelText('Nome della campagna'), 'Piscina 2027');
    await userEvent.click(await within(foglio).findByRole('checkbox', { name: 'Delfino Giallo' }));
    expect(within(foglio).getByLabelText('Prefisso del codice di domanda')).toHaveValue('ISC27');
    await userEvent.click(within(foglio).getByRole('button', { name: 'Crea la campagna' }));
    await waitFor(() => expect(rete.chiamate.filter((x) => x.metodo === 'POST' && x.url === '/api/campagne')).toHaveLength(1));
    const corpo = rete.chiamate.find((x) => x.metodo === 'POST' && x.url === '/api/campagne')!.corpo;
    expect(corpo).toMatchObject({ nome: 'Piscina 2027', stagioneId: 's1', corsi: ['k1'], durataRiconferma: 9, prefisso: 'ISC27', periodoId: null });
  });
});

describe('Campagne · la fine (fase 4: posti liberati, chiusura, acconto)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-09-20T10:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('con i posti liberati da proporre la fase 5 è un link col contatore e il pulsante è «Apri i posti liberati» (la chiusura è la seconda)', async () => {
    c = campagna({ azioni: { ...campagna().azioni, scorrimento: true, chiudi: true } });
    prepara({ 'GET /api/campagne/c1/scorrimento': () => scorrimento({ totale: 7 }) });
    render(Campagne);
    const link = await screen.findByRole('link', { name: /^Scorrimento: 7 da proporre/ });
    expect(link).toHaveAttribute('href', '#/campagne/c1/scorrimento');
    expect(screen.getByRole('link', { name: 'Apri i posti liberati' })).toHaveAttribute('href', '#/campagne/c1/scorrimento');
    expect(screen.getByRole('button', { name: 'Chiudi la campagna…' })).toBeTruthy();
    expect(document.querySelectorAll('.btn-primary')).toHaveLength(1);
  });

  it('senza nessuno in coda il pulsante principale è «Chiudi la campagna…», che apre il foglio', async () => {
    c = campagna({ azioni: { ...campagna().azioni, scorrimento: true, chiudi: true } });
    prepara({
      'GET /api/campagne/c1/scorrimento': () => scorrimento({ totale: 0, corrente: null, poi: [] }),
      'GET /api/campagne/c1/chiusura/anteprima': () => ({ proposteAperte: [], bozze: 0, rimaste: { nuoveInGraduatoria: 1, nuoveScadute: 0, riconferme: 0 }, finoAlDiBase: null }),
    });
    render(Campagne);
    await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Chiudi la campagna…' })).toHaveClass('btn-primary'));
    const b = screen.getByRole('button', { name: 'Chiudi la campagna…' });
    expect(screen.queryByRole('link', { name: 'Apri i posti liberati' })).toBeNull();
    await userEvent.click(b);
    expect(await screen.findByRole('dialog', { name: 'Chiudi la campagna' })).toBeTruthy();
  });

  it('con l\'acconto il pannello delle impostazioni dice «Acconto 50,00 €» al posto di «Senza pagare»', async () => {
    c = campagna({ acconto: true, accontoImporto: 50 });
    prepara();
    render(Campagne);
    await screen.findByRole('heading', { name: 'Piscina · 1° periodo' });
    const pannello = screen.getByRole('region', { name: 'Impostazioni della campagna' });
    expect(within(pannello).getByText(/^Acconto 50,00/)).toBeTruthy();
    expect(within(pannello).queryByText(/Senza pagare/)).toBeNull();
  });

  it('durante il caricamento iniziale mostra lo skeleton accessibile con «Carico…»', () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    render(Campagne);
    const scheletro = screen.getAllByRole('status').find((s) => s.getAttribute('aria-busy') === 'true');
    expect(scheletro).toBeDefined();
    expect(scheletro!.textContent).toContain('Carico…');
  });
});
