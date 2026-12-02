/**
 * Logica di «Ore e compensi» (ADR 0022): i testi con il segno, la scelta del gruppo e i riquadri del riepilogo dello staff.
 * Le usano `routes/Ore.svelte`, `components/ore/MieOre.svelte` e `components/ore/OreStaff.svelte`.
 */

import type { GruppoRiepilogo, Riepilogo } from './api';
import { formatOre, MESI } from './date';
import { euro, numero } from './numeri';
import { quanti } from './plurali';

/** Il segno meno vero (U+2212), come in tutta l'app: «−17,25 h», non «-17,25 h». */
const MENO = '−';

/** Quante persone dello staff si vedono prima di «Mostra tutto». */
export const PERSONE_VISIBILI = 30;
/** Quanti turni delle mie ore si vedono prima di «Mostra tutto». */
export const TURNI_VISIBILI = 10;

/** Arrotonda all'intero con la stessa regola per i positivi e per i negativi (−2,5 → −3 come +2,5 → +3). */
const interoSimmetrico = (n: number) => Math.sign(n) * Math.round(Math.abs(n));

/** Una differenza di ore col segno: «+2,5 h», «−17,25 h», «0 h». */
export function oreConSegno(d: number): string {
  const arrotondata = (Math.sign(d) * Math.round(Math.abs(d) * 100)) / 100;
  if (arrotondata === 0) return '0 h';
  return `${arrotondata > 0 ? '+' : MENO}${formatOre(Math.abs(arrotondata))} h`;
}

/** Una variazione in percentuale col segno: «+24%», «−24%», «0%». */
export function percentualeConSegno(p: number): string {
  const n = interoSimmetrico(p);
  return n === 0 ? '0%' : `${n > 0 ? '+' : MENO}${numero(Math.abs(n))}%`;
}

/** Di quanto è cambiato `attuale` rispetto a `prima`, in percentuale; `null` se prima non c'era niente da confrontare. */
export function variazionePercentuale(attuale: number, prima: number | null | undefined): number | null {
  if (prima == null || prima <= 0) return null;
  return ((attuale - prima) / prima) * 100;
}

/** Il valore della tendina quando si vedono tutti i gruppi. */
export const TUTTI_I_GRUPPI = '';

export interface OpzioneGruppo {
  /** `''` = «Tutti i gruppi» */
  id: string;
  nome: string;
}

/**
 * Le voci della tendina dei gruppi: «Tutti i gruppi» per prima, poi i gruppi nell'ordine dato. In una tendina il tag non
 * c'è: la mansione eliminata porta «(eliminata)» nel nome.
 */
export function opzioniGruppi(gruppi: readonly GruppoRiepilogo[]): OpzioneGruppo[] {
  return [
    { id: TUTTI_I_GRUPPI, nome: 'Tutti i gruppi' },
    ...gruppi.map((g) => ({ id: g.id, nome: g.eliminato ? `${g.nome} (eliminata)` : g.nome })),
  ];
}

export interface RiquadroStaff {
  etichetta: string;
  valore: string;
  nota: string;
  /** Il riquadro scuro del totale da guardare per primo */
  hero?: boolean;
  /** Ambra: solo se il numero è sopra zero */
  warn?: boolean;
}

/**
 * I quattro riquadri del riepilogo dello staff. `r` è ciò che si guarda (il gruppo, o tutto), `tutti` il totale di tutti i
 * gruppi visibili, `prima` il mese prima. Le note stanno su una riga anche a 320 px, dentro un riquadro da due colonne.
 */
export function riquadriStaff(
  { r, tutti, prima, gruppo, piuGruppi }: { r: Riepilogo; tutti: Riepilogo; prima: Riepilogo | null; gruppo: string | null; piuGruppi: boolean },
): RiquadroStaff[] {
  const senzaTariffa = r.righe.filter((x) => x.tariffaMancante).length;
  const variazione = !gruppo && prima ? variazionePercentuale(tutti.totaleCompenso, prima.totaleCompenso) : null;
  const turni = r.righe.reduce((s, x) => s + x.turni, 0);
  const quotaOre = tutti.totaleOre ? Math.round((r.totaleOre / tutti.totaleOre) * 100) : 0;
  return [
    {
      etichetta: 'Ore', valore: `${formatOre(r.totaleOre)} h`, hero: true,
      nota: gruppo ? `${quotaOre}% di tutte le ore` : piuGruppi ? quanti(tutti.gruppi.length, 'gruppo', 'gruppi') : quanti(turni, 'turno', 'turni'),
    },
    { etichetta: 'Compensi', valore: euro(r.totaleCompenso), nota: variazione != null ? `${percentualeConSegno(variazione)} su ${MESI[Number(prima!.mese.slice(5, 7)) - 1]}` : 'nel mese' },
    { etichetta: 'Persone', valore: numero(r.righe.length), nota: senzaTariffa ? `${numero(senzaTariffa)} senza tariffa` : 'tutte con la tariffa', warn: senzaTariffa > 0 },
    { etichetta: 'Turni scoperti', valore: numero(r.turniScoperti), nota: r.turniScoperti ? 'da assegnare' : 'nessuno', warn: r.turniScoperti > 0 },
  ];
}
