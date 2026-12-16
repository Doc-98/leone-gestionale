import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DURATA_PREDEFINITA_MS, toast } from './toast.svelte';

describe('toast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    toast.svuota();
  });

  afterEach(() => {
    toast.svuota();
    vi.useRealTimers();
  });

  it('mostra una notifica e la chiude automaticamente allo scadere', () => {
    toast.mostra('Salvato');
    expect(toast.elenco).toHaveLength(1);
    expect(toast.elenco[0].testo).toBe('Salvato');

    vi.advanceTimersByTime(DURATA_PREDEFINITA_MS);
    expect(toast.elenco).toHaveLength(0);
  });

  it('mantiene al massimo 3 notifiche visibili scartando la più vecchia', () => {
    toast.mostra('Uno');
    toast.mostra('Due');
    toast.mostra('Tre');
    toast.mostra('Quattro');
    expect(toast.elenco.map((v) => v.testo)).toEqual(['Due', 'Tre', 'Quattro']);
  });

  it('sospende il timer con pausa() e lo fa ripartire con riprendi()', () => {
    const id = toast.mostra('Turno spostato', { durataMs: 2000 });
    vi.advanceTimersByTime(1500);
    toast.pausa(id);
    vi.advanceTimersByTime(5000);
    expect(toast.elenco).toHaveLength(1);

    toast.riprendi(id);
    vi.advanceTimersByTime(2000);
    expect(toast.elenco).toHaveLength(0);
  });

  it('esegue la callback di annullamento e chiude la notifica', async () => {
    const annulla = vi.fn();
    const id = toast.mostra('Richiesta approvata', { annulla });
    await toast.eseguiAzione(id);
    expect(annulla).toHaveBeenCalledOnce();
    expect(toast.elenco).toHaveLength(0);
  });

  it('mantiene aperte le notifiche con durataMs 0, genera id distinti e conserva etichettaAzione', () => {
    const a = toast.mostra('Fisso', { durataMs: 0 });
    const b = toast.mostra('Personalizzato', { durataMs: 0, annulla: () => {}, etichettaAzione: 'Ripristina' });
    expect(a).not.toBe(b);
    vi.advanceTimersByTime(600000);
    expect(toast.elenco).toHaveLength(2);
    expect(toast.elenco[1].etichettaAzione).toBe('Ripristina');
    toast.chiudi(a);
    expect(toast.elenco).toHaveLength(1);
  });
});
