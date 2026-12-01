/**
 * Logica comune alle pagine di gestione dei turni (pianificazione, settimana tipo): le postazioni raggruppate per
 * area, chi può lavorare dove, i candidati per un turno e le ore per persona.
 */
import type { PersonaBreve, PersonaStaff, Postazione } from './api';
import { dataAgenda, oreTra } from './date';
import { areaDi, NOMI_AREA, type Area } from './turni';
import { quanti } from './plurali';

export interface RigaPostazione {
  postazione: Postazione;
  /** Il nome senza quello del gruppo: «Spogliatoio M · postazione 1» → «Postazione 1». */
  etichetta: string;
}

export interface Gruppo {
  chiave: string;
  nome: string;
  area: Area;
  righe: RigaPostazione[];
}

const maiuscola = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Il gruppo di una postazione: la parte del nome prima di « · », altrimenti la mansione. */
export function gruppoDi(p: Postazione): { nome: string; etichetta: string } {
  const i = p.nome.indexOf(' · ');
  if (i > 0) return { nome: p.nome.slice(0, i), etichetta: maiuscola(p.nome.slice(i + 3)) };
  return { nome: p.mansione, etichetta: p.nome };
}

/** L'area in breve, ricavata solo da parole intere all'inizio del nome del gruppo: «Spogliatoio piccoli» → «Piccoli». */
function areaBreve(gruppo: string): string | null {
  const m = /^(?:spogliato(?:io|i)\s+(piccoli|maschile|femminile|m|f)|(tornelli|atrio))(?![\p{L}\d])/iu.exec(gruppo.trim());
  if (!m) return null;
  const x = (m[1] ?? m[2]).toLowerCase();
  return x === 'm' ? 'Maschile' : x === 'f' ? 'Femminile' : maiuscola(x);
}

/**
 * Il nome di una postazione per i blocchi stretti dei turni. «Spogliatoio piccoli · Postazione 5» → «Piccoli 5»,
 * «Spogliatoio M · postazione 4» → «Maschile 4». Se dopo « · » non c'è «Postazione N» resta quel testo («Phon»), senza
 * il gruppo; senza « · » (o con testo vuoto) resta il nome intero. Mai una stringa vuota.
 * Il nome intero va sempre nel `title` e nel testo per i lettori di schermo; `nomiBrevi` evita i doppioni.
 */
export function postazioneBreve(nome: string): string {
  const i = nome.indexOf(' \u00b7 ');
  if (i <= 0) return nome.trim() || nome;
  const resto = nome.slice(i + 3).trim();
  if (!resto) return nome;
  const n = /^postazione\s+(\d+)$/i.exec(resto)?.[1];
  const area = areaBreve(nome.slice(0, i));
  if (n && area) return `${area} \u00b7 ${n}`;
  return maiuscola(resto);
}

/** Come `postazioneBreve`, ma se due postazioni diverse avrebbero lo stesso nome breve, per quelle resta il nome intero. */
export function nomiBrevi(nomi: string[]): (nome: string) => string {
  const conta = new Map<string, Set<string>>();
  for (const n of nomi) {
    const b = postazioneBreve(n);
    (conta.get(b) ?? conta.set(b, new Set()).get(b)!).add(n);
  }
  return (nome) => {
    const b = postazioneBreve(nome);
    return (conta.get(b)?.size ?? 0) > 1 ? nome : b;
  };
}

/** Le postazioni nell'ordine della pianificazione, raggruppate (es. spogliatoio maschile, femminile, piccoli, atrio). */
export function gruppi(postazioni: Postazione[]): Gruppo[] {
  const out: Gruppo[] = [];
  for (const p of postazioni) {
    const { nome, etichetta } = gruppoDi(p);
    const chiave = `${p.mansione}|${nome}`;
    let g = out.find((x) => x.chiave === chiave);
    if (!g) out.push((g = { chiave, nome, area: areaDi(p.nome), righe: [] }));
    g.righe.push({ postazione: p, etichetta });
  }
  return out;
}

/** Il nome per una postazione nuova del gruppo: «Spogliatoio M · postazione 4». */
export function nomeNuovaPostazione(g: Gruppo): string {
  const numeri = g.righe.map((r) => Number(/(\d+)\s*$/.exec(r.postazione.nome)?.[1] ?? 0));
  const n = Math.max(g.righe.length, ...numeri) + 1;
  return `${g.nome} · postazione ${n}`;
}

/** «Giulia Bassi» → «Giulia B.» */
export function nomeCorto(nome: string): string {
  const [n, ...resto] = nome.split(' ');
  return resto.length ? `${n} ${resto[resto.length - 1][0]}.` : n;
}

/** La persona può lavorare su quella postazione? (gli spogliatoi riservati a un sesso) */
export function ammessa(p: Pick<Postazione, 'soloSesso'> | undefined, persona: Pick<PersonaStaff, 'sesso'> | undefined): boolean {
  return !p?.soloSesso || persona?.sesso === p.soloSesso;
}

/** «Solo donne» / «Solo uomini» (senza punto) per la riga corta del pannello; vuoto se la postazione è per tutti. */
export const riservataBreve = (p: Pick<Postazione, 'soloSesso'> | undefined): string => (p?.soloSesso === 'F' ? 'Solo donne' : p?.soloSesso === 'M' ? 'Solo uomini' : '');

export function testoRiservata(p: Pick<Postazione, 'soloSesso'> | undefined): string {
  return p?.soloSesso === 'F' ? 'Solo donne. ' : p?.soloSesso === 'M' ? 'Solo uomini. ' : '';
}

/** Un turno come lo vede la logica di assegnazione (della settimana o della settimana tipo). */
export interface TurnoBreve {
  id: string;
  giorno: string;
  inizio: string;
  fine: string;
  /** null = la postazione è stata eliminata (ADR 0030): il turno si legge ma non si modifica */
  postazioneId: string | null;
  persona: PersonaBreve | null;
}

/** Il turno è di una postazione eliminata: resta nello storico con il nome copiato e non si modifica più. */
export const senzaPostazione = (t: { postazioneId: string | null }): boolean => t.postazioneId == null;

/** «La postazione «X» è stata eliminata: il turno resta nello storico com'era.» */
export const testoPostazioneEliminata = (nome: string): string =>
  `La postazione «${nome}» è stata eliminata: il turno resta nello storico com'era.`;

export const ore = (t: Pick<TurnoBreve, 'inizio' | 'fine'>) => oreTra(t.inizio, t.fine);

/** Le ore di ciascuno nell'insieme di turni. */
export function orePerPersona(turni: TurnoBreve[]): Map<string, { nome: string; ore: number; turni: number }> {
  const m = new Map<string, { nome: string; ore: number; turni: number }>();
  for (const t of turni) {
    if (!t.persona) continue;
    const r = m.get(t.persona.id) ?? { nome: t.persona.nome, ore: 0, turni: 0 };
    r.ore += ore(t);
    r.turni++;
    m.set(t.persona.id, r);
  }
  return m;
}

export const siAccavallano = (a: Pick<TurnoBreve, 'giorno' | 'inizio' | 'fine'>, b: Pick<TurnoBreve, 'giorno' | 'inizio' | 'fine'>) =>
  a.giorno === b.giorno && a.inizio < b.fine && b.inizio < a.fine;

/** Il turno della persona che si accavalla con questo (escluso il turno stesso). */
export function accavallato(personaId: string, t: TurnoBreve, turni: TurnoBreve[]): TurnoBreve | undefined {
  return turni.find((x) => x.id !== t.id && x.persona?.id === personaId && siAccavallano(x, t));
}

export interface Candidato {
  persona: PersonaStaff;
  ore: number;
  /** L'altro turno che ha alla stessa ora (si può assegnare comunque, con un avviso). */
  occupato?: TurnoBreve;
  attuale: boolean;
}

/** Chi può fare il turno: chi è ammesso sulla postazione; prima chi è libero, dal meno carico. */
export function candidati(t: TurnoBreve, postazione: Postazione | undefined, staff: PersonaStaff[], turni: TurnoBreve[]): Candidato[] {
  const oreDi = orePerPersona(turni);
  return staff
    .filter((p) => ammessa(postazione, p))
    .map((p) => ({ persona: p, ore: oreDi.get(p.id)?.ore ?? 0, occupato: accavallato(p.id, t, turni), attuale: t.persona?.id === p.id }))
    .sort((a, b) => Number(b.attuale) - Number(a.attuale) || Number(!!a.occupato) - Number(!!b.occupato) || a.ore - b.ore || a.persona.nome.localeCompare(b.persona.nome));
}

/** «12,5 h» */
export function formatH(n: number): string {
  return `${String(Math.round(n * 100) / 100).replace('.', ',')} h`;
}

// ── Anteprima della generazione di un mese ──────────────────────────────────

export interface FasciaChiusa {
  inizio: string;
  fine: string;
}

/**
 * L'orario del turno tolte le chiusure del giorno (come fa il server): null se l'impianto è chiuso per tutto il turno.
 * Una chiusura a cavallo dell'inizio lo posticipa, una a cavallo della fine lo anticipa.
 */
export function aperto(inizio: string, fine: string, chiuso: FasciaChiusa[]): [string, string] | null {
  for (const f of chiuso) {
    if (f.inizio >= fine || f.fine <= inizio) continue;
    if (f.inizio <= inizio && f.fine >= fine) return null;
    if (f.inizio <= inizio) inizio = f.fine;
    else if (f.fine >= fine) fine = f.inizio;
  }
  return fine > inizio ? [inizio, fine] : null;
}

export interface GiornoAnteprima {
  giorno: string;
  /** turni che verrebbero creati */
  nuovi: number;
  stato: 'chiuso' | 'ridotto' | 'gia' | '';
  titolo: string;
}

export interface Anteprima {
  giorni: GiornoAnteprima[];
  nuovi: number;
  ore: number;
  scoperti: number;
  /** i nomi delle chiusure del mese */
  chiusure: string[];
}

/**
 * Cosa creerebbe la generazione del mese: per ogni giorno le righe della settimana tipo di quel giorno, tolte le
 * chiusure e le postazioni che in quell'orario hanno già un turno.
 */
export function anteprima(
  righe: { postazioneId: string; giornoSettimana: number; inizio: string; fine: string; persona: PersonaBreve | null }[],
  giorni: string[],
  chiusure: { titolo: string; data: string; dataFine: string | null; inizio: string; fine: string }[],
  esistenti: { postazioneId: string | null; data: string; inizio: string; fine: string }[],
): Anteprima {
  const hh = (s: string) => s.slice(0, 5);
  let nuovi = 0, oreTot = 0, scoperti = 0;
  const nomi = new Set<string>();
  const out = giorni.map((g) => {
    const dow = ((new Date(`${g}T12:00:00`).getDay() + 6) % 7) + 1;
    const ch = chiusure.filter((c) => g >= c.data && g <= (c.dataFine ?? c.data));
    ch.forEach((c) => nomi.add(c.titolo));
    const fasce = ch.map((c) => ({ inizio: hh(c.inizio), fine: hh(c.fine) }));
    const tutto = fasce.some((f) => f.inizio === '00:00' && f.fine >= '23:59');
    const gia = esistenti.filter((t) => t.data === g);
    let n = 0;
    for (const r of righe.filter((x) => x.giornoSettimana === dow)) {
      const o = aperto(hh(r.inizio), hh(r.fine), fasce);
      if (!o) continue;
      if (gia.some((t) => t.postazioneId === r.postazioneId && hh(t.inizio) < o[1] && o[0] < hh(t.fine))) continue;
      n++;
      oreTot += oreTra(o[0], o[1]);
      if (!r.persona) scoperti++;
    }
    nuovi += n;
    const stato: GiornoAnteprima['stato'] = tutto ? 'chiuso' : gia.length && !n ? 'gia' : ch.length ? 'ridotto' : '';
    return { giorno: g, nuovi: n, stato, titolo: ch.map((c) => c.titolo).join(', ') };
  });
  return { giorni: out, nuovi, ore: oreTot, scoperti, chiusure: [...nomi] };
}

/** «1 scoperto», «3 scoperti» */
export const scoperto = (n: number) => `${n} ${n === 1 ? 'scoperto' : 'scoperti'}`;

/** La riga sotto la scritta della settimana (telefono e tablet): «12 turni · 38 h · 2 scoperti»; sul telefono senza le ore. */
export function sottoSettimana(turni: number, ore: number, scoperti: number, telefono: boolean): string {
  return `${quanti(turni, 'turno', 'turni')}${telefono ? '' : ` · ${formatH(ore)}`}${scoperti ? ` · ${scoperto(scoperti)}` : ''}`;
}

/**
 * La riga corta sotto la griglia della Settimana tipo: «65 turni · 258,83 h a settimana · 2 senza nessuno». Il resto
 * (come si cambia un turno, perché una postazione è una persona alla volta) sta nel fumetto. Sul telefono senza «a settimana».
 */
export function riepilogoSettimanaTipo(turni: number, ore: number, senzaNessuno: number, stretto = false): string {
  return `${quanti(turni, 'turno', 'turni')} · ${formatH(ore)}${stretto ? '' : ' a settimana'} · ${senzaNessuno} senza nessuno`;
}

/** «1 turno nuovo», «9 turni nuovi»: l'anteprima di «Genera un mese». */
export const turniNuovi = (n: number) => quanti(n, 'turno nuovo', 'turni nuovi');

/** «1 resterà scoperto», «3 resteranno scoperti». */
export const resterannoScoperti = (n: number) => quanti(n, 'resterà scoperto', 'resteranno scoperti');

/** Il riquadro «Scoperti»: neutro a zero (e mentre carica), `t-ferma` solo sopra zero (design system, «Layout»). */
export function tonoScoperti(scoperti: number, caricamento: boolean): 't-ferma' | '' {
  return !caricamento && scoperti > 0 ? 't-ferma' : '';
}

/** L'esito di un'assegnazione dalla vista per persona o dalla pianta: andata, non andata (l'errore è il messaggio della pagina), o il server chiede conferma. */
export type EsitoAssegna = boolean | { avviso: string };

/**
 * Il titolo del pannello o del foglio di un turno, con verbo e oggetto (design system, «Foglio»): «Assegna il turno di
 * mar 17/11» se è scoperto, «Modifica il turno di mar 17/11» se ha qualcuno, «Vedi il turno di …» se la postazione è
 * stata eliminata (si legge e basta), «Nuovo turno» se non c'è ancora.
 */
export function titoloTurno(t: { data: string; persona: unknown; postazioneId: string | null } | null | undefined): string {
  if (!t) return 'Nuovo turno';
  const di = `il turno di ${dataAgenda(t.data)}`;
  if (senzaPostazione(t)) return `Vedi ${di}`;
  return `${t.persona ? 'Modifica' : 'Assegna'} ${di}`;
}
