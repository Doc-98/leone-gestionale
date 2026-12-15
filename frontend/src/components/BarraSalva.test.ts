import { cleanup, render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BarraSalva from './BarraSalva.svelte';

afterEach(cleanup);

const base = { modifiche: 1, valida: true, onannulla: () => {}, onsalva: () => {} };

describe('BarraSalva – regione annunciata', () => {
  it('la regione status c\'è anche senza modifiche, vuota', () => {
    render(BarraSalva, { ...base, modifiche: 0 });
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('con le modifiche la regione ha il solo testo, i pulsanti sono fuori', () => {
    render(BarraSalva, { ...base, modifiche: 2 });
    const regione = screen.getByRole('status');
    expect(regione).toHaveTextContent('2 modifiche da salvare');
    expect(regione.querySelector('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Salva' }).closest('[role="status"]')).toBeNull();
  });

  it('è la stessa regione che passa da vuota a piena (così l\'annuncio parte)', async () => {
    const { rerender } = render(BarraSalva, { ...base, modifiche: 0 });
    const prima = screen.getByRole('status');
    await rerender({ ...base, modifiche: 1 });
    expect(screen.getByRole('status')).toBe(prima);
    expect(prima).toHaveTextContent('1 modifica da salvare');
  });
});

describe('BarraSalva – quando compare e testo', () => {
  it('senza modifiche (0) non compare: né testo né pulsanti', () => {
    render(BarraSalva, { ...base, modifiche: 0 });
    expect(screen.queryByText(/da salvare/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Annulla' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salva' })).toBeNull();
  });

  it('con una modifica compare con «1 modifica da salvare» e i due pulsanti', () => {
    render(BarraSalva, { ...base, modifiche: 1 });
    expect(screen.getByText('1 modifica da salvare')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Annulla' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Salva' })).toBeVisible();
  });

  it('3 modifiche: «3 modifiche da salvare» e segue il numero quando cambia', async () => {
    const { rerender } = render(BarraSalva, { ...base, modifiche: 3 });
    expect(screen.getByText('3 modifiche da salvare')).toBeVisible();
    expect(screen.queryByText('3 modifica da salvare')).toBeNull();
    await rerender({ ...base, modifiche: 1 });
    expect(screen.getByText('1 modifica da salvare')).toBeTruthy();
  });
});

describe('BarraSalva – pulsanti', () => {
  it('sono due veri <button type="button">: «Annulla» e esattamente «Salva»', () => {
    render(BarraSalva, base);
    const pulsanti = screen.getAllByRole('button');
    expect(pulsanti.map((b) => b.textContent?.trim())).toEqual(['Annulla', 'Salva']);
    expect(screen.queryByRole('button', { name: /Salva le modifiche/ })).toBeNull();
    for (const b of pulsanti) {
      expect(b.tagName).toBe('BUTTON');
      expect(b.getAttribute('type')).toBe('button');
    }
  });

  it('«Annulla» chiama onannulla una volta e non onsalva; nulla prima del clic', async () => {
    const onannulla = vi.fn();
    const onsalva = vi.fn();
    render(BarraSalva, { ...base, onannulla, onsalva });
    expect(onannulla).not.toHaveBeenCalled();
    expect(onsalva).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(onannulla).toHaveBeenCalledTimes(1);
    expect(onsalva).not.toHaveBeenCalled();
  });

  it('«Salva» chiama onsalva una volta e non onannulla', async () => {
    const onannulla = vi.fn();
    const onsalva = vi.fn();
    render(BarraSalva, { ...base, onannulla, onsalva });
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    expect(onsalva).toHaveBeenCalledTimes(1);
    expect(onannulla).not.toHaveBeenCalled();
  });
});

describe('BarraSalva – bozza non valida', () => {
  it('con la bozza non valida «Salva» è disabilitato e il clic non chiama onsalva', async () => {
    const onsalva = vi.fn();
    render(BarraSalva, { ...base, valida: false, onsalva });
    const salva = screen.getByRole('button', { name: 'Salva' }) as HTMLButtonElement;
    expect(salva.disabled).toBe(true);
    await userEvent.click(salva);
    expect(onsalva).not.toHaveBeenCalled();
  });

  it('«Annulla» resta attivo e funziona anche con la bozza non valida', async () => {
    const onannulla = vi.fn();
    render(BarraSalva, { ...base, valida: false, onannulla });
    const annulla = screen.getByRole('button', { name: 'Annulla' }) as HTMLButtonElement;
    expect(annulla.disabled).toBe(false);
    await userEvent.click(annulla);
    expect(onannulla).toHaveBeenCalledTimes(1);
  });

  it('con la bozza valida «Salva» è abilitato', () => {
    render(BarraSalva, { ...base, valida: true });
    expect((screen.getByRole('button', { name: 'Salva' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('senza modifiche e bozza non valida non compare comunque nulla', () => {
    render(BarraSalva, { ...base, modifiche: 0, valida: false });
    expect(screen.queryByRole('button')).toBeNull();
  });
});
