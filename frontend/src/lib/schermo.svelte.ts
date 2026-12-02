/** Disposizione dell'interfaccia: «desktop» sopra i 1024 px (menu laterale, griglie ampie), altrimenti «mobile». */
const QUERY = '(min-width: 1024px)';
/** Tablet e computer: da 768 px (la pianificazione usa la griglia; sotto resta la lista del giorno). */
const QUERY_MEDIA = '(min-width: 768px)';
/** Telefono: sotto i 640 px (il tablet sta in mezzo). */
const QUERY_TELEFONO = '(max-width: 639px)';
/** Telefono stretto: sotto i 480 px (testi più corti dove il campo non ha posto). */
const QUERY_STRETTO = '(max-width: 479px)';

class Schermo {
  larga = $state(typeof window !== 'undefined' && window.matchMedia?.(QUERY).matches === true);
  private daMedia = $state(typeof window !== 'undefined' && window.matchMedia?.(QUERY_MEDIA).matches === true);
  /** Da 768 px in su: chi è `larga` è anche `media`. */
  get media() { return this.daMedia || this.larga; }
  set media(v: boolean) { this.daMedia = v; }
  telefono = $state(typeof window !== 'undefined' && window.matchMedia?.(QUERY_TELEFONO).matches === true);
  stretta = $state(typeof window !== 'undefined' && window.matchMedia?.(QUERY_STRETTO).matches === true);

  constructor() {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    window.matchMedia(QUERY).addEventListener('change', (e) => (this.larga = e.matches));
    window.matchMedia(QUERY_MEDIA).addEventListener('change', (e) => (this.daMedia = e.matches));
    window.matchMedia(QUERY_TELEFONO).addEventListener('change', (e) => (this.telefono = e.matches));
    window.matchMedia(QUERY_STRETTO).addEventListener('change', (e) => (this.stretta = e.matches));
  }
}

export const schermo = new Schermo();
