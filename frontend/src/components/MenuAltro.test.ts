import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VoceMenu } from '../lib/menu';
import { schermo } from '../lib/schermo.svelte';
import MenuAltro from './MenuAltro.svelte';

const VOCI = () => {
  const f = { a: vi.fn(), b: vi.fn(), c: vi.fn(), el: vi.fn() };
  const voci: VoceMenu[] = [
    { testo: "Modifica l'anagrafica", icona: 'matita' as const, onclick: f.a },
    { testo: 'Nuovo certificato…', icona: 'piu' as const, onclick: f.b },
    { testo: 'Scarica la scheda', icona: 'scarica' as const, onclick: f.c },
  ];
  return { f, voci };
};
const conElimina = (testo = 'Elimina il cliente', elimina: 'Elimina?' | 'Rimuovi?' = 'Elimina?') => {
  const { f, voci } = VOCI();
  return { f, voci: [...voci, { testo, icona: 'cestino' as const, onclick: f.el, elimina }] };
};

const pulsante = (nome = 'Altre azioni') => screen.getByRole('button', { name: nome }) as HTMLButtonElement;
const pannello = () => screen.queryByRole('menu');
const voci = () => screen.queryAllByRole('menuitem') as HTMLElement[];
const chiuso = () => waitFor(() => expect(pannello()).toBeNull(), { timeout: 2000 });
const aperto = () => waitFor(() => expect(pannello()).not.toBeNull(), { timeout: 2000 });
const focusSu = (el: HTMLElement) => waitFor(() => expect(el).toHaveFocus(), { timeout: 2000 });

const larga0 = schermo.larga;
afterEach(() => {
  cleanup();
  schermo.larga = larga0;
});

describe.each([
  ['computer', true],
  ['telefono e tablet', false],
])('MenuAltro – %s', (_nome, larga) => {
  beforeEach(() => {
    schermo.larga = larga;
  });

  it('il pulsante dichiara il menu: etichetta (anche personalizzabile), haspopup, expanded e aria-controls solo da aperto', async () => {
    const u = userEvent.setup();
    render(MenuAltro, { voci: VOCI().voci });
    const p = pulsante();
    expect(p).toHaveAttribute('aria-haspopup', 'menu');
    expect(p).toHaveAttribute('aria-expanded', 'false');
    expect(p).not.toHaveAttribute('aria-controls');
    expect(pannello()).toBeNull();

    await u.click(p);
    await aperto();
    expect(p).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    expect(voci().map((v) => v.textContent?.trim())).toEqual(["Modifica l'anagrafica", 'Nuovo certificato…', 'Scarica la scheda']);
    const id = p.getAttribute('aria-controls');
    expect(id).toBeTruthy();
    const bersaglio = document.getElementById(id!);
    expect(bersaglio).not.toBeNull();
    expect(bersaglio === pannello() || bersaglio!.contains(pannello())).toBe(true);

    await u.keyboard('{Escape}');
    await chiuso();
    expect(p).not.toHaveAttribute('aria-controls');

    cleanup();
    render(MenuAltro, { voci: VOCI().voci, etichetta: 'Altre azioni sul cliente' });
    expect(screen.getByRole('button', { name: 'Altre azioni sul cliente' })).toBeInTheDocument();
  });

  it('apertura con clic, Invio e spazio; fuoco iniziale alla prima voce; secondo clic e tocco fuori chiudono', async () => {
    const u = userEvent.setup();
    render(MenuAltro, { voci: VOCI().voci });
    pulsante().focus();
    await u.keyboard('{Enter}');
    await aperto();
    await focusSu(voci()[0]);
    await u.keyboard('{Escape}');
    await chiuso();
    pulsante().focus();
    await u.keyboard(' ');
    await aperto();
    await u.click(pulsante());
    await chiuso();
    await u.click(pulsante());
    await aperto();
    await u.click(document.querySelector('.velo') ?? document.body);
    await chiuso();
    expect(pulsante()).toHaveAttribute('aria-expanded', 'false');
  });

  it('frecce su/giù a giro, Home/End, salta le voci disabilitate; Esc e Tab chiudono', async () => {
    const u = userEvent.setup();
    const { f, voci: vv } = VOCI();
    render(MenuAltro, { voci: vv });
    await u.click(pulsante());
    await aperto();
    const v = voci();
    await focusSu(v[0]);
    await u.keyboard('{ArrowDown}');
    await focusSu(v[1]);
    await u.keyboard('{ArrowDown}');
    await focusSu(v[2]);
    await u.keyboard('{ArrowDown}');
    await focusSu(v[0]);
    await u.keyboard('{ArrowUp}');
    await focusSu(v[2]);
    await u.keyboard('{Home}');
    await focusSu(v[0]);
    await u.keyboard('{End}');
    await focusSu(v[2]);
    await u.keyboard('{Escape}');
    await chiuso();
    expect(pulsante()).toHaveAttribute('aria-expanded', 'false');
    await focusSu(pulsante());

    await u.click(pulsante());
    await aperto();
    await u.keyboard('{Tab}');
    await chiuso();

    cleanup();
    vv[1] = { ...vv[1], disabled: true };
    render(MenuAltro, { voci: vv });
    await u.click(pulsante());
    await aperto();
    const vd = voci();
    await focusSu(vd[0]);
    await u.keyboard('{ArrowDown}');
    await focusSu(vd[2]);
    await u.click(vd[1]);
    expect(f.b).not.toHaveBeenCalled();
  });

  it('scegliere una voce (clic, Invio, spazio): chiude, rimette il focus sul pulsante e poi esegue', async () => {
    const u = userEvent.setup();
    let focusAlLancio: Element | null = null;
    const { f, voci: vv } = VOCI();
    vv[0] = { ...vv[0], onclick: vi.fn(() => { focusAlLancio = document.activeElement; }) };
    render(MenuAltro, { voci: vv });

    await u.click(pulsante());
    await aperto();
    await u.click(voci()[0]);
    await chiuso();
    expect(vv[0].onclick).toHaveBeenCalledTimes(1);
    expect(focusAlLancio).toBe(pulsante());
    await focusSu(pulsante());

    await u.click(pulsante());
    await aperto();
    await u.keyboard('{ArrowDown}{Enter}');
    await chiuso();
    expect(f.b).toHaveBeenCalledTimes(1);

    await u.click(pulsante());
    await aperto();
    await u.keyboard('{End} ');
    await chiuso();
    expect(f.c).toHaveBeenCalledTimes(1);
  });

  it('voce `elimina`: sempre ultima, due tocchi (clic e Invio), «Rimuovi?», Esc disarma', async () => {
    const u = userEvent.setup();
    const { f, voci: vv } = conElimina();
    const [a, b, c, el] = vv;
    render(MenuAltro, { voci: [el, a, b, c] });
    await u.click(pulsante());
    await aperto();
    const nomi = voci().map((v) => v.textContent?.trim());
    expect(nomi.slice(0, 3)).toEqual(["Modifica l'anagrafica", 'Nuovo certificato…', 'Scarica la scheda']);
    expect(nomi[3]).toContain('Elimina il cliente');

    await u.click(voci()[3]);
    await waitFor(() => expect(voci()[3]).toHaveTextContent('Elimina?'), { timeout: 2000 });
    expect(voci()[3]).toHaveAccessibleName(/Elimina\?/);
    expect(voci()[3]).not.toHaveAccessibleName(/Elimina il cliente/);
    expect(f.el).not.toHaveBeenCalled();
    expect(pannello()).not.toBeNull();

    await u.keyboard('{Escape}');
    await chiuso();
    expect(f.el).not.toHaveBeenCalled();

    await u.click(pulsante());
    await aperto();
    expect(voci()[3]).toHaveAccessibleName(/Elimina il cliente/);
    await u.keyboard('{End}{Enter}');
    await waitFor(() => expect(voci()[3]).toHaveTextContent('Elimina?'), { timeout: 2000 });
    expect(f.el).not.toHaveBeenCalled();
    await u.keyboard('{Enter}');
    await chiuso();
    expect(f.el).toHaveBeenCalledTimes(1);

    cleanup();
    const r = conElimina('Rimuovi il tutore', 'Rimuovi?');
    render(MenuAltro, { voci: r.voci });
    await u.click(pulsante());
    await aperto();
    await u.click(voci()[3]);
    await waitFor(() => expect(voci()[3]).toHaveTextContent('Rimuovi?'), { timeout: 2000 });
    expect(r.f.el).not.toHaveBeenCalled();
  });

  it('voce `rossa`: ultima tra le normali (prima di `elimina`), ordine stabile tra più rosse, un solo tocco/Invio esegue', async () => {
    const u = userEvent.setup();
    const { f, voci: vv } = conElimina();
    const banna = vi.fn();
    const rossa: VoceMenu = { testo: 'Banna la persona…', icona: 'divieto', onclick: banna, rossa: true };
    const [a, b, c, el] = vv;
    render(MenuAltro, { voci: [rossa, el, a, b, c] });
    await u.click(pulsante());
    await aperto();
    const nomi = voci().map((v) => v.textContent ?? '');
    expect(nomi[3]).toContain('Banna la persona');
    expect(nomi[4]).toContain('Elimina il cliente');
    await u.click(voci()[3]);
    await chiuso();
    expect(banna).toHaveBeenCalledTimes(1);
    expect(f.el).not.toHaveBeenCalled();

    cleanup();
    const banna2 = vi.fn();
    const r = (testo: string, onclick = vi.fn()): VoceMenu => ({ testo, icona: 'divieto', onclick, rossa: true });
    render(MenuAltro, { voci: [r('R1'), { testo: 'N1', icona: 'piu', onclick: vi.fn() }, r('R2', banna2), { testo: 'N2', icona: 'piu', onclick: vi.fn() }] });
    await u.click(pulsante());
    await aperto();
    expect(voci().map((v) => v.textContent?.trim())).toEqual(['N1', 'N2', 'R1', 'R2']);
    await u.keyboard('{End}{Enter}');
    await chiuso();
    expect(banna2).toHaveBeenCalledTimes(1);
  });

  it('`separatore`: linea role="separator" sopra la voce, non è menuitem e le frecce la saltano', async () => {
    const u = userEvent.setup();
    const vv: VoceMenu[] = [
      { testo: 'Prima', icona: 'piu', onclick: vi.fn() },
      { testo: 'Seconda', icona: 'piu', onclick: vi.fn(), separatore: true },
      { testo: 'Terza', icona: 'piu', onclick: vi.fn() },
    ];
    render(MenuAltro, { voci: vv });
    await u.click(pulsante());
    await aperto();
    const sep = screen.getAllByRole('separator');
    expect(sep).toHaveLength(1);
    expect(voci()).toHaveLength(3);
    expect(sep[0].textContent?.trim()).toBe('');
    expect(sep[0].compareDocumentPosition(voci()[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(voci()[0].compareDocumentPosition(sep[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pannello()!.contains(sep[0])).toBe(true);
    await u.keyboard('{ArrowDown}');
    await focusSu(voci()[1]);
    await u.keyboard('{ArrowDown}');
    await focusSu(voci()[2]);
    await u.keyboard('{ArrowUp}');
    await focusSu(voci()[1]);
  });

  it('limiti: 7 voci (anche con separatori) vanno bene; 8 voci o 2 elimina lanciano errore', async () => {
    const u = userEvent.setup();
    const sette = Array.from({ length: 7 }, (_, i) => ({ testo: `Voce ${i + 1}`, icona: 'piu' as const, onclick: vi.fn(), separatore: i === 3 || i === 5 }));
    render(MenuAltro, { voci: sette });
    await u.click(pulsante());
    await aperto();
    expect(voci()).toHaveLength(7);
    cleanup();

    const muto = vi.spyOn(console, 'error').mockImplementation(() => {});
    const otto = Array.from({ length: 8 }, (_, i) => ({ testo: `Voce ${i + 1}`, icona: 'piu' as const, onclick: vi.fn() }));
    expect(() => render(MenuAltro, { voci: otto })).toThrow(/al massimo 7/);
    const { voci: vv } = conElimina();
    const doppia = [...vv, { testo: 'Rimuovi il tutore', icona: 'cestino' as const, onclick: vi.fn(), elimina: 'Rimuovi?' as const }];
    expect(() => render(MenuAltro, { voci: doppia })).toThrow();
    muto.mockRestore();
  });

  it('smontando il componente da aperto il menu sparisce dal documento', async () => {
    const u = userEvent.setup();
    const { unmount } = render(MenuAltro, { voci: VOCI().voci });
    await u.click(pulsante());
    await aperto();
    unmount();
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull();
      expect(screen.queryAllByRole('menuitem')).toHaveLength(0);
    }, { timeout: 2000 });
  });
});

describe('MenuAltro – telefono e tablet (foglio dal basso)', () => {
  beforeEach(() => {
    schermo.larga = false;
  });

  it('si apre in un foglio dal basso con il titolo dell\'etichetta', async () => {
    const u = userEvent.setup();
    render(MenuAltro, { voci: VOCI().voci, etichetta: 'Altre azioni' });
    await u.click(pulsante());
    expect(screen.getByRole('dialog', { name: 'Altre azioni' })).toHaveClass('dal-basso');
  });

  it('dentro un foglio Tab dal menu porta il fuoco al successivo del foglio, Maiusc+Tab al precedente', async () => {
    const u = userEvent.setup();
    const dialogo = document.createElement('div');
    dialogo.setAttribute('role', 'dialog');
    dialogo.innerHTML = '<button id="prima">Prima</button><span id="qui"></span><button id="dopo">Dopo</button>';
    document.body.appendChild(dialogo);
    render(MenuAltro, { props: { voci: VOCI().voci }, target: dialogo.querySelector('#qui') as HTMLElement });
    await u.click(pulsante());
    await focusSu(voci()[0]);
    await u.keyboard('{Tab}');
    expect(document.getElementById('dopo')).toHaveFocus();
    await u.click(pulsante());
    await focusSu(voci()[0]);
    await u.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.getElementById('prima')).toHaveFocus();
    dialogo.remove();
  });
});

describe('MenuAltro – computer (pannello in <body> fuori dalla card)', () => {
  beforeEach(() => {
    schermo.larga = true;
  });

  it('il pannello sta in <body> senza foglio, fuori da una card con overflow:hidden, e non lascia residui', async () => {
    const u = userEvent.setup();
    const prima = document.body.children.length;
    const card = document.createElement('div');
    card.className = 'card';
    card.style.overflow = 'hidden';
    document.body.appendChild(card);
    const { unmount } = render(MenuAltro, { target: card, props: { voci: VOCI().voci } });
    await u.click(pulsante());
    await aperto();
    expect(screen.queryByRole('dialog')).toBeNull();
    const box = screen.getByRole('menu').closest('.mn-pannello')!;
    expect(box.parentElement).toBe(document.body);
    expect(card.contains(pannello())).toBe(false);
    let n: HTMLElement | null = pannello();
    while (n && n !== document.body) {
      expect(getComputedStyle(n).overflow).not.toBe('hidden');
      n = n.parentElement;
    }
    await u.keyboard('{Escape}');
    await chiuso();
    unmount();
    card.remove();
    cleanup();
    expect(document.body.children.length).toBe(prima);
  });

  it('tocco fuori chiude senza rubare il focus; tocco sul separatore dentro il pannello non chiude', async () => {
    const u = userEvent.setup();
    const vv: VoceMenu[] = [
      { testo: 'Prima', icona: 'piu', onclick: vi.fn() },
      { testo: 'Seconda', icona: 'piu', onclick: vi.fn(), separatore: true },
    ];
    render(MenuAltro, { voci: vv });
    const fuori = document.createElement('button');
    document.body.append(fuori);
    await u.click(pulsante());
    await aperto();
    await u.click(screen.getByRole('separator'));
    expect(pannello()).toBeInTheDocument();
    await u.click(fuori);
    await chiuso();
    expect(fuori).toHaveFocus();
    fuori.remove();
  });
});
