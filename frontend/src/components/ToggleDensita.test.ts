import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import ToggleDensita from './ToggleDensita.svelte';
import Toast from './Toast.svelte';
import { CHIAVE_DENSITA, densita } from '../lib/densita.svelte';
import { toast } from '../lib/toast.svelte';

const bottone = () => screen.getByRole('button', { name: /Comoda|Compatta/i });

describe('ToggleDensita', () => {
  beforeEach(() => {
    localStorage.clear();
    densita.imposta('comoda');
    toast.svuota();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    densita.imposta('comoda');
    toast.svuota();
  });

  it('parte su Comoda e alterna ripetutamente aggiornando aria-pressed, data-densita e localStorage', async () => {
    render(ToggleDensita);
    expect(bottone()).toHaveAttribute('aria-pressed', 'false');
    expect(document.documentElement.dataset.densita).toBeUndefined();

    for (const atteso of ['compatta', 'comoda', 'compatta', 'comoda', 'compatta'] as const) {
      await fireEvent.click(bottone());
      expect(densita.scelta).toBe(atteso);
      expect(document.documentElement.dataset.densita).toBe(atteso === 'compatta' ? 'compatta' : undefined);
      expect(localStorage.getItem(CHIAVE_DENSITA)).toBe(atteso === 'compatta' ? 'compatta' : null);
      expect(bottone()).toHaveAttribute('aria-pressed', atteso === 'compatta' ? 'true' : 'false');
    }
  });

  it('mostra un Toast con Annulla che ripristina lo stato precedente in entrambe le direzioni', async () => {
    render(ToggleDensita);
    render(Toast);

    await fireEvent.click(bottone());
    expect(document.documentElement.dataset.densita).toBe('compatta');
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla' }));
    expect(document.documentElement.dataset.densita).toBeUndefined();
    expect(localStorage.getItem(CHIAVE_DENSITA)).toBeNull();
    expect(densita.scelta).toBe('comoda');
    expect(bottone()).toHaveAttribute('aria-pressed', 'false');

    await fireEvent.click(bottone()); // compatta
    await fireEvent.click(bottone()); // comoda
    const annulla = screen.getAllByRole('button', { name: 'Annulla' }).at(-1)!;
    await fireEvent.click(annulla);
    expect(document.documentElement.dataset.densita).toBe('compatta');
    expect(localStorage.getItem(CHIAVE_DENSITA)).toBe('compatta');
  });
});
