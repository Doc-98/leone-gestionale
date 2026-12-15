import { cleanup, render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Stagione } from '../lib/api';
import SceltaStagione from './SceltaStagione.svelte';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const s = (id: string, nome: string, dal: string, al: string): Stagione => ({ id, nome, dal, al, quota: null, quotaRimborsabile: false });
const stagioni = (): Stagione[] => [
  s('id27', '2026/27', '2026-09-01', '2027-08-31'),
  s('id28', '2027/28', '2027-09-01', '2028-08-31'),
  s('id25', '2025/26', '2025-09-01', '2026-08-31'),
];
const OGGI = '2026-11-23';

const tendina = () => screen.getByRole('combobox', { name: 'Stagione' }) as HTMLSelectElement;
function pillola(): HTMLElement {
  const id = tendina().getAttribute('aria-describedby');
  expect(id, 'la tendina deve avere aria-describedby').toBeTruthy();
  const el = document.getElementById(id!);
  expect(el, 'aria-describedby deve puntare a un elemento esistente').not.toBeNull();
  return el as HTMLElement;
}
const monta = (extra: Record<string, unknown> = {}) => {
  const onchange = vi.fn();
  render(SceltaStagione, { props: { stagioni: stagioni(), valore: 'id27', oggi: OGGI, onchange, ...extra } as never });
  return { onchange };
};

describe('SceltaStagione – tendina ed etichetta', () => {
  it('solo il nome nelle opzioni, in ordine di inizio, con etichetta predefinita «Stagione» o personalizzata', () => {
    monta({ valore: 'id25' });
    expect(screen.getAllByRole('option').map((o) => o.textContent?.trim())).toEqual(['2025/26', '2026/27', '2027/28']);
    expect(tendina().value).toBe('id25');
    cleanup();
    monta({ etichetta: 'Stagione del listino' });
    expect(screen.getByRole('combobox', { name: 'Stagione del listino' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Stagione' })).toBeNull();
  });
});

describe('SceltaStagione – pillola dello stato', () => {
  it('«in corso» (.pill.passa), «finita» (.pill senza varianti), «futura» (.pill.futura), estremi e data di oggi predefinita', () => {
    monta({ valore: 'id27' });
    expect(pillola()).toHaveClass('pill', 'passa');
    expect(pillola()).toHaveTextContent('in corso');
    cleanup();

    monta({ valore: 'id25' });
    expect(pillola()).toHaveClass('pill');
    expect(pillola()).not.toHaveClass('passa');
    expect(pillola()).not.toHaveClass('futura');
    expect(pillola()).toHaveTextContent('finita');
    cleanup();

    monta({ valore: 'id28' });
    expect(pillola()).toHaveClass('pill', 'futura');
    expect(pillola()).not.toHaveClass('passa');
    expect(pillola()).toHaveTextContent('futura');
    cleanup();

    monta({ valore: 'id27', oggi: '2027-08-31' });
    expect(pillola()).toHaveClass('passa');
    cleanup();
    monta({ valore: 'id27', oggi: '2027-09-01' });
    expect(pillola()).not.toHaveClass('passa');
    expect(pillola()).toHaveTextContent('finita');
    cleanup();

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-23T12:00:00'));
    render(SceltaStagione, { props: { stagioni: stagioni(), valore: 'id27', onchange: vi.fn() } as never });
    expect(pillola()).toHaveClass('passa');
  });
});

describe('SceltaStagione – cambio della scelta', () => {
  it('con valore valido non chiama onchange all\'apertura; cambiare chiama onchange e aggiorna la pillola', async () => {
    const { onchange } = monta({ valore: 'id27' });
    expect(onchange).not.toHaveBeenCalled();
    expect(pillola()).toHaveClass('passa');

    await userEvent.selectOptions(tendina(), '2027/28');
    expect(onchange).toHaveBeenCalledWith('id28');
    expect(tendina().value).toBe('id28');
    expect(pillola()).toHaveClass('futura');
    expect(pillola()).toHaveTextContent('futura');

    await userEvent.selectOptions(tendina(), '2025/26');
    expect(pillola()).not.toHaveClass('futura');
    expect(pillola()).not.toHaveClass('passa');
    expect(pillola()).toHaveTextContent('finita');
  });
});

describe('SceltaStagione – scelta iniziale ed elenco vuoto', () => {
  it('con valore vuoto, assente o non presente sceglie la stagione iniziale e chiama onchange', () => {
    for (const extra of [{ valore: '' }, { valore: 'sparita' }]) {
      const { onchange } = monta(extra);
      expect(tendina().value).toBe('id27');
      expect(onchange).toHaveBeenCalledWith('id27');
      expect(pillola()).toHaveClass('passa');
      cleanup();
    }
    const onchange = vi.fn();
    render(SceltaStagione, { props: { stagioni: stagioni(), oggi: OGGI, onchange } as never });
    expect(tendina().value).toBe('id27');
    expect(onchange).toHaveBeenCalledWith('id27');
  });

  it('nessuna in corso: futura più vicina; solo finite: l\'ultima', () => {
    const { onchange } = monta({
      valore: '',
      oggi: '2026-08-31',
      stagioni: [s('a', '2024/25', '2024-09-01', '2025-08-31'), s('b', '2026/27', '2026-09-01', '2027-08-31'), s('c', '2027/28', '2027-09-01', '2028-08-31')],
    });
    expect(onchange).toHaveBeenCalledWith('b');
    expect(pillola()).toHaveClass('futura');
    cleanup();

    const r2 = monta({ valore: '', oggi: '2030-01-01' });
    expect(r2.onchange).toHaveBeenCalledWith('id28');
    expect(pillola()).toHaveTextContent('finita');
  });

  it('con l\'elenco vuoto non disegna niente e non chiama onchange', () => {
    const onchange = vi.fn();
    const { container } = render(SceltaStagione, { props: { stagioni: [], valore: '', oggi: OGGI, onchange } as never });
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('option')).toBeNull();
    expect(container.querySelector('.pill')).toBeNull();
    expect(container.textContent?.trim()).toBe('');
    expect(onchange).not.toHaveBeenCalled();
  });
});
