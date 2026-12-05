import { describe, expect, it } from 'vitest';
import { BORDO, STATI, VERSIONI, apribile, misuraCornice, scala, versione } from './versioni';

describe('versioni della vetrina', () => {
  it('trova solo le versioni che si aprono', () => {
    expect(versione('gestionale-telefono')?.dispositivo).toBe('telefono');
    expect(versione('famiglie-telefono')).toBeUndefined();
    expect(versione('nessuna')).toBeUndefined();
    expect(versione(null)).toBeUndefined();
  });

  it('il gestionale ha anche la versione tablet, in una cornice 834×1194 che si può ruotare', () => {
    const v = versione('gestionale-tablet')!;
    expect(v.app).toBe('gestionale');
    expect(misuraCornice(v, false)).toEqual({ larghezza: 834, altezza: 1194 });
    expect(misuraCornice(v, true)).toEqual({ larghezza: 1194, altezza: 834 });
    expect(VERSIONI.filter((x) => x.app === 'gestionale').map((x) => x.nome)).toEqual(['Computer', 'Tablet', 'Telefono']);
  });

  it('ha un id diverso per ogni versione', () => {
    expect(new Set(VERSIONI.map((v) => v.id)).size).toBe(VERSIONI.length);
  });

  it('ruota solo i dispositivi ruotabili', () => {
    const tablet = VERSIONI.find((v) => v.id === 'famiglie-tablet')!;
    const tel = VERSIONI.find((v) => v.id === 'gestionale-telefono')!;
    expect(misuraCornice(tablet, true)).toEqual({ larghezza: 1194, altezza: 834 });
    expect(misuraCornice(tablet, false)).toEqual({ larghezza: 834, altezza: 1194 });
    expect(misuraCornice(tel, true)).toEqual({ larghezza: 390, altezza: 844 });
    expect(misuraCornice(VERSIONI[0], false)).toBeUndefined();
  });

  it('rimpicciolisce la cornice solo quando non ci sta', () => {
    const tel = { larghezza: 390, altezza: 844 };
    expect(scala(tel, { larghezza: 1600, altezza: 1200 })).toBe(1);
    const s = scala(tel, { larghezza: 1400, altezza: 700 });
    expect(s).toBeCloseTo((700 - 48) / (844 + 2 * BORDO));
    expect(scala(tel, { larghezza: 0, altezza: 0 })).toBe(0.2);
  });

  it('un solo insieme di stati: demo, sviluppo, da fare', () => {
    expect(Object.keys(STATI)).toEqual(['demo', 'sviluppo', 'da-fare']);
    expect(STATI.demo).toMatchObject({ etichetta: 'Prova nella demo', tag: 'cloro', apribile: true });
    expect(STATI.sviluppo).toMatchObject({ etichetta: 'In sviluppo', tag: 'oro', apribile: true });
    expect(STATI['da-fare']).toMatchObject({ etichetta: 'Da fare', tag: '', apribile: false });
    expect(VERSIONI.every((v) => v.stato in STATI)).toBe(true);
  });

  it('il gestionale è «Prova nella demo», le famiglie «Da fare» e non si aprono', () => {
    expect(VERSIONI.filter((v) => v.app === 'gestionale').every((v) => v.stato === 'demo' && apribile(v))).toBe(true);
    expect(VERSIONI.filter((v) => v.app === 'famiglie').every((v) => v.stato === 'da-fare' && !apribile(v))).toBe(true);
  });

  it('«In sviluppo» si apre come la demo', () => {
    const a = { ...VERSIONI[0], stato: 'sviluppo' as const };
    expect(apribile(a)).toBe(true);
  });
});
