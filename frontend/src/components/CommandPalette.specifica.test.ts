import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CommandPalette from './CommandPalette.svelte';
import { api } from '../lib/api';

const sezioni = [
  { id: 'turni', nome: 'Turni', gruppo: 'Lavoro', icona: 'calendario' },
  { id: 'clienti', nome: 'Clienti', gruppo: 'Persone', icona: 'persone' },
  { id: 'pagamenti', nome: 'Pagamenti', gruppo: 'Soldi', icona: 'euro' },
] as never;

function monta(chiudi = vi.fn()) {
  render(CommandPalette, { props: { sezioni, sezioniImpostazioni: [], chiudi } });
  return chiudi;
}

describe('CommandPalette (specifica)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, 'cercaPersonePaginata').mockResolvedValue({ risultati: [], totale: 0 } as never);
    vi.spyOn(api, 'cercaPersone').mockResolvedValue([] as never);
  });
  afterEach(cleanup);

  it('si apre con un campo di ricerca che ha il fuoco', async () => {
    monta();
    await waitFor(() => expect(document.querySelector('input')).toHaveFocus());
  });

  it('Escape chiude la palette', async () => {
    const chiudi = monta();
    await waitFor(() => expect(document.querySelector('input')).toHaveFocus());
    await fireEvent.keyDown(document.querySelector('input') as HTMLInputElement, { key: 'Escape' });
    expect(chiudi).toHaveBeenCalled();
  });

  it('scrivendo si restringono le sezioni mostrate', async () => {
    monta();
    expect(await screen.findByText('Pagamenti')).toBeInTheDocument();
    const campo = document.querySelector('input') as HTMLInputElement;
    await fireEvent.input(campo, { target: { value: 'pagam' } });
    expect(screen.getByText('Pagamenti')).toBeInTheDocument();
    expect(screen.queryByText('Turni')).not.toBeInTheDocument();
  });

  it('una ricerca senza risultati non lascia la palette vuota senza spiegazioni', async () => {
    monta();
    const campo = document.querySelector('input') as HTMLInputElement;
    await fireEvent.input(campo, { target: { value: 'zzzzqq' } });
    expect(screen.queryByText('Turni')).not.toBeInTheDocument();
    expect(document.body.textContent?.toLowerCase()).toMatch(/nessun|non trov/);
  });

  it('le frecce spostano la selezione e Invio la apre chiudendo la palette', async () => {
    const chiudi = monta();
    const campo = document.querySelector('input') as HTMLInputElement;
    await fireEvent.input(campo, { target: { value: 'pagam' } });
    await fireEvent.keyDown(campo, { key: 'ArrowDown' });
    await fireEvent.keyDown(campo, { key: 'ArrowUp' });
    await fireEvent.keyDown(campo, { key: 'Enter' });
    expect(chiudi).toHaveBeenCalled();
  });
});
