import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHIAVE_CODA_LIVELLI,
  accodaEsitoLivello,
  leggiCodaLivelli,
  salvaCodaLivelli,
  sottotitoloBambino,
  type VoceCodaLivelli,
} from './livelli';

const turno = { corso: 'Delfino Giallo', successivo: 'Delfino Verde' };

describe('sottotitoloBambino (specifica)', () => {
  it('a fine stagione, chi passa: «<età> · <corso> → <successivo>»', () => {
    expect(sottotitoloBambino({ eta: 10, esito: 'PASSA' }, turno, false, 'fine')).toBe('10 anni · Delfino Giallo → Delfino Verde');
  });

  it('a fine stagione, chi continua: «<età> · Resta in <corso>»', () => {
    expect(sottotitoloBambino({ eta: 8, esito: 'CONTINUA' }, turno, false, 'fine')).toBe('8 anni · Resta in Delfino Giallo');
  });

  it('a fine stagione, da rivedere e senza esito: «<età> · Da rivedere»', () => {
    expect(sottotitoloBambino({ eta: 9, esito: null }, turno, true, 'fine')).toBe('9 anni · Da rivedere');
  });

  it('a fine stagione, senza esito: «<età> · <corso> · senza esito»', () => {
    expect(sottotitoloBambino({ eta: 10, esito: null }, turno, false, 'fine')).toBe('10 anni · Delfino Giallo · senza esito');
  });

  it('nella vista anno: «<età> · <corso>», qualunque sia l’esito', () => {
    expect(sottotitoloBambino({ eta: 7, esito: null }, turno, false, 'anno')).toBe('7 anni · Delfino Giallo');
    expect(sottotitoloBambino({ eta: 7, esito: 'PASSA' }, turno, false, 'anno')).toBe('7 anni · Delfino Giallo');
  });

  it('senza età il sottotitolo non ha il prefisso né un «null»', () => {
    const t = sottotitoloBambino({ eta: null, esito: null }, turno, false, 'anno');
    expect(t).toBe('Delfino Giallo');
    expect(t).not.toMatch(/null|undefined/);
  });
});

describe('coda offline dei livelli (specifica)', () => {
  beforeEach(() => {
    const memoria = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => memoria.get(k) ?? null,
      setItem: (k: string, v: string) => void memoria.set(k, v),
      removeItem: (k: string) => void memoria.delete(k),
    });
  });

  const v = (lezioneId: string, personaId: string, esito: 'PASSA' | 'CONTINUA' | null): VoceCodaLivelli => ({ lezioneId, personaId, esito });

  it('la chiave è leone:livelli:coda', () => {
    expect(CHIAVE_CODA_LIVELLI).toBe('leone:livelli:coda');
  });

  it('senza nulla di salvato la coda è vuota', () => {
    expect(leggiCodaLivelli()).toEqual([]);
  });

  it('accodare lo stesso bambino nello stesso turno sostituisce la voce precedente', () => {
    let coda = accodaEsitoLivello([], v('L1', 'P1', 'PASSA'));
    coda = accodaEsitoLivello(coda, v('L1', 'P2', 'CONTINUA'));
    coda = accodaEsitoLivello(coda, v('L1', 'P1', 'CONTINUA'));
    expect(coda).toHaveLength(2);
    expect(coda.filter((x) => x.personaId === 'P1')).toEqual([v('L1', 'P1', 'CONTINUA')]);
    expect(coda.find((x) => x.personaId === 'P2')?.esito).toBe('CONTINUA');
  });

  it('lo stesso bambino in turni diversi resta in due voci', () => {
    let coda = accodaEsitoLivello([], v('L1', 'P1', 'PASSA'));
    coda = accodaEsitoLivello(coda, v('L2', 'P1', 'PASSA'));
    expect(coda).toHaveLength(2);
  });

  it('un esito nullo (tolto) è una voce valida della coda', () => {
    const coda = accodaEsitoLivello([v('L1', 'P1', 'PASSA')], v('L1', 'P1', null));
    expect(coda).toEqual([v('L1', 'P1', null)]);
  });

  it('salvata e riletta, la coda è uguale', () => {
    const coda = [v('L1', 'P1', 'PASSA'), v('L2', 'P3', null)];
    salvaCodaLivelli(coda);
    expect(leggiCodaLivelli()).toEqual(coda);
  });

  it('salvare la coda vuota la svuota (nessun residuo da ritentare)', () => {
    salvaCodaLivelli([v('L1', 'P1', 'PASSA')]);
    salvaCodaLivelli([]);
    expect(leggiCodaLivelli()).toEqual([]);
  });

  it('un contenuto rovinato nel localStorage non rompe la lettura', () => {
    localStorage.setItem(CHIAVE_CODA_LIVELLI, '{non è json');
    expect(leggiCodaLivelli()).toEqual([]);
  });
});
