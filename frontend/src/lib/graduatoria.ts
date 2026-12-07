/**
 * Campagne di iscrizione, fase 2 (ADR 0026, sezione 6a): la logica pura della graduatoria, del foglio «Nuova richiesta»
 * e della ricevuta. Niente Svelte, niente `api`. Le categorie e le posizioni le dà il server: il client non le calcola.
 */
import { turnoBreve } from './campagne';
import { dataBreve, dataDi, oraDi } from './date';
import { quanti } from './plurali';

/** Tocca un turno: se è già scelto lo toglie (gli altri tengono l'ordine), altrimenti lo mette in fondo. L'ingresso non cambia. */
export function toccaTurno(scelti: string[], id: string): string[] {
  return scelti.includes(id) ? scelti.filter((x) => x !== id) : [...scelti, id];
}

/** «1ª», «2ª», «10ª» (femminile: una posizione, una scelta). */
export const ordinale = (n: number): string => `${n}ª`;

/** Il codice di domanda scritto da una persona: maiuscole, senza spazi e trattini, con il trattino prima degli ultimi 6 caratteri. */
export function normalizzaCodice(s: string): string {
  const pulito = s.trim().toUpperCase().replace(/[\s-]+/g, '');
  return pulito.length > 6 ? `${pulito.slice(0, -6)}-${pulito.slice(-6)}` : pulito;
}

/** Il codice di domanda dentro un testo (la nota di un evento «Rientrata»): prefisso, trattino, 6 caratteri senza 0 O 1 I L. */
export function codiceDaTesto(testo: string | null | undefined): string | null {
  return /\b[A-Z0-9]{1,8}-[2-9A-HJKMNP-Z]{6}\b/.exec(testo ?? '')?.[0] ?? null;
}

/** Le righe consecutive con la stessa categoria in fasce, nell'ordine dato. Niente fasce vuote; un indice che ricompare è una fascia nuova. */
export function fasce<R extends { categoria: { indice: number; nome: string } }>(righe: R[]): { indice: number; nome: string; righe: R[] }[] {
  const fatte: { indice: number; nome: string; righe: R[] }[] = [];
  for (const r of righe) {
    const ultima = fatte[fatte.length - 1];
    if (ultima && ultima.indice === r.categoria.indice) ultima.righe.push(r);
    else fatte.push({ indice: r.categoria.indice, nome: r.categoria.nome, righe: [r] });
  }
  return fatte;
}

/** L'indice dell'ultima riga dentro i posti (−1 se nessuna): la linea «Fin qui c'è posto» va subito dopo. */
export function ultimaEntroIPosti(righe: { entroIPosti: boolean }[]): number {
  for (let i = righe.length - 1; i >= 0; i--) if (righe[i].entroIPosti) return i;
  return -1;
}

/** «4ª di 23», «4ª di 23, indicativa fino al 30/06/2027», «4ª di 23, indicativa». Senza posizione, niente. */
export function testoPosizione(posizione: number | null, totale: number, definitiva: boolean, chiusura: string | null): string {
  if (posizione == null) return '';
  const base = `${ordinale(posizione)} di ${totale}`;
  if (definitiva) return base;
  return chiusura ? `${base}, indicativa fino al ${dataBreve(chiusura)}` : `${base}, indicativa`;
}

/** I turni preferiti in una riga: «1 lun 17:45 · 2 gio 17:45», o «qualsiasi turno». */
export function testoPreferenze(pref: { giornoSettimana: number; inizio: string }[], qualsiasi: boolean): string {
  if (qualsiasi) return 'qualsiasi turno';
  return pref.map((t, i) => `${i + 1} ${turnoBreve(t)}`).join(' · ');
}

export interface FormNuovaRichiesta {
  persona: boolean;
  corsoId: string | null;
  volte: number;
  preferenze: string[];
  qualsiasiTurno: boolean;
  canale: string | null;
  arrivataNelPassato: boolean;
  nota: string;
}
/** Il primo problema che impedisce di registrare, nell'ordine del foglio; `null` se si può. */
export function mancaPerRegistrare(f: FormNuovaRichiesta): string | null {
  if (!f.persona) return 'Scegli chi frequenta.';
  if (!f.corsoId) return 'Scegli il corso.';
  if (!f.qualsiasiTurno && f.preferenze.length < f.volte) {
    return f.volte > 1 ? `Tocca almeno ${f.volte} turni, o scegli «Qualsiasi turno».` : 'Tocca almeno 1 turno, o scegli «Qualsiasi turno».';
  }
  if (!f.canale) return 'Scegli il canale.';
  if (f.arrivataNelPassato && !f.nota.trim()) return 'Scrivi una nota: la data di arrivo è nel passato.';
  if (f.nota.length > 300) return 'La nota è troppo lunga (massimo 300 caratteri).';
  return null;
}

export interface IndirizzoGraduatoria { id: string; pagina: 'graduatoria' | 'criteri'; corso: string | null; richiesta: string | null }

/** `#/campagne/<id>/graduatoria?corso=…&richiesta=…` e `#/campagne/<id>/criteri`; ogni altro indirizzo è `null`. */
export function leggiIndirizzoGraduatoria(hash: string): IndirizzoGraduatoria | null {
  const [percorso, ricerca = ''] = hash.replace(/^#\/?/, '').split('?');
  const parti = percorso.split('/');
  if (parti[0] !== 'campagne' || !parti[1] || (parti[2] !== 'graduatoria' && parti[2] !== 'criteri') || parti.length > 3) return null;
  const q = new URLSearchParams(ricerca);
  return { id: parti[1], pagina: parti[2], corso: q.get('corso'), richiesta: q.get('richiesta') };
}

/** `#/campagne/<id>/graduatoria`, con `?corso=…&richiesta=…` (in quest'ordine) solo per i valori dati. */
export function indirizzoGraduatoria(id: string, o: { corso?: string; richiesta?: string } = {}): string {
  const q = new URLSearchParams();
  if (o.corso) q.set('corso', o.corso);
  if (o.richiesta) q.set('richiesta', o.richiesta);
  const testo = q.toString();
  return `#/campagne/${id}/graduatoria${testo ? `?${testo}` : ''}`;
}

/** L'indirizzo della pagina stampabile dei criteri. */
export const indirizzoCriteri = (id: string): string => `#/campagne/${id}/criteri`;

// ── Il resto è la logica delle schermate (fuori dalla specifica delle funzioni sopra) ──

/** La riga sotto il titolo della graduatoria: «23 richieste · 15 posti per i nuovi · precedenze chiuse il 30/06: posizioni definitive». */
export function riepilogoGraduatoria(g: { totale: number; postiPerINuovi: number | null; definitiva: boolean; chiusuraPrecedenze: string | null }): string {
  const parti = [quanti(g.totale, 'richiesta', 'richieste'), g.postiPerINuovi == null ? 'posti senza limite' : quanti(g.postiPerINuovi, 'posto per i nuovi', 'posti per i nuovi')];
  const chiusura = g.chiusuraPrecedenze ? dataBreve(g.chiusuraPrecedenze).slice(0, 5) : null;
  if (g.definitiva) parti.push(chiusura ? `precedenze chiuse il ${chiusura}: posizioni definitive` : 'posizioni definitive');
  else parti.push(chiusura ? `posizioni indicative fino al ${chiusura}` : 'posizioni indicative');
  return parti.join(' · ');
}

/** «Fin qui c'è posto · 15 posti per i nuovi in Delfino Verde». */
export const testoLineaPosti = (posti: number | null, corso: string): string =>
  posti == null ? `Fin qui c'è posto · posti senza limite in ${corso}` : `Fin qui c'è posto · ${quanti(posti, 'posto per i nuovi', 'posti per i nuovi')} in ${corso}`;

/** «15/06 · 09:12»: il giorno e l'ora di arrivo di una richiesta (ora di Roma). */
export const arrivataIlBreve = (istante: string): string => `${dataBreve(dataDi(istante)).slice(0, 5)} · ${oraDi(istante)}`;

/** Lo stato nella pillola della graduatoria: «in graduatoria», «proposta · scade 05/07», «scaduta». */
export function testoStatoGraduatoria(r: { stato: string; scadeIl: string | null }): string {
  switch (r.stato) {
    case 'IN_GRADUATORIA': return 'in graduatoria';
    case 'PROPOSTA': return r.scadeIl ? `proposta · scade ${dataBreve(r.scadeIl).slice(0, 5)}` : 'proposta';
    case 'ACCETTATA': return 'accettata';
    case 'ISCRITTA': return 'iscritta';
    case 'SCADUTA': return 'scaduta';
    case 'IN_ATTESA': return 'in attesa';
    case 'RINUNCIATA': return 'rinunciata';
    case 'CHIUSA': return 'chiusa';
    default: return r.stato.toLowerCase();
  }
}

/** Il colore della pillola di stato: verde per ciò che va avanti, ambra per la scaduta. */
export const toneStatoGraduatoria = (stato: string): '' | 'cloro' | 'warn' =>
  stato === 'PROPOSTA' || stato === 'ACCETTATA' || stato === 'ISCRITTA' ? 'cloro' : stato === 'SCADUTA' ? 'warn' : '';

/** La nota del riquadro «Richieste nuove» della pagina della campagna: «3 proposte · 1 scaduta». */
export function notaNuove(c: { proposte: number; scadute: number; totale: number }, raccoltaDal: string | null, oggi: string): string {
  const parti: string[] = [];
  if (c.proposte > 0) parti.push(quanti(c.proposte, 'proposta', 'proposte'));
  if (c.scadute > 0) parti.push(quanti(c.scadute, 'scaduta', 'scadute'));
  if (parti.length) return parti.join(' · ');
  if (c.totale === 0 && raccoltaDal && raccoltaDal > oggi) return `dal ${dataBreve(raccoltaDal).slice(0, 5)}`;
  return 'nessuna proposta';
}

/** Chi ha chiesto un turno già pieno ha comunque la sua scelta: il turno si segna «pieno» quando non ha liberi. */
export const turnoPieno = (t: { posti: number | null; liberi: number | null }): boolean => t.posti != null && t.liberi != null && t.liberi <= 0;

/** I posti di una tessera: «1 libero», «2 liberi», «pieno», «senza limite». */
export function testoLiberi(t: { posti: number | null; liberi: number | null }): string {
  if (t.posti == null || t.liberi == null) return 'senza limite';
  if (t.liberi <= 0) return 'pieno';
  return t.liberi === 1 ? '1 libero' : `${t.liberi} liberi`;
}

/** L'etichetta di una tessera per lo screen reader: «lun 17:45, 1ª scelta», «mar 17:00, pieno». */
export function etichettaTessera(t: { giornoSettimana: number; inizio: string; posti: number | null; liberi: number | null }, ordine: number | null): string {
  const parti = [turnoBreve(t)];
  if (ordine != null) parti.push(`${ordinale(ordine)} scelta`);
  parti.push(testoLiberi(t));
  return parti.join(', ');
}

/** Il quadro che sta in fondo al foglio «Nuova richiesta»: «Posti per i nuovi: 15 · sarebbe 7ª (Alunni dell'Istituto)». */
export function testoAnteprima(a: { postiPerINuovi: number | null; posizione: number; categoria: { nome: string } }): string {
  const posti = a.postiPerINuovi == null ? 'senza limite' : String(a.postiPerINuovi);
  return `Posti per i nuovi: ${posti} · sarebbe ${ordinale(a.posizione)} (${a.categoria.nome})`;
}
/** «7ª se il gruppo viene verificato» (o «i gruppi vengono verificati»). */
export const testoSeVerificato = (posizione: number, gruppi = 1): string => `${ordinale(posizione)} se ${gruppi > 1 ? 'i gruppi vengono verificati' : 'il gruppo viene verificato'}`;

/** Gli avvisi dell'anteprima: il testo a due righe (attacco in grassetto fino ai «:») e se impediscono di registrare. */
export function avvisoNuova(a: string, raccoltaDal: string | null = null): { testo: string; blocca: boolean } {
  switch (a) {
    case 'GIA_RICHIESTA': return { testo: 'Ha già una richiesta nuova in questa campagna:\nApri quella, o annullala prima di registrarne un\'altra.', blocca: true };
    case 'HA_RICONFERMA': return { testo: 'Ha una riconferma ancora valida:\nSe la famiglia non risponde, la riconferma scade e può rientrare tra le nuove.', blocca: true };
    case 'RACCOLTA_NON_APERTA': return { testo: `La raccolta non è ancora aperta:\nSi registra dal ${raccoltaDal ? dataBreve(raccoltaDal).slice(0, 5) : 'giorno fissato'}.`, blocca: true };
    case 'PRECEDENZE_CHIUSE': return { testo: 'Le precedenze sono chiuse:\nLa richiesta va in fondo, in ordine di arrivo.', blocca: false };
    default: return { testo: a, blocca: false };
  }
}

/** «3 richieste scenderebbero di posizione»: dopo la fotografia correggere o registrare può far scendere altre richieste. */
export const testoPeggiorano = (n: number): string => `${n === 1 ? '1 richiesta scenderebbe' : `${n} richieste scenderebbero`} di posizione`;

/** L'esito della ricevuta mandata per email: il testo e il tipo di messaggio (SENZA_EMAIL in ambra). */
export function testoEsitoRicevuta(e: { stato: string; destinatari: string[] }): { testo: string; tipo: 'ok' | 'avviso' | 'err' } {
  switch (e.stato) {
    case 'INVIATA': return { testo: `Ricevuta mandata a ${e.destinatari.join(', ')}.`, tipo: 'ok' };
    case 'NON_INVIATA': return { testo: 'Posta non configurata:\nl\'email non è partita. Stampa la ricevuta e consegnala alla famiglia.', tipo: 'avviso' };
    case 'SENZA_EMAIL': return { testo: 'Nessun indirizzo email:\nStampa la ricevuta e consegnala alla famiglia.', tipo: 'avviso' };
    default: return { testo: 'Non riesco a mandare l\'email:\nRiprova tra poco o stampa la ricevuta.', tipo: 'err' };
  }
}

const ROMA = 'Europe/Rome';
const formatoRoma = new Intl.DateTimeFormat('en-GB', { timeZone: ROMA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function paroleRoma(d: Date): { a: number; m: number; g: number; o: number; mi: number } {
  const p = Object.fromEntries(formatoRoma.formatToParts(d).map((x) => [x.type, Number(x.value)]));
  return { a: p.year, m: p.month, g: p.day, o: p.hour, mi: p.minute };
}

/** Una data e ora «da calendario» in Europe/Rome per il campo `datetime-local` («2027-06-18T16:02»), qualunque sia il fuso del dispositivo. */
export function perCampoDataOra(d: Date): string {
  const due = (n: number) => String(n).padStart(2, '0');
  const { a, m, g, o, mi } = paroleRoma(d);
  return `${a}-${due(m)}-${due(g)}T${due(o)}:${due(mi)}`;
}

/** L'inverso: l'ora scritta nel campo `datetime-local` è l'ora di Roma; restituisce l'istante, o `null` se il testo non è valido. */
export function daCampoDataOra(testo: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(testo);
  if (!m) return null;
  const [a, mese, g, o, mi] = m.slice(1).map(Number);
  const voluto = Date.UTC(a, mese - 1, g, o, mi);
  // si parte dall'ipotesi «è UTC» e si corregge due volte con lo scarto di Roma in quel momento (copre anche il cambio dell'ora)
  let t = voluto;
  for (let i = 0; i < 2; i++) {
    const r = paroleRoma(new Date(t));
    t += voluto - Date.UTC(r.a, r.m - 1, r.g, r.o, r.mi);
  }
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Più di 10 minuti fa: per il server la data di arrivo è «nel passato» e vuole una nota. */
export const nelPassato = (istante: Date, adesso: Date): boolean => adesso.getTime() - istante.getTime() > 10 * 60 * 1000;
