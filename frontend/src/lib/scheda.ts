import { type Abbonamento, type Certificato, type Rimborso, type StatoBraccialetto, type Tesseramento } from './api';
import { euro, numero } from './numeri';

/**
 * Piccole regole della scheda cliente, fuori dai componenti: gli stati con la loro pillola (`.pill`, design system
 * «`.tag` e `.pill`») e qualche testo breve. «Scaduto» è sempre rosso (`ferma`) sulle righe; «Valido» e «Attivo» `cloro`;
 * «Sospeso», «Smarrito» e ciò che manca `warn`; il resto (non ancora iniziato, spento) resta neutro.
 */

/** Il messaggio dopo un'azione, mostrato nella card dove si è toccato. */
export interface Esito {
  /** `avviso`: l'azione è riuscita, ma resta qualcosa da sapere (es. la scheda non si è aggiornata). */
  tipo: 'ok' | 'err' | 'avviso';
  testo: string;
}

/** La seconda riga quando l'azione è riuscita ma la scheda non si è ricaricata. */
export const AVVISO_AGGIORNAMENTO = 'Non riesco ad aggiornare la scheda: ricarica la pagina.';
/** Il «fatto» e, se la scheda non si è aggiornata, l'avviso sotto (un solo messaggio, la prima riga senza grassetto). */
export const conAvvisoAggiornamento = (fatto: string, aggiornato: boolean): string => (aggiornato ? fatto : `${fatto}\n${AVVISO_AGGIORNAMENTO}`);

/** Il colore della pillola: vuoto = neutra. */
export type Tono = '' | 'cloro' | 'warn' | 'ferma' | 'oro';
export interface Stato {
  nome: string;
  tono: Tono;
}

/** Lo stato di un abbonamento o carnet oggi. `valido` = conta tra i corsi in corso. */
export function statoAbbonamento(a: Pick<Abbonamento, 'sospesoOggi' | 'dal' | 'al' | 'alEffettivo' | 'tipo' | 'residui'>, oggi: string): Stato & { valido: boolean } {
  const fine = a.alEffettivo ?? a.al;
  if (a.sospesoOggi) return { nome: 'Sospeso', tono: 'warn', valido: false };
  if (a.dal > oggi) return { nome: 'Non iniziato', tono: '', valido: false };
  if (fine && fine < oggi) return { nome: 'Scaduto', tono: 'ferma', valido: false };
  if (a.tipo === 'CARNET' && (a.residui ?? 0) <= 0) return { nome: 'Esaurito', tono: 'ferma', valido: false };
  return { nome: 'Valido', tono: 'cloro', valido: true };
}

export const STATO_BRACCIALETTO: Record<StatoBraccialetto, Stato> = {
  ATTIVO: { nome: 'Attivo', tono: 'cloro' },
  SMARRITO: { nome: 'Smarrito', tono: 'warn' },
  DISATTIVATO: { nome: 'Disattivato', tono: '' },
  RESTITUITO: { nome: 'Riconsegnato', tono: '' },
};

/** Il certificato più recente: valido o scaduto. */
export const statoCertificato = (c: Pick<Certificato, 'valido'>): Stato => (c.valido ? { nome: 'Valido', tono: 'cloro' } : { nome: 'Scaduto', tono: 'ferma' });

export function statoTesseramento(t: Pick<Tesseramento, 'valido' | 'dal'>, oggi: string): Stato {
  if (t.valido) return { nome: 'Valido', tono: 'cloro' };
  return t.dal > oggi ? { nome: 'Non iniziato', tono: '' } : { nome: 'Scaduto', tono: 'ferma' };
}

/** La quota del tesseramento, se ce n'è una: pagata o da pagare. `dataPagata` è la data già scritta («09/11/2026»). */
export function statoQuota(t: Pick<Tesseramento, 'importo' | 'pagatoIl'>, dataPagata: string): Stato | null {
  if (!t.importo) return null;
  return t.pagatoIl ? { nome: `Quota pagata il ${dataPagata}`, tono: 'cloro' } : { nome: 'Quota da pagare', tono: 'warn' };
}

/** Il consenso: «Sì», «No» o, per il trattamento dei dati (serve sempre), «Manca». */
export function statoConsenso(dato: boolean, obbligatorio: boolean): Stato {
  return dato ? { nome: 'Sì', tono: 'cloro' } : obbligatorio ? { nome: 'Manca', tono: 'warn' } : { nome: 'No', tono: '' };
}

/** Quanto si rimborserebbe con il recesso, in una riga corta (il calcolo sta nel fumetto). `null` = il calcolo non è arrivato, `undefined` = niente da rimborsare. */
export function testoRimborso(r: Pick<Rimborso, 'importo' | 'modo'> | null | undefined): string {
  // `null`: il calcolo non è arrivato (non so); `undefined`: il server ha risposto che non c'è niente da rimborsare
  if (r === null) return 'Rimborso non calcolato: riprova';
  if (!r || r.importo <= 0) return 'Niente da rimborsare';
  const dove = r.modo === 'BORSELLINO' ? ' nel borsellino' : r.modo === 'DENARO' ? ' in denaro' : '';
  return `Rimborso di ${euro(r.importo)}${dove}`;
}

/** Il calcolo del rimborso per il fumetto: «50 % di 100 € pagati». */
export const calcoloRimborso = (r: Pick<Rimborso, 'percentuale' | 'base'>): string => `${numero(r.percentuale)} % di ${euro(r.base)} pagati`;
