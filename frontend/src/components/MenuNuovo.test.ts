import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MenuNuovo from './MenuNuovo.svelte';

afterEach(cleanup);

describe('MenuNuovo – la casella libera', () => {
  it('ha due voci, «Nuovo turno…» e «Nuovo evento…», e il fuoco va alla prima', async () => {
    render(MenuNuovo, { props: { etichetta: 'Aggiungi in Corsia 2', titolo: 'Corsia 2 · 17:00–17:45', scegli: () => {}, chiudi: () => {} } });
    const menu = screen.getByRole('menu', { name: 'Aggiungi in Corsia 2' });
    const voci = within(menu).getAllByRole('menuitem');
    expect(voci.map((v) => v.textContent?.trim())).toEqual(['Nuovo turno…', 'Nuovo evento…']);
    await waitFor(() => expect(document.activeElement).toBe(voci[0]));
    expect(screen.getByText('Corsia 2 · 17:00–17:45')).toBeInTheDocument();
  });

  it('ogni voce dice quale modulo aprire', async () => {
    const scegli = vi.fn();
    render(MenuNuovo, { props: { etichetta: 'Aggiungi', scegli, chiudi: () => {} } });
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Nuovo evento…' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Nuovo turno…' }));
    expect(scegli.mock.calls.map((c) => c[0])).toEqual(['evento', 'turno']);
  });

  it('se sotto non c\'è posto si apre verso l\'alto (anche sopra la barra in basso del telefono)', () => {
    const barra = document.createElement('nav');
    barra.className = 'basso';
    Object.defineProperty(barra, 'offsetParent', { get: () => document.body });
    barra.getBoundingClientRect = () => ({ top: 700, bottom: 760, left: 0, right: 320, width: 320, height: 60, x: 0, y: 700, toJSON() {} });
    document.body.append(barra);
    const proto = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () {
      return this.classList?.contains('menu-nuovo') ? ({ top: 650, bottom: 740, left: 0, right: 210, width: 210, height: 90, x: 0, y: 650, toJSON() {} } as DOMRect) : proto.call(this);
    };
    try {
      render(MenuNuovo, { props: { etichetta: 'Aggiungi', scegli: () => {}, chiudi: () => {} } });
      const menu = screen.getByRole('menu');
      expect(menu.style.top).toBe('auto');
      expect(menu.style.bottom).toContain('100%');
    } finally {
      HTMLElement.prototype.getBoundingClientRect = proto;
      barra.remove();
    }
  });

  it('con posto sotto resta com\'è (verso il basso)', () => {
    render(MenuNuovo, { props: { etichetta: 'Aggiungi', scegli: () => {}, chiudi: () => {} } });
    const menu = screen.getByRole('menu');
    expect(menu.style.top).toBe('');
    expect(menu.style.bottom).toBe('');
  });

  it('Esc chiude', async () => {
    const chiudi = vi.fn();
    render(MenuNuovo, { props: { etichetta: 'Aggiungi', scegli: () => {}, chiudi } });
    await fireEvent.keyDown(screen.getAllByRole('menuitem')[0], { key: 'Escape' });
    expect(chiudi).toHaveBeenCalled();
  });
});
