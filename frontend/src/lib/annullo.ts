/**
 * Gli annullamenti con motivo (ADR 0031): la logica del foglio «Annulla…» e della pagina Impostazioni › Annullamenti.
 * Il titolo della domanda, le regole del motivo per ogni ambito, il corpo della richiesta e la riga dello storico.
 */
import { dataBreve, dataDi } from './date';
import { euroColonna } from './numeri';

/** Cosa si annulla: ogni ambito ha le sue voci di motivo. */
export type Ambito = 'PAGAMENTO' | 'ADDEBITO' | 'RICEVUTA' | 'ABBONAMENTO' | 'TESSERAMENTO' | 'CERTIFICATO';

export const AMBITI: Ambito[] = ['PAGAMENTO', 'ADDEBITO', 'RICEVUTA', 'ABBONAMENTO', 'TESSERAMENTO', 'CERTIFICATO'];

/** Il nome breve dell'ambito: sulle etichette dei tipi (tag, chip) delle impostazioni. */
export const NOME_AMBITO: Record<Ambito, string> = {
  PAGAMENTO: 'Pagamento',
  ADDEBITO: 'Addebito',
  RICEVUTA: 'Ricevuta',
  ABBONAMENTO: 'Abbonamento',
  TESSERAMENTO: 'Tesseramento',
  CERTIFICATO: 'Certificato',
};

/** Al massimo quanti caratteri ha il testo libero del motivo. */
export const MAX_TESTO = 300;
/** Da quanti caratteri compare il contatore (prima non serve). */
export const SOGLIA_CONTATORE = 250;

/** Il motivo è obbligatorio per i soldi (pagamento, addebito, ricevuta); per le registrazioni della scheda è facoltativo. */
export const motivoObbligatorio = (a: Ambito): boolean => a === 'PAGAMENTO' || a === 'ADDEBITO' || a === 'RICEVUTA';

/** Per il certificato non c'è «Altro» né testo: un testo a mano potrebbe contenere dati sulla salute. */
export const ammetteTesto = (a: Ambito): boolean => a !== 'CERTIFICATO';

/** Il pulsante rosso del foglio: il verbo e l'oggetto. */
export const PULSANTE_ANNULLO: Record<Ambito, string> = {
  PAGAMENTO: 'Annulla il pagamento',
  ADDEBITO: "Annulla l'addebito",
  RICEVUTA: 'Annulla la ricevuta',
  ABBONAMENTO: "Annulla l'abbonamento",
  TESSERAMENTO: 'Annulla il tesseramento',
  CERTIFICATO: 'Annulla il certificato',
};

/** Una voce da proporre a chi annulla (`GET /api/annullamenti/motivi?ambito=`). */
export interface VoceScelta {
  id: string;
  testo: string;
  /** la voce «Altro»: chiede di scrivere il motivo */
  conTesto: boolean;
}

/** Cosa ha scelto chi annulla: la voce (null = nessuna) e il testo libero. */
export interface Scelta {
  motivoId: string | null;
  testo: string;
}

/** Il corpo della richiesta di annullo. */
export interface CorpoAnnullo {
  motivoId: string | null;
  testo: string | null;
}

/** «2026-11-12» (o un istante ISO) → «12/11». */
export function giornoMese(s: string): string {
  const [, m, g] = s.slice(0, 10).split('-');
  return `${g}/${m}`;
}

/** I dati che riconoscono la registrazione da annullare, per la domanda nel titolo. */
export interface DatiAnnullo {
  /** pagamento e addebito */
  importo?: number;
  /** pagamento: il metodo («Contanti»); si scrive minuscolo, come in tutta la scheda */
  metodo?: string;
  /** pagamento: il giorno («2026-11-12») */
  data?: string;
  /** addebito, abbonamento: cosa è («Cuffia e occhialini») */
  descrizione?: string;
  /** ricevuta: il numero («2026-0042») */
  numero?: string;
  /** ricevuta: «ricevuta» (di partenza) o «fattura» */
  documento?: string;
  /** tesseramento: la stagione («2026/27») */
  stagione?: string;
  /** certificato: la scadenza («2026-11-12») */
  scadenza?: string;
}

/**
 * La domanda del titolo del foglio, con i dati che riconoscono la registrazione:
 * «Annullare il pagamento di 45,00 €, contanti, 12/11?», «Annullare la ricevuta 2026-0042?», «Annullare il tesseramento 2026/27?».
 * Gli importi hanno sempre due decimali (si leggono insieme ad altri importi); un dato che manca si salta.
 */
export function titoloAnnullo(ambito: Ambito, d: DatiAnnullo = {}): string {
  const pezzi = (...p: (string | false | undefined | null)[]) => p.filter(Boolean).join(', ');
  switch (ambito) {
    case 'PAGAMENTO': {
      const cosa = d.importo != null ? `il pagamento di ${euroColonna(d.importo)}` : 'il pagamento';
      const resto = pezzi(d.metodo?.toLowerCase(), d.data && giornoMese(d.data));
      return `Annullare ${cosa}${resto ? `, ${resto}` : ''}?`;
    }
    case 'ADDEBITO': {
      const nome = d.descrizione ? ` «${d.descrizione}»` : '';
      return `Annullare l'addebito${nome}${d.importo != null ? ` di ${euroColonna(d.importo)}` : ''}?`;
    }
    case 'RICEVUTA':
      return `Annullare la ${d.documento ?? 'ricevuta'}${d.numero ? ` ${d.numero}` : ''}?`;
    case 'ABBONAMENTO':
      return `Annullare l'abbonamento${d.descrizione ? ` ${d.descrizione}` : ''}?`;
    case 'TESSERAMENTO':
      return `Annullare il tesseramento${d.stagione ? ` ${d.stagione}` : ''}?`;
    case 'CERTIFICATO':
      return `Annullare il certificato${d.scadenza ? ` con scadenza ${giornoMese(d.scadenza)}` : ''}?`;
  }
}

/** La voce scelta tra quelle proposte, se c'è ancora. */
export const voceScelta = (voci: VoceScelta[], s: Scelta): VoceScelta | null => voci.find((v) => v.id === s.motivoId) ?? null;

/** Chiede di scrivere il motivo: la voce scelta è «Altro» (mai per il certificato). */
export const chiedeTesto = (ambito: Ambito, voci: VoceScelta[], s: Scelta): boolean => ammetteTesto(ambito) && !!voceScelta(voci, s)?.conTesto;

/**
 * Perché non si può ancora annullare (un testo da mostrare in forma di aiuto), o `null` se la scelta è a posto.
 * - obbligatorio: senza voce non si annulla; facoltativo: senza voce va bene;
 * - «Altro» chiede il testo (non vuoto, al massimo 300 caratteri);
 * - il certificato non ha testo.
 */
export function erroreScelta(ambito: Ambito, voci: VoceScelta[], s: Scelta): string | null {
  const voce = voceScelta(voci, s);
  if (!voce) return motivoObbligatorio(ambito) ? 'Scegli il motivo.' : null;
  if (!chiedeTesto(ambito, voci, s)) return null;
  const testo = s.testo.trim();
  if (!testo) return 'Scrivi il motivo.';
  if (testo.length > MAX_TESTO) return `Il motivo è troppo lungo (al massimo ${MAX_TESTO} caratteri).`;
  return null;
}

/** Si può annullare: la scelta è a posto. */
export const sceltaValida = (ambito: Ambito, voci: VoceScelta[], s: Scelta): boolean => erroreScelta(ambito, voci, s) === null;

/**
 * Il corpo della richiesta: `{motivoId, testo}`. Il testo parte solo con «Altro» (altrimenti è `null`, anche se si era
 * scritto qualcosa prima di cambiare voce); senza voce (motivo facoltativo) tutto `null`.
 */
export function corpoAnnullo(ambito: Ambito, voci: VoceScelta[], s: Scelta): CorpoAnnullo {
  const voce = voceScelta(voci, s);
  if (!voce) return { motivoId: null, testo: null };
  return { motivoId: voce.id, testo: chiedeTesto(ambito, voci, s) ? s.testo.trim() : null };
}

/** Il contatore dei caratteri compare solo vicino al limite. */
export const mostraContatore = (testo: string): boolean => testo.length >= SOGLIA_CONTATORE;

/** Quello che si legge sotto una registrazione annullata della scheda. */
export interface DatiStorico {
  /** istante dell'annullo (o data) */
  annullatoIl: string;
  /** chi ha annullato; senza (annulli vecchi) non si scrive */
  annullatoDa?: string | null;
  /** la copia del testo della voce scelta */
  motivoVoce?: string | null;
  /** il testo libero, con «Altro» (o il motivo scritto a mano prima delle voci) */
  motivoTesto?: string | null;
  /** annullato a catena da un'altra registrazione */
  automatico?: boolean;
  /** a catena con cosa («il pagamento», «l'abbonamento»): al posto di chi ha annullato, se il dato lo dice */
  conCosa?: string | null;
  /** «annullata» per la ricevuta, la registrazione e la sospensione */
  femminile?: boolean;
}

/** Il motivo in una riga: la voce, con il testo libero dopo i due punti; un annullo vecchio ha solo il testo. */
export function motivoInRiga(d: Pick<DatiStorico, 'motivoVoce' | 'motivoTesto'>): string {
  const voce = d.motivoVoce?.trim();
  const testo = d.motivoTesto?.trim();
  if (voce && testo) return `${voce}: ${testo}`;
  return voce || testo || '';
}

/**
 * La riga dello storico: «annullato il 12/11 da Giulia Rossi · Persona sbagliata». A catena «annullato il 12/11 con il
 * pagamento · Importo sbagliato» (al posto di chi ha annullato, se si sa con cosa; con il solo testo della causa: la voce
 * di sistema «Pagamento annullato» è già nelle parole) o, se non si sa, «annullato in automatico il 12/11». Senza motivo
 * (facoltativo) la riga finisce con la data o con chi.
 */
export function rigaStorico(d: DatiStorico): string {
  const verbo = d.femminile ? 'annullata' : 'annullato';
  const giorno = giornoMese(dataDi(d.annullatoIl));
  const chi = !d.automatico && d.annullatoDa ? ` da ${d.annullatoDa}` : '';
  const conCosa = d.automatico && d.conCosa;
  const quando = conCosa ? `${verbo} il ${giorno} con ${d.conCosa}` : d.automatico ? `${verbo} in automatico il ${giorno}` : `${verbo} il ${giorno}${chi}`;
  const motivo = conCosa ? (d.motivoTesto?.trim() ?? '') : motivoInRiga(d);
  return motivo ? `${quando} · ${motivo}` : quando;
}

/** I campi dell'annullo come li mandano pagamenti, addebiti e ricevute (DTO di ADR 0031). */
export interface CampiAnnullo {
  annullatoIl?: string | null;
  annullatoDa?: string | null;
  motivoVoce?: string | null;
  motivoTesto?: string | null;
  /** il testo libero di prima: un annullo vecchio ha solo questo */
  motivoAnnullamento?: string | null;
  annulloAutomatico?: boolean;
}

/**
 * La riga sotto una registrazione annullata, o `null` se non lo è. `conCosa` dice con cosa si annulla a catena
 * («il pagamento» per le ricevute); `femminile` per la ricevuta. Un annullo vecchio (solo il testo libero) si legge come prima.
 */
export function storicoDi(c: CampiAnnullo, opzioni: { femminile?: boolean; conCosa?: string | null } = {}): string | null {
  if (!c.annullatoIl) return null;
  return rigaStorico({
    annullatoIl: c.annullatoIl,
    annullatoDa: c.annullatoDa,
    motivoVoce: c.motivoVoce,
    motivoTesto: c.motivoTesto ?? (c.motivoVoce ? null : c.motivoAnnullamento),
    automatico: c.annulloAutomatico,
    femminile: opzioni.femminile,
    conCosa: opzioni.conCosa,
  });
}

/**
 * Con cosa si è annullato a catena un addebito: «l'abbonamento» o «il tesseramento» solo se la voce è quella di sistema della
 * cascata («Abbonamento annullato», «Tesseramento annullato»). Le rate chiuse dal recesso (voce «Recesso») hanno la stessa origine
 * ma non sono annullate con l'abbonamento: lì non si dice niente («annullato in automatico il … · Recesso»).
 */
export function conCosaAddebito(origine: string, motivoVoce?: string | null): string | null {
  if (origine === 'ABBONAMENTO' && motivoVoce === 'Abbonamento annullato') return "l'abbonamento";
  if (origine === 'TESSERAMENTO' && motivoVoce === 'Tesseramento annullato') return 'il tesseramento';
  return null;
}

/** La riga della conseguenza del foglio, corta, con il resto nel fumetto «i». */
export interface RigaConseguenza {
  testo: string;
  dettaglio?: string;
}

/** Cosa succede oltre all'annullo, per ambito (dove serve): `undefined` se non c'è niente da dire. */
export function conseguenzaAnnullo(ambito: Ambito, d: { contanti?: boolean } = {}): RigaConseguenza | undefined {
  switch (ambito) {
    case 'PAGAMENTO':
      return {
        testo: 'Si annullano anche le sue ricevute.',
        dettaglio: d.contanti ? 'Se i contanti erano già in una cassa chiusa, escono dalla cassa di oggi: la chiusura già fatta non cambia.' : 'Gli addebiti pagati tornano da pagare.',
      };
    case 'RICEVUTA':
      return { testo: 'Il numero resta usato.', dettaglio: 'La ricevuta resta, barrata, con il motivo. Il pagamento non cambia.' };
    case 'ABBONAMENTO':
    case 'TESSERAMENTO':
      return { testo: 'Si annullano anche gli addebiti non pagati.', dettaglio: 'Se ci sono già dei pagamenti non si può annullare: si annullano prima quelli.' };
    default:
      return undefined;
  }
}

// ── Certificato «non più valido» (ADR 0031: uno stato, non un annullamento) ──

export type PercheNonValido = 'SOSPESO' | 'REVOCATO';

export const PERCHE_NON_VALIDO: { id: PercheNonValido; nome: string }[] = [
  { id: 'SOSPESO', nome: 'Sospeso' },
  { id: 'REVOCATO', nome: 'Revocato' },
];

/** Perché non si può ancora segnare: manca la data, è prima del rilascio, manca la causa. `null` se è tutto a posto. */
export function erroreNonValido(b: { dal: string; perche: PercheNonValido | null; rilasciatoIl?: string | null }): string | null {
  if (!b.dal) return 'Indica da quando non vale più.';
  if (b.rilasciatoIl && b.dal < b.rilasciatoIl) return `La data è prima del rilascio (${dataBreve(b.rilasciatoIl)}).`;
  if (!b.perche) return 'Scegli se è sospeso o revocato.';
  return null;
}

/** La pillola del certificato segnato: «Non più valido dal 03/12/2026». */
export const pillolaNonValido = (dal: string): string => `Non più valido dal ${dataBreve(dal)}`;

/** Sotto la pillola: «sospeso · segnato il 04/12/2026 da Giulia Rossi» (chi e quando, se si sanno). */
export function rigaNonValido(c: { nonValidoPerche?: PercheNonValido | null; nonValidoSegnatoIl?: string | null; nonValidoSegnatoDa?: string | null }): string {
  const perche = c.nonValidoPerche ? c.nonValidoPerche.toLowerCase() : '';
  const quando = c.nonValidoSegnatoIl ? `segnato il ${dataBreve(dataDi(c.nonValidoSegnatoIl))}${c.nonValidoSegnatoDa ? ` da ${c.nonValidoSegnatoDa}` : ''}` : '';
  return [perche, quando].filter(Boolean).join(' · ');
}

// ── Impostazioni › Annullamenti ───────────────────────────────────────────

/** Fino a quando si può annullare un pagamento. */
export type LimitePagamenti = 'SEMPRE' | 'GIORNATA' | 'CHIUSURA_CASSA';

export const LIMITI: { id: LimitePagamenti; nome: string }[] = [
  { id: 'SEMPRE', nome: 'Sempre' },
  { id: 'GIORNATA', nome: 'In giornata' },
  { id: 'CHIUSURA_CASSA', nome: 'Fino alla chiusura della cassa' },
];

/**
 * Le etichette dei tipi a cui vale una voce, nell'ordine di sempre: «Tutti i tipi» quando vale per tutti e sei, altrimenti
 * i nomi (la voce `ambiti` è un elenco senza ordine).
 */
export function etichetteAmbiti(ambiti: Ambito[]): string[] {
  const set = new Set(ambiti);
  if (AMBITI.every((a) => set.has(a))) return ['Tutti i tipi'];
  return AMBITI.filter((a) => set.has(a)).map((a) => NOME_AMBITO[a]);
}

/** Tra gli ambiti c'è il certificato: la voce non può chiedere un testo. */
export const conCertificato = (ambiti: Ambito[]): boolean => ambiti.includes('CERTIFICATO');

/** Aggiunge o toglie un ambito, restando nell'ordine di sempre. */
export function alternaAmbito(ambiti: Ambito[], a: Ambito): Ambito[] {
  const set = new Set(ambiti);
  if (set.has(a)) set.delete(a);
  else set.add(a);
  return AMBITI.filter((x) => set.has(x));
}

/** Una voce dell'elenco delle impostazioni (`GET /api/impostazioni/motivi-annullamento`). */
export interface VoceMotivo {
  id: string;
  testo: string;
  ambiti: Ambito[];
  conTesto: boolean;
  /** «Altro» richiesto dal sistema (pagamento, addebito, ricevuta): si rinomina, non si elimina né si spegne */
  diSistema: boolean;
  ordine: number;
  attivo: boolean;
  eliminabile: boolean;
  motivoBlocco: string | null;
}

/** Il corpo per creare o modificare una voce. */
export interface NuovaVoceMotivo {
  testo: string;
  ambiti: Ambito[];
  conTesto: boolean;
  attivo: boolean;
}

/**
 * La bozza di una voce è da salvare: ha un testo (al massimo 80 caratteri) e almeno un tipo; con il certificato non
 * chiede il testo.
 */
export function erroreVoce(b: { testo: string; ambiti: Ambito[]; conTesto: boolean }): string | null {
  const testo = b.testo.trim();
  if (!testo) return 'Scrivi il testo della voce.';
  if (testo.length > 80) return 'Il testo è troppo lungo (al massimo 80 caratteri).';
  if (!b.ambiti.length) return 'Scegli almeno un tipo.';
  if (b.conTesto && conCertificato(b.ambiti)) return 'Per il certificato non si scrive un motivo.';
  return null;
}

/** Il corpo da mandare: con il certificato «chiede un testo» è sempre spento. */
export function corpoVoce(b: { testo: string; ambiti: Ambito[]; conTesto: boolean }, attivo: boolean): NuovaVoceMotivo {
  return { testo: b.testo.trim(), ambiti: AMBITI.filter((a) => b.ambiti.includes(a)), conTesto: b.conTesto && !conCertificato(b.ambiti), attivo };
}
