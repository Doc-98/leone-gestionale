/**
 * Campagne di iscrizione, fase 3 (ADR 0026, sezione 7b): la logica pura della griglia di assegnazione. Niente Svelte,
 * niente `api`, niente data di oggi. Le frasi degli avvisi le dà il server: il client non calcola avvisi, posti né posizioni.
 */
import { quanti } from './plurali';

/** `#/campagne/<id>/assegnazione?corso=<id>&richiesta=<id>` (parametri facoltativi, in qualsiasi ordine); ogni altro indirizzo → null. */
export function leggiIndirizzoAssegnazione(hash: string): { id: string; corso: string | null; richiesta: string | null } | null {
  const [percorso, ricerca = ''] = hash.replace(/^#\/?/, '').split('?');
  const parti = percorso.split('/');
  if (parti.length !== 3 || parti[0] !== 'campagne' || !parti[1] || parti[2] !== 'assegnazione') return null;
  const q = new URLSearchParams(ricerca);
  return { id: parti[1], corso: q.get('corso'), richiesta: q.get('richiesta') };
}

/** `#/campagne/<id>/assegnazione`, con `?corso=…&richiesta=…` (in quest'ordine) solo per i valori dati. */
export function indirizzoAssegnazione(id: string, o: { corso?: string; richiesta?: string } = {}): string {
  const q = new URLSearchParams();
  if (o.corso) q.set('corso', o.corso);
  if (o.richiesta) q.set('richiesta', o.richiesta);
  const testo = q.toString();
  return `#/campagne/${id}/assegnazione${testo ? `?${testo}` : ''}`;
}

/** La scelta che la richiesta ha dato a un turno: 1 = la prima preferenza, 2 la seconda…; null se non c'è (anche con `qualsiasiTurno`). */
export function sceltaDelTurno(riga: { preferenze: string[]; qualsiasiTurno: boolean }, lezioneId: string): number | null {
  const i = riga.preferenze.indexOf(lezioneId);
  return i < 0 ? null : i + 1;
}

/**
 * I turni da mandare con PUT bozza dopo «Assegna» su quel turno. Già presente → invariati; meno turni di `volte` → in fondo;
 * pieni con `volte` 1 → sostituisce; pieni con `volte` > 1 → l'errore da mostrare. Senza proposta = nessun turno. L'ingresso non cambia.
 */
export function turniDopoAssegna(riga: { volte: number; proposta: { turni: string[] } | null }, lezioneId: string): { turni: string[] } | { errore: string } {
  const attuali = riga.proposta?.turni ?? [];
  if (attuali.includes(lezioneId)) return { turni: [...attuali] };
  if (attuali.length < riga.volte) return { turni: [...attuali, lezioneId] };
  if (riga.volte <= 1) return { turni: [lezioneId] };
  return { errore: `Ha già ${riga.volte} turni: rimuovine uno prima.` };
}

/** I turni dopo aver tolto uno: array nuovo, l'ordine degli altri non cambia. */
export const turniDopoTogli = (turni: string[], lezioneId: string): string[] => turni.filter((t) => t !== lezioneId);

/** Cosa dice la pillola della richiesta: «», «proposta», «accettata», «bozza», «bozza 1 di 2», «bozza · turno da assegnare». */
export function testoBozza(riga: { tipo: 'RICONFERMA' | 'NUOVA'; volte: number; proposta: { stato: string; turni: string[] } | null }): string {
  const p = riga.proposta;
  if (!p) return '';
  if (p.stato === 'APERTA') return 'proposta';
  if (p.stato === 'ACCETTATA') return 'accettata';
  if (p.stato !== 'BOZZA') return '';
  if (riga.tipo === 'RICONFERMA' && p.turni.length === 0) return 'bozza · turno da assegnare';
  if (p.turni.length < riga.volte) return `bozza ${p.turni.length} di ${riga.volte}`;
  return 'bozza';
}

/** Gli avvisi dicono che il turno è pieno? Allora «Assegna» chiede il soprannumero. */
export const serveSoprannumero = (avvisi: { tipo: string }[]): boolean => avvisi.some((a) => a.tipo === 'TURNO_PIENO');

/** I posti di un turno per la barra, nell'ordine: continuano, riconferme e proposte, bozze, liberi, tenuti. `null` se il turno è senza limite. */
export function segmentiPosti(t: { postiTurno: number | null; tenuti: number; continuano: number; proposte: number; bozze: number; liberi: number | null }):
  { continuano: number; proposte: number; bozze: number; liberi: number; tenuti: number; oltre: number } | null {
  if (t.postiTurno == null) return null;
  const liberi = t.liberi ?? 0;
  return { continuano: t.continuano, proposte: t.proposte, bozze: t.bozze, liberi: Math.max(0, liberi), tenuti: t.tenuti, oltre: liberi < 0 ? -liberi : 0 };
}

/** «senza limite», «1 libero», «3 liberi», «pieno», «pieno · 2 oltre». */
export function testoLiberi(t: { liberi: number | null }): string {
  if (t.liberi == null) return 'senza limite';
  if (t.liberi > 1) return `${t.liberi} liberi`;
  if (t.liberi === 1) return '1 libero';
  if (t.liberi === 0) return 'pieno';
  return `pieno · ${-t.liberi} oltre`;
}

/** Sotto il turno: «di 8 · 5 continuano», «di 8 · 1 continua», «di 8»; senza limite «5 continuano» o niente. */
export function testoSottoTurno(t: { postiTurno: number | null; continuano: number }): string {
  const continuano = t.continuano === 1 ? '1 continua' : `${t.continuano} continuano`;
  if (t.postiTurno == null) return t.continuano > 0 ? continuano : '';
  return t.continuano > 0 ? `di ${t.postiTurno} · ${continuano}` : `di ${t.postiTurno}`;
}

/**
 * Gli avvisi della riga di una richiesta: i suoi, più (una volta sola) quello sui fratelli, che il server ripete su ogni turno
 * non scelto. Con l'opzione spenta, nessun avviso sui fratelli.
 */
export function avvisiDellaRiga<A extends { tipo: string; testo: string }>(avvisi: A[], perTurno: Record<string, A[]> | undefined, fratelliStessoTurno: boolean): A[] {
  const proprio = avvisiVisibili(avvisi, fratelliStessoTurno);
  if (!fratelliStessoTurno || proprio.some((a) => a.tipo === 'FRATELLI_ORARI')) return proprio;
  const visti = new Set<string>();
  const fratelli = Object.values(perTurno ?? {}).flat().filter((a) => a.tipo === 'FRATELLI_ORARI' && !visti.has(a.testo) && !!visti.add(a.testo));
  return [...proprio, ...fratelli];
}

/**
 * Cosa è successo davvero all'invio: le richieste registrate come proposte, le email partite, quelle che non sono partite perché la
 * posta non è configurata, e chi resta da chiamare (la famiglia senza email, con il nome del bambino tra parentesi se è diverso).
 * `tipo` dice se erano proposte alle nuove o riconferme; `bambini` dà il nome di chi è la richiesta, per richiestaId.
 */
export function testoEsitoInvio(
  e: { inviate: number; aVoce: number; nonInviate: number; daChiamare: { richiestaId: string; nome: string }[] },
  modo: 'EMAIL' | 'A_VOCE', registrate: number, tipo: 'proposta' | 'riconferma' | 'misto', bambini: Record<string, string>,
): { tipo: 'ok' | 'avviso'; testo: string } {
  const parole = tipo === 'riconferma' ? (['riconferma registrata', 'riconferme registrate'] as const) : (['proposta registrata', 'proposte registrate'] as const);
  const parti = [`${quanti(registrate, parole[0], parole[1])}.`];
  if (modo === 'A_VOCE') parti.push(`${quanti(e.aVoce, 'famiglia avvisata', 'famiglie avvisate')} a voce.`);
  if (e.inviate) parti.push(`${quanti(e.inviate, 'email inviata', 'email inviate')}.`);
  if (e.nonInviate) parti.push(`${e.nonInviate === 1 ? 'Email non partita' : `${e.nonInviate} email non partite`}: posta non configurata.`);
  if (e.daChiamare.length) {
    const chi = e.daChiamare.map((d) => (bambini[d.richiestaId] && bambini[d.richiestaId] !== d.nome ? `${d.nome} (per ${bambini[d.richiestaId]})` : d.nome));
    parti.push(`Da chiamare: ${chi.join(', ')}.`);
  }
  // con qualcosa da sapere ogni fatto va a riga sua (l'avviso mette in grassetto l'attacco fino ai due punti)
  const avviso = e.nonInviate > 0 || e.daChiamare.length > 0;
  return { tipo: avviso ? 'avviso' : 'ok', testo: parti.join(avviso ? '\n' : ' ') };
}

/** Il testo del 409 «posti sotto gli occupati» con i due punti al posto giusto (il server li mette a metà frase). */
export function testoPostiSottoOccupati(testo: string): string {
  return testo
    .replace(/(occupati \d+ posti): ([pP]ortarli)/, '$1. Portarli')
    .replace(/ \(nessuno perde il posto\): [oO]ppure/, ': nessuno perde il posto.\nOppure');
}

/** L'esito di «Posti per i nuovi»: «sab 11:25: 6 posti per la campagna.». */
export function testoPostiSalvati(quando: string, t: { postiCambiati?: boolean; postiCampagna: number | null }): string {
  if (!t.postiCambiati) return `${quando}: tornano i posti del turno.`;
  return t.postiCampagna == null ? `${quando}: nessun limite di posti per la campagna.` : `${quando}: ${quanti(t.postiCampagna, 'posto', 'posti')} per la campagna.`;
}

/** Spazi che non vanno a capo dentro ogni pezzo («di 7», «7 continuano»): si va a capo solo accanto ai «·». */
export const senzaSpezzare = (testo: string): string => testo.replace(/(?<!·) (?!·)/g, '\u00a0');

/** I posti tenuti: «», oppure «6 per la campagna, 2 tenuti per i passaggi» («1 tenuto per i passaggi»). */
export function testoTenuti(t: { postiCampagna: number | null; tenuti: number }): string {
  if (t.tenuti <= 0) return '';
  return `${t.postiCampagna ?? 0} per la campagna, ${t.tenuti === 1 ? '1 tenuto' : `${t.tenuti} tenuti`} per i passaggi`;
}

interface RigaTocca {
  assegnabile: boolean;
  daIscrivere: boolean;
  preferenze: string[];
  qualsiasiTurno: boolean;
  turniEsclusi: string[];
  volte: number;
  proposta: { turni: string[] } | null;
}

/**
 * Per la vista «un turno alla volta»: chi può avere il turno. Le righe assegnabili (o da iscrivere) che l'hanno tra le
 * preferenze o vanno bene in qualsiasi turno, non tra i rifiutati, senza il turno già nella proposta e con meno turni delle
 * volte; nell'ordine dato. I primi `quanti` in `primi` (con la scelta), il resto contato in `altri`.
 */
export function toccaA<R extends RigaTocca>(lezioneId: string, righe: R[], quanti = 2): { primi: { riga: R; scelta: number | null }[]; altri: number } {
  const adatte = righe.filter((r) => {
    if (!r.assegnabile && !r.daIscrivere) return false;
    if (!r.preferenze.includes(lezioneId) && !r.qualsiasiTurno) return false;
    if (r.turniEsclusi.includes(lezioneId)) return false;
    if (r.proposta?.turni.includes(lezioneId)) return false;
    if (r.proposta && r.proposta.turni.length >= r.volte) return false;
    return true;
  });
  return { primi: adatte.slice(0, quanti).map((riga) => ({ riga, scelta: sceltaDelTurno(riga, lezioneId) })), altri: Math.max(0, adatte.length - quanti) };
}

/** Gli id delle richieste da inviare: assegnabili, con la bozza completa e la proposta in bozza; nell'ordine dato. */
export function daInviare(righe: { richiestaId: string; assegnabile: boolean; bozzaCompleta: boolean; proposta: { stato: string } | null }[]): string[] {
  return righe.filter((r) => r.assegnabile && r.bozzaCompleta && r.proposta?.stato === 'BOZZA').map((r) => r.richiestaId);
}

/** Il numero dei posti per i nuovi scritto a mano: vuoto = torna ai posti del turno (null); altrimenti cosa non va. */
export function mancaNeiPosti(valore: string, postiTurno: number | null): string | null {
  const v = valore.trim();
  if (v === '') return null;
  if (!/^\d+$/.test(v)) return 'Scrivi un numero intero da 0 in su.';
  if (postiTurno != null && Number(v) > postiTurno) return `Al massimo ${postiTurno}: sono i posti del turno.`;
  return null;
}

// ── Il resto è la logica della schermata (fuori dalla specifica delle funzioni sopra) ──

/** La riga sotto il titolo: «13 posti liberi in 8 turni · 5 bozze · 18 richieste senza posto». */
export function riepilogoAssegnazione(r: { liberi: number | null; turniConPosto: number; bozze: number; senzaPosto: number }): string {
  const posti = r.liberi == null ? `Posti senza limite in ${quanti(r.turniConPosto, 'turno', 'turni')}` : `${quanti(r.liberi, 'posto libero', 'posti liberi')} in ${quanti(r.turniConPosto, 'turno', 'turni')}`;
  return `${posti} · ${quanti(r.bozze, 'bozza', 'bozze')} · ${quanti(r.senzaPosto, 'richiesta senza posto', 'richieste senza posto')}`;
}

/** Sul tablet, accanto al corso: «13 liberi · 5 bozze» (posti senza limite: «senza limite · 5 bozze»). */
export function riepilogoBreve(r: { liberi: number | null; bozze: number }): string {
  return `${r.liberi == null ? 'senza limite' : r.liberi === 1 ? '1 libero' : `${r.liberi} liberi`} · ${r.bozze === 1 ? '1 bozza' : `${r.bozze} bozze`}`;
}

/** «Invia 5 proposte…», «Invia 1 proposta…». */
export const testoInvia = (n: number): string => `Invia ${quanti(n, 'proposta', 'proposte')}…`;

/** Che testo parte nell'invio: tutte nuove → «proposta», tutte riconferme → «riconferma», miste → ognuna il suo (nessun testo modificabile). */
export function testoDelloInvio(tipi: ('RICONFERMA' | 'NUOVA')[]): 'proposta' | 'riconferma' | 'misto' {
  const nuove = tipi.filter((t) => t === 'NUOVA').length;
  return nuove === tipi.length ? 'proposta' : nuove === 0 ? 'riconferma' : 'misto';
}

/** Chi occupa un posto, in una lettera: R riconferma (proposta aperta o accettata), P proposta a una richiesta nuova, B bozza. */
export function letteraOccupante(o: { tipo: string; statoProposta: string }): 'R' | 'P' | 'B' {
  if (o.statoProposta === 'BOZZA') return 'B';
  return o.tipo === 'RICONFERMA' ? 'R' : 'P';
}

/** Gli avvisi da mostrare: quelli sui fratelli solo se la campagna ha l'opzione accesa (il server li manda comunque solo allora). */
export function avvisiVisibili<A extends { tipo: string }>(avvisi: A[], fratelliStessoTurno: boolean): A[] {
  return fratelliStessoTurno ? avvisi : avvisi.filter((a) => a.tipo !== 'FRATELLI_ORARI');
}
