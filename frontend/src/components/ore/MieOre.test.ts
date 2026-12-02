import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import MieOre from './MieOre.svelte';
import type { Riepilogo, Turno } from '../../lib/api';

afterEach(cleanup);

const riepilogo = (ore: number, compenso: number, turni = 4): Riepilogo => ({
  mese: '2026-09', totaleOre: ore, totaleCompenso: compenso, turniScoperti: 0, gruppi: [],
  righe: [{ persona: { id: 'p1', nome: 'Sara Prova' } as never, turni, ore, compenso, tariffaMancante: false, gruppoId: null, gruppo: null,
    voci: [{ mansione: 'Assistente spogliatoio', euroOra: 9, ore, compenso }] }],
});
const turno = (n: number): Turno => ({
  id: `t${n}`, data: `2026-09-${String(n).padStart(2, '0')}`, inizio: '17:00', fine: '19:00', ore: 2, impiantoId: 'i1', postazioneId: 'x',
  mansione: 'Assistente spogliatoio', postazione: 'Spogliatoio maschile', stato: 'PIANIFICATO', note: null, persona: null,
});
const monta = (mio: Riepilogo | null, prima: Riepilogo | null = null, turni: Turno[] = []) =>
  render(MieOre, { props: { mese: '2026-09', mio, prima, turni } });

describe('MieOre', () => {
  it('le ore in meno rispetto al mese prima hanno il «−» vero', () => {
    monta(riepilogo(10, 90), riepilogo(27.25, 245.25));
    expect(screen.getByText(/−17,25 h rispetto al mese prima/)).toBeInTheDocument();
    expect(screen.queryByText(/-17,25/)).toBeNull();
  });
  it('le ore in più hanno il «+»', () => {
    monta(riepilogo(12.5, 90), riepilogo(10, 90));
    expect(screen.getByText(/\+2,5 h rispetto al mese prima/)).toBeInTheDocument();
  });

  it('«La tariffa la decide il coordinatore…» sta nel fumetto, non in pagina', async () => {
    monta(riepilogo(10, 90));
    expect(screen.queryByText(/La tariffa la decide il coordinatore/)).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Spiega il compenso' }));
    expect((await screen.findAllByText(/La tariffa la decide il coordinatore/)).length).toBeGreaterThan(0);
  });

  it('i titoli delle card sono .titolo-card (h2), non etichette', () => {
    monta(riepilogo(10, 90), null, [turno(1)]);
    expect(screen.getByRole('heading', { level: 2, name: 'Come si arriva al compenso' })).toHaveClass('titolo-card');
    expect(screen.getByRole('heading', { level: 2, name: 'Settimana per settimana' })).toHaveClass('titolo-card');
  });

  it('la data del turno è in colonna mono', () => {
    const { container } = monta(riepilogo(10, 90), null, [turno(7)]);
    const data = [...container.querySelectorAll('.turni .riga-t span')].find((s) => s.textContent === 'lun 7/9');
    expect(data).toHaveClass('m');
  });

  it('fino a 10 turni niente «Mostra tutto»; oltre, «Mostra tutti i N turni» e «Solo i primi 10»', async () => {
    const dieci = Array.from({ length: 10 }, (_, i) => turno(i + 1));
    monta(riepilogo(20, 180), null, dieci);
    expect(screen.queryByRole('button', { name: /Mostra tutti/ })).toBeNull();
    cleanup();

    const dodici = Array.from({ length: 12 }, (_, i) => turno(i + 1));
    const { container } = monta(riepilogo(24, 216), null, dodici);
    expect(container.querySelectorAll('.turni .riga-t:not(.intest):not(.totale)')).toHaveLength(10);
    const b = screen.getByRole('button', { name: 'Mostra tutti i 12 turni' });
    expect(b).toHaveClass('btn', 'btn-sm', 'btn-quieto');
    expect(b).toHaveAttribute('aria-expanded', 'false');
    await fireEvent.click(b);
    expect(container.querySelectorAll('.turni .riga-t:not(.intest):not(.totale)')).toHaveLength(12);
    const solo = screen.getByRole('button', { name: 'Solo i primi 10' });
    expect(solo).toHaveAttribute('aria-expanded', 'true');
    await fireEvent.click(solo);
    expect(container.querySelectorAll('.turni .riga-t:not(.intest):not(.totale)')).toHaveLength(10);
  });

  it('il totale dei turni usa il plurale giusto', () => {
    monta(riepilogo(2, 18, 1), null, [turno(1)]);
    expect(screen.getAllByText('1 turno').length).toBeGreaterThan(0);
    expect(screen.queryByText('1 turni')).toBeNull();
  });
});
