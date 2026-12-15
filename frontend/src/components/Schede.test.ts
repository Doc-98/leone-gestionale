import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Scheda } from '../lib/schede';
import Schede from './Schede.svelte';

const SCHEDE: Scheda[] = [
  { id: 'riepilogo', nome: 'Riepilogo' },
  { id: 'corsi', nome: 'Corsi', segno: { testo: '1' } },
  { id: 'pagamenti', nome: 'Pagamenti', segno: { testo: 'da pagare', warn: true } },
  { id: 'documenti', nome: 'Documenti' },
  { id: 'storico', nome: 'Storico' },
];

const corpo = createRawSnippet((s: () => string) => ({
  render: () => `<p>Contenuto di ${s()}</p>`,
  setup: (el: Element) => {
    const t = setInterval(() => { const v = `Contenuto di ${s()}`; if (el.textContent !== v) el.textContent = v; }, 5);
    return () => clearInterval(t);
  },
}));

function monta(extra: Record<string, unknown> = {}) {
  return render(Schede, { schede: SCHEDE, attiva: 'riepilogo', etichetta: 'Sezioni della scheda', id: 'cliente', children: corpo, ...extra });
}
const tab = (nome: RegExp | string) => screen.getByRole('tab', { name: nome }) as HTMLElement;
const tabs = () => screen.getAllByRole('tab') as HTMLElement[];
const selezionata = () => tabs().filter((t) => t.getAttribute('aria-selected') === 'true');
const focusSu = (el: HTMLElement) => waitFor(() => expect(el).toHaveFocus(), { timeout: 2000 });
const pannello = () => screen.getByRole('tabpanel');

afterEach(cleanup);

describe('Schede – struttura, segni e accessibilità', () => {
  it('tablist con etichetta, ordine delle schede, segni (.sc-segno / warn), tabindex mobile e id collegati', async () => {
    monta({ attiva: 'corsi', id: 'cliente' });
    expect(screen.getByRole('tablist', { name: 'Sezioni della scheda' })).toBeInTheDocument();
    expect(tabs().map((t) => t.textContent)).toEqual([
      expect.stringContaining('Riepilogo'), expect.stringContaining('Corsi'), expect.stringContaining('Pagamenti'),
      expect.stringContaining('Documenti'), expect.stringContaining('Storico'),
    ]);
    expect(selezionata()).toHaveLength(1);
    for (const t of tabs()) {
      const attiva = t === tab(/Corsi/);
      expect(t).toHaveAttribute('aria-selected', attiva ? 'true' : 'false');
      expect(t).toHaveAttribute('tabindex', attiva ? '0' : '-1');
    }
    expect(tab(/Corsi/).id).toBe('cliente-tab-corsi');
    expect(tab(/Corsi/)).toHaveAttribute('aria-controls', 'cliente-pannello-corsi');
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(pannello().id).toBe('cliente-pannello-corsi');
    expect(pannello()).toHaveAttribute('aria-labelledby', 'cliente-tab-corsi');
    await waitFor(() => expect(within(pannello()).getByText('Contenuto di corsi')).toBeInTheDocument(), { timeout: 2000 });
    expect(screen.queryByText('Contenuto di riepilogo')).toBeNull();

    expect(tab(/Corsi/)).toHaveTextContent('1');
    expect(tab(/Pagamenti/)).toHaveTextContent('da pagare');
    expect(tab(/Pagamenti/).querySelector('.sc-segno')).toHaveClass('warn');
    expect(tab(/Riepilogo/).querySelector('.sc-segno')).toBeNull();
    tab(/Corsi/).focus();
    expect(tab(/Corsi/)).toHaveFocus();

    cleanup();
    monta({ id: 'ruoli', attiva: 'storico' });
    expect(tab(/Storico/).id).toBe('ruoli-tab-storico');
    expect(pannello().id).toBe('ruoli-pannello-storico');
  });

  it('il clic o il cambio della prop `attiva` cambia la scheda e il pannello', async () => {
    const u = userEvent.setup();
    const { rerender } = monta();
    await u.click(tab(/Documenti/));
    await waitFor(() => expect(tab(/Documenti/)).toHaveAttribute('aria-selected', 'true'));
    expect(selezionata()).toHaveLength(1);
    await waitFor(() => expect(within(pannello()).getByText('Contenuto di documenti')).toBeInTheDocument(), { timeout: 2000 });
    await waitFor(() => expect(screen.queryByText('Contenuto di riepilogo')).toBeNull(), { timeout: 2000 });
    expect(tab(/Documenti/)).toHaveAttribute('tabindex', '0');
    expect(tab(/Riepilogo/)).toHaveAttribute('tabindex', '-1');
    expect(pannello().id).toBe('cliente-pannello-documenti');
    expect(pannello()).toHaveAttribute('aria-labelledby', 'cliente-tab-documenti');

    await rerender({ attiva: 'storico' });
    await waitFor(() => expect(tab(/Storico/)).toHaveAttribute('aria-selected', 'true'));
    await waitFor(() => expect(within(pannello()).getByText('Contenuto di storico')).toBeInTheDocument(), { timeout: 2000 });
  });
});

describe('Schede – tastiera', () => {
  it('frecce destra/sinistra a giro, più frecce di fila e Home/End attivano spostando il focus; tasti verticali ignorati', async () => {
    const u = userEvent.setup();
    monta();
    tab(/Riepilogo/).focus();
    await u.keyboard('{ArrowDown}{ArrowUp}');
    expect(tab(/Riepilogo/)).toHaveAttribute('aria-selected', 'true');
    expect(tab(/Riepilogo/)).toHaveFocus();

    await u.keyboard('{ArrowRight}');
    await focusSu(tab(/Corsi/));
    expect(tab(/Corsi/)).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(within(pannello()).getByText('Contenuto di corsi')).toBeInTheDocument(), { timeout: 2000 });

    await u.keyboard('{ArrowRight}{ArrowRight}');
    await focusSu(tab(/Documenti/));
    expect(selezionata()).toEqual([tab(/Documenti/)]);

    await u.keyboard('{End}');
    await focusSu(tab(/Storico/));
    expect(tab(/Storico/)).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(within(pannello()).getByText('Contenuto di storico')).toBeInTheDocument(), { timeout: 2000 });

    await u.keyboard('{ArrowRight}');
    await focusSu(tab(/Riepilogo/));
    expect(tab(/Riepilogo/)).toHaveAttribute('aria-selected', 'true');

    await u.keyboard('{ArrowLeft}');
    await focusSu(tab(/Storico/));
    expect(tab(/Storico/)).toHaveAttribute('aria-selected', 'true');

    await u.keyboard('{Home}');
    await focusSu(tab(/Riepilogo/));
    expect(tab(/Riepilogo/)).toHaveAttribute('aria-selected', 'true');
  });

  it('Tab esce dal tablist senza passare per le altre schede; funziona anche con due sole schede', async () => {
    const u = userEvent.setup();
    monta({ attiva: 'corsi' });
    tab(/Corsi/).focus();
    await u.tab();
    expect(document.activeElement?.getAttribute('role')).not.toBe('tab');
    await u.tab({ shift: true });
    const el = document.activeElement as HTMLElement;
    if (el.getAttribute('role') === 'tab') expect(el).toBe(tab(/Corsi/));

    cleanup();
    monta({ attiva: 'account', schede: [{ id: 'account', nome: 'Account' }, { id: 'ruoli', nome: 'Ruoli' }] });
    tab(/Account/).focus();
    await u.keyboard('{ArrowRight}');
    await focusSu(tab(/Ruoli/));
    expect(pannello().id).toBe('cliente-pannello-ruoli');
  });
});

function fingiScorrimento(visibile = 300, totale = 700) {
  const memoria = new WeakMap<Element, number>();
  const proto = Element.prototype as unknown as Record<string, unknown>;
  const salvati = new Map<string, PropertyDescriptor | undefined>();
  const def = (nome: string, d: PropertyDescriptor) => {
    salvati.set(nome, Object.getOwnPropertyDescriptor(Element.prototype, nome));
    Object.defineProperty(Element.prototype, nome, { configurable: true, ...d });
  };
  const imposta = (el: Element, v: number) => {
    const nuovo = Math.max(0, Math.min(v, totale - visibile));
    if (nuovo === (memoria.get(el) ?? 0)) return;
    memoria.set(el, nuovo);
    el.dispatchEvent(new Event('scroll'));
  };
  def('clientWidth', { get: () => visibile });
  def('scrollWidth', { get: () => totale });
  def('scrollLeft', { get() { return memoria.get(this as Element) ?? 0; }, set(v: number) { imposta(this as Element, v); } });
  const vecchi = { scrollTo: proto.scrollTo, scrollBy: proto.scrollBy, scrollIntoView: proto.scrollIntoView };
  proto.scrollTo = function (this: Element, a: unknown, b?: unknown) {
    const x = typeof a === 'object' && a ? (a as { left?: number }).left : a;
    if (typeof x === 'number') imposta(this, x);
    else if (typeof b === 'number' && typeof a === 'number') imposta(this, a);
  };
  proto.scrollBy = function (this: Element, a: unknown) {
    const dx = typeof a === 'object' && a ? (a as { left?: number }).left : a;
    if (typeof dx === 'number') imposta(this, (memoria.get(this) ?? 0) + dx);
  };
  proto.scrollIntoView = function () {};
  vi.stubGlobal('ResizeObserver', class { constructor(private f: () => void) {} observe() { queueMicrotask(this.f); } unobserve() {} disconnect() {} });
  return () => {
    for (const [nome, d] of salvati) d ? Object.defineProperty(Element.prototype, nome, d) : delete (Element.prototype as unknown as Record<string, unknown>)[nome];
    Object.assign(proto, vecchi);
    vi.unstubAllGlobals();
  };
}

describe('Schede – frecce di scorrimento', () => {
  it('se le schede stanno non ci sono frecce', () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    monta();
    expect(screen.queryByRole('button', { name: 'Schede precedenti' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Schede successive' })).toBeNull();
    vi.unstubAllGlobals();
  });

  describe('quando non stanno', () => {
    let ripristina: () => void;
    beforeEach(() => { ripristina = fingiScorrimento(); });
    afterEach(() => ripristina());

    it('le frecce sono pulsanti fuori dal tablist, seguono la posizione di scorrimento e non cambiano la scheda attiva', async () => {
      const u = userEvent.setup();
      monta({ attiva: 'corsi' });
      const dx = await screen.findByRole('button', { name: 'Schede successive' });
      expect(dx.tagName).toBe('BUTTON');
      expect(screen.getByRole('tablist').contains(dx)).toBe(false);
      expect(tabs()).toHaveLength(SCHEDE.length);
      expect(screen.queryByRole('button', { name: 'Schede precedenti' })).toBeNull();

      await u.click(dx);
      await waitFor(() => expect(screen.getByRole('button', { name: 'Schede precedenti' })).toBeInTheDocument(), { timeout: 2000 });
      expect(selezionata()[0]).toBe(tab(/Corsi/));

      for (let i = 0; i < 5; i++) {
        const b = screen.queryByRole('button', { name: 'Schede successive' });
        if (!b) break;
        await u.click(b);
      }
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Schede successive' })).toBeNull(), { timeout: 2000 });
      expect(screen.getByRole('button', { name: 'Schede precedenti' })).toBeInTheDocument();

      for (let i = 0; i < 5; i++) {
        const b = screen.queryByRole('button', { name: 'Schede precedenti' });
        if (!b) break;
        await u.click(b);
      }
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Schede precedenti' })).toBeNull(), { timeout: 2000 });
      expect(screen.getByRole('button', { name: 'Schede successive' })).toBeInTheDocument();
    });
  });
});
