import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import userEvent from '@testing-library/user-event';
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

describe('Foglio – il fuoco resta dentro', () => {
  const campi = createRawSnippet(() => ({ render: () => '<div><input aria-label="Uno" /><button type="button">Due</button></div>' }));
  it('all\'apertura il fuoco è sul foglio, non sul primo campo', () => {
    render(Foglio, { props: { titolo: 'Prova', chiudi: () => {}, children: campi } });
    expect(screen.getByRole('dialog')).toHaveFocus();
  });
  it('Tab gira dentro il foglio: dopo l\'ultimo torna al primo (Chiudi)', async () => {
    const fuori = document.createElement('button');
    document.body.appendChild(fuori);
    render(Foglio, { props: { titolo: 'Prova', chiudi: () => {}, children: campi } });
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Chiudi' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByLabelText('Uno')).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Due' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Chiudi' })).toHaveFocus();
    fuori.remove();
  });
  it('Maiusc+Tab dal foglio va all\'ultimo elemento e dal primo torna all\'ultimo', async () => {
    render(Foglio, { props: { titolo: 'Prova', chiudi: () => {}, children: campi } });
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Due' })).toHaveFocus();
    screen.getByRole('button', { name: 'Chiudi' }).focus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Due' })).toHaveFocus();
  });
  it('un menu fuori dal foglio (in body) non è trattenuto, e Esc chiude ancora il foglio', async () => {
    const chiudi = vi.fn();
    render(Foglio, { props: { titolo: 'Prova', chiudi, children: campi } });
    const menu = document.createElement('div');
    menu.innerHTML = '<button id="m1">Uno</button><button id="m2">Due</button>';
    document.body.appendChild(menu);
    (document.getElementById('m2') as HTMLElement).focus();
    await userEvent.tab();
    expect(screen.getByRole('dialog')).not.toContainElement(document.activeElement as HTMLElement);
    await userEvent.keyboard('{Escape}');
    expect(chiudi).toHaveBeenCalled();
    menu.remove();
  });
  it('un dialogo dentro il foglio ha il suo giro: il foglio esterno non intercetta il suo Tab', () => {
    const inner = createRawSnippet(() => ({ render: () => '<div><button type="button">Fuori</button><div role="dialog" aria-label="Interno"><button type="button">Dentro</button></div></div>' }));
    render(Foglio, { props: { titolo: 'Esterno', chiudi: () => {}, children: inner } });
    const dentro = screen.getByRole('button', { name: 'Dentro' });
    dentro.focus();
    const e = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    dentro.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    // e dal foglio esterno il giro non passa per gli elementi del dialogo interno
    screen.getByRole('button', { name: 'Fuori' }).focus();
    const f = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    screen.getByRole('button', { name: 'Fuori' }).dispatchEvent(f);
    expect(f.defaultPrevented).toBe(true);
    expect(screen.getByRole('button', { name: 'Dentro' })).not.toHaveFocus();
  });
  it('se il fuoco si perde sul body, Tab rientra nel foglio più in alto', async () => {
    render(Foglio, { props: { titolo: 'Prova', chiudi: () => {}, children: campi } });
    (document.activeElement as HTMLElement).blur();
    expect(document.body).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    expect(screen.getByRole('dialog')).not.toHaveFocus();
  });
  it('con due fogli sovrapposti il Tab dal body rientra solo in quello in cima', async () => {
    const sotto = createRawSnippet(() => ({ render: () => '<button type="button">Sotto</button>' }));
    const sopra = createRawSnippet(() => ({ render: () => '<button type="button">Sopra</button>' }));
    render(Foglio, { props: { titolo: 'A', chiudi: () => {}, children: sotto } });
    render(Foglio, { props: { titolo: 'B', chiudi: () => {}, children: sopra } });
    (document.activeElement as HTMLElement).blur();
    await userEvent.tab();
    expect(screen.getByRole('dialog', { name: 'B' }).contains(document.activeElement)).toBe(true);
  });
});
