/**
 * Il fuoco nei menu rapidi che si aprono sopra una pagina (design system, «Tastiera»): il piano vasca (`role="menu"`,
 * frecce su e giù) e la scheda del corso (`role="dialog"`, il fuoco resta dentro finché è aperto). Le funzioni pure
 * sono qui, con il loro test; le due azioni Svelte (`menuTastiera`, `intrappola`) le collegano al DOM.
 */

import { voceDopoTasto } from './menu';

const FUOCABILI = 'a[href], button, input, select, textarea, [tabindex]';

/** Vero se `el` sta dentro un `<details>` chiuso (tranne il suo `<summary>`, che resta raggiungibile). */
function inDetailsChiuso(el: HTMLElement): boolean {
  for (let d = el.closest('details:not([open])'); d; d = d.parentElement?.closest('details:not([open])') ?? null) {
    const sommario = [...d.children].find((c) => c.tagName === 'SUMMARY');
    if (!sommario?.contains(el)) return true;
  }
  return false;
}

/**
 * Gli elementi che prendono il fuoco con Tab dentro `nodo`, nell'ordine del documento. Niente spenti (anche per un
 * `<fieldset disabled>`), niente nascosti (`hidden`, `inert`, un `<details>` chiuso, `display: none` o
 * `visibility: hidden` dove il browser sa dirlo con `checkVisibility`). I radio dello stesso gruppo sono una tappa
 * sola: quello scelto o, se nessuno lo è, il primo.
 */
export function fuocabili(nodo: HTMLElement): HTMLElement[] {
  const tutti = [...nodo.querySelectorAll<HTMLElement>(FUOCABILI)].filter(
    (el) =>
      !el.hasAttribute('disabled') &&
      !el.matches(':disabled') &&
      el.getAttribute('tabindex') !== '-1' &&
      !el.closest('[hidden], [inert]') &&
      !inDetailsChiuso(el) &&
      (typeof el.checkVisibility !== 'function' || el.checkVisibility({ visibilityProperty: true })),
  );
  const radio = (el: HTMLElement): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === 'radio' && el.name !== '';
  const gruppo = (r: HTMLInputElement) => `${r.form ? [...document.forms].indexOf(r.form) : -1}|${r.name}`;
  const scelti = new Set(tutti.filter((el): el is HTMLInputElement => radio(el) && el.checked).map(gruppo));
  const visti = new Set<string>();
  return tutti.filter((el) => {
    if (!radio(el)) return true;
    const g = gruppo(el);
    if (visti.has(g) || (scelti.has(g) && !el.checked)) return false;
    visti.add(g);
    return true;
  });
}

/** Dove va il fuoco dopo Tab (o Maiusc+Tab) in un gruppo di `n` elementi: gira, e da fuori entra dal primo (o dall'ultimo). */
export function dopoTab(i: number, n: number, indietro: boolean): number {
  if (n <= 0) return -1;
  if (i < 0) return indietro ? n - 1 : 0;
  return (i + (indietro ? -1 : 1) + n) % n;
}

/**
 * Tab e Maiusc+Tab dentro `nodo`: il fuoco gira fra i suoi elementi e non esce. Se `nodo` è un `role="dialog"`, gli
 * elementi di un altro dialogo annidato non contano (ha il suo giro). Tocca solo l'evento che nasce dentro `nodo` (o sul `body`, quando il fuoco si è perso: il Tab rientra),
 * così un menu o un fumetto messi in `<body>` fuori dal foglio restano liberi. Ritorna `true` se ha spostato il fuoco.
 */
export function giraTab(nodo: HTMLElement, e: KeyboardEvent): boolean {
  if (e.key !== 'Tab' || e.defaultPrevented) return false;
  const bersaglio = e.target instanceof HTMLElement ? e.target : null;
  if (bersaglio && bersaglio !== document.body && nodo.getAttribute('role') === 'dialog' && bersaglio.closest('[role="dialog"]') !== nodo) return false;
  const el = fuocabili(nodo).filter((x) => nodo.getAttribute('role') !== 'dialog' || x.closest('[role="dialog"]') === nodo);
  if (!el.length) return false;
  e.preventDefault();
  el[dopoTab(el.indexOf(document.activeElement as HTMLElement), el.length, e.shiftKey)]?.focus();
  return true;
}

/**
 * Rimette il fuoco a chi l'aveva prima, se c'è ancora nella pagina e se il fuoco non è andato altrove di proposito:
 * lo si rimette solo se è ancora dentro il riquadro (che sta per sparire) o sul `body` (nessuno l'ha preso). Chi ha
 * toccato fuori, o ha aperto un foglio, lo tiene dove l'ha messo. Senza far scorrere la pagina.
 */
function ripristina(prima: Element | null, riquadro: HTMLElement) {
  if (!(prima instanceof HTMLElement) || !prima.isConnected) return;
  const ora = document.activeElement;
  if (!ora || ora === document.body || riquadro.contains(ora)) prima.focus({ preventScroll: true });
}

/**
 * Azione per un menu (`role="menu"`): al disegno il fuoco va alla prima voce; su e giù, Inizio e Fine spostano il fuoco
 * a giro; Esc chiama `chiudi`; Tab chiude (il fuoco torna a chi aveva aperto il menu e Tab prosegue da lì).
 */
export function menuTastiera(nodo: HTMLElement, opzioni: { chiudi: () => void }) {
  const prima = document.activeElement;
  const voci = () => [...nodo.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter((el) => !el.hasAttribute('disabled'));
  voci()[0]?.focus();
  function tasto(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      opzioni.chiudi();
      return;
    }
    if (e.key === 'Tab') {
      opzioni.chiudi();
      return;
    }
    const el = voci();
    const verso = voceDopoTasto(e.key, el.indexOf(document.activeElement as HTMLElement), el.length);
    if (verso < 0) return;
    e.preventDefault();
    el[verso]?.focus();
  }
  nodo.addEventListener('keydown', tasto);
  return {
    destroy() {
      nodo.removeEventListener('keydown', tasto);
      ripristina(prima, nodo);
    },
  };
}

/**
 * Azione per un riquadro che si apre sopra la pagina (`role="dialog"`): al disegno il fuoco va al primo elemento, Tab e
 * Maiusc+Tab girano dentro il riquadro (il fuoco non esce finché è aperto), e alla chiusura torna a chi l'aveva aperto.
 * `iniziale` è un selettore: il primo elemento che lo soddisfa prende il fuoco al posto del primo del riquadro (un campo, non
 * il pulsante «Chiudi»). Esc lo gestisce la pagina.
 */
export function intrappola(nodo: HTMLElement, opzioni: { iniziale?: string } = {}) {
  const prima = document.activeElement;
  const primo = opzioni.iniziale ? nodo.querySelector<HTMLElement>(opzioni.iniziale) : null;
  (primo ?? fuocabili(nodo)[0])?.focus();
  const tasto = (e: KeyboardEvent) => void giraTab(nodo, e);
  nodo.addEventListener('keydown', tasto);
  return {
    destroy() {
      nodo.removeEventListener('keydown', tasto);
      ripristina(prima, nodo);
    },
  };
}
