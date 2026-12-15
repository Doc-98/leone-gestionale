/**
 * Campagne di iscrizione, fase 1 (ADR 0026): la logica pura delle pagine «Campagne» e «Riconferme». Le date sono
 * giorni di calendario «AAAA-MM-GG»: i confronti non conoscono fusi né ore.
 */
import { daIso, GIORNI, GIORNI_BREVI, GIORNI_ESTESI, giornoEsteso, dataAgenda, dataBreve } from './date';
import { quanti } from './plurali';

export type StatoRichiesta = 'DA_PROPORRE' | 'IN_GRADUATORIA' | 'PROPOSTA' | 'ACCETTATA' | 'ISCRITTA' | 'SCADUTA'
  | 'RINUNCIATA' | 'IN_ATTESA' | 'CHIUSA' | 'ANNULLATA';
export type StatoCampagna = 'BOZZA' | 'APERTA' | 'CHIUSA';
/** Le code di lavoro di «Riconferme»: ognuna è un riquadro che fa da filtro. */
export type Coda = 'tutte' | 'daInviare' | 'daChiamare' | 'aspettano' | 'scadute' | 'confermate';
export interface RigaCoda { stato: StatoRichiesta; scadeIl: string | null; conEmail: boolean; cognome: string; nome: string }

export const ETICHETTE_STATO: Record<StatoRichiesta, string> = {
  DA_PROPORRE: 'Da proporre',
  IN_GRADUATORIA: 'In graduatoria',
  PROPOSTA: 'Proposta',
  ACCETTATA: 'Accettata',
  ISCRITTA: 'Iscritta',
  SCADUTA: 'Scaduta',
  RINUNCIATA: 'Rinunciata',
  IN_ATTESA: 'In attesa',
  CHIUSA: 'Chiusa',
  ANNULLATA: 'Annullata',
};

const giorniDa = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 86400000;

/** Quanti giorni mancano alla scadenza (negativo = già scaduta) e come si dice; `null` se non c'è una scadenza. */
export function scadenza(scadeIl: string | null, oggi: string): { giorni: number; testo: string } | null {
  if (!scadeIl) return null;
  const giorni = Math.round(giorniDa(scadeIl) - giorniDa(oggi));
  const testo = giorni === 0 ? 'scade oggi' : giorni === 1 ? 'scade domani' : giorni > 1 ? `scade tra ${giorni} giorni`
    : giorni === -1 ? 'scaduta ieri' : `scaduta da ${-giorni} giorni`;
  return { giorni, testo };
}

/** La riga sta in questa coda? «Tutte» è ogni stato tranne ANNULLATA. */
export function inCoda(r: RigaCoda, coda: Coda, oggi: string): boolean {
  switch (coda) {
    case 'daInviare': return r.stato === 'DA_PROPORRE';
    case 'daChiamare': return r.stato === 'DA_PROPORRE' && !r.conEmail;
    case 'aspettano': return r.stato === 'PROPOSTA' && (r.scadeIl == null || r.scadeIl >= oggi);
    case 'scadute': return r.stato === 'SCADUTA' || (r.stato === 'PROPOSTA' && r.scadeIl != null && r.scadeIl < oggi);
    case 'confermate': return r.stato === 'ACCETTATA' || r.stato === 'ISCRITTA';
    case 'tutte': return r.stato !== 'ANNULLATA';
  }
}

export const CODE: Coda[] = ['tutte', 'daInviare', 'daChiamare', 'aspettano', 'scadute', 'confermate'];

/** Il minimo `scadeIl` che non è ancora passato tra le proposte e quante proposte hanno quella scadenza. */
function prossima(righe: RigaCoda[], oggi: string): { data: string | null; quante: number } {
  const date = righe.filter((r) => r.stato === 'PROPOSTA' && r.scadeIl != null && r.scadeIl >= oggi).map((r) => r.scadeIl as string);
  if (!date.length) return { data: null, quante: 0 };
  const data = date.reduce((a, b) => (b < a ? b : a));
  return { data, quante: date.filter((d) => d === data).length };
}

/** Quante righe ci sono in ogni coda, più le iscritte, le confermate senza turno e la prossima scadenza. */
export function contaCode(righe: RigaCoda[], oggi: string): Record<Coda, number> & {
  iscritte: number; senzaTurno: number; prossimaScadenza: string | null; allaProssima: number } {
  const conti = Object.fromEntries(CODE.map((c) => [c, righe.filter((r) => inCoda(r, c, oggi)).length])) as Record<Coda, number>;
  const p = prossima(righe, oggi);
  return {
    ...conti,
    iscritte: righe.filter((r) => r.stato === 'ISCRITTA').length,
    senzaTurno: righe.filter((r) => r.stato === 'ACCETTATA').length,
    prossimaScadenza: p.data,
    allaProssima: p.quante,
  };
}

export type ChiaveGruppo = 'oltre' | 'prossima' | 'avanti' | 'senza';

const perNome = (a: RigaCoda, b: RigaCoda) => a.cognome.localeCompare(b.cognome, 'it') || a.nome.localeCompare(b.nome, 'it');
const perScadenza = (a: RigaCoda, b: RigaCoda) => (a.scadeIl ?? '').localeCompare(b.scadeIl ?? '') || perNome(a, b);

/**
 * Le righe (già filtrate) in gruppi, nell'ordine: «Oltre la scadenza», la prossima scadenza, «Scadono più avanti»,
 * «Senza scadenza». I gruppi vuoti non ci sono; dentro un gruppo per scadenza, poi cognome e nome. Non cambia l'array dato.
 */
export function gruppiPerScadenza<R extends RigaCoda>(righe: R[], oggi: string): { chiave: ChiaveGruppo; titolo: string; righe: R[] }[] {
  const con = righe.filter((r) => r.scadeIl != null && r.scadeIl >= oggi).map((r) => r.scadeIl as string);
  const minimo = con.length ? con.reduce((a, b) => (b < a ? b : a)) : null;
  const titoloProssima = !minimo ? '' : minimo === oggi ? 'Scadono oggi' : giorniDa(minimo) - giorniDa(oggi) === 1 ? 'Scadono domani' : `Scadono ${giornoEsteso(minimo)}`;
  const gruppi: { chiave: ChiaveGruppo; titolo: string; righe: R[] }[] = [
    { chiave: 'oltre', titolo: 'Oltre la scadenza', righe: righe.filter((r) => r.scadeIl != null && r.scadeIl < oggi) },
    { chiave: 'prossima', titolo: titoloProssima, righe: righe.filter((r) => minimo != null && r.scadeIl === minimo) },
    { chiave: 'avanti', titolo: 'Scadono più avanti', righe: righe.filter((r) => minimo != null && r.scadeIl != null && r.scadeIl > minimo) },
    { chiave: 'senza', titolo: 'Senza scadenza', righe: righe.filter((r) => r.scadeIl == null) },
  ];
  return gruppi.filter((g) => g.righe.length).map((g) => ({ ...g, righe: [...g.righe].sort(perScadenza) }));
}

/** Le sei fasi della barra: 1 Prepara, 2 Riconferme, 3 Richieste nuove, 4 Assegnazione, 5 Scorrimento, 6 Chiusura. */
export const FASI: { n: 1 | 2 | 3 | 4 | 5 | 6; nome: string }[] = [
  { n: 1, nome: 'Prepara' }, { n: 2, nome: 'Riconferme' }, { n: 3, nome: 'Richieste nuove' },
  { n: 4, nome: 'Assegnazione' }, { n: 5, nome: 'Scorrimento' }, { n: 6, nome: 'Chiusura' },
];

/** La fase in corso. La 5 non lo è mai in questa fase del lavoro (lo scorrimento arriva con le prossime versioni). */
export function faseInCorso(c: { stato: StatoCampagna; dal: string; raccoltaDal: string | null; chiusuraPrecedenze: string | null }, oggi: string): 1 | 2 | 3 | 4 | 5 | 6 {
  if (c.stato === 'CHIUSA') return 6;
  if (c.stato === 'BOZZA') return 1;
  if (oggi >= c.dal) return 6;
  if (c.chiusuraPrecedenze != null && oggi > c.chiusuraPrecedenze) return 4;
  if (c.raccoltaDal != null && oggi >= c.raccoltaDal) return 3;
  return 2;
}

/** I posti di un turno in una frase: «ha 2 posti», «è pieno», «è pieno · 2 oltre i posti», «senza limite». */
export function testoPosti(t: { posti: number | null; liberi: number | null }): string {
  if (t.posti == null || t.liberi == null) return 'senza limite';
  if (t.liberi > 1) return `ha ${t.liberi} posti`;
  if (t.liberi === 1) return 'ha 1 posto';
  if (t.liberi === 0) return 'è pieno';
  return `è pieno · ${-t.liberi} oltre i posti`;
}

// ── Il resto è la logica delle pagine (fuori dalla specifica delle funzioni sopra) ──

/** Il turno ha ancora un posto (anche «senza limite»)? */
export const haPosto = (t: { posti: number | null; liberi: number | null } | null | undefined): boolean =>
  !!t && (t.posti == null || t.liberi == null || t.liberi > 0);

/** Un turno breve, per la riga e per le tessere: «sab 10:00». Con `fine`: «sab 10:00–10:45». */
export function turnoBreve(t: { giornoSettimana: number; inizio: string; fine?: string }, conFine = false): string {
  return `${GIORNI_BREVI[t.giornoSettimana] ?? ''} ${t.inizio.slice(0, 5)}${conFine && t.fine ? `–${t.fine.slice(0, 5)}` : ''}`;
}

/** Cosa dice la riga di una richiesta sotto il nome: «Delfino Giallo → Delfino Verde · sab 10:00 ha 2 posti». */
export function sottoRiga(r: {
  daCorso: string | null; corso: string; turno: { giornoSettimana: number; inizio: string; posti: number | null; liberi: number | null } | null;
  gruppo: { nome: string; giorni: number } | null; stato?: StatoRichiesta; tardiva?: boolean; tipo?: 'RICONFERMA' | 'NUOVA'; volte?: number;
}): string {
  if (r.tipo === 'NUOVA') {
    // una richiesta nuova non viene da un corso: corso, volte a settimana e il turno proposto, se c'è
    const parti = [r.corso];
    if (r.volte && r.volte > 1) parti.push(`${r.volte} volte a settimana`);
    if (r.turno) parti.push(`${turnoBreve(r.turno)}${r.stato === 'ISCRITTA' ? '' : ` ${testoPosti(r.turno)}`}`);
    else if (r.stato === 'ACCETTATA') parti.push('turno da assegnare');
    return parti.join(' · ');
  }
  const corso = !r.daCorso || r.daCorso === r.corso ? `${r.corso} · continua` : `${r.daCorso} → ${r.corso}`;
  const parti = [corso];
  if (r.turno) parti.push(`${turnoBreve(r.turno)}${r.stato === 'ISCRITTA' ? '' : ` ${testoPosti(r.turno)}`}`);
  else if (r.stato === 'ACCETTATA') parti.push('turno da assegnare');
  if (r.gruppo) parti.push(`gruppo ${r.gruppo.nome}, ${quanti(r.gruppo.giorni, 'giorno', 'giorni')} per rispondere`);
  return parti.join(' · ');
}

/** «Piscina 2026/27 · …» → i giorni della scadenza: la data in agenda («lun 14/6»). */
export const scadenzaAgenda = (scadeIl: string | null): string => (scadeIl ? dataAgenda(scadeIl) : '');

export interface IndirizzoCampagne { id: string | null; riconferme: boolean; coda: Coda | null; prepara: boolean; richiesta: string | null; corso: string | null }

/** `#/campagne`, `#/campagne/<id>`, `#/campagne/<id>/riconferme?coda=aspettano&richiesta=<id>`, `…?prepara=1`. */
export function leggiIndirizzoCampagne(hash: string): IndirizzoCampagne {
  const [percorso, ricerca = ''] = hash.replace(/^#\/?/, '').split('?');
  const parti = percorso.split('/');
  const q = new URLSearchParams(ricerca);
  const coda = q.get('coda') as Coda | null;
  return {
    id: parti[1] || null,
    riconferme: parti[2] === 'riconferme',
    coda: coda && CODE.includes(coda) ? coda : null,
    prepara: q.get('prepara') === '1',
    richiesta: q.get('richiesta'),
    corso: q.get('corso'),
  };
}

/** L'indirizzo di «Riconferme» di una campagna, con la coda, la richiesta aperta o la preparazione. */
export function indirizzoRiconferme(id: string, opzioni: { coda?: Coda; richiesta?: string; prepara?: boolean; corso?: string } = {}): string {
  const q = new URLSearchParams();
  if (opzioni.coda) q.set('coda', opzioni.coda);
  if (opzioni.corso) q.set('corso', opzioni.corso);
  if (opzioni.richiesta) q.set('richiesta', opzioni.richiesta);
  if (opzioni.prepara) q.set('prepara', '1');
  const testo = q.toString();
  return `#/campagne/${id}/riconferme${testo ? `?${testo}` : ''}`;
}

/** Cosa c'è sotto il nome di ogni fase nella barra: la data che la riguarda. */
export function dateFasi(c: {
  stato: StatoCampagna; apertaIl: string | null; dal: string; raccoltaDal: string | null; chiusuraPrecedenze: string | null; prossimaScadenza: string | null;
}, giornoApertura: (istante: string) => string): Record<1 | 2 | 3 | 4 | 5 | 6, string> {
  return {
    1: c.stato === 'BOZZA' || !c.apertaIl ? 'in bozza' : `aperta il ${dataBreve(giornoApertura(c.apertaIl))}`,
    2: c.prossimaScadenza ? `scadono ${dataAgenda(c.prossimaScadenza)}` : 'nessuna scadenza',
    3: c.raccoltaDal ? `dal ${dataBreve(c.raccoltaDal)}` : 'da fissare',
    4: c.chiusuraPrecedenze ? `precedenze chiuse ${dataBreve(c.chiusuraPrecedenze)}` : 'da fissare',
    5: `fino al ${dataBreve(c.dal)}`,
    6: `dopo il ${dataBreve(c.dal)}`,
  };
}

export type AzioneFase =
  | { tipo: 'prepara'; testo: string }
  | { tipo: 'apri'; testo: string }
  | { tipo: 'invia'; testo: string }
  | { tipo: 'vai'; testo: string };

/**
 * Il pulsante della fase in corso. In bozza: «Prepara le riconferme…» (l'anteprima) oppure, con le riconferme già
 * preparate, «Apri la campagna». Aperta, fase 2: «Invia N riconferme…» se c'è chi non ha ancora la proposta, altrimenti
 * «Vai alle riconferme». Nelle altre fasi si va alle riconferme, l'unica pagina figlia di questa fase. `null` se l'utente non può.
 */
export function azioneDellaFase(c: {
  stato: StatoCampagna; contatori: { totale: number; daProporre: number };
  azioni: { apri: boolean; prepara: boolean; invia: boolean };
}): AzioneFase | null {
  if (c.stato === 'CHIUSA') return null;
  if (c.stato === 'BOZZA') {
    if (c.contatori.totale === 0 && c.azioni.prepara) return { tipo: 'prepara', testo: 'Prepara le riconferme…' };
    if (c.azioni.apri) return { tipo: 'apri', testo: 'Apri la campagna' };
    if (c.azioni.prepara) return { tipo: 'prepara', testo: 'Prepara le riconferme…' };
    return null;
  }
  if (c.contatori.daProporre > 0 && c.azioni.invia) return { tipo: 'invia', testo: `Invia ${quanti(c.contatori.daProporre, 'riconferma', 'riconferme')}…` };
  return { tipo: 'vai', testo: 'Vai alle riconferme' };
}

/** La frase «Adesso:» della pagina della campagna, dai contatori. */
export function fraseAdesso(c: {
  stato: StatoCampagna; prossimaScadenza: string | null; quantiAllaProssimaScadenza: number;
  contatori: { totale: number; daProporre: number; proposte: number; scadute: number };
}): string {
  if (c.stato === 'CHIUSA') return 'La campagna è chiusa.';
  if (c.stato === 'BOZZA') return c.contatori.totale === 0 ? 'La campagna è in bozza: prepara le riconferme, poi aprila.' : `${quanti(c.contatori.totale, 'riconferma preparata', 'riconferme preparate')}: apri la campagna quando sei pronto.`;
  const parti: string[] = [];
  if (c.contatori.proposte > 0) {
    parti.push(c.prossimaScadenza
      ? `${quanti(c.contatori.proposte, 'famiglia deve rispondere', 'famiglie devono rispondere')}, la prima entro ${giornoEsteso(c.prossimaScadenza)}`
      : `${quanti(c.contatori.proposte, 'famiglia deve rispondere', 'famiglie devono rispondere')}`);
  }
  if (c.contatori.daProporre > 0) parti.push(`${quanti(c.contatori.daProporre, 'riconferma non è ancora partita', 'riconferme non sono ancora partite')}`);
  if (c.contatori.scadute > 0) parti.push(`${quanti(c.contatori.scadute, 'proposta scaduta', 'proposte scadute')}`);
  return parti.length ? `${parti.join('; ')}.` : 'Niente da fare per ora.';
}

/** «45% della stagione · 14 settimane su 31»; senza periodo (percentuale null) niente riga. */
export function testoPeriodo(p: { percentualePeriodo: number | null; settimane: number | null; settimaneStagione: number | null }): string | null {
  if (p.percentualePeriodo == null || p.settimane == null || p.settimaneStagione == null) return null;
  return `${p.percentualePeriodo}% della stagione · ${p.settimane} ${p.settimane === 1 ? 'settimana' : 'settimane'} su ${p.settimaneStagione}`;
}

/** Le rate in una riga: «in 3 rate · prima il 13/09» (una sola rata: niente riga). */
export function testoRate(rate: { numero: number; scadenza: string | null }[]): string | null {
  if (rate.length < 2) return null;
  const prima = rate.find((r) => r.scadenza)?.scadenza;
  return `in ${rate.length} rate${prima ? ` · prima il ${dataBreve(prima).slice(0, 5)}` : ''}`;
}

/** Il corso proposto in un avviso dell'anteprima: la frase del contatore in alto. */
export function frasiAnteprima(q: { senzaEsito: number; senzaLivelloSuccessivo: number; fuoriCampagna: number; passaggi: number; giaPreparate: number }): string[] {
  const f: string[] = [];
  if (q.senzaEsito) f.push(`${q.senzaEsito} senza esito: restano nello stesso corso`);
  if (q.senzaLivelloSuccessivo) f.push(`${quanti(q.senzaLivelloSuccessivo, 'corso senza livello successivo', 'corsi senza livello successivo')}`);
  if (q.fuoriCampagna) f.push(`${q.fuoriCampagna} fuori dalla campagna: scegli il corso`);
  if (q.passaggi) f.push(`${quanti(q.passaggi, 'passaggio di livello in attesa', 'passaggi di livello in attesa')}`);
  if (q.giaPreparate) f.push(`${quanti(q.giaPreparate, 'già preparata', 'già preparate')}`);
  return f;
}

/** Il segnaposto dei testi delle email (Impostazioni › Campagne di iscrizione): nome del dato e come si scrive. */
export const SEGNAPOSTO: [string, string][] = [['nome', '{nome}'], ['corso', '{corso}'], ['turno', '{turno}'], ['data di scadenza', '{scadenza}'], ['società', '{societa}']];

/** Il testo di un evento dello storico: cosa è successo, in una riga. */
export function testoEvento(e: { tipo: string; nota: string | null; giorno: string | null; canale: string | null }): string {
  const nota = e.nota ? `: ${e.nota}` : '';
  switch (e.tipo) {
    case 'PREPARATA': return `Riconferma preparata${nota}`;
    case 'CORSO_CAMBIATO': return 'Corso cambiato';
    case 'INVIATA': return 'Proposta inviata per email';
    case 'AVVISATA': return `Avvisata a voce${nota}`;
    case 'CONFERMA': return `Conferma${nota}`;
    case 'RINUNCIA': return `Rinuncia${nota}`;
    case 'ISCRITTA': return 'Iscritta';
    case 'SCADUTA': return 'Proposta scaduta';
    case 'RIPRISTINATA': return 'Proposta ripristinata';
    case 'ANNULLATA': return `Richiesta annullata${nota}`;
    case 'RICHIESTA': return `Richiesta registrata${nota}`;
    case 'MODIFICATA': return `Richiesta modificata${nota}`;
    case 'CATEGORIA': return `Categoria corretta${nota}`;
    case 'RIFIUTO_TURNO': return `Turno rifiutato${nota}`;
    case 'RIENTRATA': return `Rientrata tra le richieste nuove${nota}`;
    case 'RICEVUTA': return 'Ricevuta mandata per email';
    case 'SALTATA': return `Saltata nello scorrimento${nota}`;
    case 'IN_ATTESA': return `In lista d'attesa${nota}`;
    case 'CHIUSA': return `Chiusa con la campagna${nota}`;
    case 'RECESSO': return `Rinuncia con rimborso${nota}`;
    default: return e.nota ?? 'Nota';
  }
}

const CANALI: Record<string, string> = { SPORTELLO: 'sportello', TELEFONO: 'telefono', EMAIL: 'email', MODULO: 'modulo', APP: 'app' };
export const nomeCanale = (c: string | null): string => (c ? CANALI[c] ?? c.toLowerCase() : '');

/** I criteri della graduatoria in parole: «Frequentava prima», «Fratello o sorella iscritti», «Alunni dell'Istituto»… */
export function nomeCriterio(c: { tipo: 'FREQUENTAVA' | 'FRATELLO' | 'GRUPPO'; gruppoNome: string | null }): string {
  return c.tipo === 'FREQUENTAVA' ? 'Frequentava prima' : c.tipo === 'FRATELLO' ? 'Fratello o sorella iscritti' : (c.gruppoNome ?? 'Gruppo');
}

/** Il prefisso proposto per una campagna nuova: la base e le ultime due cifre dell'anno d'inizio della stagione («ISC» + 2027 → «ISC27»). */
export const prefissoProposto = (base: string, dalStagione: string): string => `${base}${dalStagione.slice(2, 4)}`;

/** Il giorno di una scadenza in una parola: «oggi», «domani» o il giorno della settimana («lunedì»). */
export function giornoScadenza(scadeIl: string, oggi: string): string {
  const giorni = Math.round(giorniDa(scadeIl) - giorniDa(oggi));
  return giorni === 0 ? 'oggi' : giorni === 1 ? 'domani' : GIORNI[daIso(scadeIl).getDay()];
}

/** «lunedì 14/06»: il giorno della settimana per esteso e la data corta, per il pannello. */
export function giornoConData(d: string): string {
  const x = daIso(d);
  return `${GIORNI[x.getDay()]} ${dataBreve(d).slice(0, 5)}`;
}

/** La campagna da mettere in evidenza: l'aperta (la prima a partire), poi la bozza (la prima a partire), poi l'ultima chiusa. */
export function campagnaInEvidenza<C extends { stato: StatoCampagna; dal: string }>(campagne: C[]): C | null {
  const per = (stato: StatoCampagna) => campagne.filter((c) => c.stato === stato).sort((a, b) => a.dal.localeCompare(b.dal));
  return per('APERTA')[0] ?? per('BOZZA')[0] ?? per('CHIUSA').at(-1) ?? null;
}

export const NOME_STATO_CAMPAGNA: Record<StatoCampagna, string> = { BOZZA: 'bozza', APERTA: 'aperta', CHIUSA: 'chiusa' };
export const TURNO_ESTESO = (giorno: number) => GIORNI_ESTESI[giorno] ?? '';

/** I posti che le riconferme tengono finché la famiglia risponde: «1 posto tenuto», «3 posti tenuti». */
export const testoPostiTenuti = (n: number): string => `${n} ${n === 1 ? 'posto tenuto' : 'posti tenuti'}`;
