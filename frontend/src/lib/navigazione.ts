/**
 * Piccoli aiuti di navigazione di `App.svelte`: dove va il fuoco al cambio di pagina e come si porta in vista la voce attiva
 * della barra laterale. Le funzioni che toccano il DOM prendono i nodi come argomenti, così si provano senza `App`.
 */

/**
 * Di quanto scorrere un contenitore perché un elemento si veda (come `scrollIntoView({ block: 'nearest' })`, ma solo in
 * verticale: la barra laterale scorre di lato con un `transform`, e `scrollIntoView` la sposterebbe a mano a mano).
 * Positivo = scorrere in giù. Un elemento più alto della vista si allinea in alto.
 */
export function scorrimentoPerVedere(el: { top: number; bottom: number }, vista: { top: number; bottom: number }): number {
  if (el.top >= vista.top && el.bottom <= vista.bottom) return 0;
  if (el.top < vista.top || el.bottom - el.top > vista.bottom - vista.top) return el.top - vista.top;
  return el.bottom - vista.bottom;
}

/**
 * Porta in vista `el` dentro `contenitore` (solo in verticale). `riservaAlto` è lo spazio in cima occupato da qualcosa che
 * resta fermo (l'intestazione di gruppo `sticky`): la voce non deve finirci sotto.
 */
export function portaInVista(el: HTMLElement, contenitore: HTMLElement, riservaAlto = 0) {
  const vista = contenitore.getBoundingClientRect();
  const d = scorrimentoPerVedere(el.getBoundingClientRect(), { top: vista.top + riservaAlto, bottom: vista.bottom });
  if (d) contenitore.scrollTop += d;
}

/**
 * Il titolo può prendere il fuoco solo se nessuno l'ha messo altrove di proposito: sul `body` (il link toccato è sparito con
 * la pagina), su un link o un pulsante di navigazione (il link di partenza, il pulsante «Altro») o sul contenuto stesso.
 * Non se sta dentro una finestra aperta (`role="dialog"`, `aria-modal`) o su un campo, un pulsante della pagina…
 */
export function puoPrendereIlFuoco(el: Element | null): boolean {
  if (!el || el === document.body) return true;
  if (el.closest('[role="dialog"], [aria-modal="true"]')) return false;
  return el.matches('a[href]') || !!el.closest('nav') || el.id === 'contenuto';
}

/**
 * Al cambio di pagina il fuoco va al titolo (h1) della pagina nuova, che si annuncia: chi usa la tastiera o lo screen
 * reader non resta sul link della pagina di prima. Il titolo prende `tabindex="-1"` (si fuoca, non entra nel giro del Tab).
 * La pagina può disegnare il titolo dopo un attimo: si riprova un po' di volte. Restituisce la funzione che ferma i tentativi.
 */
export function fuocoAlTitolo(radice: ParentNode, { prove = 20, ogni = 50 }: { prove?: number; ogni?: number } = {}): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fatte = 0;
  const prova = () => {
    const h1 = radice.querySelector<HTMLElement>('h1');
    if (h1) {
      if (!puoPrendereIlFuoco(document.activeElement)) return;
      if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
      h1.focus({ preventScroll: true });
      return;
    }
    if (++fatte < prove) timer = setTimeout(prova, ogni);
  };
  prova();
  return () => clearTimeout(timer);
}

const NOMI_RUOLI: Record<string, string> = { ADMIN: 'Admin', COORDINATORE: 'Coordinatore', SEGRETERIA: 'Segreteria', STAFF: 'Staff' };

/** I ruoli di un account come si leggono («Staff · Istruttore senior»), senza doppioni; «Nessun ruolo» se non ne ha. */
export function nomiRuoli(ruoli: readonly { ruolo: string; nome?: string }[]): string {
  const nomi = ruoli.map((r) => r.nome ?? NOMI_RUOLI[r.ruolo] ?? r.ruolo.charAt(0) + r.ruolo.slice(1).toLowerCase().replaceAll('_', ' '));
  return [...new Set(nomi)].join(' · ') || 'Nessun ruolo';
}

/** C'è ancora qualcosa da scorrere in fondo a un elenco che scorre? (con un po' di tolleranza per i pixel frazionari) */
export function haAncoraSotto(scrollTop: number, altezza: number, altezzaTotale: number): boolean {
  return altezzaTotale - scrollTop - altezza > 2;
}

/**
 * Azione per un contenitore che scorre in verticale (la barra laterale): dice a `cambia` se sotto c'è ancora altro, così
 * la pagina può mostrare una sfumatura in fondo. Si aggiorna scorrendo e al cambio di misura (finestra, contenuto).
 */
export function segnaScorrimento(nodo: HTMLElement, cambia: (sotto: boolean) => void) {
  const calcola = () => cambia(haAncoraSotto(nodo.scrollTop, nodo.clientHeight, nodo.scrollHeight));
  nodo.addEventListener('scroll', calcola, { passive: true });
  const osserva = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(calcola);
  osserva?.observe(nodo);
  for (const figlio of Array.from(nodo.children)) osserva?.observe(figlio);
  calcola();
  return {
    destroy() {
      nodo.removeEventListener('scroll', calcola);
      osserva?.disconnect();
    },
  };
}

/** Quanto manca a destra e a sinistra in un contenitore che scorre di lato: `dx` = c'è altro a destra, `sx` = è già scorso. */
export function scorrimentoLato(scrollLeft: number, larghezza: number, larghezzaTotale: number): { sx: boolean; dx: boolean } {
  return { sx: scrollLeft > 2, dx: larghezzaTotale - scrollLeft - larghezza > 2 };
}

/**
 * Azione per una tabella larga dentro un contenitore che scorre di lato: mette sul contenitore padre gli attributi
 * `data-dx` (c'è altro a destra: sfumatura) e `data-sx` (è già scorsa: filo accanto alla colonna ferma).
 */
export function segnaScorrimentoLato(nodo: HTMLElement) {
  const calcola = () => {
    const { sx, dx } = scorrimentoLato(nodo.scrollLeft, nodo.clientWidth, nodo.scrollWidth);
    nodo.parentElement?.toggleAttribute('data-sx', sx);
    nodo.parentElement?.toggleAttribute('data-dx', dx);
  };
  nodo.addEventListener('scroll', calcola, { passive: true });
  const osserva = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(calcola);
  osserva?.observe(nodo);
  for (const figlio of Array.from(nodo.children)) osserva?.observe(figlio);
  calcola();
  return {
    destroy() {
      nodo.removeEventListener('scroll', calcola);
      osserva?.disconnect();
    },
  };
}
