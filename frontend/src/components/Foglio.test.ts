import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Foglio from './Foglio.svelte';

afterEach(cleanup);
const figli = createRawSnippet(() => ({ render: () => '<p>Corpo</p>' }));

describe('Foglio – basi del lotto 1', () => {
  it('predefinito: nessuna classe dal-basso', () => {
    render(Foglio, { props: { titolo: 'Prova', chiudi: () => {}, children: figli } });
    expect(screen.getByRole('dialog')).not.toHaveClass('dal-basso');
  });

  it('dalBasso mette la classe sul foglio e sul velo', () => {
    render(Foglio, { props: { titolo: 'Prova', chiudi: () => {}, children: figli, dalBasso: true } });
    expect(screen.getByRole('dialog')).toHaveClass('dal-basso');
    expect(document.querySelector('.velo')).toHaveClass('dal-basso');
  });

  it('dopoTitolo compare accanto al titolo, dentro l\'intestazione', () => {
    const pillola = createRawSnippet(() => ({ render: () => '<span class="pill">spento</span>' }));
    render(Foglio, { props: { titolo: 'Bonifico', chiudi: () => {}, children: figli, dopoTitolo: pillola } });
    const titolo = screen.getByRole('heading', { name: 'Bonifico' });
    expect(titolo.parentElement).toHaveTextContent('spento');
  });
});

describe('Foglio – fuoco', () => {
  it('all\'apertura il fuoco passa al foglio e alla chiusura torna a chi l\'aveva aperto', () => {
    const apre = document.createElement('button');
    document.body.appendChild(apre);
    apre.focus();
    const { unmount } = render(Foglio, { props: { titolo: 'Prova', chiudi: () => {}, children: figli } });
    expect(screen.getByRole('dialog')).toHaveFocus();
    unmount();
    expect(apre).toHaveFocus();
    apre.remove();
  });

  it('se chi l\'aveva aperto non c\'è più, non rompe', () => {
    const apre = document.createElement('button');
    document.body.appendChild(apre);
    apre.focus();
    const { unmount } = render(Foglio, { props: { titolo: 'Prova', chiudi: () => {}, children: figli } });
    apre.remove();
    expect(() => unmount()).not.toThrow();
  });
});

describe('Foglio – bloccato', () => {
  it('Esc, velo e «Chiudi» chiudono; con `bloccato` (sta salvando) non fanno niente', async () => {
    const chiudi = vi.fn();
    const { rerender } = render(Foglio, { props: { titolo: 'Prova', chiudi, children: figli } });
    await fireEvent.keyDown(window, { key: 'Escape' });
    await fireEvent.click(document.querySelector('.velo')!);
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(chiudi).toHaveBeenCalledTimes(3);
    chiudi.mockClear();
    await rerender({ titolo: 'Prova', chiudi, children: figli, bloccato: true });
    await fireEvent.keyDown(window, { key: 'Escape' });
    await fireEvent.click(document.querySelector('.velo')!);
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(chiudi).not.toHaveBeenCalled();
  });

  it('se chi aveva il fuoco sparisce, alla chiusura il fuoco va al titolo della card, non a body', async () => {
    document.body.innerHTML = '<section><h3>Consensi</h3><button id="riga">Registra</button></section>';
    const riga = document.getElementById('riga')!;
    riga.focus();
    const { unmount } = render(Foglio, { props: { titolo: 'Prova', chiudi: () => {}, children: figli } });
    riga.remove();
    unmount();
    expect(document.activeElement).toBe(document.querySelector('h3'));
    document.body.innerHTML = '';
  });
});

describe('Foglio – Esc già gestito', () => {
  it('un Esc con defaultPrevented (un pulsante armato lo ha già usato) non chiude il foglio', async () => {
    const chiudi = vi.fn();
    render(Foglio, { props: { titolo: 'Prova', chiudi, children: figli } });
    const e = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    e.preventDefault();
    window.dispatchEvent(e);
    expect(chiudi).not.toHaveBeenCalled();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(chiudi).toHaveBeenCalledTimes(1);
  });
});
