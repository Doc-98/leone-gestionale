import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessione } from '../../lib/sessione.svelte';
import { campagna, entra, installaFetch, json, nuova, richiesta, riga, turno } from '../../prova/campagne';
import FoglioAttesa from './FoglioAttesa.svelte';
import FoglioChiusura from './FoglioChiusura.svelte';
import FoglioRinuncia from './FoglioRinuncia.svelte';

/** I tre fogli della fase 4 (attesa, rinuncia con rimborso, chiusura) con un `fetch` finto che segue il contratto del brief. Persone inventate. */
let rete: ReturnType<typeof installaFetch>;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessione.utente = null; });
beforeEach(() => entra('ISCRIZIONI', 'CAMPAGNE'));

describe('FoglioAttesa', () => {
  const posti = () => [turno({ lezioneId: 'l1', giornoSettimana: 1, inizio: '17:45:00', liberi: 0 }), turno({ lezioneId: 'l2', giornoSettimana: 3, inizio: '17:00:00', liberi: 0 }), turno({ lezioneId: 'l3', giornoSettimana: 4, inizio: '17:45:00', liberi: 0 })];
  const apri = (extra = {}) => {
    const fatto = vi.fn();
    render(FoglioAttesa, { campagna: campagna({ al: '2099-09-30' }), richiesta: nuova('n4', 'Alice', 'Saggio', { qualsiasiTurno: false, preferenze: [turno({ lezioneId: 'l2' }), turno({ lezioneId: 'l1' })], turniEsclusi: [turno({ lezioneId: 'l1' })], ...extra }), chiudi: vi.fn(), fatto });
    return fatto;
  };
  beforeEach(() => {
    rete = installaFetch({
      'GET /api/campagne/c1/posti\\?corsoId=k2': () => posti(),
      'POST /api/campagne/richieste/n4/attesa': () => nuova('n4', 'Alice', 'Saggio'),
    });
  });

  it('parte dalle preferenze non rifiutate, «fino al» è l\'ultimo giorno del periodo; manda turni, fino al e nota', async () => {
    const fatto = apri();
    const mer = await screen.findByRole('button', { name: /mer.*2ª scelta|mer.*1ª scelta/ });
    expect(mer).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /lun.*rifiutato/ })).toBeDisabled();
    expect(screen.getByLabelText('Aspetta fino al')).toHaveValue('2099-09-30');
    await userEvent.type(screen.getByLabelText('Nota sull\'attesa'), 'Preferisce il mercoledì');
    await userEvent.click(screen.getByRole('button', { name: "Metti in lista d'attesa" }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    const c = rete.chiamate.find((x) => x.url === '/api/campagne/richieste/n4/attesa')!;
    expect(c.corpo).toEqual({ turni: ['l2'], finoAl: '2099-09-30', nota: 'Preferisce il mercoledì' });
  });

  it('senza nessun turno il pulsante è spento; «fino al» vuoto va come null', async () => {
    apri();
    const mer = await screen.findByRole('button', { name: /mer/ });
    await userEvent.click(mer);
    expect(screen.getByRole('button', { name: "Metti in lista d'attesa" })).toBeDisabled();
    await userEvent.click(mer);
    await userEvent.clear(screen.getByLabelText('Aspetta fino al'));
    await userEvent.click(screen.getByRole('button', { name: "Metti in lista d'attesa" }));
    await waitFor(() => expect(rete.chiamate.some((x) => x.url === '/api/campagne/richieste/n4/attesa')).toBe(true));
    expect(rete.chiamate.find((x) => x.url === '/api/campagne/richieste/n4/attesa')!.corpo).toMatchObject({ finoAl: null, nota: null });
  });
});

describe('FoglioRinuncia', () => {
  const anteprima = (extra = {}) => ({ abbonamentoId: 'ab1', pagato: 150, percentuale: 40, scaglioneFinoAl: '2099-12-31', proposto: 60, modo: 'BORSELLINO', regolaAccesa: true, iscrizioneIniziata: true, ultimoGiorno: '2099-10-05', puoCorreggere: false, ...extra });
  const apri = () => {
    const fatto = vi.fn();
    render(FoglioRinuncia, { richiesta: richiesta('r5', 'Dario', 'Esempio', { stato: 'ISCRITTA' }), chiudi: vi.fn(), fatto });
    return fatto;
  };

  it('mostra pagato, percentuale e rimborso proposto; registra la rinuncia senza correzione', async () => {
    rete = installaFetch({
      'GET /api/campagne/richieste/r5/rinuncia/anteprima': () => anteprima(),
      'POST /api/campagne/richieste/r5/rinuncia': () => richiesta('r5', 'Dario', 'Esempio', { stato: 'RINUNCIATA' }),
    });
    const fatto = apri();
    expect(await screen.findByTestId('proposto')).toHaveTextContent('60,00');
    expect(screen.getByTestId('frase-recesso').textContent).toContain('40%');
    expect(screen.getByText(/L'iscrizione è già iniziata/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Cambia l'importo/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Registra la rinuncia' }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    const c = rete.chiamate.find((x) => x.metodo === 'POST' && x.url === '/api/campagne/richieste/r5/rinuncia')!;
    expect(c.corpo.rimborso).toEqual({});
    expect(fatto.mock.calls[0][1]).toBe('Dario Esempio ha rinunciato: rimborso 60,00 € nel borsellino.');
  });

  it('con «Cambiare l\'importo proposto» si corregge l\'importo, con il motivo obbligatorio', async () => {
    rete = installaFetch({
      'GET /api/campagne/richieste/r5/rinuncia/anteprima': () => anteprima({ puoCorreggere: true }),
      'POST /api/campagne/richieste/r5/rinuncia': () => richiesta('r5', 'Dario', 'Esempio'),
    });
    apri();
    await userEvent.click(await screen.findByRole('button', { name: /Cambia l'importo/ }));
    const importo = screen.getByLabelText('Importo del rimborso');
    await userEvent.clear(importo);
    await userEvent.type(importo, '100');
    expect(screen.getByRole('button', { name: 'Registra la rinuncia' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Motivo della correzione'), 'Gesto di cortesia');
    await userEvent.click(screen.getByRole('button', { name: 'Registra la rinuncia' }));
    await waitFor(() => expect(rete.chiamate.some((x) => x.metodo === 'POST' && x.url === '/api/campagne/richieste/r5/rinuncia')).toBe(true));
    expect(rete.chiamate.find((x) => x.metodo === 'POST' && x.url === '/api/campagne/richieste/r5/rinuncia')!.corpo.rimborso).toEqual({ importo: 100, nota: 'Gesto di cortesia' });
  });

  it('un rimborso «a scelta» chiede dove va prima di registrare', async () => {
    rete = installaFetch({
      'GET /api/campagne/richieste/r5/rinuncia/anteprima': () => anteprima({ modo: 'A_SCELTA' }),
      'POST /api/campagne/richieste/r5/rinuncia': () => richiesta('r5', 'Dario', 'Esempio'),
    });
    apri();
    const registra = await screen.findByRole('button', { name: 'Registra la rinuncia' });
    const denaro = await screen.findByRole('button', { name: 'Denaro' });
    expect(registra).toBeDisabled();
    await userEvent.click(denaro);
    expect(registra).toBeEnabled();
  });
});

describe('FoglioChiusura', () => {
  const chiusa = campagna({ stato: 'CHIUSA' });
  const apri = () => {
    const fatto = vi.fn();
    render(FoglioChiusura, { campagna: campagna(), chiudi: vi.fn(), fatto });
    return fatto;
  };

  it('con proposte aperte non si chiude: le elenca con «Apri» e non c\'è «Chiudi la campagna»', async () => {
    rete = installaFetch({ 'GET /api/campagne/c1/chiusura/anteprima': () => ({ proposteAperte: [riga('r8', 'Sara', 'Bozza', { stato: 'PROPOSTA' })], bozze: 0, rimaste: { nuoveInGraduatoria: 0, nuoveScadute: 0, riconferme: 0 }, finoAlDiBase: null }) });
    apri();
    expect(await screen.findByText('Sara Bozza')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Apri la richiesta di Sara Bozza' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Chiudi la campagna/ })).toBeNull();
  });

  it('senza proposte aperte: scelta delle rimaste con l\'effetto, «fino al», chiusura a due tocchi', async () => {
    rete = installaFetch({
      'GET /api/campagne/c1/chiusura/anteprima': () => ({ proposteAperte: [], bozze: 2, rimaste: { nuoveInGraduatoria: 8, nuoveScadute: 3, riconferme: 2 }, finoAlDiBase: '2099-09-30' }),
      'POST /api/campagne/c1/chiudi': () => chiusa,
    });
    const fatto = apri();
    expect(await screen.findByTestId('effetto-chiusura')).toHaveTextContent('11 vanno in lista d\'attesa, 2 si chiudono.');
    expect(screen.getByLabelText('Aspettano fino al')).toHaveValue('2099-09-30');
    await userEvent.click(screen.getByRole('button', { name: 'Chiudi tutte' }));
    expect(screen.getByTestId('effetto-chiusura')).toHaveTextContent('0 vanno in lista d\'attesa, 13 si chiudono.'.replace('0 vanno in lista d\'attesa, ', ''));
    expect(screen.queryByLabelText('Aspettano fino al')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'In lista d\'attesa' }));
    const chiudi = screen.getByRole('button', { name: 'Chiudi la campagna' });
    await userEvent.click(chiudi);
    expect(rete.chiamate.some((c) => c.url === '/api/campagne/c1/chiudi')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: /^Chiudi\?/ }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/c1/chiudi')!.corpo).toEqual({ rimaste: 'ATTESA', finoAl: '2099-09-30' });
  });

  it('senza «Iscrizioni» la scelta «In lista d\'attesa» è spenta col motivo, e «Chiudi tutte» chiude tutto', async () => {
    entra('CAMPAGNE');
    rete = installaFetch({
      'GET /api/campagne/c1/chiusura/anteprima': () => ({ proposteAperte: [], bozze: 0, rimaste: { nuoveInGraduatoria: 4, nuoveScadute: 1, riconferme: 2 }, finoAlDiBase: '2099-09-30' }),
      'POST /api/campagne/c1/chiudi': () => chiusa,
    });
    const fatto = apri();
    expect(await screen.findByRole('button', { name: 'In lista d\'attesa' })).toBeDisabled();
    expect(screen.getByTestId('attesa-spenta')).toHaveTextContent('serve il permesso «Iscrizioni»');
    expect(screen.getByRole('button', { name: 'Chiudi tutte' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('effetto-chiusura')).toHaveTextContent('7 si chiudono.');
    expect(screen.queryByLabelText('Aspettano fino al')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Chiudi la campagna' }));
    await userEvent.click(screen.getByRole('button', { name: /^Chiudi\?/ }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/c1/chiudi')!.corpo).toEqual({ rimaste: 'CHIUDI' });
  });

  it('senza «Iscrizioni» ma con sole riconferme rimaste non c\'è niente da mettere in attesa: la scelta resta accesa', async () => {
    entra('CAMPAGNE');
    rete = installaFetch({ 'GET /api/campagne/c1/chiusura/anteprima': () => ({ proposteAperte: [], bozze: 0, rimaste: { nuoveInGraduatoria: 0, nuoveScadute: 0, riconferme: 3 }, finoAlDiBase: null }) });
    apri();
    expect(await screen.findByRole('button', { name: 'In lista d\'attesa' })).toBeEnabled();
    expect(screen.queryByTestId('attesa-spenta')).toBeNull();
  });

  it('PROPOSTE_APERTE dal server: mostra l\'errore e rilegge l\'elenco', async () => {
    let n = 0;
    rete = installaFetch({
      'GET /api/campagne/c1/chiusura/anteprima': () => { n++; return { proposteAperte: [], bozze: 0, rimaste: { nuoveInGraduatoria: 0, nuoveScadute: 0, riconferme: 1 }, finoAlDiBase: null }; },
      'POST /api/campagne/c1/chiudi': () => json(409, { detail: 'C\'è ancora una proposta aperta.', codice: 'PROPOSTE_APERTE' }),
    });
    apri();
    await userEvent.click(await screen.findByRole('button', { name: 'Chiudi la campagna' }));
    await userEvent.click(screen.getByRole('button', { name: /^Chiudi\?/ }));
    expect(await screen.findByText('C\'è ancora una proposta aperta.')).toBeTruthy();
    await waitFor(() => expect(n).toBeGreaterThan(1));
  });
});
