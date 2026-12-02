import { afterEach, describe, expect, it, vi } from 'vitest';
import { fuocabili, intrappola, menuTastiera } from './fuoco';

afterEach(() => {
  document.body.innerHTML = '';
});

function monta(html: string): HTMLElement {
  document.body.innerHTML = `<button id="apri">Apri</button><div id="riquadro">${html}</div>`;
  (document.getElementById('apri') as HTMLElement).focus();
  return document.getElementById('riquadro') as HTMLElement;
}
const tasto = (el: Element, key: string, extra: KeyboardEventInit = {}) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra }));

describe('fuocabili', () => {
  it('salta gli elementi spenti e quelli fuori dal giro del Tab', () => {
    const r = monta('<button>a</button><button disabled>b</button><button tabindex="-1">c</button><input /><a href="#x">d</a>');
    expect(fuocabili(r).map((e) => e.tagName)).toEqual(['BUTTON', 'INPUT', 'A']);
  });
});

describe('fuocabili – chi non prende il fuoco davvero', () => {
  it('un details chiuso nasconde il suo contenuto ma non il sommario; aperto lo mostra', () => {
    const r = monta('<details id="d"><summary id="s">Altro</summary><button id="dentro">x</button></details><button id="fuori">y</button>');
    expect(fuocabili(r).map((e) => e.id)).toEqual(['fuori']);
    r.querySelector('details')!.setAttribute('open', '');
    expect(fuocabili(r).map((e) => e.id)).toEqual(['dentro', 'fuori']);
  });
  it('un fieldset spento spegne i campi, tranne quelli del suo primo legend', () => {
    const r = monta('<fieldset disabled><legend><input id="l" /></legend><input id="a" /></fieldset><input id="b" />');
    expect(fuocabili(r).map((e) => e.id)).toEqual(['l', 'b']);
  });
  it('dove il browser sa dirlo (checkVisibility) scarta ciò che non si vede', () => {
    const r = monta('<button id="a">a</button><button id="b" style="display:none">b</button>');
    const prima = HTMLElement.prototype.checkVisibility;
    HTMLElement.prototype.checkVisibility = function (this: HTMLElement) { return this.style.display !== 'none'; };
    try {
      expect(fuocabili(r).map((e) => e.id)).toEqual(['a']);
    } finally {
      HTMLElement.prototype.checkVisibility = prima;
    }
  });
  it('i radio dello stesso gruppo sono una tappa sola: quello scelto, o il primo', () => {
    const r = monta('<input type="radio" name="g" id="r1" /><input type="radio" name="g" id="r2" checked /><input type="radio" name="g" id="r3" /><input type="radio" name="h" id="h1" /><input type="radio" name="h" id="h2" /><input id="t" />');
    expect(fuocabili(r).map((e) => e.id)).toEqual(['r2', 'h1', 't']);
  });
});

describe('intrappola', () => {
  it('porta il fuoco al primo elemento e Tab gira dentro il riquadro', () => {
    const r = monta('<button id="a">a</button><button id="b">b</button>');
    intrappola(r);
    expect(document.activeElement?.id).toBe('a');
    const b = document.getElementById('b') as HTMLElement;
    b.focus();
    tasto(b, 'Tab');
    expect(document.activeElement?.id).toBe('a');
    tasto(document.getElementById('a')!, 'Tab', { shiftKey: true });
    expect(document.activeElement?.id).toBe('b');
  });
  it('alla chiusura il fuoco torna a chi aveva aperto', () => {
    const r = monta('<button id="a">a</button>');
    const azione = intrappola(r);
    expect(document.activeElement?.id).toBe('a');
    azione.destroy();
    expect(document.activeElement?.id).toBe('apri');
  });
});

describe('fuoco dopo la chiusura', () => {
  it('chi ha toccato fuori tiene il fuoco dove l\'ha messo', () => {
    const r = monta('<button id="a">a</button>');
    document.body.insertAdjacentHTML('beforeend', '<input id="altrove" />');
    const azione = intrappola(r);
    (document.getElementById('altrove') as HTMLElement).focus();
    azione.destroy();
    expect(document.activeElement?.id).toBe('altrove');
  });
  it('se il fuoco è sul body (nessuno l\'ha preso) torna a chi aveva aperto, senza scorrere', () => {
    const r = monta('<button id="a">a</button>');
    const azione = intrappola(r);
    (document.activeElement as HTMLElement).blur();
    const apri = document.getElementById('apri') as HTMLElement;
    const focus = vi.spyOn(apri, 'focus');
    azione.destroy();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
  it('con `iniziale` il fuoco va a quel campo e non al primo elemento', () => {
    const r = monta('<button id="chiudi">x</button><input id="campo" />');
    intrappola(r, { iniziale: 'input' });
    expect(document.activeElement?.id).toBe('campo');
  });
});

describe('menuTastiera', () => {
  const voci = '<button role="menuitem" id="v1">Uno</button><button role="menuitem" id="v2">Due</button><button role="menuitem" id="v3">Tre</button>';
  it('all’apertura il fuoco va alla prima voce; su e giù girano, Inizio e Fine saltano agli estremi', () => {
    const r = monta(voci);
    menuTastiera(r, { chiudi: () => {} });
    expect(document.activeElement?.id).toBe('v1');
    tasto(document.activeElement!, 'ArrowDown');
    expect(document.activeElement?.id).toBe('v2');
    tasto(document.activeElement!, 'ArrowUp');
    tasto(document.activeElement!, 'ArrowUp');
    expect(document.activeElement?.id).toBe('v3');
    tasto(document.activeElement!, 'Home');
    expect(document.activeElement?.id).toBe('v1');
    tasto(document.activeElement!, 'End');
    expect(document.activeElement?.id).toBe('v3');
  });
  it('Esc e Tab chiudono; alla chiusura il fuoco torna al pulsante', () => {
    const r = monta(voci);
    const chiudi = vi.fn();
    const azione = menuTastiera(r, { chiudi });
    tasto(document.activeElement!, 'Escape');
    tasto(document.activeElement!, 'Tab');
    expect(chiudi).toHaveBeenCalledTimes(2);
    azione.destroy();
    expect(document.activeElement?.id).toBe('apri');
  });
});
