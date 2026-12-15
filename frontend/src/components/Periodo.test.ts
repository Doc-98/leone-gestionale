import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leggiPreferenza } from '../lib/preferenze';
import { schermo } from '../lib/schermo.svelte';
import BarraPagina from './BarraPagina.svelte';
import Periodo from './Periodo.svelte';
import SceltaVista from './SceltaVista.svelte';

afterEach(() => {
  cleanup();
  localStorage.clear();
  schermo.larga = true;
  schermo.telefono = false;
  vi.useRealTimers();
});

const testo = (t: string) => createRawSnippet(() => ({ render: () => `<span>${t}</span>` }));

describe('Periodo', () => {
  const settimana = (extra: Record<string, unknown> = {}) =>
    render(Periodo, { inizio: '2026-11-09', passo: 'settimana', oggi: '2026-11-21', ...extra });
  const dx = () => screen.getByRole('button', { name: /success|prossim|avanti/i });
  const sx = () => screen.getByRole('button', { name: /precedent|indietro/i });
  const oggiBtn = () => screen.getByRole('button', { name: /oggi|torna a/i });

  it('mostra la scritta e le etichette coerenti con passo settimana, mese e giorno, su <button type="button">', () => {
    settimana();
    expect(screen.getByText('9–15 novembre')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Settimana precedente/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Settimana successiva|Settimana seguente|Prossima settimana/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Torna a questa settimana/i })).toBeTruthy();
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('type')).toBe('button');

    cleanup();
    render(Periodo, { inizio: '2026-11-01', passo: 'mese', oggi: '2026-12-05' });
    expect(screen.getByText('Novembre 2026')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Mese precedente/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Torna a questo mese/i })).toBeTruthy();

    cleanup();
    render(Periodo, { inizio: '2026-11-09', passo: 'giorno', oggi: '2026-12-05' });
    expect(screen.getByText('Lunedì 9 novembre')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Giorno precedente/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Torna a oggi/i })).toBeTruthy();
  });

  it('frecce avanti/indietro: settimane (anche a cavallo d\'anno), mesi (dic→gen e febbraio bisestile) e cambio ora legale', async () => {
    settimana();
    await fireEvent.click(dx());
    expect(screen.getByText('16–22 novembre')).toBeTruthy();
    await fireEvent.click(sx());
    await fireEvent.click(sx());
    expect(screen.getByText('2–8 novembre')).toBeTruthy();

    cleanup();
    settimana({ inizio: '2026-12-21' });
    await fireEvent.click(dx());
    expect(screen.getByText('28 dicembre – 3 gennaio')).toBeTruthy();
    await fireEvent.click(dx());
    expect(screen.getByText('4–10 gennaio')).toBeTruthy();

    cleanup();
    render(Periodo, { inizio: '2026-12-01', passo: 'mese', oggi: '2026-11-21' });
    await fireEvent.click(screen.getByRole('button', { name: /Mese successivo|Mese seguente|Prossimo mese/i }));
    expect(screen.getByText('Gennaio 2027')).toBeTruthy();

    cleanup();
    render(Periodo, { inizio: '2028-03-01', passo: 'mese', oggi: '2026-11-21' });
    await fireEvent.click(screen.getByRole('button', { name: /Mese precedente/i }));
    expect(screen.getByText('Febbraio 2028')).toBeTruthy();

    cleanup();
    render(Periodo, { inizio: '2026-03-28', passo: 'giorno', oggi: '2026-11-21' });
    const avanti = screen.getByRole('button', { name: /Giorno successivo|Giorno seguente|Prossimo giorno/i });
    await fireEvent.click(avanti);
    expect(screen.getByText('Domenica 29 marzo')).toBeTruthy();
    await fireEvent.click(avanti);
    expect(screen.getByText('Lunedì 30 marzo')).toBeTruthy();
  });

  it('«oggi» riporta al periodo che contiene oggi (settimana e mese, incluso ultimo giorno del mese)', async () => {
    settimana({ inizio: '2026-02-02' });
    expect(screen.getByText('2–8 febbraio')).toBeTruthy();
    await fireEvent.click(oggiBtn());
    expect(screen.getByText('16–22 novembre')).toBeTruthy();

    cleanup();
    render(Periodo, { inizio: '2027-01-01', passo: 'mese', oggi: '2026-11-30' });
    await fireEvent.click(screen.getByRole('button', { name: /Torna a questo mese|oggi/i }));
    expect(screen.getByText('Novembre 2026')).toBeTruthy();
  });

  it('«oggi» è spento quando il periodo contiene oggi (anche primo o ultimo giorno), acceso fuori', () => {
    for (const oggi of ['2026-11-16', '2026-11-21', '2026-11-22']) {
      render(Periodo, { inizio: '2026-11-16', passo: 'settimana', oggi });
      const b = oggiBtn() as HTMLButtonElement;
      expect(b.disabled || b.getAttribute('aria-disabled') === 'true').toBe(true);
      cleanup();
    }
    render(Periodo, { inizio: '2026-11-16', passo: 'settimana', oggi: '2026-11-23' });
    const b = oggiBtn() as HTMLButtonElement;
    expect(b.disabled || b.getAttribute('aria-disabled') === 'true').toBe(false);
  });

  it('con `max` la freccia avanti si blocca al limite, ma si può tornare indietro e poi di nuovo fino al limite', async () => {
    render(Periodo, { inizio: '2026-11-21', passo: 'giorno', oggi: '2026-11-21', max: '2026-11-21' });
    const avanti = screen.getByRole('button', { name: /Giorno successivo|Giorno seguente|Prossimo giorno/i }) as HTMLButtonElement;
    expect(avanti.disabled || avanti.getAttribute('aria-disabled') === 'true').toBe(true);
    await userEvent.click(avanti);
    expect(screen.getByText('Sabato 21 novembre')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: /Giorno precedente/i }));
    expect(screen.getByText('Venerdì 20 novembre')).toBeTruthy();
    await fireEvent.click(avanti);
    expect(screen.getByText('Sabato 21 novembre')).toBeTruthy();
  });

  it('mostra la riga `sotto` quando c\'è, e niente quando manca', () => {
    settimana({ sotto: '12 turni · 38 h' });
    expect(screen.getByText('12 turni · 38 h')).toBeTruthy();
    cleanup();
    settimana();
    expect(screen.queryByText(/turni/)).toBeNull();
  });

  describe('selettore nativo', () => {
    let apri: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      apri = vi.fn();
      (HTMLInputElement.prototype as unknown as { showPicker: () => void }).showPicker = apri as unknown as () => void;
    });
    afterEach(() => {
      delete (HTMLInputElement.prototype as unknown as { showPicker?: () => void }).showPicker;
    });

    const scritta = (t: string) => screen.getByText(t).closest('button') as HTMLButtonElement;

    it('settimana/giorno: la scritta è un pulsante che apre input[type="date"] sul periodo corrente; scegliere aggiorna, svuotare lascia fermo', async () => {
      settimana();
      const b = scritta('9–15 novembre');
      expect(b).toBeTruthy();
      await userEvent.click(b);
      const campo = document.querySelector('input[type="date"]') as HTMLInputElement;
      expect(campo).toBeTruthy();
      expect(campo.value).toBe('2026-11-09');
      expect(apri).toHaveBeenCalled();

      await fireEvent.change(campo, { target: { value: '' } });
      expect(screen.getByText('9–15 novembre')).toBeTruthy();

      await fireEvent.input(campo, { target: { value: '2026-01-01' } });
      await fireEvent.change(campo, { target: { value: '2026-01-01' } });
      expect(screen.getByText('29 dicembre – 4 gennaio')).toBeTruthy();
    });

    it('mese: apre input[type="month"] (non date) e scegliere un mese aggiorna il periodo', async () => {
      render(Periodo, { inizio: '2026-11-01', passo: 'mese', oggi: '2026-11-21' });
      await userEvent.click(scritta('Novembre 2026'));
      const campo = document.querySelector('input[type="month"]') as HTMLInputElement;
      expect(campo).toBeTruthy();
      expect(document.querySelector('input[type="date"]')).toBeNull();
      expect(apri).toHaveBeenCalled();
      await fireEvent.input(campo, { target: { value: '2028-02' } });
      await fireEvent.change(campo, { target: { value: '2028-02' } });
      expect(screen.getByText('Febbraio 2028')).toBeTruthy();
    });
  });
});

describe('SceltaVista', () => {
  const tre = [
    { id: 'lista', nome: 'Lista' },
    { id: 'settimana', nome: 'Settimana' },
    { id: 'colonne', nome: 'A colonne' },
  ];
  const quattro = [...tre, { id: 'mese', nome: 'Mese' }];

  it('fino a 3 opzioni: segmentato (role="group", aria-pressed, type="button"); oltre 3: tendina (select)', () => {
    render(SceltaVista, { opzioni: tre, valore: 'settimana', etichetta: 'Vista dei turni' });
    expect(screen.getByRole('group', { name: 'Vista dei turni' })).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(screen.queryByRole('combobox')).toBeNull();
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('type')).toBe('button');
    expect(screen.getByRole('button', { name: 'Lista' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Settimana' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'A colonne' })).toHaveAttribute('aria-pressed', 'false');

    cleanup();
    render(SceltaVista, { opzioni: tre.slice(0, 2), valore: 'lista', etichetta: 'Vista' });
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'A colonne' })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();

    cleanup();
    render(SceltaVista, { opzioni: quattro, valore: 'mese', etichetta: 'Vista dei turni' });
    const sel = screen.getByRole('combobox', { name: 'Vista dei turni' }) as HTMLSelectElement;
    expect(within(sel).getAllByRole('option')).toHaveLength(4);
    expect(sel.value).toBe('mese');
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('segmentato e tastiera: il clic sposta la scelta, ricliccare non la toglie, Tab + Invio funziona', async () => {
    render(SceltaVista, { opzioni: tre, valore: 'lista', etichetta: 'Vista' });
    await userEvent.click(screen.getByRole('button', { name: 'A colonne' }));
    expect(screen.getByRole('button', { name: 'A colonne' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Lista' })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'A colonne' }));
    expect(screen.getByRole('button', { name: 'A colonne' })).toHaveAttribute('aria-pressed', 'true');

    cleanup();
    render(SceltaVista, { opzioni: tre, valore: 'lista', etichetta: 'Vista' });
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
  });

  it('valore fuori dalle opzioni ricade su una valida; tendina cambia valore', async () => {
    render(SceltaVista, { opzioni: tre.slice(0, 2), valore: 'colonne', etichetta: 'Vista' });
    const premuti = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true');
    expect(premuti).toHaveLength(1);
    expect(['Lista', 'Settimana']).toContain(premuti[0].textContent?.trim());

    cleanup();
    render(SceltaVista, { opzioni: quattro, valore: 'lista', etichetta: 'Vista' });
    const sel = screen.getByRole('combobox') as HTMLSelectElement;
    await userEvent.selectOptions(sel, 'mese');
    expect(sel.value).toBe('mese');
  });

  it('`preferenza` salva la scelta in localStorage (sia segmentato sia tendina); senza non scrive nulla', async () => {
    render(SceltaVista, { opzioni: tre, valore: 'lista', etichetta: 'Vista' });
    await userEvent.click(screen.getByRole('button', { name: 'Settimana' }));
    expect(localStorage.length).toBe(0);

    cleanup();
    render(SceltaVista, { opzioni: tre, valore: 'lista', etichetta: 'Vista', preferenza: 'turni.vista' });
    await userEvent.click(screen.getByRole('button', { name: 'Settimana' }));
    expect(leggiPreferenza('turni.vista', 'lista')).toBe('settimana');

    cleanup();
    render(SceltaVista, { opzioni: quattro, valore: 'lista', etichetta: 'Vista', preferenza: 'turni.vista' });
    await userEvent.selectOptions(screen.getByRole('combobox'), 'mese');
    expect(leggiPreferenza('turni.vista', 'lista')).toBe('mese');
  });
});

describe('BarraPagina', () => {
  const monta = (extra: Record<string, unknown> = {}) =>
    render(BarraPagina, {
      titolo: 'I miei turni',
      periodo: testo('PERIODO'),
      vista: testo('VISTA'),
      azioni: testo('AZIONI'),
      ...extra,
    });
  const el = (t: string) => screen.getByText(t);
  const prima = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('titolo h1 e riga `sopra` facoltativa sopra il titolo', () => {
    monta();
    expect(screen.getByRole('heading', { level: 1, name: 'I miei turni' })).toBeTruthy();
    expect(screen.queryByText('Leone XIII Sport')).toBeNull();
    cleanup();
    monta({ sopra: 'Leone XIII Sport' });
    expect(prima(el('Leone XIII Sport'), screen.getByRole('heading', { level: 1 }))).toBe(true);
  });

  it('computer: titolo, periodo, vista, azioni; telefono: titolo e azioni sulla prima riga, periodo e vista sulla seconda', () => {
    schermo.larga = true;
    monta();
    const h = screen.getByRole('heading', { level: 1 });
    expect(prima(h, el('PERIODO'))).toBe(true);
    expect(prima(el('PERIODO'), el('VISTA'))).toBe(true);
    expect(prima(el('VISTA'), el('AZIONI'))).toBe(true);

    cleanup();
    schermo.larga = false;
    schermo.telefono = true;
    monta();
    const ht = screen.getByRole('heading', { level: 1 });
    expect(prima(ht, el('AZIONI'))).toBe(true);
    expect(prima(el('AZIONI'), el('PERIODO'))).toBe(true);
    expect(prima(el('PERIODO'), el('VISTA'))).toBe(true);
    let nodo: HTMLElement | null = el('PERIODO');
    while (nodo && !nodo.contains(el('VISTA'))) nodo = nodo.parentElement;
    expect(nodo).toBeTruthy();
    expect(nodo!.contains(ht)).toBe(false);
    expect(nodo!.contains(el('AZIONI'))).toBe(false);
  });

  it('parti opzionali: funziona senza periodo/vista, senza azioni o col solo titolo', () => {
    schermo.larga = false;
    schermo.telefono = true;
    monta({ periodo: undefined, vista: undefined });
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.getByText('AZIONI')).toBeTruthy();
    expect(screen.queryByText('PERIODO')).toBeNull();
    expect(screen.queryByText('VISTA')).toBeNull();

    cleanup();
    monta({ azioni: undefined });
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.queryByText('AZIONI')).toBeNull();

    cleanup();
    render(BarraPagina, { titolo: 'Incassi' });
    expect(screen.getByRole('heading', { level: 1, name: 'Incassi' })).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
