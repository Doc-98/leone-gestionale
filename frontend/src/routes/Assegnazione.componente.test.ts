import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import { assegnazione, avviso, campagna, corso, entra, installaFetch, json, nuova, richiesta, turno } from '../prova/campagne';
import Assegnazione from './Assegnazione.svelte';

/**
 * La griglia di assegnazione (mockup 4A computer e tablet, 4C telefono) con un `fetch` finto: il backend nuovo non c'è ancora,
 * le rotte seguono il contratto della fase 3 (ADR 0026, 7b). Persone e corsi inventati.
 */
let rete: ReturnType<typeof installaFetch>;
let a: ReturnType<typeof assegnazione>;

const campagnaDue = () => campagna({ corsi: [corso('k1', 'Delfino Giallo', { nuove: 0 }), corso('k2', 'Delfino Verde')] });
const putBozza = (rid: string) => rete.chiamate.filter((c) => c.metodo === 'PUT' && c.url === `/api/campagne/richieste/${rid}/bozza`);

function prepara(rotte: Parameters<typeof installaFetch>[0] = {}) {
  rete = installaFetch({
    'GET /api/campagne/c1': () => campagnaDue(),
    'GET /api/campagne/c1/assegnazione\\?corso=k2': () => a,
    'GET /api/campagne/c1/assegnazione\\?corso=k1': () => assegnazione({ corsoId: 'k1', corso: 'Delfino Giallo', turni: [], richieste: [], riepilogo: { liberi: 0, turniConPosto: 0, turni: 0, bozze: 0, daInviare: 0, senzaPosto: 0 } }),
    'PUT /api/campagne/richieste/[a-z0-9]+/bozza': () => a,
    'DELETE /api/campagne/richieste/[a-z0-9]+/bozza': () => a,
    'PUT /api/campagne/c1/turni/l[0-9]/posti': () => a,
    ...rotte,
  });
}
const card = (nome: string) => screen.getByRole('region', { name: nome });
const richiestaRiga = (nome: RegExp | string) => screen.getByRole('button', { name: nome });
const pagina = async () => {
  render(Assegnazione);
  await screen.findByRole('region', { name: 'Richieste in ordine' });
};

beforeEach(() => {
  a = assegnazione();
  location.hash = '#/campagne/c1/assegnazione';
  entra('ISCRIZIONI', 'CAMPAGNE');
  schermo.larga = true;
  schermo.media = true;
});
afterEach(() => {
  cleanup();
  schermo.larga = false;
  schermo.media = false;
  schermo.stretta = false;
  vi.unstubAllGlobals();
  sessione.utente = null;
});

describe('Assegnazione · pagina', () => {
  it('il corso di partenza è il primo con richieste nuove; titolo, riga di riepilogo, richieste in due sezioni, turni come card', async () => {
    prepara();
    await pagina();
    expect(screen.getByRole('heading', { name: 'Assegnazione' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Corso' })).toHaveValue('k2');
    expect(rete.chiamate.some((c) => c.url === '/api/campagne/c1/assegnazione?corso=k2')).toBe(true);
    expect(screen.getByText('10 posti liberi in 4 turni · 3 bozze · 3 richieste senza posto')).toBeTruthy();
    expect(screen.getByText('Riconferme senza turno · 2')).toBeTruthy();
    expect(screen.getByText('Graduatoria · 6')).toBeTruthy();
    for (const t of ['lun 17:00–17:45', 'lun 17:45–18:30', 'mar 17:00–17:45', 'mer 16:15–17:00', 'gio 17:45–18:30']) expect(card(t)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Torna alla campagna' })).toHaveAttribute('href', '#/campagne/c1');
  });

  it('ogni turno dice posti liberi, di quanti e quanti continuano; il pieno ha i posti tenuti a parole', async () => {
    prepara();
    await pagina();
    const lun = within(card('lun 17:00–17:45'));
    expect(lun.getByText('1 libero')).toBeTruthy();
    expect(lun.getByText('di 8 · 5 continuano')).toBeTruthy();
    const mar = within(card('mar 17:00–17:45'));
    expect(mar.getByText('pieno')).toBeTruthy();
    expect(mar.getByText('6 per la campagna, 2 tenuti per i passaggi')).toBeTruthy();
    // gli occupanti: lettera e nome; la bozza ha «Rimuovi»
    expect(within(card('lun 17:45–18:30')).getByText('Chiara Demo · 6ª')).toBeTruthy();
    expect(within(card('lun 17:45–18:30')).getByRole('button', { name: 'Rimuovi Chiara Demo da lun 17:45–18:30' })).toBeTruthy();
    expect(within(card('mer 16:15–17:00')).getByText('Sofia Fittizia · riconf.')).toBeTruthy();
    expect(within(card('lun 17:00–17:45')).queryByRole('button', { name: /^Rimuovi/ })).toBeNull();
    // i posti presi da altre campagne si dicono solo dove ci sono
    expect(within(card('gio 17:45–18:30')).getByText('1 da altre campagne')).toBeTruthy();
    expect(within(card('lun 17:00–17:45')).queryByText(/da altre campagne/)).toBeNull();
    expect(screen.getByLabelText('Legenda della barra dei posti').textContent).toContain('da altre campagne');
  });

  it('tablet (834): richieste a lato e turni su due colonne; computer: tre', async () => {
    prepara();
    schermo.larga = false;
    schermo.media = true;
    await pagina();
    expect(document.querySelector('.corpo')).toHaveAttribute('data-colonne', '2');
    expect(screen.getByRole('region', { name: 'Richieste in ordine' })).toBeTruthy();
    expect(card('lun 17:00–17:45')).toBeTruthy();
    cleanup();
    schermo.larga = true;
    await pagina();
    expect(document.querySelector('.corpo')).toHaveAttribute('data-colonne', '3');
  });

  it('nessun pulsante o link di stampa o esportazione', async () => {
    prepara();
    await pagina();
    expect(screen.queryByRole('button', { name: /stamp|esport|scarica|csv|pdf/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /stamp|esport|scarica|csv|pdf/i })).toBeNull();
  });
});

describe('Assegnazione · scegliere una richiesta', () => {
  it('i turni scelti si accendono con «1ª scelta» e «2ª scelta» e mettono la richiesta nell\'indirizzo', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    expect(location.hash).toBe('#/campagne/c1/assegnazione?corso=k2&richiesta=n1');
    expect(richiestaRiga(/^Marco Prova/)).toHaveAttribute('aria-pressed', 'true');
    expect(within(card('lun 17:00–17:45')).getByText('1ª scelta')).toBeTruthy();
    expect(within(card('mar 17:00–17:45')).getByText('2ª scelta')).toBeTruthy();
    expect(within(card('lun 17:45–18:30')).queryByText(/scelta/)).toBeNull();
    // ritoccare la richiesta la lascia
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    expect(screen.queryByText('1ª scelta')).toBeNull();
    expect(location.hash).toBe('#/campagne/c1/assegnazione?corso=k2');
  });

  it('senza una richiesta scelta nessun «Assegna»; con una, «Assegna» su ogni turno con il nome intero nell\'etichetta', async () => {
    prepara();
    await pagina();
    expect(screen.queryByRole('button', { name: /^Assegna / })).toBeNull();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    expect(screen.getByRole('button', { name: 'Assegna Marco Prova a lun 17:00–17:45' }).textContent).toBe('Assegna');
    expect(within(card('gio 17:45–18:30')).getByRole('button', { name: 'Assegna Marco Prova a gio 17:45–18:30' })).toBeTruthy();
  });

  it('frecce su e giù spostano il fuoco tra le richieste; Invio sceglie', async () => {
    prepara();
    await pagina();
    richiestaRiga(/^Sofia Fittizia/).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(richiestaRiga(/^Ada Esempio/)).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(richiestaRiga(/^Emma Esempio/)).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    expect(richiestaRiga(/^Marco Prova/)).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(richiestaRiga(/^Marco Prova/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('la pillola e gli avvisi del server stanno sotto la richiesta; quelli sui fratelli solo con l\'opzione accesa', async () => {
    prepara();
    await pagina();
    expect(within(richiestaRiga(/^Tommaso Modello/)).getByText('bozza')).toBeTruthy();
    expect(within(richiestaRiga(/^Chiara Demo/)).getByText('bozza 1 di 2')).toBeTruthy();
    expect(within(richiestaRiga(/^Emma Esempio/)).getByText('proposta')).toBeTruthy();
    expect(within(richiestaRiga(/^Ada Esempio/)).getByText('accettata')).toBeTruthy();
    expect(within(richiestaRiga(/^Sofia Fittizia/)).getByText('bozza')).toBeTruthy();
    expect(screen.getByText('Livello: 5 anni, Delfino Verde è 6–12.')).toBeTruthy();
    expect(screen.getByText('Scavalca Pietro Bozza (5ª), che aveva chiesto lun 17:45.')).toBeTruthy();
    expect(screen.getByText('Fratelli in orari diversi: Lia Modello è in Stella Marina mer 17:00.')).toBeTruthy();
    cleanup();
    a = assegnazione({ fratelliStessoTurno: false });
    await pagina();
    expect(screen.queryByText(/Fratelli in orari diversi/)).toBeNull();
    expect(screen.getByText('Livello: 5 anni, Delfino Verde è 6–12.')).toBeTruthy();
  });

  it('gli avvisi di un turno compaiono sulla card prima di assegnare: turno non scelto e pieno', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    expect(within(card('lun 17:45–18:30')).getByText('La famiglia non ha scelto lun 17:45.')).toBeTruthy();
    expect(within(card('mar 17:00–17:45')).getByText('mar 17:00 è pieno: serve il soprannumero.')).toBeTruthy();
    expect(within(card('lun 17:00–17:45')).queryByText(/^La famiglia/)).toBeNull();
  });

  it('«Apri la domanda» apre il pannello della richiesta', async () => {
    prepara({ 'GET /api/campagne/richieste/n1': () => nuova('n1', 'Marco', 'Prova') });
    await pagina();
    await userEvent.click(screen.getByRole('button', { name: 'Apri la domanda di Marco Prova' }));
    expect(await screen.findByText('ISC27-H6DX5J')).toBeTruthy();
  });
});

describe('Assegnazione · assegnare', () => {
  it('«Assegna» manda la bozza con il turno e scrive il messaggio nella card, con il fuoco sulla card', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    await userEvent.click(screen.getByRole('button', { name: 'Assegna Marco Prova a lun 17:00–17:45' }));
    await waitFor(() => expect(putBozza('n1')).toHaveLength(1));
    expect(putBozza('n1')[0].corpo).toEqual({ turni: ['l1'] });
    expect(await within(card('lun 17:00–17:45')).findByText('Marco Prova: bozza in lun 17:00.')).toBeTruthy();
    expect(card('lun 17:00–17:45')).toHaveFocus();
  });

  it('usa l\'assegnazione che risponde il server, senza conti del client', async () => {
    const dopo = assegnazione({ riepilogo: { liberi: 3, turniConPosto: 2, turni: 5, bozze: 9, daInviare: 0, senzaPosto: 1 } });
    prepara({ 'PUT /api/campagne/richieste/n1/bozza': () => dopo });
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    await userEvent.click(screen.getByRole('button', { name: 'Assegna Marco Prova a lun 17:00–17:45' }));
    expect(await screen.findByText('3 posti liberi in 2 turni · 9 bozze · 1 richiesta senza posto')).toBeTruthy();
  });

  it('con una volta il nuovo turno sostituisce quello della bozza', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Tommaso Modello/));
    await userEvent.click(screen.getByRole('button', { name: 'Assegna Tommaso Modello a lun 17:00–17:45' }));
    await waitFor(() => expect(putBozza('n3')).toHaveLength(1));
    expect(putBozza('n3')[0].corpo).toEqual({ turni: ['l1'] });
  });

  it('con due volte il turno si aggiunge in fondo; con due turni già presi l\'errore dice di rimuoverne uno e non parte niente', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Chiara Demo/));
    await userEvent.click(screen.getByRole('button', { name: 'Assegna Chiara Demo a gio 17:45–18:30' }));
    await waitFor(() => expect(putBozza('n6')).toHaveLength(1));
    expect(putBozza('n6')[0].corpo).toEqual({ turni: ['l2', 'l5'] });
    cleanup();
    location.hash = '#/campagne/c1/assegnazione';
    a = assegnazione();
    a.richieste = a.richieste.map((r) => (r.richiestaId === 'n6' ? { ...r, proposta: { id: 'pr-n6', stato: 'BOZZA' as const, turni: ['l2', 'l5'], scadeIl: null }, bozzaCompleta: true } : r));
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Chiara Demo/));
    await userEvent.click(screen.getByRole('button', { name: 'Assegna Chiara Demo a mer 16:15–17:00' }));
    expect(await within(card('mer 16:15–17:00')).findByText(/rimuovine uno prima/)).toBeTruthy();
    expect(putBozza('n6')).toHaveLength(0);
  });

  it('un turno pieno chiede il soprannumero a due tocchi e manda `soprannumero: true`', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    const pieno = within(card('mar 17:00–17:45')).getByRole('button', { name: 'Assegna Marco Prova a mar 17:00–17:45 in soprannumero' });
    expect(pieno.textContent?.trim()).toBe('Assegna');
    await userEvent.click(pieno);
    expect(putBozza('n1')).toHaveLength(0);
    expect(pieno.textContent).toContain('Assegna in soprannumero?');
    await userEvent.click(pieno);
    await waitFor(() => expect(putBozza('n1')).toHaveLength(1));
    expect(putBozza('n1')[0].corpo).toEqual({ turni: ['l3'], soprannumero: true });
  });

  it('un 409 TURNO_PIENO del server riporta «Assegna» allo stesso stato, a due tocchi', async () => {
    let n = 0;
    prepara({
      'PUT /api/campagne/richieste/n1/bozza': () => (++n === 1
        ? json(409, { detail: 'Non si può assegnare: lun 17:00 è appena diventato pieno.\nCosa fare: assegna in soprannumero o scegli un altro turno.', codice: 'TURNO_PIENO', lezioneId: 'l1' })
        : a),
    });
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    await userEvent.click(screen.getByRole('button', { name: 'Assegna Marco Prova a lun 17:00–17:45' }));
    expect(await within(card('lun 17:00–17:45')).findByText(/appena diventato pieno/)).toBeTruthy();
    const ora = await within(card('lun 17:00–17:45')).findByRole('button', { name: 'Assegna Marco Prova a lun 17:00–17:45 in soprannumero' });
    await userEvent.click(ora);
    await userEvent.click(ora);
    await waitFor(() => expect(putBozza('n1')).toHaveLength(2));
    expect(putBozza('n1')[1].corpo).toEqual({ turni: ['l1'], soprannumero: true });
  });

  it('un altro errore del server si legge nella card e non cambia niente', async () => {
    prepara({ 'PUT /api/campagne/richieste/n1/bozza': () => json(409, { detail: 'Non si può assegnare: il turno è escluso.\nCosa fare: scegli un altro turno.', codice: 'TURNO_ESCLUSO' }) });
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    await userEvent.click(screen.getByRole('button', { name: 'Assegna Marco Prova a lun 17:00–17:45' }));
    expect(await within(card('lun 17:00–17:45')).findByText(/il turno è escluso/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /in soprannumero$/ })).toBeTruthy();
  });

  it('Canc rimuove la bozza della richiesta su cui si è, con il fuoco di nuovo sulla richiesta', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Tommaso Modello/));
    await userEvent.keyboard('{Delete}');
    await waitFor(() => expect(rete.chiamate.filter((c) => c.metodo === 'DELETE' && c.url === '/api/campagne/richieste/n3/bozza')).toHaveLength(1));
    expect(await within(screen.getByRole('region', { name: 'Richieste in ordine' })).findByText('Bozza di Tommaso Modello rimossa.')).toBeTruthy();
    expect(richiestaRiga(/^Tommaso Modello/)).toHaveFocus();
  });

  it('Canc su una richiesta senza bozza non fa niente', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    await userEvent.keyboard('{Delete}');
    expect(rete.chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
  });

  it('«Rimuovi» sull\'ultimo turno di una richiesta nuova rimuove la bozza; una riconferma resta con la bozza vuota', async () => {
    prepara();
    await pagina();
    await userEvent.click(screen.getByRole('button', { name: 'Rimuovi Chiara Demo da lun 17:45–18:30' }));
    await waitFor(() => expect(rete.chiamate.filter((c) => c.metodo === 'DELETE' && c.url === '/api/campagne/richieste/n6/bozza')).toHaveLength(1));
    await userEvent.click(screen.getByRole('button', { name: 'Rimuovi Sofia Fittizia da mer 16:15–17:00' }));
    await waitFor(() => expect(putBozza('r1')).toHaveLength(1));
    // una riconferma può restare senza turni: «posto nel livello»
    expect(putBozza('r1')[0].corpo).toEqual({ turni: [] });
  });
});

describe('Assegnazione · tastiera e stati', () => {
  it('una sola riga nel giro di Tab: da lì Tab porta ai turni, non alle altre richieste', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    const nelGiro = screen.getAllByRole('button').filter((b) => b.hasAttribute('data-richiesta') && b.tabIndex === 0);
    expect(nelGiro).toHaveLength(1);
    expect(nelGiro[0]).toBe(richiestaRiga(/^Marco Prova/));
    // dalla riga, avanti: il pulsante «Apri la domanda» di quella riga, poi il primo turno acceso (nessun'altra richiesta)
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Apri la domanda di Marco Prova' })).toHaveFocus();
    await userEvent.tab();
    expect(document.activeElement?.closest('[data-card]')?.getAttribute('data-card')).toMatch(/^turno:/);
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    expect(richiestaRiga(/^Marco Prova/)).toHaveFocus();
  });

  it('le frecce spostano il fuoco e la riga che lo ha entra nel giro di Tab', async () => {
    prepara();
    await pagina();
    richiestaRiga(/^Sofia Fittizia/).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(richiestaRiga(/^Ada Esempio/)).toHaveAttribute('tabindex', '0');
    expect(richiestaRiga(/^Sofia Fittizia/)).toHaveAttribute('tabindex', '-1');
  });

  it('Canc con il fuoco fuori dalle righe (su un turno) non fa niente; sulla riga rimuove quella riga, non la scelta', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    card('lun 17:00–17:45').focus();
    await userEvent.keyboard('{Delete}');
    richiestaRiga(/^Tommaso Modello/).focus();
    await userEvent.keyboard('{Delete}');
    await waitFor(() => expect(rete.chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(1));
    expect(rete.chiamate.find((c) => c.metodo === 'DELETE')!.url).toBe('/api/campagne/richieste/n3/bozza');
  });

  it('il cestino sulla riga chiede «Rimuovi?» a due tocchi', async () => {
    prepara();
    await pagina();
    const cestino = screen.getByRole('button', { name: 'Rimuovi la bozza di Tommaso Modello' });
    await userEvent.click(cestino);
    expect(rete.chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
    expect(cestino.textContent).toContain('Rimuovi?');
    await userEvent.click(cestino);
    await waitFor(() => expect(rete.chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(1));
  });

  it('durante la scrittura «Assegna» è spento e dice «Assegno…»', async () => {
    let finisci: () => void = () => {};
    prepara({ 'PUT /api/campagne/richieste/n1/bozza': () => new Promise<void>((r) => (finisci = r)).then(() => a) as any });
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    await userEvent.click(screen.getByRole('button', { name: 'Assegna Marco Prova a lun 17:00–17:45' }));
    expect(screen.getAllByText('Assegno…').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Assegno…')[0].closest('button')).toBeDisabled();
    finisci();
    await waitFor(() => expect(screen.queryByText('Assegno…')).toBeNull());
  });

  it('una riconferma accettata su un turno pieno non chiede il soprannumero due volte: «Assegna» è un pulsante semplice', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Ada Esempio/));
    const b = within(card('mar 17:00–17:45')).getByRole('button', { name: 'Assegna Ada Esempio a mar 17:00–17:45' });
    expect(b.textContent?.trim()).toBe('Assegna');
    expect(b.className).not.toContain('conf');
  });
});

describe('Assegnazione · Home, Fine, Esc e tablet', () => {
  it('Home e Fine vanno alla prima e all\'ultima richiesta', async () => {
    prepara();
    await pagina();
    richiestaRiga(/^Ada Esempio/).focus();
    await userEvent.keyboard('{End}');
    expect(richiestaRiga(/^Chiara Demo/)).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(richiestaRiga(/^Sofia Fittizia/)).toHaveFocus();
  });

  it('Esc toglie la scelta', async () => {
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    expect(location.hash).toContain('richiesta=n1');
    await userEvent.keyboard('{Escape}');
    expect(location.hash).toBe('#/campagne/c1/assegnazione?corso=k2');
    expect(richiestaRiga(/^Marco Prova/)).toHaveAttribute('aria-pressed', 'false');
  });

  it('il selettore ha l\'etichetta «Corso»; sul tablet accanto c\'è «N liberi · N bozze» e non la riga lunga', async () => {
    prepara();
    schermo.larga = false;
    await pagina();
    expect(screen.getByText('Corso')).toBeTruthy();
    expect(screen.getByText('10 liberi · 3 bozze')).toBeTruthy();
    expect(screen.queryByText(/posti liberi in 4 turni/)).toBeNull();
  });
});

describe('Assegnazione · riconferma accettata senza turno', () => {
  it('«Assegna» apre la risposta in modalità iscrizione con il turno già segnato', async () => {
    const iscrizione = { dal: '2027-09-14', al: '2028-06-10', volte: 1, turni: [turno({ lezioneId: 'l1', giornoSettimana: 1, inizio: '17:00:00', fine: '17:45:00' }), turno({ lezioneId: 'l4', giornoSettimana: 3, inizio: '16:15:00', fine: '17:00:00' })],
      abbonamento: { offerte: [], proposta: null } };
    prepara({
      'GET /api/campagne/richieste/r2': () => richiesta('r2', 'Ada', 'Esempio', { stato: 'ACCETTATA', tipo: 'RICONFERMA', proposta: null, turno: null }),
      'GET /api/campagne/richieste/r2/iscrizione.*': () => iscrizione,
    });
    await pagina();
    await userEvent.click(richiestaRiga(/^Ada Esempio/));
    await userEvent.click(screen.getByRole('button', { name: 'Assegna Ada Esempio a lun 17:00–17:45' }));
    expect(await screen.findByRole('button', { name: /lunedì 17:00/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /mercoledì 16:15/ })).toHaveAttribute('aria-pressed', 'false');
    // per una riconferma già accettata il pulsante del foglio è «Iscrivi», come dalle Riconferme
    expect(screen.getAllByRole('button', { name: /^Iscrivi/ })).toHaveLength(2); // il segmento e il pulsante
    expect(putBozza('r2')).toHaveLength(0);
  });
});

describe('Assegnazione · posti per i nuovi', () => {
  it('la matita c\'è solo con `postiModificabili`', async () => {
    prepara();
    await pagina();
    expect(screen.getAllByRole('button', { name: /^Cambia i posti per i nuovi di / })).toHaveLength(5);
    cleanup();
    a = assegnazione({ postiModificabili: false });
    await pagina();
    expect(screen.queryByRole('button', { name: /^Cambia i posti per i nuovi di / })).toBeNull();
  });

  it('il foglio dice quanti restano tenuti mentre si scrive e salva il numero', async () => {
    prepara();
    await pagina();
    await userEvent.click(screen.getByRole('button', { name: 'Cambia i posti per i nuovi di lun 17:00–17:45' }));
    const campo = await screen.findByLabelText('Posti per i nuovi in lun 17:00–17:45');
    expect(screen.getByText('Vuoto: tornano i posti del turno (8).')).toBeTruthy();
    const foglio = within(screen.getByRole('dialog'));
    await userEvent.type(campo, '6');
    expect(foglio.getByText('6 per la campagna, 2 tenuti per i passaggi')).toBeTruthy();
    await userEvent.clear(campo);
    await userEvent.type(campo, '9');
    expect(foglio.getByText('Al massimo 8: sono i posti del turno.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salva' })).toBeDisabled();
    await userEvent.clear(campo);
    await userEvent.type(campo, '6');
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(rete.chiamate.filter((c) => c.metodo === 'PUT' && c.url === '/api/campagne/c1/turni/l1/posti')).toHaveLength(1));
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/c1/turni/l1/posti')!.corpo).toEqual({ posti: 6 });
  });

  it('vuoto torna ai posti del turno: `posti: null`', async () => {
    prepara();
    await pagina();
    await userEvent.click(screen.getByRole('button', { name: 'Cambia i posti per i nuovi di mar 17:00–17:45' }));
    expect(await screen.findByLabelText('Posti per i nuovi in mar 17:00–17:45')).toHaveValue('6');
    await userEvent.clear(screen.getByLabelText('Posti per i nuovi in mar 17:00–17:45'));
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/c1/turni/l3/posti')).toBe(true));
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/c1/turni/l3/posti')!.corpo).toEqual({ posti: null });
  });

  it('POSTI_SOTTO_OCCUPATI: «Salva comunque?» a due tocchi manda `confermaOltre`', async () => {
    let n = 0;
    prepara({
      'PUT /api/campagne/c1/turni/l1/posti': () => (++n === 1
        ? json(409, { detail: 'Sono già occupati 7 posti: portarli a 5 metterebbe in soprannumero chi c\'è già.\nConferma per portarli lo stesso a 5: nessuno perde il posto. Oppure lascia i posti come sono.', codice: 'POSTI_SOTTO_OCCUPATI', occupati: 7 })
        : a),
    });
    await pagina();
    await userEvent.click(screen.getByRole('button', { name: 'Cambia i posti per i nuovi di lun 17:00–17:45' }));
    await userEvent.type(await screen.findByLabelText('Posti per i nuovi in lun 17:00–17:45'), '5');
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText(/Sono già occupati 7 posti/)).toBeTruthy();
    const comunque = screen.getByRole('button', { name: 'Salva comunque' });
    await userEvent.click(comunque);
    expect(rete.chiamate.filter((c) => c.url === '/api/campagne/c1/turni/l1/posti')).toHaveLength(1);
    await userEvent.click(comunque);
    await waitFor(() => expect(rete.chiamate.filter((c) => c.url === '/api/campagne/c1/turni/l1/posti')).toHaveLength(2));
    expect(rete.chiamate.filter((c) => c.url === '/api/campagne/c1/turni/l1/posti')[1].corpo).toEqual({ posti: 5, confermaOltre: true });
  });
});

describe('Assegnazione · invio', () => {
  it('«Invia N proposte…» con le richieste inviabili; miste: nessun testo e `oggetto`/`testo` null', async () => {
    prepara({ 'POST /api/campagne/c1/proposte/invio': () => ({ inviate: 2, aVoce: 0, nonInviate: 0, daChiamare: [] }) });
    await pagina();
    await userEvent.click(screen.getByRole('button', { name: 'Invia 2 proposte…' }));
    expect(await screen.findByText('Ognuna con il testo di partenza del suo tipo: riconferma o proposta.')).toBeTruthy();
    expect(screen.queryByLabelText("Testo dell'email")).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Invia 2 email' }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/c1/proposte/invio')).toBe(true));
    const corpo = rete.chiamate.find((c) => c.url === '/api/campagne/c1/proposte/invio')!.corpo;
    expect(corpo).toMatchObject({ richieste: ['r1', 'n3'], modo: 'EMAIL', oggetto: null, testo: null, scadeIl: null });
    expect(await screen.findByText('2 proposte registrate. 2 email inviate.')).toBeTruthy();
  });

  it('l\'esito dice cosa è successo: email non partita per la posta e chi va chiamato (con il nome del bambino), nella card delle richieste', async () => {
    prepara({ 'POST /api/campagne/c1/proposte/invio': () => ({ inviate: 0, aVoce: 0, nonInviate: 1, daChiamare: [{ richiestaId: 'n3', nome: 'Giulia Bassi' }] }) });
    await pagina();
    await userEvent.click(screen.getByRole('button', { name: 'Invia 2 proposte…' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Invia 2 email' }));
    await screen.findByText('2 proposte registrate.');
    await screen.findByText(/Email non partita:/);
    const m = screen.getByText(/Email non partita:/);
    await screen.findByText(/Giulia Bassi \(per Tommaso Modello\)\./);
    expect(m.closest('[data-card="richieste"]')).not.toBeNull();
  });

  it('una sola riconferma o proposta senza il testo delle impostazioni: nessun campo, parte il testo di partenza (null)', async () => {
    a.richieste = a.richieste.map((r) => (r.richiestaId === 'r1' ? { ...r, assegnabile: false } : r));
    prepara({ 'POST /api/campagne/c1/proposte/invio': () => ({ inviate: 1, aVoce: 0, nonInviate: 0, daChiamare: [] }) });
    await pagina();
    await userEvent.click(screen.getByRole('button', { name: 'Invia 1 proposta…' }));
    expect(await screen.findByText('Parte il testo di partenza delle proposte, quello delle Impostazioni.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Invia 1 email' }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/c1/proposte/invio')).toBe(true));
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/c1/proposte/invio')!.corpo).toMatchObject({ oggetto: null, testo: null });
  });

  it('tutte nuove: il testo «proposta» delle impostazioni, modificabile', async () => {
    entra('ISCRIZIONI', 'CAMPAGNE', 'IMPOSTAZIONI');
    a.richieste = a.richieste.map((r) => (r.richiestaId === 'r1' ? { ...r, assegnabile: false } : r));
    prepara({
      'GET /api/impostazioni/campagne': () => ({ testi: { riconferma: { oggetto: 'Riconferma', testo: 'Ciao {nome}, riconferma.' }, proposta: { oggetto: 'Un posto per {nome}', testo: 'Ciao {nome}, ecco il turno.' }, scorrimento: { oggetto: 's', testo: 's' }, scadenza: { oggetto: 'x', testo: 'x' } } }),
      'POST /api/campagne/c1/proposte/invio': () => ({ inviate: 1, aVoce: 0, nonInviate: 0, daChiamare: [] }),
    });
    await pagina();
    await userEvent.click(screen.getByRole('button', { name: 'Invia 1 proposta…' }));
    expect(await screen.findByLabelText("Oggetto dell'email")).toHaveValue('Un posto per {nome}');
    await userEvent.click(screen.getByRole('button', { name: 'Invia 1 email' }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/c1/proposte/invio')).toBe(true));
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/c1/proposte/invio')!.corpo).toMatchObject({ richieste: ['n3'], oggetto: 'Un posto per {nome}', testo: 'Ciao {nome}, ecco il turno.' });
  });

  it('senza bozze complete non c\'è «Invia»', async () => {
    a.richieste = a.richieste.map((r) => ({ ...r, bozzaCompleta: false }));
    prepara();
    await pagina();
    expect(screen.queryByRole('button', { name: /^Invia / })).toBeNull();
  });
});

describe('Assegnazione · sola lettura', () => {
  it('senza `modificabile` nessun «Assegna», nessun «Invia», nessun «Rimuovi»; la matita resta se `postiModificabili`', async () => {
    a = assegnazione({ modificabile: false });
    a.richieste = a.richieste.map((r) => ({ ...r, assegnabile: false, daIscrivere: false }));
    prepara();
    await pagina();
    await userEvent.click(richiestaRiga(/^Marco Prova/));
    expect(screen.queryByRole('button', { name: /^Assegna / })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Invia / })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Rimuovi / })).toBeNull();
    // i turni accesi si vedono lo stesso
    expect(within(card('lun 17:00–17:45')).getByText('1ª scelta')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Cambia i posti per i nuovi di / }).length).toBeGreaterThan(0);
  });
});

describe('Assegnazione · telefono (un turno alla volta)', () => {
  beforeEach(() => {
    schermo.larga = false;
    schermo.media = false;
  });
  const telefono = async () => {
    render(Assegnazione);
    await screen.findByTestId('riquadri');
  };

  it('riquadri e una scheda per ogni turno con posti, i pieni chiusi in fondo; niente elenco delle richieste a lato', async () => {
    prepara();
    await telefono();
    expect(screen.queryByRole('region', { name: 'Richieste in ordine' })).toBeNull();
    const riquadri = within(screen.getByTestId('riquadri'));
    expect(riquadri.getByText('10')).toBeTruthy();
    expect(riquadri.getByText('in 4 turni')).toBeTruthy();
    expect(riquadri.getByRole('button', { name: /^Bozze: 3/ })).toBeEnabled();
    expect(riquadri.getByText('Senza posto').closest('.tile')?.textContent).toContain('3');
    for (const t of ['lun 17:00–17:45', 'lun 17:45–18:30', 'mer 16:15–17:00', 'gio 17:45–18:30']) expect(card(t)).toBeTruthy();
    // il turno pieno è una riga chiusa
    expect(screen.queryByRole('region', { name: 'mar 17:00–17:45' })).toBeNull();
    expect(screen.getByRole('button', { name: /^mar 17:00–17:45, pieno/ })).toHaveAttribute('aria-expanded', 'false');
  });

  it('«Tocca a» con i primi due, il numero della scelta, gli avvisi e «e altri N»', async () => {
    prepara();
    await telefono();
    const lun = within(card('lun 17:00–17:45'));
    expect(lun.getByText('Tocca a')).toBeTruthy();
    expect(lun.getByText('Ada Esempio')).toBeTruthy();
    expect(lun.getByText('Marco Prova')).toBeTruthy();
    expect(lun.getAllByText(/^1ª scelta/).length).toBe(2);
    expect(lun.getByText('e un altro che lo aveva scelto')).toBeTruthy();
    const diciassette = within(card('lun 17:45–18:30'));
    expect(diciassette.getByText('Pietro Bozza')).toBeTruthy();
    expect(diciassette.getByText('Livello: 5 anni, Delfino Verde è 6–12.')).toBeTruthy();
  });

  it('«Assegna» accanto al nome fa la coppia in un tocco e il messaggio resta nella scheda', async () => {
    prepara();
    await telefono();
    await userEvent.click(screen.getByRole('button', { name: 'Assegna Marco Prova a lun 17:00–17:45' }));
    await waitFor(() => expect(putBozza('n1')).toHaveLength(1));
    expect(putBozza('n1')[0].corpo).toEqual({ turni: ['l1'] });
    expect(await within(card('lun 17:00–17:45')).findByText('Marco Prova: bozza in lun 17:00.')).toBeTruthy();
  });

  it('un turno pieno si apre e «Assegna» chiede il soprannumero a due tocchi', async () => {
    prepara();
    await telefono();
    await userEvent.click(screen.getByRole('button', { name: /^mar 17:00–17:45, pieno/ }));
    const b = await screen.findByRole('button', { name: 'Assegna Marco Prova a mar 17:00–17:45 in soprannumero' });
    await userEvent.click(b);
    await userEvent.click(b);
    await waitFor(() => expect(putBozza('n1')).toHaveLength(1));
    expect(putBozza('n1')[0].corpo).toMatchObject({ soprannumero: true });
  });

  it('il riquadro «Bozze» è spento senza bozze e apre il foglio con le bozze e «Rimuovi»', async () => {
    prepara();
    await telefono();
    await userEvent.click(screen.getByRole('button', { name: /^Bozze: 3/ }));
    const foglio = await screen.findByRole('dialog', { name: 'Bozze' });
    expect(within(foglio).getByText('Tommaso Modello')).toBeTruthy();
    expect(within(foglio).getByText('Chiara Demo')).toBeTruthy();
    await userEvent.click(within(foglio).getByRole('button', { name: 'Rimuovi la bozza di Tommaso Modello' }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.metodo === 'DELETE' && c.url === '/api/campagne/richieste/n3/bozza')).toBe(true));
  });

  it('la matita dei posti è anche sul telefono, solo con `postiModificabili`', async () => {
    a = assegnazione({ postiModificabili: false });
    prepara();
    await telefono();
    expect(screen.queryByRole('button', { name: /^Cambia i posti per i nuovi di / })).toBeNull();
  });

  it('senza `modificabile` le schede non hanno «Tocca a»', async () => {
    a = assegnazione({ modificabile: false });
    prepara();
    await telefono();
    expect(screen.queryByText('Tocca a')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Assegna / })).toBeNull();
  });
});

describe('Assegnazione · altri corsi', () => {
  it('cambiare corso ricarica la griglia di quel corso', async () => {
    prepara();
    await pagina();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Corso' }), 'k1');
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/c1/assegnazione?corso=k1')).toBe(true));
    expect(location.hash).toBe('#/campagne/c1/assegnazione?corso=k1');
  });

  it('un errore di caricamento si legge in cima', async () => {
    prepara({ 'GET /api/campagne/c1/assegnazione\\?corso=k2': () => json(403, { detail: 'Non hai i permessi per questa operazione.' }) });
    render(Assegnazione);
    expect(await screen.findByText('Non hai i permessi per questa operazione.')).toBeTruthy();
    expect(screen.getByText('Assegnazione non disponibile.')).toBeTruthy();
  });
});


describe('Assegnazione · barra dei posti e avvisi sui fratelli', () => {
  it('un turno pieno mostra gli stessi segmenti pieni degli altri: continuano, proposte, bozze e soprannumero', async () => {
    prepara();
    await pagina();
    const barra = document.querySelector('[data-card="turno:l3"] [data-testid="barra-posti"]')!;
    expect(barra.querySelectorAll('i.c').length).toBeGreaterThan(0);
    expect(barra.querySelectorAll('i.r').length).toBeGreaterThan(0);
    expect(barra.querySelectorAll('i:not(.c, .r, .b, .a, .x, .o)')).toHaveLength(0);
  });

  it('l\'avviso sui fratelli sta una volta nella riga della richiesta; nelle card solo un segno breve', async () => {
    a.richieste = a.richieste.map((r) => (r.richiestaId === 'n3' ? { ...r, avvisiPerTurno: { l1: [avviso('FRATELLI_ORARI', 'Fratelli in orari diversi: Lia Modello è in Stella Marina mer 17:00.', { lezioneId: 'l1' })], l2: [avviso('FRATELLI_ORARI', 'Fratelli in orari diversi: Lia Modello è in Stella Marina mer 17:00.', { lezioneId: 'l2' })] } } : r));
    prepara();
    await pagina();
    await userEvent.click(screen.getByRole('button', { name: /^Tommaso Modello, 3ª/ }));
    expect(screen.getAllByText(/Fratelli in orari diversi/)).toHaveLength(1);
    expect(document.querySelector('[data-card="richieste"]')).toHaveTextContent('Fratelli in orari diversi');
    expect(screen.queryByText('Orario diverso dal fratello')).toBeNull();
    // i turni senza l'avviso (l3, l4, l5) sono quelli compatibili
    expect(screen.getAllByText('Stesso orario del fratello')).toHaveLength(3);
    expect(document.querySelector('[data-card="turno:l1"]')).not.toHaveTextContent('Stesso orario del fratello');
  });
});
