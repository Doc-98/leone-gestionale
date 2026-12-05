import { cleanup, render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { creaOrdine, perData, perTesto, type Ordine } from '../lib/ordine.svelte';
import MenuOrdina from './MenuOrdina.svelte';

const schermo = vi.hoisted(() => ({ media: false, larga: false }));
vi.mock('../lib/schermo.svelte', () => ({ schermo }));

interface Riga { nome: string; quando: string }
const ordineProva = (): Ordine<Riga> => creaOrdine<Riga>('menu-prova', [
  { id: 'nome', titolo: 'Persona', confronta: perTesto((r) => r.nome) },
  { id: 'quando', titolo: 'Data', confronta: perData((r) => r.quando), versoIniziale: 'giu', tipo: 'data' },
], { colonna: 'nome' });

beforeEach(() => {
  schermo.media = false;
  schermo.larga = false;
  const memoria = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => memoria.set(k, v), removeItem: (k: string) => memoria.delete(k) });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const pulsante = () => screen.getByRole('button', { name: /^Ordina per/ });

describe('MenuOrdina', () => {
  it('con le schede c\'è un pulsante «Ordina per» che dice la scelta di adesso', () => {
    render(MenuOrdina<Riga>, { props: { ordine: ordineProva() } });
    expect(pulsante()).toHaveAccessibleName('Ordina per: Persona, dalla A alla Z');
  });

  it('non si vede con meno di due colonne ordinabili né con l\'elenco vuoto', () => {
    const una = creaOrdine<Riga>('menu-una', [{ id: 'nome', titolo: 'Persona', confronta: perTesto((r) => r.nome) }], { colonna: 'nome' });
    render(MenuOrdina<Riga>, { props: { ordine: una } });
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    render(MenuOrdina<Riga>, { props: { ordine: ordineProva(), quante: 0 } });
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    render(MenuOrdina<Riga>, { props: { ordine: ordineProva(), quante: 3 } });
    expect(pulsante()).toBeTruthy();
  });

  it('con la tabella (da 768 px) non si vede: si ordina dalle intestazioni', () => {
    schermo.media = true;
    render(MenuOrdina<Riga>, { props: { ordine: ordineProva() } });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('una voce per colonna: la scelta ha la spunta e il verso a parole', async () => {
    render(MenuOrdina<Riga>, { props: { ordine: ordineProva() } });
    await userEvent.setup().click(pulsante());
    const voci = screen.getAllByRole('menuitemradio');
    expect(voci).toHaveLength(2);
    expect(voci[0]).toHaveAccessibleName('Persona · dalla A alla Z');
    expect(voci[0]).toHaveAttribute('aria-checked', 'true');
    expect(voci[0].querySelector('svg')).not.toBeNull();
    expect(voci[1]).toHaveAccessibleName('Data');
    expect(voci[1]).toHaveAttribute('aria-checked', 'false');
    expect(voci[1].querySelector('svg')).toBeNull();
  });

  it('toccare un\'altra colonna la sceglie dal suo verso iniziale e chiude il menu', async () => {
    const ordine = ordineProva();
    render(MenuOrdina<Riga>, { props: { ordine } });
    const u = userEvent.setup();
    await u.click(pulsante());
    await u.click(screen.getByRole('menuitemradio', { name: 'Data' }));
    expect([ordine.colonna, ordine.verso]).toEqual(['quando', 'giu']);
    expect(screen.queryByRole('menuitemradio')).toBeNull();
    expect(pulsante()).toHaveAccessibleName('Ordina per: Data, dal più recente');
  });

  it('toccare la colonna scelta inverte il verso', async () => {
    const ordine = ordineProva();
    render(MenuOrdina<Riga>, { props: { ordine } });
    const u = userEvent.setup();
    await u.click(pulsante());
    await u.click(screen.getByRole('menuitemradio', { name: /^Persona/ }));
    expect(ordine.verso).toBe('giu');
    await u.click(pulsante());
    expect(screen.getByRole('menuitemradio', { name: 'Persona · dalla Z alla A' })).toBeInTheDocument();
  });

  it('con la tastiera: Invio apre, le frecce scorrono, Invio sceglie', async () => {
    const ordine = ordineProva();
    render(MenuOrdina<Riga>, { props: { ordine } });
    const u = userEvent.setup();
    pulsante().focus();
    await u.keyboard('{Enter}');
    await vi.waitFor(() => expect(screen.getAllByRole('menuitemradio')[0]).toHaveFocus());
    await u.keyboard('{ArrowDown}{Enter}');
    expect(ordine.colonna).toBe('quando');
  });
});
