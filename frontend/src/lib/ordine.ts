/**
 * La parte senza stato dell'ordinamento comune (ADR 0034): i tipi, i confronti pronti (testo, numero, data, a più criteri)
 * e la scrittura della preferenza. Lo stato di una tabella e le sue scelte ricordate stanno in `ordine.svelte.ts`.
 */

/** `su` = dal primo all'ultimo del confronto (A→Z, dal più piccolo, dal meno recente); `giu` il contrario. */
export type Verso = 'su' | 'giu';
export type TipoColonna = 'testo' | 'numero' | 'data';

/**
 * Un confronto in ordine crescente, come quello di `Array.sort`. Se ha `vuoto`, le righe vuote vanno sempre in fondo,
 * qualunque sia il verso (un cognome mancante non passa in cima solo perché si ordina dalla Z alla A).
 */
export type Confronto<R> = ((a: R, b: R) => number) & { vuoto?: (r: R) => boolean };

export interface ColonnaOrdine<R> {
  id: string;
  /** Il nome nell'intestazione e nel menu «Ordina per» */
  titolo: string;
  confronta: Confronto<R>;
  /** Il verso del primo tocco su questa colonna (di norma `su`; «Da quanto» parte da `giu`: prima chi aspetta di più) */
  versoIniziale?: Verso;
  /** Come si dice il verso a parole nel menu (default `testo`) */
  tipo?: TipoColonna;
  /** Le parole del verso, se non sono quelle del `tipo` («dal più lungo», «dal più recente») */
  versi?: Record<Verso, string>;
}

/** Il verso a parole, per tipo di colonna. */
export const VERSI: Record<TipoColonna, Record<Verso, string>> = {
  testo: { su: 'dalla A alla Z', giu: 'dalla Z alla A' },
  numero: { su: 'dal più piccolo', giu: 'dal più grande' },
  data: { su: 'dal meno recente', giu: 'dal più recente' },
};

// ── confronti pronti: vuoti (null, undefined, testo vuoto, NaN) in fondo ─────────────────────────────────────────────

/** Testo, come lo ordina un italiano (`localeCompare` 'it', senza badare alle maiuscole e agli accenti). */
export function perTesto<R>(valore: (r: R) => string | null | undefined): Confronto<R> {
  const c: Confronto<R> = (a, b) => (valore(a) ?? '').localeCompare(valore(b) ?? '', 'it', { sensitivity: 'base', numeric: true });
  c.vuoto = (r) => !(valore(r) ?? '').trim();
  return c;
}

/** Numero (importi, giorni…). */
export function perNumero<R>(valore: (r: R) => number | null | undefined): Confronto<R> {
  const c: Confronto<R> = (a, b) => (valore(a) as number) - (valore(b) as number);
  c.vuoto = (r) => {
    const v = valore(r);
    return v == null || Number.isNaN(v);
  };
  return c;
}

/** Data o istante ISO (`2026-11-05`, `2026-11-05T17:04:00`): si confrontano come testo, che per l'ISO è l'ordine del tempo. */
export function perData<R>(valore: (r: R) => string | null | undefined): Confronto<R> {
  const c: Confronto<R> = (a, b) => {
    const x = valore(a) ?? '';
    const y = valore(b) ?? '';
    return x < y ? -1 : x > y ? 1 : 0;
  };
  c.vuoto = (r) => !valore(r);
  return c;
}

/** Più confronti uno dopo l'altro: a parità del primo decide il secondo (il cognome, poi il nome). */
export function poi<R>(...confronti: Confronto<R>[]): Confronto<R> {
  const c: Confronto<R> = (a, b) => {
    for (const f of confronti) {
      const n = f(a, b);
      if (n) return n;
    }
    return 0;
  };
  const primo = confronti[0];
  if (primo?.vuoto) c.vuoto = primo.vuoto;
  return c;
}


export interface StatoOrdine {
  colonna: string;
  verso: Verso;
}

const VERSI_AMMESSI: readonly string[] = ['su', 'giu'];

/** «cognome:giu» → `{ colonna: 'cognome', verso: 'giu' }`; vuoto o malformato → `null`. */
export function leggiStato(testo: string): StatoOrdine | null {
  const i = testo.lastIndexOf(':');
  if (i <= 0) return null;
  const verso = testo.slice(i + 1);
  return VERSI_AMMESSI.includes(verso) ? { colonna: testo.slice(0, i), verso: verso as Verso } : null;
}

export const scriviStato = (s: StatoOrdine): string => `${s.colonna}:${s.verso}`;

/** Una preferenza di prima, con un'altra chiave e un altro formato: si legge una volta, si traduce e si toglie. */
export interface VecchiaPreferenza {
  chiave: string;
  /** Dal valore di prima alla scelta di adesso (`null` se non si capisce: vale il predefinito) */
  traduci: (vecchio: string) => StatoOrdine | null;
}
