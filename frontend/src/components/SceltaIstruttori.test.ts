import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import SceltaIstruttori from './SceltaIstruttori.svelte';

afterEach(cleanup);

const proposte = [{ id: 'p1', nome: 'Marta Esempio' }, { id: 'p2', nome: 'Luca Prova' }];

describe('SceltaIstruttori – chip con la spunta', () => {
  it('accendere un istruttore mette la ✓, spegnerlo la toglie', async () => {
    render(SceltaIstruttori, { props: { scelti: ['p1'], proposte } });
    const marta = screen.getByRole('button', { name: 'Marta Esempio' });
    const luca = screen.getByRole('button', { name: 'Luca Prova' });
    expect(marta.querySelector('svg')).not.toBeNull();
    expect(luca.querySelector('svg')).toBeNull();
    await fireEvent.click(luca);
    expect(luca.querySelector('svg')).not.toBeNull();
    await fireEvent.click(marta);
    expect(marta.querySelector('svg')).toBeNull();
  });

  it('la tendina «Aggiungi un istruttore…» c\'è solo se resta qualcuno da aggiungere', () => {
    render(SceltaIstruttori, { props: { scelti: [], proposte, altri: [...proposte, { id: 'p3', nome: 'Anna Finta' }] } });
    expect(screen.getByRole('combobox', { name: 'Aggiungi un istruttore' })).toBeInTheDocument();
  });
});
