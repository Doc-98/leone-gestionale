/** Disposizione dell'interfaccia: «desktop» sopra i 1024 px (menu laterale, griglie ampie), altrimenti «mobile». */
const QUERY = '(min-width: 1024px)';
/** Telefono: sotto i 640 px (il tablet sta in mezzo). */
const QUERY_TELEFONO = '(max-width: 639px)';
/** Telefono stretto: sotto i 480 px (testi più corti dove il campo non ha posto). */
const QUERY_STRETTO = '(max-width: 479px)';

class Schermo {
  larga = $state(typeof window !== 'undefined' && window.matchMedia?.(QUERY).matches === true);
  telefono = $state(typeof window !== 'undefined' && window.matchMedia?.(QUERY_TELEFONO).matches === true);
  stretta = $state(typeof window !== 'undefined' && window.matchMedia?.(QUERY_STRETTO).matches === true);

  constructor() {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    window.matchMedia(QUERY).addEventListener('change', (e) => (this.larga = e.matches));
    window.matchMedia(QUERY_TELEFONO).addEventListener('change', (e) => (this.telefono = e.matches));
    window.matchMedia(QUERY_STRETTO).addEventListener('change', (e) => (this.stretta = e.matches));
  }
}

export const schermo = new Schermo();
