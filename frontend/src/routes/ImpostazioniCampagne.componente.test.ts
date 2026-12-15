import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessione } from '../lib/sessione.svelte';
import { entra, installaFetch } from '../prova/campagne';
import ImpostazioniCampagne from './ImpostazioniCampagne.svelte';

const testo = (n: string) => ({ oggetto: `Oggetto ${n}`, testo: `Testo ${n} per {nome}` });
const impostazioni = () => ({
  durataRiconferma: 7, durataNuova: 3, durataScorrimento: 2, scadenzaAutomatica: true, rifiutoTurno: 'RESTA', fratelliStessoTurno: true, prefisso: 'ISC',
  criteri: [{ tipo: 'FREQUENTAVA', gruppoId: null, gruppoNome: null }, { tipo: 'GRUPPO', gruppoId: 'g1', gruppoNome: 'Istituto' }, { tipo: 'GRUPPO', gruppoId: null, gruppoNome: 'Vecchio gruppo' }],
  testi: { riconferma: testo('riconferma'), proposta: testo('proposta'), scorrimento: testo('scorrimento'), scadenza: testo('scadenza') },
});
let rete: ReturnType<typeof installaFetch>;

beforeEach(() => {
  entra('IMPOSTAZIONI');
  rete = installaFetch({
    'GET /api/impostazioni/campagne': impostazioni,
    'GET /api/gruppi': () => [{ id: 'g1', nome: 'Istituto' }, { id: 'g2', nome: 'Dipendenti' }],
    'PUT /api/impostazioni/campagne': (corpo) => corpo,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
});

describe('Impostazioni › Campagne di iscrizione', () => {
  it('ha le sezioni con le ancore della ricerca e la barra di salvataggio compare solo con modifiche', async () => {
    const { container } = render(ImpostazioniCampagne);
    await screen.findByRole('region', { name: 'Durata delle proposte' });
    for (const a of ['durate', 'scadenza', 'nuove', 'criteri', 'codice', 'testi']) expect(container.querySelector(`#imp-${a}`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Salva' })).toBeNull();
    await userEvent.clear(screen.getByLabelText('Giorni per la riconferma'));
    await userEvent.type(screen.getByLabelText('Giorni per la riconferma'), '10');
    expect(screen.getByText('1 modifica da salvare')).toBeTruthy();
  });

  it('i criteri: «Ordine di arrivo» è fisso in fondo; un gruppo eliminato resta con il tag «Eliminato»', async () => {
    render(ImpostazioniCampagne);
    const sez = await screen.findByRole('region', { name: 'Criteri della graduatoria' });
    const righe = within(sez).getAllByRole('listitem');
    expect(righe[0]).toHaveTextContent('Frequentava prima');
    expect(within(sez).getByText('Vecchio gruppo').closest('li')).toHaveTextContent('Eliminato');
    expect(within(sez).getByLabelText('Ordine di arrivo, sempre ultimo')).toBeTruthy();
    expect(within(sez).queryByLabelText(/Sposta «Ordine di arrivo»/)).toBeNull();
  });

  it('si aggiunge un criterio (un gruppo non ancora presente) e si salva tutto in una chiamata', async () => {
    render(ImpostazioniCampagne);
    const sez = await screen.findByRole('region', { name: 'Criteri della graduatoria' });
    await userEvent.click(within(sez).getByRole('button', { name: /Aggiungi un criterio/ }));
    await userEvent.click(within(sez).getByRole('button', { name: 'Gruppo' }));
    const tendina = within(sez).getByLabelText('Gruppo');
    expect([...(tendina as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Dipendenti']);
    await userEvent.click(within(sez).getByRole('button', { name: 'Aggiungi il criterio' }));
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(rete.chiamate.filter((c) => c.metodo === 'PUT')).toHaveLength(1));
    const corpo = rete.chiamate.find((c) => c.metodo === 'PUT')!.corpo;
    expect(corpo.criteri.at(-1)).toEqual({ tipo: 'GRUPPO', gruppoId: 'g2', gruppoNome: 'Dipendenti' });
    expect(corpo).toMatchObject({ durataRiconferma: 7, scadenzaAutomatica: true, prefisso: 'ISC' });
    expect(Object.keys(corpo.testi)).toEqual(['riconferma', 'proposta', 'scorrimento', 'scadenza']);
  });

  it('durata fuori da 1–60 o prefisso vuoto spengono «Salva»; i quattro testi hanno i segnaposto', async () => {
    render(ImpostazioniCampagne);
    await screen.findByRole('region', { name: 'Testi delle email' });
    expect(screen.getAllByText(/Segnaposto: \{nome\} \{corso\} \{turno\} \{scadenza\} \{societa\}/)).toHaveLength(4);
    await userEvent.clear(screen.getByLabelText('Giorni per lo scorrimento'));
    await userEvent.type(screen.getByLabelText('Giorni per lo scorrimento'), '99');
    expect(screen.getByRole('button', { name: 'Salva' })).toBeDisabled();
  });

  it('spenta la scadenza automatica dice che la segreteria decide caso per caso', async () => {
    render(ImpostazioniCampagne);
    await screen.findByRole('region', { name: 'Scadenza automatica' });
    expect(screen.queryByText(/le righe oltre la scadenza dicono/)).toBeNull();
    await userEvent.click(screen.getByRole('switch', { name: /Le proposte scadono da sole/ }));
    expect(screen.getByText(/Spenta, la segreteria decide caso per caso: le righe oltre la scadenza/)).toBeTruthy();
  });

  it('un criterio con gruppo eliminato è segnalato nella card e non si rimanda al salvataggio', async () => {
    render(ImpostazioniCampagne);
    const sez = await screen.findByRole('region', { name: 'Criteri della graduatoria' });
    expect(within(sez).getByText(/gruppo eliminato: non dà più precedenza a nessuno e si toglie quando salvi/)).toBeTruthy();
    await userEvent.clear(screen.getByLabelText('Giorni per la riconferma'));
    await userEvent.type(screen.getByLabelText('Giorni per la riconferma'), '8');
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(rete.chiamate.filter((c) => c.metodo === 'PUT')).toHaveLength(1));
    const criteri = rete.chiamate.find((c) => c.metodo === 'PUT')!.corpo.criteri;
    expect(criteri).toHaveLength(2);
    expect(criteri.every((k: any) => k.tipo !== 'GRUPPO' || k.gruppoId)).toBe(true);
  });
});

describe('Impostazioni › Campagne · acconto e testo «turno non scelto» (fase 4)', () => {
  it('l\'acconto: spento di base; acceso chiede l\'importo (maggiore di zero) e lo salva', async () => {
    render(ImpostazioniCampagne);
    const sez = await screen.findByRole('region', { name: 'Acconto per confermare' });
    expect(within(sez).getByRole('switch', { name: /Si conferma pagando un acconto/ })).toHaveAttribute('aria-checked', 'false');
    expect(within(sez).queryByLabelText('Importo dell\'acconto')).toBeNull();
    await userEvent.click(within(sez).getByRole('switch', { name: /Si conferma pagando un acconto/ }));
    expect(screen.getByRole('button', { name: 'Salva' })).toBeDisabled();
    await userEvent.type(within(sez).getByLabelText('Importo dell\'acconto'), '50');
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(rete.chiamate.filter((c) => c.metodo === 'PUT')).toHaveLength(1));
    expect(rete.chiamate.find((c) => c.metodo === 'PUT')!.corpo).toMatchObject({ acconto: true, accontoImporto: 50 });
  });

  it('il quinto testo compare solo se il server lo manda e senza {motivo} non si salva', async () => {
    rete.scrivi('GET /api/impostazioni/campagne', () => ({ ...impostazioni(), testi: { ...impostazioni().testi, scorrimentoNonScelto: { oggetto: 'Un posto per {nome}', testo: 'Buongiorno {nome}.\n{motivo}' } } }));
    render(ImpostazioniCampagne);
    const testo5 = await screen.findByLabelText('Testo: Scorrimento su un turno non scelto');
    expect(screen.getByText(/Segnaposto: .*\{codice\} \{motivo\}/)).toBeTruthy();
    await userEvent.clear(testo5);
    await userEvent.type(testo5, 'Buongiorno senza il motivo');
    expect(screen.getByRole('alert')).toHaveTextContent('Nel testo serve {motivo}');
    expect(screen.getByRole('button', { name: 'Salva' })).toBeDisabled();
  });

  it('senza il quinto testo (server vecchio) la pagina è quella di prima', async () => {
    render(ImpostazioniCampagne);
    await screen.findByRole('region', { name: 'Testi delle email' });
    expect(screen.queryByLabelText('Testo: Scorrimento su un turno non scelto')).toBeNull();
  });
});
