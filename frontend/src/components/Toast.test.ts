import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import Toast from './Toast.svelte';
import { toast } from '../lib/toast.svelte';

describe('Toast', () => {
  afterEach(() => {
    cleanup();
    toast.svuota();
  });

  it('non rende nulla finché non ci sono notifiche e mostra testo + pulsante Annulla quando arriva un toast', async () => {
    const { container } = render(Toast);
    expect(container.querySelector('.pila-toast')).toBeNull();

    const annulla = vi.fn();
    toast.mostra('Turno assegnato', { annulla, durataMs: 0, tono: 'ok' });

    const stato = await screen.findByRole('status');
    expect(stato.textContent).toContain('Turno assegnato');

    const bottone = screen.getByRole('button', { name: 'Annulla' });
    await fireEvent.click(bottone);
    expect(annulla).toHaveBeenCalledOnce();
    expect(toast.elenco).toHaveLength(0);
  });

  it('permette di chiudere una notifica dal pulsante Chiudi', async () => {
    render(Toast);
    toast.mostra('Promemoria inviato', { durataMs: 0 });

    const chiudi = await screen.findByRole('button', { name: 'Chiudi la notifica' });
    expect(screen.queryByRole('button', { name: 'Annulla' })).toBeNull();
    await fireEvent.click(chiudi);
    expect(toast.elenco).toHaveLength(0);
  });

  it('supporta etichettaAzione personalizzata e limita il DOM a 3 notifiche', async () => {
    render(Toast);
    toast.mostra('Uno', { durataMs: 0 });
    toast.mostra('Due', { durataMs: 0 });
    toast.mostra('Tre', { durataMs: 0 });
    toast.mostra('Quattro', { durataMs: 0, annulla: () => {}, etichettaAzione: 'Ripristina' });

    expect(await screen.findByRole('button', { name: 'Ripristina' })).toBeInTheDocument();
    expect(screen.queryByText('Uno')).toBeNull();
    expect(screen.getByText('Due')).toBeInTheDocument();
  });
});
