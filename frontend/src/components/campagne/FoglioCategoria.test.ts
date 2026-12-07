import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessione } from '../../lib/sessione.svelte';
import { campagna, entra, installaFetch, json, nuova } from '../../prova/campagne';
import FoglioCategoria from './FoglioCategoria.svelte';

/** «Correggi la categoria…»: scelta, nota obbligatoria, conferma a due tocchi se altre richieste scendono. */
let rete: ReturnType<typeof installaFetch>;
const apri = (fatto = vi.fn()) => {
  render(FoglioCategoria, { campagna: campagna(), richiesta: nuova('n4', 'Alice', 'Saggio'), chiudi: vi.fn(), fatto });
  return fatto;
};
beforeEach(() => {
  entra('CAMPAGNE');
  rete = installaFetch({ 'POST /api/campagne/richieste/n4/categoria': () => nuova('n4', 'Alice', 'Saggio') });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessione.utente = null; });

describe('FoglioCategoria', () => {
  it('elenca i criteri della campagna, «Ordine di arrivo» e «Torna al calcolo»; la categoria attuale è preselezionata', () => {
    apri();
    const scelta = screen.getByRole('combobox', { name: 'Categoria' });
    expect([...(scelta as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['1 · Frequentava prima', '2 · Fratello o sorella iscritti', '3 · Ordine di arrivo', 'Torna al calcolo']);
    expect(scelta).toHaveValue('2');
    expect(screen.getByText(/ora 2 · Fratello o sorella/)).toBeTruthy();
  });

  it('senza cambiare categoria o senza la nota il pulsante resta spento', async () => {
    apri();
    const salva = screen.getByRole('button', { name: 'Correggi la categoria' });
    expect(salva).toBeDisabled();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), '1');
    expect(salva).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'Perché la correggi' }), 'Frequentava lo scorso anno');
    expect(salva).toBeEnabled();
  });

  it('manda indice e nota; «Torna al calcolo» manda indice null', async () => {
    const fatto = apri();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), 'calcolo');
    await userEvent.type(screen.getByRole('textbox', { name: 'Perché la correggi' }), 'Errore di segreteria');
    await userEvent.click(screen.getByRole('button', { name: 'Correggi la categoria' }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    expect(rete.chiamate.find((c) => c.metodo === 'POST')!.corpo).toEqual({ indice: null, nota: 'Errore di segreteria' });
  });

  it('409 POSIZIONI_PEGGIORANO: dice quante scendono e chiede due tocchi, poi rimanda con confermaPeggiorano', async () => {
    let n = 0;
    rete.scrivi('POST /api/campagne/richieste/n4/categoria', () => (++n === 1 ? json(409, { codice: 'POSIZIONI_PEGGIORANO', detail: 'Scendono 3 richieste.', peggiorano: 3 }) : nuova('n4', 'Alice', 'Saggio')));
    const fatto = apri();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), '1');
    await userEvent.type(screen.getByRole('textbox', { name: 'Perché la correggi' }), 'Frequentava');
    await userEvent.click(screen.getByRole('button', { name: 'Correggi la categoria' }));
    expect(await screen.findByText(/3 richieste scenderebbero/)).toBeTruthy();
    expect(fatto).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', { name: /Correggi comunque/ }));
    await userEvent.click(screen.getByRole('button', { name: /3 scendono: confermi/ }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    expect(rete.chiamate.filter((c) => c.metodo === 'POST').at(-1)!.corpo.confermaPeggiorano).toBe(true);
  });
});
