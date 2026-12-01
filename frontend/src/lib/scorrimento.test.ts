// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { segnaScorrimento } from './scorrimento';

function monta(larghezza: number, contenuto: number, scrollLeft = 0) {
  const fuori = document.createElement('div');
  const nodo = document.createElement('div');
  nodo.appendChild(document.createElement('div'));
  fuori.appendChild(nodo);
  Object.defineProperty(nodo, 'clientWidth', { value: larghezza });
  Object.defineProperty(nodo, 'scrollWidth', { value: contenuto });
  nodo.scrollLeft = scrollLeft;
  const a = segnaScorrimento(nodo);
  return { fuori, nodo, a };
}

describe('segnaScorrimento', () => {
  it('se tutto sta nel contenitore non segna niente', () => {
    const { fuori } = monta(700, 700);
    expect(fuori.hasAttribute('data-sx')).toBe(false);
    expect(fuori.hasAttribute('data-dx')).toBe(false);
  });

  it('se c\'è altro a destra segna `data-dx`; scorrendo segna anche `data-sx`, e a fine corsa toglie `data-dx`', () => {
    const { fuori, nodo, a } = monta(700, 800);
    expect(fuori.hasAttribute('data-dx')).toBe(true);
    expect(fuori.hasAttribute('data-sx')).toBe(false);
    nodo.scrollLeft = 50;
    nodo.dispatchEvent(new Event('scroll'));
    expect(fuori.hasAttribute('data-sx')).toBe(true);
    expect(fuori.hasAttribute('data-dx')).toBe(true);
    nodo.scrollLeft = 100;
    nodo.dispatchEvent(new Event('scroll'));
    expect(fuori.hasAttribute('data-dx')).toBe(false);
    a.destroy();
  });
});
