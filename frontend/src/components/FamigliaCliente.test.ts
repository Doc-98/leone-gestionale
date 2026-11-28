import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FamigliaCliente from './FamigliaCliente.svelte';
import type { SchedaCliente } from '../lib/api';

afterEach(cleanup);

/** Una bambina inventata con un tutore. */
function cliente(tutori: SchedaCliente['famiglia']['tutori']): SchedaCliente {
  return {
    persona: { id: 'p1', nome: 'Greta', cognome: 'Prova', dataNascita: '2017-03-02', eta: 9 },
    famiglia: { tutori, assistiti: [], fratelli: [], destinatari: [] },
    consensi: [],
    stagioneProposta: null,
  } as unknown as SchedaCliente;
}
const tutore = {
  legameId: 'l1', personaId: 'p2', nome: 'Marta', cognome: 'Prova', dataNascita: null, relazione: 'MADRE' as const,
  comunicazioni: true, delegatoRitiro: false, email: 'marta@esempio.test', telefono: null,
};

describe('FamigliaCliente', () => {
  it('la relazione è una tendina (più di tre voci), non un segmentato', () => {
    render(FamigliaCliente, { props: { cliente: cliente([tutore]), esegui: vi.fn() } });
    const relazione = screen.getByRole('combobox', { name: 'Relazione con Marta' });
    expect(relazione.tagName).toBe('SELECT');
    expect(relazione).toHaveValue('MADRE');
  });

  it('togliere un tutore è il cestino rosso a due tocchi («Rimuovi?»), non una X', async () => {
    render(FamigliaCliente, { props: { cliente: cliente([tutore]), esegui: vi.fn() } });
    const cestino = screen.getByRole('button', { name: 'Rimuovi Marta Prova dai tutori' });
    await fireEvent.click(cestino);
    expect(screen.getByRole('button', { name: /Rimuovi\?/ })).toBeInTheDocument();
  });

  it('i sì/no sono interruttori con il loro nome, non caselle', () => {
    render(FamigliaCliente, { props: { cliente: cliente([tutore]), esegui: vi.fn() } });
    expect(screen.getByRole('switch', { name: 'Marta riceve promemoria e comunicazioni' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: "Marta può venire a prenderlo all'uscita" })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('senza tutori lo stato vuoto è una riga corta, senza istruzioni', () => {
    render(FamigliaCliente, { props: { cliente: cliente([]), esegui: vi.fn() } });
    expect(screen.getByText('Nessun tutore.')).toBeInTheDocument();
    expect(screen.queryByText(/serve almeno un genitore/)).toBeNull();
  });

  it('se nessuno riceve i promemoria lo dice in pagina, con l\'azione da fare (non solo nel fumetto)', () => {
    render(FamigliaCliente, { props: { cliente: cliente([]), esegui: vi.fn() } });
    expect(screen.getByText("Nessuno riceve i promemoria: aggiungi un'email a un tutore.")).toBeInTheDocument();
  });
});
