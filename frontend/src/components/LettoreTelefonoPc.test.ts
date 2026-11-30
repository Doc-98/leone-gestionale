import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import LettoreTelefonoPc from './LettoreTelefonoPc.svelte';

beforeEach(() => {
  sessione.utente = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['BORSELLINO'], admin: false, deveCambiarePassword: false };
  sessione.pronto = true;
  vi.spyOn(api, 'statoCreditiBraccialetto').mockRejectedValue(new Error('no'));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('LettoreTelefonoPc – tastiera', () => {
  it('Esc chiude il pannello «Lettori» e il fuoco torna al pulsante', async () => {
    render(LettoreTelefonoPc);
    const pulsante = screen.getByRole('button', { name: /Lettori/ });
    await fireEvent.click(pulsante);
    expect(screen.getByRole('region', { name: 'I lettori di questo PC' })).toBeInTheDocument();
    // «Collega un telefono» non è il pulsante scuro: nella vista c'è già quello della pagina
    expect(screen.getByRole('button', { name: 'Collega un telefono' })).toHaveClass('btn-secondary');
    screen.getByRole('button', { name: 'Collega un telefono' }).focus();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'I lettori di questo PC' })).toBeNull();
    expect(pulsante).toHaveFocus();
    expect(pulsante).toHaveAttribute('aria-expanded', 'false');
  });

  it('Esc con il pannello chiuso non fa nulla', async () => {
    render(LettoreTelefonoPc);
    const pulsante = screen.getByRole('button', { name: /Lettori/ });
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(pulsante).not.toHaveFocus();
  });
});
