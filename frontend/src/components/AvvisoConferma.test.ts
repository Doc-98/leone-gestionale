import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AvvisoConferma from './AvvisoConferma.svelte';

afterEach(cleanup);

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

  it('il testo del server è su due righe con l\'attacco in grassetto, mai con il «\\n» visibile', () => {
    render(AvvisoConferma, { props: { testo, conferma: 'Assegna comunque', onconferma: vi.fn(), onlascia: vi.fn() } });
    const grassetti = [...document.querySelectorAll('.righe b')].map((b) => b.textContent);
    expect(grassetti).toEqual(['Attenzione:', 'Puoi confermare lo stesso:']);
    expect(document.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(screen.getByRole('alert').textContent).not.toContain('\n');
  });
});
