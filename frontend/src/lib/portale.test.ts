// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { portale, portaleEffimero } from './portale';

afterEach(() => (document.body.innerHTML = ''));

function inCard() {
  const card = document.createElement('div');
  const prima = document.createElement('i');
  const nodo = document.createElement('span');
  nodo.textContent = 'Spiegazione';
  const dopo = document.createElement('b');
  card.append(prima, nodo, dopo);
  document.body.appendChild(card);
  return { card, nodo, prima, dopo };
}

describe('portale', () => {
  it('sposta il nodo in <body> (o nella destinazione) portando il contenuto e in destroy lo rimette prima del suo fratello', () => {
    const { card, nodo, dopo } = inCard();
    const az = portale(nodo);
    expect(nodo.parentElement).toBe(document.body);
    expect(document.body.textContent).toContain('Spiegazione');
    az.destroy();
    expect(nodo.nextSibling).toBe(dopo);
    expect(nodo.parentElement).toBe(card);

    const dove = document.createElement('section');
    document.body.appendChild(dove);
    const az2 = portale(nodo, dove);
    expect(nodo.parentElement).toBe(dove);
    az2.destroy();
    expect(nodo.parentElement).toBe(card);
  });

  it('se Svelte ha già tolto il nodo o il contenitore originario, destroy non lo lascia in <body>', () => {
    const { nodo } = inCard();
    const az = portale(nodo);
    nodo.remove();
    az.destroy();
    expect(nodo.isConnected).toBe(false);

    const { card: card2, nodo: nodo2 } = inCard();
    const az2 = portale(nodo2);
    card2.remove();
    expect(() => az2.destroy()).not.toThrow();
    expect(nodo2.parentElement).not.toBe(document.body);
  });
});

describe('portaleEffimero', () => {
  it('porta il nodo in <body> e in destroy lo toglie del tutto', () => {
    const { card, nodo } = inCard();
    const az = portaleEffimero(nodo);
    expect(nodo.parentElement).toBe(document.body);
    az.destroy();
    expect(nodo.isConnected).toBe(false);
    expect(card.contains(nodo)).toBe(false);
  });
});
