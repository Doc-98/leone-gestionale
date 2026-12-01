import { contiene, type Passo } from './periodo';
import type { OpzioneVista } from './viste';

/**
 * Le letture del piano vasca nella barra di pagina (blocco 7, Piscina): sul computer una tendina con quattro letture, sul
 * telefono il solo Giorno / Settimana. Una lettura è un passo del periodo (giorno o settimana) più il modo in cui si vede.
 */
export type PassoPiano = Extract<Passo, 'giorno' | 'settimana'>;
export type ModoGiorno = 'fasce' | 'orario';
export type ModoSettimana = 'riquadri' | 'corsie';
export type LetturaPiano = 'giorno-fasce' | 'giorno-orario' | 'settimana-riquadri' | 'settimana-corsie';

export const LETTURE: (Omit<OpzioneVista, 'solo'> & { id: LetturaPiano })[] = [
  { id: 'giorno-fasce', nome: 'Giorno a fasce' },
  { id: 'giorno-orario', nome: 'Giorno intero' },
  { id: 'settimana-riquadri', nome: 'Settimana a riquadri' },
  { id: 'settimana-corsie', nome: 'Settimana per corsia' },
];

/** Sul telefono si sceglie solo il passo: il modo è quello ricordato (sul telefono il giorno è sempre a fasce). */
export const PASSI: (Omit<OpzioneVista, 'solo'> & { id: PassoPiano })[] = [
  { id: 'giorno', nome: 'Giorno' },
  { id: 'settimana', nome: 'Settimana' },
];

export const MODI_GIORNO: readonly ModoGiorno[] = ['fasce', 'orario'];
export const MODI_SETTIMANA: readonly ModoSettimana[] = ['riquadri', 'corsie'];
export const PASSI_PIANO: readonly PassoPiano[] = ['giorno', 'settimana'];

/** La lettura che corrisponde a passo e modo. */
export function lettura(passo: PassoPiano, modoGiorno: ModoGiorno, modoSettimana: ModoSettimana): LetturaPiano {
  return passo === 'giorno' ? `giorno-${modoGiorno}` : `settimana-${modoSettimana}`;
}

/** Passo e modo di una lettura scelta nella tendina: del passo che non c'entra si tiene il modo di prima. */
export function daLettura(id: string, prima: { modoGiorno: ModoGiorno; modoSettimana: ModoSettimana }):
  { passo: PassoPiano; modoGiorno: ModoGiorno; modoSettimana: ModoSettimana } {
  switch (id) {
    case 'giorno-orario': return { ...prima, passo: 'giorno', modoGiorno: 'orario' };
    case 'settimana-riquadri': return { ...prima, passo: 'settimana', modoSettimana: 'riquadri' };
    case 'settimana-corsie': return { ...prima, passo: 'settimana', modoSettimana: 'corsie' };
    default: return { ...prima, passo: 'giorno', modoGiorno: 'fasce' };
  }
}

/** La prima volta: i riquadri per la segreteria, le corsie per chi coordina. */
export const modoSettimanaIniziale = (coordina: boolean): ModoSettimana => (coordina ? 'corsie' : 'riquadri');

/**
 * Il giorno da mostrare quando si cambia passo. Dalla settimana al giorno, se la settimana contiene oggi si va a oggi (il
 * periodo della settimana comincia dal lunedì, e «Giorno» non deve portare a lunedì); altrimenti resta il giorno che c'era.
 */
export function giornoDopoPasso(giorno: string, passo: PassoPiano, oggi: string): string {
  return passo === 'giorno' && contiene(giorno, 'settimana', oggi) ? oggi : giorno;
}

/** Sul telefono il giorno si legge solo a fasce (la griglia oraria è per il computer). */
export const modoGiornoEffettivo = (modo: ModoGiorno, larga: boolean): ModoGiorno => (larga ? modo : 'fasce');
export const modoSettimanaEffettivo = (modo: ModoSettimana, larga: boolean): ModoSettimana => (larga ? modo : 'riquadri');

/** La vasca da mostrare nella settimana: quella scelta se esiste ancora, altrimenti la prima, altrimenti «tutte». */
export function vascaEffettiva(scelta: string, vasche: readonly { id: string }[]): string {
  return scelta === 'tutte' || vasche.some((v) => v.id === scelta) ? scelta : (vasche[0]?.id ?? 'tutte');
}

/** «hh:mm» dai minuti dalla mezzanotte. */
export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** La fine proposta di un turno che comincia a `inizio` («hh:mm»): 45 minuti dopo, senza passare la mezzanotte. */
export function finePredefinita(inizio: string, minutiTurno = 45): string {
  const [o, m] = inizio.split(':').map(Number);
  return hhmm(Math.min(o * 60 + m + minutiTurno, 23 * 60 + 59));
}

/** La scelta del menu di una casella libera: un turno di un corso o un evento. */
export type CosaNuovo = 'turno' | 'evento';
