import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Clienti from './Clienti.svelte';
import { api, type VoceElencoClienti } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';

const riga = (n: string, p: Partial<VoceElencoClienti> = {}): VoceElencoClienti => ({
  id: `id-${n}`, nome: n, cognome: 'Provetta', dataNascita: '1990-01-01', eta: 36, email: null, telefono: null,
  attivo: true, certificatoStato: 'VALIDO', tesserato: true, debito: 0, ...p,
});

describe('Clienti, directory (specifica)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    schermo.larga = true;
    sessione.utente = { permessi: ['CLIENTI'], ruoli: [] } as never;
    location.hash = '#/clienti';
    vi.spyOn(api, 'elencoClienti').mockResolvedValue({ risultati: [riga('Aldo'), riga('Bruna')], totale: 2, limite: 25, offset: 0 } as never);
  });
  afterEach(() => { cleanup(); location.hash = ''; sessione.utente = null; });

  it('mostra l’elenco ricevuto dal servizio', async () => {
    render(Clienti);
    expect(await screen.findByText(/Aldo/)).toBeInTheDocument();
    expect(screen.getByText(/Bruna/)).toBeInTheDocument();
  });

  it('offre i cinque filtri a chip', async () => {
    render(Clienti);
    await screen.findByText(/Aldo/);
    for (const nome of ['Tutti', 'Attivi', 'Con debito', 'Certificato scaduto', 'Minori']) {
      expect(screen.getAllByText(nome).length, nome).toBeGreaterThan(0);
    }
  });

  it('scegliere «Attivi» richiede l’elenco con il filtro «attivi»', async () => {
    render(Clienti);
    await screen.findByText(/Aldo/);
    await fireEvent.click(screen.getAllByText('Attivi')[0]);
    await waitFor(() => expect(api.elencoClienti).toHaveBeenCalledWith(expect.anything(), 'attivi', expect.anything(), expect.anything()));
  });

  it('scegliere «Minori» richiede il filtro «minori»', async () => {
    render(Clienti);
    await screen.findByText(/Aldo/);
    await fireEvent.click(screen.getAllByText('Minori')[0]);
    await waitFor(() => expect(api.elencoClienti).toHaveBeenCalledWith(expect.anything(), 'minori', expect.anything(), expect.anything()));
  });

  it('con «#/clienti?nuovo=1» si apre subito il foglio «Nuovo cliente»', async () => {
    location.hash = '#/clienti?nuovo=1';
    render(Clienti);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getAllByText(/Nuovo cliente/i).length).toBeGreaterThan(0);
  });

  it('senza «nuovo=1» il foglio non c’è', async () => {
    render(Clienti);
    await screen.findByText(/Aldo/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('c’è il pulsante «Esporta CSV»', async () => {
    render(Clienti);
    await screen.findByText(/Aldo/);
    expect(screen.getAllByText(/Esporta CSV/i).length).toBeGreaterThan(0);
  });
});
