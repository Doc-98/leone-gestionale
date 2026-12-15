// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Aspetto from './Aspetto.svelte';

describe('Impostazioni › Aspetto, densità (specifica brief §2.A.1)', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.densita;
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    delete document.documentElement.dataset.densita;
  });

  it('ha la sezione id="imp-densita" con due radio Comoda e Compatta', () => {
    const { container } = render(Aspetto);
    const sez = container.querySelector('#imp-densita');
    expect(sez).not.toBeNull();
    expect(sez!.querySelectorAll('[role="radio"], input[type="radio"]')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /Comoda/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Compatta/ })).toBeTruthy();
  });

  it('scegliere Compatta salva la preferenza; tornare a Comoda la rimuove', async () => {
    render(Aspetto);
    await fireEvent.click(screen.getByRole('radio', { name: /Compatta/ }));
    expect(localStorage.getItem('leone:densita')).toBe('compatta');
    expect(document.documentElement.dataset.densita).toBe('compatta');
    await fireEvent.click(screen.getByRole('radio', { name: /Comoda/ }));
    expect(localStorage.getItem('leone:densita')).toBeNull();
    expect(document.documentElement.dataset.densita).toBeUndefined();
  });
});
