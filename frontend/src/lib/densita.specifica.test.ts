// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { densita } from './densita.svelte';
import { cercaImpostazioni, hrefVoce } from './impostazioni';

const CHIAVE = 'leone:densita';
const tutte = ['societa', 'calendario', 'listino', 'prezzi', 'metodi', 'regole', 'promemoria', 'servizi', 'postazioni', 'account', 'aspetto'];

describe('Preferenza di densità (specifica brief §2.A.1)', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.densita;
  });
  afterEach(() => {
    densita.imposta('comoda');
    localStorage.clear();
    delete document.documentElement.dataset.densita;
  });

  it('«compatta» salva la chiave e imposta data-densita', () => {
    densita.imposta('compatta');
    expect(localStorage.getItem(CHIAVE)).toBe('compatta');
    expect(document.documentElement.dataset.densita).toBe('compatta');
  });

  it('«comoda» rimuove la chiave e l\'attributo', () => {
    densita.imposta('compatta');
    densita.imposta('comoda');
    expect(localStorage.getItem(CHIAVE)).toBeNull();
    expect(document.documentElement.dataset.densita).toBeUndefined();
  });

  it('«comoda» da stato pulito non scrive nulla', () => {
    densita.imposta('comoda');
    expect(localStorage.getItem(CHIAVE)).toBeNull();
    expect(document.documentElement.dataset.densita).toBeUndefined();
  });

  it('la ricerca delle impostazioni trova la densità con «densità» e «compatta»', () => {
    for (const q of ['densità', 'densita', 'compatta']) {
      const trovate = cercaImpostazioni(q, tutte);
      expect(trovate.length, q).toBeGreaterThan(0);
      expect(trovate.map((v) => hrefVoce(v)).join(' '), q).toContain('densita');
    }
  });
});
