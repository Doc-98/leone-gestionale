import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import Scorciatoie from './Scorciatoie.svelte';

describe('Scorciatoie', () => {
  afterEach(cleanup);

  it('mostra le scorciatoie principali nel foglio e si chiude con Escape', async () => {
    const chiudi = vi.fn();
    render(Scorciatoie, { props: { chiudi } });

    expect(screen.getByRole('dialog', { name: 'Scorciatoie da tastiera' })).toBeInTheDocument();
    expect(screen.getByText(/Apri la ricerca rapida/i)).toBeInTheDocument();
    expect(screen.getByText(/Chiude fogli, menu e ricerca rapida/i)).toBeInTheDocument();

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(chiudi).toHaveBeenCalledOnce();
  });
});
