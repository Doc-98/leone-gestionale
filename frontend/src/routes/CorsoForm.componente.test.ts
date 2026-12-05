import { cleanup, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Corso } from '../lib/api';
import CorsoForm from './CorsoForm.svelte';

/** La tendina «Livello successivo» non propone i corsi che chiuderebbero un giro (ADR 0033). Dati inventati. */
const corso = (id: string, nome: string, successivo: string | null = null, extra: Partial<Corso> = {}): Corso => ({
  id, impiantoId: 'i1', nome, tipo: 'SCUOLA_NUOTO', livello: null, etaDa: null, etaA: null, istruttore: null, istruttori: [], note: null,
  attivo: true, colore: null, lezioni: [], livelloSuccessivoId: successivo, ...extra,
});
const CORSI = [corso('a', 'Pesce Uno', 'b'), corso('b', 'Pesce Due', 'c'), corso('c', 'Pesce Tre'), corso('l', 'Libero'), corso('s', 'Spento', null, { attivo: false }), corso('o', 'Altrove', null, { impiantoId: 'i2' })];

afterEach(cleanup);

const opzioni = () => within(screen.getByLabelText('Livello successivo')).getAllByRole('option').map((o) => o.textContent);

describe('CorsoForm – livello successivo', () => {
  it('di «Pesce Due» non propone chi porta a lui («Pesce Uno»), se stesso, gli spenti né gli altri impianti', () => {
    render(CorsoForm, { props: { corso: CORSI[1], impiantoId: 'i1', personale: [], corsi: CORSI, fatto: vi.fn(), chiudi: vi.fn() } });
    expect(opzioni()).toEqual(['Nessuno', 'Libero', 'Pesce Tre']);
    expect(screen.getByLabelText('Livello successivo')).toHaveValue('c');
  });

  it('un corso nuovo vede tutti gli attivi dell\'impianto', () => {
    render(CorsoForm, { props: { corso: null, impiantoId: 'i1', personale: [], corsi: CORSI, fatto: vi.fn(), chiudi: vi.fn() } });
    expect(opzioni()).toEqual(['Nessuno', 'Libero', 'Pesce Due', 'Pesce Tre', 'Pesce Uno']);
  });

  it('uno spento resta nella tendina solo se era già il successivo salvato, anche dopo aver cambiato scelta', async () => {
    const con = corso('z', 'Zeta', 's');
    render(CorsoForm, { props: { corso: con, impiantoId: 'i1', personale: [], corsi: [...CORSI, con], fatto: vi.fn(), chiudi: vi.fn() } });
    expect(opzioni()).toContain('Spento');
    const { default: userEvent } = await import('@testing-library/user-event');
    await userEvent.selectOptions(screen.getByLabelText('Livello successivo'), 'Libero');
    expect(opzioni()).toContain('Spento');
    cleanup();
    render(CorsoForm, { props: { corso: CORSI[3], impiantoId: 'i1', personale: [], corsi: CORSI, fatto: vi.fn(), chiudi: vi.fn() } });
    expect(opzioni()).not.toContain('Spento');
  });
});
