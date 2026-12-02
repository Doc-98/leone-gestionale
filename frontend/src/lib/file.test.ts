// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { scarica } from './file';

afterEach(() => vi.restoreAllMocks());

describe('scarica', () => {
  it('clicca un link nascosto con l\'indirizzo dato e poi lo toglie dalla pagina', () => {
    const visti: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      visti.push(this.getAttribute('href') ?? '');
      expect(document.body.contains(this)).toBe(true);
    });
    scarica('/api/riepilogo/csv?mese=2026-09');
    expect(visti).toEqual(['/api/riepilogo/csv?mese=2026-09']);
    expect(document.querySelector('a[href^="/api/riepilogo"]')).toBeNull();
  });
});
