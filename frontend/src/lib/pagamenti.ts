import type { Addebito, StatoAddebito } from './api';
import { numeroDa } from './numeri';

/** Somma in centesimi, per non accumulare errori di arrotondamento. */
export function somma(valori: (number | string | null | undefined)[]): number {
  const n = (v: number | string | null | undefined) => (typeof v === 'string' ? numeroDa(v) ?? 0 : Number(v || 0));
  return valori.reduce<number>((t, v) => t + Math.round(n(v) * 100), 0) / 100;
}

/**
 * Come si divide un importo tra gli addebiti scelti, nell'ordine: il primo per intero, poi il successivo, finché
 * l'importo basta (come fa il server). Restituisce quanto va a ciascuno; quelli a zero restano da pagare.
 */
export function ripartisci(importo: number, addebiti: Pick<Addebito, 'id' | 'residuo'>[]): { id: string; quota: number }[] {
  let resto = Math.round(importo * 100);
  return addebiti.map((a) => {
    const q = Math.max(0, Math.min(resto, Math.round(a.residuo * 100)));
    resto -= q;
    return { id: a.id, quota: q / 100 };
  });
}

/** Prima quelli scaduti o che scadono prima. */
export function inOrdineDiScadenza<T extends Pick<Addebito, 'scadenza'>>(lista: T[]): T[] {
  return [...lista].sort((a, b) => a.scadenza.localeCompare(b.scadenza));
}

/** Lo stato di un addebito con il colore della sua pillola (`.pill`): scaduto è rosso, pagato e credito `cloro`, il resto neutro. */
export const STATI_ADDEBITO: Record<StatoAddebito, { nome: string; tono: '' | 'cloro' | 'ferma' }> = {
  DA_PAGARE: { nome: 'Da pagare', tono: '' },
  SCADUTO: { nome: 'Scaduto', tono: 'ferma' },
  PAGATO: { nome: 'Pagato', tono: 'cloro' },
  ANNULLATO: { nome: 'Annullato', tono: '' },
  CREDITO: { nome: 'Credito', tono: 'cloro' },
};

export const aperto = (a: Pick<Addebito, 'stato'>) => a.stato === 'DA_PAGARE' || a.stato === 'SCADUTO';

/** Come si incassa un metodo, a tre scelte (le due caselle `contanti` e `daIncassare` si escludono). */
export type TipoMetodo = 'subito' | 'cassetto' | 'daIncassare';

export function tipoMetodo(m: { daIncassare: boolean; contanti: boolean }): TipoMetodo {
  return m.daIncassare ? 'daIncassare' : m.contanti ? 'cassetto' : 'subito';
}

/** Le due caselle del backend che corrispondono alla scelta: una sola è vera, o nessuna. */
export function comeIncassa(tipo: TipoMetodo): { daIncassare: boolean; contanti: boolean } {
  return { daIncassare: tipo === 'daIncassare', contanti: tipo === 'cassetto' };
}
