import { cleanup, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import BorsellinoCliente from './BorsellinoCliente.svelte';

/**
 * Il borsellino con e senza riassunto sopra. Nella scheda cliente (`conRiassunto`) credito, crediti e «Ricarica i crediti…» stanno nel
 * riassunto; nel banco phon e docce (Macchine) non c'è il riassunto, quindi restano qui. Persone inventate.
 */
const utente: Me = { accountId: 'a1', personaId: 'p0', email: 'segreteria@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['BORSELLINO'], admin: true, deveCambiarePassword: false };
const borsellino = {
  saldo: { euro: 12, crediti: 3, valoreCrediti: 6, inScadenza: 5, prossimaScadenza: '2099-03-31' },
  regole: { valoreCredito: 2, ricaricaMinima: 4, trasferibile: false, restituibile: false },
  movimenti: [], trasferibileA: [],
};

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'borsellino').mockResolvedValue(borsellino as never);
  vi.spyOn(api, 'utilizzi').mockResolvedValue([]);
  vi.spyOn(api, 'metodiPagamento').mockResolvedValue([]);
  vi.spyOn(api, 'statoCreditiBraccialetto').mockRejectedValue(new Error('no'));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('BorsellinoCliente', () => {
  it('senza riassunto (banco phon e docce): saldi e «Ricarica i crediti…» ci sono', async () => {
    render(BorsellinoCliente, { props: { personaId: 'p1' } });
    const card = (await screen.findByRole('heading', { name: 'Borsellino', level: 3 })).closest('section') as HTMLElement;
    expect(await within(card).findByText('Credito', { selector: '.lbl' })).toBeInTheDocument();
    expect(within(card).getByText('Phon e docce', { selector: '.lbl' })).toBeInTheDocument();
    expect(within(card).getByText(/^12(,00)?\s€/)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /Ricarica i crediti/ })).toBeInTheDocument();
  });

  it('con il riassunto sopra (scheda cliente): niente totali né ricarica, resta la scadenza', async () => {
    render(BorsellinoCliente, { props: { personaId: 'p1', conRiassunto: true } });
    const card = (await screen.findByRole('heading', { name: 'Borsellino', level: 3 })).closest('section') as HTMLElement;
    expect(await within(card).findByText(/scadono il/)).toBeInTheDocument();
    expect(within(card).queryByText('Credito', { selector: '.lbl' })).toBeNull();
    expect(within(card).queryByText('Phon e docce', { selector: '.lbl' })).toBeNull();
    expect(within(card).queryByRole('button', { name: /Ricarica i crediti/ })).toBeNull();
  });
});
