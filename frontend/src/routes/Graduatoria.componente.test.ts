import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import { campagna, corso, entra, graduatoria, installaFetch, json, nuova, riga, rigaGraduatoria } from '../prova/campagne';
import Graduatoria from './Graduatoria.svelte';

/** La graduatoria (mockup 3A) con un `fetch` finto: fasce, linea dei posti, ricerca per codice, pannello «Domanda», telefono a schede. */
let rete: ReturnType<typeof installaFetch>;
let g: ReturnType<typeof graduatoria>;

const campagnaDue = (extra: Parameters<typeof campagna>[0] = {}) =>
  campagna({ corsi: [corso('k1', 'Delfino Giallo', { nuove: 0 }), corso('k2', 'Delfino Verde')], ...extra });

function prepara(rotte: Parameters<typeof installaFetch>[0] = {}) {
  rete = installaFetch({
    'GET /api/campagne/c1': () => campagnaDue(),
    'GET /api/campagne/c1/graduatoria\\?corso=k2': () => g,
    'GET /api/campagne/c1/graduatoria\\?corso=k1': () => graduatoria({ corsoId: 'k1', corso: 'Delfino Giallo', righe: [], fuori: [], totale: 0, categorie: [] }),
    'GET /api/campagne/richieste/n4': () => nuova('n4', 'Alice', 'Saggio'),
    'GET /api/campagne/richieste\\?codice=.*': () => [],
    ...rotte,
  });
}

beforeEach(() => {
  g = graduatoria();
  location.hash = '#/campagne/c1/graduatoria';
  entra('ISCRIZIONI', 'CAMPAGNE');
  schermo.larga = true;
});
afterEach(() => {
  cleanup();
  schermo.larga = false;
  schermo.media = false;
  vi.unstubAllGlobals();
  sessione.utente = null;
});

const codiceDi = (id: string) => `ISC27-${id.toUpperCase().padEnd(6, 'X')}`;

describe('Graduatoria · elenco', () => {
  it('il corso di partenza è il primo con richieste nuove e la riga sotto il titolo riassume posti e precedenze', async () => {
    prepara();
    render(Graduatoria);
    expect(await screen.findByText('5 richieste · 3 posti per i nuovi · posizioni indicative fino al 20/08')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Corso' })).toHaveValue('k2');
    expect(rete.chiamate.some((c) => c.url === '/api/campagne/c1/graduatoria?corso=k2')).toBe(true);
    expect(screen.getByRole('heading', { name: 'Graduatoria' })).toBeTruthy();
  });

  it('le righe stanno in fasce con indice, nome e quante; posizione, codice, persona, arrivo, turni e stato', async () => {
    prepara();
    render(Graduatoria);
    const tabella = await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    const fasceTesto = within(tabella).getAllByRole('columnheader', { name: /^\d · / }).map((h) => h.textContent?.replace(/\s+/g, ' ').trim());
    expect(fasceTesto).toEqual(['1 · Frequentava prima · 2', '2 · Fratello o sorella · 1', '4 · Ordine di arrivo · 2']);
    expect(within(tabella).getAllByRole('columnheader').map((h) => h.textContent?.trim()).filter((t) => t && !/^\d · /.test(t)))
      .toEqual(['Pos.', 'Codice', 'Persona', 'Arrivata il', 'Turni preferiti', 'Stato']);
    const emma = within(tabella).getByText('Emma Esempio').closest('tr')!;
    expect(emma).toHaveTextContent('2ª');
    expect(emma).toHaveTextContent(codiceDi('n2'));
    expect(within(emma).getByText(codiceDi('n2'))).toHaveClass('m');
    expect(emma).toHaveTextContent('15/06 · 09:12');
    expect(within(emma).getByText('proposta · scade 05/07')).toHaveClass('pill', 'cloro');
    // turni numerati; il turno pieno lo dice anche a parole
    expect(emma).toHaveTextContent('1mar 17:00');
    expect(emma).toHaveTextContent('(pieno)');
    expect(emma).toHaveTextContent('2mer 16:15');
    expect(within(tabella).getByText('qualsiasi turno')).toBeTruthy();
  });

  it('la linea «Fin qui c\'è posto» sta subito dopo l\'ultima riga dentro i posti, non prima né dopo', async () => {
    prepara();
    render(Graduatoria);
    const tabella = await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    const linee = within(tabella).getAllByTestId('linea-posti');
    expect(linee).toHaveLength(1);
    expect(linee[0]).toHaveTextContent('Fin qui c\'è posto · 3 posti per i nuovi in Delfino Verde');
    // l'ultima riga dentro è Tommaso (3ª); subito dopo la linea, poi Alice (fuori)
    expect(linee[0].previousElementSibling).toHaveTextContent('Tommaso Modello');
    // Tommaso chiude la sua fascia: dopo la linea comincia la fascia di Alice (fuori dai posti)
    expect(linee[0].nextElementSibling).toBeNull();
    expect(linee[0].closest('tbody')!.nextElementSibling).toHaveTextContent('Alice Saggio');
  });

  it('senza righe dentro i posti (o con posti senza limite fino all\'ultima) la linea non si disegna', async () => {
    g = graduatoria({ righe: graduatoria().righe.map((r) => ({ ...r, entroIPosti: false })) });
    prepara();
    const { unmount } = render(Graduatoria);
    await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    expect(screen.queryByTestId('linea-posti')).toBeNull();
    unmount();
    g = graduatoria({ postiPerINuovi: null, righe: graduatoria().righe.map((r) => ({ ...r, entroIPosti: true })) });
    prepara();
    render(Graduatoria);
    await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    expect(screen.queryByTestId('linea-posti')).toBeNull();
  });

  it('una richiesta scaduta ha la pillola di stato ambra e non porta la linea dei posti', async () => {
    prepara();
    render(Graduatoria);
    const nina = (await screen.findByText('Nina Prova')).closest('tr')!;
    expect(within(nina).getByText('scaduta')).toHaveClass('pill', 'warn');
    expect(nina.nextElementSibling).toBeNull();
    expect(nina.previousElementSibling).not.toHaveAttribute('data-testid', 'linea-posti');
  });

  it('le righe fuori graduatoria stanno in fondo, chiuse in «Fuori graduatoria (N)»', async () => {
    prepara();
    render(Graduatoria);
    const apri = await screen.findByRole('button', { name: 'Fuori graduatoria (1)' });
    expect(apri).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Elia Fittizio')).toBeNull();
    await userEvent.click(apri);
    const riquadro = screen.getByRole('region', { name: 'Fuori graduatoria' });
    expect(within(riquadro).getByText('Elia Fittizio')).toBeTruthy();
    expect(within(riquadro).getByText('rinunciata')).toHaveClass('pill');
  });

  it('cambiando corso si va alla graduatoria di quel corso; senza richieste lo dice', async () => {
    prepara();
    render(Graduatoria);
    await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Corso' }), 'k1');
    expect(location.hash).toBe('#/campagne/c1/graduatoria?corso=k1');
    expect(await screen.findByText('Nessuna richiesta nuova in Delfino Giallo.')).toBeTruthy();
  });
});

describe('Graduatoria · cerca un codice', () => {
  it.each([['ISC27-N4XXXX'], ['isc27-n4xxxx'], ['isc27n4xxxx'], [' isc27 n4xxxx ']])('«%s» chiama la ricerca con il codice normalizzato e apre la richiesta', async (scritto) => {
    prepara({ 'GET /api/campagne/richieste\\?codice=.*': () => [riga('n4', 'Alice', 'Saggio', { tipo: 'NUOVA', corsoId: 'k2', codice: 'ISC27-N4XXXX' })] });
    render(Graduatoria);
    await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    await userEvent.type(screen.getByRole('textbox', { name: 'Cerca un codice' }), `${scritto}{Enter}`);
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/richieste?codice=ISC27-N4XXXX')).toBe(true));
    await waitFor(() => expect(location.hash).toBe('#/campagne/c1/graduatoria?corso=k2&richiesta=n4'));
    expect(await screen.findByTestId('codice-domanda')).toHaveTextContent('ISC27-H6DX5J');
  });

  it('con il solo finale di 6 caratteri chiama la ricerca senza prefisso', async () => {
    prepara();
    render(Graduatoria);
    await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    await userEvent.type(screen.getByRole('textbox', { name: 'Cerca un codice' }), 'n4xxxx{Enter}');
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/richieste?codice=N4XXXX')).toBe(true));
  });

  it('se la richiesta è di un altro corso cambia corso', async () => {
    prepara({ 'GET /api/campagne/richieste\\?codice=.*': () => [riga('n9', 'Luca', 'Altro', { tipo: 'NUOVA', corsoId: 'k1' })], 'GET /api/campagne/richieste/n9': () => nuova('n9', 'Luca', 'Altro', { corsoId: 'k1', corso: 'Delfino Giallo' }) });
    render(Graduatoria);
    await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    await userEvent.type(screen.getByRole('textbox', { name: 'Cerca un codice' }), 'ISC27-K9XXXX{Enter}');
    await waitFor(() => expect(location.hash).toBe('#/campagne/c1/graduatoria?corso=k1&richiesta=n9'));
  });

  it('un finale che trova più domande non apre la prima: chiede il codice intero', async () => {
    prepara({ 'GET /api/campagne/richieste\\?codice=.*': () => [riga('n4', 'Alice', 'Saggio', { tipo: 'NUOVA', corsoId: 'k2' }), riga('n8', 'Luca', 'Altro', { tipo: 'NUOVA', corsoId: 'k2' })] });
    render(Graduatoria);
    await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    await userEvent.type(screen.getByRole('textbox', { name: 'Cerca un codice' }), 'xxxx{Enter}');
    expect(await screen.findByText(/Scrivi il codice intero/)).toBeTruthy();
    expect(location.hash).toBe('#/campagne/c1/graduatoria');
  });

  it('nessun risultato: «Nessuna domanda con questo codice.»', async () => {
    prepara();
    render(Graduatoria);
    await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    await userEvent.type(screen.getByRole('textbox', { name: 'Cerca un codice' }), 'zzzzzz{Enter}');
    expect(await screen.findByText('Nessuna domanda con questo codice.')).toBeTruthy();
    expect(location.hash).toBe('#/campagne/c1/graduatoria');
  });
});

describe('Graduatoria · pannello «Domanda»', () => {
  const conGruppo = () => nuova('n4', 'Alice', 'Saggio', {
    gruppiDichiarati: [{ appartenenzaId: 'a1', gruppoId: 'g1', nome: 'Istituto', verificata: false }],
    seVerificato: { categoria: { indice: 3, tipo: 'GRUPPO', nome: 'Istituto', motivo: null, corretta: false }, posizione: 2 },
  });

  it('mostra codice, posizione, canale e chi l\'ha registrata, categoria con il motivo, ricevuta e «Proponi un turno…»', async () => {
    location.hash = '#/campagne/c1/graduatoria?corso=k2&richiesta=n4';
    prepara();
    render(Graduatoria);
    expect(await screen.findByTestId('codice-domanda')).toHaveTextContent('ISC27-H6DX5J');
    expect(screen.getByText('4ª di 5, indicativa fino al 20/08/2027')).toHaveClass('pill');
    expect(screen.getByText('Delfino Verde · 1 volta · qualsiasi turno')).toBeTruthy();
    expect(screen.getByText(/^Sportello · 16\/06\/2027 alle 17:22 · Anna Prova$/)).toBeTruthy();
    expect(screen.getByText('Fratello o sorella · Nora Saggio in Delfino Giallo')).toBeTruthy();
    const stampa = screen.getByRole('link', { name: 'Apri la ricevuta della domanda ISC27-H6DX5J' });
    expect(stampa).toHaveAttribute('href', '/api/campagne/richieste/n4/ricevuta.pdf');
    expect(stampa).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('button', { name: /Manda per email la ricevuta/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Proponi un turno…' })).toBeTruthy();
    // la riga aperta è quella evidenziata
    expect(screen.getByRole('button', { name: /Apri la domanda ISC27-N4XXXX di Alice Saggio/ })).toHaveAttribute('aria-current', 'true');
  });

  it('«Verifica il gruppo…» c\'è solo con il permesso CLIENTI; con il gruppo da verificare mostra dove andrebbe', async () => {
    location.hash = '#/campagne/c1/graduatoria?corso=k2&richiesta=n4';
    prepara({ 'GET /api/campagne/richieste/n4': () => conGruppo() });
    render(Graduatoria);
    expect(await screen.findByText(/«Istituto» dichiarato/)).toBeTruthy();
    expect(screen.getByText('2ª se il gruppo viene verificato')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Verifica il gruppo…' })).toBeNull();
  });

  it('con CLIENTI «Verifica il gruppo…» apre il foglio e verifica l\'appartenenza con l\'endpoint che c\'è già', async () => {
    entra('ISCRIZIONI', 'CAMPAGNE', 'CLIENTI');
    location.hash = '#/campagne/c1/graduatoria?corso=k2&richiesta=n4';
    prepara({ 'GET /api/campagne/richieste/n4': () => conGruppo(), 'POST /api/clienti/appartenenze/a1/verifica': () => json(204) });
    render(Graduatoria);
    await userEvent.click(await screen.findByRole('button', { name: 'Verifica il gruppo…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Verifica il gruppo' });
    await userEvent.click(within(foglio).getByRole('button', { name: 'Verifica il gruppo' }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.metodo === 'POST' && c.url === '/api/clienti/appartenenze/a1/verifica')).toBe(true));
    expect(await screen.findByText('Gruppo verificato: categoria e posizione sono ricalcolate.')).toBeTruthy();
  });

  it('le voci del «⋯» seguono azioni.*; «Correggi la categoria…» solo se la richiesta lo permette', async () => {
    location.hash = '#/campagne/c1/graduatoria?corso=k2&richiesta=n4';
    prepara();
    render(Graduatoria);
    await userEvent.click(await screen.findByRole('button', { name: 'Altre azioni su Alice Saggio' }));
    expect((await screen.findAllByRole('menuitem')).map((v) => v.textContent?.trim())).toEqual(['Modifica la richiesta…', 'Correggi la categoria…', 'Annulla la richiesta…']);
    cleanup();
    prepara({ 'GET /api/campagne/richieste/n4': () => { const r = nuova('n4', 'Alice', 'Saggio'); return { ...r, azioni: { ...r.azioni, categoria: false } }; } });
    render(Graduatoria);
    await userEvent.click(await screen.findByRole('button', { name: 'Altre azioni su Alice Saggio' }));
    expect((await screen.findAllByRole('menuitem')).map((v) => v.textContent?.trim())).toEqual(['Modifica la richiesta…', 'Annulla la richiesta…']);
  });

  it('toccando una riga si apre il suo pannello (nell\'indirizzo)', async () => {
    prepara();
    render(Graduatoria);
    await userEvent.click(await screen.findByRole('button', { name: /Apri la domanda ISC27-N4XXXX di Alice Saggio/ }));
    expect(location.hash).toBe('#/campagne/c1/graduatoria?corso=k2&richiesta=n4');
    expect(await screen.findByTestId('codice-domanda')).toBeTruthy();
  });
});

describe('Graduatoria · permessi e regole', () => {
  it('«Nuova richiesta…» c\'è con ISCRIZIONI e la campagna lo permette; senza ISCRIZIONI no', async () => {
    prepara();
    render(Graduatoria);
    expect(await screen.findByRole('button', { name: /Nuova richiesta…/ })).toBeTruthy();
    cleanup();
    entra('CAMPAGNE');
    prepara();
    render(Graduatoria);
    await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    expect(screen.queryByRole('button', { name: /Nuova richiesta/ })).toBeNull();
    cleanup();
    entra('ISCRIZIONI', 'CAMPAGNE');
    prepara({ 'GET /api/campagne/c1': () => campagnaDue({ azioni: { ...campagna().azioni, nuovaRichiesta: false } }) });
    render(Graduatoria);
    await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    expect(screen.queryByRole('button', { name: /Nuova richiesta/ })).toBeNull();
  });

  it('nessun pulsante o collegamento per stampare o esportare l\'elenco con i nomi (solo i criteri si stampano)', async () => {
    location.hash = '#/campagne/c1/graduatoria?corso=k2&richiesta=n4';
    prepara();
    render(Graduatoria);
    await screen.findByRole('table', { name: 'Richieste nuove di Delfino Verde' });
    const vietati = /esport|scarica|csv|xlsx|stampa (la |l')?(graduatoria|elenco)|elenco dei nomi/i;
    expect(screen.queryAllByRole('button', { name: vietati })).toHaveLength(0);
    expect(screen.queryAllByRole('link', { name: vietati })).toHaveLength(0);
    // l'unica stampa della barra è quella dei criteri; l'altra è la ricevuta di una domanda sola
    const stampe = [...screen.queryAllByRole('link', { name: /stampa/i }), ...screen.queryAllByRole('button', { name: /stampa/i })].map((e) => e.getAttribute('aria-label') ?? e.textContent);
    expect(stampe.sort()).toEqual(['Stampa i criteri']);
    expect(screen.getByRole('link', { name: 'Stampa i criteri' })).toHaveAttribute('href', '#/campagne/c1/criteri');
  });

  it('senza il permesso IMPOSTAZIONI «Proponi un turno…» non legge le impostazioni delle campagne', async () => {
    location.hash = '#/campagne/c1/graduatoria?corso=k2&richiesta=n4';
    prepara({ 'GET /api/campagne/c1/posti\\?corsoId=k2': () => [] });
    render(Graduatoria);
    await userEvent.click(await screen.findByRole('button', { name: 'Proponi un turno…' }));
    await screen.findByRole('dialog', { name: 'Proponi un turno' });
    expect(rete.chiamate.some((c) => /impostazioni/.test(c.url))).toBe(false);
  });

  it('«Nuova richiesta…» apre il foglio con il corso della graduatoria', async () => {
    prepara({ 'GET /api/campagne/c1/posti\\?corsoId=k2': () => [] });
    render(Graduatoria);
    await userEvent.click(await screen.findByRole('button', { name: /Nuova richiesta…/ }));
    const foglio = await screen.findByRole('dialog', { name: 'Nuova richiesta' });
    expect(within(foglio).getByRole('combobox', { name: 'Corso' })).toHaveValue('k2');
  });
});

describe('Graduatoria · telefono', () => {
  beforeEach(() => { schermo.larga = false; schermo.media = false; });

  it('le righe sono schede: posizione, nome, codice, stato e turni; la linea dei posti sta tra le schede', async () => {
    prepara();
    render(Graduatoria);
    const marco = await screen.findByRole('button', { name: `Apri la domanda ${codiceDi('n1')} di Marco Prova` });
    expect(screen.queryByRole('table')).toBeNull();
    expect(marco).toHaveTextContent('1ª');
    expect(marco).toHaveTextContent('Marco Prova');
    expect(marco).toHaveTextContent(codiceDi('n1'));
    expect(marco).toHaveTextContent('in graduatoria');
    expect(marco).toHaveTextContent('1lun 17:45');
    expect(screen.getByText('1 · Frequentava prima · 2')).toBeTruthy();
    const linea = screen.getByTestId('linea-posti');
    expect(linea).toHaveTextContent('Fin qui c\'è posto · 3 posti per i nuovi in Delfino Verde');
    expect(linea.previousElementSibling).toHaveTextContent('Tommaso Modello');
    expect(linea.nextElementSibling).toHaveTextContent('4 · Ordine di arrivo · 2');
    expect(linea.nextElementSibling!.nextElementSibling).toHaveTextContent('Alice Saggio');
  });

  it('la ricerca si apre dal pulsante-icona e «Nuova richiesta…» è un pulsante-icona', async () => {
    prepara();
    render(Graduatoria);
    await screen.findByRole('button', { name: `Apri la domanda ${codiceDi('n1')} di Marco Prova` });
    expect(screen.queryByRole('textbox', { name: 'Cerca un codice' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Cerca un codice' }));
    expect(screen.getByRole('textbox', { name: 'Cerca un codice' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nuova richiesta…' })).toBeTruthy();
  });

  it('toccando una scheda il pannello si apre in un foglio', async () => {
    location.hash = '#/campagne/c1/graduatoria?corso=k2&richiesta=n4';
    prepara();
    render(Graduatoria);
    const foglio = await screen.findByRole('dialog', { name: 'Alice Saggio' });
    expect(await within(foglio).findByTestId('codice-domanda')).toHaveTextContent('ISC27-H6DX5J');
  });
});
