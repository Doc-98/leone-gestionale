import { codiceValido, normalizzaCodice } from './nfc';

/** Ordine dei byte dell'UID restituito dal lettore PC/SC (ADR 0037). */
export type OrdineByteNfc = 'standard' | 'invertito';

/**
 * Inverte a coppie di byte un codice esadecimale di lunghezza pari («04A1B2C3» → «C3B2A104»).
 * Se il codice non è esadecimale o ha lunghezza dispari, lo restituisce invariato.
 */
export function invertiByteCodice(codice: string): string {
  const pulito = codice.trim().toUpperCase();
  if (pulito.length < 2 || pulito.length % 2 !== 0 || !/^[0-9A-F]+$/.test(pulito)) return pulito;
  let risultato = '';
  for (let i = pulito.length - 2; i >= 0; i -= 2) {
    risultato += pulito.slice(i, i + 2);
  }
  return risultato;
}

export interface EventoTastoMinimo {
  key: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  target?: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
}

export interface OpzioniCatturaTastiera {
  /** Intervallo massimo in ms tra due caratteri consecutivi della raffica del lettore (default 60). */
  maxIntervalloMs?: number;
  /** Lunghezza minima del codice grezzo prima di Invio (default 4). */
  minLunghezza?: number;
  /** Lunghezza massima del codice grezzo (default 32). */
  maxLunghezza?: number;
  /** Pausa di debounce in ms sullo stesso codice (default 2500). */
  pausaMs?: number;
  /** Orologio iniettabile per i test (default `Date.now`). */
  adesso?: () => number;
}

const TASTI_MODIFICATORI = new Set(['Shift', 'CapsLock', 'NumLock', 'ScrollLock']);
const CAMPI_MODIFICABILI = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

function inCampoModificabile(target: EventoTastoMinimo['target']): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toUpperCase();
  return !!tag && CAMPI_MODIFICABILI.has(tag);
}

/**
 * Macchina a stati pura per catturare i lettori USB in emulazione tastiera anche quando il fuoco non è in un campo
 * di testo (ADR 0037). Distingue le raffiche rapide del lettore (caratteri a ≤ 60 ms + Invio) dalla digitazione umana.
 */
export function creaCatturaTastiera(suCodice: (codice: string) => void, opzioni: OpzioniCatturaTastiera = {}) {
  const maxIntervalloMs = opzioni.maxIntervalloMs ?? 60;
  const minLunghezza = opzioni.minLunghezza ?? 4;
  const maxLunghezza = opzioni.maxLunghezza ?? 32;
  const pausaMs = opzioni.pausaMs ?? 2500;
  const adesso = opzioni.adesso ?? Date.now;

  let buffer = '';
  let ultimoTasto = 0;
  let ultimoCodice = '';
  let ultimoEmesso = 0;

  function azzera() {
    buffer = '';
    ultimoTasto = 0;
  }

  /** Elabora un `keydown`; restituisce `true` se ha riconosciuto e inoltrato un codice di braccialetto. */
  function gestisci(e: EventoTastoMinimo): boolean {
    if (e.ctrlKey || e.altKey || e.metaKey) {
      azzera();
      return false;
    }
    if (inCampoModificabile(e.target)) {
      azzera();
      return false;
    }
    if (TASTI_MODIFICATORI.has(e.key)) {
      return false;
    }

    const ora = adesso();
    if (e.key === 'Enter') {
      const grezzo = buffer;
      const delta = ultimoTasto > 0 ? ora - ultimoTasto : Number.POSITIVE_INFINITY;
      azzera();
      if (grezzo.length < minLunghezza || grezzo.length > maxLunghezza || delta > maxIntervalloMs) {
        return false;
      }
      const codice = normalizzaCodice(grezzo);
      if (!codiceValido(codice)) return false;
      if (codice === ultimoCodice && ora - ultimoEmesso < pausaMs) return false;
      ultimoCodice = codice;
      ultimoEmesso = ora;
      suCodice(codice);
      return true;
    }

    if (e.key.length === 1) {
      if (buffer.length === 0 || ora - ultimoTasto <= maxIntervalloMs) {
        if (buffer.length < maxLunghezza) {
          buffer += e.key;
          ultimoTasto = ora;
        } else {
          azzera();
        }
      } else {
        buffer = e.key;
        ultimoTasto = ora;
      }
      return false;
    }

    azzera();
    return false;
  }

  return { gestisci, azzera };
}
