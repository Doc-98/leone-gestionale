import { describe, expect, it } from 'vitest';
import {
  daLettura, finePredefinita, giornoDopoPasso, hhmm, LETTURE, lettura, modoGiornoEffettivo, modoSettimanaEffettivo, modoSettimanaIniziale, PASSI, vascaEffettiva,
} from './pianoVasca';
import { vistaControllo } from './periodo';

describe('le letture del piano vasca', () => {
  it('sul computer sono quattro, quindi una tendina; sul telefono due, quindi un segmentato', () => {
    expect(LETTURE.map((l) => l.id)).toEqual(['giorno-fasce', 'giorno-orario', 'settimana-riquadri', 'settimana-corsie']);
    expect(vistaControllo(LETTURE.length)).toBe('tendina');
    expect(PASSI.map((p) => p.nome)).toEqual(['Giorno', 'Settimana']);
    expect(vistaControllo(PASSI.length)).toBe('segmentato');
  });

  it('passo e modo compongono la lettura e viceversa', () => {
    expect(lettura('giorno', 'orario', 'corsie')).toBe('giorno-orario');
    expect(lettura('settimana', 'orario', 'corsie')).toBe('settimana-corsie');
    for (const l of LETTURE) {
      const { passo, modoGiorno, modoSettimana } = daLettura(l.id, { modoGiorno: 'fasce', modoSettimana: 'riquadri' });
      expect(lettura(passo, modoGiorno, modoSettimana)).toBe(l.id);
    }
  });

  it('scegliere una lettura non tocca il modo dell\'altro passo', () => {
    expect(daLettura('settimana-corsie', { modoGiorno: 'orario', modoSettimana: 'riquadri' })).toEqual({ passo: 'settimana', modoGiorno: 'orario', modoSettimana: 'corsie' });
    expect(daLettura('giorno-fasce', { modoGiorno: 'orario', modoSettimana: 'corsie' })).toEqual({ passo: 'giorno', modoGiorno: 'fasce', modoSettimana: 'corsie' });
  });

  it('la prima volta i riquadri alla segreteria e le corsie a chi coordina', () => {
    expect(modoSettimanaIniziale(false)).toBe('riquadri');
    expect(modoSettimanaIniziale(true)).toBe('corsie');
  });

  it('sul telefono il giorno è a fasce e la settimana a riquadri', () => {
    expect(modoGiornoEffettivo('orario', false)).toBe('fasce');
    expect(modoGiornoEffettivo('orario', true)).toBe('orario');
    expect(modoSettimanaEffettivo('corsie', false)).toBe('riquadri');
    expect(modoSettimanaEffettivo('corsie', true)).toBe('corsie');
  });
});

describe('giornoDopoPasso', () => {
  it('dalla settimana che contiene oggi, «Giorno» porta a oggi e non al lunedì', () => {
    expect(giornoDopoPasso('2026-11-30', 'giorno', '2026-12-02')).toBe('2026-12-02');
  });
  it('da un\'altra settimana resta il giorno che c\'era, e verso la settimana non cambia niente', () => {
    expect(giornoDopoPasso('2026-11-16', 'giorno', '2026-12-02')).toBe('2026-11-16');
    expect(giornoDopoPasso('2026-12-02', 'settimana', '2026-12-02')).toBe('2026-12-02');
  });
});

describe('vascaEffettiva', () => {
  const vasche = [{ id: 'v1' }, { id: 'v2' }];
  it('tiene la scelta se la vasca c\'è, o «tutte»', () => {
    expect(vascaEffettiva('v2', vasche)).toBe('v2');
    expect(vascaEffettiva('tutte', vasche)).toBe('tutte');
  });
  it('se la vasca non c\'è più prende la prima, e senza vasche «tutte»', () => {
    expect(vascaEffettiva('v9', vasche)).toBe('v1');
    expect(vascaEffettiva('', [])).toBe('tutte');
  });
});

describe('orari', () => {
  it('hhmm e la fine proposta di un turno', () => {
    expect(hhmm(1020)).toBe('17:00');
    expect(finePredefinita('17:00')).toBe('17:45');
    expect(finePredefinita('23:30')).toBe('23:59');
    expect(finePredefinita('09:15', 60)).toBe('10:15');
  });
});
