import { afterEach, describe, expect, it, vi } from 'vitest';
import { fuocoAlTitolo } from './navigazione';

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('fuocoAlTitolo', () => {
  it('il fuoco va al titolo, che prende tabindex -1 (si fuoca ma non entra nel giro del Tab)', () => {
    document.body.innerHTML = '<main><a href="#/x" id="vecchio">Link</a><h1>Clienti</h1></main>';
    document.getElementById('vecchio')!.focus();
    fuocoAlTitolo(document.body);
    const h1 = document.querySelector('h1')!;
    expect(h1).toHaveAttribute('tabindex', '-1');
    expect(h1).toHaveFocus();
  });

  it('se il titolo compare dopo un attimo, lo trova', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main id="m"></main>';
    fuocoAlTitolo(document.body, { ogni: 50 });
    expect(document.activeElement).toBe(document.body);
    document.getElementById('m')!.innerHTML = '<h1>Incassi</h1>';
    vi.advanceTimersByTime(60);
    expect(document.querySelector('h1')).toHaveFocus();
  });

  it('chi ha messo il fuoco su un campo mentre aspettava non se lo vede portare via', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main id="m"><input id="c" /></main>';
    fuocoAlTitolo(document.body, { ogni: 50 });
    document.getElementById('c')!.focus();
    document.getElementById('m')!.insertAdjacentHTML('beforeend', '<h1>Clienti</h1>');
    vi.advanceTimersByTime(60);
    expect(document.getElementById('c')).toHaveFocus();
  });

  it('senza titolo smette di provare e la funzione restituita ferma i tentativi', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main id="m"></main>';
    const ferma = fuocoAlTitolo(document.body, { ogni: 50 });
    ferma();
    document.getElementById('m')!.innerHTML = '<h1>Tardi</h1>';
    vi.advanceTimersByTime(500);
    expect(document.activeElement).toBe(document.body);
  });
});

describe('fuocoAlTitolo – non ruba il fuoco', () => {
  it('se il fuoco sta dentro una finestra aperta, anche al primo tentativo', () => {
    document.body.innerHTML = '<main><h1>Clienti</h1></main><div role="dialog"><button id="d">Ok</button></div>';
    document.getElementById('d')!.focus();
    fuocoAlTitolo(document.body);
    expect(document.getElementById('d')).toHaveFocus();
  });

  it('né se sta su un campo o un pulsante della pagina, anche al primo tentativo', () => {
    document.body.innerHTML = '<main><input id="c" /><button id="b">Salva</button><h1>Clienti</h1></main>';
    document.getElementById('c')!.focus();
    fuocoAlTitolo(document.body);
    expect(document.getElementById('c')).toHaveFocus();
    document.getElementById('b')!.focus();
    fuocoAlTitolo(document.body);
    expect(document.getElementById('b')).toHaveFocus();
  });

  it('sì se sta sul link di partenza, su un pulsante della barra o sul body', () => {
    document.body.innerHTML = '<nav><button id="altro">Altro</button></nav><main><a href="#/x" id="l">Vai</a><h1>Clienti</h1></main>';
    document.getElementById('altro')!.focus();
    fuocoAlTitolo(document.body);
    expect(document.querySelector('h1')).toHaveFocus();
    document.getElementById('l')!.focus();
    fuocoAlTitolo(document.body);
    expect(document.querySelector('h1')).toHaveFocus();
  });
});
