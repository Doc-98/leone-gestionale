import { describe, expect, it } from 'vitest';
import type { RegolaPromemoria } from './api';
import { pillole, ripetuto, sottoTipo, statoTipo, TIPI } from './promemoria';

const r = (id: string, tipo: RegolaPromemoria['tipo'], giorni: number, extra: Partial<RegolaPromemoria> = {}): RegolaPromemoria =>
  ({ id, tipo, giorni, maxInvii: null, attivo: true, oggetto: 'o', testo: 't', ...extra });

describe('promemoria', () => {
  it('TIPI: i cinque tipi nell\'ordine con nomi, testi corti e flag ripetuto', () => {
    expect(TIPI.map((t) => [t.tipo, t.nome, t.sotto])).toEqual([
      ['CERTIFICATO', 'Certificato medico', 'prima che scada'],
      ['ABBONAMENTO', 'Abbonamento', 'se non è rinnovato'],
      ['TESSERAMENTO', 'Tesseramento in scadenza', 'prima che scada'],
      ['TESSERAMENTO_MANCANTE', 'Tesseramento mancante', 'dal giorno in cui manca'],
      ['PAGAMENTO', 'Pagamento scaduto', 'dopo la scadenza'],
    ]);
    expect(TIPI.filter((t) => ripetuto(t.tipo)).map((t) => t.tipo)).toEqual(['TESSERAMENTO_MANCANTE', 'PAGAMENTO']);
  });
  it('sottoTipo: prima regola del tipo ripetuto, altrimenti il testo corto del tipo', () => {
    expect(sottoTipo('PAGAMENTO', [r('c', 'CERTIFICATO', 30), r('1', 'PAGAMENTO', 7, { maxInvii: 3 }), r('2', 'PAGAMENTO', 9, { maxInvii: 2 })])).toBe('ogni 7 giorni, 3 volte');
    expect(sottoTipo('PAGAMENTO', [r('1', 'PAGAMENTO', 1, { maxInvii: 1 })])).toBe('ogni giorno, 1 volta');
    expect(sottoTipo('TESSERAMENTO_MANCANTE', [r('1', 'TESSERAMENTO_MANCANTE', 14, { maxInvii: 2 })])).toBe('ogni 14 giorni, 2 volte');
    expect(sottoTipo('PAGAMENTO', [])).toBe('dopo la scadenza');
    expect(sottoTipo('TESSERAMENTO_MANCANTE', [r('c', 'CERTIFICATO', 7)])).toBe('dal giorno in cui manca');
    expect(sottoTipo('CERTIFICATO', [r('1', 'CERTIFICATO', 7)])).toBe('prima che scada');
    expect(sottoTipo('ABBONAMENTO', [])).toBe('se non è rinnovato');
  });
  it('statoTipo: vuoto (anche con regole di altri tipi), acceso, spento', () => {
    expect(statoTipo('CERTIFICATO', [])).toBe('vuoto');
    expect(statoTipo('CERTIFICATO', [r('1', 'ABBONAMENTO', 7)])).toBe('vuoto');
    expect(statoTipo('CERTIFICATO', [r('1', 'CERTIFICATO', 7, { attivo: false }), r('2', 'CERTIFICATO', 14)])).toBe('acceso');
    expect(statoTipo('CERTIFICATO', [r('1', 'CERTIFICATO', 7, { attivo: false }), r('2', 'PAGAMENTO', 14)])).toBe('spento');
  });
  it('pillole', () => {
    expect(pillole(r('1', 'CERTIFICATO', 7))).toEqual([{ g: -7, testo: '7 g prima' }]);
    expect(pillole(r('1', 'CERTIFICATO', 0))).toEqual([{ g: 0, testo: 'il giorno' }]);
    const pag3 = pillole(r('1', 'PAGAMENTO', 7, { maxInvii: 3 }));
    expect(pag3.map((p) => p.g)).toEqual([7, 14, 21]);
    expect(new Set(pag3.map((p) => p.testo)).size).toBe(3);
    expect(pillole(r('1', 'PAGAMENTO', 7, { maxInvii: 1 })).map((p) => p.g)).toEqual([7]);
    expect(pillole(r('1', 'TESSERAMENTO_MANCANTE', 7, { maxInvii: 3 })).map((p) => p.g)).toEqual([0, 7, 14]);
    expect(pillole(r('1', 'TESSERAMENTO_MANCANTE', 7, { maxInvii: 1 })).map((p) => p.g)).toEqual([0]);
  });
});
