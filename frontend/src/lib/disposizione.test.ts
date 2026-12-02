import { describe, expect, it } from 'vitest';
import { disposizioneGriglia } from './disposizione';

describe('disposizioneGriglia', () => {
  it('computer (da 1024 px): griglia con il pannello a lato', () => {
    expect(disposizioneGriglia(true, true)).toBe('lato');
  });
  it('tablet (768–1023 px): griglia a tutta larghezza, pannello come foglio', () => {
    expect(disposizioneGriglia(true, false)).toBe('foglio');
  });
  it('telefono (sotto i 768 px): la lista del giorno', () => {
    expect(disposizioneGriglia(false, false)).toBe('lista');
  });
});
