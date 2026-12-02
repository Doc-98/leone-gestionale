import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import MostraTutto from './MostraTutto.svelte';

afterEach(cleanup);

describe('MostraTutto', () => {
  it('da chiuso dice «Mostra tutto», è un btn-sm btn-quieto con aria-expanded=false', () => {
    render(MostraTutto);
    const b = screen.getByRole('button', { name: 'Mostra tutto' });
    expect(b).toHaveClass('btn', 'btn-sm', 'btn-quieto');
    expect(b).toHaveAttribute('aria-expanded', 'false');
  });

  it('al tocco passa a «Solo gli ultimi» con aria-expanded=true e un tocco ancora torna indietro', async () => {
    render(MostraTutto);
    await fireEvent.click(screen.getByRole('button', { name: 'Mostra tutto' }));
    const aperto = screen.getByRole('button', { name: 'Solo gli ultimi' });
    expect(aperto).toHaveAttribute('aria-expanded', 'true');
    await fireEvent.click(aperto);
    expect(screen.getByRole('button', { name: 'Mostra tutto' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('il testo da chiuso può portare il conto', () => {
    render(MostraTutto, { props: { tutto: 'Tutte le richieste (7)' } });
    expect(screen.getByRole('button', { name: 'Tutte le richieste (7)' })).toBeInTheDocument();
  });
});
