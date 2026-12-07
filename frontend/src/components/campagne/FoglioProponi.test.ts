import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessione } from '../../lib/sessione.svelte';
import { campagna, entra, installaFetch, json, nuova, turno } from '../../prova/campagne';
import FoglioProponi from './FoglioProponi.svelte';

/** «Proponi un turno…» a una richiesta nuova: turni con i posti, rifiutati spenti, soprannumero a due tocchi, SENZA_EMAIL. */
let rete: ReturnType<typeof installaFetch>;
const posti = () => [
  turno({ lezioneId: 'l1', giornoSettimana: 1, inizio: '17:45:00', liberi: 2 }),
  turno({ lezioneId: 'l2', giornoSettimana: 2, inizio: '17:00:00', liberi: 0 }),
  turno({ lezioneId: 'l3', giornoSettimana: 3, inizio: '16:15:00', liberi: 4 }),
];
const apri = (extra = {}, fatto = vi.fn()) => {
  render(FoglioProponi, { campagna: campagna(), richiesta: nuova('n4', 'Alice', 'Saggio', { conEmail: true, ...extra }), chiudi: vi.fn(), fatto });
  return fatto;
};
beforeEach(() => {
  entra('ISCRIZIONI');
  rete = installaFetch({
    'GET /api/campagne/c1/posti\\?corsoId=k2': () => posti(),
    'POST /api/campagne/richieste/n4/proposta': () => nuova('n4', 'Alice', 'Saggio'),
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessione.utente = null; });

describe('FoglioProponi', () => {
  it('parte dalle preferenze della famiglia che hanno posto; il turno pieno non è preselezionato', async () => {
    apri({ preferenze: [turno({ lezioneId: 'l2' }), turno({ lezioneId: 'l3' })] });
    const l3 = await screen.findByRole('button', { name: /mer.*3ª|mer.*2ª scelta/ });
    expect(l3).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /mar.*pieno/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('un turno già rifiutato è spento', async () => {
    apri({ turniEsclusi: [{ lezioneId: 'l1', rifiutatoIl: '2027-06-20T10:00:00Z' }] as any });
    expect(await screen.findByRole('button', { name: /lun.*rifiutato/ })).toBeDisabled();
  });

  it('manda turni, modo email e scadenza non toccata come null', async () => {
    const fatto = apri();
    await userEvent.click(await screen.findByRole('button', { name: /mer.*liberi/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Manda la proposta' }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    const corpo = rete.chiamate.find((c) => c.metodo === 'POST')!.corpo;
    expect(corpo).toMatchObject({ turni: ['l3'], modo: 'EMAIL', scadeIl: null });
  });

  it('un turno pieno si propone solo in soprannumero, a due tocchi', async () => {
    apri();
    await userEvent.click(await screen.findByRole('button', { name: /mar.*pieno/ }));
    expect(screen.queryByRole('button', { name: 'Manda la proposta' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Proponi in soprannumero/ }));
    await userEvent.click(screen.getByRole('button', { name: /Proponi\?/ }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.metodo === 'POST' && c.corpo.soprannumero === true)).toBe(true));
  });

  it('SENZA_EMAIL: passa ad «A voce» e lo dice', async () => {
    rete.scrivi('POST /api/campagne/richieste/n4/proposta', () => json(409, { codice: 'SENZA_EMAIL', detail: 'Nessun indirizzo email.' }));
    apri();
    await userEvent.click(await screen.findByRole('button', { name: /mer.*liberi/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Manda la proposta' }));
    expect(await screen.findByText(/Segna la proposta a voce/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'A voce' })).toHaveAttribute('aria-pressed', 'true');
  });
});
