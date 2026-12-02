/**
 * La barra in basso di telefono e tablet (design system, «Barra in basso»): quattro voci con icona e nome, più «Altro».
 * Ogni ruolo ha le sue voci predefinite; chi vuole le sceglie da «Altro» › «Personalizza la barra» tra le voci che il suo
 * ruolo può vedere, e la scelta resta su questo dispositivo, per account (`lib/preferenze.ts`).
 * Funzioni pure: le usano `App.svelte`, `BarraBasso.svelte` e `PersonalizzaBarra.svelte`.
 */

import type { NomeIcona } from './icone';

/** Una voce di navigazione che può stare nella barra in basso o nel menu «Altro». */
export interface VoceNav {
  id: string;
  nome: string;
  /** Il nome nella barra in basso: corto, perché con cinque celle su 320 px non va a capo. */
  breve: string;
  icona: NomeIcona;
}

/** Quante voci stanno nella barra, «Altro» escluso. */
export const VOCI_BARRA = 4;

/** Il nome con cui la scelta si salva tra le preferenze dell'account. */
export const PREFERENZA_BARRA = 'barra';

export type RuoloBarra = 'segreteria' | 'coordinatore' | 'staff' | 'istruttore' | 'admin';

/** Le voci predefinite per ruolo, nell'ordine in cui compaiono (id delle sezioni di `App.svelte`). */
export const PREDEFINITE: Record<RuoloBarra, readonly string[]> = {
  segreteria: ['tornello', 'clienti', 'incassi', 'piano'],
  coordinatore: ['pianifica', 'approva', 'turni', 'piano'],
  staff: ['turni', 'richieste', 'ore', 'piano'],
  istruttore: ['turni', 'livelli', 'piano', 'richieste'],
  admin: ['clienti', 'incassi', 'pianifica', 'approva'],
};

/** Dopo le predefinite, se una non è permessa si riempie con queste, nell'ordine; poi con tutte le altre permesse. */
const DI_RISERVA: readonly string[] = ['turni', 'piano', 'richieste', 'ore', 'tornello', 'clienti', 'incassi', 'pianifica', 'approva', 'livelli', 'scadenze'];

const RUOLI_DI_SISTEMA = ['ADMIN', 'COORDINATORE', 'SEGRETERIA', 'STAFF'];

/**
 * Il profilo «di barra» di un account. I ruoli di sistema si riconoscono solo dal codice esatto (ADMIN, COORDINATORE,
 * SEGRETERIA, STAFF). Per gli altri ruoli (quelli che la società crea: «Capo segreteria», «Admin di sede») decidono i
 * permessi, in quest'ordine: gestione di account o ruoli → admin; pianificazione o approvazioni → coordinatore; clienti o
 * pagamenti → segreteria; altrimenti staff. Uno staff che insegna in un corso con livelli (`insegna`) ha le voci
 * dell'istruttore: non c'è un ruolo «Istruttore», e il permesso «Livelli» da solo non cambia la barra.
 */
export function ruoloBarra(ruoli: readonly string[], admin: boolean, permessi: readonly string[], insegna = false): RuoloBarra {
  const ha = (codice: string) => ruoli.includes(codice);
  const puo = (...p: string[]) => p.some((x) => permessi.includes(x));
  let r: RuoloBarra;
  if (admin || ha('ADMIN')) r = 'admin';
  else if (ha('COORDINATORE')) r = 'coordinatore';
  else if (ha('SEGRETERIA')) r = 'segreteria';
  else if (ruoli.some((x) => !RUOLI_DI_SISTEMA.includes(x))) {
    if (puo('ACCOUNT', 'RUOLI')) r = 'admin';
    else if (puo('PIANIFICAZIONE', 'APPROVAZIONI')) r = 'coordinatore';
    else if (puo('CLIENTI', 'PAGAMENTI')) r = 'segreteria';
    else r = 'staff';
  } else r = 'staff';
  return r === 'staff' && insegna ? 'istruttore' : r;
}

const unici = (l: readonly string[]) => [...new Set(l)];

/**
 * Le quattro voci della barra. `permesse` sono le voci che l'account può vedere; `scelta` quella salvata (o `null`).
 * Si parte dalla scelta, poi le predefinite del ruolo: le voci non permesse si saltano e si riempie con le successive.
 */
export function vociInBasso(permesse: readonly string[], ruolo: RuoloBarra, scelta: readonly string[] | null): string[] {
  const ok = new Set(permesse);
  return unici([...(scelta ?? []), ...PREDEFINITE[ruolo], ...DI_RISERVA, ...permesse]).filter((id) => ok.has(id)).slice(0, VOCI_BARRA);
}

/**
 * Tocco su un chip di «Personalizza la barra»: una voce scelta si toglie; una non scelta si aggiunge in fondo (l'ordine è
 * quello della scelta) finché non sono quattro; con quattro già scelte il tocco non fa niente (prima se ne toglie una).
 */
export function alternaVoce(bozza: readonly string[], id: string, permesse: readonly string[]): string[] {
  if (bozza.includes(id)) return bozza.filter((x) => x !== id);
  if (bozza.length >= VOCI_BARRA || !permesse.includes(id)) return [...bozza];
  return [...bozza, id];
}

/** La bozza si può salvare solo con esattamente quattro voci, tutte permesse e diverse. */
export function bozzaValida(bozza: readonly string[], permesse: readonly string[]): boolean {
  return bozza.length === VOCI_BARRA && new Set(bozza).size === VOCI_BARRA && bozza.every((id) => permesse.includes(id));
}

/** La bozza è la barra com'è ora (niente da salvare)? Conta anche l'ordine. */
export const stessaBarra = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** Dal testo salvato (id separati da virgola) alla lista; vuoto o rovinato è `null`. */
export function leggiScelta(testo: string | null | undefined): string[] | null {
  if (!testo) return null;
  const lista = unici(testo.split(',').map((s) => s.trim()).filter(Boolean));
  return lista.length ? lista : null;
}

export const scriviScelta = (lista: readonly string[]) => lista.join(',');
