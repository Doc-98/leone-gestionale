import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PannelloTurno from './PannelloTurno.svelte';
import type { PersonaStaff, Postazione, Turno } from '../../lib/api';

afterEach(cleanup);

const personale: PersonaStaff[] = [{ id: 'l', nome: 'Luca Bianchi', sesso: 'M' }, { id: 'g', nome: 'Giulia Conti', sesso: 'F' }];
const postazioni: Postazione[] = [{ id: 'm1', nome: 'Spogliatoio M · Postazione 1', mansione: 'Assistente spogliatoio', impiantoId: 'i' }];
const turno = (postazioneId: string | null): Turno => ({
  id: 't1', data: '2026-11-02', inizio: '16:00', fine: '19:00', ore: 3, impiantoId: 'i', postazioneId, mansione: 'Assistente spogliatoio',
  postazione: 'Spogliatoio M · Postazione 9', stato: 'PIANIFICATO', note: null, persona: { id: 'l', nome: 'Luca Bianchi' },
});

function monta(t: Turno) {
  render(PannelloTurno, { props: { turno: t, postazioni, personale, turni: [t], fatto: vi.fn(), chiudi: vi.fn() } as never });
}

describe('PannelloTurno', () => {
  it('turno di una postazione eliminata: dati e riga di spiegazione, nessuna modifica', () => {
    monta(turno(null));
    expect(screen.getByRole('note')).toHaveTextContent("La postazione «Spogliatoio M · Postazione 9» è stata eliminata: il turno resta nello storico com'era.");
    expect(screen.getByText('Spogliatoio M · Postazione 9', { selector: 'b' })).toBeInTheDocument();
    expect(screen.getByLabelText('Inizio')).toBeDisabled();
    expect(screen.getByLabelText('Fine')).toBeDisabled();
    expect(screen.getByText('Luca Bianchi')).toBeInTheDocument();
    for (const nome of [/^Assegna/, /Annulla il turno/, /Lascia scoperto/, /Salva il nuovo orario/]) expect(screen.queryByRole('button', { name: nome })).toBeNull();
  });

  it('un turno con la postazione resta modificabile', () => {
    monta(turno('m1'));
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getByLabelText('Inizio')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Assegna a Giulia Conti' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Annulla il turno/ })).toBeInTheDocument();
  });
});
