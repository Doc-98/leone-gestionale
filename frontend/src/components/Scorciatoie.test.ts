import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import Scorciatoie from './Scorciatoie.svelte';
import type { Me, Permesso } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';

const utente = (permessi: Permesso[]): Me => ({
  accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova',
  ruoli: [{ ruolo: 'SEGRETERIA', impiantoId: null }], permessi, admin: false, deveCambiarePassword: false,
});
const haTasto = (t: string) => screen.queryAllByText(t, { exact: true }).length > 0;

describe('Scorciatoie', () => {
  beforeEach(() => {
    schermo.larga = true;
    sessione.pronto = true;
    sessione.utente = utente(['CLIENTI']);
  });

  afterEach(() => {
    cleanup();
    schermo.larga = false;
    sessione.utente = null;
  });

  it('mostra le scorciatoie principali nel foglio e si chiude con Escape', async () => {
    const chiudi = vi.fn();
    render(Scorciatoie, { props: { chiudi } });

    expect(screen.getByRole('dialog', { name: 'Scorciatoie da tastiera' })).toBeInTheDocument();
    expect(screen.getByText(/Apri la ricerca rapida/i)).toBeInTheDocument();
    expect(screen.getByText(/Chiude fogli, menu e ricerca rapida/i)).toBeInTheDocument();

    await fireEvent.keyDown(document, { key: 'Escape' });
    expect(chiudi).toHaveBeenCalled();
  });

  it('mostra «/» solo con permesso CLIENTI o BRACCIALETTI', () => {
    sessione.utente = utente(['CLIENTI']);
    const { unmount } = render(Scorciatoie, { props: { chiudi: vi.fn() } });
    expect(haTasto('/')).toBe(true);
    unmount();

    sessione.utente = utente(['BRACCIALETTI']);
    const r2 = render(Scorciatoie, { props: { chiudi: vi.fn() } });
    expect(haTasto('/')).toBe(true);
    r2.unmount();

    sessione.utente = utente(['PAGAMENTI']);
    render(Scorciatoie, { props: { chiudi: vi.fn() } });
    expect(haTasto('/')).toBe(false);
  });

  it('mostra «[» e Alt solo su desktop (schermo largo)', () => {
    schermo.larga = true;
    const { unmount } = render(Scorciatoie, { props: { chiudi: vi.fn() } });
    expect(haTasto('[')).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Scorciatoie da tastiera' }).textContent).toMatch(/Alt/);
    unmount();

    schermo.larga = false;
    render(Scorciatoie, { props: { chiudi: vi.fn() } });
    expect(haTasto('[')).toBe(false);
    expect(screen.getByRole('dialog', { name: 'Scorciatoie da tastiera' }).textContent).not.toMatch(/Alt/);
  });
});
