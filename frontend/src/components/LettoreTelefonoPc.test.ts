import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/api';
import { lettoreTelefono } from '../lib/lettore.svelte';
import { sessione } from '../lib/sessione.svelte';
import LettoreTelefonoPc from './LettoreTelefonoPc.svelte';

beforeEach(() => {
  localStorage.clear();
  delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
  lettoreTelefono.ripristinaScrivaniaPerTest();
  sessione.utente = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['BORSELLINO'], admin: false, deveCambiarePassword: false };
  sessione.pronto = true;
  vi.spyOn(api, 'statoCreditiBraccialetto').mockRejectedValue(new Error('no'));
});
afterEach(() => {
  lettoreTelefono.ripristinaScrivaniaPerTest();
  delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
  localStorage.clear();
  cleanup();
  vi.restoreAllMocks();
});

describe('LettoreTelefonoPc – tastiera', () => {
  it('Esc chiude il pannello «Lettori» e il fuoco torna al pulsante', async () => {
    render(LettoreTelefonoPc);
    const pulsante = screen.getByRole('button', { name: /Lettori/ });
    await fireEvent.click(pulsante);
    expect(screen.getByRole('region', { name: 'I lettori di questo PC' })).toBeInTheDocument();
    // «Collega un telefono» non è il pulsante scuro: nella vista c'è già quello della pagina
    expect(screen.getByRole('button', { name: 'Collega un telefono' })).toHaveClass('btn-secondary');
    screen.getByRole('button', { name: 'Collega un telefono' }).focus();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'I lettori di questo PC' })).toBeNull();
    expect(pulsante).toHaveFocus();
    expect(pulsante).toHaveAttribute('aria-expanded', 'false');
  });

  it('Esc con il pannello chiuso non fa nulla', async () => {
    render(LettoreTelefonoPc);
    const pulsante = screen.getByRole('button', { name: /Lettori/ });
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(pulsante).not.toHaveFocus();
  });

  it('fuori dal programma Windows permette di accendere la cattura tastiera fuori dai campi', async () => {
    render(LettoreTelefonoPc);
    await fireEvent.click(screen.getByRole('button', { name: /Lettori/ }));
    expect(screen.queryByRole('button', { name: 'Attiva' })).toBeNull();
    const interruttore = screen.getByRole('switch', { name: 'Cattura tastiera fuori dai campi' });
    expect(interruttore).toHaveAttribute('aria-checked', 'false');
    await fireEvent.click(interruttore);
    expect(interruttore).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: /Lettore tastiera attivo/ })).toBeInTheDocument();
  });
});

describe('LettoreTelefonoPc – programma Windows (PC/SC)', () => {
  it('mostra i lettori PC/SC, consente di attivare/fermare e cambiare ordine dei byte', async () => {
    const lettoreNome = 'ACS ACR122U PICC Interface 0';
    let ordineCorrente: 'standard' | 'invertito' = 'standard';
    let attivo = false;
    const ascoltatori = new Map<string, (e: { payload: unknown }) => void>();

    const invoke = vi.fn(async (comando: string, argomenti?: Record<string, unknown>) => {
      if (comando === 'stato_lettore_nfc') {
        return { attivo, lettore: attivo ? lettoreNome : null, lettori: [lettoreNome], ordineByte: ordineCorrente, ultimoCodice: null, errore: null };
      }
      if (comando === 'avvia_lettore_nfc') {
        attivo = true;
        ordineCorrente = (argomenti?.ordineByte as 'standard' | 'invertito') ?? 'standard';
        return { attivo: true, lettore: lettoreNome, lettori: [lettoreNome], ordineByte: ordineCorrente, ultimoCodice: null, errore: null };
      }
      if (comando === 'ferma_lettore_nfc') {
        attivo = false;
        return { attivo: false, lettore: null, lettori: [lettoreNome], ordineByte: ordineCorrente, ultimoCodice: null, errore: null };
      }
      if (comando === 'lettori_nfc') return [lettoreNome];
      return null;
    });
    const listen = vi.fn(async (evento: string, fn: (e: { payload: unknown }) => void) => {
      ascoltatori.set(evento, fn);
      return () => {
        ascoltatori.delete(evento);
      };
    });
    (window as unknown as { __TAURI__: unknown }).__TAURI__ = { core: { invoke }, event: { listen } };

    const ricevuti: string[] = [];
    const smetti = lettoreTelefono.ascolta((c) => ricevuti.push(c));

    render(LettoreTelefonoPc);
    await fireEvent.click(screen.getByRole('button', { name: /Lettori/ }));
    await waitFor(() => expect(screen.getByText(/ACS ACR122U PICC Interface 0/)).toBeInTheDocument());

    await fireEvent.click(screen.getByRole('button', { name: 'Attiva' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ferma' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Lettore collegato/ })).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'Invertito' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('avvia_lettore_nfc', {
        lettore: lettoreNome,
        ordineByte: 'invertito',
      }),
    );

    ascoltatori.get('nfc-lettura')?.({ payload: { codice: 'C3B2A104', lettore: lettoreNome, istante: '2026-04-14T10:00:00Z' } });
    expect(ricevuti).toEqual(['C3B2A104']);

    await fireEvent.click(screen.getByRole('button', { name: 'Ferma' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Attiva' })).toBeInTheDocument());
    smetti();
  });
});
