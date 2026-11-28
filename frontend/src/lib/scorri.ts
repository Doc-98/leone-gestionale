import { tick } from 'svelte';

/**
 * Un modulo che si apre lontano dal pulsante che l'ha aperto (dal riassunto della scheda: «Nuovo abbonamento…»,
 * «Registra un pagamento…», «Ricarica i crediti…») deve venire in vista: la pagina scorre fin lì e il fuoco va al primo
 * campo. Soluzione provvisoria finché i moduli non si apriranno nei fogli. Un modulo già ben in vista non muove niente.
 * Si tiene conto della barra in basso fissa (telefono e tablet) e della testata che resta in alto, e si scorre dopo che
 * la pagina è stata disegnata (le card si aprono e si riempiono dopo un attimo).
 */

/** Quanto del modulo deve restare in vista, sotto il suo bordo alto: il titolo e il primo campo. */
const MINIMO_VISIBILE = 160;
/** Il respiro tra il bordo dell'area libera e il modulo. */
const RESPIRO = 12;

/**
 * Di quanti pixel scorrere (positivo = verso il basso, 0 = niente). `top` è il bordo alto del modulo rispetto alla
 * finestra; l'area libera sta tra `areaAlto` (sotto la testata) e `areaBasso` (sopra la barra in basso).
 */
export function scostamento(top: number, areaAlto: number, areaBasso: number): number {
  const fuori = top < areaAlto || top > areaBasso - MINIMO_VISIBILE;
  return fuori ? Math.round(top - areaAlto - RESPIRO) : 0;
}

/** Quanto della finestra è coperto dalla barra in basso e dalla testata fissa, se ci sono e si vedono. */
export function ingombri(): { alto: number; basso: number } {
  let alto = 0;
  let basso = 0;
  const barra = document.querySelector('nav.basso');
  if (barra) {
    const r = barra.getBoundingClientRect();
    if (r.height > 0) basso = Math.max(0, window.innerHeight - r.top);
  }
  const testata = document.querySelector('.testa-cerca');
  if (testata) {
    const r = testata.getBoundingClientRect();
    if (r.height > 0 && r.bottom > 0) alto = r.bottom;
  }
  return { alto, basso };
}

/** Porta `nodo` in vista, se serve. Vero se ha scorso. */
export function portaInVista(nodo: HTMLElement, morbido = true): boolean {
  const { alto, basso } = ingombri();
  const d = scostamento(nodo.getBoundingClientRect().top, alto, window.innerHeight - basso);
  if (d === 0 || typeof window.scrollBy !== 'function') return false;
  const riduci = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollBy({ top: d, behavior: morbido && !riduci ? 'smooth' : 'auto' });
  return true;
}

/** Il primo campo da scrivere o scegliere: anche un segmentato (la voce scelta) o un interruttore, mai la casella. */
const PRIMO_CAMPO = [
  'input:not([type="hidden"]):not([type="checkbox"]):not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '.seg button[aria-pressed="true"]:not([disabled])',
  '[role="switch"]:not([disabled])',
].join(', ');

/** Azione Svelte: `<form use:scorriQui>`. Al comparire mette il fuoco sul primo campo e porta il modulo in vista. */
export function scorriQui(nodo: HTMLElement) {
  // senza `preventScroll` il fuoco farebbe saltare la pagina a metà dello scorrimento morbido
  nodo.querySelector<HTMLElement>(PRIMO_CAMPO)?.focus({ preventScroll: true });
  portaInVista(nodo);
  let fermo = false;
  let ripasso: ReturnType<typeof setTimeout> | undefined;
  // dopo il disegno (le card che si aprono e si riempiono spostano il modulo): un secondo controllo, solo se serve ancora
  tick().then(() => {
    if (fermo) return;
    requestAnimationFrame(() => {
      if (fermo) return;
      portaInVista(nodo);
      ripasso = setTimeout(() => !fermo && portaInVista(nodo), 350);
    });
  });
  return {
    destroy() {
      fermo = true;
      clearTimeout(ripasso);
    },
  };
}
