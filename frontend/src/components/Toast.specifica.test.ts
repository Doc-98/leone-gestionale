import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Toast from './Toast.svelte';
import { toast } from '../lib/toast.svelte';

describe('Toast componente (specifica brief §2.A.2)', () => {
  beforeEach(() => toast.svuota());
  afterEach(() => {
    cleanup();
    toast.svuota();
  });

  it('mostra il testo del messaggio', async () => {
    render(Toast);
    toast.mostra('Turno confermato');
    expect(await screen.findByText('Turno confermato')).toBeTruthy();
  });

  it('senza callback non c\'è il pulsante Annulla', async () => {
    render(Toast);
    toast.mostra('Solo informativo');
    await screen.findByText('Solo informativo');
    expect(screen.queryByRole('button', { name: 'Annulla' })).toBeNull();
  });

  it('con annulla: il pulsante Annulla chiama la callback e chiude', async () => {
    const annulla = vi.fn();
    render(Toast);
    toast.mostra('Turno spostato', { annulla });
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla' }));
    expect(annulla).toHaveBeenCalledTimes(1);
    expect(toast.elenco).toHaveLength(0);
  });

  it('etichettaAzione personalizzata sul pulsante', async () => {
    render(Toast);
    toast.mostra('Eliminato', { annulla: () => {}, etichettaAzione: 'Ripristina' });
    expect(await screen.findByRole('button', { name: 'Ripristina' })).toBeTruthy();
  });

  it('mostra al massimo 3 notifiche', async () => {
    render(Toast);
    for (const t of ['uno', 'due', 'tre', 'quattro']) toast.mostra(t, { durataMs: 0 });
    await screen.findByText('quattro');
    expect(screen.queryByText('uno')).toBeNull();
    expect(screen.getByText('due')).toBeTruthy();
  });
});
