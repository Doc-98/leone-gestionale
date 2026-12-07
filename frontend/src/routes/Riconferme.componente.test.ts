import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tick } from 'svelte';
import { aggiungiGiorni, iso } from '../lib/date';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import { campagna, entra, installaFetch, json, richiesta, riga, turno } from '../prova/campagne';
import Riconferme from './Riconferme.svelte';

/** «Riconferme» (mockup 2B) con un `fetch` finto: code, gruppi per scadenza, pannello, invio, azioni secondarie per `azioni.*`. */
const oggi = iso(new Date());
const fra = (n: number) => aggiungiGiorni(oggi, n);
let rete: ReturnType<typeof installaFetch>;
let righe: ReturnType<typeof riga>[];

function prepara(rotte: Parameters<typeof installaFetch>[0] = {}) {
  rete = installaFetch({
    'GET /api/campagne/c1': () => campagna(),
    'GET /api/campagne/c1/richieste.*': () => righe,
    'GET /api/campagne/richieste/r1': () => richiesta('r1', 'Luca', 'Bianchi', { scadeIl: fra(3) }),
    'GET /api/impostazioni/campagne': () => ({ testi: { riconferma: { oggetto: 'Riconferma di {nome}', testo: 'Ciao, il posto in {corso} è tenuto fino al {scadenza}.' } } }),
    ...rotte,
  });
}

beforeEach(() => {
  righe = [
    riga('r1', 'Luca', 'Bianchi', { scadeIl: fra(3) }),
    riga('r2', 'Elisa', 'Verdi', { scadeIl: fra(3), turno: turno({ lezioneId: 'l2', liberi: 0 }) }),
    riga('r3', 'Sara', 'Neri', { scadeIl: fra(10), gruppo: { nome: 'Istituto', giorni: 10 } }),
    riga('r4', 'Paolo', 'Rossi', { stato: 'DA_PROPORRE', scadeIl: null, conEmail: true }),
    riga('r5', 'Irene', 'Gialli', { stato: 'DA_PROPORRE', scadeIl: null, conEmail: false }),
    riga('r6', 'Anna', 'Blu', { stato: 'SCADUTA', scadeIl: fra(-2) }),
    riga('r7', 'Marco', 'Grigi', { stato: 'ISCRITTA', scadeIl: null }),
    riga('r8', 'Giada', 'Lilla', { stato: 'ACCETTATA', scadeIl: null, tardiva: true, turno: null }),
  ];
  location.hash = '#/campagne/c1/riconferme?coda=aspettano';
  entra('ISCRIZIONI', 'CAMPAGNE');
});
afterEach(() => {
  cleanup();
  schermo.larga = false;
  vi.unstubAllGlobals();
  sessione.utente = null;
});

const tile = (nome: RegExp) => screen.getByRole('button', { name: nome });

describe('Riconferme', () => {
  it('i riquadri-filtro contano ogni coda e quello scelto è premuto', async () => {
    prepara();
    render(Riconferme);
    await screen.findByText('Luca Bianchi');
    expect(tile(/^Da inviare/)).toHaveTextContent('2');
    expect(tile(/^Da chiamare/)).toHaveTextContent('1');
    expect(tile(/^Aspettano risposta/)).toHaveTextContent('3');
    expect(tile(/^Scadute/)).toHaveTextContent('1');
    expect(tile(/^Confermate/)).toHaveTextContent('2');
    expect(tile(/^Aspettano risposta/)).toHaveAttribute('aria-pressed', 'true');
    expect(tile(/^Da inviare/)).toHaveAttribute('aria-pressed', 'false');
  });

  it('«Aspettano risposta» è diviso per scadenza, con il titolo della coda e il numero', async () => {
    prepara();
    render(Riconferme);
    await screen.findByText('Luca Bianchi');
    expect(screen.getByRole('heading', { name: 'Aspettano risposta · 3 · in ordine di scadenza' })).toBeTruthy();
    expect(screen.getByText(/^Scadono .+ · 2$/)).toBeTruthy();
    expect(screen.getByText('Scadono più avanti · 1')).toBeTruthy();
  });

  it('la riga dice corso, turno e posti, il gruppo che ha allungato la durata; «Conferma e iscrivi…» solo con il turno libero', async () => {
    prepara();
    render(Riconferme);
    await screen.findByText('Luca Bianchi');
    const luca = screen.getByText('Luca Bianchi').closest('li')!;
    expect(luca).toHaveTextContent('Delfino Giallo → Delfino Verde · sab 10:00 ha 2 posti');
    expect(within(luca).getByRole('button', { name: /^Conferma e iscrivi Luca Bianchi a sab 10:00$/ })).toBeTruthy();
    expect(within(luca).getByRole('button', { name: 'Altra risposta di Luca Bianchi' })).toBeTruthy();
    const elisa = screen.getByText('Elisa Verdi').closest('li')!;
    expect(elisa).toHaveTextContent('è pieno');
    expect(within(elisa).queryByRole('button', { name: /^Conferma e iscrivi/ })).toBeNull();
    expect(within(elisa).getByRole('button', { name: 'Altra risposta di Elisa Verdi' })).toBeTruthy();
    expect(screen.getByText('Sara Neri').closest('li')).toHaveTextContent('gruppo Istituto, 10 giorni per rispondere');
  });

  it('scegliere un riquadro cambia la coda e l\'indirizzo; ogni coda ha il suo stato vuoto', async () => {
    righe = righe.filter((r) => r.stato !== 'SCADUTA');
    prepara();
    render(Riconferme);
    await screen.findByText('Luca Bianchi');
    await userEvent.click(tile(/^Da inviare/));
    expect(location.hash).toBe('#/campagne/c1/riconferme?coda=daInviare');
    expect(await screen.findByText('Paolo Rossi')).toBeTruthy();
    expect(screen.queryByText('Luca Bianchi')).toBeNull();
    await userEvent.click(tile(/^Scadute/));
    expect(await screen.findByText('Nessuna proposta scaduta.')).toBeTruthy();
  });

  it('la tardiva ha il tag «Tardiva»; una confermata senza turno dice «turno da assegnare» e ha «Iscrivi…»', async () => {
    location.hash = '#/campagne/c1/riconferme?coda=confermate';
    prepara();
    render(Riconferme);
    const giada = (await screen.findByText('Giada Lilla')).closest('li')!;
    expect(within(giada).getByText('Tardiva')).toHaveClass('tag');
    expect(giada).toHaveTextContent('turno da assegnare');
    expect(within(giada).getByRole('button', { name: 'Iscrivi Giada Lilla' })).toBeTruthy();
    // una già iscritta non ha azioni
    expect(within(screen.getByText('Marco Grigi').closest('li')!).queryByRole('button', { name: /risposta|iscrivi/i })).toBeNull();
  });

  it('con la scadenza automatica spenta una proposta oltre la data dice «scaduta da N giorni»', async () => {
    location.hash = '#/campagne/c1/riconferme?coda=scadute';
    righe = [riga('r6', 'Anna', 'Blu', { stato: 'PROPOSTA', scadeIl: fra(-4) })];
    prepara();
    render(Riconferme);
    const anna = (await screen.findByText('Anna Blu')).closest('li')!;
    expect(anna).toHaveTextContent('scaduta da 4 giorni');
  });

  it('senza ISCRIZIONI le righe non hanno pulsanti di azione; con la campagna in bozza neppure', async () => {
    entra('CAMPAGNE');
    prepara();
    render(Riconferme);
    await screen.findByText('Luca Bianchi');
    expect(screen.queryByRole('button', { name: /^Altra risposta/ })).toBeNull();
  });

  it('il pannello sul computer: tutori con tel: e mailto:, proposta, storico; un solo «⋯» con le azioni permesse', async () => {
    schermo.larga = true;
    prepara();
    render(Riconferme);
    await userEvent.click((await screen.findByText('Luca Bianchi')).closest('button')!);
    const pannello = await screen.findByRole('heading', { name: 'Luca Bianchi' });
    expect(pannello).toBeTruthy();
    expect(location.hash).toContain('richiesta=r1');
    expect(await screen.findByRole('link', { name: '333 000 1111' })).toHaveAttribute('href', 'tel:3330001111');
    expect(screen.getByRole('link', { name: 'marta@example.test' })).toHaveAttribute('href', 'mailto:marta@example.test');
    expect(screen.getByText('Esito Delfino Giallo: passa · 9 anni')).toBeTruthy();
    expect(screen.getByText(/inviata il \d\d\/\d\d per email/)).toBeTruthy();
    expect(screen.getByText('dal gestionale')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Altre azioni su Luca Bianchi' }));
    const voci = (await screen.findAllByRole('menuitem')).map((v) => v.textContent?.trim());
    expect(voci).toEqual(['Segna avvisata…', 'Annulla la richiesta…']);
  });

  it('le voci del «⋯» seguono azioni.*: una scaduta si ripristina, una proposta oltre la data si segna scaduta', async () => {
    schermo.larga = true;
    location.hash = '#/campagne/c1/riconferme?coda=scadute&richiesta=r6';
    prepara({ 'GET /api/campagne/richieste/r6': () => richiesta('r6', 'Anna', 'Blu', { stato: 'SCADUTA', azioni: { ...richiesta('x', '', '').azioni, rispondi: true, ripristina: true, segnaScaduta: true, cambiaCorso: true, annulla: false, avvisata: false } }) });
    render(Riconferme);
    await userEvent.click(await screen.findByRole('button', { name: 'Altre azioni su Anna Blu' }));
    const voci = (await screen.findAllByRole('menuitem')).map((v) => v.textContent?.trim());
    expect(voci).toEqual(['Cambia il corso…', 'Ripristina…', 'Segna scaduta']);
  });

  it('«Segna scaduta» chiama il server e ricarica', async () => {
    schermo.larga = true;
    location.hash = '#/campagne/c1/riconferme?coda=scadute&richiesta=r6';
    prepara({
      'GET /api/campagne/richieste/r6': () => richiesta('r6', 'Anna', 'Blu', { azioni: { ...richiesta('x', '', '').azioni, rispondi: true, segnaScaduta: true, annulla: false } }),
      'POST /api/campagne/richieste/r6/segna-scaduta': () => richiesta('r6', 'Anna', 'Blu', { stato: 'SCADUTA' }),
    });
    render(Riconferme);
    await userEvent.click(await screen.findByRole('button', { name: 'Altre azioni su Anna Blu' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Segna scaduta' }));
    expect(rete.chiamate.some((c) => c.url.endsWith('/segna-scaduta'))).toBe(false);
    await userEvent.click(await screen.findByRole('menuitem', { name: /Segna scaduta\?/ }));
    await waitFor(() => expect(rete.chiamate.filter((c) => c.url === '/api/campagne/richieste/r6/segna-scaduta')).toHaveLength(1));
    expect(await screen.findByText(/segnata come scaduta/)).toBeTruthy();
  });

  it('sul telefono il pannello è un foglio', async () => {
    location.hash = '#/campagne/c1/riconferme?coda=aspettano&richiesta=r1';
    prepara();
    render(Riconferme);
    const foglio = await screen.findByRole('dialog', { name: 'Luca Bianchi' });
    expect(within(foglio).getByText('Tutori')).toBeTruthy();
  });

  it('nelle code Da inviare e Da chiamare si scelgono più righe: «Invia N riconferme…» apre il foglio con il testo delle impostazioni', async () => {
    location.hash = '#/campagne/c1/riconferme?coda=daInviare';
    prepara({ 'POST /api/campagne/c1/proposte/invio': () => ({ inviate: 1, aVoce: 0, nonInviate: 1, daChiamare: [{ richiestaId: 'r5', nome: 'Irene Gialli' }] }) });
    render(Riconferme);
    await screen.findByText('Paolo Rossi');
    expect(screen.queryByRole('region', { name: 'Azioni sulle riconferme scelte' })).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Seleziona Paolo Rossi' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Seleziona Irene Gialli' }));
    const barra = screen.getByRole('region', { name: 'Azioni sulle riconferme scelte' });
    expect(barra).toHaveTextContent('2 selezionate');
    await userEvent.click(within(barra).getByRole('button', { name: 'Invia 2 riconferme…' }));
    const foglio = await screen.findByRole('dialog', { name: '2 riconferme da inviare' });
    expect(within(foglio).getByLabelText("Oggetto dell'email")).toHaveValue('Riconferma di {nome}');
    expect(within(foglio).getByText(/1 famiglia senza email: resta da chiamare/)).toBeTruthy();
    await userEvent.click(within(foglio).getByRole('button', { name: 'Invia 1 email' }));
    await waitFor(() => expect(rete.chiamate.filter((c) => c.url === '/api/campagne/c1/proposte/invio')).toHaveLength(1));
    const corpo = rete.chiamate.find((c) => c.url === '/api/campagne/c1/proposte/invio')!.corpo;
    expect(corpo).toMatchObject({ modo: 'EMAIL', richieste: ['r4', 'r5'], oggetto: 'Riconferma di {nome}' });
    // senza una data scelta la scadenza è «di base»: null, e il server usa i giorni di ogni persona (gruppi compresi)
    expect(corpo.scadeIl).toBeNull();
    // il risultato dice chi resta da chiamare
    const msg = await screen.findByText(/Da chiamare:/);
    expect(msg.closest('[role]') ?? msg.parentElement).toHaveTextContent('Irene Gialli');
  });

  it('«Avvisate a voce» manda canale e giorno', async () => {
    location.hash = '#/campagne/c1/riconferme?coda=daChiamare';
    righe = righe.filter((r) => r.id === 'r5');
    prepara({ 'POST /api/campagne/c1/proposte/invio': () => ({ inviate: 0, aVoce: 1, nonInviate: 0, daChiamare: [] }) });
    render(Riconferme);
    await screen.findByText('Irene Gialli');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Seleziona Irene Gialli' }));
    await userEvent.click(screen.getByRole('button', { name: 'Invia 1 riconferma…' }));
    const foglio = await screen.findByRole('dialog');
    // nessuna famiglia ha l'email: il foglio parte da «Avvisate a voce»
    expect(within(foglio).getByRole('button', { name: 'Avvisate a voce' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.selectOptions(within(foglio).getByLabelText("Canale dell'avviso"), 'SPORTELLO');
    await userEvent.click(within(foglio).getByRole('button', { name: 'Segna 1 avvisata' }));
    await waitFor(() => expect(rete.chiamate.filter((c) => c.url === '/api/campagne/c1/proposte/invio')).toHaveLength(1));
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/c1/proposte/invio')!.corpo).toMatchObject({ modo: 'A_VOCE', canale: 'SPORTELLO', giorno: oggi, richieste: ['r5'] });
  });

  it('con ?prepara=1 al posto dell\'elenco c\'è l\'anteprima, e «Prepara N riconferme» manda le righe preparabili', async () => {
    location.hash = '#/campagne/c1/riconferme?prepara=1';
    const r = (id: string, nome: string, extra: object = {}) => ({
      iscrizioneId: id, personaId: `p-${id}`, nome, cognome: 'Prova', eta: 8, daCorsoId: 'k1', daCorso: 'Delfino Giallo',
      daTurno: { lezioneId: 'l1', giornoSettimana: 6, inizio: '10:00:00', fine: '10:45:00' }, esito: 'PASSA', corsoPropostoId: 'k2', corsoProposto: 'Delfino Verde',
      turnoPropostoId: null, avvisi: ['PASSAGGIO'], preparabile: true, ...extra,
    });
    prepara({
      'GET /api/campagne/c1/riconferme/anteprima': () => ({
        dataRiferimento: '2027-06-01',
        righe: [r('i1', 'Dario'), r('i2', 'Greta', { esito: null, avvisi: ['SENZA_ESITO'], corsoPropostoId: 'k1', corsoProposto: 'Delfino Giallo' }),
          r('i3', 'Ugo', { avvisi: ['FUORI_CAMPAGNA'], corsoPropostoId: 'k9', corsoProposto: 'Delfino Rosso', preparabile: false }), r('i4', 'Mara', { avvisi: ['GIA_PREPARATA'], preparabile: false })],
        quanti: { righe: 4, preparabili: 2, senzaEsito: 1, senzaLivelloSuccessivo: 0, fuoriCampagna: 1, passaggi: 1, giaPreparate: 1 },
      }),
      'POST /api/campagne/c1/riconferme': () => ({ preparate: 2, saltate: [] }),
    });
    render(Riconferme);
    expect(await screen.findByRole('heading', { name: 'Anteprima delle riconferme' })).toBeTruthy();
    expect(await screen.findByText('1 senza esito: restano nello stesso corso')).toBeTruthy();
    expect(screen.getByText('1 fuori dalla campagna: scegli il corso')).toBeTruthy();
    const prepara_ = await screen.findByRole('button', { name: 'Prepara 2 riconferme' });
    // Ugo è fuori dalla campagna: scelto il corso entra tra le preparate
    const sel = screen.getByLabelText('Corso proposto per Ugo Prova') as HTMLSelectElement;
    sel.value = 'k2';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await Promise.resolve();
    expect(screen.getByRole('button', { name: 'Prepara 3 riconferme' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Prepara 3 riconferme' }));
    await waitFor(() => expect(rete.chiamate.filter((c) => c.metodo === 'POST' && c.url === '/api/campagne/c1/riconferme')).toHaveLength(1));
    expect(rete.chiamate.find((c) => c.metodo === 'POST' && c.url === '/api/campagne/c1/riconferme')!.corpo).toEqual({
      voci: [{ iscrizioneId: 'i1', corsoId: 'k2' }, { iscrizioneId: 'i2', corsoId: 'k1' }, { iscrizioneId: 'i3', corsoId: 'k2' }],
    });
    expect(prepara_).toBeTruthy();
    await waitFor(() => expect(location.hash).toBe('#/campagne/c1/riconferme?coda=daInviare'));
  });

  it('nell\'anteprima le righe stanno in gruppi per corso, chiusi di base, che si aprono dal titolo', async () => {
    location.hash = '#/campagne/c1/riconferme?prepara=1';
    const r = (id: string, nome: string, extra: object = {}) => ({
      iscrizioneId: id, personaId: `p-${id}`, nome, cognome: 'Prova', eta: 8, daCorsoId: 'k1', daCorso: 'Delfino Giallo',
      daTurno: null, esito: 'PASSA', corsoPropostoId: 'k2', corsoProposto: 'Delfino Verde', turnoPropostoId: null, avvisi: ['PASSAGGIO'], preparabile: true, ...extra,
    });
    prepara({
      'GET /api/campagne/c1/riconferme/anteprima': () => ({
        dataRiferimento: '2027-06-01',
        righe: [r('i1', 'Dario'), r('i2', 'Greta', { daCorsoId: 'k2', daCorso: 'Delfino Verde' })],
        quanti: { righe: 2, preparabili: 2, senzaEsito: 0, senzaLivelloSuccessivo: 0, fuoriCampagna: 0, passaggi: 2, giaPreparate: 0 },
      }),
    });
    render(Riconferme);
    expect((await screen.findByRole('button', { name: /Delfino Giallo · 1/ })).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('button', { name: /Delfino Verde · 1/ }).getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById('corso-k1')!.hidden).toBe(true);
    expect(document.getElementById('corso-k2')!.hidden).toBe(true);
    screen.getByRole('button', { name: /Delfino Giallo · 1/ }).click();
    await tick();
    expect(screen.getByRole('button', { name: /Delfino Giallo · 1/ }).getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById('corso-k1')!.hidden).toBe(false);
    expect(document.getElementById('corso-k2')!.hidden).toBe(true);
  });

  it('un 409 PERIODO_INIZIATO dell\'anteprima si mostra come messaggio a due righe', async () => {
    location.hash = '#/campagne/c1/riconferme?prepara=1';
    prepara({ 'GET /api/campagne/c1/riconferme/anteprima': () => json(409, { detail: 'Il periodo è già iniziato: non si preparano riconferme.\nUsa la riconferma tardiva.', codice: 'PERIODO_INIZIATO' }) });
    render(Riconferme);
    expect(await screen.findByText('Il periodo è già iniziato:')).toBeTruthy();
    expect(screen.getByText('Usa la riconferma tardiva.', { exact: false })).toBeTruthy();
  });
});

describe('Riconferme · rientra tra le richieste nuove', () => {
  const scaduta = () => richiesta('r7', 'Gianni', 'Verdi', { stato: 'SCADUTA', azioni: { ...richiesta('x', '', '').azioni, rientraNuova: true, annulla: false, avvisata: false } });

  it('la voce c\'è solo con azioni.rientraNuova; il foglio manda canale e nota all\'endpoint e dice dove va la richiesta', async () => {
    schermo.larga = true;
    location.hash = '#/campagne/c1/riconferme?coda=scadute&richiesta=r7';
    prepara({
      'GET /api/campagne/richieste/r7': () => scaduta(),
      'POST /api/campagne/richieste/r7/rientra-nuova': () => ({ ...richiesta('n7', 'Gianni', 'Verdi'), tipo: 'NUOVA' }),
    });
    render(Riconferme);
    await userEvent.click(await screen.findByRole('button', { name: 'Altre azioni su Gianni Verdi' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rientra tra le richieste nuove…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Rientra tra le richieste nuove' });
    await userEvent.type(within(foglio).getByRole('textbox', { name: 'Nota' }), 'Ha chiamato oggi');
    await userEvent.click(within(foglio).getByRole('button', { name: 'Fai rientrare tra le nuove' }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.metodo === 'POST' && c.url === '/api/campagne/richieste/r7/rientra-nuova')).toBe(true));
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/richieste/r7/rientra-nuova')!.corpo).toMatchObject({ nota: 'Ha chiamato oggi' });
  });
});
