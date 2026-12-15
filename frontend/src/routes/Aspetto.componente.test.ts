import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import Aspetto from './Aspetto.svelte';
import { densita } from '../lib/densita.svelte';

describe('Aspetto', () => {
  afterEach(() => {
    cleanup();
    densita.imposta('comoda');
  });

  it('permette di passare tra densità Comoda e Compatta aggiornando data-densita', async () => {
    render(Aspetto);
    const compatta = screen.getByRole('radio', { name: /Compatta/i });
    const comoda = screen.getByRole('radio', { name: /Comoda/i });
    expect(comoda.getAttribute('aria-checked')).toBe('true');

    await fireEvent.click(compatta);
    expect(compatta.getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.dataset.densita).toBe('compatta');

    await fireEvent.click(comoda);
    expect(comoda.getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.dataset.densita).toBeUndefined();
  });
});
