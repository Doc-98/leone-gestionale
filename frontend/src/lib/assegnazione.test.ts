import { describe, expect, it } from 'vitest';
import {
  avvisiDellaRiga, avvisiVisibili, daInviare, indirizzoAssegnazione, leggiIndirizzoAssegnazione, letteraOccupante, mancaNeiPosti, riepilogoAssegnazione, riepilogoBreve, sceltaDelTurno, segmentiPosti, senzaSpezzare,
  serveSoprannumero, testoBozza, testoEsitoInvio, testoPostiSalvati, testoDelloInvio, testoInvia, testoLiberi, testoSottoTurno, testoTenuti, toccaA, turniDopoAssegna, turniDopoTogli,
} from './assegnazione';

describe('avvisiDellaRiga', () => {
  const f = { tipo: 'FRATELLI_ORARI', testo: 'Fratelli in orari diversi: Lia Modello è in Stella Marina mer 17:00.' };
  const e = { tipo: 'LIVELLO_ETA', testo: 'Età' };
  it('mostra una volta sola l\'avviso sui fratelli ripetuto sui turni', () => {
    expect(avvisiDellaRiga([e], { l1: [f], l2: [f] }, true)).toEqual([e, f]);
  });
  it('non lo duplica se la riga lo ha già e lo toglie con l\'opzione spenta', () => {
    expect(avvisiDellaRiga([f], { l1: [f] }, true)).toEqual([f]);
    expect(avvisiDellaRiga([e], { l1: [f] }, false)).toEqual([e]);
  });
});

describe('testoEsitoInvio', () => {
  const vuoto = { inviate: 0, aVoce: 0, nonInviate: 0, daChiamare: [] };
  it('dice cosa è successo: registrata, email non partita, da chiamare con il nome del bambino', () => {
    const r = testoEsitoInvio({ ...vuoto, nonInviate: 1, daChiamare: [{ richiestaId: 'r1', nome: 'Giulia Bassi' }] }, 'EMAIL', 2, 'proposta', { r1: 'Marco Prova' });
    expect(r.tipo).toBe('avviso');
    expect(r.testo).toBe('2 proposte registrate.\nEmail non partita: posta non configurata.\nDa chiamare: Giulia Bassi (per Marco Prova).');
  });
  it('tutto bene: ok, con le email partite', () => {
    expect(testoEsitoInvio({ ...vuoto, inviate: 1 }, 'EMAIL', 1, 'proposta', {})).toEqual({ tipo: 'ok', testo: '1 proposta registrata. 1 email inviata.' });
  });
  it('a voce, e senza ripetere il nome se coincide', () => {
    expect(testoEsitoInvio({ ...vuoto, aVoce: 2 }, 'A_VOCE', 2, 'riconferma', {}).testo).toBe('2 riconferme registrate. 2 famiglie avvisate a voce.');
    expect(testoEsitoInvio({ ...vuoto, daChiamare: [{ richiestaId: 'r1', nome: 'Marco Prova' }] }, 'EMAIL', 1, 'proposta', { r1: 'Marco Prova' }).testo).toContain('Da chiamare: Marco Prova.');
  });
});

describe('testi dei posti per i nuovi', () => {
  it('l\'esito: «sab 11:25: 6 posti per la campagna.»', () => {
    expect(testoPostiSalvati('sab 11:25', { postiCambiati: true, postiCampagna: 6 })).toBe('sab 11:25: 6 posti per la campagna.');
    expect(testoPostiSalvati('sab 11:25', { postiCambiati: false, postiCampagna: null })).toBe('sab 11:25: tornano i posti del turno.');
  });
});

describe('senzaSpezzare', () => {
  it('lega le parole di ogni pezzo e lascia liberi i punti attorno al «·»', () => {
    expect(senzaSpezzare('pieno · di 7 · 7 continuano')).toBe('pieno · di\u00a07 · 7\u00a0continuano');
  });
});

describe('indirizzi', () => {
  it('legge id (anche uuid), corso e richiesta in qualsiasi ordine', () => {
    expect(leggiIndirizzoAssegnazione('#/campagne/c1/assegnazione')).toEqual({ id: 'c1', corso: null, richiesta: null });
    expect(leggiIndirizzoAssegnazione('#/campagne/c1/assegnazione?corso=k2&richiesta=n1')).toEqual({ id: 'c1', corso: 'k2', richiesta: 'n1' });
    expect(leggiIndirizzoAssegnazione('#/campagne/c1/assegnazione?richiesta=n1&corso=k2')).toEqual({ id: 'c1', corso: 'k2', richiesta: 'n1' });
    expect(leggiIndirizzoAssegnazione('#/campagne/c1/assegnazione?richiesta=n1')).toEqual({ id: 'c1', corso: null, richiesta: 'n1' });
    expect(leggiIndirizzoAssegnazione('campagne/c1/assegnazione?corso=k2')).toEqual({ id: 'c1', corso: 'k2', richiesta: null });
    const id = '0b3f6c1e-8a52-4c1d-9a41-0a6f2d9e7c11';
    const corso = '7d1e0a44-5c3b-4a77-8e5f-2b9c6a1d3e08';
    expect(leggiIndirizzoAssegnazione(`#/campagne/${id}/assegnazione?corso=${corso}`)).toEqual({ id, corso, richiesta: null });
  });
  it('ogni altro indirizzo è null', () => {
    for (const h of ['', '#/', '#/campagne', '#/campagne/c1', '#/campagne/c1/graduatoria?corso=k1', '#/campagne/c1/assegnazione/x', '#/campagne/c1/richieste/assegnazione', '#/campagne//assegnazione', '#/clienti/c1/assegnazione', '#/piano'])
      expect(leggiIndirizzoAssegnazione(h), h).toBeNull();
  });
  it('lo scrive con corso e richiesta solo se dati, in quest\'ordine, ed è l\'inverso di leggi', () => {
    expect(indirizzoAssegnazione('c1')).toBe('#/campagne/c1/assegnazione');
    expect(indirizzoAssegnazione('c1', {})).toBe('#/campagne/c1/assegnazione');
    expect(indirizzoAssegnazione('c1', { corso: 'k2' })).toBe('#/campagne/c1/assegnazione?corso=k2');
    expect(indirizzoAssegnazione('c1', { richiesta: 'n1' })).toBe('#/campagne/c1/assegnazione?richiesta=n1');
    expect(indirizzoAssegnazione('c1', { richiesta: 'n1', corso: 'k2' })).toBe('#/campagne/c1/assegnazione?corso=k2&richiesta=n1');
    for (const o of [{}, { corso: 'k2' }, { richiesta: 'n1' }, { corso: 'k2', richiesta: 'n1' }]) {
      expect(leggiIndirizzoAssegnazione(indirizzoAssegnazione('c1', o))).toEqual({ id: 'c1', corso: o.corso ?? null, richiesta: o.richiesta ?? null });
    }
  });
});

describe('sceltaDelTurno', () => {
  const r = { preferenze: ['a', 'b'], qualsiasiTurno: false };
  it('è la posizione tra le preferenze, da 1, anche con qualsiasi turno se è tra le preferenze', () => {
    expect(sceltaDelTurno(r, 'a')).toBe(1);
    expect(sceltaDelTurno(r, 'b')).toBe(2);
    expect(sceltaDelTurno({ preferenze: ['a', 'b'], qualsiasiTurno: true }, 'b')).toBe(2);
  });
  it('non c\'è: null, anche con qualsiasi turno', () => {
    expect(sceltaDelTurno(r, 'z')).toBeNull();
    expect(sceltaDelTurno({ preferenze: [], qualsiasiTurno: false }, 'a')).toBeNull();
    expect(sceltaDelTurno({ preferenze: [], qualsiasiTurno: true }, 'a')).toBeNull();
    expect(sceltaDelTurno({ preferenze: ['a'], qualsiasiTurno: true }, 'z')).toBeNull();
  });
});

describe('turniDopoAssegna', () => {
  it('senza proposta o con proposta senza turni il turno è il primo', () => {
    expect(turniDopoAssegna({ volte: 1, proposta: null }, 'a')).toEqual({ turni: ['a'] });
    expect(turniDopoAssegna({ volte: 2, proposta: null }, 'a')).toEqual({ turni: ['a'] });
    expect(turniDopoAssegna({ volte: 1, proposta: { turni: [] } }, 'a')).toEqual({ turni: ['a'] });
  });
  it('già presente: invariati, stesso ordine', () => {
    expect(turniDopoAssegna({ volte: 2, proposta: { turni: ['b', 'a'] } }, 'a')).toEqual({ turni: ['b', 'a'] });
    expect(turniDopoAssegna({ volte: 1, proposta: { turni: ['a'] } }, 'a')).toEqual({ turni: ['a'] });
  });
  it('meno turni delle volte: in fondo', () => {
    expect(turniDopoAssegna({ volte: 2, proposta: { turni: ['a'] } }, 'b')).toEqual({ turni: ['a', 'b'] });
    expect(turniDopoAssegna({ volte: 3, proposta: { turni: ['a', 'b'] } }, 'c')).toEqual({ turni: ['a', 'b', 'c'] });
  });
  it('pieni con una volta: sostituisce', () => {
    expect(turniDopoAssegna({ volte: 1, proposta: { turni: ['a'] } }, 'b')).toEqual({ turni: ['b'] });
  });
  it('pieni con più volte: l\'errore dice quanti', () => {
    expect(turniDopoAssegna({ volte: 2, proposta: { turni: ['a', 'b'] } }, 'c')).toEqual({ errore: 'Ha già 2 turni: rimuovine uno prima.' });
    expect(turniDopoAssegna({ volte: 3, proposta: { turni: ['a', 'b', 'c'] } }, 'd')).toEqual({ errore: 'Ha già 3 turni: rimuovine uno prima.' });
  });
  it('non cambia l\'ingresso', () => {
    const turni = ['a'];
    const riga = { volte: 2, proposta: { turni } };
    const r = turniDopoAssegna(riga, 'b') as { turni: string[] };
    r.turni.push('x');
    expect(turni).toEqual(['a']);
    const gia = turniDopoAssegna(riga, 'a') as { turni: string[] };
    gia.turni.push('y');
    expect(turni).toEqual(['a']);
  });
});

describe('turniDopoTogli', () => {
  it('toglie il turno e tiene l\'ordine degli altri', () => {
    expect(turniDopoTogli(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
    expect(turniDopoTogli(['a', 'b', 'c'], 'a')).toEqual(['b', 'c']);
    expect(turniDopoTogli(['a', 'b', 'c'], 'c')).toEqual(['a', 'b']);
    expect(turniDopoTogli(['a'], 'a')).toEqual([]);
  });
  it('un turno che non c\'è: copia uguale; l\'ingresso non cambia', () => {
    const t = ['a'];
    const r = turniDopoTogli(t, 'z');
    expect(r).toEqual(['a']);
    expect(r).not.toBe(t);
    expect(turniDopoTogli([], 'a')).toEqual([]);
  });
});

describe('testoBozza', () => {
  const nuova = (stato: string, turni: string[], volte = 1) => ({ tipo: 'NUOVA' as const, volte, proposta: { stato, turni } });
  it('senza proposta niente', () => {
    expect(testoBozza({ tipo: 'NUOVA', volte: 1, proposta: null })).toBe('');
    expect(testoBozza({ tipo: 'RICONFERMA', volte: 1, proposta: null })).toBe('');
  });
  it('proposta aperta e accettata', () => {
    expect(testoBozza(nuova('APERTA', ['a']))).toBe('proposta');
    expect(testoBozza(nuova('ACCETTATA', ['a']))).toBe('accettata');
    expect(testoBozza({ tipo: 'RICONFERMA', volte: 1, proposta: { stato: 'ACCETTATA', turni: [] } })).toBe('accettata');
  });
  it('bozza completa, parziale, riconferma senza turni', () => {
    expect(testoBozza(nuova('BOZZA', ['a']))).toBe('bozza');
    expect(testoBozza(nuova('BOZZA', ['a'], 2))).toBe('bozza 1 di 2');
    expect(testoBozza(nuova('BOZZA', ['a', 'b'], 2))).toBe('bozza');
    expect(testoBozza({ tipo: 'RICONFERMA', volte: 1, proposta: { stato: 'BOZZA', turni: [] } })).toBe('bozza · turno da assegnare');
    expect(testoBozza({ tipo: 'RICONFERMA', volte: 1, proposta: { stato: 'BOZZA', turni: ['a'] } })).toBe('bozza');
    expect(testoBozza({ tipo: 'RICONFERMA', volte: 2, proposta: { stato: 'BOZZA', turni: ['a'] } })).toBe('bozza 1 di 2');
  });
  it('una nuova senza turni (non dovrebbe esserci) è «bozza 0 di 1»', () => {
    expect(testoBozza(nuova('BOZZA', []))).toBe('bozza 0 di 1');
  });
});

describe('serveSoprannumero', () => {
  it('c\'è un avviso TURNO_PIENO', () => {
    expect(serveSoprannumero([{ tipo: 'TURNO_NON_SCELTO' }, { tipo: 'TURNO_PIENO' }])).toBe(true);
    expect(serveSoprannumero([{ tipo: 'SCAVALCAMENTO' }])).toBe(false);
    expect(serveSoprannumero([])).toBe(false);
  });
});

describe('segmentiPosti', () => {
  const base = { postiTurno: 8, tenuti: 0, continuano: 5, proposte: 1, bozze: 1, liberi: 1 };
  it('senza limite niente barra', () => {
    expect(segmentiPosti({ ...base, postiTurno: null, liberi: null })).toBeNull();
  });
  it('i segmenti come sono', () => {
    expect(segmentiPosti(base)).toEqual({ continuano: 5, proposte: 1, bozze: 1, liberi: 1, tenuti: 0, oltre: 0 });
    expect(segmentiPosti({ ...base, tenuti: 2, continuano: 4, liberi: 0, proposte: 2, bozze: 0 })).toEqual({ continuano: 4, proposte: 2, bozze: 0, liberi: 0, tenuti: 2, oltre: 0 });
  });
  it('oltre i posti: i liberi non sono negativi e il di più va in `oltre`', () => {
    expect(segmentiPosti({ ...base, liberi: -2 })).toEqual({ continuano: 5, proposte: 1, bozze: 1, liberi: 0, tenuti: 0, oltre: 2 });
  });
});

describe('testi dei posti', () => {
  it('testoLiberi', () => {
    expect(testoLiberi({ liberi: null })).toBe('senza limite');
    expect(testoLiberi({ liberi: 1 })).toBe('1 libero');
    expect(testoLiberi({ liberi: 3 })).toBe('3 liberi');
    expect(testoLiberi({ liberi: 0 })).toBe('pieno');
    expect(testoLiberi({ liberi: -1 })).toBe('pieno · 1 oltre');
    expect(testoLiberi({ liberi: -2 })).toBe('pieno · 2 oltre');
  });
  it('testoSottoTurno', () => {
    expect(testoSottoTurno({ postiTurno: 8, continuano: 5 })).toBe('di 8 · 5 continuano');
    expect(testoSottoTurno({ postiTurno: 8, continuano: 1 })).toBe('di 8 · 1 continua');
    expect(testoSottoTurno({ postiTurno: 8, continuano: 0 })).toBe('di 8');
    expect(testoSottoTurno({ postiTurno: null, continuano: 5 })).toBe('5 continuano');
    expect(testoSottoTurno({ postiTurno: null, continuano: 0 })).toBe('');
  });
  it('testoTenuti', () => {
    expect(testoTenuti({ postiCampagna: 8, tenuti: 0 })).toBe('');
    expect(testoTenuti({ postiCampagna: null, tenuti: 0 })).toBe('');
    expect(testoTenuti({ postiCampagna: 6, tenuti: 2 })).toBe('6 per la campagna, 2 tenuti per i passaggi');
    expect(testoTenuti({ postiCampagna: 7, tenuti: 1 })).toBe('7 per la campagna, 1 tenuto per i passaggi');
    expect(testoTenuti({ postiCampagna: 0, tenuti: 8 })).toBe('0 per la campagna, 8 tenuti per i passaggi');
  });
});

describe('toccaA', () => {
  const r = (id: string, extra: Record<string, unknown> = {}) => ({
    id, assegnabile: true, daIscrivere: false, preferenze: ['a'], qualsiasiTurno: false, turniEsclusi: [] as string[], volte: 1, proposta: null as { turni: string[] } | null, ...extra,
  });
  it('prende chi l\'aveva scelto, nell\'ordine dato (non della scelta), con la scelta', () => {
    const righe = [r('1', { preferenze: ['b', 'c', 'a'] }), r('2'), r('3', { preferenze: ['b'] })];
    const t = toccaA('a', righe);
    expect(t.primi.map((p) => [p.riga.id, p.scelta])).toEqual([['1', 3], ['2', 1]]);
    expect(t.altri).toBe(0);
  });
  it('conta solo i candidati oltre i primi due (o `quanti`)', () => {
    const righe = [r('1'), r('x', { preferenze: ['z'] }), r('2'), r('3'), r('4')];
    const t = toccaA('a', righe);
    expect(t.primi.map((p) => p.riga.id)).toEqual(['1', '2']);
    expect(t.altri).toBe(2);
    expect(toccaA('a', righe, 3).altri).toBe(1);
    expect(toccaA('a', righe, 10)).toMatchObject({ altri: 0 });
    expect(toccaA('a', righe, 0)).toEqual({ primi: [], altri: 4 });
  });
  it('qualsiasi turno va bene, con scelta null, ma rispetta i turni esclusi', () => {
    const t = toccaA('a', [
      r('1', { preferenze: [], qualsiasiTurno: true }),
      r('2', { preferenze: [], qualsiasiTurno: true, turniEsclusi: ['a'] }),
    ]);
    expect(t.primi.map((p) => [p.riga.id, p.scelta])).toEqual([['1', null]]);
  });
  it('salta chi non è assegnabile né da iscrivere, chi ha rifiutato il turno e chi l\'ha già', () => {
    const righe = [
      r('1', { assegnabile: false }), r('2', { turniEsclusi: ['a'] }), r('3', { proposta: { turni: ['a'] }, volte: 2 }),
      r('4', { assegnabile: false, daIscrivere: true }),
    ];
    expect(toccaA('a', righe).primi.map((p) => p.riga.id)).toEqual(['4']);
  });
  it('con una proposta: solo se ha meno turni delle volte', () => {
    expect(toccaA('a', [r('1', { proposta: { turni: ['b'] }, volte: 1 })]).primi).toHaveLength(0);
    expect(toccaA('a', [r('1', { proposta: { turni: ['b'] }, volte: 2 })]).primi).toHaveLength(1);
    expect(toccaA('a', [r('1', { proposta: { turni: [] }, volte: 1 })]).primi).toHaveLength(1);
  });
  it('nessuno: vuoto', () => {
    expect(toccaA('a', [])).toEqual({ primi: [], altri: 0 });
  });
});

describe('daInviare', () => {
  const r = (id: string, extra: Record<string, unknown> = {}) => ({ richiestaId: id, assegnabile: true, bozzaCompleta: true, proposta: { stato: 'BOZZA' }, ...extra });
  it('assegnabili, con bozza completa e proposta in bozza, nell\'ordine dato', () => {
    const righe = [
      r('1'), r('2', { bozzaCompleta: false }), r('3', { assegnabile: false }),
      r('4', { proposta: { stato: 'APERTA' } }), r('5', { proposta: { stato: 'ACCETTATA' } }), r('6', { proposta: null }), r('7'),
    ];
    expect(daInviare(righe)).toEqual(['1', '7']);
  });
  it('nessuna riga: vuoto', () => {
    expect(daInviare([])).toEqual([]);
  });
});

describe('mancaNeiPosti', () => {
  it('vuoto (anche con spazi) torna ai posti del turno', () => {
    expect(mancaNeiPosti('', 8)).toBeNull();
    expect(mancaNeiPosti('   ', null)).toBeNull();
  });
  it('un numero da 0 al massimo del turno va bene', () => {
    expect(mancaNeiPosti('0', 8)).toBeNull();
    expect(mancaNeiPosti('6', 8)).toBeNull();
    expect(mancaNeiPosti('8', 8)).toBeNull();
    expect(mancaNeiPosti(' 5 ', 8)).toBeNull();
    expect(mancaNeiPosti('0', 0)).toBeNull();
    expect(mancaNeiPosti('99', null)).toBeNull();
  });
  it('non intero o negativo (anche senza limite)', () => {
    for (const v of ['-1', '1.5', '1,5', 'otto', '3 posti', '+2']) expect(mancaNeiPosti(v, 8), v).toBe('Scrivi un numero intero da 0 in su.');
    expect(mancaNeiPosti('-1', null)).toBe('Scrivi un numero intero da 0 in su.');
    expect(mancaNeiPosti('abc', null)).toBe('Scrivi un numero intero da 0 in su.');
  });
  it('oltre i posti del turno (anche con spazi)', () => {
    expect(mancaNeiPosti('9', 8)).toBe('Al massimo 8: sono i posti del turno.');
    expect(mancaNeiPosti(' 9 ', 8)).toBe('Al massimo 8: sono i posti del turno.');
    expect(mancaNeiPosti('1', 0)).toBe('Al massimo 0: sono i posti del turno.');
  });
});

describe('frasi della schermata', () => {
  it('riepilogoAssegnazione', () => {
    expect(riepilogoAssegnazione({ liberi: 13, turniConPosto: 8, bozze: 5, senzaPosto: 18 })).toBe('13 posti liberi in 8 turni · 5 bozze · 18 richieste senza posto');
    expect(riepilogoAssegnazione({ liberi: 1, turniConPosto: 1, bozze: 1, senzaPosto: 1 })).toBe('1 posto libero in 1 turno · 1 bozza · 1 richiesta senza posto');
    expect(riepilogoAssegnazione({ liberi: null, turniConPosto: 3, bozze: 0, senzaPosto: 0 })).toBe('Posti senza limite in 3 turni · 0 bozze · 0 richieste senza posto');
  });
  it('riepilogoBreve', () => {
    expect(riepilogoBreve({ liberi: 13, bozze: 5 })).toBe('13 liberi · 5 bozze');
    expect(riepilogoBreve({ liberi: 1, bozze: 1 })).toBe('1 libero · 1 bozza');
    expect(riepilogoBreve({ liberi: null, bozze: 0 })).toBe('senza limite · 0 bozze');
  });
  it('testoInvia', () => {
    expect(testoInvia(5)).toBe('Invia 5 proposte…');
    expect(testoInvia(1)).toBe('Invia 1 proposta…');
  });
  it('testoDelloInvio', () => {
    expect(testoDelloInvio(['NUOVA', 'NUOVA'])).toBe('proposta');
    expect(testoDelloInvio(['RICONFERMA'])).toBe('riconferma');
    expect(testoDelloInvio(['RICONFERMA', 'NUOVA'])).toBe('misto');
  });
  it('letteraOccupante', () => {
    expect(letteraOccupante({ tipo: 'NUOVA', statoProposta: 'BOZZA' })).toBe('B');
    expect(letteraOccupante({ tipo: 'RICONFERMA', statoProposta: 'BOZZA' })).toBe('B');
    expect(letteraOccupante({ tipo: 'RICONFERMA', statoProposta: 'APERTA' })).toBe('R');
    expect(letteraOccupante({ tipo: 'RICONFERMA', statoProposta: 'ACCETTATA' })).toBe('R');
    expect(letteraOccupante({ tipo: 'NUOVA', statoProposta: 'APERTA' })).toBe('P');
  });
  it('avvisiVisibili: i fratelli solo con l\'opzione accesa', () => {
    const a = [{ tipo: 'FRATELLI_ORARI' }, { tipo: 'LIVELLO_ETA' }];
    expect(avvisiVisibili(a, true)).toHaveLength(2);
    expect(avvisiVisibili(a, false)).toEqual([{ tipo: 'LIVELLO_ETA' }]);
  });
});
