import { describe, expect, it } from 'vitest';
import {
  fasce,
  indirizzoGraduatoria,
  leggiIndirizzoGraduatoria,
  mancaPerRegistrare,
  normalizzaCodice,
  ordinale,
  testoPosizione,
  testoPreferenze,
  toccaTurno,
  ultimaEntroIPosti,
} from './graduatoria';

/**
 * Scritto dalla specifica (brief «Campagne · fase 2», sezione `lib/graduatoria.ts`), non dal codice: funzioni pure,
 * niente Svelte e niente `api`. I nomi delle categorie e le posizioni li dà il server: qui non si calcolano.
 */

// ── toccaTurno ──────────────────────────────────────────────────────────────────────────────────────────────

describe('toccaTurno', () => {
  it('aggiunge in fondo un turno che non c\'è', () => {
    expect(toccaTurno([], 'a')).toEqual(['a']);
    expect(toccaTurno(['a'], 'b')).toEqual(['a', 'b']);
  });

  it('toccando in ordine si ottengono la 1ª, la 2ª, la 3ª scelta', () => {
    let scelti: string[] = [];
    for (const id of ['x', 'y', 'z']) scelti = toccaTurno(scelti, id);
    expect(scelti).toEqual(['x', 'y', 'z']);
  });

  it('toglie un turno che c\'è e gli altri tengono l\'ordine', () => {
    expect(toccaTurno(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
    expect(toccaTurno(['a', 'b', 'c'], 'a')).toEqual(['b', 'c']);
    expect(toccaTurno(['a', 'b', 'c'], 'c')).toEqual(['a', 'b']);
    expect(toccaTurno(['a'], 'a')).toEqual([]);
  });

  it('dopo aver tolto un turno, rimetterlo lo porta in fondo', () => {
    expect(toccaTurno(toccaTurno(['a', 'b', 'c'], 'a'), 'a')).toEqual(['b', 'c', 'a']);
  });

  it('non cambia l\'array in ingresso e ne restituisce uno nuovo', () => {
    const ingresso = ['a', 'b'];
    const dopoAggiunta = toccaTurno(ingresso, 'c');
    const dopoRimozione = toccaTurno(ingresso, 'a');
    expect(ingresso).toEqual(['a', 'b']);
    expect(dopoAggiunta).not.toBe(ingresso);
    expect(dopoRimozione).not.toBe(ingresso);
  });
});

// ── ordinale ────────────────────────────────────────────────────────────────────────────────────────────────

describe('ordinale', () => {
  it.each([
    [1, '1ª'], [2, '2ª'], [3, '3ª'], [10, '10ª'], [11, '11ª'], [21, '21ª'], [100, '100ª'],
  ])('%i → %s', (n, atteso) => expect(ordinale(n)).toBe(atteso));
});

// ── normalizzaCodice ────────────────────────────────────────────────────────────────────────────────────────

describe('normalizzaCodice', () => {
  it('maiuscole, niente spazi, trattino prima degli ultimi 6 caratteri', () => {
    expect(normalizzaCodice(' isc27 k7qh4m ')).toBe('ISC27-K7QH4M');
  });

  it('un codice già a posto resta com\'è (anche scritto in minuscolo)', () => {
    expect(normalizzaCodice('ISC27-K7QH4M')).toBe('ISC27-K7QH4M');
    expect(normalizzaCodice('isc27-k7qh4m')).toBe('ISC27-K7QH4M');
  });

  it('senza trattino il trattino si rimette', () => {
    expect(normalizzaCodice('ISC27K7QH4M')).toBe('ISC27-K7QH4M');
  });

  it('i trattini e gli spazi in mezzo spariscono tutti', () => {
    expect(normalizzaCodice('ISC-27-K7QH4M')).toBe('ISC27-K7QH4M');
    expect(normalizzaCodice('  i s c 2 7 - k 7 q h 4 m ')).toBe('ISC27-K7QH4M');
    expect(normalizzaCodice('isc27--k7qh4m')).toBe('ISC27-K7QH4M');
  });

  it('con 6 caratteri o meno non c\'è prefisso e non c\'è trattino: si cerca per finale', () => {
    expect(normalizzaCodice('k7qh4m')).toBe('K7QH4M');
    expect(normalizzaCodice(' k7q-h4m ')).toBe('K7QH4M');
    expect(normalizzaCodice('k7q')).toBe('K7Q');
    expect(normalizzaCodice('a')).toBe('A');
  });

  it('con 7 caratteri il prefisso è di uno solo', () => {
    expect(normalizzaCodice('abcdefg')).toBe('A-BCDEFG');
  });

  it('vuoto o solo spazi e trattini dà una stringa vuota', () => {
    expect(normalizzaCodice('')).toBe('');
    expect(normalizzaCodice('   ')).toBe('');
    expect(normalizzaCodice(' - - ')).toBe('');
  });

  it('è idempotente', () => {
    for (const s of [' isc27 k7qh4m ', 'k7qh4m', 'abcdefg', '']) {
      expect(normalizzaCodice(normalizzaCodice(s))).toBe(normalizzaCodice(s));
    }
  });
});

// ── fasce ───────────────────────────────────────────────────────────────────────────────────────────────────

type R = { id: string; categoria: { indice: number; nome: string } };
const riga = (id: string, indice: number, nome = `Categoria ${indice}`): R => ({ id, categoria: { indice, nome } });

describe('fasce', () => {
  it('lista vuota: nessuna fascia', () => {
    expect(fasce<R>([])).toEqual([]);
  });

  it('raggruppa le righe consecutive con la stessa categoria, nell\'ordine dato', () => {
    const righe = [riga('a', 1, 'Frequentava prima'), riga('b', 1, 'Frequentava prima'), riga('c', 2, 'Fratello o sorella'), riga('d', 3, 'Ordine di arrivo'), riga('e', 3, 'Ordine di arrivo')];
    const f = fasce(righe);
    expect(f.map((x) => x.indice)).toEqual([1, 2, 3]);
    expect(f.map((x) => x.nome)).toEqual(['Frequentava prima', 'Fratello o sorella', 'Ordine di arrivo']);
    expect(f.map((x) => x.righe.map((r) => r.id))).toEqual([['a', 'b'], ['c'], ['d', 'e']]);
  });

  it('una sola categoria dà una sola fascia con tutte le righe', () => {
    const f = fasce([riga('a', 4), riga('b', 4), riga('c', 4)]);
    expect(f).toHaveLength(1);
    expect(f[0].righe.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('una riga sola dà una fascia sola', () => {
    expect(fasce([riga('a', 2)])).toEqual([{ indice: 2, nome: 'Categoria 2', righe: [riga('a', 2)] }]);
  });

  it('se lo stesso indice ricompare più avanti nasce una fascia nuova (il server ordina già, il client non riordina)', () => {
    const f = fasce([riga('a', 1), riga('b', 2), riga('c', 1)]);
    expect(f.map((x) => x.indice)).toEqual([1, 2, 1]);
    expect(f.map((x) => x.righe.map((r) => r.id))).toEqual([['a'], ['b'], ['c']]);
  });

  it('non ordina per indice: tiene l\'ordine in cui arrivano', () => {
    const f = fasce([riga('a', 3), riga('b', 1)]);
    expect(f.map((x) => x.indice)).toEqual([3, 1]);
  });

  it('niente fasce vuote', () => {
    for (const x of fasce([riga('a', 1), riga('b', 2), riga('c', 2), riga('d', 1)])) expect(x.righe.length).toBeGreaterThan(0);
  });

  it('conserva gli altri campi delle righe e non cambia l\'ingresso', () => {
    const righe = [{ ...riga('a', 1), codice: 'ISC27-AAAAAA' }, { ...riga('b', 2), codice: 'ISC27-BBBBBB' }];
    const copia = JSON.parse(JSON.stringify(righe));
    const f = fasce(righe);
    expect(f[0].righe[0].codice).toBe('ISC27-AAAAAA');
    expect(f[1].righe[0].codice).toBe('ISC27-BBBBBB');
    expect(righe).toEqual(copia);
  });
});

// ── ultimaEntroIPosti ───────────────────────────────────────────────────────────────────────────────────────

describe('ultimaEntroIPosti', () => {
  const e = (...v: boolean[]) => v.map((entroIPosti) => ({ entroIPosti }));

  it('nessuna riga dentro: −1', () => {
    expect(ultimaEntroIPosti(e(false, false, false))).toBe(-1);
  });

  it('lista vuota: −1', () => {
    expect(ultimaEntroIPosti([])).toBe(-1);
  });

  it('tutte dentro: l\'indice dell\'ultima', () => {
    expect(ultimaEntroIPosti(e(true, true, true))).toBe(2);
    expect(ultimaEntroIPosti(e(true))).toBe(0);
  });

  it('in mezzo: l\'indice dell\'ultima che è dentro', () => {
    expect(ultimaEntroIPosti(e(true, true, false, false))).toBe(1);
    expect(ultimaEntroIPosti(e(true, false, false))).toBe(0);
  });

  it('con una scaduta (false) tra due dentro conta l\'ultima dentro, non la prima uscita', () => {
    expect(ultimaEntroIPosti(e(false, true, false, true, false))).toBe(3);
  });
});

// ── testoPosizione ──────────────────────────────────────────────────────────────────────────────────────────

describe('testoPosizione', () => {
  it('senza posizione, niente testo', () => {
    expect(testoPosizione(null, 23, true, null)).toBe('');
    expect(testoPosizione(null, 23, false, '2027-06-30')).toBe('');
  });

  it('definitiva: «4ª di 23», con o senza data di chiusura', () => {
    expect(testoPosizione(4, 23, true, null)).toBe('4ª di 23');
    expect(testoPosizione(4, 23, true, '2027-06-30')).toBe('4ª di 23');
  });

  it('non definitiva con la chiusura: indicativa fino a quel giorno (GG/MM/AAAA)', () => {
    expect(testoPosizione(4, 23, false, '2027-06-30')).toBe('4ª di 23, indicativa fino al 30/06/2027');
  });

  it('non definitiva senza chiusura: «indicativa» e basta', () => {
    expect(testoPosizione(4, 23, false, null)).toBe('4ª di 23, indicativa');
  });

  it('la data a fine anno e a inizio anno non sbaglia giorno', () => {
    expect(testoPosizione(1, 1, false, '2027-12-31')).toBe('1ª di 1, indicativa fino al 31/12/2027');
    expect(testoPosizione(1, 1, false, '2028-01-01')).toBe('1ª di 1, indicativa fino al 01/01/2028');
  });

  it('i giorni e i mesi a una cifra hanno lo zero davanti', () => {
    expect(testoPosizione(10, 12, false, '2027-03-05')).toBe('10ª di 12, indicativa fino al 05/03/2027');
  });

  it('il 29 febbraio di un anno bisestile resta il 29', () => {
    expect(testoPosizione(2, 5, false, '2028-02-29')).toBe('2ª di 5, indicativa fino al 29/02/2028');
  });
});

// ── testoPreferenze ─────────────────────────────────────────────────────────────────────────────────────────

describe('testoPreferenze', () => {
  it('«qualsiasi turno» vince su tutto, anche se ci sono preferenze', () => {
    expect(testoPreferenze([], true)).toBe('qualsiasi turno');
    expect(testoPreferenze([{ giornoSettimana: 1, inizio: '17:45' }], true)).toBe('qualsiasi turno');
  });

  it('nessuna preferenza e non «qualsiasi»: stringa vuota', () => {
    expect(testoPreferenze([], false)).toBe('');
  });

  it('una preferenza: «1 lun 17:45»', () => {
    expect(testoPreferenze([{ giornoSettimana: 1, inizio: '17:45' }], false)).toBe('1 lun 17:45');
  });

  it('due preferenze separate da « · »', () => {
    expect(testoPreferenze([{ giornoSettimana: 1, inizio: '17:45' }, { giornoSettimana: 4, inizio: '17:45' }], false)).toBe('1 lun 17:45 · 2 gio 17:45');
  });

  it('tre preferenze: numerate nell\'ordine dato, non per giorno', () => {
    expect(
      testoPreferenze([
        { giornoSettimana: 6, inizio: '09:00' },
        { giornoSettimana: 2, inizio: '18:30' },
        { giornoSettimana: 7, inizio: '10:15' },
      ], false),
    ).toBe('1 sab 09:00 · 2 mar 18:30 · 3 dom 10:15');
  });
});

// ── mancaPerRegistrare ──────────────────────────────────────────────────────────────────────────────────────

type Modulo = Parameters<typeof mancaPerRegistrare>[0];
const completo = (extra: Partial<Modulo> = {}): Modulo => ({
  persona: true, corsoId: 'corso-1', volte: 1, preferenze: ['t1'], qualsiasiTurno: false, canale: 'SPORTELLO', arrivataNelPassato: false, nota: '', ...extra,
});

describe('mancaPerRegistrare', () => {
  it('un modulo completo non ha niente che manca', () => {
    expect(mancaPerRegistrare(completo())).toBeNull();
  });

  it('senza persona: «Scegli chi frequenta.»', () => {
    expect(mancaPerRegistrare(completo({ persona: false }))).toBe('Scegli chi frequenta.');
  });

  it('senza corso: «Scegli il corso.»', () => {
    expect(mancaPerRegistrare(completo({ corsoId: null }))).toBe('Scegli il corso.');
  });

  it('senza turni e senza «qualsiasi»: un turno al singolare', () => {
    expect(mancaPerRegistrare(completo({ preferenze: [] }))).toBe('Tocca almeno 1 turno, o scegli «Qualsiasi turno».');
  });

  it('con più volte a settimana: tanti turni al plurale', () => {
    expect(mancaPerRegistrare(completo({ volte: 2, preferenze: [] }))).toBe('Tocca almeno 2 turni, o scegli «Qualsiasi turno».');
    expect(mancaPerRegistrare(completo({ volte: 3, preferenze: ['t1'] }))).toBe('Tocca almeno 3 turni, o scegli «Qualsiasi turno».');
  });

  it('con i turni giusti per le volte non manca niente; con più turni del necessario neppure', () => {
    expect(mancaPerRegistrare(completo({ volte: 2, preferenze: ['t1', 't2'] }))).toBeNull();
    expect(mancaPerRegistrare(completo({ volte: 1, preferenze: ['t1', 't2'] }))).toBeNull();
  });

  it('«Qualsiasi turno» non chiede preferenze, nemmeno con più volte', () => {
    expect(mancaPerRegistrare(completo({ qualsiasiTurno: true, preferenze: [] }))).toBeNull();
    expect(mancaPerRegistrare(completo({ qualsiasiTurno: true, preferenze: [], volte: 3 }))).toBeNull();
  });

  it('senza canale: «Scegli il canale.»', () => {
    expect(mancaPerRegistrare(completo({ canale: null }))).toBe('Scegli il canale.');
  });

  it('arrivo nel passato senza nota: va scritta', () => {
    expect(mancaPerRegistrare(completo({ arrivataNelPassato: true, nota: '' }))).toBe('Scrivi una nota: la data di arrivo è nel passato.');
  });

  it('una nota di soli spazi vale come vuota', () => {
    expect(mancaPerRegistrare(completo({ arrivataNelPassato: true, nota: '    ' }))).toBe('Scrivi una nota: la data di arrivo è nel passato.');
    expect(mancaPerRegistrare(completo({ arrivataNelPassato: true, nota: ' \t\n ' }))).toBe('Scrivi una nota: la data di arrivo è nel passato.');
  });

  it('arrivo nel passato con la nota: a posto', () => {
    expect(mancaPerRegistrare(completo({ arrivataNelPassato: true, nota: 'Email letta il giorno dopo' }))).toBeNull();
  });

  it('senza arrivo nel passato la nota è facoltativa, anche vuota o di spazi', () => {
    expect(mancaPerRegistrare(completo({ arrivataNelPassato: false, nota: '' }))).toBeNull();
    expect(mancaPerRegistrare(completo({ arrivataNelPassato: false, nota: '   ' }))).toBeNull();
  });

  it('300 caratteri vanno bene, 301 sono troppi', () => {
    expect(mancaPerRegistrare(completo({ nota: 'x'.repeat(300) }))).toBeNull();
    expect(mancaPerRegistrare(completo({ nota: 'x'.repeat(301) }))).toBe('La nota è troppo lunga (massimo 300 caratteri).');
  });

  it('nel passato e con una nota troppo lunga: non manca la nota, ma è troppo lunga', () => {
    expect(mancaPerRegistrare(completo({ arrivataNelPassato: true, nota: 'x'.repeat(301) }))).toBe('La nota è troppo lunga (massimo 300 caratteri).');
  });

  describe('l\'ordine dei problemi', () => {
    const tutto = completo({ persona: false, corsoId: null, preferenze: [], canale: null, arrivataNelPassato: true, nota: '' });

    it('prima la persona', () => {
      expect(mancaPerRegistrare(tutto)).toBe('Scegli chi frequenta.');
    });
    it('poi il corso', () => {
      expect(mancaPerRegistrare({ ...tutto, persona: true })).toBe('Scegli il corso.');
    });
    it('poi i turni', () => {
      expect(mancaPerRegistrare({ ...tutto, persona: true, corsoId: 'c' })).toBe('Tocca almeno 1 turno, o scegli «Qualsiasi turno».');
    });
    it('poi il canale', () => {
      expect(mancaPerRegistrare({ ...tutto, persona: true, corsoId: 'c', qualsiasiTurno: true })).toBe('Scegli il canale.');
    });
    it('poi la nota dell\'arrivo nel passato', () => {
      expect(mancaPerRegistrare({ ...tutto, persona: true, corsoId: 'c', qualsiasiTurno: true, canale: 'EMAIL' })).toBe('Scrivi una nota: la data di arrivo è nel passato.');
    });
    it('e per ultima la nota troppo lunga', () => {
      expect(mancaPerRegistrare({ ...tutto, persona: true, corsoId: 'c', qualsiasiTurno: true, canale: 'EMAIL', nota: 'x'.repeat(301) })).toBe('La nota è troppo lunga (massimo 300 caratteri).');
    });
  });
});

// ── leggiIndirizzoGraduatoria / indirizzoGraduatoria ────────────────────────────────────────────────────────

describe('leggiIndirizzoGraduatoria', () => {
  it('la graduatoria di una campagna, senza corso né richiesta', () => {
    expect(leggiIndirizzoGraduatoria('#/campagne/abc/graduatoria')).toEqual({ id: 'abc', pagina: 'graduatoria', corso: null, richiesta: null });
  });

  it('con il corso e con la richiesta', () => {
    expect(leggiIndirizzoGraduatoria('#/campagne/abc/graduatoria?corso=c1&richiesta=r9')).toEqual({ id: 'abc', pagina: 'graduatoria', corso: 'c1', richiesta: 'r9' });
  });

  it('con il solo corso o la sola richiesta', () => {
    expect(leggiIndirizzoGraduatoria('#/campagne/abc/graduatoria?corso=c1')).toEqual({ id: 'abc', pagina: 'graduatoria', corso: 'c1', richiesta: null });
    expect(leggiIndirizzoGraduatoria('#/campagne/abc/graduatoria?richiesta=r9')).toEqual({ id: 'abc', pagina: 'graduatoria', corso: null, richiesta: 'r9' });
  });

  it('l\'ordine dei parametri non conta', () => {
    expect(leggiIndirizzoGraduatoria('#/campagne/abc/graduatoria?richiesta=r9&corso=c1')).toEqual({ id: 'abc', pagina: 'graduatoria', corso: 'c1', richiesta: 'r9' });
  });

  it('la pagina stampabile dei criteri', () => {
    expect(leggiIndirizzoGraduatoria('#/campagne/abc/criteri')).toEqual({ id: 'abc', pagina: 'criteri', corso: null, richiesta: null });
  });

  it('ogni altro indirizzo è null: le pagine della fase 1 restano di leggiIndirizzoCampagne', () => {
    expect(leggiIndirizzoGraduatoria('#/campagne')).toBeNull();
    expect(leggiIndirizzoGraduatoria('#/campagne/abc')).toBeNull();
    expect(leggiIndirizzoGraduatoria('#/campagne/abc/riconferme')).toBeNull();
    expect(leggiIndirizzoGraduatoria('#/campagne/abc/riconferme?coda=scadute')).toBeNull();
    expect(leggiIndirizzoGraduatoria('#/cassa')).toBeNull();
    expect(leggiIndirizzoGraduatoria('#/')).toBeNull();
    expect(leggiIndirizzoGraduatoria('')).toBeNull();
  });
});

describe('indirizzoGraduatoria', () => {
  it('senza opzioni: l\'indirizzo nudo', () => {
    expect(indirizzoGraduatoria('abc')).toBe('#/campagne/abc/graduatoria');
    expect(indirizzoGraduatoria('abc', {})).toBe('#/campagne/abc/graduatoria');
  });

  it('con il corso', () => {
    expect(indirizzoGraduatoria('abc', { corso: 'c1' })).toBe('#/campagne/abc/graduatoria?corso=c1');
  });

  it('con la sola richiesta', () => {
    expect(indirizzoGraduatoria('abc', { richiesta: 'r9' })).toBe('#/campagne/abc/graduatoria?richiesta=r9');
  });

  it('con tutti e due, nell\'ordine corso poi richiesta', () => {
    expect(indirizzoGraduatoria('abc', { corso: 'c1', richiesta: 'r9' })).toBe('#/campagne/abc/graduatoria?corso=c1&richiesta=r9');
  });

  it('un valore non dato non compare nell\'indirizzo', () => {
    expect(indirizzoGraduatoria('abc', { corso: undefined, richiesta: 'r9' })).toBe('#/campagne/abc/graduatoria?richiesta=r9');
  });

  it('quello che si scrive si rilegge uguale', () => {
    for (const o of [{}, { corso: 'c1' }, { richiesta: 'r9' }, { corso: 'c1', richiesta: 'r9' }]) {
      const letto = leggiIndirizzoGraduatoria(indirizzoGraduatoria('abc', o));
      expect(letto).toEqual({ id: 'abc', pagina: 'graduatoria', corso: o.corso ?? null, richiesta: o.richiesta ?? null });
    }
  });
});
