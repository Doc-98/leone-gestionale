/**
 * L'elenco «Annullamenti» (ADR 0031), una vista di Incassi: i tipi e i filtri, l'indirizzo della richiesta e del CSV, e le
 * parole di una riga (quando, chi, cosa, motivo, catena, contanti restituiti). Le righe le compone il backend; qui si scrivono.
 */
import { AMBITI, NOME_AMBITO, giornoMese, motivoInRiga, type Ambito } from './annullo';
import { dataBreve, dataDi, oraDi } from './date';
import { euroColonna } from './numeri';
import type { NomeIcona } from './icone';
import { perData, perNumero, perTesto, type ColonnaOrdine } from './ordine';

/** Cosa si è annullato: i sei ambiti più la sospensione (che si annulla a due tocchi, senza motivo). */
export type TipoAnnullamento = Ambito | 'SOSPENSIONE';

export const TIPI_ANNULLAMENTO: TipoAnnullamento[] = [...AMBITI, 'SOSPENSIONE'];

export const NOME_TIPO: Record<TipoAnnullamento, string> = { ...NOME_AMBITO, SOSPENSIONE: 'Sospensione' };

/** I tipi che vengono dalla scheda del cliente: si vedono solo a chi ha anche «Clienti». */
export const TIPI_DELLA_SCHEDA: TipoAnnullamento[] = ['ABBONAMENTO', 'TESSERAMENTO', 'CERTIFICATO', 'SOSPENSIONE'];

/** Una riga dell'elenco (`GET /api/annullamenti`); gli annulli a catena stanno in `collegate`. */
export interface RigaAnnullamento {
  id: string;
  /** istante dell'annullo */
  quando: string;
  tipo: TipoAnnullamento;
  descrizione: string;
  importo: number | null;
  personaId: string | null;
  persona: string | null;
  daId: string | null;
  da: string | null;
  /** la copia del testo della voce scelta (vuota per gli annulli di prima, che hanno solo il testo libero) */
  motivoVoce: string | null;
  /** il testo libero, solo con «Altro» (mai per il certificato) */
  motivoTesto: string | null;
  /** annullato a catena, non per una scelta di chi annulla */
  automatico: boolean;
  /** contanti restituiti dalla cassa di oggi, se il pagamento stava già in una chiusura */
  restituito: number | null;
  /** «con 2 ricevute», «con 1 addebito e 2 ricevute» */
  collegateTesto: string | null;
  collegate: RigaAnnullamento[];
}

export interface ElencoAnnullamenti {
  dal: string;
  al: string;
  righe: RigaAnnullamento[];
  /** chi ha annullato nel periodo, senza guardare i filtri */
  operatori: { id: string; nome: string }[];
}

/** I filtri della richiesta; `operatore` e `tipo` vuoti = tutti. */
export interface FiltriAnnullamenti {
  dal: string;
  al: string;
  operatore: string;
  tipo: string;
}

/** Le voci della tendina «Tipo»: «Tutti i tipi» e quelli che chi guarda può vedere (abbonamenti, tesseramenti, certificati e sospensioni solo con «Clienti»). */
export function opzioniTipo(conClienti: boolean): { id: '' | TipoAnnullamento; nome: string }[] {
  return [
    { id: '', nome: 'Tutti i tipi' },
    ...TIPI_ANNULLAMENTO.filter((t) => conClienti || !TIPI_DELLA_SCHEDA.includes(t)).map((t) => ({ id: t, nome: NOME_TIPO[t] })),
  ];
}

/** La parte dopo il «?»: periodo sempre, operatore e tipo solo se scelti (gli stessi per l'elenco e per il CSV). */
export function parametriAnnullamenti(f: FiltriAnnullamenti): string {
  const p = new URLSearchParams({ dal: f.dal, al: f.al });
  if (f.operatore) p.set('operatore', f.operatore);
  if (f.tipo) p.set('tipo', f.tipo);
  return p.toString();
}

export const urlElencoAnnullamenti = (f: FiltriAnnullamenti): string => `/api/annullamenti?${parametriAnnullamenti(f)}`;
export const urlCsvAnnullamenti = (f: FiltriAnnullamenti): string => `/api/annullamenti.csv?${parametriAnnullamenti(f)}`;

/** L'operatore scelto se compare ancora tra chi ha annullato nel periodo, altrimenti «tutti» (vuoto): un periodo nuovo può non avere più quella persona. */
export const operatoreValido = (operatori: { id: string }[], scelto: string): string => (operatori.some((o) => o.id === scelto) ? scelto : '');

/** «oggi · 10:12» per oggi, «19/11/2026 · 18:40» per gli altri giorni (ora di Roma). */
export function quandoRiga(istante: string, oggi: string): string {
  const giorno = dataDi(istante);
  return `${giorno === oggi ? 'oggi' : dataBreve(giorno)} · ${oraDi(istante)}`;
}

/**
 * Cosa è stato annullato, a parole. Il backend scrive già «Pagamento del 21/11 · Contanti», «Ricevuta 2026-0042»,
 * «Tesseramento 2026/27»; l'addebito ha solo il suo nome («Lezione di prova») e si legge «Addebito · Lezione di prova».
 */
export function cosaDellaRiga(r: Pick<RigaAnnullamento, 'tipo' | 'descrizione'>): string {
  const nome = NOME_TIPO[r.tipo];
  return r.descrizione.toLowerCase().startsWith(nome.toLowerCase()) ? r.descrizione : `${nome} · ${r.descrizione}`;
}

/** Chi ha annullato: il nome; un annullo a catena senza autore si legge «In automatico» (come nello storico della scheda). */
export function chiDellaRiga(r: Pick<RigaAnnullamento, 'da' | 'automatico'>): string {
  return r.da ?? (r.automatico ? 'In automatico' : '–');
}

/** Il motivo: la voce, e il testo libero solo se c'è (con «Altro»). Un annullo di prima ha solo il testo. */
export const motivoDellaRiga = (r: Pick<RigaAnnullamento, 'motivoVoce' | 'motivoTesto'>): string => motivoInRiga(r);

/** L'importo in colonna, con due decimali; senza importo un trattino. */
export const importoDellaRiga = (r: Pick<RigaAnnullamento, 'importo'>): string => (r.importo != null ? euroColonna(r.importo) : '–');

/** Il pezzo «45,00 € restituiti dalla cassa di oggi» (o «dalla cassa del 19/11» per un annullo di un altro giorno), solo se i contanti sono usciti dalla cassa. */
export function restituitoDellaRiga(r: Pick<RigaAnnullamento, 'restituito' | 'quando'>, oggi: string): string | null {
  if (r.restituito == null || r.restituito <= 0) return null;
  const giorno = dataDi(r.quando);
  return `${euroColonna(r.restituito)} restituiti dalla cassa ${giorno === oggi ? 'di oggi' : `del ${giornoMese(giorno)}`}`;
}

/** Un annullo a catena dentro la riga della sua causa: «Ricevuta 2026-0041 · annullata a catena». */
export function catenaDellaRiga(c: Pick<RigaAnnullamento, 'tipo' | 'descrizione'>): string {
  const verbo = c.tipo === 'RICEVUTA' || c.tipo === 'SOSPENSIONE' ? 'annullata' : 'annullato';
  return `${cosaDellaRiga(c)} · ${verbo} a catena`;
}

/** L'icona del quadretto e la sua tinta (le stesse del mockup: soldi grigio, certificato azzurro, abbonamento cloro, tesseramento viola). */
export const ICONA_TIPO: Record<TipoAnnullamento, NomeIcona> = {
  PAGAMENTO: 'incassato',
  ADDEBITO: 'euro',
  RICEVUTA: 'ricevuta',
  ABBONAMENTO: 'carnet',
  TESSERAMENTO: 'tesserino',
  CERTIFICATO: 'certificato',
  SOSPENSIONE: 'pausa',
};

export type TintaTipo = 'soldi' | 'cert' | 'abb' | 'tess';

export function tintaTipo(t: TipoAnnullamento): TintaTipo {
  return t === 'CERTIFICATO' ? 'cert' : t === 'ABBONAMENTO' || t === 'SOSPENSIONE' ? 'abb' : t === 'TESSERAMENTO' ? 'tess' : 'soldi';
}

/** Le colonne che si ordinano nell'elenco (ADR 0034). Predefinito: i più recenti per primi, come li manda il server; il motivo non si ordina. */
export const COLONNE_ANNULLAMENTI: ColonnaOrdine<RigaAnnullamento>[] = [
  { id: 'quando', titolo: 'Quando', confronta: perData((r) => r.quando), versoIniziale: 'giu', tipo: 'data' },
  { id: 'operatore', titolo: 'Operatore', confronta: perTesto((r) => r.da) },
  { id: 'cosa', titolo: 'Cosa', confronta: perTesto(cosaDellaRiga) },
  { id: 'importo', titolo: 'Importo', confronta: perNumero((r) => r.importo), versoIniziale: 'giu', tipo: 'numero' },
  { id: 'persona', titolo: 'Persona', confronta: perTesto((r) => r.persona) },
];
