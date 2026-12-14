/**
 * Campagne di iscrizione, fase 4 (ADR 0026, brief «campagne-fase-4»): la logica pura di «Posti liberati» (lo scorrimento della
 * graduatoria, variante B «Una persona alla volta»), del pannello della bozza della proposta e dei fogli «Metti in lista
 * d'attesa…», «Rinuncia» e «Chiudi la campagna». Niente Svelte, niente `api`, niente data di oggi (arriva dal chiamante):
 * i conti dei posti, degli avvisi e delle scadenze li fa il server, qui ci sono solo ordine, etichette e controlli dei campi.
 * (Il nome non è `scorrimento.ts`: quel file è già l'ombra al bordo dei contenitori che scorrono di lato.)
 */
import type {
  CanaleCampagna,
  AnteprimaChiusura, AnteprimaRinuncia, EsitoScorrimento, ModoRimborso, PersonaScorrimento, ProponiScorrimento, RigaCodaScorrimento, Scorrimento, TurnoScorrimento,
} from './api';
import { turnoBreve } from './campagne';
import { dataBreve, daIso, GIORNI } from './date';
import { ordinale } from './graduatoria';
import { euroColonna, numeroDa } from './numeri';
import { quanti } from './plurali';

// ── Indirizzo ──

/** `#/campagne/<id>/scorrimento?corso=&richiesta=` (parametri facoltativi); ogni altro indirizzo → null. */
export function leggiIndirizzoScorrimento(hash: string): { id: string; corso: string | null; richiesta: string | null } | null {
  const [percorso, ricerca = ''] = hash.replace(/^#\/?/, '').split('?');
  const parti = percorso.split('/');
  if (parti.length !== 3 || parti[0] !== 'campagne' || !parti[1] || parti[2] !== 'scorrimento') return null;
  const q = new URLSearchParams(ricerca);
  return { id: parti[1], corso: q.get('corso'), richiesta: q.get('richiesta') };
}

/** `#/campagne/<id>/scorrimento`, con `?corso=…&richiesta=…` (in quest'ordine) solo per i valori dati. */
export function indirizzoScorrimento(id: string, o: { corso?: string | null; richiesta?: string | null } = {}): string {
  const q = new URLSearchParams();
  if (o.corso) q.set('corso', o.corso);
  if (o.richiesta) q.set('richiesta', o.richiesta);
  const testo = q.toString();
  return `#/campagne/${id}/scorrimento${testo ? `?${testo}` : ''}`;
}

// ── Parole ──

/** Un giorno nel formato del pannello: «mer 07/07». */
export function giornoNumerico(d: string): string {
  return `${GIORNI[daIso(d.slice(0, 10)).getDay()].slice(0, 3)} ${dataBreve(d).slice(0, 5)}`;
}

/** Un elenco in una frase: «mer 17:00», «mer 17:00 e gio 17:45», «a, b e c». */
export function elenco(voci: string[]): string {
  if (voci.length <= 1) return voci[0] ?? '';
  return `${voci.slice(0, -1).join(', ')} e ${voci[voci.length - 1]}`;
}

/** Il contatore della pagina: «7 da proporre» (la coda cambia mentre si lavora, quindi niente «2 di 7»). */
export const testoContatore = (n: number): string => `${n} da proporre`;

/** Il chip di stato della persona corrente. */
export const statoChip = (p: { saltata: boolean }): string => (p.saltata ? 'Saltata' : 'Da proporre');

/** «Posti» di un turno: «1 posto», «2 posti», «senza limite». */
export const testoPostiTurno = (liberi: number | null): string => (liberi == null ? 'senza limite' : quanti(liberi, 'posto', 'posti'));

/** Sotto il nome: «7 anni», «15ª in graduatoria», «1 volta a settimana», il codice. Le parti senza dato non ci sono. */
export function rigaPersona(p: Pick<PersonaScorrimento, 'eta' | 'posizione' | 'volte' | 'codice'>): string[] {
  return [
    p.eta != null ? quanti(p.eta, 'anno', 'anni') : '',
    `${ordinale(p.posizione)} in graduatoria`,
    `${quanti(p.volte, 'volta', 'volte')} a settimana`,
    p.codice ?? '',
  ].filter(Boolean);
}

// ── I turni con posto della persona corrente ──

/**
 * L'ordine dei turni: prima le sue scelte con posto, per preferenza; poi, con «qualsiasi turno», gli altri turni che ha accettato
 * (per giorno e ora); infine quelli che non aveva scelto (per giorno e ora). Il server li manda già così: si rimette in ordine
 * per non dipendere da lui. L'ingresso non cambia.
 */
export function ordinaTurni<T extends Pick<TurnoScorrimento, 'giornoSettimana' | 'inizio' | 'preferenza' | 'scelto'>>(turni: T[]): T[] {
  const gruppo = (t: T) => (t.preferenza != null ? 0 : t.scelto ? 1 : 2);
  return [...turni].sort((a, b) => gruppo(a) - gruppo(b)
    || (gruppo(a) === 0 ? (a.preferenza ?? 0) - (b.preferenza ?? 0) : 0)
    || a.giornoSettimana - b.giornoSettimana
    || a.inizio.localeCompare(b.inizio));
}

/** Cosa dice la riga di un turno sulla preferenza: «1ª scelta», «Qualsiasi turno», «Non l'aveva scelto». */
export function etichettaScelta(t: Pick<TurnoScorrimento, 'preferenza' | 'scelto'>): string {
  if (t.preferenza != null) return `${ordinale(t.preferenza)} scelta`;
  return t.scelto ? 'Qualsiasi turno' : 'Non l\'aveva scelto';
}

/** Gli avvisi della griglia da scrivere sul turno: il «non scelto» lo dice già l'etichetta, il pieno qui non può esserci. */
export const avvisiDelTurno = (t: Pick<TurnoScorrimento, 'avvisi'>) => t.avvisi.filter((a) => a.tipo !== 'TURNO_NON_SCELTO' && a.tipo !== 'TURNO_PIENO');

/** Il turno è tra quelli che la famiglia non aveva scelto (serve il motivo)? */
export const eNonScelto = (t: Pick<TurnoScorrimento, 'scelto'>): boolean => !t.scelto;

/**
 * La riga «Le sue scelte, mer 17:00 e gio 17:45, sono piene»: solo se nessuno dei turni con posto era tra le sue scelte e ne aveva
 * di piene. Altrimenti `null`.
 */
export function testoSceltePiene(p: Pick<PersonaScorrimento, 'turni' | 'sceltePiene'>): string | null {
  if (!p.sceltePiene.length || p.turni.some((t) => t.scelto)) return null;
  const quando = elenco(p.sceltePiene.map((t) => turnoBreve(t)));
  return p.sceltePiene.length === 1 ? `La sua scelta, ${quando}, è piena` : `Le sue scelte, ${quando}, sono piene`;
}

/** Nel pannello del turno non scelto: «Aveva scelto mer 17:00 e gio 17:45, oggi piene.» */
export function testoAvevaScelto(p: Pick<PersonaScorrimento, 'sceltePiene'>): string {
  if (!p.sceltePiene.length) return 'Non era tra i turni che aveva scelto.';
  return `Aveva scelto ${elenco(p.sceltePiene.map((t) => turnoBreve(t)))}, oggi ${p.sceltePiene.length === 1 ? 'piena' : 'piene'}.`;
}

/** «La proposta scade mer 07/07, dopo 2 giorni per rispondere» (con un gruppo che ha più giorni lo dice). */
export function testoScadenza(p: Pick<PersonaScorrimento, 'scadenzaDiBase' | 'durataGiorni' | 'gruppo'>): string {
  const gruppo = p.gruppo && p.gruppo.giorni === p.durataGiorni ? ` · gruppo ${p.gruppo.nome}` : '';
  return `La proposta scade ${giornoNumerico(p.scadenzaDiBase)}, dopo ${quanti(p.durataGiorni, 'giorno', 'giorni')} per rispondere${gruppo}`;
}

/** Sotto la data del pannello: «Di base 2 giorni dall'invio» (con un gruppo più lungo: «…, come il gruppo Alunni»). */
export function testoDiBase(p: Pick<PersonaScorrimento, 'durataGiorni' | 'gruppo'>): string {
  const gruppo = p.gruppo && p.gruppo.giorni === p.durataGiorni ? `, come il gruppo ${p.gruppo.nome}` : '';
  return `Di base ${quanti(p.durataGiorni, 'giorno', 'giorni')} dall'invio${gruppo}`;
}

// ── A lato: chi viene dopo ──

/** La riga di una persona in «Poi»: «16ª · Delfino Verde · lun 17:45», «18ª · Delfino Verde · scelte piene», «21ª · torna dopo gli altri». */
export function rigaPoi(r: Pick<RigaCodaScorrimento, 'posizione' | 'corso' | 'primaSceltaConPosto' | 'sceltePiene' | 'saltata'>): string {
  if (r.saltata) return `${ordinale(r.posizione)} · torna dopo gli altri`;
  const turno = r.primaSceltaConPosto ? turnoBreve(r.primaSceltaConPosto) : r.sceltePiene ? 'scelte piene' : '';
  return [ordinale(r.posizione), r.corso, turno].filter(Boolean).join(' · ');
}

/** «Poi»: le prime `quante` righe in ordine, quante altre ce ne sono e, in fondo, tutte le saltate. */
export function dividiPoi<R extends Pick<RigaCodaScorrimento, 'saltata'>>(poi: R[], quante = 3): { prossime: R[]; altre: number; saltate: R[] } {
  const attive = poi.filter((r) => !r.saltata);
  return { prossime: attive.slice(0, quante), altre: Math.max(0, attive.length - quante), saltate: poi.filter((r) => r.saltata) };
}

/** «e un'altra persona», «e altre 2 persone». */
export const testoAltre = (n: number): string => (n === 1 ? 'e un\'altra persona' : `e altre ${n} persone`);

/** «Aspettano risposta»: «1 proposta · scade oggi», «2 proposte · 1 scade oggi», «3 proposte». */
export function testoAspettano(a: Scorrimento['aspettano']): string {
  const base = quanti(a.proposte, 'proposta', 'proposte');
  if (a.scadonoOggi <= 0) return base;
  if (a.proposte === 1) return `${base} · scade oggi`;
  return `${base} · ${a.scadonoOggi} ${a.scadonoOggi === 1 ? 'scade' : 'scadono'} oggi`;
}

/** Un turno con posto che nessuno in coda ha scelto: «sab 10:00 · Delfino Verde». */
export const testoSenzaCandidati = (t: Scorrimento['postiSenzaCandidati'][number]): string => `${turnoBreve(t)} · ${t.corso}`;

// ── La bozza della proposta ──

export const MAX_MOTIVO = 300;
export const MAX_NOTA = 300;

/** Il contatore del motivo: «71/300». */
export const contaMotivo = (m: string): string => `${m.length}/${MAX_MOTIVO}`;

/** «1 di 2 turni» finché i turni non sono tutti (`volte` > 1); con un turno solo niente. */
export const avanzamentoTurni = (scelti: number, volte: number): string | null => (volte > 1 ? `${scelti} di ${volte} turni` : null);

/**
 * I turni della bozza dopo «Proponi» su quel turno. Con un turno solo la bozza è quello (si cambia scelta). Con più volte a settimana
 * il turno si aggiunge (già presente: invariati); a bozza piena, l'errore da mostrare. L'ingresso non cambia.
 */
export function turniDopoProponi(scelti: string[], lezioneId: string, volte: number): { turni: string[] } | { errore: string } {
  if (volte <= 1) return { turni: [lezioneId] };
  if (scelti.includes(lezioneId)) return { turni: [...scelti] };
  if (scelti.length < volte) return { turni: [...scelti, lezioneId] };
  return { errore: `Ha già ${volte} turni nella proposta: togline uno prima.` };
}

/** Il pulsante principale del pannello: con l'email «Invia la proposta», a voce «Segna avvisata». */
export const testoPrincipale = (modo: 'EMAIL' | 'A_VOCE'): string => (modo === 'EMAIL' ? 'Invia la proposta' : 'Segna avvisata');

/** Il titolo del pannello: «Proponi un posto a Nina Prova». */
export const titoloPannello = (p: Pick<PersonaScorrimento, 'nome' | 'cognome'>): string => `Proponi un posto a ${p.nome} ${p.cognome}`;

/** Sotto il titolo: «Delfino Verde · 1 volta a settimana · Estate 2027». */
export const sottoPannello = (p: Pick<PersonaScorrimento, 'corso' | 'volte'>, campagna: string): string =>
  [p.corso, `${quanti(p.volte, 'volta', 'volte')} a settimana`, campagna].filter(Boolean).join(' · ');

export interface DatiBozza {
  turni: string[];
  volte: number;
  /** almeno uno dei turni scelti non era tra le sue scelte */
  serveMotivo: boolean;
  motivo: string;
  modo: 'EMAIL' | 'A_VOCE';
  conEmail: boolean;
  scadeIl: string;
  oggi: string;
  canale: string;
  giorno: string;
  /** il testo dell'email è scritto a mano: servono oggetto e testo */
  testoModificato: boolean;
  oggetto: string;
  testo: string;
  nota: string;
}

/** Cosa manca per poter inviare (il primo motivo), oppure `''` se la bozza è pronta. */
export function manca(b: DatiBozza): string {
  if (b.turni.length !== b.volte) return b.volte > 1 ? `Scegli ${b.volte} turni.` : 'Scegli il turno.';
  if (b.serveMotivo) {
    const m = b.motivo.trim();
    if (!m) return 'Scrivi perché proponi questo turno.';
    if (m.length > MAX_MOTIVO) return `Il motivo è al massimo di ${MAX_MOTIVO} caratteri.`;
  }
  if (!b.scadeIl || b.scadeIl < b.oggi) return 'La scadenza non può essere prima di oggi.';
  if (b.modo === 'EMAIL') {
    if (!b.conEmail) return 'Nessun indirizzo email: segna la proposta avvisata a voce.';
    if (b.testoModificato && (!b.oggetto.trim() || !b.testo.trim())) return 'Servono l\'oggetto e il testo del messaggio.';
  } else {
    if (b.canale !== 'TELEFONO' && b.canale !== 'SPORTELLO') return 'Scegli come hai avvisato la famiglia.';
    if (!b.giorno || b.giorno > b.oggi) return 'Il giorno dell\'avviso non può essere nel futuro.';
  }
  if (b.nota.length > MAX_NOTA) return `La nota è al massimo di ${MAX_NOTA} caratteri.`;
  return '';
}

/** Il corpo della chiamata di invio. Il motivo parte solo se serve (con tutti i turni scelti il server lo rifiuta); la scadenza solo se cambiata. */
export function corpoProposta(b: DatiBozza & { scadenzaDiBase: string; soprannumero?: boolean }): ProponiScorrimento {
  const nota = b.nota.trim();
  return {
    turni: [...b.turni],
    modo: b.modo,
    ...(b.modo === 'EMAIL'
      ? (b.testoModificato ? { oggetto: b.oggetto.trim(), testo: b.testo.trim() } : {})
      : { canale: b.canale as 'TELEFONO' | 'SPORTELLO', giorno: b.giorno }),
    ...(b.scadeIl !== b.scadenzaDiBase ? { scadeIl: b.scadeIl } : {}),
    ...(b.serveMotivo ? { motivo: b.motivo.trim() } : {}),
    ...(nota ? { nota } : {}),
    ...(b.soprannumero ? { soprannumero: true } : {}),
  };
}

/** Il corpo dell'anteprima del messaggio (nessun controllo sui posti). */
export function corpoAnteprima(b: Pick<DatiBozza, 'turni' | 'serveMotivo' | 'motivo' | 'scadeIl'>, scadenzaDiBase: string): { turni: string[]; scadeIl?: string; motivo?: string } {
  const motivo = b.serveMotivo ? b.motivo.trim() : '';
  return { turni: [...b.turni], ...(b.scadeIl && b.scadeIl !== scadenzaDiBase ? { scadeIl: b.scadeIl } : {}), ...(motivo ? { motivo } : {}) };
}

/** Il messaggio nella card dopo l'invio: «Proposta inviata a Chiara Prova per Nina · scade mer 07/07». Con l'email non partita è un avviso. */
export function testoEsitoProposta(e: EsitoScorrimento): { tipo: 'ok' | 'avviso'; testo: string } {
  const chi = e.destinatari.join(' e ');
  const scade = `scade ${giornoNumerico(e.scadeIl)}`;
  if (e.modo === 'A_VOCE') return { tipo: 'ok', testo: `Avvisata a voce${chi ? ` (${chi})` : ''} per ${e.nome} · ${scade}` };
  if (e.email === 'INVIATA') return { tipo: 'ok', testo: `Proposta inviata a ${chi} per ${e.nome} · ${scade}` };
  return { tipo: 'avviso', testo: `Proposta registrata per ${e.nome} · ${scade}\nL'email non è partita: avvisa la famiglia a voce o per telefono.` };
}

// ── «Metti in lista d'attesa…» ──

/**
 * I turni da segnare di partenza: le preferenze non rifiutate, nell'ordine in cui le ha date; con «qualsiasi turno» tutti i turni
 * del corso validi (meno quelli rifiutati). `tutti` sono i turni del corso nel periodo.
 */
export function turniPerAttesa(r: { preferenze: { lezioneId: string }[]; turniEsclusi: { lezioneId: string }[]; qualsiasiTurno: boolean }, tutti: { lezioneId: string }[]): string[] {
  const esclusi = new Set(r.turniEsclusi.map((t) => t.lezioneId));
  const base = r.qualsiasiTurno || !r.preferenze.length ? tutti : r.preferenze;
  return base.map((t) => t.lezioneId).filter((id) => !esclusi.has(id));
}

/** «Aspetta fino al» di partenza: l'ultimo giorno del periodo della campagna, se non è già passato; altrimenti vuoto. */
export const finoAlProposto = (fineCampagna: string | null, oggi: string): string => (fineCampagna && fineCampagna >= oggi ? fineCampagna : '');

/** Il foglio dell'attesa si può salvare? Almeno un turno; «fino al» vuoto o non prima di oggi; nota fino a 300. */
export function attesaValida(turni: string[], finoAl: string, oggi: string, nota: string): boolean {
  return turni.length > 0 && (!finoAl || finoAl >= oggi) && nota.length <= MAX_NOTA;
}

/** Il messaggio dopo l'attesa: «Nina Prova è in lista d'attesa fino al 10/06.» */
export const testoEsitoAttesa = (nome: string, finoAl: string): string =>
  `${nome} è in lista d'attesa${finoAl ? ` fino al ${dataBreve(finoAl).slice(0, 5)}` : ''}.`;

// ── «Rinuncia» con il rimborso ──

/** La frase del rimborso proposto: «Recesso al 40%: 60,00 € su 150,00 € pagati»; con la regola spenta o niente pagato lo dice. */
export function testoProposto(a: Pick<AnteprimaRinuncia, 'regolaAccesa' | 'percentuale' | 'pagato' | 'proposto'>): string {
  if (!a.regolaAccesa) return `Nessuna regola di recesso accesa: rimborso proposto ${euroColonna(0)}.`;
  if (a.pagato <= 0) return `Non ha pagato niente: rimborso proposto ${euroColonna(0)}.`;
  return `Recesso al ${a.percentuale}%: ${euroColonna(a.proposto)} su ${euroColonna(a.pagato)} pagati.`;
}

/** Dove va il rimborso, a parole. */
export const testoDoveVa = (modo: ModoRimborso): string =>
  modo === 'BORSELLINO' ? 'nel borsellino' : modo === 'DENARO' ? 'da restituire in denaro' : 'a scelta';

/** Cosa succede all'iscrizione: già iniziata finisce il giorno della rinuncia, altrimenti si toglie (l'abbonamento finisce il giorno prima). */
export function testoIscrizione(a: Pick<AnteprimaRinuncia, 'iscrizioneIniziata' | 'ultimoGiorno'>): string {
  const giorno = a.ultimoGiorno ? ` (ultimo giorno ${dataBreve(a.ultimoGiorno)})` : '';
  return a.iscrizioneIniziata ? `L'iscrizione è già iniziata: finisce il giorno della rinuncia${giorno}.` : `L'iscrizione non è ancora iniziata: si toglie${giorno}.`;
}

export interface DatiRinuncia {
  anteprima: AnteprimaRinuncia;
  canale: CanaleCampagna;
  giorno: string;
  oggi: string;
  nota: string;
  /** l'importo scritto a mano; vuoto = quello proposto */
  importo: string;
  motivoImporto: string;
  modo: 'BORSELLINO' | 'DENARO' | '';
}

/** L'importo finale: quello scritto, se c'è, altrimenti il proposto. `null` se il testo non è un importo. */
export function importoFinale(d: Pick<DatiRinuncia, 'importo' | 'anteprima'>): number | null {
  if (!d.importo.trim()) return d.anteprima.proposto;
  const n = numeroDa(d.importo);
  return n == null ? null : Math.round(n * 100) / 100;
}

/** L'importo è stato cambiato rispetto al proposto? */
export const importoCorretto = (d: Pick<DatiRinuncia, 'importo' | 'anteprima'>): boolean => {
  const n = importoFinale(d);
  return n != null && Math.abs(n - d.anteprima.proposto) >= 0.005;
};

/** Cosa manca per registrare la rinuncia, oppure `''`. */
export function mancaRinuncia(d: DatiRinuncia): string {
  if (!['SPORTELLO', 'TELEFONO', 'EMAIL', 'MODULO'].includes(d.canale)) return 'Scegli come ha avvisato.';
  if (!d.giorno || d.giorno > d.oggi) return 'Il giorno non può essere nel futuro.';
  if (d.nota.length > MAX_NOTA) return `La nota è al massimo di ${MAX_NOTA} caratteri.`;
  const n = importoFinale(d);
  if (n == null) return 'Scrivi un importo valido.';
  if (n < 0 || n > d.anteprima.pagato + 0.005) return `L'importo va da ${euroColonna(0)} a ${euroColonna(d.anteprima.pagato)}.`;
  if (importoCorretto(d)) {
    if (!d.anteprima.puoCorreggere) return 'Per cambiare l\'importo serve il permesso «Cambiare l\'importo proposto».';
    if (!d.motivoImporto.trim()) return 'Scrivi il motivo della correzione.';
  }
  if (d.anteprima.modo === 'A_SCELTA' && n > 0 && !d.modo) return 'Scegli dove va il rimborso.';
  return '';
}

/** Il corpo della chiamata. `importo` resta fuori se è il proposto; il modo parte solo con «a scelta» e un importo da rimborsare. */
export function corpoRinuncia(d: DatiRinuncia): { canale: DatiRinuncia['canale']; giorno: string; nota: string | null; rimborso: { importo?: number; nota?: string; modo?: 'BORSELLINO' | 'DENARO' } } {
  const n = importoFinale(d) ?? 0;
  const corretto = importoCorretto(d);
  return {
    canale: d.canale,
    giorno: d.giorno,
    nota: d.nota.trim() || null,
    rimborso: {
      ...(corretto ? { importo: n, nota: d.motivoImporto.trim() } : {}),
      ...(d.anteprima.modo === 'A_SCELTA' && n > 0 && d.modo ? { modo: d.modo } : {}),
    },
  };
}

/** Il messaggio dopo la rinuncia: «Nina Prova ha rinunciato: rimborso 60,00 € nel borsellino.» */
export function testoEsitoRinuncia(nome: string, d: Pick<DatiRinuncia, 'anteprima' | 'importo' | 'modo'>): string {
  const n = importoFinale(d) ?? 0;
  if (n <= 0) return `${nome} ha rinunciato: nessun rimborso.`;
  const modo = d.anteprima.modo === 'A_SCELTA' ? (d.modo || 'BORSELLINO') : d.anteprima.modo;
  return `${nome} ha rinunciato: rimborso ${euroColonna(n)} ${testoDoveVa(modo)}.`;
}

// ── «Chiudi la campagna» ──

/** Si può chiudere solo senza proposte aperte né accettate. */
export const puoChiudere = (a: Pick<AnteprimaChiusura, 'proposteAperte'>): boolean => a.proposteAperte.length === 0;

/** Quante richieste vanno in attesa e quante si chiudono, secondo la scelta. */
export function effettoChiusura(a: Pick<AnteprimaChiusura, 'rimaste'>, rimaste: 'ATTESA' | 'CHIUDI'): { inAttesa: number; chiuse: number } {
  const { nuoveInGraduatoria, nuoveScadute, riconferme } = a.rimaste;
  return rimaste === 'ATTESA'
    ? { inAttesa: nuoveInGraduatoria + nuoveScadute, chiuse: riconferme }
    : { inAttesa: 0, chiuse: nuoveInGraduatoria + nuoveScadute + riconferme };
}

/** La frase sotto la scelta: «12 vanno in lista d'attesa, 3 si chiudono.» */
export function testoEffettoChiusura(e: { inAttesa: number; chiuse: number }): string {
  const parti = [e.inAttesa ? `${e.inAttesa} ${e.inAttesa === 1 ? 'va' : 'vanno'} in lista d'attesa` : '', e.chiuse ? `${e.chiuse} ${e.chiuse === 1 ? 'si chiude' : 'si chiudono'}` : ''].filter(Boolean);
  return parti.length ? `${parti.join(', ')}.` : 'Nessuna richiesta rimasta.';
}

/** Il messaggio dopo la chiusura. */
export function testoEsitoChiusura(nome: string, e: { inAttesa: number; chiuse: number }): string {
  return `Campagna «${nome}» chiusa. ${testoEffettoChiusura(e)}`;
}

// ── La pagina della campagna ──

/**
 * Cosa offre la pagina della campagna aperta per lo scorrimento e la chiusura: «Apri i posti liberati» se la coda ha qualcuno
 * (e si può leggere), «Chiudi la campagna…» se il server lo permette. Il primo è il pulsante principale della fase; con entrambi la
 * chiusura è il pulsante secondo.
 */
export function offerteFineCampagna(c: { stato: string; azioni: { scorrimento?: boolean; chiudi?: boolean } }, daProporre: number | null, puoLeggere: boolean): { scorrimento: boolean; chiudi: boolean } {
  if (c.stato !== 'APERTA') return { scorrimento: false, chiudi: false };
  return { scorrimento: puoLeggere && (daProporre == null ? !!c.azioni.scorrimento : daProporre > 0), chiudi: !!c.azioni.chiudi };
}
