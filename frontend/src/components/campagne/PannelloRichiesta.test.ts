import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { richiesta } from '../../prova/campagne';
import PannelloRichiesta from './PannelloRichiesta.svelte';

/** Il collegamento tra riconferma e richiesta nuova: il codice lo dà il server, la nota dell'evento è solo un ripiego. */
afterEach(cleanup);
const chiusa = (extra: object) => richiesta('r1', 'Luca', 'Bianchi', { stato: 'CHIUSA', versoRichiestaId: 'n1', storico: [{ id: 'e', tipo: 'RIENTRATA', registratoIl: '2027-06-20T10:00:00Z', registratoDa: null, giorno: null, canale: null, nota: 'Nuova richiesta ISC27-ZZZZZZ', perContoDellaFamiglia: false }], ...extra } as never);

describe('PannelloRichiesta · rientro', () => {
  it('usa il codice di versoRichiesta, non quello della nota', () => {
    render(PannelloRichiesta, { richiesta: chiusa({ versoRichiesta: { id: 'n1', codice: 'ISC27-K7QH4M' } }), voci: [] });
    expect(screen.getByRole('link', { name: 'ISC27-K7QH4M' })).toHaveAttribute('href', expect.stringContaining('richiesta=n1'));
  });
  it('versoRichiesta senza codice: «Apri la richiesta nuova», senza leggere la nota', () => {
    render(PannelloRichiesta, { richiesta: chiusa({ versoRichiesta: { id: 'n1', codice: null } }), voci: [] });
    expect(screen.getByRole('link', { name: 'Apri la richiesta nuova' })).toBeTruthy();
  });
  it('campo assente (server vecchio): ripiego sulla nota', () => {
    render(PannelloRichiesta, { richiesta: chiusa({ versoRichiesta: undefined }), voci: [] });
    expect(screen.getByRole('link', { name: 'ISC27-ZZZZZZ' })).toBeTruthy();
  });
});
