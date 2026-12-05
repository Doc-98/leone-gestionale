import { type Abbonamento, type Certificato, type Conto, type LegameFamiliare, type ModoRestituzione, type RegoleBorsellino, type Restituzione, type Rimborso, type StatoBraccialetto, type Tesseramento, type TotaliConto } from './api';
import { euro, euroColonna, numero } from './numeri';
import { dataBreve } from './date';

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
export function statoCertificato(c: Pick<Certificato, 'valido' | 'nonValidoDal'>, oggi = ''): Stato {
  // segnato «non più valido» dal medico (ADR 0031): rosso come «Scaduto», perché al tornello conta come scaduto; con la data ancora da venire è ambra
  if (c.nonValidoDal) return { nome: `Non più valido dal ${dataBreve(c.nonValidoDal)}`, tono: oggi && c.nonValidoDal > oggi ? 'warn' : 'ferma' };
  return c.valido ? { nome: 'Valido', tono: 'cloro' } : { nome: 'Scaduto', tono: 'ferma' };
}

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

/**
 * Il nome di un abbonamento nei titoli dei fogli («Sospendi l'abbonamento Delfino Giallo»): il corso, o il carnet con i suoi ingressi.
 */
export function nomeAbbonamento(a: Pick<Abbonamento, 'tipo' | 'corso' | 'ingressi'>): string {
  return a.tipo === 'CORSO' ? (a.corso ?? 'Corso') : `Carnet ${a.ingressi} ingressi`;
}

/** Un numero di giorni a parole: «un giorno», «14 giorni». */
export const giorniTesto = (n: number): string => (n === 1 ? 'un giorno' : `${n} giorni`);

/** Quanti giorni ci sono tra due date `aaaa-mm-gg`, estremi compresi. */
export const giorniTra = (dal: string, al: string): number => Math.round((Date.parse(al) - Date.parse(dal)) / 86400000) + 1;

/**
 * Cosa succede sospendendo, in una riga corta e, se serve, il perché (va nel fumetto «i»). Senza regola (`r` nullo) si
 * allungano tutti i giorni.
 */
export function testoRestituzione(s: { dal: string; al: string }, r: Restituzione | null): { riga: string; perche?: string } {
  if (!r) return { riga: `La scadenza si allunga di ${giorniTesto(giorniTra(s.dal, s.al))}.` };
  if (r.modo === 'NESSUNA') return { riga: 'Non si restituisce niente.', perche: r.perche ?? undefined };
  const g = giorniTesto(r.giorniRestituiti);
  if (r.modo === 'ALLUNGA') return { riga: `Si restituiscono ${g}: l'abbonamento si allunga di altrettanto.` };
  if (r.modo === 'BORSELLINO') return { riga: `Si restituiscono ${g}: ${euro(r.importo)} nel borsellino.` };
  return { riga: `Si restituiscono ${g}: il cliente sceglie come.` };
}

/**
 * Salva dal foglio: fa l'azione, ricarica la scheda e scrive il «fatto» nella card da cui il foglio si era aperto. Se l'azione
 * fallisce l'errore risale (il foglio lo mostra e resta aperto, con ciò che si era scritto). Il «fatto» può dipendere dall'esito
 * dell'azione: passa comunque da `conAvvisoAggiornamento` (se la scheda non si aggiorna l'avviso resta).
 */
export type Salva = <T>(azione: () => Promise<T>, fatto: string | ((esito: T) => string)) => Promise<T>;

/** Cosa si sceglie nel foglio della riconsegna: la cauzione, i crediti e, per i crediti sul braccialetto, come si conosce il saldo. */
export interface ScelteRiconsegna {
  cauzione: ModoRestituzione | 'TRATTIENI';
  crediti: boolean;
  modoCrediti: ModoRestituzione;
  metodoId: string;
  /** sul braccialetto: letto (o scritto dal display), oppure si rimborsa l'ultimo saldo visto */
  saldoChip: 'da_leggere' | 'letto' | 'ultimo';
}

/**
 * Le scelte con cui si apre la riconsegna, secondo le regole del borsellino: la cauzione e i crediti seguono la regola (a scelta:
 * denaro per la cauzione, borsellino per i crediti); i crediti si rimborsano solo se è l'ultimo braccialetto attivo; se stanno
 * sul braccialetto vanno prima letti.
 */
export function scelteRiconsegna(regole: Pick<RegoleBorsellino, 'cauzioneRiconsegna' | 'creditiRiconsegna'> | null, ultimoAttivo: boolean, creditiSulBraccialetto: boolean, metodoId: string): ScelteRiconsegna {
  const regola = regole?.cauzioneRiconsegna ?? 'A_SCELTA';
  return {
    cauzione: regola === 'A_SCELTA' ? 'DENARO' : regola,
    crediti: (regole?.creditiRiconsegna ?? true) && ultimoAttivo,
    modoCrediti: regola === 'A_SCELTA' ? 'BORSELLINO' : regola,
    metodoId,
    saldoChip: creditiSulBraccialetto ? 'da_leggere' : 'letto',
  };
}

/**
 * Un abbonamento «non ancora finito», per il riquadro «Braccialetto»: valido oggi o futuro (inizia dopo oggi, il braccialetto serve
 * dal primo giorno). Non contano il sospeso oggi (non entra comunque), gli scaduti, i terminati, gli annullati (la scheda non li
 * manda: stanno in `annullati`) e i carnet esauriti.
 */
export function abbonamentoNonFinito(a: Pick<Abbonamento, 'sospesoOggi' | 'dal' | 'al' | 'alEffettivo' | 'tipo' | 'residui'>, oggi: string): boolean {
  if (a.sospesoOggi) return false;
  const fine = a.alEffettivo ?? a.al;
  if (fine && fine < oggi) return false;
  if (a.tipo === 'CARNET' && (a.residui ?? 0) <= 0) return false;
  return true;
}

/**
 * I riquadri del riassunto (`.tile`): il colore dice se c'è qualcosa da fare. Vuoto = neutro, `warn` = ambra, `ferma` = rosso
 * (le classi `.t-warn` e `.t-ferma` di `app.css`).
 */
export type TonoRiquadro = '' | 'warn' | 'ferma';

type ContoPerTono = { totali: Pick<TotaliConto, 'daPagare' | 'scaduto'>; famiglia?: { legame: LegameFamiliare; totali: Pick<TotaliConto, 'daPagare' | 'scaduto'> }[] };

/**
 * Tutto quello che la persona paga: i suoi addebiti più quelli dei suoi figli (i familiari `ASSISTITO`, ADR 0035). Tutori e fratelli
 * restano fuori: li paga qualcun altro. `deiFigli` è la parte che viene da loro, per la nota «di cui … dei figli».
 */
export function daPagareConFigli(c: ContoPerTono | null | undefined): { daPagare: number; scaduto: number; deiFigli: number } {
  if (!c) return { daPagare: 0, scaduto: 0, deiFigli: 0 };
  const figli = (c.famiglia ?? []).filter((x) => x.legame === 'ASSISTITO');
  const deiFigli = figli.reduce((s, x) => s + x.totali.daPagare, 0);
  return { daPagare: c.totali.daPagare + deiFigli, scaduto: c.totali.scaduto + figli.reduce((s, x) => s + x.totali.scaduto, 0), deiFigli };
}

/** La nota sotto il numero di «Da pagare» quando una parte viene dai figli: «di cui 260,00 € dei figli» (due decimali, come ogni importo nelle note). */
export const notaFigli = (n: number): string => `di cui ${euroColonna(n)} dei figli`;

/**
 * La nota del riquadro «Da pagare»: lo scaduto, altrimenti la parte dei figli, altrimenti «Da registrare» o «In regola». Con lo scaduto
 * la nota dei figli non sparisce: va nel `title`. Vuota finché il conto non è arrivato.
 */
export function notaDaPagare(c: ContoPerTono | null | undefined): { nota: string; title?: string } {
  if (!c) return { nota: '' };
  const t = daPagareConFigli(c);
  if (t.scaduto > 0) return { nota: `${euroColonna(t.scaduto)} scaduti`, title: t.deiFigli > 0 ? notaFigli(t.deiFigli) : undefined };
  if (t.deiFigli > 0) return { nota: notaFigli(t.deiFigli) };
  return { nota: t.daPagare > 0 ? 'Da registrare' : 'In regola' };
}

/**
 * La nota del riquadro «Credito» (il borsellino resta la cifra): con credito nel conto, «+ 20,00 € nel conto»; la scadenza del
 * borsellino, se c'è, va nel `title`. Senza credito, «Nel borsellino». Vuota finché il borsellino non è arrivato.
 */
export function notaCredito(
  credito: number | null | undefined,
  scadenza?: { importo: number; data: string; saldo?: number } | null,
): { nota: string; title?: string } {
  const title = scadenza ? `${euroColonna(scadenza.importo)} in scadenza il ${dataBreve(scadenza.data)}` : undefined;
  if (credito != null && credito > 0) return { nota: `+ ${euroColonna(credito)} nel conto`, title };
  // senza credito nel conto resta l'avviso della scadenza del borsellino, come prima
  if (scadenza) return { nota: scadenza.saldo != null && scadenza.importo >= scadenza.saldo ? 'In scadenza' : `${euroColonna(scadenza.importo)} in scadenza`, title };
  return { nota: 'Nel borsellino' };
}

/**
 * «Da pagare»: conta tutto quello che la persona paga, anche dei figli. Rosso se qualcosa (anche dei figli) è scaduto,
 * ambra se c'è da pagare ma non è scaduto, neutro se non c'è niente (o il conto non è arrivato).
 */
export function tonoDaPagare(c: ContoPerTono | null | undefined): TonoRiquadro {
  if (!c) return '';
  const t = daPagareConFigli(c);
  if (t.scaduto > 0) return 'ferma';
  return t.daPagare > 0 ? 'warn' : '';
}

/**
 * «Braccialetto»: ambra solo se è smarrito, oppure se la persona ha un abbonamento non ancora finito e non ha un braccialetto
 * (senza, non entra). Senza abbonamento, senza braccialetto non c'è niente da fare (un bambino di 2 anni non è ambra).
 * `stato` è quello del braccialetto che conta (attivo, o smarrito se non c'è un attivo), `null` se non ne ha.
 */
export function tonoBraccialetto(stato: StatoBraccialetto | null | undefined, abbonamentoInCorso: boolean): TonoRiquadro {
  if (stato === 'SMARRITO') return 'warn';
  if (!stato && abbonamentoInCorso) return 'warn';
  return '';
}

/** C'è qualcosa da registrare nel conto (suo o dei figli): decide se «Registra un pagamento…» è il pulsante scuro del riassunto. */
export const haDaPagare = (c: Pick<Conto, 'addebiti' | 'famiglia'> | null | undefined): boolean =>
  !!c && (c.addebiti.some((a) => a.stato === 'DA_PAGARE' || a.stato === 'SCADUTO') || c.famiglia.some((f) => f.legame === 'ASSISTITO' && f.aperti.length > 0));
