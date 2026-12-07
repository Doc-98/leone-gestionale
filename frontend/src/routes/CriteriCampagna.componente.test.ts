import { cleanup, render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessione } from '../lib/sessione.svelte';
import { campagna, entra, installaFetch } from '../prova/campagne';
import CriteriCampagna from './CriteriCampagna.svelte';

/** La pagina stampabile dei criteri: solo regole e date, mai nomi di persone. */
beforeEach(() => {
  location.hash = '#/campagne/c1/criteri';
  entra('CAMPAGNE');
  installaFetch({ 'GET /api/campagne/c1': () => campagna() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessione.utente = null; });

describe('CriteriCampagna', () => {
  it('mostra periodo, raccolta, chiusura delle precedenze e i criteri in ordine con «Ordine di arrivo» ultimo', async () => {
    render(CriteriCampagna);
    const carta = await screen.findByRole('article', { name: /Criteri della campagna Piscina/ });
    expect(carta).toHaveTextContent('Precedenze chiuse');
    expect(carta).toHaveTextContent('20/08');
    const voci = [...carta.querySelectorAll('ol.criteri li')].map((l) => l.textContent);
    expect(voci).toEqual(['Frequentava prima', 'Fratello o sorella iscritti', 'Ordine di arrivo']);
    expect(carta).toHaveTextContent('Non pubblichiamo elenchi con i nomi');
    expect(carta).toHaveTextContent('3 giorni per rispondere');
  });

  it('«Stampa i criteri» apre la stampa del browser', async () => {
    const stampa = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(CriteriCampagna);
    await userEvent.click(await screen.findByRole('button', { name: 'Stampa i criteri' }));
    expect(stampa).toHaveBeenCalled();
    stampa.mockRestore();
  });
});
