/**
 * Il fuoco nei menu rapidi che si aprono sopra una pagina (design system, «Tastiera»): il piano vasca (`role="menu"`,
 * frecce su e giù) e la scheda del corso (`role="dialog"`, il fuoco resta dentro finché è aperto). Le funzioni pure
 * sono qui, con il loro test; le due azioni Svelte (`menuTastiera`, `intrappola`) le collegano al DOM.
 */

import { voceDopoTasto } from './menu';

const FUOCABILI = 'a[href], button, input, select, textarea, [tabindex]';

/** Gli elementi che prendono il fuoco con Tab dentro `nodo`, nell'ordine del documento (niente spenti, niente nascosti). */
export function fuocabili(nodo: HTMLElement): HTMLElement[] {
  return [...nodo.querySelectorAll<HTMLElement>(FUOCABILI)].filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('tabindex') !== '-1' && !el.closest('[hidden], [inert]'),
  );
}

/** Dove va il fuoco dopo Tab (o Maiusc+Tab) in un gruppo di `n` elementi: gira, e da fuori entra dal primo (o dall'ultimo). */
export function dopoTab(i: number, n: number, indietro: boolean): number {
  if (n <= 0) return -1;
  if (i < 0) return indietro ? n - 1 : 0;
  return (i + (indietro ? -1 : 1) + n) % n;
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
  function tasto(e: KeyboardEvent) {
    if (e.key !== 'Tab') return;
    const el = fuocabili(nodo);
    if (!el.length) return;
    e.preventDefault();
    el[dopoTab(el.indexOf(document.activeElement as HTMLElement), el.length, e.shiftKey)]?.focus();
  }
  nodo.addEventListener('keydown', tasto);
  return {
    destroy() {
      nodo.removeEventListener('keydown', tasto);
      ripristina(prima, nodo);
    },
  };
}
