import { ambiente } from './ambiente.svelte';

/** Scarica un file da un indirizzo del server (il programma per Windows e il telefono lo salvano come il browser). Il nome lo dà il server. */
export function scarica(url: string): void {
  const a = Object.assign(document.createElement('a'), { href: url, download: '' });
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
}

/**
 * I nomi dei file (ADR 0034): `<prefisso>-<pagina>-<periodo>.<ext>`. Le stesse regole le segue il server nel
 * `Content-Disposition`: un file fatto nel browser e uno del server hanno lo stesso aspetto.
 */

/** Il nome del file quando la società non ha un nome (o non ha lettere né cifre nella prima parola). */
export const PREFISSO_PREDEFINITO = 'gestionale';

/**
 * Il prefisso dei file: la prima parola del nome della società, minuscola, senza accenti, solo `a-z` e `0-9`.
 * «Leone XIII Sport» → «leone», «Società Nuoto Rho» → «societa», vuoto o senza nome → «gestionale».
 */
export function prefissoFile(nomeSocieta: string | null | undefined): string {
  const prima = (nomeSocieta ?? '').trim().split(/\s+/)[0] ?? '';
  const pulita = prima.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return pulita || PREFISSO_PREDEFINITO;
}

/**
 * Il periodo nel nome: un mese `AAAA-MM`, un giorno `AAAA-MM-GG`, un intervallo `AAAA-MM-GG_AAAA-MM-GG` (due date uguali
 * o la seconda assente: un giorno solo). Se le date sono al contrario si rimettono in ordine.
 */
export function periodoFile(da: string, a?: string | null): string {
  if (!a || a === da) return da;
  return a < da ? `${a}_${da}` : `${da}_${a}`;
}

/** Il nome di un file della pagina: `nomeFile('incassi', '2026-11', 'csv')` → «leone-incassi-2026-11.csv» (prefisso dalla società). */
export function nomeFile(pagina: string, periodo: string, ext: string, societa: string | null | undefined = ambiente.societa): string {
  return `${prefissoFile(societa)}-${pagina}-${periodo}.${ext.replace(/^\./, '')}`;
}

const BOM = '\uFEFF';

/**
 * Il testo di un CSV per Excel italiano: separatore `;`, ogni valore tra virgolette (le virgolette dentro raddoppiate),
 * righe `\r\n`, BOM UTF-8 all'inizio. I numeri li formatta chi chiama (virgola decimale: `euroPerFile`); `null` è vuoto.
 */
export function testoCsv(righe: readonly (readonly (string | number | null | undefined)[])[]): string {
  const cella = (v: string | number | null | undefined) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  return BOM + righe.map((r) => r.map(cella).join(';')).join('\r\n');
}

/** Scarica un testo fatto nel browser come file con quel nome (il CSV, di solito). */
export function scaricaTesto(nome: string, testo: string, tipo = 'text/csv;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([testo], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
