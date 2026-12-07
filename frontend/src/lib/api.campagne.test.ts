import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, ePeggiorano } from './api';

/** Gli indirizzi e i corpi delle chiamate di campagna (contratto ADR 0026): `fetch` e cookie sono finti. */
type Chiamata = { url: string; metodo: string; corpo?: any };
let chiamate: Chiamata[];
let prossima: Response | null;
const doc = { cookie: '' };

beforeEach(() => {
  chiamate = [];
  prossima = null;
  doc.cookie = '';
  vi.stubGlobal('document', doc);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/csrf') {
      doc.cookie = 'XSRF-TOKEN=abc';
      return new Response(null, { status: 204 });
    }
    chiamate.push({ url, metodo: init?.method ?? 'GET', corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    return prossima ?? new Response('{}', { status: 200 });
  });
});

const ultima = () => chiamate.at(-1)!;

describe('api · campagne', () => {
  it('elenco e dettaglio', async () => {
    await api.campagne('s1');
    expect(ultima()).toMatchObject({ metodo: 'GET', url: '/api/campagne?stagione=s1' });
    await api.campagna('c1');
    expect(ultima().url).toBe('/api/campagne/c1');
    await api.anteprimaRiconferme('c1');
    expect(ultima().url).toBe('/api/campagne/c1/riconferme/anteprima');
  });

  it('le richieste filtrano per stato (ripetuto) e corso', async () => {
    await api.richiesteCampagna('c1', { stato: ['PROPOSTA', 'SCADUTA'], corso: 'k1' });
    expect(ultima().url).toBe('/api/campagne/c1/richieste?stato=PROPOSTA&stato=SCADUTA&corso=k1');
    await api.richiesteCampagna('c1');
    expect(ultima().url).toBe('/api/campagne/c1/richieste');
    await api.richiesteDiPersona('p1');
    expect(ultima().url).toBe('/api/persone/p1/richieste-campagne');
  });

  it('azioni sulla richiesta: metodo, indirizzo e corpo', async () => {
    await api.rispondi('r1', { esito: 'RINUNCIA', canale: 'TELEFONO', giorno: null, nota: null, turni: null, stessoTurno: null, iscrivi: null });
    expect(ultima()).toMatchObject({ metodo: 'POST', url: '/api/campagne/richieste/r1/risposta' });
    await api.cambiaCorso('r1', 'k2');
    expect(ultima()).toMatchObject({ metodo: 'PUT', url: '/api/campagne/richieste/r1/corso', corpo: { corsoId: 'k2' } });
    await api.ripristina('r1', '2027-06-20');
    expect(ultima()).toMatchObject({ url: '/api/campagne/richieste/r1/ripristina', corpo: { scadeIl: '2027-06-20' } });
    await api.annullaRichiestaCampagna('r1', null);
    expect(ultima()).toMatchObject({ url: '/api/campagne/richieste/r1/annulla', corpo: { motivo: null } });
    await api.iscrizioneDaRichiesta('r1', 'o2');
    expect(ultima().url).toBe('/api/campagne/richieste/r1/iscrizione?offerta=o2');
    await api.riconfermaTardiva('c1', { personaId: 'p1', corsoId: 'k1', iscrizioneId: null, lezioneId: null, nota: 'x' });
    expect(ultima()).toMatchObject({ url: '/api/campagne/c1/riconferme/tardiva', corpo: { nota: 'x' } });
  });

  it('periodi e impostazioni', async () => {
    await api.nuovoPeriodo('s1', { nome: '1° periodo', dal: '2027-09-14', al: '2028-01-20' });
    expect(ultima()).toMatchObject({ metodo: 'POST', url: '/api/stagioni/s1/periodi' });
    await api.eliminaPeriodo('s1', 'p1');
    expect(ultima()).toMatchObject({ metodo: 'DELETE', url: '/api/stagioni/s1/periodi/p1' });
    await api.salvaImpostazioniCampagne({} as any);
    expect(ultima()).toMatchObject({ metodo: 'PUT', url: '/api/impostazioni/campagne' });
  });

  it('un 409 porta il codice stabile del server', async () => {
    prossima = new Response(JSON.stringify({ detail: 'Non c\'è posto.', codice: 'POSTO_NON_LIBERO' }), { status: 409 });
    const e = await api.ripristina('r1', null).catch((x) => x);
    expect(e).toBeInstanceOf(ErroreApi);
    expect(e).toMatchObject({ status: 409, codice: 'POSTO_NON_LIBERO' });
  });

  it('fase 2: criteri, anteprima, richiesta nuova, graduatoria, codice, ricevuta, proposta, rientro', async () => {
    await api.criteriCampagna('c1');
    expect(ultima()).toMatchObject({ metodo: 'GET', url: '/api/campagne/c1/criteri' });
    await api.salvaCriteriCampagna('c1', [{ tipo: 'FREQUENTAVA', gruppoId: null }]);
    expect(ultima()).toMatchObject({ metodo: 'PUT', url: '/api/campagne/c1/criteri', corpo: [{ tipo: 'FREQUENTAVA', gruppoId: null }] });
    const input = { persona: { personaId: 'p1' }, richiedenteId: null, corsoId: 'k1', volte: 1, preferenze: ['l1'], qualsiasiTurno: false, stessoTurnoDi: null, gruppi: [], canale: 'TELEFONO' as const, arrivataIl: null, nota: null };
    await api.anteprimaNuova('c1', input);
    expect(ultima()).toMatchObject({ metodo: 'POST', url: '/api/campagne/c1/richieste/anteprima' });
    await api.nuovaRichiesta('c1', { ...input, confermaPeggiorano: true });
    expect(ultima()).toMatchObject({ metodo: 'POST', url: '/api/campagne/c1/richieste', corpo: { confermaPeggiorano: true } });
    await api.modificaRichiesta('r1', { volte: 2, preferenze: [], qualsiasiTurno: true, stessoTurnoDi: null, richiedenteId: null, gruppi: [], arrivataIl: null, nota: null });
    expect(ultima()).toMatchObject({ metodo: 'PUT', url: '/api/campagne/richieste/r1' });
    await api.categoriaRichiesta('r1', { indice: null, nota: 'verificato' });
    expect(ultima()).toMatchObject({ url: '/api/campagne/richieste/r1/categoria', corpo: { indice: null, nota: 'verificato' } });
    await api.graduatoria('c1', 'k 1');
    expect(ultima()).toMatchObject({ metodo: 'GET', url: '/api/campagne/c1/graduatoria?corso=k%201' });
    await api.cercaCodice('ISC27-K7QH4M');
    expect(ultima().url).toBe('/api/campagne/richieste?codice=ISC27-K7QH4M');
    expect(api.urlPdfRicevutaDomanda('r1')).toBe('/api/campagne/richieste/r1/ricevuta.pdf');
    await api.ricevutaDomandaEmail('r1');
    expect(ultima()).toMatchObject({ metodo: 'POST', url: '/api/campagne/richieste/r1/ricevuta/email' });
    await api.proponiTurno('r1', { turni: ['l1'], scadeIl: null, modo: 'A_VOCE', canale: 'TELEFONO', giorno: '2027-06-18' });
    expect(ultima()).toMatchObject({ metodo: 'POST', url: '/api/campagne/richieste/r1/proposta', corpo: { modo: 'A_VOCE' } });
    await api.rientraNuova('r1', { canale: 'SPORTELLO', nota: null });
    expect(ultima()).toMatchObject({ metodo: 'POST', url: '/api/campagne/richieste/r1/rientra-nuova' });
  });

  it('POSIZIONI_PEGGIORANO porta quante richieste scendono, dal corpo o dal testo', async () => {
    prossima = new Response(JSON.stringify({ detail: '3 richieste scenderebbero di posizione', codice: 'POSIZIONI_PEGGIORANO', peggiorano: 3 }), { status: 409 });
    const e = await api.categoriaRichiesta('r1', { indice: 1, nota: 'x' }).catch((x) => x);
    expect(e.dati).toMatchObject({ peggiorano: 3 });
    expect(ePeggiorano(e)).toBe(3);
    expect(ePeggiorano(new ErroreApi(409, '2 richieste scenderebbero di posizione', false, 'POSIZIONI_PEGGIORANO'))).toBe(2);
    expect(ePeggiorano(new ErroreApi(409, 'altro', false, 'GIA_RICHIESTA'))).toBeNull();
    expect(ePeggiorano(new Error('x'))).toBeNull();
  });
});
