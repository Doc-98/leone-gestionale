import type { ControlloModo, ImpostazioniCassa, Incassi, PaginaCassa, PagamentoRegistrato, SessioneCassa, StatoCassa, TipoMovimentoCassa, TipoScadenza, VoceScadenza } from './api';
import { aggiungiGiorni, dataBreve, daIso, dataDi, iso, lunedi, oraDi } from './date';
import { euroPerFile, numero } from './numeri';
import { giornoMese, motivoInRiga } from './annullo';
import { perData, perNumero, perTesto, type ColonnaOrdine } from './ordine';

/**
 * Scadenze e incassi: le funzioni pure dietro le viste della segreteria (gruppi per urgenza, calendario, grafico per
 * giorno, registro di cassa). Le pagine le usano, i test le provano.
 */

// ── Scadenze ────────────────────────────────────────────────────────────

/** Come mostrare le scadenze: un elenco per urgenza o il calendario delle prossime settimane. */
export type VistaScadenze = 'elenco' | 'calendario';

export type TipoBreve = 'cert' | 'abb' | 'carnet' | 'tess' | 'pag';
export const tipoBreve = (t: TipoScadenza): TipoBreve =>
  t.startsWith('CERTIFICATO') ? 'cert' : t.startsWith('TESSERAMENTO') ? 'tess' : t === 'CARNET' ? 'carnet' : t === 'PAGAMENTO' ? 'pag' : 'abb';

/** Il filtro per tipo: i carnet stanno con gli abbonamenti. */
export type FiltroTipo = 'tutti' | 'cert' | 'abb' | 'tess' | 'pag';
export const nelFiltro = (v: VoceScadenza, f: FiltroTipo) => f === 'tutti' || (tipoBreve(v.tipo) === 'carnet' ? 'abb' : tipoBreve(v.tipo)) === f;

export type Urgenza = 'scaduti' | 'oggi' | 'settimana' | 'avanti';
export const URGENZE: { id: Urgenza; nome: string; spiega: string }[] = [
  { id: 'scaduti', nome: 'Scaduti o mancanti', spiega: 'da sistemare subito' },
  { id: 'oggi', nome: 'Scadono oggi', spiega: 'da domani rossi al tornello' },
  { id: 'settimana', nome: 'Entro una settimana', spiega: 'nei prossimi 7 giorni' },
  { id: 'avanti', nome: 'Più avanti', spiega: '' },
];

export function urgenza(v: Pick<VoceScadenza, 'giorni'>): Urgenza {
  if (v.giorni == null || v.giorni < 0) return 'scaduti';
  if (v.giorni === 0) return 'oggi';
  return v.giorni <= 7 ? 'settimana' : 'avanti';
}

/** Quando, a parole, e il colore: «Scaduto da 15 giorni», «Scade oggi», «Tra 3 giorni». */
export function quando(v: Pick<VoceScadenza, 'giorni' | 'tipo'>): { testo: string; classe: 'rosso' | 'arancio' | 'neutro' } {
  if (v.giorni == null) return { testo: v.tipo === 'CARNET' ? 'Da rinnovare' : 'Manca', classe: 'rosso' };
  if (v.giorni < 0) return { testo: v.giorni === -1 ? 'Scaduto ieri' : `Scaduto da ${-v.giorni} giorni`, classe: 'rosso' };
  if (v.giorni === 0) return { testo: 'Scade oggi', classe: 'arancio' };
  return { testo: v.giorni === 1 ? 'Domani' : `Tra ${v.giorni} giorni`, classe: v.giorni <= 7 ? 'arancio' : 'neutro' };
}

/** Cosa fare per sistemare (si fa nella scheda del cliente). */
export const RIMEDI: Record<TipoBreve, string> = { cert: 'Registra il certificato', abb: 'Rinnova', carnet: 'Nuovo carnet', tess: 'Tessera', pag: 'Fai pagare' };

/** A una voce si può mandare il promemoria: serve l'email (e per il certificato mai consegnato non c'è un modello). */
export const promemoriaPossibile = (v: VoceScadenza) => !!v.email && v.tipo !== 'CERTIFICATO_MANCANTE';

/** Le settimane del calendario da lunedì: `n` righe di sette date ISO, a partire dalla settimana di `oggi`. */
export function settimane(oggi: string, n = 5): string[][] {
  const primo = lunedi(oggi);
  return Array.from({ length: n }, (_, w) => Array.from({ length: 7 }, (_, i) => aggiungiGiorni(primo, w * 7 + i)));
}

/** Le scadenze con una data, per giorno. */
export function perGiornoScadenze(voci: VoceScadenza[]): Map<string, VoceScadenza[]> {
  const m = new Map<string, VoceScadenza[]>();
  for (const v of voci) {
    if (!v.scadenza || v.giorni == null || v.giorni < 0) continue;
    m.set(v.scadenza, [...(m.get(v.scadenza) ?? []), v]);
  }
  return m;
}

// ── Incassi ─────────────────────────────────────────────────────────────

/** Come mostrare gli incassi: la cassa del giorno, il periodo con l'andamento, il registro. */
export type VistaIncassi = 'cassa' | 'periodo' | 'registro' | 'chiusure' | 'annullamenti';
export const VISTE_INCASSI: { id: VistaIncassi; nome: string; spiega: string }[] = [
  { id: 'cassa', nome: 'Cassa del giorno', spiega: 'il totale di un giorno, i pagamenti e la chiusura' },
  { id: 'periodo', nome: 'Periodo', spiega: "un periodo con l'andamento giorno per giorno" },
  { id: 'registro', nome: 'Registro', spiega: 'entrate e uscite in ordine, come un libro cassa' },
  { id: 'chiusure', nome: 'Chiusure di cassa', spiega: 'le chiusure di un periodo, con le differenze e i riepiloghi da stampare' },
  { id: 'annullamenti', nome: 'Annullamenti', spiega: 'cosa è stato annullato in un periodo, da chi e perché' },
];

/** Le viste di Incassi che chi guarda può usare: «Annullamenti» solo con «Vedere gli annullamenti». */
export const visteIncassiPer = (puoAnnullamenti: boolean) => VISTE_INCASSI.filter((v) => v.id !== 'annullamenti' || puoAnnullamenti);

/**
 * Un pagamento annullato con i contanti restituiti (ADR 0031) resta tra le entrate del suo giorno: l'uscita di restituzione lo
 * compensa nel giorno dell'annullo. Lo dice il server con `annullatoDopo`; i totali sono i suoi, qui non si ricalcolano.
 */
export const annullatoDopo = (p: Pick<PagamentoRegistrato, 'annullatoIl' | 'annullatoDopo'>): boolean => !!p.annullatoIl && p.annullatoDopo === true;

/** Il pagamento conta tra le entrate: non è annullato, o è annullato con i contanti restituiti. */
export const traLeEntrate = (p: Pick<PagamentoRegistrato, 'annullatoIl' | 'annullatoDopo'>): boolean => !p.annullatoIl || annullatoDopo(p);

/**
 * Le righe del CSV «Scarica i pagamenti»: un pagamento per riga, poi le uscite del periodo con l'importo negativo, così su un
 * periodo che contiene il pagamento e la sua restituzione la somma torna (come i totali del server). Intestazione compresa.
 */
export function righeCsvPagamenti(d: Pick<Incassi, 'pagamenti' | 'uscite'>): (string | null)[][] {
  const pagato = new Map(d.pagamenti.map((p) => [p.id, p]));
  const righe: (string | null)[][] = [['Data', 'Importo', 'Chi paga', 'Metodi', 'Per', 'Note', 'Annullato']];
  for (const p of d.pagamenti)
    righe.push([p.data, euroPerFile(p.importo), p.pagante, p.metodi.map((m) => `${m.metodo} ${euroPerFile(m.importo)}${m.daIncassare && !m.incassatoIl ? ' (da incassare)' : ''}`).join(' + '),
      p.voci.map((v) => `${v.persona} · ${v.descrizione}`).join(' + '), p.note,
      annullatoDopo(p) ? `${PILLOLA_ANNULLATO_DOPO}${motivoDelPagamento(p) ? `: ${motivoDelPagamento(p)}` : ''}` : p.annullatoIl ? (motivoDelPagamento(p) ?? 'sì') : '']);
  for (const u of d.uscite)
    righe.push([u.data, euroPerFile(-u.importo), u.persona, `${u.metodo} ${euroPerFile(-u.importo)}`, testoUscita(u, u.pagamentoId ? pagato.get(u.pagamentoId) : null), null, '']);
  return righe;
}

/**
 * Le righe del CSV «Scarica le chiusure» (per l'amministrazione): una chiusura per riga, con l'intestazione. Si scrive con
 * `testoCsv` (lib/file.ts) e si chiama `<prefisso>-incassi-chiusure-<periodo>.csv`. Le chiusure ancora aperte non ci sono.
 */
export function righeCsvChiusure(chiusure: readonly SessioneCassa[]): (string | null)[][] {
  const n = (v: number | null | undefined) => euroPerFile(v ?? 0);
  const righe: (string | null)[][] = [['Chiusa il', 'Cassa', 'Chiusa da', 'Fondo', 'Contanti incassati', 'Restituiti', 'Versamenti e spese', 'Attesi', 'Primo conteggio', 'Contati',
    'Differenza', 'Lasciato', 'In cassaforte', 'Stato', 'Controllata da', 'Note']];
  for (const s of chiusure)
    righe.push([`${s.chiusaIl!.slice(0, 10)} ${oraDi(s.chiusaIl!)}`, s.cassa, s.chiusaDa, n(s.fondo), n(s.conti.entrati), n(s.conti.usciti), n(s.conti.versamenti + s.conti.spese),
      n(s.attesi), n(s.primoConteggio ?? s.contati), n(s.contati), n(s.differenza), n(s.lasciato), n(s.perCassaforte ?? s.versato), statoChiusura(s).testo,
      s.controllataDa, s.note]);
  return righe;
}

/** Per chi e per cosa si paga, su una riga: «Giulia Rossi · Abbonamento 10 ingressi» (il nome di chi riceve solo se non è chi paga). */
export const perPagamento = (p: Pick<PagamentoRegistrato, 'pagante' | 'voci'>): string =>
  p.voci.map((v) => `${v.persona && v.persona !== p.pagante ? v.persona + ' · ' : ''}${v.descrizione}`).join(' · ');

/** Le colonne che si ordinano nei pagamenti del periodo (ADR 0034). Predefinito: i più recenti per primi, come li manda il server. */
export const COLONNE_PAGAMENTI: ColonnaOrdine<PagamentoRegistrato>[] = [
  { id: 'data', titolo: 'Data', confronta: perData((p) => `${p.data}|${p.registratoIl}`), versoIniziale: 'giu', tipo: 'data' },
  { id: 'chi', titolo: 'Chi paga', confronta: perTesto((p) => p.pagante) },
  { id: 'per', titolo: 'Per', confronta: perTesto(perPagamento) },
  { id: 'metodo', titolo: 'Metodo', confronta: perTesto((p) => p.metodi.map((m) => m.metodo).join(' + ')) },
  { id: 'importo', titolo: 'Importo', confronta: perNumero((p) => p.importo), versoIniziale: 'giu', tipo: 'numero' },
];

/** Le colonne di «Chi ha chiuso». Predefinito: chi ha più chiusure prima (come `perPersona`); a parità resta l'ordine di nome di `perPersona` (l'ordinamento è stabile). */
export const COLONNE_CHI_HA_CHIUSO: ColonnaOrdine<ReturnType<typeof perPersona>[number]>[] = [
  { id: 'persona', titolo: 'Persona', confronta: perTesto((x) => x.chi) },
  { id: 'chiusure', titolo: 'Chiusure', confronta: perNumero((x) => x.chiusure), versoIniziale: 'giu', tipo: 'numero' },
  { id: 'differenze', titolo: 'Differenze', confronta: perNumero((x) => x.differenze), tipo: 'numero' },
];

/** La pillola grigia di un pagamento annullato con restituzione. */
export const PILLOLA_ANNULLATO_DOPO = 'annullato dopo la chiusura';
/** La stessa per un'uscita (una spesa, un movimento) annullata dopo la chiusura. */
export const PILLOLA_ANNULLATA_DOPO = 'annullata dopo la chiusura';

/**
 * Come si legge un'uscita. Quella di restituzione dice «Contanti restituiti · pagamento del 12/11 annullato» (lo scrive il
 * backend); se manca il testo si ricompone dal `pagamentoId`, con il giorno del pagamento se lo si conosce.
 */
export function testoUscita(u: { descrizione: string; pagamentoId?: string | null }, pagamento?: { data: string } | null): string {
  if (!u.pagamentoId || u.descrizione.startsWith('Contanti restituiti')) return u.descrizione;
  return `Contanti restituiti · pagamento ${pagamento ? `del ${giornoMese(pagamento.data)} ` : ''}annullato`;
}

/** I colori dei metodi, nell'ordine in cui la società li ha messi. */
const COLORI = ['var(--passa)', 'var(--area-m)', 'var(--area-p)', 'var(--area-a)', 'var(--cloro)', 'var(--area-x)'];
export const coloreMetodo = (i: number) => COLORI[i % COLORI.length];

const cent = (n: number) => Math.round(n * 100);
const euro = (c: number) => c / 100;

/** I contanti di un insieme di pagamenti e uscite: quanto è entrato e quanto è uscito in contanti. */
export function contanti(d: Pick<Incassi, 'pagamenti' | 'uscite'>): { entrati: number; usciti: number } {
  let e = 0, u = 0;
  for (const p of d.pagamenti) if (traLeEntrate(p)) for (const m of p.metodi) if (m.contanti) e += cent(m.importo);
  for (const x of d.uscite) if (x.contanti) u += cent(x.importo);
  return { entrati: euro(e), usciti: euro(u) };
}

export interface Colonna {
  etichetta: string;
  da: string;
  a: string;
  totale: number;
  /** per metodo, nello stesso ordine di `metodi` */
  pezzi: number[];
}

/**
 * La chiave di un metodo negli incassi: l'id, e solo se è stato eliminato (id vuoto) il nome. Si confronta per chiave e non
 * per nome perché i totali portano il nome attuale e i pagamenti quello di allora (dopo una rinomina).
 */
export const chiaveMetodo = (m: { metodoId: string | null; metodo: string }): string => m.metodoId ?? 'eliminato:' + m.metodo;

/** Gli incassi raggruppati per giorno (o per settimana, da lunedì) tra `da` e `a`, divisi per metodo. */
export function andamento(pagamenti: PagamentoRegistrato[], metodi: string[] /* chiavi, vedi chiaveMetodo */, da: string, a: string, per: 'giorno' | 'settimana'): Colonna[] {
  const out: Colonna[] = [];
  const chiave = (d: string) => (per === 'giorno' ? d : lunedi(d) < da ? da : lunedi(d));
  for (let d = da; d <= a; d = aggiungiGiorni(d, 1)) {
    const k = chiave(d);
    let c = out[out.length - 1];
    if (!c || c.da !== k) {
      c = { etichetta: per === 'giorno' ? String(daIso(d).getDate()) : '', da: k, a: d, totale: 0, pezzi: metodi.map(() => 0) };
      out.push(c);
    }
    c.a = d;
  }
  for (const c of out) if (per === 'settimana') c.etichetta = c.da === c.a ? String(daIso(c.da).getDate()) : `${daIso(c.da).getDate()}–${daIso(c.a).getDate()}`;
  for (const p of pagamenti) {
    if (!traLeEntrate(p)) continue;
    const c = out.find((x) => p.data >= x.da && p.data <= x.a);
    if (!c) continue;
    for (const m of p.metodi) {
      const i = metodi.indexOf(chiaveMetodo(m));
      if (i >= 0) c.pezzi[i] = euro(cent(c.pezzi[i]) + cent(m.importo));
    }
    c.totale = euro(cent(c.totale) + cent(p.importo));
  }
  return out;
}

export interface RigaRegistro {
  id: string;
  istante: string;
  chi: string;
  per: string;
  metodo: string;
  /** la chiave del (primo) metodo, per il colore */
  chiave: string;
  entrata: number | null;
  uscita: number | null;
  annullato: boolean;
  /** annullato con i contanti restituiti: resta tra le entrate, con la pillola grigia */
  annullatoDopo: boolean;
  motivo: string | null;
  /** contanti entrati meno usciti fino a questa riga compresa; null se la riga non tocca i contanti */
  contanti: number | null;
}

/** Il motivo dell'annullo in una riga: la voce (con il testo con «Altro»); un annullo vecchio ha solo il testo libero di prima. */
export function motivoDelPagamento(p: Pick<PagamentoRegistrato, 'motivoVoce' | 'motivoTesto' | 'motivoAnnullamento'>): string | null {
  return motivoInRiga({ motivoVoce: p.motivoVoce, motivoTesto: p.motivoTesto ?? (p.motivoVoce ? null : p.motivoAnnullamento) }) || null;
}

/** Entrate e uscite in ordine di tempo, con i contanti progressivi (gli annullati restano, ma non contano). */
export function registro(d: Pick<Incassi, 'pagamenti' | 'uscite'>): RigaRegistro[] {
  const righe: Omit<RigaRegistro, 'contanti'>[] = [];
  const pagato = new Map(d.pagamenti.map((p) => [p.id, p]));
  for (const p of d.pagamenti)
    righe.push({
      id: p.id, istante: p.registratoIl, chi: p.pagante ?? '', annullato: !traLeEntrate(p), annullatoDopo: annullatoDopo(p), motivo: motivoDelPagamento(p),
      per: perPagamento(p),
      metodo: p.metodi.map((m) => m.metodo).join(' + '), chiave: p.metodi[0] ? chiaveMetodo(p.metodi[0]) : '', entrata: p.importo, uscita: null,
    });
  for (const u of d.uscite)
    righe.push({ id: u.id, istante: u.registratoIl, chi: u.persona ?? '', per: testoUscita(u, u.pagamentoId ? pagato.get(u.pagamentoId) : null), metodo: u.metodo, chiave: chiaveMetodo(u), entrata: null, uscita: u.importo, annullato: false, annullatoDopo: false, motivo: null });
  righe.sort((x, y) => x.istante.localeCompare(y.istante));
  let c = 0;
  const pag = new Map(d.pagamenti.map((p) => [p.id, p]));
  const usc = new Map(d.uscite.map((u) => [u.id, u]));
  return righe.map((r) => {
    let tocca = false;
    if (!r.annullato) {
      if (r.uscita != null && usc.get(r.id)?.contanti) { c -= cent(r.uscita); tocca = true; }
      const p = pag.get(r.id);
      if (p) for (const m of p.metodi) if (m.contanti) { c += cent(m.importo); tocca = true; }
    }
    return { ...r, contanti: tocca ? euro(c) : null };
  });
}

/** Il periodo di oggi in ISO, per le scorciatoie. */
export const oggiIso = () => iso(new Date());

// ── Chiusura di cassa (ADR 0018, parte 11) ──────────────────────────────

/** I tagli di banconote e monete, per contare il cassetto. */
export const TAGLI = [500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01];

/** Quanto fa un conteggio per tagli (quanti pezzi per taglio). */
export function sommaTagli(pezzi: Record<string, number | null | undefined>): number {
  return TAGLI.reduce((t, v) => t + Math.max(0, Math.floor(Number(pezzi[String(v)]) || 0)) * cent(v), 0) / 100;
}

/** La differenza tra contati e attesi, a parole e con il tono. */
export function esitoDifferenza(d: number): { testo: string; tono: 'ok' | 'piu' | 'meno' } {
  const c = cent(d);
  if (c === 0) return { testo: 'La cassa torna', tono: 'ok' };
  return c > 0 ? { testo: 'Ci sono più contanti del previsto', tono: 'piu' } : { testo: 'Mancano dei contanti', tono: 'meno' };
}

/** La differenza con il segno: «+3,00 €», «−2,00 €», «0,00 €». */
export const conSegno = (d: number, euroFn: (n: number) => string) => `${cent(d) > 0 ? '+' : cent(d) < 0 ? '−' : ''}${euroFn(Math.abs(d))}`;

/** Quanto si lascia di solito per la volta dopo: il fondo delle impostazioni, o tutto se c'è meno. */
export const lasciatoProposto = (contati: number, imp: Pick<ImpostazioniCassa, 'importoFondo'>) => Math.min(contati, imp.importoFondo);

/** La cassa da mostrare su questo computer: con una cassa per postazione quella scelta (se c'è ancora), se no la principale. */
export function statoDaMostrare(p: PaginaCassa, scelta: string | null): StatoCassa | undefined {
  if (p.impostazioni.casse === 'PER_POSTAZIONE') {
    const s = p.stati.find((x) => x.cassa.id === scelta);
    if (s) return s;
  }
  return p.stati.find((x) => x.cassa.principale) ?? p.stati[0];
}

/** Con la chiusura per turno chi entra apre la cassa; con il fondo da contare anche a fine giornata. */
export const serveAprire = (imp: Pick<ImpostazioniCassa, 'chiusura' | 'fondo'>) => imp.chiusura === 'TURNO' || imp.fondo === 'CONTATO';

export const MOVIMENTI: { id: TipoMovimentoCassa; nome: string; spiega: string; segno: '+' | '−' }[] = [
  { id: 'VERSAMENTO', nome: 'Versamento', spiega: 'soldi tolti per la banca o la cassaforte', segno: '−' },
  { id: 'SPESA', nome: 'Spesa', spiega: 'una piccola spesa pagata con la cassa', segno: '−' },
  { id: 'AGGIUNTA', nome: 'Aggiunta', spiega: 'soldi messi nel cassetto (es. monete per il resto)', segno: '+' },
];

/** Come si parte con il fondo, a parole, per le impostazioni e l'apertura. */
export function spiegaFondo(imp: Pick<ImpostazioniCassa, 'fondo' | 'importoFondo'>, euroFn: (n: number) => string): string {
  if (imp.fondo === 'FISSO') return `Si parte sempre con ${euroFn(imp.importoFondo)}; il resto si versa.`;
  if (imp.fondo === 'RIPORTATO') return 'Si parte da quello lasciato alla chiusura prima.';
  return 'A ogni apertura si riconta il fondo e si vede se torna con quello lasciato.';
}

/** La differenza va oltre la tolleranza (con tolleranza 0, ogni differenza conta). */
export function oltreTolleranza(differenza: number, tolleranza: number): boolean {
  const d = Math.abs(cent(differenza));
  return cent(tolleranza) === 0 ? d !== 0 : d > cent(tolleranza);
}

/** Lo stato di una chiusura nello storico, dal più importante: da controllare, controllata, non torna, torna. */
export function statoChiusura(s: Pick<SessioneCassa, 'daControllare' | 'controllataIl' | 'differenza' | 'riscontri'>): { testo: string; tono: 'warn' | 'cloro' | 'ferma' | 'passa' } {
  if (s.daControllare && !s.controllataIl) return { testo: 'Da controllare', tono: 'warn' };
  if (s.controllataIl) return { testo: 'Controllata', tono: 'cloro' };
  const torna = cent(s.differenza ?? 0) === 0 && !(s.riscontri ?? []).some((r) => r.dichiarato != null && cent(r.differenza) !== 0);
  return torna ? { testo: 'Torna', tono: 'passa' } : { testo: 'Non torna', tono: 'ferma' };
}

/** Chi ha chiuso, quante volte e con che differenze sommate (per vedere se si ripetono): le persone con più chiusure prima. */
export function perPersona(chiusure: Pick<SessioneCassa, 'chiusaDa' | 'differenza'>[]): { chi: string; chiusure: number; differenze: number; nonTornano: number }[] {
  const m = new Map<string, { chi: string; chiusure: number; c: number; nonTornano: number }>();
  for (const s of chiusure) {
    const chi = s.chiusaDa ?? '—';
    const x = m.get(chi) ?? { chi, chiusure: 0, c: 0, nonTornano: 0 };
    x.chiusure++;
    x.c += cent(s.differenza ?? 0);
    if (cent(s.differenza ?? 0) !== 0) x.nonTornano++;
    m.set(chi, x);
  }
  return [...m.values()].sort((a, b) => b.chiusure - a.chiusure || a.chi.localeCompare(b.chi)).map((x) => ({ chi: x.chi, chiusure: x.chiusure, differenze: x.c / 100, nonTornano: x.nonTornano }));
}

export const CONTROLLI: { id: ControlloModo; nome: string }[] = [
  { id: 'NESSUNA', nome: 'Nessuna' },
  { id: 'OLTRE', nome: 'Oltre la soglia' },
  { id: 'TUTTE', nome: 'Tutte' },
];


/** I metodi che alla chiusura si riscontrano con il POS (accesi e con il riscontro: lo si sceglie nel foglio del metodo). */
export const metodiRiscontrati = (metodi: { nome: string; attivo: boolean; riscontro: boolean }[]): string[] =>
  metodi.filter((m) => m.attivo && m.riscontro).map((m) => m.nome);

/** La riga di sola lettura in Cassa: «Si riscontrano: Carta, Satispay» o «Si riscontrano: Nessun metodo». */
export const testoRiscontro = (nomi: string[]): string => `Si riscontrano: ${nomi.length ? nomi.join(', ') : 'Nessun metodo'}`;

/** Dopo l'eliminazione di una cassa: ««Segreteria 2» eliminata: le sue 58 sessioni restano nello storico.» (ADR 0030) */
export function testoCassaEliminata(nome: string, sessioni: number): string {
  if (sessioni <= 0) return `Cassa «${nome}» eliminata.`;
  return sessioni === 1
    ? `«${nome}» eliminata: la sua sessione resta nello storico.`
    : `«${nome}» eliminata: le sue ${numero(sessioni)} sessioni restano nello storico.`;
}

// ── Moduli della cassa nel foglio e testi dei «fatto» (Incassi, blocco 7 · Accessi · lotto 6) ──────────

/** «12/11 delle 18:37»: quando è stata fatta una chiusura. */
const quandoChiusa = (chiusaIl: string): string => {
  const [, m, g] = dataDi(chiusaIl).split('-');
  return `${g}/${m} delle ${oraDi(chiusaIl)}`;
};

/** Il titolo del foglio «Riapri la cassa»: la domanda intera, con il giorno e l'ora della chiusura. */
export const titoloRiapertura = (chiusaIl: string): string => `Riaprire la chiusura del ${quandoChiusa(chiusaIl)}?`;

/** La conseguenza del riaprire, in una riga; il resto sta nel fumetto «i». */
export const CONSEGUENZA_RIAPERTURA = {
  testo: 'La cassa torna aperta, con i soldi passati dopo.',
  dettaglio: 'Si riapre l\'ultima chiusura (per esempio perché i contanti erano contati male): i soldi passati dopo la chiusura finiscono in questa. Resta la nota con chi l\'ha riaperta e perché.',
};

/** Il motivo della riapertura è un testo libero (l'API vuole `motivo`): al massimo questi caratteri. */
export const MAX_MOTIVO_RIAPERTURA = 300;

/** Il «fatto» dopo la riapertura, nella card della cassa. */
export const fattoRiapertura = (chiusaIl: string): string => `Chiusura del ${quandoChiusa(chiusaIl)} riaperta: la cassa è di nuovo aperta.`;

/** Il «fatto» dopo un movimento a mano («Versamento di 50 €: registrato.»), come quello dell'annullo. */
export const fattoMovimento = (nome: string, importo: number, euroFn: (n: number) => string): string => `${nome} di ${euroFn(importo)}: registrato.`;

/** Il «fatto» dopo aver portato i contanti in banca. */
export const fattoVersamento = (importo: number, data: string, euroFn: (n: number) => string): string => `Versati in banca ${euroFn(importo)}, il ${dataBreve(data)}.`;

/** Il «fatto» dopo aver segnato incassato un pagamento da incassare (come nella scheda del cliente). */
export const fattoIncasso = (x: { metodo: string; importo: number; pagante: string | null }, euroFn: (n: number) => string): string =>
  `${x.metodo} di ${euroFn(x.importo)}${x.pagante ? ` da ${x.pagante}` : ''} segnato incassato.`;

// ── Da incassare ────────────────────────────────────────────────────────

/** Da quanti giorni un pagamento aspetta di essere incassato; dopo questi giorni la riga è ambra (avviso). */
export const GIORNI_PRIMA_DELL_AVVISO = 3;
export const giorniInAttesa = (oggi: string, data: string): number => Math.round((new Date(oggi).getTime() - new Date(data).getTime()) / 86_400_000);
/** In attesa da molti giorni: ambra, mai rossa (il rosso è l'esito del tornello). */
export const attesaLunga = (giorni: number): boolean => giorni >= GIORNI_PRIMA_DELL_AVVISO;
export const testoAttesa = (giorni: number): string => (giorni <= 0 ? 'registrato oggi' : giorni === 1 ? 'in attesa da ieri' : `in attesa da ${giorni} giorni`);

/** L'importo di un'uscita: solo il «−» davanti, nessun colore. */
export const importoUscita = (importo: number, euroFn: (n: number) => string): string => `−${euroFn(importo)}`;
