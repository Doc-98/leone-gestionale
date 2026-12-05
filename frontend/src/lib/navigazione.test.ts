import { describe, expect, it } from 'vitest';
import { haAncoraSotto, nomiRuoli, scorrimentoLato, scorrimentoPerVedere } from './navigazione';

describe('scorrimentoPerVedere (come scrollIntoView block nearest)', () => {
  const vista = { top: 100, bottom: 400 };
  it('un elemento già in vista non scorre', () => expect(scorrimentoPerVedere({ top: 150, bottom: 190 }, vista)).toBe(0));
  it('sotto la vista: scorre in giù quanto basta perché finisca sul bordo', () => expect(scorrimentoPerVedere({ top: 420, bottom: 460 }, vista)).toBe(60));
  it('sopra la vista: scorre in su', () => expect(scorrimentoPerVedere({ top: 60, bottom: 100 }, vista)).toBe(-40));
  it('più alto della vista: allinea in alto', () => expect(scorrimentoPerVedere({ top: 150, bottom: 600 }, vista)).toBe(50));
});

describe('nomiRuoli', () => {
  it('il nome com\'è scritto, o quello leggibile del codice; senza doppioni', () => {
    expect(nomiRuoli([{ ruolo: 'STAFF' }, { ruolo: 'ISTRUTTORE_SENIOR' }, { ruolo: 'STAFF' }])).toBe('Staff · Istruttore senior');
    expect(nomiRuoli([{ ruolo: 'X', nome: 'Responsabile sala' }])).toBe('Responsabile sala');
    expect(nomiRuoli([])).toBe('Nessun ruolo');
  });
});

describe('scorrimentoPerVedere con una riserva in cima (intestazione sticky)', () => {
  it('una voce sotto l\'intestazione ferma conta come nascosta', () => {
    const vista = { top: 100, bottom: 400 };
    expect(scorrimentoPerVedere({ top: 110, bottom: 148 }, { top: vista.top + 24, bottom: vista.bottom })).toBe(-14);
    expect(scorrimentoPerVedere({ top: 130, bottom: 168 }, { top: vista.top + 24, bottom: vista.bottom })).toBe(0);
  });
});

describe('haAncoraSotto', () => {
  it('c\'è altro sotto finché non si è in fondo (con tolleranza di 2 px)', () => {
    expect(haAncoraSotto(0, 500, 900)).toBe(true);
    expect(haAncoraSotto(399, 500, 900)).toBe(false);
    expect(haAncoraSotto(380, 500, 900)).toBe(true);
    expect(haAncoraSotto(0, 500, 500)).toBe(false);
  });
});

describe('scorrimentoLato', () => {
  it('a sinistra: solo altro a destra; in mezzo: tutti e due; in fondo: solo già scorsa; tabella che sta: niente', () => {
    expect(scorrimentoLato(0, 350, 700)).toEqual({ sx: false, dx: true });
    expect(scorrimentoLato(100, 350, 700)).toEqual({ sx: true, dx: true });
    expect(scorrimentoLato(350, 350, 700)).toEqual({ sx: true, dx: false });
    expect(scorrimentoLato(0, 350, 350)).toEqual({ sx: false, dx: false });
  });
});
