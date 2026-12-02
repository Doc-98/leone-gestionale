import { cleanup, render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PersonalizzaBarra from './PersonalizzaBarra.svelte';
import type { VoceNav } from '../lib/barraBasso';

afterEach(cleanup);
const voci: VoceNav[] = [
  { id: 'turni', nome: 'I miei turni', breve: 'Turni', icona: 'turni' },
  { id: 'richieste', nome: 'Le mie richieste', breve: 'Richieste', icona: 'richieste' },
  { id: 'ore', nome: 'Ore e compensi', breve: 'Ore', icona: 'ore' },
  { id: 'piano', nome: 'Piano vasca', breve: 'Piano', icona: 'piano' },
  { id: 'clienti', nome: 'Clienti', breve: 'Clienti', icona: 'clienti' },
  { id: 'mio-account', nome: 'Il mio account', breve: 'Account', icona: 'persona' },
];
const predefinite = ['turni', 'richieste', 'ore', 'piano'];
const apri = (extra: Partial<{ attuale: string[]; salva: (v: string[]) => void; chiudi: () => void }> = {}) =>
  render(PersonalizzaBarra, { props: { voci, attuale: predefinite, predefinite, salva: () => {}, chiudi: () => {}, ...extra } });

describe('PersonalizzaBarra', () => {
  it('le voci scelte hanno la ✓ e aria-pressed; con quattro scelte non se ne aggiunge una quinta', async () => {
    apri();
    expect(screen.getByRole('button', { name: 'Turni' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Turni' }).querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Clienti' }).querySelector('svg')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Clienti' }));
    expect(screen.getByRole('button', { name: 'Clienti' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Salva la barra' })).toBeDisabled(); // invariata
  });

  it('si salva solo con esattamente quattro voci e l\'ordine è quello della scelta', async () => {
    const salva = vi.fn();
    const chiudi = vi.fn();
    apri({ salva, chiudi });
    await userEvent.click(screen.getByRole('button', { name: 'Ore' }));
    expect(screen.getByRole('button', { name: 'Salva la barra' })).toBeDisabled(); // solo tre
    await userEvent.click(screen.getByRole('button', { name: 'Clienti' }));
    await userEvent.click(screen.getByRole('button', { name: 'Salva la barra' }));
    expect(salva).toHaveBeenCalledWith(['turni', 'richieste', 'piano', 'clienti']);
    expect(chiudi).toHaveBeenCalled();
  });

  it('«Ripristina» rimette le predefinite nella bozza, senza salvare', async () => {
    const salva = vi.fn();
    apri({ attuale: ['clienti', 'mio-account', 'ore', 'turni'], salva });
    expect(screen.getByRole('button', { name: 'Richieste' })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'Ripristina' }));
    expect(screen.getByRole('button', { name: 'Richieste' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Clienti' })).toHaveAttribute('aria-pressed', 'false');
    expect(salva).not.toHaveBeenCalled();
  });

  it('«Annulla» chiude senza salvare', async () => {
    const salva = vi.fn();
    const chiudi = vi.fn();
    apri({ salva, chiudi });
    await userEvent.click(screen.getByRole('button', { name: 'Ore' }));
    await userEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(chiudi).toHaveBeenCalled();
    expect(salva).not.toHaveBeenCalled();
  });
});
