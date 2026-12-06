import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { testoPostiTenuti } from '../lib/campagne';
import DettaglioOccorrenza from './DettaglioOccorrenza.svelte';

afterEach(cleanup);
const occ: any = {
  chiave: 'k', titolo: 'Delfino Verde', tipo: 'LEZIONE', categoria: 'CORSO', data: '2027-09-18', inizio: '10:00:00', fine: '10:45:00', spazi: [], istruttore: null, iscritti: 6, posti: 8, nota: null,
  conflitti: [], stato: 'PREVISTA',
};

const nulla = () => {};
const mostra = (o: any): any => ({ occorrenza: o, spazi: [], gestore: false, azioni: { iscritti: nulla, saltaOSposta: nulla, ripristina: nulla, modificaEvento: nulla, apriCorso: nulla } });

describe('posti tenuti', () => {
  it('testo con singolare e plurale', () => {
    expect(testoPostiTenuti(1)).toBe('1 posto tenuto');
    expect(testoPostiTenuti(3)).toBe('3 posti tenuti');
  });
  it('il dettaglio del turno li dice con il fumetto', () => {
    render(DettaglioOccorrenza, mostra({ ...occ, postiTenuti: 2 }));
    expect(screen.getByText('Iscritti').nextElementSibling).toHaveTextContent('6 su 8 posti · 2 posti tenuti');
    expect(screen.getByRole('button', { name: 'Spiega i posti tenuti' })).toBeTruthy();
  });
  it('con 0 posti tenuti non compare niente', () => {
    render(DettaglioOccorrenza, mostra({ ...occ, postiTenuti: 0 }));
    expect(screen.queryByText(/tenut/)).toBeNull();
  });
});
