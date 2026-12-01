/**
 * Segnala che un contenitore scorre di lato: mette `data-sx` / `data-dx` sull'elemento che lo avvolge quando c'è altro
 * da vedere a sinistra / a destra, così l'ombra al bordo (CSS) compare solo quando serve e sparisce a fine corsa.
 */
export function segnaScorrimento(nodo: HTMLElement) {
  const fuori = nodo.parentElement;
  const aggiorna = () => {
    if (!fuori) return;
    const resto = nodo.scrollWidth - nodo.clientWidth - nodo.scrollLeft;
    fuori.toggleAttribute('data-sx', nodo.scrollLeft > 1);
    fuori.toggleAttribute('data-dx', resto > 1);
  };
  nodo.addEventListener('scroll', aggiorna, { passive: true });
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(aggiorna);
  ro?.observe(nodo);
  if (nodo.firstElementChild) ro?.observe(nodo.firstElementChild);
  aggiorna();
  return {
    destroy() {
      nodo.removeEventListener('scroll', aggiorna);
      ro?.disconnect();
    },
  };
}
