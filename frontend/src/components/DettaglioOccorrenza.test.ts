import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { Occorrenza } from '../lib/api';
import DettaglioOccorrenza from './DettaglioOccorrenza.svelte';

afterEach(cleanup);
const occorrenza = (conflitti: string[]): Occorrenza => ({
  chiave: 'o1', tipo: 'LEZIONE', categoria: 'SCUOLA_NUOTO', colore: null, titolo: 'Delfini', dettaglio: null, data: '2026-12-02', inizio: '17:00:00', fine: '17:45:00',
  spazi: ['c1'], istruttore: null, stato: 'REGOLARE', nota: null, lezioneId: 'l1', corsoId: 'k1', eventoId: null, eccezioneId: null, dataOriginale: null, conflitti, iscritti: 1, posti: 8,
});
const monta = (conflitti: string[]) =>
  render(DettaglioOccorrenza, { props: { occorrenza: occorrenza(conflitti), spazi: [], gestore: false } as never });

describe('DettaglioOccorrenza – le sovrapposizioni sono un avviso', () => {
  it('con una sola sovrapposta: «una delle due»', () => {
    monta(['Corso ragazzi']);
    expect(screen.getByTestId('messaggio')).toHaveTextContent('sposta o salta una delle due');
  });

  it('con più sovrapposte: «una delle attività»', () => {
    monta(['Corso ragazzi', 'Lezione privata']);
    const avviso = screen.getByTestId('messaggio');
    expect(avviso).toHaveTextContent('Si sovrappone: Corso ragazzi, Lezione privata.');
    expect(avviso).toHaveTextContent('sposta o salta una delle attività');
    expect(avviso).not.toHaveTextContent('una delle due');
  });
});
