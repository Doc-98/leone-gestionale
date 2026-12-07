import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessione } from '../../lib/sessione.svelte';
import { entra, installaFetch, json, nuova } from '../../prova/campagne';
import FoglioVerificaGruppo from './FoglioVerificaGruppo.svelte';

/** «Verifica il gruppo…»: le caselle tolte restano tolte; se una verifica fallisce dice quali sono andate. */
let rete: ReturnType<typeof installaFetch>;
const due = () => nuova('n4', 'Alice', 'Saggio', { gruppiDichiarati: [
  { appartenenzaId: 'a1', gruppoId: 'g1', nome: 'Istituto', verificata: false },
  { appartenenzaId: 'a2', gruppoId: 'g2', nome: 'Società', verificata: false },
] });
beforeEach(() => {
  entra('CLIENTI');
  rete = installaFetch({ 'POST /api/clienti/appartenenze/a1/verifica': () => json(204), 'POST /api/clienti/appartenenze/a2/verifica': () => json(204), 'GET /api/campagne/richieste/n4': () => nuova('n4', 'Alice', 'Saggio') });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessione.utente = null; });

describe('FoglioVerificaGruppo', () => {
  it('togliere tutte le caselle le lascia tolte e spegne il pulsante', async () => {
    render(FoglioVerificaGruppo, { richiesta: due(), chiudi: vi.fn(), fatto: vi.fn() });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Verifica «Istituto»' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Verifica «Società»' }));
    expect(screen.getByRole('checkbox', { name: 'Verifica «Istituto»' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Verifica «Società»' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Verifica il gruppo' })).toBeDisabled();
  });

  it('se la seconda fallisce, dice che la prima è andata e lascia da riprovare solo la seconda', async () => {
    rete.scrivi('POST /api/clienti/appartenenze/a2/verifica', () => json(500, { detail: 'Errore del server.' }));
    const fatto = vi.fn();
    render(FoglioVerificaGruppo, { richiesta: due(), chiudi: vi.fn(), fatto });
    await userEvent.click(screen.getByRole('button', { name: 'Verifica i gruppi' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent(/«Istituto» verificato, «Società» no/));
    expect(fatto).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: 'Verifica «Istituto»' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Verifica «Società»' })).toBeChecked();
    rete.scrivi('POST /api/clienti/appartenenze/a2/verifica', () => json(204));
    await userEvent.click(screen.getByRole('button', { name: 'Verifica il gruppo' }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    expect(rete.chiamate.filter((c) => c.url.endsWith('/a1/verifica'))).toHaveLength(1);
  });
});
