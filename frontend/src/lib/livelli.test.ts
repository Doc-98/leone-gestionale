import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BambinoLivelli, TurnoLivelli } from './api';
import {
  CHIAVE_CODA_LIVELLI, accodaEsitoLivello, conteggi, corsiDi, leggiCodaLivelli,
  prossimoDaCompletare, quandoBreve, salvaCodaLivelli, sottotitoloBambino, statoTurno, tuttiPassano,
} from './livelli';

const turno = (id: string, o: Partial<TurnoLivelli> = {}): TurnoLivelli => ({
  lezioneId: id, corsoId: 'giallo', corso: 'Delfino Giallo', colore: '#E6B400', giornoSettimana: 2, inizio: '17:00:00', fine: '17:45:00',
  successivoId: 'verde', successivo: 'Delfino Verde', coloreSuccessivo: '#2E9E5B', iscritti: 8, passano: 0, continuano: 0, mio: true, ...o,
});
const bimbo = (nome: string, esito: BambinoLivelli['esito'] = null): BambinoLivelli => ({
  iscrizioneId: `i-${nome}`, personaId: `p-${nome}`, nome, cognome: 'Prova', eta: 8, esito, passaggio: null,
});

describe('livelli', () => {
  it('scrive giorno e ora brevi', () => {
    expect(quandoBreve(turno('a'))).toBe('mar 17:00');
    expect(quandoBreve(turno('a', { giornoSettimana: 7, inizio: '09:30:00' }))).toBe('dom 09:30');
  });

  it('dice a che punto è un turno', () => {
    expect(statoTurno(turno('a'))).toMatchObject({ fatti: 0, completo: false, perc: 0, testo: 'da fare' });
    expect(statoTurno(turno('a', { passano: 3, continuano: 1 }))).toMatchObject({ fatti: 4, perc: 50, testo: '4/8 esiti' });
    expect(statoTurno(turno('a', { passano: 6, continuano: 2 }))).toMatchObject({ completo: true, perc: 100, testo: 'completo' });
    expect(statoTurno(turno('a', { iscritti: 0 })).testo).toBe('nessun iscritto');
  });

  it('conta gli esiti e dà «passa» solo a chi non ne ha', () => {
    const b = [bimbo('Anna', 'PASSA'), bimbo('Leo', 'CONTINUA'), bimbo('Mia'), bimbo('Ugo')];
    expect(conteggi(b)).toEqual({ passano: 1, continuano: 1, mancano: 2 });
    expect(tuttiPassano(b)).toEqual([{ personaId: 'p-Mia', esito: 'PASSA' }, { personaId: 'p-Ugo', esito: 'PASSA' }]);
  });

  it('trova il prossimo turno da completare, ricominciando dall\'inizio', () => {
    const t = [turno('a', { passano: 8 }), turno('b'), turno('c', { iscritti: 0 }), turno('d', { passano: 2 })];
    expect(prossimoDaCompletare(t, 'b')?.lezioneId).toBe('d');
    expect(prossimoDaCompletare(t, 'd')?.lezioneId).toBe('b');
    expect(prossimoDaCompletare([turno('a', { passano: 8 })], 'a')).toBeNull();
    expect(prossimoDaCompletare(t, null)?.lezioneId).toBe('b');
  });

  it('elenca i corsi distinti in ordine di nome', () => {
    const t = [turno('a'), turno('b'), turno('c', { corsoId: 'stella', corso: 'Stella Marina' }), turno('d', { corsoId: 'azz', corso: 'Delfino Azzurro' })];
    expect(corsiDi(t).map((c) => c.nome)).toEqual(['Delfino Azzurro', 'Delfino Giallo', 'Stella Marina']);
  });

  it('compone il sottotitolo dinamico in base alla scelta (Passa, Continua, Da rivedere, senza esito)', () => {
    const t = turno('a');
    expect(sottotitoloBambino({ eta: 10, esito: 'PASSA' }, t, false, 'fine')).toBe('10 anni · Delfino Giallo → Delfino Verde');
    expect(sottotitoloBambino({ eta: 10, esito: 'CONTINUA' }, t, false, 'fine')).toBe('10 anni · Resta in Delfino Giallo');
    expect(sottotitoloBambino({ eta: 10, esito: null }, t, true, 'fine')).toBe('10 anni · Da rivedere');
    expect(sottotitoloBambino({ eta: 10, esito: null }, t, false, 'fine')).toBe('10 anni · Delfino Giallo · senza esito');
    expect(sottotitoloBambino({ eta: 10, esito: 'PASSA' }, t, false, 'anno')).toBe('10 anni · Delfino Giallo');
    expect(sottotitoloBambino({ eta: null, esito: null }, t, false, 'anno')).toBe('Delfino Giallo');
  });

  it('accoda gli esiti offline, separa turni diversi e resiste a localStorage corrotto', () => {
    const c1 = accodaEsitoLivello([], { lezioneId: 'l1', personaId: 'p1', esito: 'PASSA' });
    const c2 = accodaEsitoLivello(c1, { lezioneId: 'l1', personaId: 'p1', esito: 'CONTINUA' });
    const c3 = accodaEsitoLivello(c2, { lezioneId: 'l2', personaId: 'p1', esito: null });
    expect(c3).toEqual([
      { lezioneId: 'l1', personaId: 'p1', esito: 'CONTINUA' },
      { lezioneId: 'l2', personaId: 'p1', esito: null },
    ]);

    const memoria = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => memoria.get(k) ?? null,
      setItem: (k: string, v: string) => void memoria.set(k, v),
      removeItem: (k: string) => void memoria.delete(k),
    });
    expect(leggiCodaLivelli()).toEqual([]);
    salvaCodaLivelli(c3);
    expect(leggiCodaLivelli()).toEqual(c3);
    salvaCodaLivelli([]);
    expect(leggiCodaLivelli()).toEqual([]);
    memoria.set(CHIAVE_CODA_LIVELLI, '{non json');
    expect(leggiCodaLivelli()).toEqual([]);
    vi.unstubAllGlobals();
  });
});

afterEach(() => vi.unstubAllGlobals());
