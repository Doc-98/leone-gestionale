/**
 * La densità delle tabelle e degli elenchi: comoda (predefinita) o compatta (più righe a schermo).
 * Come il tema, è una scelta di chi usa questo dispositivo: resta in `localStorage`, si applica subito
 * tramite `data-densita` su `<html>` (prima del primo disegno in `index.html`) e non passa da «Salva».
 */
export type SceltaDensita = 'comoda' | 'compatta';

export const CHIAVE_DENSITA = 'leone:densita';

function leggi(): SceltaDensita {
  try {
    return localStorage.getItem(CHIAVE_DENSITA) === 'compatta' ? 'compatta' : 'comoda';
  } catch {
    return 'comoda';
  }
}

class Densita {
  scelta = $state<SceltaDensita>(leggi());

  constructor() {
    if (typeof window === 'undefined') return;
    this.applica();
  }

  imposta(s: SceltaDensita) {
    this.scelta = s;
    try {
      if (s === 'comoda') localStorage.removeItem(CHIAVE_DENSITA);
      else localStorage.setItem(CHIAVE_DENSITA, s);
    } catch {
      /* niente memoria: vale fino alla chiusura */
    }
    this.applica();
  }

  /** Rilegge la scelta dal browser (cambiata in un'altra scheda) e la applica. */
  ricarica() {
    this.scelta = leggi();
    this.applica();
  }

  private applica() {
    if (typeof document === 'undefined') return;
    if (this.scelta === 'compatta') document.documentElement.dataset.densita = 'compatta';
    else delete document.documentElement.dataset.densita;
  }
}

export const densita = new Densita();
