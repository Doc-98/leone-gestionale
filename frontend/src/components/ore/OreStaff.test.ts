import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import OreStaff from './OreStaff.svelte';
import type { GruppoRiepilogo, Riepilogo, RigaRiepilogo } from '../../lib/api';

afterEach(cleanup);

const gruppo = (id: string, nome: string, eliminato?: boolean): GruppoRiepilogo =>
  ({ id, nome, coordinatori: [], persone: 1, ore: 10, compenso: 90, turniScoperti: 0, tariffeMancanti: 0, eliminato });
const riepilogo = (gruppi: GruppoRiepilogo[]): Riepilogo => ({ mese: '2026-09', righe: [], totaleOre: 20, totaleCompenso: 180, turniScoperti: 0, gruppi });

function monta(gruppi: GruppoRiepilogo[]) {
  render(OreStaff, { props: { mese: '2026-09', tutti: riepilogo(gruppi), delGruppo: null, prima: null, gruppo: null, puoTariffe: true } as never });
}

describe('OreStaff, gruppo di una mansione eliminata', () => {
  it('«(eliminata)» sta nel nome nella tendina e il tag accanto al nome nella tabella per gruppo', () => {
    monta([gruppo('a', 'Assistente spogliatoio'), gruppo('b', 'Bagnino estivo', true)]);
    const scelta = screen.getByRole('combobox', { name: 'Gruppo di staff' });
    expect(within(scelta).getByRole('option', { name: 'Bagnino estivo (eliminata)' })).toBeInTheDocument();
    expect(within(scelta).getByRole('option', { name: 'Assistente spogliatoio' })).toBeInTheDocument();
    expect(screen.getAllByText('eliminata')).toHaveLength(1);
    expect(screen.getByText('eliminata')).toHaveClass('tag');
  });

  it('con un solo gruppo eliminato il tag sta nella riga «Gruppo»', () => {
    monta([gruppo('b', 'Bagnino estivo', true)]);
    expect(screen.getByText(/Gruppo:/)).toHaveTextContent(/Bagnino estivo\s*eliminata/);
  });

  it('senza gruppi eliminati non compare nessun tag', () => {
    monta([gruppo('a', 'Assistente spogliatoio'), gruppo('c', 'Barista')]);
    expect(screen.queryByText('eliminata')).toBeNull();
  });
});

describe('OreStaff, coordinatore senza gruppi', () => {
  it('senzaGruppi: «Nessuna mansione assegnata.» con il suggerimento nel fumetto, niente dati', async () => {
    render(OreStaff, { props: { mese: '2026-09', tutti: { ...riepilogo([]), senzaGruppi: true }, delGruppo: null, prima: null, gruppo: null, puoTariffe: false } as never });
    const testo = screen.getByText('Nessuna mansione assegnata.');
    expect(testo.closest('.stato-vuoto')).not.toBeNull();
    expect(screen.queryByText('Chiedi alla direzione di assegnartene una.')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Spiega le mansioni' }));
    expect(await screen.findAllByText('Chiedi alla direzione di assegnartene una.')).not.toHaveLength(0);
    expect(screen.queryByText('Compensi')).toBeNull();
  });
  it('campo assente o falso: i dati si vedono', () => {
    monta([gruppo('a', 'Assistente spogliatoio')]);
    expect(screen.queryByText('Nessuna mansione assegnata')).toBeNull();
    expect(screen.getByText('Compensi')).toBeInTheDocument();
  });
});

const riga = (n: number, extra: Partial<RigaRiepilogo> = {}): RigaRiepilogo =>
  ({ persona: { id: `p${n}`, nome: `Persona ${String(n).padStart(2, '0')}` } as never, turni: 2, ore: 100 - n, compenso: 90, tariffaMancante: false, voci: [], gruppoId: null, gruppo: null, ...extra });
const conRighe = (righe: RigaRiepilogo[], gruppi = [gruppo('a', 'Atrio')], extra: Partial<Riepilogo> = {}): Riepilogo =>
  ({ mese: '2026-09', righe, totaleOre: 20, totaleCompenso: 180, turniScoperti: 0, gruppi, ...extra });
const monta2 = (tutti: Riepilogo, extra: Record<string, unknown> = {}) =>
  render(OreStaff, { props: { mese: '2026-09', tutti, delGruppo: null, prima: null, gruppo: null, puoTariffe: true, ...extra } as never });

describe('OreStaff, tendina dei gruppi', () => {
  it('con più di tre gruppi è una tendina, «Tutti i gruppi» è la prima voce e quella scelta', () => {
    monta([gruppo('a', 'Atrio'), gruppo('b', 'Bar'), gruppo('c', 'Cassa'), gruppo('d', 'Docce')]);
    const tendina = screen.getByRole('combobox', { name: 'Gruppo di staff' }) as HTMLSelectElement;
    expect(within(tendina).getAllByRole('option').map((o) => o.textContent)).toEqual(['Tutti i gruppi', 'Atrio', 'Bar', 'Cassa', 'Docce']);
    expect(tendina.value).toBe('');
    expect(screen.queryByRole('group', { name: 'Gruppo di staff' })).toBeNull();
  });
  it('scegliere un gruppo e tornare a «Tutti i gruppi» cambia il valore della scelta', async () => {
    monta([gruppo('a', 'Atrio'), gruppo('b', 'Bar')]);
    const tendina = screen.getByRole('combobox', { name: 'Gruppo di staff' }) as HTMLSelectElement;
    await fireEvent.change(tendina, { target: { value: 'b' } });
    expect(tendina.value).toBe('b');
    await fireEvent.change(tendina, { target: { value: '' } });
    expect(tendina.value).toBe('');
  });
  it('con un solo gruppo niente tendina: la riga «Gruppo: nome»', () => {
    monta([gruppo('a', 'Atrio')]);
    expect(screen.queryByRole('combobox', { name: 'Gruppo di staff' })).toBeNull();
    expect(screen.getByText(/Gruppo:/)).toHaveTextContent('Gruppo: Atrio');
  });
  it('i file non stanno più sotto i riquadri: sono nella barra di pagina', () => {
    monta([gruppo('a', 'Atrio'), gruppo('b', 'Bar')]);
    expect(screen.queryByText(/Scarica i fogli ore/)).toBeNull();
    expect(screen.queryByText(/Scarica il riepilogo/)).toBeNull();
  });
});

describe('OreStaff, riquadri del riepilogo', () => {
  it('sono .riep/.tile: il primo scuro (.t-hero), nessuno ambra se non c\'è niente da sistemare', () => {
    const { container } = monta2(conRighe([riga(1)]));
    expect(container.querySelector('.riep')).not.toBeNull();
    expect(container.querySelectorAll('.riep > .tile')).toHaveLength(4);
    expect(container.querySelector('.riep > .tile:first-child')).toHaveClass('t-hero');
    expect(container.querySelectorAll('.t-warn')).toHaveLength(0);
    expect(container.querySelector('.tiles, .hero-t, .arancio')).toBeNull();
  });
  it('«Persone» e «Turni scoperti» diventano ambra solo sopra zero', () => {
    const { container } = monta2(conRighe([riga(1, { tariffaMancante: true }), riga(2)], [gruppo('a', 'Atrio')], { turniScoperti: 3 }));
    const ambra = [...container.querySelectorAll('.riep > .tile.t-warn')].map((t) => t.querySelector('.lbl')!.textContent);
    expect(ambra).toEqual(['Persone', 'Turni scoperti']);
    expect(container.querySelectorAll('.riep > .tile.t-warn .n')[0]).toHaveTextContent('1 senza tariffa');
  });
  it('il confronto col mese prima ha il «−» vero', () => {
    const adesso = conRighe([riga(1)], [gruppo('a', 'Atrio')], { totaleCompenso: 76 });
    const prima = conRighe([riga(1)], [gruppo('a', 'Atrio')], { totaleCompenso: 100, mese: '2026-08' });
    monta2(adesso, { prima });
    expect(screen.getByText('−24% su agosto')).toBeInTheDocument();
  });
});

describe('OreStaff, elenco delle persone', () => {
  const tante = Array.from({ length: 35 }, (_, i) => riga(i + 1));

  it('oltre 30 persone: «Mostra tutte le 35 persone» (btn-sm quieto, aria-expanded) e «Solo le prime 30»', async () => {
    monta2(conRighe(tante));
    expect(screen.queryByText('Persona 31')).toBeNull();
    const b = screen.getByRole('button', { name: 'Mostra tutte le 35 persone' });
    expect(b).toHaveClass('btn', 'btn-sm', 'btn-quieto');
    expect(b).toHaveAttribute('aria-expanded', 'false');
    await fireEvent.click(b);
    expect(screen.getByText('Persona 35')).toBeInTheDocument();
    const chiudi = screen.getByRole('button', { name: 'Solo le prime 30' });
    expect(chiudi).toHaveAttribute('aria-expanded', 'true');
    await fireEvent.click(chiudi);
    expect(screen.queryByText('Persona 31')).toBeNull();
  });
  it('fino a 30 persone il pulsante non c\'è', () => {
    monta2(conRighe(tante.slice(0, 30)));
    expect(screen.queryByRole('button', { name: /Mostra tutte/ })).toBeNull();
  });
  it('senza persone: «Nessun turno nel mese.» come stato vuoto; con la ricerca «Nessuno con questo nome.»', async () => {
    monta2(conRighe([]));
    expect(screen.getByText('Nessun turno nel mese.').closest('.stato-vuoto')).not.toBeNull();
    await fireEvent.input(screen.getByRole('searchbox', { name: 'Cerca per nome' }), { target: { value: 'zzz' } });
    expect(screen.getByText('Nessuno con questo nome.').closest('.stato-vuoto')).not.toBeNull();
  });
  it('«Imposta la tariffa» è un rimando: btn-sm secondario con la freccia, non primario', async () => {
    monta2(conRighe([riga(1, { tariffaMancante: true })]));
    await fireEvent.click(screen.getByRole('button', { name: /Persona 01/ }));
    const link = screen.getByRole('link', { name: 'Imposta la tariffa' });
    expect(link).toHaveClass('btn', 'btn-secondary', 'btn-sm');
    expect(link).not.toHaveClass('btn-primary');
    expect(link.querySelector('svg')).not.toBeNull();
    expect(link).toHaveAttribute('href', '#/postazioni');
  });
  it('l\'avatar è neutro e nascosto allo screen reader', () => {
    const { container } = monta2(conRighe([riga(1)]));
    expect(container.querySelector('.avatar')).toHaveAttribute('aria-hidden', 'true');
  });
  it('un messaggio della pagina per il gruppo sta nella card delle persone', () => {
    const { container } = monta2(conRighe([riga(1)]), { messaggio: { dove: 'gruppo', tipo: 'err', testo: 'Non riesco a caricare il gruppo.' } });
    const avviso = screen.getByTestId('messaggio');
    expect(avviso).toHaveTextContent('Non riesco a caricare il gruppo.');
    expect(avviso.closest('.card.tabella')).not.toBeNull();
    expect(container.querySelectorAll('[data-testid="messaggio"]')).toHaveLength(1);
  });
  it('un messaggio per un\'altra card non compare', () => {
    monta2(conRighe([riga(1)]), { messaggio: { dove: 'pagina', tipo: 'err', testo: 'Altrove.' } });
    expect(screen.queryByText('Altrove.')).toBeNull();
  });
});
