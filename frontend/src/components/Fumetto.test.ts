import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fumetti } from '../lib/fumetto.svelte';
import Foglio from './Foglio.svelte';
import Fumetto from './Fumetto.svelte';

const testo = (t: string) => createRawSnippet(() => ({ render: () => `<span>${t}</span>` }));
const monta = (tema = 'le rate', t = 'Spiegazione delle rate.') => render(Fumetto, { tema, children: testo(t) });
const pulsante = (tema = 'le rate') => screen.getByRole('button', { name: `Spiega ${tema}` }) as HTMLButtonElement;
const regione = (tema = 'le rate') => pulsante(tema).parentElement!.querySelector('[role="status"]') as HTMLElement | null;
const bolle = () => Array.from(document.querySelectorAll('.bolla')) as HTMLElement[];
const bolla = () => bolle()[0] ?? null;
const lettoDa = (tema = 'le rate') => regione(tema)?.textContent?.trim() ?? '';

const letto = (t: string, tema = 'le rate') => waitFor(() => expect(lettoDa(tema)).toContain(t), { timeout: 2000 });
const scompare = () => waitFor(() => expect(bolle()).toHaveLength(0), { timeout: 2000 });
const una = () => waitFor(() => expect(bolle()).toHaveLength(1), { timeout: 2000 });
const scompareFinto = async () => {
  await vi.advanceTimersByTimeAsync(1000);
  expect(bolle()).toHaveLength(0);
};

async function tocca(el: Element) {
  await fireEvent.pointerDown(el);
  await fireEvent.mouseDown(el);
  await fireEvent.pointerUp(el);
  await fireEvent.mouseUp(el);
  await fireEvent.click(el);
}

function fingiHover(si: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: si && q.includes('hover: hover'),
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    onchange: null,
    dispatchEvent: () => false,
  }));
}

async function passaSopra(el: Element) {
  await fireEvent.pointerEnter(el);
  await fireEvent.mouseEnter(el);
  await fireEvent.mouseOver(el);
}
async function esci(el: Element) {
  await fireEvent.pointerLeave(el);
  await fireEvent.mouseLeave(el);
  await fireEvent.mouseOut(el);
}

function ascoltaEsc() {
  const visti = vi.fn();
  const f = (e: Event) => { if ((e as KeyboardEvent).key === 'Escape') visti(); };
  document.addEventListener('keydown', f);
  window.addEventListener('keydown', f);
  return { visti, fine: () => { document.removeEventListener('keydown', f); window.removeEventListener('keydown', f); } };
}

beforeEach(() => {
  fumetti.chiudi();
  fingiHover(false);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fumetti.aperto = null;
});

describe('Fumetto – pulsante «i» e regione status (toggletip)', () => {
  it('è un <button type="button"> con etichetta «Spiega <tema>», icona senza testo e raggiungibile col Tab', () => {
    monta('il saldo');
    const b = pulsante('il saldo');
    expect(b.tagName).toBe('BUTTON');
    expect(b.getAttribute('type')).toBe('button');
    expect(b.disabled).toBe(false);
    expect(b.tabIndex).toBeGreaterThanOrEqual(0);
    expect(b.textContent?.trim()).toBe('');
  });

  it('da chiuso: aria-expanded="false", nessuna .bolla, regione status nello stesso contenitore, vuota e visibile agli screen reader', () => {
    const { container } = monta();
    expect(pulsante()).toHaveAttribute('aria-expanded', 'false');
    expect(bolle()).toHaveLength(0);
    const r = regione()!;
    expect(r).not.toBeNull();
    expect(r).toBeEmptyDOMElement();
    expect(container.contains(r)).toBe(true);
    expect(r.parentElement).toBe(pulsante().parentElement);
    expect(r.parentElement).not.toBe(document.body);
    expect(r.getAttribute('aria-hidden')).not.toBe('true');
    expect(r.hasAttribute('hidden')).toBe(false);
    expect(r.closest('[aria-hidden="true"]')).toBeNull();
    expect(screen.queryByText('Spiegazione delle rate.')).toBeNull();
  });

  it('è sempre lo stesso nodo status che si riempie all\'apertura, si svuota alla chiusura e si riempie di nuovo riaprendo', async () => {
    monta();
    const r = regione()!;
    await fireEvent.click(pulsante());
    await letto('Spiegazione delle rate.');
    await fireEvent.click(pulsante());
    await waitFor(() => expect(r).toBeEmptyDOMElement(), { timeout: 2000 });
    expect(regione()).toBe(r);
    await fireEvent.click(pulsante());
    await letto('Spiegazione delle rate.');
  });
});

describe('Fumetto – apertura, bolla visibile e chiusura', () => {
  it('il clic apre una sola .bolla in <body> con aria-hidden="true", senza role, collegata da aria-controls (non aria-describedby)', async () => {
    const { container } = monta();
    await fireEvent.click(pulsante());
    expect(pulsante()).toHaveAttribute('aria-expanded', 'true');
    expect(bolle()).toHaveLength(1);
    expect(bolla()!.textContent).toContain('Spiegazione delle rate.');
    expect(bolla()!).toHaveAttribute('aria-hidden', 'true');
    expect(bolla()!.hasAttribute('role')).toBe(false);
    expect(bolla()!.querySelector('[role]')).toBeNull();
    const id = pulsante().getAttribute('aria-controls');
    expect(id).toBeTruthy();
    expect(document.getElementById(id!)).toBe(bolla());
    expect(pulsante().getAttribute('aria-describedby')).toBeNull();
    expect(bolla()!.parentElement).toBe(document.body);
    expect(container.contains(bolla())).toBe(false);
  });

  it('tocco completo lascia aperto; secondo clic chiude e riapre; tocco nella bolla non chiude, tocco fuori sì', async () => {
    const { container } = monta();
    const altro = document.createElement('p');
    altro.textContent = 'altrove';
    container.appendChild(altro);
    await tocca(pulsante());
    expect(pulsante()).toHaveAttribute('aria-expanded', 'true');
    expect(bolle()).toHaveLength(1);
    await tocca(bolla()!);
    expect(bolle()).toHaveLength(1);
    await tocca(altro);
    await scompare();
    expect(pulsante()).toHaveAttribute('aria-expanded', 'false');

    await fireEvent.click(pulsante());
    expect(bolla()!.textContent).toContain('Spiegazione delle rate.');
    await tocca(document.body);
    await scompare();
  });

  it('un altro tasto non chiude; Esc con focus altrove chiude e non propaga; Esc da chiuso propaga', async () => {
    monta();
    const e0 = ascoltaEsc();
    await fireEvent.keyDown(document.body, { key: 'Escape' });
    e0.fine();
    expect(e0.visti).toHaveBeenCalled();

    await fireEvent.click(pulsante());
    await fireEvent.keyDown(document.body, { key: 'a' });
    expect(bolle()).toHaveLength(1);

    pulsante().blur();
    const e1 = ascoltaEsc();
    await fireEvent.keyDown(document.body, { key: 'Escape' });
    e1.fine();
    expect(e1.visti).not.toHaveBeenCalled();
    await scompare();
  });
});

describe('Fumetto – tastiera', () => {
  it('Invio e spazio aprono e richiudono mantenendo il focus sulla «i»', async () => {
    const u = userEvent.setup();
    monta();
    await u.tab();
    expect(pulsante()).toHaveFocus();
    await u.keyboard('{Enter}');
    expect(pulsante()).toHaveAttribute('aria-expanded', 'true');
    expect(bolla()).toHaveTextContent('Spiegazione delle rate.');
    expect(pulsante()).toHaveFocus();
    await u.keyboard('{Enter}');
    await scompare();
    await u.keyboard(' ');
    expect(bolla()).not.toBeNull();
    await u.keyboard('{Escape}');
    await scompare();
    await waitFor(() => expect(lettoDa()).toBe(''), { timeout: 2000 });
    expect(pulsante()).toHaveFocus();
  });

  it('Tab verso un altro controllo chiude il fumetto', async () => {
    const u = userEvent.setup();
    monta();
    const dopo = document.createElement('button');
    dopo.textContent = 'Dopo';
    document.body.appendChild(dopo);
    await u.tab();
    await u.keyboard('{Enter}');
    await u.tab();
    expect(dopo).toHaveFocus();
    expect(bolla()).toBeNull();
    dopo.remove();
  });

  it('aperto da tastiera: Esc chiude senza propagare; il secondo Esc propaga', async () => {
    monta();
    const b = pulsante();
    b.focus();
    await fireEvent.keyDown(b, { key: 'Enter' });
    await fireEvent.click(b);
    const e1 = ascoltaEsc();
    await fireEvent.keyDown(b, { key: 'Escape' });
    e1.fine();
    expect(e1.visti).not.toHaveBeenCalled();
    await scompare();
    const e2 = ascoltaEsc();
    await fireEvent.keyDown(b, { key: 'Escape' });
    e2.fine();
    expect(e2.visti).toHaveBeenCalled();
  });
});

describe('Fumetto – uno solo aperto, id distinti e smontaggio', () => {
  function duePulsanti() {
    render(Fumetto, { tema: 'le rate', children: testo('Prima spiegazione.') });
    render(Fumetto, { tema: 'il saldo', children: testo('Seconda spiegazione.') });
  }

  it('con due fumetti ne resta aperto uno solo (clic e tastiera), chiudere il secondo non riapre il primo', async () => {
    const u = userEvent.setup();
    duePulsanti();
    expect(screen.getAllByRole('status')).toHaveLength(2);
    expect(lettoDa('le rate')).toBe('');
    expect(lettoDa('il saldo')).toBe('');

    await fireEvent.click(pulsante('le rate'));
    expect(fumetti.aperto).not.toBeNull();
    await fireEvent.click(pulsante('il saldo'));
    expect(pulsante('le rate')).toHaveAttribute('aria-expanded', 'false');
    expect(pulsante('il saldo')).toHaveAttribute('aria-expanded', 'true');
    await una();
    expect(bolla()!.textContent).toContain('Seconda spiegazione.');
    await letto('Seconda spiegazione.', 'il saldo');
    await waitFor(() => expect(lettoDa('le rate')).toBe(''), { timeout: 2000 });

    await fireEvent.click(pulsante('le rate'));
    await una();
    expect(bolla()!.textContent).toContain('Prima spiegazione.');
    await letto('Prima spiegazione.', 'le rate');
    await waitFor(() => expect(lettoDa('il saldo')).toBe(''), { timeout: 2000 });

    await fireEvent.click(pulsante('le rate'));
    await scompare();
    expect(fumetti.aperto).toBeNull();
    expect(lettoDa('il saldo')).toBe('');

    pulsante('le rate').focus();
    await u.keyboard('{Enter}');
    await u.tab();
    await u.keyboard('{Enter}');
    expect(bolle()).toHaveLength(1);
    expect(bolla()).toHaveTextContent('Seconda spiegazione.');
  });

  it('due fumetti con lo stesso tema hanno aria-controls e id bolla diversi', async () => {
    render(Fumetto, { tema: 'le rate', children: testo('Uno.') });
    render(Fumetto, { tema: 'le rate', children: testo('Due.') });
    const [a, b] = screen.getAllByRole('button', { name: 'Spiega le rate' });
    expect(a.getAttribute('aria-controls')).not.toBe(b.getAttribute('aria-controls'));
    await fireEvent.click(a);
    await fireEvent.click(b);
    await una();
    expect(bolla()!.textContent).toContain('Due.');
    expect(bolla()!.id).toBe(b.getAttribute('aria-controls'));
  });

  it('smontare da aperto libera bolla e registro; smontare uno chiuso non chiude quello aperto di un altro', async () => {
    const a = render(Fumetto, { tema: 'le rate', children: testo('Prima.') });
    const b = render(Fumetto, { tema: 'il saldo', children: testo('Seconda.') });
    await fireEvent.click(pulsante('le rate'));
    const aperto = fumetti.aperto;
    expect(aperto).not.toBeNull();
    b.unmount();
    expect(fumetti.aperto).toBe(aperto);
    expect(pulsante('le rate')).toHaveAttribute('aria-expanded', 'true');
    expect(bolle()).toHaveLength(1);
    a.unmount();
    await scompare();
    expect(fumetti.aperto).toBeNull();
  });
});

describe('Fumetto – dentro un foglio', () => {
  const figli = createRawSnippet(() => ({ render: () => '<div id="dentro"></div>' }));
  const montaNelFoglio = (chiudi: () => void) => {
    render(Foglio, { props: { titolo: 'Prova', chiudi, children: figli } });
    render(Fumetto, { props: { tema: 'le rate', children: testo('Spiegazione.') }, target: document.getElementById('dentro')! });
  };

  it('aperto con clic: Esc chiude prima il fumetto, il foglio resta; al secondo Esc si chiude', async () => {
    const u = userEvent.setup();
    const chiudi = vi.fn();
    montaNelFoglio(chiudi);
    await u.click(pulsante());
    await u.keyboard('{Escape}');
    expect(bolla()).toBeNull();
    expect(chiudi).not.toHaveBeenCalled();
    await u.keyboard('{Escape}');
    expect(chiudi).toHaveBeenCalledTimes(1);
  });

  it('aperto solo dal passaggio del mouse: Esc chiude il fumetto e passa anche al foglio; con focus sulla «i» no', async () => {
    fingiHover(true);
    const chiudi1 = vi.fn();
    montaNelFoglio(chiudi1);
    await fireEvent.pointerEnter(pulsante());
    expect(bolla()).not.toBeNull();
    await fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(bolla()).toBeNull();
    expect(chiudi1).toHaveBeenCalledTimes(1);

    cleanup();
    const chiudi2 = vi.fn();
    montaNelFoglio(chiudi2);
    pulsante().focus();
    await fireEvent.pointerEnter(pulsante());
    await fireEvent.keyDown(pulsante(), { key: 'Escape' });
    expect(bolla()).toBeNull();
    expect(chiudi2).not.toHaveBeenCalled();
  });

  it('la bolla sta in <body>, fuori dal foglio', async () => {
    montaNelFoglio(() => {});
    await fireEvent.click(pulsante());
    expect(screen.getByRole('dialog').contains(bolla())).toBe(false);
    expect(bolla()!.parentElement).toBe(document.body);
  });
});

describe('Fumetto – passaggio del mouse (solo con hover)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('con hover apre e riempie status; senza hover (touch) il passaggio non apre', async () => {
    fingiHover(false);
    monta();
    await passaSopra(pulsante());
    expect(bolle()).toHaveLength(0);
    expect(lettoDa()).toBe('');
    expect(pulsante()).toHaveAttribute('aria-expanded', 'false');

    cleanup();
    fingiHover(true);
    monta();
    await passaSopra(pulsante());
    expect(bolle()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(lettoDa()).toContain('Spiegazione delle rate.');
  });

  it('uscendo chiude dopo 150 ms; entrando nella bolla entro i 150 ms resta aperto e poi uscendo chiude', async () => {
    fingiHover(true);
    monta();
    await passaSopra(pulsante());
    await esci(pulsante());
    await vi.advanceTimersByTimeAsync(100);
    expect(bolle()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    await scompareFinto();

    await passaSopra(pulsante());
    await esci(pulsante());
    await vi.advanceTimersByTimeAsync(50);
    const b = bolla()!;
    await passaSopra(b);
    await vi.advanceTimersByTimeAsync(1000);
    expect(bolle()).toHaveLength(1);
    await esci(b);
    await scompareFinto();
  });

  it('aperto dal clic (o passaggio seguito da clic): uscire non chiude e Esc non propaga', async () => {
    fingiHover(true);
    monta();
    await fireEvent.click(pulsante());
    await esci(pulsante());
    await vi.advanceTimersByTimeAsync(1000);
    expect(bolle()).toHaveLength(1);

    cleanup();
    monta();
    await passaSopra(pulsante());
    await fireEvent.click(pulsante());
    await esci(pulsante());
    await vi.advanceTimersByTimeAsync(1000);
    expect(bolle()).toHaveLength(1);
    const { visti, fine } = ascoltaEsc();
    await fireEvent.keyDown(document.body, { key: 'Escape' });
    fine();
    await scompareFinto();
    expect(visti).not.toHaveBeenCalled();
  });

  it('il passaggio su un secondo fumetto chiude il primo', async () => {
    fingiHover(true);
    render(Fumetto, { tema: 'le rate', children: testo('Prima.') });
    render(Fumetto, { tema: 'il saldo', children: testo('Seconda.') });
    await passaSopra(pulsante('le rate'));
    await passaSopra(pulsante('il saldo'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(bolle()).toHaveLength(1);
    expect(bolla()!.textContent).toContain('Seconda.');
  });
});
