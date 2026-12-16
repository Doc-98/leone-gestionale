import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Scorciatoie from './Scorciatoie.svelte';
import type { Me, Permesso } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';

/** Brief «Audit UI/UX Ondata 3» §1.1: il foglio «Scorciatoie da tastiera», adattato a desktop e permessi. Dati inventati. */
const utente = (permessi: Permesso[]): Me => ({
  accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova',
  ruoli: [{ ruolo: 'SEGRETERIA', impiantoId: null }], permessi, admin: false, deveCambiarePassword: false,
});
const dialogo = () => screen.getByRole('dialog', { name: 'Scorciatoie da tastiera' });
const haTasto = (t: string) => screen.queryAllByText(t, { exact: true }).length > 0;

beforeEach(() => { schermo.larga = true; sessione.pronto = true; sessione.utente = utente(['CLIENTI']); });
afterEach(() => { cleanup(); schermo.larga = false; sessione.utente = null; });

describe('Scorciatoie – foglio', () => {
  it('è un dialog intitolato «Scorciatoie da tastiera»', () => {
    render(Scorciatoie, { props: { chiudi: vi.fn() } });
    expect(dialogo()).toBeInTheDocument();
  });

  it('Escape chiama chiudi', async () => {
    const chiudi = vi.fn();
    render(Scorciatoie, { props: { chiudi } });
    await fireEvent.keyDown(document, { key: 'Escape' });
    expect(chiudi).toHaveBeenCalled();
  });

  it('con CLIENTI mostra la scorciatoia «/»', () => {
    sessione.utente = utente(['CLIENTI']);
    render(Scorciatoie, { props: { chiudi: vi.fn() } });
    expect(haTasto('/')).toBe(true);
  });

  it('con BRACCIALETTI mostra la scorciatoia «/»', () => {
    sessione.utente = utente(['BRACCIALETTI']);
    render(Scorciatoie, { props: { chiudi: vi.fn() } });
    expect(haTasto('/')).toBe(true);
  });

  it('senza CLIENTI né BRACCIALETTI non mostra «/»', () => {
    sessione.utente = utente(['PAGAMENTI']);
    render(Scorciatoie, { props: { chiudi: vi.fn() } });
    expect(haTasto('/')).toBe(false);
  });

  it('su desktop mostra «[» e Alt', () => {
    schermo.larga = true;
    render(Scorciatoie, { props: { chiudi: vi.fn() } });
    expect(haTasto('[')).toBe(true);
    expect(dialogo().textContent).toMatch(/Alt/);
  });

  it('non su desktop niente «[» né Alt', () => {
    schermo.larga = false;
    render(Scorciatoie, { props: { chiudi: vi.fn() } });
    expect(haTasto('[')).toBe(false);
    expect(dialogo().textContent).not.toMatch(/Alt/);
  });
});
