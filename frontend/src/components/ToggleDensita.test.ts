import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import ToggleDensita from './ToggleDensita.svelte';
import { densita } from '../lib/densita.svelte';
import { toast } from '../lib/toast.svelte';

describe('ToggleDensita', () => {
  afterEach(() => {
    cleanup();
    densita.imposta('comoda');
    toast.svuota();
  });

  it('alterna Comoda e Compatta aggiornando data-densita e offrendo Annulla nel toast', async () => {
    render(ToggleDensita);
    const btn = screen.getByRole('button', { name: 'Comoda' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');

    await fireEvent.click(btn);
    expect(screen.getByRole('button', { name: 'Compatta' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.dataset.densita).toBe('compatta');
    expect(toast.elenco).toHaveLength(1);

    await toast.eseguiAzione(toast.elenco[0].id);
    expect(densita.scelta).toBe('comoda');
    expect(document.documentElement.dataset.densita).toBeUndefined();
  });
});
