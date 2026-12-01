import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { SpazioPiano } from '../lib/api';
import SceltaSpazi from './SceltaSpazi.svelte';

afterEach(cleanup);

/** Una vasca con due corsie e una vasca piccola senza corsie. Dati inventati. */
const spazi: SpazioPiano[] = [
  { id: 'v1', impiantoId: 'i1', nome: 'Vasca grande', tipo: 'VASCA', padreId: null, assetto: null },
  { id: 'c1', impiantoId: 'i1', nome: 'Corsia 1', tipo: 'CORSIA', padreId: 'v1', assetto: 6 },
  { id: 'c2', impiantoId: 'i1', nome: 'Corsia 2', tipo: 'CORSIA', padreId: 'v1', assetto: 6 },
  { id: 'v2', impiantoId: 'i1', nome: 'Vasca piccola', tipo: 'VASCA', padreId: null, assetto: null },
];

describe('SceltaSpazi – chip con la spunta', () => {
  it('un chip acceso porta la ✓, uno spento no', async () => {
    render(SceltaSpazi, { props: { spazi, scelti: [] } });
    const piccola = screen.getByRole('button', { name: 'Vasca piccola' });
    expect(piccola).toHaveAttribute('aria-pressed', 'false');
    expect(piccola.querySelector('svg')).toBeNull();
    await fireEvent.click(piccola);
    expect(piccola).toHaveAttribute('aria-pressed', 'true');
    expect(piccola.querySelector('svg')).not.toBeNull();
  });

  it('le corsie scelte hanno la ✓ e la vasca intera le toglie', async () => {
    render(SceltaSpazi, { props: { spazi, scelti: ['c1'] } });
    const uno = screen.getByRole('button', { name: '1' });
    const due = screen.getByRole('button', { name: '2' });
    expect(uno.querySelector('svg')).not.toBeNull();
    expect(due.querySelector('svg')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Vasca grande (intera)' }));
    expect(screen.getByRole('button', { name: 'Vasca grande (intera)' }).querySelector('svg')).not.toBeNull();
    expect(uno.querySelector('svg')).toBeNull();
  });

  it('«vuotoSignifica» è un chip con la ✓ quando non c\'è niente di scelto', () => {
    render(SceltaSpazi, { props: { spazi, scelti: [], vuotoSignifica: "Tutto l'impianto" } });
    const tutto = screen.getByRole('button', { name: "Tutto l'impianto" });
    expect(tutto).toHaveAttribute('aria-pressed', 'true');
    expect(tutto.querySelector('svg')).not.toBeNull();
  });
});
