import type { BambinoLivelli, EsitoLivello, TurnoLivelli } from './api';
import { eta } from './attesa';
import { turnoSettimanale } from './date';

/** «mar 17:00» */
export function quandoBreve(t: Pick<TurnoLivelli, 'giornoSettimana' | 'inizio'>): string {
  return turnoSettimanale(t.giornoSettimana, t.inizio);
}

/** Quanti esiti mancano in un turno, la percentuale fatta e la scritta per la scheda del turno. */
export function statoTurno(t: Pick<TurnoLivelli, 'iscritti' | 'passano' | 'continuano'>): { fatti: number; completo: boolean; perc: number; testo: string } {
  const fatti = t.passano + t.continuano;
  const completo = t.iscritti > 0 && fatti >= t.iscritti;
  const perc = t.iscritti ? Math.round((fatti / t.iscritti) * 100) : 0;
  const testo = t.iscritti === 0 ? 'nessun iscritto' : completo ? 'completo' : fatti ? `${fatti}/${t.iscritti} esiti` : 'da fare';
  return { fatti, completo, perc, testo };
}

/** I conteggi del turno aperto: passano, continuano, senza esito. */
export function conteggi(bambini: BambinoLivelli[]): { passano: number; continuano: number; mancano: number } {
  const passano = bambini.filter((b) => b.esito === 'PASSA').length;
  const continuano = bambini.filter((b) => b.esito === 'CONTINUA').length;
  return { passano, continuano, mancano: bambini.length - passano - continuano };
}

/** «Tutti passano»: a chi non ha ancora un esito si dà «passa»; gli esiti già dati restano. */
export function tuttiPassano(bambini: BambinoLivelli[]): { personaId: string; esito: 'PASSA' }[] {
  return bambini.filter((b) => !b.esito).map((b) => ({ personaId: b.personaId, esito: 'PASSA' as const }));
}

/** Il prossimo turno da completare dopo quello aperto (nell'ordine dell'elenco, ricominciando dall'inizio). */
export function prossimoDaCompletare(turni: TurnoLivelli[], aperto: string | null): TurnoLivelli | null {
  const i = turni.findIndex((t) => t.lezioneId === aperto);
  const giro = [...turni.slice(i + 1), ...turni.slice(0, Math.max(i, 0))];
  return giro.find((t) => t.lezioneId !== aperto && t.iscritti > 0 && !statoTurno(t).completo) ?? null;
}

/** I corsi distinti dell'elenco, in ordine di nome (per chi vede i turni di tutti). */
export function corsiDi(turni: TurnoLivelli[]): { id: string; nome: string; colore: string | null }[] {
  const visti = new Map<string, { id: string; nome: string; colore: string | null }>();
  for (const t of turni) if (!visti.has(t.corsoId)) visti.set(t.corsoId, { id: t.corsoId, nome: t.corso, colore: t.colore });
  return [...visti.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
}

/**
 * Sottotitolo dinamico sotto il nome del bambino a bordo vasca (Ondata 2):
 * - Passa: «10 anni · Delfino Giallo → Delfino Verde»
 * - Continua: «10 anni · Resta in Delfino Giallo»
 * - Da rivedere: «10 anni · Da rivedere»
 * - Non valutato: «10 anni · Delfino Giallo · senza esito»
 */
export function sottotitoloBambino(
  b: Pick<BambinoLivelli, 'eta' | 'esito'>,
  turno: Pick<TurnoLivelli, 'corso' | 'successivo'>,
  daRivedere: boolean,
  vista: 'fine' | 'anno',
): string {
  const anni = eta(b.eta);
  const prefisso = anni ? `${anni} · ` : '';
  if (vista !== 'fine') return `${prefisso}${turno.corso}`;
  if (b.esito === 'PASSA') return `${prefisso}${turno.corso} → ${turno.successivo}`;
  if (b.esito === 'CONTINUA') return `${prefisso}Resta in ${turno.corso}`;
  if (daRivedere) return `${prefisso}Da rivedere`;
  return `${prefisso}${turno.corso} · senza esito`;
}

// ── Coda offline e marker locali «Da rivedere» per uso su tablet a bordo vasca ──

export interface VoceCodaLivelli {
  lezioneId: string;
  personaId: string;
  esito: EsitoLivello | null;
}

export const CHIAVE_CODA_LIVELLI = 'leone:livelli:coda';
export const CHIAVE_RIVEDERE_LIVELLI = 'leone:livelli:rivedere';

export function leggiCodaLivelli(): VoceCodaLivelli[] {
  try {
    const raw = localStorage.getItem(CHIAVE_CODA_LIVELLI);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function salvaCodaLivelli(coda: VoceCodaLivelli[]) {
  try {
    if (!coda.length) localStorage.removeItem(CHIAVE_CODA_LIVELLI);
    else localStorage.setItem(CHIAVE_CODA_LIVELLI, JSON.stringify(coda));
  } catch {
    /* senza memoria locale */
  }
}

export function accodaEsitoLivello(coda: VoceCodaLivelli[], voce: VoceCodaLivelli): VoceCodaLivelli[] {
  const filtrata = coda.filter((v) => !(v.lezioneId === voce.lezioneId && v.personaId === voce.personaId));
  return [...filtrata, voce];
}

export function leggiDaRivedere(): Record<string, true> {
  try {
    const raw = localStorage.getItem(CHIAVE_RIVEDERE_LIVELLI);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function salvaDaRivedere(mappa: Record<string, true>) {
  try {
    if (!Object.keys(mappa).length) localStorage.removeItem(CHIAVE_RIVEDERE_LIVELLI);
    else localStorage.setItem(CHIAVE_RIVEDERE_LIVELLI, JSON.stringify(mappa));
  } catch {
    /* senza memoria locale */
  }
}

export const chiaveRivedere = (lezioneId: string, personaId: string) => `${lezioneId}:${personaId}`;
