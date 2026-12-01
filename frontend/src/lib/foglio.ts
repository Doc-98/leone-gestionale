import { untrack } from 'svelte';

/** Lo stato condiviso tra un `Foglio` e i `ModuloFoglio` che contiene (contesto di Svelte). */
export const CHIAVE_FOGLIO = Symbol('foglio');
/** `lavori` conta quanti moduli stanno salvando (due nello stesso foglio non si pestano i piedi); `occupato` = almeno uno. */
export interface StatoFoglio { occupato: boolean; lavori: number }
export const statoFoglioIniziale = (): StatoFoglio => ({ occupato: false, lavori: 0 });

/** Un modulo dice al foglio che lavora o ha finito: ogni modulo conta una volta sola, comunque chiami `imposta`. */
export function lavoroFoglio(stato: StatoFoglio | undefined) {
  let mio = false;
  return {
    imposta(lavora: boolean) {
      if (!stato || lavora === mio) return;
      mio = lavora;
      untrack(() => {
        stato.lavori = Math.max(0, stato.lavori + (lavora ? 1 : -1));
        stato.occupato = stato.lavori > 0;
      });
    },
  };
}
