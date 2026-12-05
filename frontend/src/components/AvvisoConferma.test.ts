import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AvvisoConferma from './AvvisoConferma.svelte';
import { annunciCorrenti, azzeraAnnunci } from '../lib/annuncia';

afterEach(() => { cleanup(); azzeraAnnunci(); });

describe('AvvisoConferma, la barra dell\'accavallamento', () => {
  const testo = 'Attenzione: Luca ha già un turno dalle 10:00 alle 12:00 (Postazione 3).\nPuoi confermare lo stesso: i due turni si accavallano.';

  it('ha «Lascia stare» e il verbo dell\'azione, e li chiama', async () => {
    const onconferma = vi.fn();
    const onlascia = vi.fn();
    render(AvvisoConferma, { props: { testo, conferma: 'Proponi comunque', onconferma, onlascia } });
    await fireEvent.click(screen.getByRole('button', { name: 'Lascia stare' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Proponi comunque' }));
    expect(onlascia).toHaveBeenCalledOnce();
    expect(onconferma).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Lascia stare' })).toHaveClass('btn', 'btn-sm');
    expect(screen.getByRole('button', { name: 'Proponi comunque' })).toHaveClass('btn', 'btn-sm');
  });

  it('la barra non è una regione live: il testo va nella regione decisa dell\'annunciatore', async () => {
    render(AvvisoConferma, { props: { testo, conferma: 'Assegna comunque', onconferma: vi.fn(), onlascia: vi.fn() } });
    expect(screen.getByTestId('messaggio')).not.toHaveAttribute('role');
    await vi.waitFor(() => expect(annunciCorrenti().alert).toContain('Attenzione: Luca ha già un turno'));
    expect(annunciCorrenti().status).toBe('');
  });

  it('il testo del server è su due righe con l\'attacco in grassetto, mai con il «\\n» visibile', () => {
    render(AvvisoConferma, { props: { testo, conferma: 'Assegna comunque', onconferma: vi.fn(), onlascia: vi.fn() } });
    const grassetti = [...document.querySelectorAll('.righe b')].map((b) => b.textContent);
    expect(grassetti).toEqual(['Attenzione:', 'Puoi confermare lo stesso:']);
    expect(document.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(screen.getByTestId('messaggio').textContent).not.toContain('\n');
  });
});
