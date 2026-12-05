import type { Collegamento, Corso } from './api';
import { quanti } from './plurali';

/**
 * Percorsi dei corsi (ADR 0033): funzioni pure. Un percorso non è una cosa salvata: è l'insieme dei corsi collegati da
 * `livelloSuccessivoId`. Ogni corso ha al più un successivo; più corsi possono avere lo stesso successivo (confluenza).
 * Le mosse (riordina, rimuovi, inserisci…) restituiscono solo le coppie che cambiano e non chiudono mai un giro.
 */

export type { Collegamento };
export type CorsoPercorso = Pick<Corso, 'id' | 'impiantoId' | 'nome' | 'attivo' | 'colore' | 'livelloSuccessivoId'>;

/** Un ramo: i corsi che arrivano in una fermata del binario (o di un altro ramo). `corsi` dal primo all'ultimo; l'ultimo entra in `arrivaIn`. */
export interface Ramo {
  arrivaIn: string;
  corsi: string[];
}

export interface Percorso {
  /** l'id dell'ultimo corso del binario */
  id: string;
  /** «primo → ultimo» */
  titolo: string;
  /** «Adulti» se primo e ultimo cominciano con lo stesso nome prima di « · »; altrimenti il titolo intero */
  titoloBreve: string;
  /** la linea principale, dal primo all'ultimo corso (almeno 2) */
  binario: string[];
  rami: Ramo[];
  /** corsi del binario e dei rami */
  totale: number;
}

export interface Percorsi {
  percorsi: Percorso[];
  /** né successivo né predecessori: prima gli attivi, poi gli spenti, ciascuno per nome */
  senzaPercorso: string[];
  /** corsi la cui catena non arriva mai a un corso senza successivo (dati vecchi) */
  inGiro: string[];
}

const confronta = (a: string, b: string) => a.localeCompare(b, 'it');

/** Il successivo di un corso dentro l'insieme dato; fuori dall'insieme vale come nessuno. */
function successivi(insieme: CorsoPercorso[]): Map<string, string | null> {
  const ids = new Set(insieme.map((c) => c.id));
  return new Map(insieme.map((c) => [c.id, c.livelloSuccessivoId && ids.has(c.livelloSuccessivoId) ? c.livelloSuccessivoId : null]));
}

/** I corsi che arrivano a ciascun corso. */
function predecessori(succ: Map<string, string | null>): Map<string, string[]> {
  const pre = new Map<string, string[]>();
  for (const [id, s] of succ) if (s) pre.set(s, [...(pre.get(s) ?? []), id]);
  return pre;
}

/** Vero se, seguendo i successivi, la catena di `id` non arriva mai a un corso senza successivo. */
function inTondo(succ: Map<string, string | null>, id: string): boolean {
  const visti = new Set<string>();
  let corrente: string | null = id;
  while (corrente) {
    if (visti.has(corrente)) return true;
    visti.add(corrente);
    corrente = succ.get(corrente) ?? null;
  }
  return false;
}

export function costruisciPercorsi(corsi: CorsoPercorso[], impiantoId: string): Percorsi {
  const dellImpianto = corsi.filter((c) => c.impiantoId === impiantoId);
  const per = new Map(dellImpianto.map((c) => [c.id, c]));
  const nomeDi = (id: string) => per.get(id)!.nome;
  const succ = successivi(dellImpianto);
  const perNome = (a: string, b: string) => confronta(nomeDi(a), nomeDi(b)) || confronta(a, b);

  const inGiro = dellImpianto.filter((c) => inTondo(succ, c.id)).map((c) => c.id).sort(perNome);
  const girano = new Set(inGiro);
  const pre = predecessori(new Map([...succ].filter(([id]) => !girano.has(id))));

  // quanti corsi arrivano a un corso (lui compreso): serve a scegliere la linea principale
  const monteMemo = new Map<string, number>();
  const monte = (id: string): number => {
    const noto = monteMemo.get(id);
    if (noto !== undefined) return noto;
    const n = 1 + (pre.get(id) ?? []).reduce((s, p) => s + monte(p), 0);
    monteMemo.set(id, n);
    return n;
  };
  /** Tra i predecessori di un corso, quello della linea principale: più corsi a monte, poi nome, poi id. */
  const scelto = (id: string): string | null => {
    const candidati = [...(pre.get(id) ?? [])];
    candidati.sort((a, b) => monte(b) - monte(a) || perNome(a, b));
    return candidati[0] ?? null;
  };
  /** La linea che finisce in `fine`, dal primo all'ultimo. */
  const linea = (fine: string): string[] => {
    const l = [fine];
    for (let p = scelto(fine); p; p = scelto(p)) l.push(p);
    return l.reverse();
  };
  /** I rami che entrano nei corsi di `percorsoLinea`: i predecessori fuori dalla linea, ciascuno seguito dai suoi sotto-rami. */
  const rami = (percorsoLinea: string[]): Ramo[] => {
    const inLinea = new Set(percorsoLinea);
    const entranti: { dentro: number; entra: string }[] = [];
    percorsoLinea.forEach((s, dentro) => {
      for (const p of pre.get(s) ?? []) if (!inLinea.has(p)) entranti.push({ dentro, entra: p });
    });
    entranti.sort((a, b) => a.dentro - b.dentro || perNome(a.entra, b.entra));
    return entranti.flatMap(({ dentro, entra }) => {
      const corsiRamo = linea(entra);
      return [{ arrivaIn: percorsoLinea[dentro], corsi: corsiRamo }, ...rami(corsiRamo)];
    });
  };

  const percorsi: Percorso[] = dellImpianto
    .filter((c) => !girano.has(c.id) && succ.get(c.id) === null && (pre.get(c.id)?.length ?? 0) > 0)
    .map((ultimo) => {
      const binario = linea(ultimo.id);
      const dei = rami(binario);
      const primo = nomeDi(binario[0]);
      const fine = nomeDi(binario[binario.length - 1]);
      const titolo = `${primo} → ${fine}`;
      const testa = (n: string) => (n.includes(' · ') ? n.slice(0, n.indexOf(' · ')) : null);
      const titoloBreve = testa(primo) !== null && testa(primo) === testa(fine) ? testa(primo)! : titolo;
      return { id: ultimo.id, titolo, titoloBreve, binario, rami: dei, totale: binario.length + dei.reduce((s, r) => s + r.corsi.length, 0) };
    })
    .sort((a, b) => confronta(a.titolo, b.titolo) || confronta(a.id, b.id));

  const senzaPercorso = dellImpianto
    .filter((c) => !girano.has(c.id) && succ.get(c.id) === null && !(pre.get(c.id)?.length))
    .sort((a, b) => Number(b.attivo) - Number(a.attivo) || confronta(a.nome, b.nome) || confronta(a.id, b.id))
    .map((c) => c.id);

  return { percorsi, senzaPercorso, inGiro };
}

/** Vero se, seguendo i successivi da `successivoId`, si arriva a `corsoId` (o se sono lo stesso corso): quel collegamento girerebbe in tondo. */
export function creaGiro(corsi: CorsoPercorso[], corsoId: string, successivoId: string): boolean {
  const succ = new Map(corsi.map((c) => [c.id, c.livelloSuccessivoId]));
  const visti = new Set<string>();
  let corrente: string | null = successivoId;
  while (corrente && !visti.has(corrente)) {
    if (corrente === corsoId) return true;
    visti.add(corrente);
    corrente = succ.get(corrente) ?? null;
  }
  return false;
}

/** I corsi tra cui scegliere il successivo nella tendina del corso: stesso impianto, mai un giro, spenti no (tranne quello già scelto). */
export function successiviPossibili<T extends CorsoPercorso>(corsi: T[], impiantoId: string, corsoId: string | null, attuale: string | null): T[] {
  return corsi
    .filter((c) => c.impiantoId === impiantoId && c.id !== corsoId && (c.attivo || c.id === attuale) && (corsoId === null || !creaGiro(corsi, corsoId, c.id)))
    .sort((a, b) => confronta(a.nome, b.nome) || confronta(a.id, b.id));
}

// ── le mosse ────────────────────────────────────────────────────────────

const attuale = (corsi: CorsoPercorso[]) => new Map(corsi.map((c) => [c.id, c.livelloSuccessivoId ?? null]));

/** Solo le coppie che cambiano davvero. Se le coppie chiudessero un giro (cosa che le mosse non fanno) non si cambia niente. */
function soloCambi(corsi: CorsoPercorso[], nuovi: [string, string | null][]): Collegamento[] {
  const adesso = attuale(corsi);
  const visti = new Set<string>();
  const cambi: Collegamento[] = [];
  for (const [corsoId, successivoId] of nuovi) {
    if (visti.has(corsoId) || !adesso.has(corsoId)) continue;
    visti.add(corsoId);
    if ((adesso.get(corsoId) ?? null) !== successivoId) cambi.push({ corsoId, successivoId });
  }
  if (!cambi.length) return [];
  const dopo = applica(corsi, cambi);
  const succ = new Map(dopo.map((c) => [c.id, c.livelloSuccessivoId ?? null]));
  const girava = corsi.some((c) => inTondo(attuale(corsi), c.id));
  return !girava && dopo.some((c) => inTondo(succ, c.id)) ? [] : cambi;
}

const senzaPercorsoDi = (corsi: CorsoPercorso[], id: string): boolean => {
  const c = corsi.find((x) => x.id === id);
  return !!c && costruisciPercorsi(corsi, c.impiantoId).senzaPercorso.includes(id);
};
const dentroUnPercorso = (corsi: CorsoPercorso[], id: string): boolean => {
  const c = corsi.find((x) => x.id === id);
  if (!c) return false;
  const { percorsi } = costruisciPercorsi(corsi, c.impiantoId);
  return percorsi.some((p) => p.binario.includes(id) || p.rami.some((r) => r.corsi.includes(id)));
};
const stessoImpianto = (corsi: CorsoPercorso[], ...ids: string[]) => new Set(ids.map((id) => corsi.find((c) => c.id === id)?.impiantoId)).size === 1;

/** Nuovo ordine del binario (una permutazione): ognuno punta al seguente, l'ultimo a nessuno. I rami seguono la loro fermata. */
export function riordina(corsi: CorsoPercorso[], percorso: Percorso, nuovoOrdine: string[]): Collegamento[] {
  const { binario } = percorso;
  const giusto = nuovoOrdine.length === binario.length && new Set(nuovoOrdine).size === binario.length && nuovoOrdine.every((id) => binario.includes(id));
  if (!giusto) return [];
  return soloCambi(corsi, nuovoOrdine.map((id, i): [string, string | null] => [id, nuovoOrdine[i + 1] ?? null]));
}

/**
 * Toglie un corso dal suo percorso: chi puntava a lui punta al suo successivo (o a nessuno), lui a nessuno.
 * Nei dati vecchi che girano in tondo un corso non punta mai a se stesso: ogni rimozione accorcia il giro.
 */
export function rimuovi(corsi: CorsoPercorso[], corsoId: string): Collegamento[] {
  const c = corsi.find((x) => x.id === corsoId);
  if (!c) return [];
  const dopo = c.livelloSuccessivoId && corsi.some((x) => x.id === c.livelloSuccessivoId) ? c.livelloSuccessivoId : null;
  const nuovi: [string, string | null][] = corsi.filter((x) => x.livelloSuccessivoId === corsoId && x.id !== corsoId).map((x) => [x.id, x.id === dopo ? null : dopo]);
  nuovi.push([corsoId, null]);
  return soloCambi(corsi, nuovi);
}

/** Mette un corso senza percorso nel binario: `posto` da 0 (all'inizio) a `binario.length` (in fondo). */
export function inserisci(corsi: CorsoPercorso[], percorso: Percorso, corsoId: string, posto: number): Collegamento[] {
  const { binario } = percorso;
  if (!Number.isInteger(posto) || posto < 0 || posto > binario.length) return [];
  if (!senzaPercorsoDi(corsi, corsoId) || !stessoImpianto(corsi, corsoId, binario[0])) return [];
  if (posto === 0) return soloCambi(corsi, [[corsoId, binario[0]]]);
  if (posto === binario.length) return soloCambi(corsi, [[binario[posto - 1], corsoId]]);
  return soloCambi(corsi, [[binario[posto - 1], corsoId], [corsoId, binario[posto]]]);
}

/** Un corso senza percorso arriva in una fermata di un percorso (confluenza). */
export function aggiungiRamo(corsi: CorsoPercorso[], corsoId: string, arrivaIn: string): Collegamento[] {
  if (corsoId === arrivaIn || !senzaPercorsoDi(corsi, corsoId) || !dentroUnPercorso(corsi, arrivaIn) || !stessoImpianto(corsi, corsoId, arrivaIn)) return [];
  return soloCambi(corsi, [[corsoId, arrivaIn]]);
}

/** Attacca `altro` dopo `percorso`: l'ultimo di `percorso` punta al primo di `altro`. */
export function attaccaInCoda(corsi: CorsoPercorso[], percorso: Percorso, altro: Percorso): Collegamento[] {
  if (percorso.id === altro.id) return [];
  const ultimo = percorso.binario[percorso.binario.length - 1];
  const primo = altro.binario[0];
  if (!stessoImpianto(corsi, ultimo, primo) || creaGiro(corsi, ultimo, primo)) return [];
  return soloCambi(corsi, [[ultimo, primo]]);
}

/** Due corsi distinti, entrambi senza percorso, formano un percorso: il primo punta al secondo. */
export function nuovoPercorso(corsi: CorsoPercorso[], primoId: string, secondoId: string): Collegamento[] {
  if (primoId === secondoId || !senzaPercorsoDi(corsi, primoId) || !senzaPercorsoDi(corsi, secondoId) || !stessoImpianto(corsi, primoId, secondoId)) return [];
  return soloCambi(corsi, [[primoId, secondoId]]);
}

/** Scioglie il percorso: tutti i suoi corsi (binario e rami) tornano senza percorso. */
export function sciogli(corsi: CorsoPercorso[], percorso: Percorso): Collegamento[] {
  const ids = [...percorso.binario, ...percorso.rami.flatMap((r) => r.corsi)];
  return soloCambi(corsi, ids.map((id): [string, string | null] => [id, null]));
}

/** I corsi dopo i collegamenti dati (un array nuovo; quello ricevuto non si tocca). */
export function applica<T extends CorsoPercorso>(corsi: T[], collegamenti: Collegamento[]): T[] {
  const nuovi = new Map(collegamenti.map((c) => [c.corsoId, c.successivoId]));
  return corsi.map((c) => (nuovi.has(c.id) && (nuovi.get(c.id) ?? null) !== (c.livelloSuccessivoId ?? null) ? { ...c, livelloSuccessivoId: nuovi.get(c.id) ?? null } : c));
}

// ── per la pagina ───────────────────────────────────────────────────────

/** «3 percorsi · 22 corsi collegati · 10 senza percorso» */
export function riassuntoMappa(p: Percorsi): string {
  const collegati = p.percorsi.reduce((s, x) => s + x.totale, 0);
  return `${quanti(p.percorsi.length, 'percorso', 'percorsi')} · ${quanti(collegati, 'corso collegato', 'corsi collegati')} · ${p.senzaPercorso.length} senza percorso`;
}

/** Tutti i corsi di un percorso: il binario e poi i rami. */
export const corsiDelPercorso = (p: Percorso): string[] => [...p.binario, ...p.rami.flatMap((r) => r.corsi)];

/** Il messaggio (due righe) per i corsi che girano in tondo: dati vecchi. Chi può modificare li toglie con i cestini; chi no lo dice a chi può. */
export const testoInGiro = (nomi: string[], puoModificare = true): string =>
  `Non si possono ordinare: ${nomi.length === 1 ? `«${nomi[0]}» gira` : `${nomi.map((n) => `«${n}»`).join(', ')} girano`} in tondo.\n${
    puoModificare ? 'Cosa fare: toglili dal percorso con il cestino, poi rimettili dove vanno.' : 'Cosa fare: chiedi a chi gestisce i percorsi di sistemarli.'}`;

/**
 * Una chiave per ogni percorso che resta uguale quando il percorso cambia (si toglie un corso, si aggiunge un ramo, cambia
 * l'ultimo corso): la card non viene ricreata e il fuoco non si perde. `note` (corso → chiave) ricorda le chiavi date; qui
 * si aggiorna. Un percorso eredita la chiave di un suo corso già noto (non usata da un altro percorso), altrimenti ne prende una nuova.
 */
export function assegnaChiavi(percorsi: Percorso[], note: Map<string, string>): Map<string, string> {
  const usate = new Set<string>();
  const risultato = new Map<string, string>();
  const nuove = new Map<string, string>();
  for (const p of percorsi) {
    const ids = corsiDelPercorso(p);
    const nota = ids.map((id) => note.get(id)).find((k): k is string => !!k && !usate.has(k));
    const chiave = nota ?? [...ids].sort()[0];
    usate.add(chiave);
    risultato.set(p.id, chiave);
    ids.forEach((id) => nuove.set(id, chiave));
  }
  note.clear();
  nuove.forEach((k, id) => note.set(id, k));
  return risultato;
}
