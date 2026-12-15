import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/api';
import * as fileLib from '../lib/file';
import ImportazioneDati from './ImportazioneDati.svelte';

beforeEach(() => {
  vi.spyOn(api, 'stagioni').mockResolvedValue([
    { id: 'st-1', nome: '2026/27', dal: '2026-09-01', al: '2027-08-31', quota: 35, quotaRimborsabile: false, eliminabile: null, motivoBlocco: null },
  ]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ImportazioneDati — percorso guidato in 4 passi', () => {
  it('carica un CSV, abbina automaticamente le colonne, mostra anteprima e completa l\'importazione', async () => {
    const anteprimaSpy = vi.spyOn(api, 'anteprimaImportazione').mockResolvedValue({
      anteprima: true,
      totaleRighe: 2,
      nuovi: 1,
      aggiornati: 0,
      saltati: 0,
      errori: 1,
      braccialetti: 1,
      certificati: 0,
      tesseramenti: 0,
      gruppi: 0,
      righe: [
        { numeroRiga: 2, stato: 'NUOVO', persona: 'Prova Marco', dettaglio: 'Nuovo cliente · braccialetto 3A9F12C4', errore: null, valori: { Cognome: 'Prova', Nome: 'Marco', Badge: '0983503556' } },
        { numeroRiga: 3, stato: 'ERRORE', persona: 'Senza', dettaglio: null, errore: 'Indica sia nome sia cognome.', valori: { Cognome: '', Nome: 'Senza', Badge: '' } },
      ],
    });
    const eseguiSpy = vi.spyOn(api, 'eseguiImportazione').mockResolvedValue({
      anteprima: false,
      totaleRighe: 2,
      nuovi: 1,
      aggiornati: 0,
      saltati: 0,
      errori: 1,
      braccialetti: 1,
      certificati: 0,
      tesseramenti: 0,
      gruppi: 0,
      righe: [
        { numeroRiga: 2, stato: 'NUOVO', persona: 'Prova Marco', dettaglio: 'Nuovo cliente · braccialetto 3A9F12C4', errore: null, valori: { Cognome: 'Prova', Nome: 'Marco', Badge: '0983503556' } },
        { numeroRiga: 3, stato: 'ERRORE', persona: 'Senza', dettaglio: null, errore: 'Indica sia nome sia cognome.', valori: { Cognome: '', Nome: 'Senza', Badge: '' } },
      ],
    });
    const scaricaTestoSpy = vi.spyOn(fileLib, 'scaricaTesto').mockImplementation(() => {});

    render(ImportazioneDati);
    expect(screen.getByRole('heading', { name: '1. Scegli il file CSV' })).toBeInTheDocument();

    const csv = 'Cognome;Nome;Badge\r\nProva;Marco;0983503556\r\n;Senza;\r\n';
    const file = new File([csv], 'clienti.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => new TextEncoder().encode(csv).buffer,
    });

    const input = document.getElementById('file-importazione-csv') as HTMLInputElement;
    await fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByRole('heading', { name: '2. Abbina le colonne' })).toBeInTheDocument());
    expect(screen.getByText(/3 su 3 colonne abbinate/)).toBeInTheDocument();

    // Cambia strategia duplicati in COMPLETA_VUOTI
    await fireEvent.click(screen.getByRole('button', { name: 'Completa solo campi vuoti' }));

    // Passo 3: anteprima a secco
    await fireEvent.click(screen.getByRole('button', { name: /Controlla anteprima/ }));
    await waitFor(() => expect(screen.getByRole('heading', { name: '3. Anteprima prima di salvare' })).toBeInTheDocument());
    expect(anteprimaSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        duplicati: 'COMPLETA_VUOTI',
        mappatura: { Cognome: 'cognome', Nome: 'nome', Badge: 'braccialetto' },
      }),
    );
    expect(screen.getByText('Indica sia nome sia cognome.')).toBeInTheDocument();

    // Passo 4: esegui
    await fireEvent.click(screen.getByRole('button', { name: 'Importa 1 riga valida' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: '4. Importazione completata' })).toBeInTheDocument());
    expect(eseguiSpy).toHaveBeenCalledTimes(1);

    // Scarica CSV scarti
    await fireEvent.click(screen.getByRole('button', { name: /Scarica CSV delle righe scartate/ }));
    expect(scaricaTestoSpy).toHaveBeenCalledTimes(1);
    expect(scaricaTestoSpy.mock.calls[0][1]).toContain('Motivo errore');
    expect(scaricaTestoSpy.mock.calls[0][1]).toContain('Indica sia nome sia cognome.');
  });
});
