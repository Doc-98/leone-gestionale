/**
 * Logica pura per il PIN di cambio operatore e il blocco automatico per inattività
 * sui dispositivi registrati (ADR 0040).
 */

export const PIN_MIN_CIFRE = 4;
export const PIN_MAX_CIFRE = 6;

/** Rimuove tutto ciò che non è cifra e taglia alla lunghezza massima del PIN (6 cifre). */
export function filtraCifrePin(valore: string, max = PIN_MAX_CIFRE): string {
  return valore.replace(/\D+/g, '').slice(0, max);
}

/** Vero se il PIN è composto esclusivamente da 4 a 6 cifre numeriche (`^\d{4,6}$`). */
export function pinValido(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export interface OpzioniInattivita {
  /** Intervallo minimo tra due azzeramenti del timer su eventi ravvicinati (ms). */
  throttleMs?: number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
  adesso?: () => number;
}

export interface ControlloInattivita {
  avvia: () => void;
  segnalaAttivita: () => void;
  ferma: () => void;
}

/**
 * Timer di inattività con throttle sugli eventi utente:
 * - Se `minuti <= 0`, non fa nulla (blocco spento).
 * - Dopo `minuti * 60_000` ms senza attività chiama `suBlocco()` una volta sola e si ferma.
 * - `segnalaAttivita()` rinvia la scadenza, al massimo una volta ogni `throttleMs` (default 1000 ms).
 */
export function creaControlloInattivita(
  minuti: number,
  suBlocco: () => void,
  opzioni: OpzioniInattivita = {},
): ControlloInattivita {
  const attivo = Number.isFinite(minuti) && minuti > 0;
  const durataMs = Math.round(minuti * 60_000);
  const throttleMs = opzioni.throttleMs ?? 1_000;
  const setTimer = opzioni.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opzioni.clearTimer ?? ((id) => clearTimeout(id));
  const adesso = opzioni.adesso ?? (() => Date.now());

  let timer: ReturnType<typeof setTimeout> | null = null;
  let avviato = false;
  let ultimoReset = -Infinity;

  function programma() {
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      avviato = false;
      suBlocco();
    }, durataMs);
  }

  return {
    avvia() {
      if (!attivo) return;
      avviato = true;
      ultimoReset = adesso();
      programma();
    },
    segnalaAttivita() {
      if (!attivo || !avviato) return;
      const ora = adesso();
      if (ora - ultimoReset < throttleMs) return;
      ultimoReset = ora;
      programma();
    },
    ferma() {
      avviato = false;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
    },
  };
}
