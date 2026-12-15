import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { Occorrenza } from '../lib/api';
import { testoPostiTenuti } from '../lib/campagne';
import DettaglioOccorrenza from './DettaglioOccorrenza.svelte';

afterEach(cleanup);
const occorrenza = (extra: Record<string, unknown> = {}): Occorrenza => ({
  chiave: 'o1', tipo: 'LEZIONE', categoria: 'SCUOLA_NUOTO', colore: null, titolo: 'Delfini', dettaglio: null, data: '2026-12-02', inizio: '17:00:00', fine: '17:45:00',
  spazi: ['c1'], istruttore: null, stato: 'REGOLARE', nota: null, lezioneId: 'l1', corsoId: 'k1', eventoId: null, eccezioneId: null, dataOriginale: null, conflitti: [], iscritti: 1, posti: 8,
  ...extra,
}) as Occorrenza;
const nulla = () => {};
const azioni = { iscritti: nulla, saltaOSposta: nulla, ripristina: nulla, modificaEvento: nulla, apriCorso: nulla };
const monta = (extra: Record<string, unknown>) =>
  render(DettaglioOccorrenza, { props: { occorrenza: occorrenza(extra), spazi: [], gestore: false, azioni } as never });

describe('DettaglioOccorrenza – le sovrapposizioni sono un avviso', () => {
  it('con una sola sovrapposta: «una delle due»', () => {
    monta({ conflitti: ['Corso ragazzi'] });
    expect(screen.getByTestId('messaggio')).toHaveTextContent('sposta o salta una delle due');
  });

  it('con più sovrapposte: «una delle attività»', () => {
    monta({ conflitti: ['Corso ragazzi', 'Lezione privata'] });
    const avviso = screen.getByTestId('messaggio');
    expect(avviso).toHaveTextContent('Si sovrappone: Corso ragazzi, Lezione privata.');
    expect(avviso).toHaveTextContent('sposta o salta una delle attività');
    expect(avviso).not.toHaveTextContent('una delle due');
  });
});

describe('DettaglioOccorrenza – posti tenuti', () => {
  it('testo con singolare e plurale', () => {
    expect(testoPostiTenuti(1)).toBe('1 posto tenuto');
    expect(testoPostiTenuti(3)).toBe('3 posti tenuti');
  });

  it('il dettaglio del turno li dice con il fumetto', () => {
    monta({ iscritti: 6, posti: 8, postiTenuti: 2 });
    expect(screen.getByText('Iscritti').nextElementSibling).toHaveTextContent('6 su 8 posti · 2 posti tenuti');
    expect(screen.getByRole('button', { name: 'Spiega i posti tenuti' })).toBeTruthy();
  });

  it('con 0 posti tenuti non compare niente', () => {
    monta({ iscritti: 6, posti: 8, postiTenuti: 0 });
    expect(screen.queryByText(/tenut/)).toBeNull();
  });
});
