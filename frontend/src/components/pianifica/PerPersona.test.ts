import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PerPersona from './PerPersona.svelte';
import type { PersonaStaff, Postazione, Turno } from '../../lib/api';

afterEach(cleanup);

const giorni = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'];
const personale: PersonaStaff[] = [{ id: 'l', nome: 'Luca Bianchi', sesso: 'M' }];
const postazioni: Postazione[] = [{ id: 'm1', nome: 'Spogliatoio M · Postazione 1', mansione: 'Assistente spogliatoio', impiantoId: 'i' }];
const turno = (id: string, postazioneId: string | null, persona: Turno['persona']): Turno => ({
  id, data: '2026-11-03', inizio: '16:00', fine: '19:00', ore: 3, impiantoId: 'i', postazioneId, mansione: 'Assistente spogliatoio',
  postazione: postazioneId ? 'Spogliatoio M · Postazione 1' : 'Spogliatoio M · Postazione 9', stato: 'PIANIFICATO', note: null, persona,
});

describe('PerPersona', () => {
  it('un turno senza postazione compare con il nome copiato, come gli altri', () => {
    render(PerPersona, { props: { giorni, turni: [turno('t1', null, { id: 'l', nome: 'Luca Bianchi' })], personale, postazioni, assegna: vi.fn() } as never });
    expect(screen.getByText('Maschile · 9')).toBeInTheDocument();
    expect(screen.getByText('Spogliatoio M · Postazione 9')).toBeInTheDocument();
  });

  it('un turno scoperto senza postazione non si può scegliere per assegnarlo', () => {
    render(PerPersona, { props: { giorni, turni: [turno('t1', 'm1', null), turno('t2', null, null)], personale, postazioni, assegna: vi.fn() } as never });
    expect(screen.getAllByRole('button', { name: /^Scoperto:/ })).toHaveLength(1);
    expect(screen.getByText(/postazione eliminata/, { selector: '.sr' })).toBeInTheDocument();
  });

  it('scegliendo un turno scoperto compare «Annulla la scelta» (btn-sm), che toglie la scelta; niente X né «Lascia stare»', async () => {
    render(PerPersona, { props: { giorni, turni: [turno('t1', 'm1', null)], personale, postazioni, assegna: vi.fn() } as never });
    await fireEvent.click(screen.getByRole('button', { name: /^Scoperto:/ }));
    const annulla = screen.getByRole('button', { name: 'Annulla la scelta' });
    expect(annulla).toHaveClass('btn', 'btn-sm');
    expect(screen.queryByRole('button', { name: 'Lascia stare' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Chiudi il messaggio' })).toBeNull();
    await fireEvent.click(annulla);
    expect(screen.queryByRole('button', { name: 'Annulla la scelta' })).toBeNull();
  });

  it('mostra il messaggio della pagina solo se è per la card «persona»', () => {
    const { unmount } = render(PerPersona, { props: { giorni, turni: [], personale, postazioni, assegna: vi.fn(), messaggio: { dove: 'persona', tipo: 'err', testo: 'Non si può: prova.\nPuoi riprovare: tra poco.' } } as never });
    expect(screen.getByTestId('messaggio')).toBeInTheDocument();
    unmount();
    render(PerPersona, { props: { giorni, turni: [], personale, postazioni, assegna: vi.fn(), messaggio: { dove: 'pianta', tipo: 'err', testo: 'Altro.' } } as never });
    expect(screen.queryByTestId('messaggio')).toBeNull();
  });

  it('raggruppa lo staff per mansione con sezioni collassabili quando si attiva «Per mansione»', async () => {
    const staffDue: PersonaStaff[] = [
      { id: 'l', nome: 'Luca Bianchi', sesso: 'M' },
      { id: 'g', nome: 'Giulia Conti', sesso: 'F' },
    ];
    render(PerPersona, {
      props: { giorni, turni: [turno('t1', 'm1', { id: 'l', nome: 'Luca Bianchi' })], personale: staffDue, postazioni, assegna: vi.fn() } as never,
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Per mansione' }));
    const gruppo = screen.getByRole('button', { name: /Assistente spogliatoio/i });
    expect(gruppo).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Luca Bianchi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Senza turni questa settimana/i })).toBeInTheDocument();

    await fireEvent.click(gruppo);
    expect(gruppo).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Luca Bianchi')).toBeNull();
  });
});
