import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi } from './api';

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
});
