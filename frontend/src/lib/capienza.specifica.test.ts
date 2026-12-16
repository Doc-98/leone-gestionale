import { describe, expect, it } from 'vitest';
import { livelloCapienza } from './piano';

/** Brief «Audit UI/UX Ondata 3» §1.3 e §2: la barra di occupazione del Piano Vasca. */
describe('livelloCapienza – confini (brief §2)', () => {
  it.each([
    [74, 100, 74, 'ok'],
    [75, 100, 75, 'quasi'],
    [99, 100, 99, 'quasi'],
    [100, 100, 100, 'pieno'],
    [0, 10, 0, 'ok'],
    [7, 10, 70, 'ok'],
    [8, 10, 80, 'quasi'],
    [9, 10, 90, 'quasi'],
    [3, 4, 75, 'quasi'],
    [1, 1, 100, 'pieno'],
  ] as const)('%i iscritti su %i posti -> perc %i, stato %s', (iscritti, posti, perc, stato) => {
    expect(livelloCapienza(iscritti, posti)).toEqual({ perc, stato });
  });

  it('il soprannumero (12/10) resta a 100 e «pieno»', () => {
    expect(livelloCapienza(12, 10)).toEqual({ perc: 100, stato: 'pieno' });
    expect(livelloCapienza(50, 10)).toEqual({ perc: 100, stato: 'pieno' });
  });

  it('senza posti utili non c\'è barra: null', () => {
    expect(livelloCapienza(5, 0)).toBeNull();
    expect(livelloCapienza(5, -3)).toBeNull();
    expect(livelloCapienza(5, null)).toBeNull();
    expect(livelloCapienza(5, undefined)).toBeNull();
    expect(livelloCapienza(0, 0)).toBeNull();
  });

  it('senza iscritti noti (null/undefined) è null', () => {
    expect(livelloCapienza(null, 10)).toBeNull();
    expect(livelloCapienza(undefined, 10)).toBeNull();
  });

  it('zero iscritti con posti definiti è una barra vuota «ok», non null', () => {
    expect(livelloCapienza(0, 12)).toEqual({ perc: 0, stato: 'ok' });
  });

  it('la percentuale è arrotondata (1/3 -> 33, 2/3 -> 67)', () => {
    expect(livelloCapienza(1, 3)).toEqual({ perc: 33, stato: 'ok' });
    expect(livelloCapienza(2, 3)).toEqual({ perc: 67, stato: 'ok' });
  });

  it('con 996/1000 la percentuale arrotondata è 100 ma, non essendo tutti i posti presi, lo stato è «quasi» (iscritti < posti)', () => {
    expect(livelloCapienza(996, 1000)).toEqual({ perc: 100, stato: 'quasi' });
  });

  it('149/200 = 74,5%: arrotondato a 75 e quindi «quasi» (la soglia usa la percentuale arrotondata del brief)', () => {
    expect(livelloCapienza(149, 200)).toEqual({ perc: 75, stato: 'quasi' });
  });
});
