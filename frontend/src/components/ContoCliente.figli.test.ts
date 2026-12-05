import { cleanup, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Conto, type Me } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import ContoCliente from './ContoCliente.svelte';

/**
 * «Registra un pagamento…» dal riassunto (ADR 0035): da un genitore propone gli addebiti aperti propri e dei figli (i familiari
 * ASSISTITO), non quelli di tutori e fratelli; con `soloScaduti` solo gli scaduti. Persone e importi inventati.
 */
const utente: Me = { accountId: 'a1', personaId: 'p0', email: 'segreteria@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['PAGAMENTI'], admin: false, deveCambiarePassword: false };
const addebito = (id: string, personaId: string, persona: string, descrizione: string, residuo: number, stato = 'DA_PAGARE') => ({
  id, personaId, persona, descrizione, importo: residuo, pagato: 0, residuo, scadenza: '2099-01-01', stato, origine: 'ALTRO',
  riferimentoId: null, rata: null, rate: null, note: null, annullatoIl: null, motivoAnnullamento: null, pagamenti: [],
});
const familiare = (legame: string, personaId: string, nome: string, aperti: unknown[]) => ({ personaId, nome, relazione: null, legame, totali: { daPagare: 0, scaduto: 0, credito: 0, daIncassare: 0 }, aperti });
const conto = () => ({
  personaId: 'p1', totali: { daPagare: 20, scaduto: 0, credito: 0, daIncassare: 0 },
  addebiti: [addebito('d1', 'p1', 'Elia Prova', 'Quota propria', 20)],
  pagamenti: [],
  famiglia: [
    familiare('ASSISTITO', 'f1', 'Gaia Prova', [addebito('d2', 'f1', 'Gaia Prova', 'Corso della figlia', 260), addebito('d3', 'f1', 'Gaia Prova', 'Gita della figlia', 15, 'SCADUTO')]),
    familiare('TUTORE', 't1', 'Nonna Prova', [addebito('d4', 't1', 'Nonna Prova', 'Spesa della nonna', 900)]),
    familiare('FRATELLO', 'r1', 'Luca Prova', [addebito('d5', 'r1', 'Luca Prova', 'Corso del fratello', 40)]),
  ],
  paganti: [{ personaId: 'p1', nome: 'Elia Prova', relazione: null }], borsellini: [{ personaId: 'p1', euro: 0, crediti: 0 }],
}) as unknown as Conto;

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'metodiPagamento').mockResolvedValue([]);
  vi.spyOn(api, 'societa').mockResolvedValue({ pagamentiFamiglia: 'A_SCELTA' } as never);
  vi.spyOn(api, 'ricevuteDiPersona').mockResolvedValue([]);
  vi.spyOn(api, 'conto').mockResolvedValue(conto());
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function apriDalRiassunto() {
  const { component } = render(ContoCliente, { props: { personaId: 'p1' } });
  await screen.findByText('Quota propria');
  (component as unknown as { avviaPagamento: () => void }).avviaPagamento();
  const foglio = await screen.findByRole('dialog', { name: 'Registra un pagamento' });
  return foglio;
}

describe('Conto – «Registra un pagamento…» dal genitore', () => {
  it('propone gli addebiti propri e quelli dei figli; tutori e fratelli restano fuori', async () => {
    const foglio = await apriDalRiassunto();
    expect(await within(foglio).findByText('Quota propria')).toBeInTheDocument();
    expect(within(foglio).getByText('Gaia Prova · Corso della figlia')).toBeInTheDocument();
    expect(within(foglio).getByText('Gaia Prova · Gita della figlia')).toBeInTheDocument();
    expect(within(foglio).queryByText(/Spesa della nonna/)).toBeNull();
    expect(within(foglio).queryByText(/Corso del fratello/)).toBeNull();
    // 20 + 260 + 15: il pulsante porta il totale
    expect(within(foglio).getByRole('button', { name: /Registra il pagamento · 295/ })).toBeInTheDocument();
  });

  it('i familiari che non sono figli restano nell\'elenco «In famiglia», da spuntare a mano', async () => {
    render(ContoCliente, { props: { personaId: 'p1' } });
    await screen.findByText('Quota propria');
    expect(screen.getByText('In famiglia')).toBeInTheDocument();
    expect(screen.getByText(/Spesa della nonna/)).toBeInTheDocument();
    expect(screen.getByText(/Corso del fratello/)).toBeInTheDocument();
  });
});
