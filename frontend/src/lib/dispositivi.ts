/**
 * Ciò che dipende da dove gira l'interfaccia: nel browser/PWA o nel programma per Windows (Tauri).
 * Il resto dell'app usa solo queste funzioni (ADR 0006, regola 3): un domani lettore NFC e stampa
 * arriveranno qui, con un'implementazione per Tauri e una per il web (Web NFC, stampa del browser).
 */

interface TauriGlobale {
  core: { invoke: <T>(comando: string, argomenti?: Record<string, unknown>) => Promise<T> };
  event?: { listen: <T>(evento: string, fn: (e: { payload: T }) => void) => Promise<() => void> };
}

function tauri(): TauriGlobale | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { __TAURI__?: TauriGlobale }).__TAURI__;
}

/** Vero dentro il programma per Windows. */
export function nelProgramma(): boolean {
  return !!tauri();
}

export interface InfoProgramma {
  versione: string;
  sistema: string;
}

export async function infoProgramma(): Promise<InfoProgramma | null> {
  const t = tauri();
  if (!t) return null;
  try {
    return await t.core.invoke<InfoProgramma>('informazioni');
  } catch {
    return null;
  }
}

/** Nel programma: torna alla pagina iniziale per scegliere un altro server. */
export async function cambiaServer(): Promise<void> {
  await tauri()?.core.invoke('torna_all_avvio');
}

/** Una versione nuova del programma per Windows (l'interfaccia invece si aggiorna da sola dal server). */
export interface AggiornamentoProgramma {
  versione: string;
  attuale: string;
  note: string | null;
}

/** Nel programma: c'è una versione nuova? `null` se è aggiornato o se non si è nel programma. */
export async function cercaAggiornamento(): Promise<AggiornamentoProgramma | null> {
  const t = tauri();
  if (!t) return null;
  return t.core.invoke<AggiornamentoProgramma | null>('cerca_aggiornamento');
}

/** Nel programma: scarica e installa la versione nuova; il programma si chiude e si riapre. */
export async function installaAggiornamento(): Promise<void> {
  await tauri()?.core.invoke('installa_aggiornamento');
}

export type OrdineByteNfc = 'standard' | 'invertito';

export interface StatoLettoreNfc {
  attivo: boolean;
  lettore: string | null;
  lettori: string[];
  ordineByte: OrdineByteNfc;
  ultimoCodice: string | null;
  errore: string | null;
}

export interface LetturaNfcDesktop {
  codice: string;
  lettore: string;
  istante: string;
}

/** Nel programma: elenco dei lettori NFC PC/SC collegati al PC. Fuori dal programma restituisce lista vuota. */
export async function lettoriNfc(): Promise<string[]> {
  const t = tauri();
  if (!t) return [];
  return t.core.invoke<string[]>('lettori_nfc');
}

/** Nel programma: stato corrente del lettore NFC PC/SC. Fuori dal programma restituisce `null`. */
export async function statoLettoreNfc(): Promise<StatoLettoreNfc | null> {
  const t = tauri();
  if (!t) return null;
  return t.core.invoke<StatoLettoreNfc>('stato_lettore_nfc');
}

/** Nel programma: avvia o riavvia l'ascolto in background sul lettore PC/SC. */
export async function avviaLettoreNfc(lettore?: string | null, ordineByte: OrdineByteNfc = 'standard'): Promise<StatoLettoreNfc | null> {
  const t = tauri();
  if (!t) return null;
  return t.core.invoke<StatoLettoreNfc>('avvia_lettore_nfc', {
    lettore: lettore || null,
    ordineByte,
  });
}

/** Nel programma: ferma l'ascolto in background sul lettore PC/SC. */
export async function fermaLettoreNfc(): Promise<StatoLettoreNfc | null> {
  const t = tauri();
  if (!t) return null;
  return t.core.invoke<StatoLettoreNfc>('ferma_lettore_nfc');
}

/**
 * Nel programma: ascolta gli eventi `nfc-lettura` e `nfc-stato` emessi da Tauri sulla finestra principale.
 * Restituisce una funzione per smettere di ascoltare (no-op fuori dal programma).
 */
export async function ascoltaLettoreNfc(
  suLettura: (lettura: LetturaNfcDesktop) => void,
  suStato?: (stato: StatoLettoreNfc) => void,
): Promise<() => void> {
  const ev = tauri()?.event;
  if (!ev) return () => {};
  const disiscrizioni: (() => void)[] = [];
  disiscrizioni.push(await ev.listen<LetturaNfcDesktop>('nfc-lettura', (e) => suLettura(e.payload)));
  if (suStato) {
    disiscrizioni.push(await ev.listen<StatoLettoreNfc>('nfc-stato', (e) => suStato(e.payload)));
  }
  return () => {
    for (const smetti of disiscrizioni) smetti();
  };
}
