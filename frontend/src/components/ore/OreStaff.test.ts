import { cleanup, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import OreStaff from './OreStaff.svelte';
import type { GruppoRiepilogo, Riepilogo } from '../../lib/api';

afterEach(cleanup);

const gruppo = (id: string, nome: string, eliminato?: boolean): GruppoRiepilogo =>
  ({ id, nome, coordinatori: [], persone: 1, ore: 10, compenso: 90, turniScoperti: 0, tariffeMancanti: 0, eliminato });
const riepilogo = (gruppi: GruppoRiepilogo[]): Riepilogo => ({ mese: '2026-09', righe: [], totaleOre: 20, totaleCompenso: 180, turniScoperti: 0, gruppi });

function monta(gruppi: GruppoRiepilogo[]) {
  render(OreStaff, { props: { mese: '2026-09', tutti: riepilogo(gruppi), delGruppo: null, prima: null, gruppo: null, puoTariffe: true } as never });
}

describe('OreStaff, gruppo di una mansione eliminata', () => {
  it('il tag «eliminata» sta accanto al nome, nella scelta e nella tabella per gruppo', () => {
    monta([gruppo('a', 'Assistente spogliatoio'), gruppo('b', 'Bagnino estivo', true)]);
    const scelta = screen.getByRole('group', { name: 'Gruppo di staff' });
    expect(within(scelta).getByRole('button', { name: /Bagnino estivo/ })).toHaveTextContent('eliminata');
    expect(within(scelta).getByRole('button', { name: /Assistente spogliatoio/ })).not.toHaveTextContent('eliminata');
    expect(screen.getAllByText('eliminata')).toHaveLength(2);
  });

  it('con un solo gruppo eliminato il tag sta nella riga «Gruppo»', () => {
    monta([gruppo('b', 'Bagnino estivo', true)]);
    expect(screen.getByText(/Gruppo:/)).toHaveTextContent(/Bagnino estivo\s*eliminata/);
  });

  it('senza gruppi eliminati non compare nessun tag', () => {
    monta([gruppo('a', 'Assistente spogliatoio'), gruppo('c', 'Barista')]);
    expect(screen.queryByText('eliminata')).toBeNull();
  });
});

describe('OreStaff, coordinatore senza gruppi', () => {
  it('senzaGruppi: «Nessuna mansione assegnata» e la riga per la direzione, niente dati', () => {
    render(OreStaff, { props: { mese: '2026-09', tutti: { ...riepilogo([]), senzaGruppi: true }, delGruppo: null, prima: null, gruppo: null, puoTariffe: false } as never });
    expect(screen.getByText('Nessuna mansione assegnata')).toBeInTheDocument();
    expect(screen.getByText('Chiedi alla direzione di assegnartene una.')).toBeInTheDocument();
    expect(screen.queryByText('Compensi')).toBeNull();
  });
  it('campo assente o falso: i dati si vedono', () => {
    monta([gruppo('a', 'Assistente spogliatoio')]);
    expect(screen.queryByText('Nessuna mansione assegnata')).toBeNull();
    expect(screen.getByText('Compensi')).toBeInTheDocument();
  });
});
