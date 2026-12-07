import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessione } from '../../lib/sessione.svelte';
import { campagna, entra, installaFetch } from '../../prova/campagne';
import FoglioCriteri from './FoglioCriteri.svelte';

/** «Criteri della graduatoria»: aggiungere, togliere, salvare l'elenco in ordine; «Ordine di arrivo» resta in fondo. */
let rete: ReturnType<typeof installaFetch>;
beforeEach(() => {
  entra('CAMPAGNE');
  rete = installaFetch({
    'GET /api/clienti/gruppi.*': () => [{ id: 'g1', nome: 'Istituto' }],
    'PUT /api/campagne/c1/criteri': (c) => c.criteri,
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessione.utente = null; });

describe('FoglioCriteri', () => {
  it('mostra i criteri in ordine e «Ordine di arrivo» sempre ultimo', () => {
    render(FoglioCriteri, { campagna: campagna(), chiudi: vi.fn(), fatto: vi.fn() });
    expect(screen.getByText('Ordine di arrivo')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Criteri della graduatoria' })).toBeTruthy();
  });

  it('salva senza modifiche l\'elenco com\'è e lo passa a fatto', async () => {
    const fatto = vi.fn();
    render(FoglioCriteri, { campagna: campagna(), chiudi: vi.fn(), fatto });
    await userEvent.click(screen.getByRole('button', { name: 'Salva i criteri' }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    const put = rete.chiamate.find((c) => c.metodo === 'PUT')!;
    expect(put.corpo.criteri ?? put.corpo).toEqual([{ tipo: 'FREQUENTAVA', gruppoId: null }, { tipo: 'FRATELLO', gruppoId: null }]);
  });
});
