import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessione } from '../../lib/sessione.svelte';
import { entra, installaFetch, json, richiesta, turno } from '../../prova/campagne';
import FoglioRisposta from './FoglioRisposta.svelte';
import FoglioTardiva from './FoglioTardiva.svelte';
import { campagna } from '../../prova/campagne';

/** Il foglio della risposta (variante 2A) e quello della riconferma tardiva, con un `fetch` finto. */
const proposta = (extra: object = {}) => ({
  offertaId: 'o1', offerta: 'Scuola nuoto', volte: 1, listino: 700, prezzoStagione: 700, percentualePeriodo: 45, settimane: 14, settimaneStagione: 31,
  proposto: 315, riduzionePercentuale: 0, rate: [{ numero: 1, scadenza: '2027-09-13', importo: 105 }, { numero: 2, scadenza: '2027-10-13', importo: 105 }, { numero: 3, scadenza: '2027-11-13', importo: 105 }], al: '2028-01-20', ...extra,
});
let iscr: any;
let rete: ReturnType<typeof installaFetch>;
const apri = (r = richiesta('r1', 'Luca', 'Bianchi'), inizio: 'CONFERMA' | 'RINUNCIA' = 'CONFERMA', fatto = vi.fn()) => {
  render(FoglioRisposta, { richiesta: r, inizio, chiudi: vi.fn(), fatto });
  return fatto;
};

beforeEach(() => {
  entra('ISCRIZIONI');
  iscr = { dal: '2027-09-14', al: '2028-01-20', volte: 1, turni: [turno({ lezioneId: 'l1' }), turno({ lezioneId: 'l2', liberi: 0, stessoOrario: false, giornoSettimana: 2 }), turno({ lezioneId: 'l3', giornoSettimana: 3 }), turno({ lezioneId: 'l4', giornoSettimana: 4 })],
    abbonamento: { offerte: [{ id: 'o1', nome: 'Scuola nuoto' }], proposta: proposta() } };
  rete = installaFetch({
    'GET /api/campagne/richieste/r1/iscrizione.*': () => iscr,
    'POST /api/campagne/richieste/r1/risposta': () => richiesta('r1', 'Luca', 'Bianchi', { stato: 'ISCRITTA' }),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
});

describe('FoglioRisposta', () => {
  it('sottotitolo, segmentato Conferma | Rinuncia, turno proposto già scelto, prezzo in proporzione al periodo', async () => {
    apri();
    expect(screen.getByText(/^Riconferma · Delfino Verde \(passa\) · scade /)).toBeTruthy();
    const seg = screen.getByRole('group', { name: 'Risposta' });
    expect(within(seg).getAllByRole('button').map((b) => b.textContent)).toEqual(['Conferma', 'Rinuncia']);
    const l1 = await screen.findByRole('button', { name: /sabato 10:00/ });
    expect(l1).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('45% della stagione · 14 settimane su 31')).toBeTruthy();
    expect(screen.getByText('in 3 rate · prima il 13/09')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Conferma e iscrivi · 315/ })).toBeTruthy();
    // i primi tre turni, poi «Altri N turni»
    expect(screen.getByRole('button', { name: 'Altri 1 turno' })).toBeTruthy();
  });

  it('senza periodo niente riga della percentuale; senza offerte una riga che rimanda alla scheda', async () => {
    iscr.abbonamento = { offerte: [], proposta: null };
    apri();
    expect(await screen.findByText('Nessuna offerta del listino per questo corso: l\'abbonamento si vende dalla scheda.')).toBeTruthy();
    expect(screen.queryByText(/della stagione ·/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Conferma e iscrivi' })).toBeTruthy();
  });

  it('«Conferma e iscrivi» manda turni, canale, giorno e abbonamento proposto (importo non toccato: niente importo)', async () => {
    const fatto = apri();
    await screen.findByRole('button', { name: /sabato 10:00/ });
    await userEvent.selectOptions(screen.getByLabelText('Canale della risposta'), 'SPORTELLO');
    await userEvent.click(screen.getByRole('button', { name: /^Conferma e iscrivi · / }));
    await waitFor(() => expect(rete.chiamate.filter((c) => c.url === '/api/campagne/richieste/r1/risposta')).toHaveLength(1));
    const corpo = rete.chiamate.find((c) => c.url === '/api/campagne/richieste/r1/risposta')!.corpo;
    expect(corpo).toMatchObject({ esito: 'CONFERMA', canale: 'SPORTELLO', turni: ['l1'], iscrivi: { turni: ['l1'], abbonamento: { offertaId: 'o1' } } });
    expect(corpo.iscrivi.abbonamento).not.toHaveProperty('importo');
    await waitFor(() => expect(fatto).toHaveBeenCalled());
  });

  it('«Cambia l\'importo…» c\'è solo con SCONTI e chiede il motivo', async () => {
    apri();
    await screen.findByRole('button', { name: /sabato 10:00/ });
    expect(screen.queryByRole('button', { name: "Cambia l'importo…" })).toBeNull();
    cleanup();
    entra('ISCRIZIONI', 'SCONTI');
    apri();
    await userEvent.click(await screen.findByRole('button', { name: "Cambia l'importo…" }));
    await userEvent.clear(screen.getByLabelText('Nuovo importo'));
    await userEvent.type(screen.getByLabelText('Nuovo importo'), '300');
    expect(screen.getByRole('button', { name: /^Conferma e iscrivi · 300/ })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Motivo del nuovo importo'), 'accordo con la direzione');
    await userEvent.click(screen.getByRole('button', { name: /^Conferma e iscrivi · 300/ }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/richieste/r1/risposta')).toBe(true));
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/richieste/r1/risposta')!.corpo.iscrivi.abbonamento).toMatchObject({ importo: 300, motivoImporto: 'accordo con la direzione' });
  });

  it('un turno pieno: il pulsante diventa «in soprannumero…» a due tocchi', async () => {
    apri();
    await userEvent.click(await screen.findByRole('button', { name: /martedì 10:00/ }));
    expect(screen.queryByRole('button', { name: /^Conferma e iscrivi · / })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Conferma e iscrivi in soprannumero…' }));
    expect(rete.chiamate.some((c) => c.url === '/api/campagne/richieste/r1/risposta')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: /In soprannumero\?/ }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/richieste/r1/risposta')).toBe(true));
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/richieste/r1/risposta')!.corpo.iscrivi).toMatchObject({ turni: ['l2'], soprannumero: true });
  });

  it('un 409 TURNO_PIENO ricarica i turni e lo dice nel messaggio del foglio', async () => {
    rete.scrivi('POST /api/campagne/richieste/r1/risposta', () => json(409, { detail: 'Il turno è al completo.', codice: 'TURNO_PIENO' }));
    apri();
    await userEvent.click(await screen.findByRole('button', { name: /^Conferma e iscrivi · / }));
    expect(await screen.findByText(/Il turno si è appena riempito/)).toBeTruthy();
    // un solo riquadro di messaggio nel foglio
    expect(screen.getAllByTestId('messaggio')).toHaveLength(1);
    expect(rete.chiamate.filter((c) => c.url.startsWith('/api/campagne/richieste/r1/iscrizione')).length).toBe(2);
  });

  it('«Conferma, turno da assegnare» registra solo la conferma, senza iscrivi', async () => {
    apri();
    await screen.findByRole('button', { name: /sabato 10:00/ });
    await userEvent.click(screen.getByRole('button', { name: 'Conferma, turno da assegnare' }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/richieste/r1/risposta')).toBe(true));
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/richieste/r1/risposta')!.corpo.iscrivi).toBeNull();
  });

  it('Rinuncia: canale, giorno, nota e «Registra la rinuncia»; niente turni né abbonamento', async () => {
    apri(undefined, 'RINUNCIA');
    expect(screen.queryByText(/Abbonamento proposto/)).toBeNull();
    await userEvent.type(screen.getByLabelText('Nota sulla risposta'), 'ha cambiato città');
    await userEvent.click(screen.getByRole('button', { name: 'Registra la rinuncia' }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/richieste/r1/risposta')).toBe(true));
    expect(rete.chiamate.find((c) => c.url === '/api/campagne/richieste/r1/risposta')!.corpo).toMatchObject({ esito: 'RINUNCIA', nota: 'ha cambiato città', turni: null, iscrivi: null });
  });

  it('una richiesta ACCETTATA usa «iscrivi» e non «risposta»', async () => {
    rete.scrivi('POST /api/campagne/richieste/r1/iscrivi', () => richiesta('r1', 'Luca', 'Bianchi', { stato: 'ISCRITTA' }));
    apri(richiesta('r1', 'Luca', 'Bianchi', { stato: 'ACCETTATA' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Iscrivi · / }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/richieste/r1/iscrivi')).toBe(true));
    expect(rete.chiamate.some((c) => c.url === '/api/campagne/richieste/r1/risposta')).toBe(false);
  });

  it('il canale «App» non si offre (in ingresso darebbe 400)', async () => {
    apri();
    expect([...(screen.getByLabelText('Canale della risposta') as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Telefono', 'Sportello', 'Email', 'Modulo']);
  });

  it('il giorno della risposta non è mai dopo oggi', async () => {
    apri();
    const campo = screen.getByLabelText('Giorno della risposta') as HTMLInputElement;
    expect(campo.max).toBe(campo.value);
  });
});

describe('FoglioTardiva', () => {
  const c = campagna();
  const montaTardiva = () => {
    const fatto = vi.fn();
    render(FoglioTardiva, { campagna: c, chiudi: vi.fn(), fatto });
    return fatto;
  };
  beforeEach(() => {
    rete = installaFetch({
      'GET /api/persone\\?q=.*': () => [{ id: 'p9', nome: 'Elia', cognome: 'Prova', dataNascita: '2018-03-02' }],
      'GET /api/clienti/p9': () => ({ turni: [{ iscrizioneId: 'is1', lezioneId: 'l1', corsoId: 'k1', corso: 'Delfino Giallo', giornoSettimana: 6, inizio: '10:00:00', fine: '10:45:00', dal: '2026-09-01', al: null }] }),
      'GET /api/campagne/c1/posti.*': () => [{ lezioneId: 'l1', giornoSettimana: 6, inizio: '10:00:00', fine: '10:45:00', posti: 8, iscritti: 6, postiTenuti: 2, liberi: 0 }],
      'POST /api/campagne/c1/riconferme/tardiva': () => richiesta('r9', 'Elia', 'Prova'),
    });
  });

  it('nota obbligatoria con la riga «Il periodo è già iniziato: scrivi perché la aggiungi»', async () => {
    montaTardiva();
    await userEvent.type(screen.getByLabelText('Cerca la persona'), 'Eli');
    await userEvent.click(await screen.findByRole('button', { name: /Elia Prova/ }));
    expect(screen.getByText(/Il periodo è già iniziato: scrivi perché la aggiungi/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aggiungi la riconferma' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Perché la aggiungi'), 'trasferimento da altro centro');
    expect(screen.getByRole('button', { name: 'Aggiungi la riconferma' })).toBeEnabled();
  });

  it('un 409 POSTO_NON_LIBERO propone «Aggiungi in soprannumero…» a due tocchi', async () => {
    let n = 0;
    rete.scrivi('POST /api/campagne/c1/riconferme/tardiva', (corpo) => (corpo.soprannumero ? richiesta('r9', 'Elia', 'Prova') : (n++, json(409, { detail: 'Non c\'è posto.', codice: 'POSTO_NON_LIBERO' }))));
    const fatto = montaTardiva();
    await userEvent.type(screen.getByLabelText('Cerca la persona'), 'Eli');
    await userEvent.click(await screen.findByRole('button', { name: /Elia Prova/ }));
    await userEvent.type(screen.getByLabelText('Perché la aggiungi'), 'caso particolare');
    await userEvent.click(screen.getByRole('button', { name: 'Aggiungi la riconferma' }));
    const sopra = await screen.findByRole('button', { name: 'Aggiungi in soprannumero…' });
    expect(n).toBe(1);
    await userEvent.click(sopra);
    expect(fatto).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /Aggiungi\?/ }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    const ultimo = rete.chiamate.filter((x) => x.url === '/api/campagne/c1/riconferme/tardiva').at(-1)!.corpo;
    expect(ultimo).toMatchObject({ personaId: 'p9', corsoId: 'k1', iscrizioneId: 'is1', lezioneId: null, nota: 'caso particolare', soprannumero: true });
  });
});

describe('FoglioRisposta · richiesta nuova con proposta aperta', () => {
  const nuovaProposta = () => richiesta('r1', 'Alice', 'Saggio', { tipo: 'NUOVA', stato: 'PROPOSTA', corsoId: 'k2', corso: 'Delfino Verde' });

  it('la riconferma ha due segmenti, la richiesta nuova tre: il terzo è «Rifiuta il turno»', () => {
    apri();
    expect(screen.getByRole('group', { name: 'Risposta' }).querySelectorAll('button')).toHaveLength(2);
    cleanup();
    render(FoglioRisposta, { richiesta: nuovaProposta(), chiudi: vi.fn(), fatto: vi.fn() });
    expect([...screen.getByRole('group', { name: 'Risposta' }).querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Conferma', 'Rinuncia', 'Rifiuta il turno']);
  });

  it.each([['RESTA', 'Resta in graduatoria, fuori da questo turno.', 'resta in graduatoria'], ['ESCE', 'La domanda esce dalla graduatoria.', 'esce dalla graduatoria']] as const)(
    '«Rifiuta il turno» con rifiutoTurno %s lo dice e manda RIFIUTA_TURNO', async (rifiuto, testo, esito) => {
      rete.scrivi('POST /api/campagne/richieste/r1/risposta', () => nuovaProposta());
      const fatto = vi.fn();
      render(FoglioRisposta, { richiesta: nuovaProposta(), rifiutoTurno: rifiuto, inizio: 'RIFIUTA_TURNO', chiudi: vi.fn(), fatto });
      expect(screen.getByRole('button', { name: 'Rifiuta il turno' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByText(testo)).toBeTruthy();
      await userEvent.click(screen.getByRole('button', { name: 'Registra il rifiuto' }));
      if (rifiuto === 'ESCE') await userEvent.click(screen.getByRole('button', { name: /confermi|Registra il rifiuto/ }));
      await waitFor(() => expect(fatto).toHaveBeenCalled());
      expect(rete.chiamate.find((c) => c.metodo === 'POST')!.corpo).toMatchObject({ esito: 'RIFIUTA_TURNO' });
      expect(fatto.mock.calls[0][1]).toContain(esito);
    });
});

describe('FoglioRisposta · con l\'acconto (fase 4)', () => {
  const conAcconto = (r = richiesta('r1', 'Luca', 'Bianchi'), fatto = vi.fn()) => {
    render(FoglioRisposta, { richiesta: r, acconto: { importo: 50 }, chiudi: vi.fn(), fatto });
    return fatto;
  };

  it('l\'abbonamento è obbligatorio (niente «Non vendere») e dice acconto e scadenza', async () => {
    conAcconto();
    expect(await screen.findByTestId('acconto')).toHaveTextContent(/Acconto 50,00.*entro il/);
    expect(screen.queryByRole('button', { name: /Non vendere/ })).toBeNull();
  });

  it('«Conferma, turno da assegnare» porta comunque l\'abbonamento nel corpo', async () => {
    conAcconto();
    await userEvent.click(await screen.findByRole('button', { name: 'Conferma, turno da assegnare' }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.url === '/api/campagne/richieste/r1/risposta')).toBe(true));
    const corpo = rete.chiamate.find((c) => c.url === '/api/campagne/richieste/r1/risposta')!.corpo;
    expect(corpo.iscrivi).toBeNull();
    expect(corpo.abbonamento).toMatchObject({ offertaId: 'o1' });
  });

  it('senza l\'acconto resta tutto com\'era: «Non vendere» c\'è e nessuna riga acconto', async () => {
    apri();
    await screen.findByRole('button', { name: /Non vendere/ });
    expect(screen.queryByTestId('acconto')).toBeNull();
  });

  it('una richiesta con la rinuncia con rimborso non ha il segmento «Rinuncia»', async () => {
    const r = richiesta('r1', 'Luca', 'Bianchi', { stato: 'ACCETTATA' });
    r.azioni = { ...r.azioni, rinunciaConRimborso: true };
    apri(r);
    await screen.findByRole('group', { name: 'Risposta' });
    expect(screen.queryByRole('button', { name: 'Rinuncia' })).toBeNull();
  });
});
