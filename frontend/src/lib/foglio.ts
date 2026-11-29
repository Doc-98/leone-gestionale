/** Lo stato condiviso tra un `Foglio` e il `ModuloFoglio` che contiene (contesto di Svelte). */
export const CHIAVE_FOGLIO = Symbol('foglio');
export interface StatoFoglio { occupato: boolean }
