/**
 * Postazioni e mansioni (pagina «Mansioni e tariffe»): funzioni pure per i nomi, i riassunti, il riordino e i messaggi
 * dopo l'eliminazione (ADR 0030).
 */
import type { Permesso } from './api';
import { formatH } from './gestione';
import { numero } from './numeri';

const SEPARATORE = ' · ';

/**
 * Il nome dentro la sua area: la parte dopo il primo « · » («Spogliatoio M · Postazione 1» → «Postazione 1»).
 * Senza « · » il nome resta intero.
 */
export function nomeNellArea(nome: string): string {
  const i = nome.indexOf(SEPARATORE);
  if (i < 0) return nome.trim();
  const resto = nome.slice(i + SEPARATORE.length).trim();
  return resto || nome.trim();
}

/** La riga sotto il nome: le ore da coprire («20 h da coprire», «7,5 h da coprire») e lo spazio, in fila con « · ». */
export function sottoPostazione(p: { oreSettimanali: number | null }, spazio: string): string {
  const parti: string[] = [];
  if (p.oreSettimanali != null && p.oreSettimanali > 0) parti.push(`${formatH(p.oreSettimanali)} da coprire`);
  if (spazio.trim()) parti.push(spazio.trim());
  return parti.join(SEPARATORE);
}

/**
 * Il riordino dentro un'area manda al server TUTTE le postazioni dell'impianto: gli id di `tutte` in ordine di `ordine`,
 * con i posti occupati dalle postazioni di `area` riempiti nel nuovo ordine di `area`; le altre restano dove sono.
 * Lancia un errore se `area` ha id che non stanno in `tutte`, doppi, o se è vuota.
 */
export function ordineConArea(tutte: { id: string; ordine: number }[], area: string[]): string[] {
  const ordinate = tutte.map((t, i) => ({ t, i })).sort((a, b) => a.t.ordine - b.t.ordine || a.i - b.i).map((x) => x.t.id);
  const insieme = new Set(area);
  if (area.length === 0 || insieme.size !== area.length || area.some((id) => !ordinate.includes(id)))
    throw new Error("L'area non corrisponde alle postazioni dell'impianto.");
  let k = 0;
  return ordinate.map((id) => (insieme.has(id) ? area[k++] : id));
}

/**
 * Il messaggio dopo l'eliminazione: ««Postazione 3» eliminata: i suoi 120 turni restano nello storico.» / «…: il suo turno
 * resta nello storico.» / ««X» eliminata.» Con `femminile = false` «eliminato», «i suoi/il suo» restano uguali.
 */
export function testoEliminata(nome: string, turni: number, femminile = true): string {
  const eliminata = femminile ? 'eliminata' : 'eliminato';
  if (turni <= 0) return `«${nome}» ${eliminata}.`;
  if (turni === 1) return `«${nome}» ${eliminata}: il suo turno resta nello storico.`;
  return `«${nome}» ${eliminata}: i suoi ${numero(turni)} turni restano nello storico.`;
}

/**
 * Dopo l'eliminazione di una mansione: ««Istruttori» eliminata con le sue 4 postazioni: i suoi 840 turni restano nello
 * storico.» Senza postazioni è `testoEliminata`.
 */
export function testoMansioneEliminata(nome: string, postazioni: number, turni: number): string {
  if (postazioni <= 0) return testoEliminata(nome, turni);
  const con = postazioni === 1 ? 'la sua postazione' : `le sue ${numero(postazioni)} postazioni`;
  const base = `«${nome}» eliminata con ${con}`;
  if (turni <= 0) return `${base}.`;
  return turni === 1 ? `${base}: il suo turno resta nello storico.` : `${base}: i suoi ${numero(turni)} turni restano nello storico.`;
}

/** Chi apre «Mansioni e tariffe»: con ANAGRAFICHE_STAFF la modifica, con PIANIFICAZIONE la sola lettura. */
export const PERMESSI_MANSIONI: Permesso[] = ['ANAGRAFICHE_STAFF', 'PIANIFICAZIONE'];

/**
 * La riga fra le conseguenze dell'eliminazione di una mansione per chi resterebbe senza gruppi (ADR 0022):
 * «Paola Rossi resterà senza gruppi e non vedrà più le ore dello staff.» / «Paola Rossi e Luca Neri resteranno…» /
 * «A, B e C resteranno…». Nessun nome: stringa vuota.
 */
export function rigaSenzaGruppi(nomi: string[] | null | undefined): string {
  const n = (nomi ?? []).filter(Boolean);
  if (n.length === 0) return '';
  const elenco = n.length === 1 ? n[0] : `${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}`;
  return n.length === 1
    ? `${elenco} resterà senza gruppi e non vedrà più le ore dello staff.`
    : `${elenco} resteranno senza gruppi e non vedranno più le ore dello staff.`;
}

/** Le conseguenze di una mansione con in coda la riga di chi resta senza gruppi (se c'è). */
export function conseguenzeConSenzaGruppi(conseguenze: string[], nomi: string[] | null | undefined): string[] {
  const riga = rigaSenzaGruppi(nomi);
  return riga ? [...conseguenze, riga] : conseguenze;
}

/**
 * Chi, tolto dai coordinatori di una mansione, resterebbe senza gruppi nell'impianto: era fra i coordinatori salvati,
 * ora non lo è più e non coordina nessun'altra mansione dello stesso impianto. `altrove` = id di chi coordina le altre.
 */
export function coordinatoriCheRestanoSenzaGruppi(salvati: string[], attuali: string[], altrove: string[]): string[] {
  return salvati.filter((id) => !attuali.includes(id) && !altrove.includes(id));
}
