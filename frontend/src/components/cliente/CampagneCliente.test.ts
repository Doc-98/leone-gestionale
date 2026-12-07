import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aggiungiGiorni, iso } from '../../lib/date';
import { sessione } from '../../lib/sessione.svelte';
import { entra, installaFetch, riga } from '../../prova/campagne';
import CampagneCliente from './CampagneCliente.svelte';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessione.utente = null; });
const fra = (n: number) => aggiungiGiorni(iso(new Date()), n);

describe('CampagneCliente', () => {
  it('una riga per richiesta con corso, campagna, stato e scadenza; apre la riconferma', async () => {
    entra('ISCRIZIONI');
    installaFetch({ 'GET /api/persone/p1/richieste-campagne': () => [riga('r1', 'Luca', 'Bianchi', { scadeIl: fra(3) }), riga('r2', 'Luca', 'Bianchi', { stato: 'ANNULLATA' })] });
    render(CampagneCliente, { personaId: 'p1' });
    expect(await screen.findByRole('region', { name: 'Campagne' })).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('Proposta')).toHaveClass('pill');
    expect(screen.getByRole('link', { name: /Apri la riconferma di Delfino Verde/ })).toHaveAttribute('href', '#/campagne/c1/riconferme?richiesta=r1');
  });

  it('una richiesta nuova porta il codice in mono e apre la graduatoria del corso con la richiesta aperta', async () => {
    entra('ISCRIZIONI');
    installaFetch({ 'GET /api/persone/p1/richieste-campagne': () => [riga('n1', 'Chiara', 'Demo', { tipo: 'NUOVA', stato: 'IN_GRADUATORIA', codice: 'ISC27-K7QH4M', scadeIl: null, turno: null })] });
    render(CampagneCliente, { personaId: 'p1' });
    const codice = await screen.findByText('ISC27-K7QH4M');
    expect(codice).toHaveClass('m');
    expect(screen.getByText('In graduatoria')).toHaveClass('pill');
    expect(screen.getByRole('link', { name: /Apri la richiesta nuova ISC27-K7QH4M di Delfino Verde/ })).toHaveAttribute('href', '#/campagne/c1/graduatoria?corso=k2&richiesta=n1');
  });

  it('nessuna richiesta: il riquadro non compare', async () => {
    entra('CAMPAGNE');
    const r = installaFetch({ 'GET /api/persone/p1/richieste-campagne': () => [] });
    render(CampagneCliente, { personaId: 'p1' });
    await vi.waitFor(() => expect(r.chiamate).toHaveLength(1));
    expect(screen.queryByRole('region', { name: 'Campagne' })).toBeNull();
  });

  it('senza ISCRIZIONI né CAMPAGNE non chiama nemmeno il server', async () => {
    entra('CLIENTI');
    const r = installaFetch({});
    render(CampagneCliente, { personaId: 'p1' });
    await Promise.resolve();
    expect(r.chiamate).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'Campagne' })).toBeNull();
  });
});
