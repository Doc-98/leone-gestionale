import { cleanup, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OrarioGriglia from './OrarioGriglia.svelte';
import type { Occorrenza } from '../lib/api';
import type { Riquadro } from '../lib/piano';

/** Brief «Audit UI/UX Ondata 3» §1.3: barra di occupazione sui riquadri LEZIONE non spenti con posti. Dati inventati. */
const occ = (extra: Partial<Occorrenza> = {}): Occorrenza => ({
  chiave: 'k1', tipo: 'LEZIONE', categoria: 'CORSO_NUOTO' as Occorrenza['categoria'], colore: null, titolo: 'Corso di prova', dettaglio: null,
  data: '2100-03-01', inizio: '09:00', fine: '10:00', spazi: ['s1'], istruttore: null, stato: 'REGOLARE', nota: null,
  lezioneId: 'l1', corsoId: 'c1', eventoId: null, eccezioneId: null, dataOriginale: null, conflitti: [], iscritti: 8, posti: 10, ...extra,
});
const riquadro = (o: Occorrenza): Riquadro => ({ occorrenza: o, colonna: 0, ampiezza: 1, corsia: 0, corsie: 1 });
function monta(o: Occorrenza) {
  return render(OrarioGriglia, {
    props: {
      colonne: [{ chiave: 's1', titolo: 'Vasca 1' }], riquadri: [riquadro(o)], finestra: [8 * 60, 12 * 60],
      etichetta: 'Piano', sotto: () => 'Corsia 1', apri: vi.fn(),
    },
  });
}
const conTitolo = (c: HTMLElement) => c.querySelector('[title*="iscritti"]');

beforeEach(() => { Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo; });
afterEach(cleanup);

describe('OrarioGriglia – barra di occupazione', () => {
  it('una LEZIONE con posti ha nel title «iscritti/posti iscritti»', () => {
    const { container } = monta(occ({ iscritti: 8, posti: 10 }));
    expect(container.querySelector('[title*="8/10 iscritti"]')).not.toBeNull();
  });

  it('pieno e soprannumero: il title riporta i numeri veri (12/10)', () => {
    const { container } = monta(occ({ iscritti: 12, posti: 10 }));
    expect(container.querySelector('[title*="12/10 iscritti"]')).not.toBeNull();
  });

  it('senza posti (null) il title non parla di iscritti', () => {
    const { container } = monta(occ({ iscritti: 8, posti: null }));
    expect(conTitolo(container)).toBeNull();
  });

  it('con posti a 0 non c\'è alcun riferimento a iscritti/posti', () => {
    const { container } = monta(occ({ iscritti: 0, posti: 0 }));
    expect(container.querySelector('[title*="/0 iscritti"]')).toBeNull();
  });

  it('un EVENTO non ha il conteggio iscritti', () => {
    const { container } = monta(occ({ tipo: 'EVENTO', lezioneId: null, eventoId: 'e1', iscritti: 8, posti: 10 }));
    expect(conTitolo(container)).toBeNull();
  });

  it.each(['SALTATA', 'SPOSTATA_VIA', 'CHIUSO', 'ANNULLATO'] as const)('una lezione spenta (%s) non ha il conteggio iscritti', (stato) => {
    const { container } = monta(occ({ stato }));
    expect(conTitolo(container)).toBeNull();
  });

  it('una lezione spostata qui (SPOSTATA_QUI, in attività) ha il conteggio', () => {
    const { container } = monta(occ({ stato: 'SPOSTATA_QUI' }));
    expect(container.querySelector('[title*="8/10 iscritti"]')).not.toBeNull();
  });

  // La barra: `.cap-riga` con dentro `i.cap-<stato>` larga quanto la percentuale (selettori osservati nel DOM, non nel brief).
  it.each([
    [7, 10, 'ok', '70%'],
    [8, 10, 'quasi', '80%'],
    [10, 10, 'pieno', '100%'],
    [12, 10, 'pieno', '100%'],
  ] as const)('barra per %i/%i: stato %s, larghezza %s', (iscritti, posti, stato, larghezza) => {
    const { container } = monta(occ({ iscritti, posti }));
    const barra = container.querySelector('.cap-riga i') as HTMLElement | null;
    expect(barra).not.toBeNull();
    expect(barra!.classList.contains(`cap-${stato}`)).toBe(true);
    expect(barra!.style.width).toBe(larghezza);
  });

  it('niente barra senza posti, su un evento o su una lezione spenta', () => {
    for (const extra of [{ posti: null }, { posti: 0 }, { tipo: 'EVENTO' as const }, { stato: 'ANNULLATO' as const }]) {
      const { container, unmount } = monta(occ(extra));
      expect(container.querySelector('.cap-riga')).toBeNull();
      unmount();
    }
  });
});
