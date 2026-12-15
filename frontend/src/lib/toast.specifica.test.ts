import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from './toast.svelte';

describe('Toast (specifica brief §2.A.2)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    toast.svuota();
  });
  afterEach(() => {
    toast.svuota();
    vi.useRealTimers();
  });

  it('mostra un messaggio e lo chiude dopo 4500 ms', () => {
    toast.mostra('Fatto');
    expect(toast.elenco).toHaveLength(1);
    vi.advanceTimersByTime(4499);
    expect(toast.elenco).toHaveLength(1);
    vi.advanceTimersByTime(2);
    expect(toast.elenco).toHaveLength(0);
  });

  it('al massimo 3 visibili: la quarta scarta la più vecchia', () => {
    toast.mostra('uno');
    toast.mostra('due');
    toast.mostra('tre');
    toast.mostra('quattro');
    expect(toast.elenco.map((v) => v.testo)).toEqual(['due', 'tre', 'quattro']);
  });

  it('durataMs personalizzata', () => {
    toast.mostra('lungo', { durataMs: 10000 });
    vi.advanceTimersByTime(9999);
    expect(toast.elenco).toHaveLength(1);
    vi.advanceTimersByTime(2);
    expect(toast.elenco).toHaveLength(0);
  });

  it('durataMs 0: resta aperto finché non lo si chiude', () => {
    const id = toast.mostra('fisso', { durataMs: 0 });
    vi.advanceTimersByTime(600000);
    expect(toast.elenco).toHaveLength(1);
    toast.chiudi(id);
    expect(toast.elenco).toHaveLength(0);
  });

  it('pausa ferma il timer, riprendi lo riavvia', () => {
    const id = toast.mostra('pausa');
    toast.pausa(id);
    vi.advanceTimersByTime(60000);
    expect(toast.elenco).toHaveLength(1);
    toast.riprendi(id);
    vi.advanceTimersByTime(4600);
    expect(toast.elenco).toHaveLength(0);
  });

  it('annulla ed etichettaAzione: valori predefiniti e personalizzati', () => {
    toast.mostra('a', { annulla: () => {} });
    toast.mostra('b', { annulla: () => {}, etichettaAzione: 'Ripristina' });
    expect(toast.elenco[0].etichettaAzione).toBe('Annulla');
    expect(toast.elenco[1].etichettaAzione).toBe('Ripristina');
  });

  it('eseguiAzione invoca la callback e chiude la notifica', async () => {
    const annulla = vi.fn();
    const id = toast.mostra('x', { annulla });
    await toast.eseguiAzione(id);
    expect(annulla).toHaveBeenCalledTimes(1);
    expect(toast.elenco).toHaveLength(0);
  });

  it('gli id sono distinti', () => {
    const a = toast.mostra('a');
    const b = toast.mostra('b');
    expect(a).not.toBe(b);
  });
});
