import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Turno } from '../../lib/api';
import ProssimoTurno from './ProssimoTurno.svelte';
import VistaColonne from './VistaColonne.svelte';
import VistaMese from './VistaMese.svelte';
import VistaSettimana from './VistaSettimana.svelte';

afterEach(cleanup);
const css = readFileSync('src/app.css', 'utf8');

/** Le quattro viste di «I miei turni» (blocco 7, Il mio lavoro, lotto 2). Dati inventati. */
const oggi = '2026-12-02'; // mercoledì
let n = 0;
const t = (data: string, inizio: string, fine: string, o: Partial<Turno> = {}): Turno => ({
  id: `t${++n}`, data, inizio: `${inizio}:00`, fine: `${fine}:00`, ore: 4, impiantoId: 'i', postazioneId: 'p', mansione: 'Assistente spogliatoio',
  postazione: 'Spogliatoio M · postazione 1', stato: 'PIANIFICATO', note: null, persona: null, ...o,
});
const passato = t('2026-11-30', '16:00', '19:00');
const oggiT = t(oggi, '15:00', '19:00');
const futuro = t('2026-12-05', '09:30', '13:15', { postazione: 'Spogliatoio piccoli · postazione 4' });
const annullato = t('2026-12-04', '10:00', '12:00', { stato: 'ANNULLATO' });
const turni = [passato, oggiT, futuro, annullato];
const senzaNota = () => null;
const VECCHI = /^(Sostituzione|Scambio|Cambio orario)…$/;

describe('un solo «Chiedi un cambio…»', () => {
  it('settimana: uno per ogni turno futuro (non sul passato né sull\'annullato), e i vecchi tre non ci sono più', async () => {
    const onchiedi = vi.fn();
    render(VistaSettimana, { props: { lun: '2026-11-30', turni, oggi, nota: senzaNota, onchiedi } });
    const bottoni = screen.getAllByRole('button', { name: /^Chiedi un cambio/ });
    expect(bottoni).toHaveLength(2);
    for (const b of bottoni) {
      expect(b).toHaveClass('btn-sm');
      expect(b.querySelector('svg')).not.toBeNull();
      expect(b).toHaveTextContent('Chiedi un cambio…');
    }
    expect(screen.queryByRole('button', { name: VECCHI })).toBeNull();
    await fireEvent.click(bottoni[1]);
    expect(onchiedi).toHaveBeenCalledWith(futuro, `turno:${futuro.id}`);
  });

  it('mese: uno nel dettaglio del giorno scelto, non tre', async () => {
    const onchiedi = vi.fn();
    render(VistaMese, { props: { mese: '2026-12', turni, staff: [], oggi, nota: senzaNota, onchiedi } });
    expect(screen.getAllByRole('button', { name: /^Chiedi un cambio/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: VECCHI })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: /^\S+ 5 dicembre/ }));
    await fireEvent.click(screen.getByRole('button', { name: /^Chiedi un cambio/ }));
    expect(onchiedi).toHaveBeenCalledWith(futuro, `turno:${futuro.id}`);
  });

  it('colonne: uno nel riquadro del turno scelto, non tre', async () => {
    const onchiedi = vi.fn();
    render(VistaColonne, { props: { lun: '2026-11-30', turni, staff: [], oggi, adesso: 10 * 60, nota: senzaNota, onchiedi } });
    expect(screen.getAllByRole('button', { name: /^Chiedi un cambio/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: VECCHI })).toBeNull();
    expect(screen.queryByText('Chiedi', { selector: '.lbl' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: /^Chiedi un cambio/ }));
    expect(onchiedi).toHaveBeenCalledWith(oggiT, `turno:${oggiT.id}`);
  });

  it('il prossimo turno: il pulsante chiaro su `hero` con l\'icona, «Chi c\'è con me» col filo', async () => {
    const onchiedi = vi.fn();
    render(ProssimoTurno, { props: { turno: oggiT, staff: [], oggi, adesso: 10 * 60, nota: null, onchiedi } });
    const b = screen.getByRole('button', { name: 'Chiedi un cambio…' });
    expect(b).toHaveClass('btn', 'btn-sm', 'btn-su-hero');
    expect(b.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: "Chi c'è con me" })).toHaveClass('btn-su-hero-vuoto');
    await fireEvent.click(b);
    expect(onchiedi).toHaveBeenCalledTimes(1);
  });
});

describe('settimana: annullati e passati', () => {
  it('il turno annullato ha il tag «Annullato» (non il testo) e, come il passato, sta a opacità ridotta', () => {
    render(VistaSettimana, { props: { lun: '2026-11-30', turni, oggi, nota: senzaNota, onchiedi: vi.fn() } });
    const tag = screen.getByText('Annullato');
    expect(tag).toHaveClass('tag');
    expect(tag.closest('[role=listitem]')).toHaveClass('passato');
    expect(screen.queryByText('annullato')).toBeNull();
    const righe = screen.getAllByRole('listitem');
    expect(righe.filter((r) => r.classList.contains('passato'))).toHaveLength(2); // il passato e l'annullato
  });

  it('senza turni: «Nessun turno.»; mentre carica «Carico…»', () => {
    const { unmount } = render(VistaSettimana, { props: { lun: '2026-11-30', turni: [], oggi, nota: senzaNota, onchiedi: vi.fn() } });
    expect(screen.getByText('Nessun turno.')).toBeInTheDocument();
    unmount();
    render(VistaSettimana, { props: { lun: '2026-11-30', turni: [], oggi, nota: senzaNota, onchiedi: vi.fn(), caricamento: true } });
    expect(screen.getByText('Carico…')).toBeInTheDocument();
    expect(screen.queryByText('Nessun turno.')).toBeNull();
  });
});

describe('mese: il ✓ non copre il giorno', () => {
  it('il giorno scelto ha `.scelto` senza il segno (`.senza-segno`) e il suo numero resta leggibile', async () => {
    render(VistaMese, { props: { mese: '2026-12', turni, staff: [], oggi, nota: senzaNota, onchiedi: vi.fn() } });
    const giorno = (testo: RegExp) => screen.getByRole('button', { name: testo });
    // all'apertura è scelto oggi
    expect(giorno(/^\S+ 2 dicembre/)).toHaveClass('scelto', 'senza-segno');
    expect(giorno(/^\S+ 2 dicembre/)).toHaveAttribute('aria-pressed', 'true');
    expect(within(giorno(/^\S+ 2 dicembre/)).getByText('2')).toBeInTheDocument();
    await fireEvent.click(giorno(/^\S+ 5 dicembre/));
    expect(giorno(/^\S+ 5 dicembre/)).toHaveClass('scelto', 'senza-segno');
    expect(giorno(/^\S+ 2 dicembre/)).not.toHaveClass('scelto');
  });

  it('la regola «senza segno» è in app.css: toglie solo il check, il fondo e il bordo restano di `.scelto`', () => {
    expect(css).toMatch(/\.scelto\.senza-segno::after\s*\{\s*content:\s*none;\s*\}/);
  });

  it('la legenda ha il quadretto delle aree, «Altro» compreso; il titolo del giorno è `.titolo-card`', () => {
    const { container } = render(VistaMese, { props: { mese: '2026-12', turni, staff: [], oggi, nota: senzaNota, onchiedi: vi.fn() } });
    const legenda = container.querySelector('.legenda')!;
    expect(legenda.querySelectorAll('.segno-area')).toHaveLength(5);
    expect(within(legenda as HTMLElement).getByText('Altro')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /mercoledì 2 dicembre · oggi/ })).toHaveClass('titolo-card');
  });

  it('giorno senza turni: «Nessun turno.»', async () => {
    render(VistaMese, { props: { mese: '2026-12', turni, staff: [], oggi, nota: senzaNota, onchiedi: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: /^\S+ 10 dicembre/ }));
    expect(screen.getByText('Nessun turno.')).toBeInTheDocument();
  });
});

describe('colonne: il blocco', () => {
  it('l\'orario su una riga e sotto la postazione in breve; niente «fino alle»; il blocco scelto ha `.scelto`', async () => {
    render(VistaColonne, { props: { lun: '2026-11-30', turni, staff: [], oggi, adesso: 10 * 60, nota: senzaNota, onchiedi: vi.fn() } });
    const blocco = screen.getByRole('button', { name: /^\S+ 5 dicembre.*09:30–13:15/ });
    expect(within(blocco).getByText('09:30–13:15')).toBeInTheDocument();
    expect(within(blocco).getByText('Piccoli · post. 4')).toBeInTheDocument();
    expect(blocco).not.toHaveTextContent('fino alle');
    // all'apertura il blocco scelto è quello di oggi
    const oggiB = screen.getByRole('button', { name: /^\S+ 2 dicembre.*15:00–19:00/ });
    expect(oggiB).toHaveClass('scelto', 'senza-segno');
    expect(blocco).not.toHaveClass('scelto');
    await fireEvent.click(blocco);
    expect(blocco).toHaveClass('scelto');
    expect(oggiB).not.toHaveClass('scelto');
  });

  it('la linea dell\'ora attuale è nella colonna di oggi', () => {
    const { container } = render(VistaColonne, { props: { lun: '2026-11-30', turni, staff: [], oggi, adesso: 12 * 60, nota: senzaNota, onchiedi: vi.fn() } });
    expect(container.querySelectorAll('.adesso')).toHaveLength(1);
  });
});

describe('il messaggio sta nella card del turno', () => {
  const messaggio = (dove: string) => ({ dove, tipo: 'ok' as const, testo: 'Richiesta pubblicata: la vede chi è libero in quell\'orario.' });

  it('settimana: nella riga di quel turno e in nessun\'altra', () => {
    render(VistaSettimana, { props: { lun: '2026-11-30', turni, oggi, nota: senzaNota, onchiedi: vi.fn(), messaggio: messaggio(`turno:${futuro.id}`) } });
    const stato = screen.getByTestId('messaggio');
    expect(stato).toHaveClass('msg', 'ok');
    expect(stato.closest('[role=listitem]')).toHaveTextContent('Spogliatoio piccoli · postazione 4');
    expect(screen.getAllByTestId('messaggio')).toHaveLength(1);
  });

  it('mese e colonne: nella card del turno', () => {
    const { unmount } = render(VistaMese, { props: { mese: '2026-12', turni, staff: [], oggi, nota: senzaNota, onchiedi: vi.fn(), messaggio: messaggio(`turno:${oggiT.id}`) } });
    expect(screen.getByTestId('messaggio')).toHaveTextContent('Richiesta pubblicata');
    unmount();
    render(VistaColonne, { props: { lun: '2026-11-30', turni, staff: [], oggi, adesso: 10 * 60, nota: senzaNota, onchiedi: vi.fn(), messaggio: messaggio(`turno:${oggiT.id}`) } });
    expect(screen.getByTestId('messaggio')).toHaveTextContent('Richiesta pubblicata');
  });

  it('prossimo turno: solo se il messaggio è per «prossimo»', () => {
    const { unmount } = render(ProssimoTurno, { props: { turno: oggiT, staff: [], oggi, adesso: 600, nota: null, onchiedi: vi.fn(), messaggio: messaggio('prossimo') } });
    expect(screen.getByTestId('messaggio')).toHaveTextContent('Richiesta pubblicata');
    unmount();
    render(ProssimoTurno, { props: { turno: oggiT, staff: [], oggi, adesso: 600, nota: null, onchiedi: vi.fn(), messaggio: messaggio('turno:x') } });
    expect(screen.queryByTestId('messaggio')).toBeNull();
  });
});

describe('mese e colonne: dettaglio', () => {
  it('«Chiedi un cambio…» ha l\'etichetta con giorno e orario, come in settimana', () => {
    render(VistaMese, { props: { mese: '2026-12', turni, staff: [], oggi, nota: senzaNota, onchiedi: vi.fn() } });
    expect(screen.getByRole('button', { name: /^Chiedi un cambio · mercoledì 2 dicembre, 15:00–19:00$/ })).toHaveTextContent('Chiedi un cambio…');
    cleanup();
    render(VistaColonne, { props: { lun: '2026-11-30', turni, staff: [], oggi, adesso: 10 * 60, nota: senzaNota, onchiedi: vi.fn() } });
    expect(screen.getByRole('button', { name: /^Chiedi un cambio · mercoledì 2 dicembre, 15:00–19:00$/ })).toHaveTextContent('Chiedi un cambio…');
  });

  it('la card di un giorno passato è a opacità ridotta (`.passato`), quella di oggi no', async () => {
    const { container } = render(VistaMese, { props: { mese: '2026-11', turni, staff: [], oggi, nota: senzaNota, onchiedi: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: /^\S+ 30 novembre/ }));
    expect(container.querySelector('.dett')).toHaveClass('passato');
    cleanup();
    const c2 = render(VistaColonne, { props: { lun: '2026-11-30', turni, staff: [], oggi, adesso: 10 * 60, nota: senzaNota, onchiedi: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: /^\S+ 30 novembre.*16:00–19:00/ }));
    expect(c2.container.querySelector('section.dett')).toHaveClass('passato');
  });

  it('toccare un altro giorno o blocco lo dice alla pagina (`onscegli`)', async () => {
    const onscegli = vi.fn();
    render(VistaMese, { props: { mese: '2026-12', turni, staff: [], oggi, nota: senzaNota, onchiedi: vi.fn(), onscegli } });
    await fireEvent.click(screen.getByRole('button', { name: /^\S+ 5 dicembre/ }));
    expect(onscegli).toHaveBeenCalledTimes(1);
  });
});
