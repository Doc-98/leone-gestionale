import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProvaScorri from '../prova/ProvaScorri.svelte';

const scrollByOriginale = window.scrollBy;
let scorri: ReturnType<typeof vi.fn>;
beforeEach(() => {
  scorri = vi.fn();
  window.scrollBy = scorri as unknown as typeof window.scrollBy;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.scrollBy = scrollByOriginale;
});

describe('scorriQui (azione)', () => {
  it('porta in vista il modulo lontano e mette il fuoco sul primo campo', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 2000, height: 100, bottom: 2100 } as DOMRect);
    render(ProvaScorri);
    expect(scorri).toHaveBeenCalledWith({ top: expect.any(Number), behavior: expect.any(String) });
    expect(scorri.mock.calls[0][0].top).toBeGreaterThan(0);
    expect(document.activeElement).toBe(screen.getByLabelText('Primo'));
  });

  it('un modulo già in vista non scorre, ma il fuoco va lo stesso al primo campo (non alla casella)', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 0, bottom: 100 } as DOMRect);
    render(ProvaScorri);
    expect(scorri).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByLabelText('Primo'));
  });

  it('senza campi di testo il fuoco va alla voce scelta del segmentato, non al modulo', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 0, bottom: 100 } as DOMRect);
    render(ProvaScorri, { props: { senzaCampi: true } });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Due' }));
  });

  it('dopo il disegno controlla ancora: se la pagina si è mossa, scorre', async () => {
    let top = 100;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top, height: 100, bottom: top + 100 }) as DOMRect);
    render(ProvaScorri);
    expect(scorri).not.toHaveBeenCalled();
    top = 3000; // una card sopra si è riempita e ha spinto giù il modulo
    await new Promise((r) => setTimeout(r, 450));
    expect(scorri).toHaveBeenCalled();
  });
});
