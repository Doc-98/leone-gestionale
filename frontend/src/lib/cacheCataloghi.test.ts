import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invalidaCataloghi, ottieniCatalogo, TTL_CATALOGHI_MS } from './cacheCataloghi';

describe('cacheCataloghi', () => {
  beforeEach(() => {
    invalidaCataloghi();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-18T10:00:00Z'));
  });

  afterEach(() => {
    invalidaCataloghi();
    vi.useRealTimers();
  });

  it('restituisce il valore dalla cache entro il TTL senza richiamare il loader', async () => {
    const carica = vi.fn().mockResolvedValue(['Nuoto base']);
    const a = await ottieniCatalogo('corsi', carica);
    const b = await ottieniCatalogo('corsi', carica);

    expect(a).toEqual(['Nuoto base']);
    expect(b).toEqual(['Nuoto base']);
    expect(carica).toHaveBeenCalledTimes(1);
  });

  it('ricarica dopo la scadenza del TTL', async () => {
    const carica = vi.fn().mockResolvedValueOnce(['v1']).mockResolvedValueOnce(['v2']);
    expect(await ottieniCatalogo('corsi', carica, 1000)).toEqual(['v1']);

    vi.advanceTimersByTime(999);
    expect(await ottieniCatalogo('corsi', carica, 1000)).toEqual(['v1']);
    expect(carica).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(await ottieniCatalogo('corsi', carica, 1000)).toEqual(['v2']);
    expect(carica).toHaveBeenCalledTimes(2);
  });

  it('usa il TTL predefinito di 5 minuti', async () => {
    const carica = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    expect(await ottieniCatalogo('gruppi', carica)).toBe(1);

    vi.advanceTimersByTime(TTL_CATALOGHI_MS - 1);
    expect(await ottieniCatalogo('gruppi', carica)).toBe(1);

    vi.advanceTimersByTime(1);
    expect(await ottieniCatalogo('gruppi', carica)).toBe(2);
  });

  it('deduplica le chiamate concorrenti in volo sulla stessa chiave', async () => {
    let risolvi!: (v: string[]) => void;
    const carica = vi.fn(() => new Promise<string[]>((r) => (risolvi = r)));

    const p1 = ottieniCatalogo('metodi', carica);
    const p2 = ottieniCatalogo('metodi', carica);
    expect(carica).toHaveBeenCalledTimes(1);

    risolvi(['Contanti', 'POS']);
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual(['Contanti', 'POS']);
    expect(r2).toEqual(['Contanti', 'POS']);
  });

  it('non salva in cache gli errori e riprova alla chiamata successiva', async () => {
    const carica = vi.fn().mockRejectedValueOnce(new Error('rete')).mockResolvedValueOnce(['ok']);

    await expect(ottieniCatalogo('regole', carica)).rejects.toThrow('rete');
    expect(await ottieniCatalogo('regole', carica)).toEqual(['ok']);
    expect(carica).toHaveBeenCalledTimes(2);
  });

  it('invalidaCataloghi(chiave) invalida solo quella chiave; senza argomenti svuota tutto', async () => {
    const c1 = vi.fn().mockResolvedValueOnce('a1').mockResolvedValueOnce('a2');
    const c2 = vi.fn().mockResolvedValueOnce('b1').mockResolvedValueOnce('b2');

    expect(await ottieniCatalogo('k1', c1)).toBe('a1');
    expect(await ottieniCatalogo('k2', c2)).toBe('b1');

    invalidaCataloghi('k1');
    expect(await ottieniCatalogo('k1', c1)).toBe('a2');
    expect(await ottieniCatalogo('k2', c2)).toBe('b1');
    expect(c2).toHaveBeenCalledTimes(1);

    invalidaCataloghi();
    expect(await ottieniCatalogo('k2', c2)).toBe('b2');
    expect(c2).toHaveBeenCalledTimes(2);
  });

  it('una richiesta in volo invalidata prima del completamento non sporca la cache', async () => {
    let risolviVecchia!: (v: string) => void;
    const vecchia = vi.fn(() => new Promise<string>((r) => (risolviVecchia = r)));
    const nuova = vi.fn().mockResolvedValue('fresca');

    const pVecchia = ottieniCatalogo('chip', vecchia);
    invalidaCataloghi('chip');
    risolviVecchia('stantia');
    expect(await pVecchia).toBe('stantia');

    expect(await ottieniCatalogo('chip', nuova)).toBe('fresca');
    expect(nuova).toHaveBeenCalledTimes(1);
  });
});
