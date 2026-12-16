import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ToggleDensita from './ToggleDensita.svelte';
import Toast from './Toast.svelte';
import { densita, CHIAVE_DENSITA } from '../lib/densita.svelte';
import { toast } from '../lib/toast.svelte';

/** Brief «Audit UI/UX Ondata 3» §1.2 e §2: toggle rapido Comoda ⇄ Compatta, Toast con Annulla. */
const bottone = () => screen.getByRole('button', { name: /dens|compatt|comod/i });
const dataset = () => document.documentElement.dataset.densita;

beforeEach(() => {
  localStorage.clear();
  densita.imposta('comoda');
  toast.svuota();
});
afterEach(() => {
  cleanup();
  toast.svuota();
  localStorage.clear();
  densita.imposta('comoda');
});

describe('ToggleDensita', () => {
  it('parte su «comoda»: aria-pressed false e nessun data-densita', () => {
    render(ToggleDensita);
    expect(bottone()).toHaveAttribute('aria-pressed', 'false');
    expect(dataset()).toBeUndefined();
  });

  it('un clic passa a «compatta»: aria-pressed true, data-densita, localStorage e densita.scelta', async () => {
    render(ToggleDensita);
    await fireEvent.click(bottone());
    expect(bottone()).toHaveAttribute('aria-pressed', 'true');
    expect(dataset()).toBe('compatta');
    expect(localStorage.getItem(CHIAVE_DENSITA)).toBe('compatta');
    expect(densita.scelta).toBe('compatta');
  });

  it('alternanza ripetuta: comoda, compatta, comoda, compatta', async () => {
    render(ToggleDensita);
    const attesi = ['compatta', 'comoda', 'compatta', 'comoda', 'compatta'] as const;
    for (const atteso of attesi) {
      await fireEvent.click(bottone());
      expect(densita.scelta).toBe(atteso);
      expect(dataset()).toBe(atteso === 'compatta' ? 'compatta' : undefined);
      expect(bottone()).toHaveAttribute('aria-pressed', atteso === 'compatta' ? 'true' : 'false');
    }
  });

  it('mostra un Toast con «Annulla»', async () => {
    render(ToggleDensita);
    render(Toast);
    await fireEvent.click(bottone());
    expect(await screen.findByRole('button', { name: 'Annulla' })).toBeInTheDocument();
  });

  it('«Annulla» dal Toast ripristina data-densita, localStorage e aria-pressed', async () => {
    render(ToggleDensita);
    render(Toast);
    await fireEvent.click(bottone());
    expect(dataset()).toBe('compatta');
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla' }));
    expect(dataset()).toBeUndefined();
    expect(localStorage.getItem(CHIAVE_DENSITA)).toBeNull();
    expect(densita.scelta).toBe('comoda');
    expect(bottone()).toHaveAttribute('aria-pressed', 'false');
  });

  it('Annulla dopo il ritorno da compatta a comoda ripristina «compatta»', async () => {
    render(ToggleDensita);
    render(Toast);
    await fireEvent.click(bottone()); // compatta
    await fireEvent.click(bottone()); // comoda
    const annulla = screen.getAllByRole('button', { name: 'Annulla' }).at(-1)!;
    await fireEvent.click(annulla);
    expect(dataset()).toBe('compatta');
    expect(localStorage.getItem(CHIAVE_DENSITA)).toBe('compatta');
  });
});
