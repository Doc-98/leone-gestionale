import { describe, expect, it } from 'vitest';
import {
  attesaProssima,
  cifraCampanella,
  etichettaCampanella,
  indirizzoAvviso,
  numerinoSezione,
  quandoAvviso,
  rigaTre,
  segnaLettoInLocale,
  titoloDaLeggere,
  togliAvviso,
  unisciUrgenti,
  vociDaFareVisibili,
  type AvvisoStaff,
  type VoceDaFare,
} from './avvisi';

/**
 * Test in scatola nera per la logica pura del frontend di Notifiche fase 1 (`frontend/src/lib/avvisi.ts`).
 * Scritti esclusivamente dal §6 e §7 del brief di lavoro (eliminato dopo l'unione, PR #82) e da `docs/adr/0039-notifiche.md`,
 * senza leggere l'implementazione né i suoi test.
 */

function avviso(id: string, creatoIl: string, o: Partial<AvvisoStaff> = {}): AvvisoStaff {
  return {
    id,
    tipo: 'PERSONA_SOTTO_CONTROLLO',
    categoria: 'URGENTE',
    titolo: `Avviso ${id}`,
    testo: 'Sotto controllo: prova',
    luogo: null,
    creatoIl,
    letto: false,
    lettoIl: null,
    collegamento: { sezione: 'clienti', rif: 'p1' },
    ...o,
  };
}

describe('cifraCampanella', () => {
  it('restituisce null per 0 e negativi, il numero da 1 a 99 e 99+ oltre', () => {
    expect(cifraCampanella(-5)).toBeNull();
    expect(cifraCampanella(0)).toBeNull();
    expect(cifraCampanella(1)).toBe('1');
    expect(cifraCampanella(4)).toBe('4');
    expect(cifraCampanella(99)).toBe('99');
    expect(cifraCampanella(100)).toBe('99+');
    expect(cifraCampanella(1250)).toBe('99+');
  });
});

describe('etichettaCampanella', () => {
  it('formatta conteggio da leggere, urgenti singolare/plurale e separatore migliaia', () => {
    expect(etichettaCampanella(0, 0)).toBe('Avvisi, nessuno da leggere');
    expect(etichettaCampanella(1, 0)).toBe('Avvisi, 1 da leggere');
    expect(etichettaCampanella(4, 1)).toBe('Avvisi, 4 da leggere, 1 urgente');
    expect(etichettaCampanella(5, 2)).toBe('Avvisi, 5 da leggere, 2 urgenti');
    expect(etichettaCampanella(1200, 0)).toBe('Avvisi, 1.200 da leggere');
  });
});

describe('titoloDaLeggere', () => {
  it('mostra la cifra solo quando e maggiore di zero', () => {
    expect(titoloDaLeggere(0)).toBe('Da leggere');
    expect(titoloDaLeggere(1)).toBe('Da leggere · 1');
    expect(titoloDaLeggere(4)).toBe('Da leggere · 4');
  });
});

describe('indirizzoAvviso', () => {
  it('mappa le sezioni note con e senza riferimento e restituisce null su null o sezione sconosciuta', () => {
    expect(indirizzoAvviso({ sezione: 'approva', rif: 'r1' })).toBe('#/approva/r1');
    expect(indirizzoAvviso({ sezione: 'approva', rif: null })).toBe('#/approva');
    expect(indirizzoAvviso({ sezione: 'richieste', rif: 'r1' })).toBe('#/richieste');
    expect(indirizzoAvviso({ sezione: 'richieste', rif: null })).toBe('#/richieste');
    expect(indirizzoAvviso({ sezione: 'pianifica', rif: '2026-12-17' })).toBe('#/pianifica/2026-12-17');
    expect(indirizzoAvviso({ sezione: 'pianifica', rif: null })).toBe('#/pianifica');
    expect(indirizzoAvviso({ sezione: 'clienti', rif: 'p1' })).toBe('#/clienti/p1');
    expect(indirizzoAvviso({ sezione: 'clienti', rif: null })).toBe('#/clienti');
    expect(indirizzoAvviso({ sezione: 'incassi', rif: null })).toBe('#/incassi');
    expect(indirizzoAvviso({ sezione: 'incassi', rif: 's1' })).toBe('#/incassi');
    expect(indirizzoAvviso({ sezione: 'tornello', rif: null })).toBe('#/tornello');
    expect(indirizzoAvviso({ sezione: 'tornello', rif: 'p1' })).toBe('#/tornello');
    expect(indirizzoAvviso({ sezione: 'boh', rif: 'x' })).toBeNull();
    expect(indirizzoAvviso(null)).toBeNull();
  });
});

describe('quandoAvviso e rigaTre', () => {
  const oraDic = new Date('2026-12-15T17:00:00Z'); // 18:00 CET (Europe/Rome)

  it('formatta stesso giorno, altro giorno stesso anno, cavallo di mezzanotte a Roma e altro anno', () => {
    expect(quandoAvviso('2026-12-15T15:42:00Z', oraDic)).toBe('16:42');
    expect(quandoAvviso('2026-12-14T17:20:00Z', oraDic)).toBe('lun 14/12 · 18:20');
    // 23:30 UTC del 14/12 è 00:30 CET del 15/12 a Roma → stesso giorno!
    expect(quandoAvviso('2026-12-14T23:30:00Z', oraDic)).toBe('00:30');
    // 22:59 UTC del 14/12 è 23:59 CET del 14/12 a Roma → giorno precedente!
    expect(quandoAvviso('2026-12-14T22:59:00Z', oraDic)).toBe('lun 14/12 · 23:59');

    const oraGen = new Date('2027-01-02T10:00:00Z');
    expect(quandoAvviso('2026-12-30T10:00:00Z', oraGen)).toBe('30/12/2026 · 11:00');
    // 23:30 UTC del 31/12/2026 è 00:30 CET del 01/01/2027 a Roma → stesso anno 2027!
    expect(quandoAvviso('2026-12-31T23:30:00Z', oraGen)).toBe('ven 01/01 · 00:30');
  });

  it('rispetta il cambio d ora di Europe/Rome (2026-10-25)', () => {
    const oraDst = new Date('2026-10-25T10:00:00Z'); // 11:00 CET
    // Prima del cambio (UTC+2): 00:30Z = 02:30 CEST del 25/10
    expect(quandoAvviso('2026-10-25T00:30:00Z', oraDst)).toBe('02:30');
    // Dopo il cambio (UTC+1): 01:30Z = 02:30 CET del 25/10
    expect(quandoAvviso('2026-10-25T01:30:00Z', oraDst)).toBe('02:30');
    // 22:30Z del 24/10 è 00:30 CEST del 25/10 a Roma (stesso giorno!)
    expect(quandoAvviso('2026-10-24T22:30:00Z', oraDst)).toBe('00:30');
    // 21:30Z del 24/10 è 23:30 CEST del 24/10 a Roma (giorno prima!)
    expect(quandoAvviso('2026-10-24T21:30:00Z', oraDst)).toBe('sab 24/10 · 23:30');
  });

  it('rigaTre antepone il luogo quando presente e usa solo quando altrimenti', () => {
    expect(rigaTre({ luogo: 'Piscina', creatoIl: '2026-12-15T15:30:00Z' }, oraDic)).toBe('Piscina · 16:30');
    expect(rigaTre({ luogo: null, creatoIl: '2026-12-14T17:20:00Z' }, oraDic)).toBe('lun 14/12 · 18:20');
    expect(rigaTre({ luogo: '', creatoIl: '2026-12-15T15:30:00Z' }, oraDic)).toBe('16:30');
  });
});

describe('vociDaFareVisibili e numerinoSezione', () => {
  const voci: VoceDaFare[] = [
    { codice: 'RICHIESTE_TURNI', etichetta: 'Richieste turni', numero: 3, sezione: 'approva', azione: 'Da gestire' },
    { codice: 'CASSA', etichetta: 'Cassa', numero: 0, sezione: 'incassi', azione: 'Vai alla cassa' },
    { codice: 'ALTRO', etichetta: 'Altro', numero: 2, sezione: 'campagne', azione: 'Apri' },
  ];

  it('vociDaFareVisibili tiene solo numero > 0 nello stesso ordine senza mutare ingresso', () => {
    const copia = [...voci];
    expect(vociDaFareVisibili(voci).map((v) => v.codice)).toEqual(['RICHIESTE_TURNI', 'ALTRO']);
    expect(voci).toEqual(copia);
    expect(vociDaFareVisibili([])).toEqual([]);
  });

  it('numerinoSezione formatta approva, incassi (con avviso: true), altre sezioni e restituisce null se 0 o assente', () => {
    expect(numerinoSezione(voci, 'approva')).toEqual({ n: 3, testo: '3 richieste da gestire' });
    expect(
      numerinoSezione([{ ...voci[0], numero: 1 }], 'approva'),
    ).toEqual({ n: 1, testo: '1 richiesta da gestire' });
    expect(numerinoSezione(voci, 'incassi')).toBeNull();
    expect(
      numerinoSezione([{ ...voci[1], numero: 1 }], 'incassi'),
    ).toEqual({ n: 1, testo: '1 avviso della cassa', avviso: true });
    expect(
      numerinoSezione([{ ...voci[1], numero: 2 }], 'incassi'),
    ).toEqual({ n: 2, testo: '2 avvisi della cassa', avviso: true });
    expect(numerinoSezione(voci, 'campagne')).toEqual({ n: 2, testo: '2 da fare' });
    expect(numerinoSezione(voci, 'inesistente')).toBeNull();
  });
});

describe('unisciUrgenti e togliAvviso', () => {
  it('unisciUrgenti deduplica per id (vince nuovi), ordina per creatoIl desc e limita a massimo (default 6)', () => {
    const bVecchio = avviso('b', '2026-12-15T10:00:00Z', { titolo: 'Vecchio B' });
    const bNuovo = avviso('b', '2026-12-15T10:00:00Z', { titolo: 'Nuovo B' });
    const c = avviso('c', '2026-12-15T10:05:00Z');
    const attuali = [bVecchio];
    const nuovi = [c, bNuovo];

    const uniti = unisciUrgenti(attuali, nuovi);
    expect(uniti.map((a) => a.id)).toEqual(['c', 'b']);
    expect(uniti[1].titolo).toBe('Nuovo B');
    expect(attuali).toEqual([bVecchio]);
    expect(nuovi).toEqual([c, bNuovo]);

    // 8 avvisi -> i 6 piu recenti per default; con massimo esplicito 3 -> i 3 piu recenti
    const otto = Array.from({ length: 8 }, (_, i) => avviso(`a${i}`, `2026-12-15T10:0${i}:00Z`));
    const sei = unisciUrgenti(otto.slice(0, 4), otto.slice(4));
    expect(sei.map((a) => a.id)).toEqual(['a7', 'a6', 'a5', 'a4', 'a3', 'a2']);
    expect(unisciUrgenti(otto.slice(0, 4), otto.slice(4), 3).map((a) => a.id)).toEqual(['a7', 'a6', 'a5']);
  });

  it('togliAvviso restituisce un nuovo array senza id indicato', () => {
    const a = avviso('a', '2026-12-15T10:00:00Z');
    const b = avviso('b', '2026-12-15T10:01:00Z');
    const elenco = [a, b];

    const senzaA = togliAvviso(elenco, 'a');
    expect(senzaA).toEqual([b]);
    expect(elenco).toEqual([a, b]);

    const invariato = togliAvviso(elenco, 'mancante');
    expect(invariato).toEqual([a, b]);
    expect(invariato).not.toBe(elenco);
  });
});

describe('attesaProssima', () => {
  it('restituisce null a finestra nascosta, 30000 senza riepilogo e limita tra 15000 e 60000 ms', () => {
    expect(attesaProssima({ aggiornaTraSecondi: 15 }, true)).toBeNull();
    expect(attesaProssima(null, true)).toBeNull();
    expect(attesaProssima(null, false)).toBe(30000);
    expect(attesaProssima({ aggiornaTraSecondi: 5 }, false)).toBe(15000);
    expect(attesaProssima({ aggiornaTraSecondi: 15 }, false)).toBe(15000);
    expect(attesaProssima({ aggiornaTraSecondi: 30 }, false)).toBe(30000);
    expect(attesaProssima({ aggiornaTraSecondi: 45 }, false)).toBe(45000);
    expect(attesaProssima({ aggiornaTraSecondi: 600 }, false)).toBe(60000);
  });
});

describe('segnaLettoInLocale', () => {
  it('sposta l avviso da daLeggere in testa a giaLetti con letto=true e lettoIl=ora senza mutare ingresso', () => {
    const a1 = avviso('a1', '2026-12-15T10:00:00Z');
    const a2 = avviso('a2', '2026-12-15T10:05:00Z');
    const g1 = avviso('g1', '2026-12-15T09:00:00Z', { letto: true, lettoIl: '2026-12-15T09:10:00Z' });
    const dati = { daLeggere: [a2, a1], giaLetti: [g1] };
    const ora = '2026-12-15T10:30:00Z';

    const dopo = segnaLettoInLocale(dati, 'a1', ora);
    expect(dopo.daLeggere.map((x) => x.id)).toEqual(['a2']);
    expect(dopo.giaLetti.map((x) => x.id)).toEqual(['a1', 'g1']);
    expect(dopo.giaLetti[0]).toMatchObject({ id: 'a1', letto: true, lettoIl: ora });
    // Input non mutato
    expect(dati.daLeggere.map((x) => x.id)).toEqual(['a2', 'a1']);
    expect(a1.letto).toBe(false);
    expect(a1.lettoIl).toBeNull();

    // Gia letto o assente: copie uguali, lettoIl originale preservato
    const suGiaLetto = segnaLettoInLocale(dati, 'g1', ora);
    expect(suGiaLetto).toEqual(dati);
    expect(suGiaLetto.giaLetti[0].lettoIl).toBe('2026-12-15T09:10:00Z');
    expect(suGiaLetto.daLeggere).not.toBe(dati.daLeggere);

    const suAssente = segnaLettoInLocale(dati, 'inesistente', ora);
    expect(suAssente).toEqual(dati);
  });
});
