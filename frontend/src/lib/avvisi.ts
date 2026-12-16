/**
 * La logica pura della campanella degli avvisi dello staff (ADR 0039, brief «Notifiche fase 1» §6): cifre, etichette,
 * indirizzi, orari, unione dei fumetti. Niente Svelte né `fetch`: lo stato vivo sta in `avvisi.svelte.ts`.
 */
import type { AvvisoStaff, CollegamentoAvviso, RiepilogoAvvisi, VoceDaFare } from './api';
import { numero } from './numeri';
import { quanti } from './plurali';

export type { AvvisoStaff, CategoriaAvviso, CollegamentoAvviso, RiepilogoAvvisi, VoceDaFare } from './api';
/** I tipi di avviso dello staff (nel resto di `api.ts` «TipoAvviso» è già l'avviso della lista d'attesa). */
export type { TipoAvvisoStaff as TipoAvviso } from './api';
export interface NumerinoSezione { n: number; testo: string; avviso?: boolean }

/** La cifra sulla campanella: niente se non c'è nulla da leggere, «99+» oltre 99. */
export function cifraCampanella(n: number): string | null {
  if (n <= 0) return null;
  return n > 99 ? '99+' : String(n);
}

/** Il nome della campanella per lo screen reader: «Avvisi, 4 da leggere, 1 urgente». */
export function etichettaCampanella(daLeggere: number, urgenti: number): string {
  if (daLeggere <= 0) return 'Avvisi, nessuno da leggere';
  const urg = urgenti > 0 ? `, ${numero(urgenti)} ${urgenti === 1 ? 'urgente' : 'urgenti'}` : '';
  return `Avvisi, ${numero(daLeggere)} da leggere${urg}`;
}

/** L'intestazione della sezione: «Da leggere» o «Da leggere · 4». */
export function titoloDaLeggere(n: number): string {
  return n > 0 ? `Da leggere · ${n}` : 'Da leggere';
}

const SEZIONI_AVVISO = new Set(['approva', 'richieste', 'pianifica', 'clienti', 'incassi', 'tornello']);
/** Le sezioni dove `rif` apre una cosa precisa; le altre aprono solo la pagina. */
const CON_RIF = new Set(['approva', 'pianifica', 'clienti']);

/** Dove porta un avviso (`#/…`); `null` se non porta da nessuna parte. */
export function indirizzoAvviso(c: CollegamentoAvviso | null): string | null {
  if (!c || !SEZIONI_AVVISO.has(c.sezione)) return null;
  return CON_RIF.has(c.sezione) && c.rif ? `#/${c.sezione}/${c.rif}` : `#/${c.sezione}`;
}

const GIORNO = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
const FORMATO = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function aRoma(d: Date) {
  const p: Record<string, string> = {};
  for (const x of FORMATO.formatToParts(d)) p[x.type] = x.value;
  const giorno = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day))).getUTCDay();
  return { anno: p.year, mese: p.month, giorno: p.day, ora: `${p.hour}:${p.minute}`, sett: GIORNO[giorno] };
}

/** Quando è nato un avviso, a Roma: «16:42» oggi, «lun 14/12 · 18:20» negli altri giorni dell'anno, «30/12/2026 · 11:00» in un altro anno. */
export function quandoAvviso(creatoIl: string, ora: Date): string {
  const a = aRoma(new Date(creatoIl));
  const o = aRoma(ora);
  if (a.anno === o.anno && a.mese === o.mese && a.giorno === o.giorno) return a.ora;
  if (a.anno === o.anno) return `${a.sett} ${a.giorno}/${a.mese} · ${a.ora}`;
  return `${a.giorno}/${a.mese}/${a.anno} · ${a.ora}`;
}

/** La terza riga di un avviso: «Piscina · 16:30», senza luogo solo il quando. */
export function rigaTre(a: Pick<AvvisoStaff, 'luogo' | 'creatoIl'>, ora: Date): string {
  const quando = quandoAvviso(a.creatoIl, ora);
  return a.luogo ? `${a.luogo} · ${quando}` : quando;
}

/** Le voci della riga «Da fare» da mostrare: quelle con qualcosa da fare. */
export const vociDaFareVisibili = (voci: VoceDaFare[]): VoceDaFare[] => voci.filter((v) => v.numero > 0);

/** Il numerino di una voce della barra (`approva`, `incassi`, …), dallo stesso conto della riga «Da fare». */
export function numerinoSezione(voci: VoceDaFare[], sezione: string): NumerinoSezione | null {
  const v = voci.find((x) => x.sezione === sezione && x.numero > 0);
  if (!v) return null;
  if (sezione === 'approva') return { n: v.numero, testo: quanti(v.numero, 'richiesta da gestire', 'richieste da gestire') };
  if (sezione === 'incassi') return { n: v.numero, testo: quanti(v.numero, 'avviso della cassa', 'avvisi della cassa'), avviso: true };
  return { n: v.numero, testo: `${v.numero} da fare` };
}

/** Gli urgenti del fumetto: unione senza doppioni (vince il nuovo), dal più recente, al massimo `massimo`. */
export function unisciUrgenti(attuali: AvvisoStaff[], nuovi: AvvisoStaff[], massimo = 6): AvvisoStaff[] {
  const per = new Map<string, AvvisoStaff>();
  for (const a of attuali) per.set(a.id, a);
  for (const a of nuovi) per.set(a.id, a);
  return [...per.values()].sort((x, y) => Date.parse(y.creatoIl) - Date.parse(x.creatoIl)).slice(0, massimo);
}

/** L'elenco senza quell'avviso (sempre un array nuovo). */
export const togliAvviso = (elenco: AvvisoStaff[], id: string): AvvisoStaff[] => elenco.filter((a) => a.id !== id);

/** Millisecondi al prossimo riepilogo: mai a finestra nascosta, 30 s senza risposta, altrimenti tra 15 e 60 s. */
export function attesaProssima(r: Pick<RiepilogoAvvisi, 'aggiornaTraSecondi'> | null, nascosta: boolean): number | null {
  if (nascosta) return null;
  if (!r) return 30000;
  return Math.min(60000, Math.max(15000, r.aggiornaTraSecondi * 1000));
}

/** Segna letto un avviso nell'elenco già caricato: passa in testa ai «già letti». Non tocca l'input. */
export function segnaLettoInLocale(
  dati: { daLeggere: AvvisoStaff[]; giaLetti: AvvisoStaff[] }, id: string, ora: string,
): { daLeggere: AvvisoStaff[]; giaLetti: AvvisoStaff[] } {
  const a = dati.daLeggere.find((x) => x.id === id);
  if (!a || dati.giaLetti.some((x) => x.id === id)) return { daLeggere: [...dati.daLeggere], giaLetti: [...dati.giaLetti] };
  return { daLeggere: togliAvviso(dati.daLeggere, id), giaLetti: [{ ...a, letto: true, lettoIl: ora }, ...dati.giaLetti] };
}
