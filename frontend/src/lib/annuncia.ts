/**
 * L'annunciatore dei messaggi (design system, «Messaggio dopo un'azione»): alcuni lettori di schermo leggono una regione
 * live solo se esiste VUOTA prima e il testo ci entra dopo; un messaggio che nasce già pieno nel DOM resta muto.
 * Perciò le due regioni (`Annunciatore.svelte`, montato una volta in `App.svelte`) sono sempre presenti e vuote, e chi
 * mostra un messaggio chiama `annuncia`: l'esito va nella regione cortese (`status`), l'errore in quella decisa (`alert`).
 * I messaggi visibili non hanno `role` né `aria-live`: si legge una volta sola.
 */
export type TipoAnnuncio = 'err' | 'ok' | 'avviso';
export type RegioneAnnuncio = 'status' | 'alert';
export type Annunci = Record<RegioneAnnuncio, string>;

/** Tra lo svuotamento e il riempimento passa un attimo: senza, lo stesso testo non cambierebbe e non verrebbe riletto. */
export const ATTESA_RIEMPIMENTO_MS = 60;
/** Dopo un po' la regione torna vuota: chi scorre la pagina non ritrova un messaggio vecchio fuori contesto. */
export const DURATA_ANNUNCIO_MS = 10_000;

let stato: Annunci = { status: '', alert: '' };
const ascoltatori = new Set<(a: Annunci) => void>();
/** Per regione: i testi in attesa del riempimento (gli annunci dello stesso giro si uniscono) e i due timer. */
interface Voce { testi: string[]; riempi?: ReturnType<typeof setTimeout>; svuota?: ReturnType<typeof setTimeout> }
const voci: Record<RegioneAnnuncio, Voce> = { status: { testi: [] }, alert: { testi: [] } };

function imposta(regione: RegioneAnnuncio, testo: string) {
  stato = { ...stato, [regione]: testo };
  for (const a of ascoltatori) a(stato);
}

/** Solo l'errore è un allarme: un `ok` e un `avviso` (l'azione è riuscita) sono uno stato. */
export function regioneDi(tipo: TipoAnnuncio): RegioneAnnuncio {
  return tipo === 'err' ? 'alert' : 'status';
}

/** Le righe di un messaggio («Attacco: resto» su più righe) diventano un solo testo da leggere. */
export function testoAnnuncio(testo: string): string {
  return testo.replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Annuncia `testo`: svuota la regione, poi la riempie; lo stesso testo ripetuto si rilegge. Gli annunci sulla stessa
 * regione entro `ATTESA_RIEMPIMENTO_MS` (uno stesso giro: un errore e un avviso insieme) si uniscono in un solo testo.
 */
export function annuncia(testo: string, tipo: TipoAnnuncio = 'ok'): void {
  const t = testoAnnuncio(testo);
  if (!t) return;
  const regione = regioneDi(tipo);
  const v = voci[regione];
  if (v.riempi) {
    if (!v.testi.includes(t)) v.testi.push(t);
    return;
  }
  clearTimeout(v.svuota);
  imposta(regione, '');
  v.testi = [t];
  v.riempi = setTimeout(() => {
    v.riempi = undefined;
    imposta(regione, v.testi.join(' '));
    v.testi = [];
    v.svuota = setTimeout(() => imposta(regione, ''), DURATA_ANNUNCIO_MS);
  }, ATTESA_RIEMPIMENTO_MS);
}

/** Per l'`Annunciatore`: riceve subito lo stato e poi ogni cambio; restituisce la funzione per smettere. */
export function ascoltaAnnunci(fn: (a: Annunci) => void): () => void {
  ascoltatori.add(fn);
  fn(stato);
  return () => { ascoltatori.delete(fn); };
}

/** Svuota le regioni e annulla riempimenti e svuotamenti in attesa (al cambio di pagina, e nei test). */
export function azzeraAnnunci(): void {
  for (const v of Object.values(voci)) {
    clearTimeout(v.riempi); clearTimeout(v.svuota);
    v.riempi = undefined; v.svuota = undefined; v.testi = [];
  }
  stato = { status: '', alert: '' };
  for (const a of ascoltatori) a(stato);
}

/**
 * Azione Svelte per un messaggio che sta nel DOM senza essere una regione live: lo annuncia quando compare e ogni volta
 * che il testo cambia. `<p class="msg err" use:annunciando={{ testo: errore, tipo: 'err' }}>{errore}</p>`
 */
export function annunciando(_nodo: HTMLElement, p: { testo: string; tipo?: TipoAnnuncio }) {
  let ultimo = `${p.tipo ?? 'ok'}|${p.testo}`;
  annuncia(p.testo, p.tipo);
  // un ridisegno con lo stesso testo (la pagina si ricarica) non è un messaggio nuovo: non si ripete
  return { update(n: { testo: string; tipo?: TipoAnnuncio }) {
    const chiave = `${n.tipo ?? 'ok'}|${n.testo}`;
    if (chiave === ultimo) return;
    ultimo = chiave;
    annuncia(n.testo, n.tipo);
  } };
}

/** Cosa dicono ora le due regioni (per i test dei componenti che mostrano un messaggio). */
export function annunciCorrenti(): Annunci {
  return stato;
}
