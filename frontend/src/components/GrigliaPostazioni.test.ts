import { cleanup, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import GrigliaPostazioni, { type Blocco, type Colonna } from './GrigliaPostazioni.svelte';
import type { Postazione } from '../lib/api';

afterEach(cleanup);

const colonne: Colonna[] = [
  { chiave: '2026-11-02', giorno: 'lun', numero: 2 },
  { chiave: '2026-11-03', giorno: 'mar', numero: 3 },
];
const postazioni: Postazione[] = [{ id: 'm1', nome: 'Spogliatoio M · Postazione 1', mansione: 'Assistente spogliatoio', impiantoId: 'i' }];
const vivo: Blocco = { id: 't1', postazioneId: 'm1', postazione: 'Spogliatoio M · Postazione 1', colonna: '2026-11-02', inizio: '16:00', fine: '19:00', persona: { id: 'p', nome: 'Luca Bianchi' } };
const morto: Blocco = { id: 't2', postazioneId: null, postazione: 'Spogliatoio M · Postazione 9', colonna: '2026-11-03', inizio: '16:00', fine: '18:00', persona: { id: 'p', nome: 'Luca Bianchi' } };

function monta(blocchi: Blocco[], extra: Record<string, unknown> = {}) {
  const p = { colonne, postazioni, blocchi, etichetta: 'Turni', apri: vi.fn(), nuovo: vi.fn(), ...extra };
  render(GrigliaPostazioni, { props: p as never });
  return p as typeof p & { apri: ReturnType<typeof vi.fn>; nuovo: ReturnType<typeof vi.fn> };
}

describe('GrigliaPostazioni, turni di una postazione eliminata', () => {
  it('senza turni di postazioni eliminate non c\'è nessuna fascia', () => {
    monta([vivo]);
    expect(screen.queryByText('Postazioni eliminate')).toBeNull();
  });

  it('in fondo c\'è la fascia «Postazioni eliminate» con una riga per nome copiato e il tag «eliminata»', () => {
    monta([vivo, morto, { ...morto, id: 't3', colonna: '2026-11-02' }]);
    const fascia = screen.getByText('Postazioni eliminate');
    const righe = screen.getAllByRole('row');
    expect(righe.at(-2)).toContainElement(fascia);
    const riga = righe.at(-1)!;
    expect(within(riga).getByText('Spogliatoio M · Postazione 9')).toBeInTheDocument();
    expect(within(riga).getByText('eliminata')).toHaveClass('tag', 't-soft');
    expect(within(riga).getAllByRole('button')).toHaveLength(2);
  });

  it('i blocchi si aprono (per leggerli) ma le caselle non hanno il «+»', async () => {
    const p = monta([morto]);
    const blocco = screen.getByRole('button', { name: /Spogliatoio M · Postazione 9 \(eliminata\), mar 3, 16:00–18:00, Luca Bianchi/ });
    blocco.click();
    expect(p.apri).toHaveBeenCalledWith('t2');
    expect(screen.queryByRole('button', { name: /Nuovo turno: Spogliatoio M · Postazione 9/ })).toBeNull();
    expect(p.nuovo).not.toHaveBeenCalled();
  });

  it('un turno scoperto senza postazione sta nella fascia, non nelle postazioni vive', () => {
    monta([vivo, { ...morto, persona: null }]);
    const riga = screen.getAllByRole('row').at(-1)!;
    expect(within(riga).getByText('Scoperto')).toBeInTheDocument();
  });
});
