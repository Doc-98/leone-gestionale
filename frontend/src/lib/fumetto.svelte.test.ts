// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { fumetti } from './fumetto.svelte';

afterEach(() => fumetti.chiudi());

describe('fumetti: quale è aperto', () => {
  it('parte chiuso e apri sostituisce quello di prima (uno solo aperto)', () => {
    expect(fumetti.aperto).toBeNull();
    fumetti.apri('a');
    fumetti.apri('b');
    expect(fumetti.aperto).toBe('b');
  });

  it('chiudi(id) chiude solo il suo; chiudi() chiude qualunque sia', () => {
    fumetti.apri('a');
    fumetti.chiudi('b');
    expect(fumetti.aperto).toBe('a');
    fumetti.chiudi('a');
    expect(fumetti.aperto).toBeNull();
    fumetti.apri('a');
    fumetti.chiudi();
    expect(fumetti.aperto).toBeNull();
  });

  it('commuta apre e richiude', () => {
    fumetti.commuta('a');
    expect(fumetti.aperto).toBe('a');
    fumetti.commuta('a');
    expect(fumetti.aperto).toBeNull();
  });

  it('è reattivo: un effetto viene avvisato a ogni cambio', () => {
    const visti: (string | null)[] = [];
    const fine = $effect.root(() => {
      $effect(() => {
        visti.push(fumetti.aperto);
      });
    });
    flushSync();
    fumetti.aperto = 'a';
    flushSync();
    fumetti.aperto = 'b';
    flushSync();
    fumetti.aperto = null;
    flushSync();
    fine();
    expect(visti).toEqual([null, 'a', 'b', null]);
  });
});
