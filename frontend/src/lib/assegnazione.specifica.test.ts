import { describe, expect, it } from 'vitest';
import {
  daInviare,
  indirizzoAssegnazione,
  leggiIndirizzoAssegnazione,
  mancaNeiPosti,
  sceltaDelTurno,
  segmentiPosti,
  serveSoprannumero,
  testoBozza,
  testoLiberi,
  testoSottoTurno,
  testoTenuti,
  toccaA,
  turniDopoAssegna,
  turniDopoTogli,
} from './assegnazione';

/**
 * Scritto dalla specifica (brief «Campagne · fase 3», sezione `lib/assegnazione.ts`), non dal codice: funzioni pure, niente
 * Svelte, niente `api`, niente data di oggi. Le frasi degli avvisi, i posti e le posizioni li dà il server.
 */

type Riga = Parameters<typeof toccaA>[1][number];

/** Una riga di griglia con i soli campi che la logica usa; il resto del tipo non serve ai test. */
function riga(id: string, o: Partial<{
  assegnabile: boolean;
  daIscrivere: boolean;
  preferenze: string[];
  qualsiasiTurno: boolean;
  turniEsclusi: string[];
  volte: number;
  proposta: { stato: string; turni: string[] } | null;
}> = {}): Riga {
  return {
    richiestaId: id,
    assegnabile: true,
    daIscrivere: false,
    preferenze: [],
    qualsiasiTurno: false,
    turniEsclusi: [],
    volte: 1,
    proposta: null,
    ...o,
  } as unknown as Riga;
}

const ids = (l: { riga: Riga }[]) => l.map((x) => (x.riga as unknown as { richiestaId: string }).richiestaId);

// ── Indirizzi ───────────────────────────────────────────────────────────────────────────────────────────────

describe('leggiIndirizzoAssegnazione', () => {
  it('legge la campagna senza parametri', () => {
    expect(leggiIndirizzoAssegnazione('#/campagne/c1/assegnazione')).toEqual({ id: 'c1', corso: null, richiesta: null });
  });

  it('legge il corso e la richiesta, in qualsiasi ordine', () => {
    expect(leggiIndirizzoAssegnazione('#/campagne/c1/assegnazione?corso=k1&richiesta=r1')).toEqual({ id: 'c1', corso: 'k1', richiesta: 'r1' });
    expect(leggiIndirizzoAssegnazione('#/campagne/c1/assegnazione?richiesta=r1&corso=k1')).toEqual({ id: 'c1', corso: 'k1', richiesta: 'r1' });
  });

  it('un parametro solo: l\'altro è null', () => {
    expect(leggiIndirizzoAssegnazione('#/campagne/c1/assegnazione?corso=k1')).toEqual({ id: 'c1', corso: 'k1', richiesta: null });
    expect(leggiIndirizzoAssegnazione('#/campagne/c1/assegnazione?richiesta=r1')).toEqual({ id: 'c1', corso: null, richiesta: 'r1' });
  });

  it('legge anche gli id come uuid', () => {
    const id = '0b3f6c1e-8a52-4c1d-9a41-0a6f2d9e7c11';
    const corso = '7d1e0a44-5c3b-4a77-8e5f-2b9c6a1d3e08';
    expect(leggiIndirizzoAssegnazione(`#/campagne/${id}/assegnazione?corso=${corso}`)).toEqual({ id, corso, richiesta: null });
  });

  it('ogni altro indirizzo dà null', () => {
    expect(leggiIndirizzoAssegnazione('')).toBeNull();
    expect(leggiIndirizzoAssegnazione('#/')).toBeNull();
    expect(leggiIndirizzoAssegnazione('#/campagne')).toBeNull();
    expect(leggiIndirizzoAssegnazione('#/campagne/c1')).toBeNull();
    expect(leggiIndirizzoAssegnazione('#/campagne/c1/graduatoria?corso=k1')).toBeNull();
    expect(leggiIndirizzoAssegnazione('#/campagne/c1/richieste/assegnazione')).toBeNull();
    expect(leggiIndirizzoAssegnazione('#/clienti/c1/assegnazione')).toBeNull();
    expect(leggiIndirizzoAssegnazione('#/piano')).toBeNull();
  });
});

describe('indirizzoAssegnazione', () => {
  it('senza opzioni è solo la campagna', () => {
    expect(indirizzoAssegnazione('c1')).toBe('#/campagne/c1/assegnazione');
    expect(indirizzoAssegnazione('c1', {})).toBe('#/campagne/c1/assegnazione');
  });

  it('mette corso e richiesta in quest\'ordine, solo per i valori dati', () => {
    expect(indirizzoAssegnazione('c1', { corso: 'k1' })).toBe('#/campagne/c1/assegnazione?corso=k1');
    expect(indirizzoAssegnazione('c1', { richiesta: 'r1' })).toBe('#/campagne/c1/assegnazione?richiesta=r1');
    expect(indirizzoAssegnazione('c1', { corso: 'k1', richiesta: 'r1' })).toBe('#/campagne/c1/assegnazione?corso=k1&richiesta=r1');
    expect(indirizzoAssegnazione('c1', { richiesta: 'r1', corso: 'k1' })).toBe('#/campagne/c1/assegnazione?corso=k1&richiesta=r1');
  });

  it('è l\'inverso di leggiIndirizzoAssegnazione', () => {
    for (const o of [{}, { corso: 'k1' }, { richiesta: 'r1' }, { corso: 'k1', richiesta: 'r1' }]) {
      const letto = leggiIndirizzoAssegnazione(indirizzoAssegnazione('c9', o));
      expect(letto).toEqual({ id: 'c9', corso: o.corso ?? null, richiesta: o.richiesta ?? null });
    }
  });
});

// ── sceltaDelTurno ──────────────────────────────────────────────────────────────────────────────────────────

describe('sceltaDelTurno', () => {
  const r = { preferenze: ['a', 'b', 'c'], qualsiasiTurno: false };

  it('1 per la prima preferenza, 2 per la seconda, 3 per la terza', () => {
    expect(sceltaDelTurno(r, 'a')).toBe(1);
    expect(sceltaDelTurno(r, 'b')).toBe(2);
    expect(sceltaDelTurno(r, 'c')).toBe(3);
  });

  it('null se il turno non è tra le preferenze', () => {
    expect(sceltaDelTurno(r, 'z')).toBeNull();
    expect(sceltaDelTurno({ preferenze: [], qualsiasiTurno: false }, 'a')).toBeNull();
  });

  it('con «qualsiasi turno» il turno non è una scelta: null', () => {
    expect(sceltaDelTurno({ preferenze: [], qualsiasiTurno: true }, 'a')).toBeNull();
    expect(sceltaDelTurno({ preferenze: ['a'], qualsiasiTurno: true }, 'z')).toBeNull();
  });

  it('con «qualsiasi turno» e il turno tra le preferenze vale la sua posizione', () => {
    expect(sceltaDelTurno({ preferenze: ['a', 'b'], qualsiasiTurno: true }, 'b')).toBe(2);
  });
});

// ── turniDopoAssegna / turniDopoTogli ───────────────────────────────────────────────────────────────────────

describe('turniDopoAssegna', () => {
  it('un turno già presente lascia i turni invariati, nello stesso ordine', () => {
    expect(turniDopoAssegna({ volte: 2, proposta: { turni: ['b', 'a'] } }, 'a')).toEqual({ turni: ['b', 'a'] });
    expect(turniDopoAssegna({ volte: 1, proposta: { turni: ['a'] } }, 'a')).toEqual({ turni: ['a'] });
  });

  it('con meno turni delle volte, il nuovo si aggiunge in fondo', () => {
    expect(turniDopoAssegna({ volte: 2, proposta: { turni: ['a'] } }, 'b')).toEqual({ turni: ['a', 'b'] });
    expect(turniDopoAssegna({ volte: 3, proposta: { turni: ['a', 'b'] } }, 'c')).toEqual({ turni: ['a', 'b', 'c'] });
  });

  it('senza proposta non ci sono turni: il turno è l\'unico', () => {
    expect(turniDopoAssegna({ volte: 1, proposta: null }, 'a')).toEqual({ turni: ['a'] });
    expect(turniDopoAssegna({ volte: 2, proposta: null }, 'a')).toEqual({ turni: ['a'] });
  });

  it('una proposta senza turni (posto nel livello) è come senza proposta', () => {
    expect(turniDopoAssegna({ volte: 1, proposta: { turni: [] } }, 'a')).toEqual({ turni: ['a'] });
  });

  it('a turni pieni con volte 1, il nuovo sostituisce il vecchio', () => {
    expect(turniDopoAssegna({ volte: 1, proposta: { turni: ['a'] } }, 'b')).toEqual({ turni: ['b'] });
  });

  it('a turni pieni con volte maggiori di 1 è un errore che dice cosa fare', () => {
    expect(turniDopoAssegna({ volte: 2, proposta: { turni: ['a', 'b'] } }, 'c')).toEqual({ errore: 'Ha già 2 turni: rimuovine uno prima.' });
    expect(turniDopoAssegna({ volte: 3, proposta: { turni: ['a', 'b', 'c'] } }, 'd')).toEqual({ errore: 'Ha già 3 turni: rimuovine uno prima.' });
  });

  it('non tocca l\'ingresso', () => {
    const turni = ['a'];
    const r = { volte: 2, proposta: { turni } };
    const copia = JSON.stringify(r);
    const fuori = turniDopoAssegna(r, 'b') as { turni: string[] };
    expect(JSON.stringify(r)).toBe(copia);
    expect(fuori.turni).not.toBe(turni);
    const sostituzione = { volte: 1, proposta: { turni: ['a'] } };
    turniDopoAssegna(sostituzione, 'b');
    expect(sostituzione).toEqual({ volte: 1, proposta: { turni: ['a'] } });
  });
});

describe('turniDopoTogli', () => {
  it('toglie il turno e lascia l\'ordine degli altri', () => {
    expect(turniDopoTogli(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
    expect(turniDopoTogli(['a', 'b', 'c'], 'a')).toEqual(['b', 'c']);
    expect(turniDopoTogli(['a', 'b', 'c'], 'c')).toEqual(['a', 'b']);
  });

  it('un turno che non c\'è non cambia niente', () => {
    expect(turniDopoTogli(['a', 'b'], 'z')).toEqual(['a', 'b']);
    expect(turniDopoTogli([], 'a')).toEqual([]);
  });

  it('dà un array nuovo e non tocca quello dato', () => {
    const turni = ['a', 'b'];
    const fuori = turniDopoTogli(turni, 'z');
    expect(fuori).not.toBe(turni);
    turniDopoTogli(turni, 'a');
    expect(turni).toEqual(['a', 'b']);
  });

  it('togliere l\'unico turno lascia un elenco vuoto', () => {
    expect(turniDopoTogli(['a'], 'a')).toEqual([]);
  });
});

// ── testoBozza ──────────────────────────────────────────────────────────────────────────────────────────────

describe('testoBozza', () => {
  it('senza proposta è vuoto', () => {
    expect(testoBozza({ tipo: 'NUOVA', volte: 1, proposta: null })).toBe('');
    expect(testoBozza({ tipo: 'RICONFERMA', volte: 1, proposta: null })).toBe('');
  });

  it('una proposta aperta dice «proposta»', () => {
    expect(testoBozza({ tipo: 'NUOVA', volte: 1, proposta: { stato: 'APERTA', turni: ['a'] } })).toBe('proposta');
    expect(testoBozza({ tipo: 'RICONFERMA', volte: 2, proposta: { stato: 'APERTA', turni: ['a'] } })).toBe('proposta');
  });

  it('una proposta accettata dice «accettata»', () => {
    expect(testoBozza({ tipo: 'RICONFERMA', volte: 1, proposta: { stato: 'ACCETTATA', turni: [] } })).toBe('accettata');
    expect(testoBozza({ tipo: 'NUOVA', volte: 1, proposta: { stato: 'ACCETTATA', turni: ['a'] } })).toBe('accettata');
  });

  it('una bozza di riconferma senza turni è «bozza · turno da assegnare»', () => {
    expect(testoBozza({ tipo: 'RICONFERMA', volte: 1, proposta: { stato: 'BOZZA', turni: [] } })).toBe('bozza · turno da assegnare');
  });

  it('una bozza con meno turni delle volte dice «bozza 1 di 2»', () => {
    expect(testoBozza({ tipo: 'NUOVA', volte: 2, proposta: { stato: 'BOZZA', turni: ['a'] } })).toBe('bozza 1 di 2');
    expect(testoBozza({ tipo: 'NUOVA', volte: 3, proposta: { stato: 'BOZZA', turni: ['a', 'b'] } })).toBe('bozza 2 di 3');
    expect(testoBozza({ tipo: 'RICONFERMA', volte: 2, proposta: { stato: 'BOZZA', turni: ['a'] } })).toBe('bozza 1 di 2');
  });

  it('una bozza completa dice solo «bozza»', () => {
    expect(testoBozza({ tipo: 'NUOVA', volte: 1, proposta: { stato: 'BOZZA', turni: ['a'] } })).toBe('bozza');
    expect(testoBozza({ tipo: 'NUOVA', volte: 2, proposta: { stato: 'BOZZA', turni: ['a', 'b'] } })).toBe('bozza');
    expect(testoBozza({ tipo: 'RICONFERMA', volte: 1, proposta: { stato: 'BOZZA', turni: ['a'] } })).toBe('bozza');
  });
});

// ── serveSoprannumero ───────────────────────────────────────────────────────────────────────────────────────

describe('serveSoprannumero', () => {
  it('è vero se c\'è un avviso di turno pieno', () => {
    expect(serveSoprannumero([{ tipo: 'TURNO_PIENO' }])).toBe(true);
    expect(serveSoprannumero([{ tipo: 'TURNO_NON_SCELTO' }, { tipo: 'TURNO_PIENO' }, { tipo: 'SCAVALCAMENTO' }])).toBe(true);
  });

  it('è falso senza avvisi o con altri avvisi', () => {
    expect(serveSoprannumero([])).toBe(false);
    expect(serveSoprannumero([{ tipo: 'LIVELLO_ETA' }, { tipo: 'LIVELLO_ESITO' }, { tipo: 'FRATELLI_ORARI' }, { tipo: 'TURNO_NON_SCELTO' }, { tipo: 'SCAVALCAMENTO' }])).toBe(false);
  });
});

// ── segmentiPosti ───────────────────────────────────────────────────────────────────────────────────────────

describe('segmentiPosti', () => {
  const base = { postiTurno: 8, tenuti: 0, continuano: 3, proposte: 2, bozze: 1, liberi: 2 };

  it('senza limite non ci sono segmenti: null', () => {
    expect(segmentiPosti({ postiTurno: null, tenuti: 0, continuano: 3, proposte: 0, bozze: 0, liberi: null })).toBeNull();
  });

  it('con posti liberi, nessuno oltre', () => {
    expect(segmentiPosti(base)).toEqual({ continuano: 3, proposte: 2, bozze: 1, liberi: 2, tenuti: 0, oltre: 0 });
  });

  it('un turno pieno ha liberi 0 e oltre 0', () => {
    expect(segmentiPosti({ ...base, liberi: 0, continuano: 5 })).toEqual({ continuano: 5, proposte: 2, bozze: 1, liberi: 0, tenuti: 0, oltre: 0 });
  });

  it('oltre i posti: liberi mai negativo, il di più va in oltre', () => {
    const s = segmentiPosti({ ...base, continuano: 6, proposte: 2, bozze: 2, liberi: -2 });
    expect(s).toEqual({ continuano: 6, proposte: 2, bozze: 2, liberi: 0, tenuti: 0, oltre: 2 });
    expect(segmentiPosti({ ...base, liberi: -1 })?.oltre).toBe(1);
  });

  it('i posti tenuti per i passaggi restano un segmento a parte', () => {
    expect(segmentiPosti({ postiTurno: 8, tenuti: 2, continuano: 3, proposte: 1, bozze: 0, liberi: 2 })).toEqual({ continuano: 3, proposte: 1, bozze: 0, liberi: 2, tenuti: 2, oltre: 0 });
  });
});

// ── testoLiberi / testoSottoTurno / testoTenuti ─────────────────────────────────────────────────────────────

describe('testoLiberi', () => {
  it('senza limite', () => {
    expect(testoLiberi({ liberi: null })).toBe('senza limite');
  });

  it('singolare e plurale', () => {
    expect(testoLiberi({ liberi: 1 })).toBe('1 libero');
    expect(testoLiberi({ liberi: 3 })).toBe('3 liberi');
    expect(testoLiberi({ liberi: 12 })).toBe('12 liberi');
  });

  it('pieno e oltre i posti', () => {
    expect(testoLiberi({ liberi: 0 })).toBe('pieno');
    expect(testoLiberi({ liberi: -2 })).toBe('pieno · 2 oltre');
    expect(testoLiberi({ liberi: -1 })).toBe('pieno · 1 oltre');
  });
});

describe('testoSottoTurno', () => {
  it('posti e chi continua, al plurale e al singolare', () => {
    expect(testoSottoTurno({ postiTurno: 8, continuano: 5 })).toBe('di 8 · 5 continuano');
    expect(testoSottoTurno({ postiTurno: 8, continuano: 1 })).toBe('di 8 · 1 continua');
  });

  it('nessuno che continua: solo i posti', () => {
    expect(testoSottoTurno({ postiTurno: 8, continuano: 0 })).toBe('di 8');
  });

  it('senza limite: solo chi continua, o niente', () => {
    expect(testoSottoTurno({ postiTurno: null, continuano: 5 })).toBe('5 continuano');
    expect(testoSottoTurno({ postiTurno: null, continuano: 0 })).toBe('');
  });
});

describe('testoTenuti', () => {
  it('niente posti tenuti: vuoto', () => {
    expect(testoTenuti({ postiCampagna: 8, tenuti: 0 })).toBe('');
    expect(testoTenuti({ postiCampagna: null, tenuti: 0 })).toBe('');
  });

  it('plurale', () => {
    expect(testoTenuti({ postiCampagna: 6, tenuti: 2 })).toBe('6 per la campagna, 2 tenuti per i passaggi');
    expect(testoTenuti({ postiCampagna: 0, tenuti: 8 })).toBe('0 per la campagna, 8 tenuti per i passaggi');
  });

  it('singolare', () => {
    expect(testoTenuti({ postiCampagna: 7, tenuti: 1 })).toBe('7 per la campagna, 1 tenuto per i passaggi');
  });
});

// ── toccaA ──────────────────────────────────────────────────────────────────────────────────────────────────

describe('toccaA', () => {
  it('prende le righe che hanno il turno tra le preferenze, nell\'ordine dato, con la loro scelta', () => {
    const righe = [
      riga('r1', { preferenze: ['b', 'a'] }),
      riga('r2', { preferenze: ['a'] }),
      riga('r3', { preferenze: ['z'] }),
    ];
    const t = toccaA('a', righe);
    expect(ids(t.primi)).toEqual(['r1', 'r2']);
    expect(t.primi.map((x) => x.scelta)).toEqual([2, 1]);
    expect(t.altri).toBe(0);
  });

  it('con «qualsiasi turno» la riga va bene e la sua scelta è null', () => {
    const t = toccaA('a', [riga('r1', { qualsiasiTurno: true }), riga('r2', { preferenze: ['a'] })]);
    expect(ids(t.primi)).toEqual(['r1', 'r2']);
    expect(t.primi.map((x) => x.scelta)).toEqual([null, 1]);
  });

  it('chi ha rifiutato il turno non c\'è, nemmeno con «qualsiasi turno»', () => {
    const t = toccaA('a', [
      riga('r1', { qualsiasiTurno: true, turniEsclusi: ['a'] }),
      riga('r2', { preferenze: ['a'], turniEsclusi: ['a'] }),
      riga('r3', { qualsiasiTurno: true, turniEsclusi: ['b'] }),
    ]);
    expect(ids(t.primi)).toEqual(['r3']);
  });

  it('chi ha già quel turno nella proposta non c\'è', () => {
    const t = toccaA('a', [
      riga('r1', { preferenze: ['a'], volte: 2, proposta: { stato: 'BOZZA', turni: ['a'] } }),
      riga('r2', { preferenze: ['a'], volte: 2, proposta: { stato: 'BOZZA', turni: ['b'] } }),
    ]);
    expect(ids(t.primi)).toEqual(['r2']);
  });

  it('una bozza completa (tanti turni quante le volte) è esclusa; una incompleta resta', () => {
    const t = toccaA('a', [
      riga('r1', { preferenze: ['a'], volte: 1, proposta: { stato: 'BOZZA', turni: ['b'] } }),
      riga('r2', { preferenze: ['a'], volte: 2, proposta: { stato: 'BOZZA', turni: ['b'] } }),
      riga('r3', { preferenze: ['a'], volte: 2, proposta: { stato: 'BOZZA', turni: ['b', 'c'] } }),
      riga('r4', { preferenze: ['a'], volte: 1, proposta: null }),
    ]);
    expect(ids(t.primi)).toEqual(['r2', 'r4']);
  });

  it('una riconferma con la bozza senza turni resta (posto nel livello)', () => {
    const t = toccaA('a', [riga('r1', { preferenze: ['a'], volte: 1, proposta: { stato: 'BOZZA', turni: [] } })]);
    expect(ids(t.primi)).toEqual(['r1']);
  });

  it('solo le righe assegnabili o da iscrivere', () => {
    const t = toccaA('a', [
      riga('r1', { preferenze: ['a'], assegnabile: false, daIscrivere: false }),
      riga('r2', { preferenze: ['a'], assegnabile: false, daIscrivere: true }),
      riga('r3', { preferenze: ['a'], assegnabile: true, daIscrivere: false }),
    ]);
    expect(ids(t.primi)).toEqual(['r2', 'r3']);
  });

  it('di base mostra i primi due e conta gli altri', () => {
    const righe = [1, 2, 3, 4, 5].map((n) => riga('r' + n, { preferenze: ['a'] }));
    const t = toccaA('a', righe);
    expect(ids(t.primi)).toEqual(['r1', 'r2']);
    expect(t.altri).toBe(3);
  });

  it('il numero dei primi si sceglie', () => {
    const righe = [1, 2, 3, 4, 5].map((n) => riga('r' + n, { preferenze: ['a'] }));
    const t = toccaA('a', righe, 4);
    expect(ids(t.primi)).toEqual(['r1', 'r2', 'r3', 'r4']);
    expect(t.altri).toBe(1);
    expect(toccaA('a', righe, 10)).toEqual({ primi: expect.any(Array), altri: 0 });
    expect(toccaA('a', righe, 10).primi).toHaveLength(5);
    expect(toccaA('a', righe, 0).altri).toBe(5);
  });

  it('non conta come «altri» chi non è tra i candidati', () => {
    const righe = [riga('r1', { preferenze: ['a'] }), riga('r2', { preferenze: ['z'] }), riga('r3', { preferenze: ['a'] }), riga('r4', { preferenze: ['a'] })];
    const t = toccaA('a', righe, 1);
    expect(ids(t.primi)).toEqual(['r1']);
    expect(t.altri).toBe(2);
  });

  it('nessuna riga: nessun candidato', () => {
    expect(toccaA('a', [])).toEqual({ primi: [], altri: 0 });
    expect(toccaA('a', [riga('r1', { preferenze: ['z'] })])).toEqual({ primi: [], altri: 0 });
  });

  it('l\'ordine è quello dato, non quello della scelta', () => {
    const t = toccaA('a', [riga('r1', { preferenze: ['x', 'y', 'a'] }), riga('r2', { preferenze: ['a'] })]);
    expect(ids(t.primi)).toEqual(['r1', 'r2']);
    expect(t.primi.map((x) => x.scelta)).toEqual([3, 1]);
  });
});

// ── daInviare ───────────────────────────────────────────────────────────────────────────────────────────────

describe('daInviare', () => {
  const r = (richiestaId: string, assegnabile: boolean, bozzaCompleta: boolean, stato: string | null) => ({
    richiestaId,
    assegnabile,
    bozzaCompleta,
    proposta: stato ? { stato } : null,
  });

  it('dà gli id delle righe assegnabili con bozza completa e proposta in bozza, nell\'ordine dato', () => {
    expect(daInviare([r('r3', true, true, 'BOZZA'), r('r1', true, true, 'BOZZA'), r('r2', true, true, 'BOZZA')])).toEqual(['r3', 'r1', 'r2']);
  });

  it('esclude le bozze incomplete', () => {
    expect(daInviare([r('r1', true, false, 'BOZZA'), r('r2', true, true, 'BOZZA')])).toEqual(['r2']);
  });

  it('esclude le righe non assegnabili', () => {
    expect(daInviare([r('r1', false, true, 'BOZZA'), r('r2', true, true, 'BOZZA')])).toEqual(['r2']);
  });

  it('esclude chi ha già una proposta aperta o accettata, o nessuna proposta', () => {
    expect(daInviare([r('r1', true, true, 'APERTA'), r('r2', true, true, 'ACCETTATA'), r('r3', true, true, null), r('r4', true, true, 'BOZZA')])).toEqual(['r4']);
  });

  it('nessuna riga: nessun id', () => {
    expect(daInviare([])).toEqual([]);
  });
});

// ── mancaNeiPosti ───────────────────────────────────────────────────────────────────────────────────────────

describe('mancaNeiPosti', () => {
  const NUMERO = 'Scrivi un numero intero da 0 in su.';

  it('vuoto o di soli spazi torna ai posti del turno: nessun errore', () => {
    expect(mancaNeiPosti('', 8)).toBeNull();
    expect(mancaNeiPosti('   ', 8)).toBeNull();
    expect(mancaNeiPosti('', null)).toBeNull();
  });

  it('un intero da 0 fino ai posti del turno va bene', () => {
    expect(mancaNeiPosti('0', 8)).toBeNull();
    expect(mancaNeiPosti('6', 8)).toBeNull();
    expect(mancaNeiPosti('8', 8)).toBeNull();
  });

  it('gli spazi attorno al numero non contano', () => {
    expect(mancaNeiPosti(' 6 ', 8)).toBeNull();
    expect(mancaNeiPosti(' 9 ', 8)).toBe('Al massimo 8: sono i posti del turno.');
  });

  it('un decimale non va bene', () => {
    expect(mancaNeiPosti('2.5', 8)).toBe(NUMERO);
    expect(mancaNeiPosti('2,5', 8)).toBe(NUMERO);
  });

  it('un testo non va bene', () => {
    expect(mancaNeiPosti('abc', 8)).toBe(NUMERO);
    expect(mancaNeiPosti('3 posti', 8)).toBe(NUMERO);
    expect(mancaNeiPosti('abc', null)).toBe(NUMERO);
  });

  it('un negativo non va bene', () => {
    expect(mancaNeiPosti('-1', 8)).toBe(NUMERO);
    expect(mancaNeiPosti('-1', null)).toBe(NUMERO);
  });

  it('oltre i posti del turno: dice quanti sono', () => {
    expect(mancaNeiPosti('9', 8)).toBe('Al massimo 8: sono i posti del turno.');
    expect(mancaNeiPosti('100', 12)).toBe('Al massimo 12: sono i posti del turno.');
  });

  it('senza limite nel turno, qualsiasi intero da 0 va bene', () => {
    expect(mancaNeiPosti('0', null)).toBeNull();
    expect(mancaNeiPosti('250', null)).toBeNull();
  });

  it('un turno con 0 posti ammette solo 0', () => {
    expect(mancaNeiPosti('0', 0)).toBeNull();
    expect(mancaNeiPosti('1', 0)).toBe('Al massimo 0: sono i posti del turno.');
  });
});
