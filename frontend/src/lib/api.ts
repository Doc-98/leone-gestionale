/**
 * Client delle API del backend. Sessione con cookie HttpOnly (gestito dal browser);
 * per le richieste che modificano dati si rimanda il token CSRF letto dal cookie XSRF-TOKEN.
 */

import type { Ambito, CorpoAnnullo, LimitePagamenti, NuovaVoceMotivo, VoceMotivo, VoceScelta } from './annullo';
import { urlCsvAnnullamenti, urlElencoAnnullamenti, type ElencoAnnullamenti, type FiltriAnnullamenti } from './annullamenti';
import type { StatoCampagna, StatoRichiesta as StatoRichiestaCampagna } from './campagne';

/** Codice di un ruolo: i quattro di sistema o uno creato dagli admin. */
export type Ruolo = string;

/** Cosa può fare un ruolo (ADR 0010). L'ambito per impianto lo controlla il server. */
export type Permesso =
  | 'TURNI' | 'PIANIFICAZIONE' | 'APPROVAZIONI' | 'ORE_STAFF' | 'ANAGRAFICHE_STAFF'
  | 'PIANO_MODIFICA' | 'ISCRIZIONI' | 'CAMPAGNE' | 'PRESENZE' | 'LIVELLI'
  | 'CLIENTI' | 'CLIENTI_ESSENZIALE' | 'PROMEMORIA' | 'BRACCIALETTI' | 'GOLDEN_PASS' | 'SCONTI' | 'PAGAMENTI' | 'PAGAMENTI_FLESSIBILI' | 'PAGAMENTI_ANNULLA' | 'ANNULLA_SENZA_LIMITE' | 'ANNULLAMENTI_ELENCO' | 'BORSELLINO' | 'BORSELLINO_RIMBORSI'
  | 'REGOLE_TORNELLO' | 'RUOLI' | 'ACCOUNT' | 'DISPOSITIVI' | 'IMPOSTAZIONI';

export interface DispositivoAttivo {
  id: string;
  nome: string;
  postazione: string | null;
  impiantoId: string | null;
}

export interface Me {
  accountId: string;
  personaId: string;
  email: string;
  nome: string;
  cognome: string;
  ruoli: { ruolo: Ruolo; impiantoId: string | null; /** il nome del ruolo com'è scritto (maiuscole comprese), se il server lo manda */ nome?: string }[];
  permessi: Permesso[];
  admin: boolean;
  /** password temporanea: prima di tutto va cambiata */
  deveCambiarePassword: boolean;
  /** se questo browser è un dispositivo registrato attivo della società (ADR 0036) */
  dispositivo?: DispositivoAttivo | null;
  /** se la società richiede un dispositivo registrato anche per la scheda completa */
  richiediDispositivoSchedaCompleta?: boolean;
  /** se l'operatore ha impostato un PIN personale per il cambio rapido (ADR 0040) */
  haPin?: boolean;
  /** minuti di inattività prima del blocco automatico sui dispositivi registrati (0 = spento) */
  bloccoInattivitaMinuti?: number;
}

export interface Account {
  id: string;
  personaId: string;
  nome: string;
  cognome: string;
  email: string;
  attivo: boolean;
  deveCambiarePassword: boolean;
  ultimoAccesso: string | null;
  creatoIl: string;
  ruoli: { ruolo: string; impiantoId: string | null }[];
  haPin?: boolean;
}

/** La password temporanea si vede una volta sola. */
export interface PasswordTemporanea {
  accountId: string;
  email: string;
  password: string;
}

export type TipoScadenza = 'CERTIFICATO' | 'CERTIFICATO_MANCANTE' | 'ABBONAMENTO' | 'CARNET' | 'TESSERAMENTO' | 'TESSERAMENTO_MANCANTE' | 'PAGAMENTO';

export interface VoceScadenza {
  tipo: TipoScadenza;
  personaId: string;
  nome: string;
  cognome: string;
  eta: number | null;
  descrizione: string;
  corso: string | null;
  stagione: string | null;
  scadenza: string | null;
  /** giorni alla scadenza: negativo = già scaduto; null = senza data */
  giorni: number | null;
  riferimento: string;
  email: string | null;
  ultimoPromemoria: string | null;
  /** solo per i pagamenti scaduti: quanto resta da pagare */
  importo: number | null;
}

export interface Scadenze {
  oggi: string;
  entro: number;
  certificati: VoceScadenza[];
  abbonamenti: VoceScadenza[];
  tesseramento: VoceScadenza[];
  /** pagamenti scaduti e non saldati, uno per persona */
  pagamenti: VoceScadenza[];
  postaConfigurata: boolean;
}

export type StatoEmail = 'INVIATA' | 'NON_INVIATA' | 'SENZA_EMAIL' | 'ERRORE';

export interface EmailBreve {
  id: string;
  personaId: string | null;
  destinatario: string | null;
  oggetto: string;
  testo: string;
  stato: StatoEmail;
  errore: string | null;
  creataIl: string;
}

export type TipoPromemoria = 'CERTIFICATO' | 'ABBONAMENTO' | 'TESSERAMENTO' | 'TESSERAMENTO_MANCANTE' | 'PAGAMENTO';

export interface RegolaPromemoria {
  id: string;
  tipo: TipoPromemoria;
  giorni: number;
  maxInvii: number | null;
  attivo: boolean;
  oggetto: string;
  testo: string;
}

export interface PaginaPromemoria {
  regole: RegolaPromemoria[];
  ultimeEmail: EmailBreve[];
  postaConfigurata: boolean;
  orario: string;
  /** ha il permesso «Promemoria email» (modifiche e invio); senza, la pagina è in sola lettura */
  modificabile?: boolean;
}

export interface PaginaRuoli {
  permessi: { codice: Permesso; gruppo: string; nome: string; descrizione: string; potere: boolean }[];
  ruoli: {
    codice: string;
    nome: string;
    descrizione: string | null;
    diSistema: boolean;
    modificabile: boolean;
    /** false solo per i ruoli di sistema; `motivoBlocco` dice perché */
    eliminabile: boolean;
    motivoBlocco: string | null;
    /** Ha almeno una persona: l'eliminazione chiede la finestra con il sostituto. */
    eliminazionePesante: boolean;
    permessi: Permesso[];
    persone: { assegnazioneId: string; accountId: string; personaId: string; nome: string; cognome: string; email: string; impiantoId: string | null; dal: string }[];
  }[];
  account: { accountId: string; personaId: string; nome: string; cognome: string; email: string; attivo: boolean }[];
  impianti: { id: string; nome: string }[];
}

export interface PersonaBreve {
  id: string;
  nome: string;
}

export interface Turno {
  id: string;
  data: string; // YYYY-MM-DD
  inizio: string; // HH:mm[:ss]
  fine: string;
  ore: number;
  impiantoId: string;
  /** null = la postazione è stata eliminata: il turno resta nello storico, con il nome copiato in `postazione` (ADR 0030) */
  postazioneId: string | null;
  mansione: string;
  postazione: string;
  stato: 'PIANIFICATO' | 'ANNULLATO';
  note: string | null;
  /** Negli elenchi con più persone; null = turno scoperto. Nei «miei turni» è sempre null. */
  persona: PersonaBreve | null;
}

export interface TurnoInput {
  postazioneId: string;
  data: string;
  inizio: string;
  fine: string;
  personaId: string | null;
  note?: string | null;
  /** Il coordinatore ha visto l'avviso (es. turni accavallati della stessa persona) e conferma. */
  forza?: boolean;
}


export interface Postazione {
  id: string;
  nome: string;
  mansione: string;
  impiantoId: string;
  mansioneId?: string;
  /** Riservata a un sesso (es. lo spogliatoio femminile); null = chiunque. */
  soloSesso?: Sesso | null;
  spazioId?: string | null;
  /** quante ore a settimana va coperta (null = non indicato) */
  oreSettimanali?: number | null;
}

/** Una persona dello staff, con il sesso dell'anagrafica (per le postazioni riservate). */
export interface PersonaStaff extends PersonaBreve {
  sesso: Sesso | null;
}

export interface RigaModello {
  id: string;
  postazioneId: string;
  postazione: string;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  persona: PersonaBreve | null;
}

export interface Modello {
  id: string;
  impiantoId: string;
  nome: string;
  validoDal: string;
  validoAl: string | null;
  righe: RigaModello[];
}

export interface EsitoGenerazione {
  creati: number;
  scoperti: number;
  giaPresenti: number;
  /** turni non creati perché l'impianto è chiuso (calendario della stagione) */
  chiusi: number;
  avvisi: string[];
}

export interface Impianto {
  id: string;
  nome: string;
}

export interface Spazio {
  id: string;
  impiantoId: string;
  nome: string;
  tipo: string;
}

export interface PostazioneGestione {
  id: string;
  mansioneId: string;
  nome: string;
  spazioId: string | null;
  ordine: number;
  attiva: boolean;
  soloSesso: Sesso | null;
  /** quante ore a settimana va coperta (null = non indicato) */
  oreSettimanali: number | null;
  /** Solo dove si ha ANAGRAFICHE_STAFF nell'impianto; altrimenti null/assenti (ADR 0030). */
  eliminabile?: boolean | null;
  motivoBlocco?: string | null;
  /** Ha turni futuri, richieste aperte o righe nelle settimane tipo: l'eliminazione chiede la finestra con le conseguenze. */
  eliminazionePesante?: boolean | null;
  /** Turni che restano nello storico se la si elimina. */
  turni?: number | null;
  turniFuturi?: number | null;
}

export interface Mansione {
  id: string;
  impiantoId: string;
  codice: string;
  nome: string;
  voceFoglioOre: string | null;
  postazioni: PostazioneGestione[];
  /** chi coordina il gruppo di staff e ne vede le ore (ADR 0022) */
  coordinatori: PersonaBreve[];
  eliminabile?: boolean | null;
  motivoBlocco?: string | null;
  /** Ha postazioni o turni. */
  eliminazionePesante?: boolean | null;
  turni?: number | null;
}

/** Cosa succede eliminando una postazione (`GET /api/staff/postazioni/{id}/eliminazione`). */
export interface EliminazionePostazione {
  nome: string;
  pesante: boolean;
  bloccata: boolean;
  motivoBlocco: string | null;
  turniPassati: number;
  turniFuturi: number;
  turniFuturiAssegnati: number;
  richiesteAperte: number;
  righeSettimaneTipo: number;
  conseguenze: string[];
}

/** Cosa succede eliminando una mansione (`GET /api/staff/mansioni/{id}/eliminazione`). */
export interface EliminazioneMansione {
  nome: string;
  pesante: boolean;
  bloccata: boolean;
  motivoBlocco: string | null;
  postazioni: number;
  nomiPostazioni: string[];
  turniPassati: number;
  turniFuturi: number;
  turniFuturiAssegnati: number;
  richiesteAperte: number;
  righeSettimaneTipo: number;
  tariffe: number;
  coordinatori: number;
  /** Nomi di chi resterebbe senza gruppi (non vedrebbe più le ore dello staff); assente = nessuno. */
  coordinatoriSenzaGruppi?: string[];
  conseguenze: string[];
}

/** Cosa succede eliminando un ruolo (`GET /api/ruoli/{codice}/eliminazione?sostituto=`). */
export interface EliminazioneRuolo {
  ruolo: string;
  pesante: boolean;
  bloccata: boolean;
  motivoBlocco: string | null;
  persone: number;
  giaSostituto: number;
  senzaRuoli: number;
  assegnazioniPassate: number;
  conseguenze: string[];
}

export interface Tariffa {
  id: string;
  mansioneId: string;
  mansione: string;
  persona: PersonaBreve | null;
  euroOra: number;
  dal: string;
  al: string | null;
}

export interface RigaInput {
  postazioneId: string;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  personaId: string | null;
}

export interface ModelloInput {
  impiantoId: string;
  nome: string;
  validoDal: string;
  validoAl: string | null;
  copiaDa?: string | null;
}

// ── Piano vasca ──────────────────────────────────────────────────────────

export type TipoCorso = 'SCUOLA_NUOTO' | 'ACQUATICITA' | 'AGONISMO' | 'MASTER' | 'ACQUAGYM' | 'CURRICOLARE' | 'NUOTO_LIBERO' | 'ALTRO';
export type TipoEvento = 'GARA' | 'LEZIONE_PRIVATA' | 'LEZIONE_PROVA' | 'CHIUSURA' | 'ALTRO';
export type StatoOccorrenza = 'REGOLARE' | 'SPOSTATA_QUI' | 'SALTATA' | 'SPOSTATA_VIA' | 'CHIUSO' | 'ANNULLATO';

export interface SpazioPiano {
  id: string;
  impiantoId: string;
  nome: string;
  tipo: string;
  padreId: string | null;
  /** per le corsie: in quante corsie è divisa la vasca in questo assetto (5 o 6) */
  assetto: number | null;
}

export interface Occorrenza {
  chiave: string;
  tipo: 'LEZIONE' | 'EVENTO';
  categoria: TipoCorso | TipoEvento;
  /** colore del corso «#RRGGBB», se ce l'ha */
  colore: string | null;
  titolo: string;
  dettaglio: string | null;
  data: string;
  inizio: string;
  fine: string;
  spazi: string[];
  istruttore: PersonaBreve | null;
  stato: StatoOccorrenza;
  nota: string | null;
  lezioneId: string | null;
  corsoId: string | null;
  eventoId: string | null;
  eccezioneId: string | null;
  dataOriginale: string | null;
  conflitti: string[];
  /** turni dei corsi: iscritti attivi in quella data e posti (null = senza limite) */
  iscritti: number | null;
  posti: number | null;
  /** posti tenuti dalle riconferme di una campagna aperta, finché la famiglia risponde (0 o assente = nessuno) */
  postiTenuti?: number;
}

/** Una fascia della giornata in una vasca, con l'assetto delle corsie (5 o 6). */
export interface FasciaOraria {
  id: string;
  vascaId: string;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  assetto: number | null;
  validaDal: string;
  validaAl: string | null;
}

export interface Iscritto {
  iscrizioneId: string;
  personaId: string;
  nome: string;
  cognome: string;
  dataNascita: string | null;
  eta: number | null;
  dal: string;
  al: string | null;
  presente: boolean | null;
}

/** Una persona in lista d'attesa per un turno pieno; i contatti sono gli indirizzi a cui va l'avviso. */
export interface VoceAttesa {
  id: string;
  personaId: string;
  nome: string;
  cognome: string;
  dataNascita: string | null;
  eta: number | null;
  aggiuntaIl: string;
  note: string | null;
  /** l'ultimo avviso: quando, se a voce (telefonata) e il giorno entro cui rispondere */
  avvisataIl: string | null;
  avvisoAVoce: boolean;
  rispostaEntro: string | null;
  /** avvisata e senza risposta: resta in lista, ma il posto si propone al prossimo */
  senzaRispostaIl: string | null;
  confermaChiestaIl: string | null;
  /** ha detto che aspetta ancora */
  confermataIl: string | null;
  posizione: number;
  contatti: string[];
  /** nata da un passaggio di livello durante l'anno: viene prima degli altri */
  passaggio: boolean;
  /** da una campagna (fase 4): la richiesta, il codice di domanda e «aspetta fino al»; assenti nei server più vecchi */
  daCampagna?: boolean;
  richiestaId?: string | null;
  codiceDomanda?: string | null;
  finoAl?: string | null;
}
/** Un turno del corso con i posti: liberi negativi = soprannumero; liberoDal = primo giorno con un posto (null = mai). */
export interface TurnoPosti {
  lezioneId: string;
  corsoId: string;
  corso: string;
  /** categoria del corso (SCUOLA_NUOTO…) e colore del livello */
  tipo: string | null;
  colore: string | null;
  etaDa: number | null;
  etaA: number | null;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  posti: number | null;
  occupati: number;
  liberi: number | null;
  liberoDal: string | null;
  inAttesa: number;
  attesa: VoceAttesa[];
}
export interface PaginaAttesa {
  oggi: string;
  societa: string;
  /** giorni per rispondere a un avviso (impostazione della società) */
  giorniRisposta: number;
  turni: TurnoPosti[];
  storico: EventoAttesa[];
}
export type TipoEventoAttesa = 'AGGIUNTA' | 'AVVISATA' | 'AVVISATA_A_VOCE' | 'SENZA_RISPOSTA' | 'CONFERMA_CHIESTA' | 'CONFERMATA' | 'ISCRITTA' | 'RINUNCIA' | 'ENTRATA_ALTROVE' | 'USCITA';
/** Una riga dello storico delle liste d'attesa. */
export interface EventoAttesa {
  quando: string;
  tipo: TipoEventoAttesa;
  personaId: string;
  nome: string;
  cognome: string;
  corso: string;
  giornoSettimana: number;
  inizio: string;
  da: string | null;
}
export interface ConfermeChieste {
  inviate: number;
  nonInviate: number;
  daChiamare: string[];
}
export interface InAttesa {
  attesaId: string;
  lezioneId: string;
  corsoId: string;
  corso: string;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  aggiuntaIl: string;
  posizione: number;
  liberi: number | null;
}
export interface CambioFatto {
  iscrizione: Iscritto;
  corsoPrima: string;
  corsoDopo: string;
  corsoCambiato: boolean;
}
type Chi = { personaId?: string; nuovaPersona?: { nome: string; cognome: string; dataNascita: string | null } };

/** Abbinamento del telefono come lettore NFC del PC (ADR 0017). */
export interface AbbinamentoLettore {
  id: string;
  token: string;
  codice: string;
  scadeIl: string;
}
export interface LettureLettore {
  letture: { numero: number; codice: string; letta: string }[];
  telefonoVistoIl: string | null;
}

export interface ElencoIscritti {
  lezioneId: string;
  corsoId: string;
  corso: string;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  data: string;
  siTiene: boolean;
  posti: number | null;
  /** posti tenuti dalle riconferme di una campagna aperta nel giorno chiesto (0 o assente = nessuno) */
  postiTenuti?: number;
  iscritti: Iscritto[];
  puoSegnarePresenze: boolean;
  puoIscrivere: boolean;
}

export interface PersonaScheda {
  id: string;
  nome: string;
  cognome: string;
  dataNascita: string | null;
}

export interface PersonaRicerca extends PersonaScheda {
  email: string | null;
  telefono: string | null;
}

export interface RisultatoRicercaPersone {
  risultati: PersonaRicerca[];
  totale: number;
  limite: number;
  offset: number;
}

export type FiltroElencoClienti = 'tutti' | 'attivi' | 'debito' | 'certificato' | 'minori';

export interface VoceElencoClienti {
  id: string;
  nome: string;
  cognome: string;
  dataNascita: string | null;
  eta: number | null;
  email: string | null;
  telefono: string | null;
  attivo: boolean;
  certificatoStato: 'VALIDO' | 'SCADUTO' | 'ASSENTE';
  tesserato: boolean;
  debito: number;
}

export interface ElencoClienti {
  risultati: VoceElencoClienti[];
  totale: number;
  limite: number;
  offset: number;
}

export interface ResocontoPromemoriaBatch {
  inviati: number;
  registrati: number;
  senzaEmail: number;
  falliti: number;
}

export interface Piano {
  da: string;
  a: string;
  spazi: SpazioPiano[];
  fasce: FasciaOraria[];
  occorrenze: Occorrenza[];
  impiantiGestiti: string[];
  /** dove si gestiscono le iscrizioni (segreteria, coordinatori) */
  impiantiIscrizioni: string[];
}

export interface Lezione {
  id: string;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  validaDal: string;
  validaAl: string | null;
  spazi: string[];
  /** il primo istruttore del turno (compatibilità) */
  istruttore: PersonaBreve | null;
  /** chi tiene il turno: uno o più, dal parco del corso; vuoto = l'istruttore del corso */
  istruttori: PersonaBreve[];
  /** ogni settimana, oppure una volta al mese nella stessa posizione del mese della prima data */
  cadenza: Cadenza;
  posti: number | null;
  /** iscritti di oggi */
  iscritti: number;
  /** persone in lista d'attesa */
  inAttesa: number;
  /** già cominciato: toglierlo lo termina da domani (lo storico resta); altrimenti si elimina */
  iniziato: boolean;
}

export type Cadenza = 'SETTIMANALE' | 'MENSILE';

export interface Corso {
  id: string;
  impiantoId: string;
  nome: string;
  tipo: TipoCorso;
  livello: string | null;
  etaDa: number | null;
  etaA: number | null;
  /** il primo del parco */
  istruttore: PersonaBreve | null;
  /** il parco istruttori: chi lavora per questo corso */
  istruttori: PersonaBreve[];
  note: string | null;
  attivo: boolean;
  colore: string | null;
  lezioni: Lezione[];
  /** il corso in cui si passa dopo questo (ADR 0026) */
  livelloSuccessivoId: string | null;
}

/** Livelli (ADR 0026): un turno di un corso che ha un livello successivo, con gli esiti già dati. */
export interface TurnoLivelli {
  lezioneId: string;
  corsoId: string;
  corso: string;
  colore: string | null;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  successivoId: string;
  successivo: string;
  coloreSuccessivo: string | null;
  iscritti: number;
  passano: number;
  continuano: number;
  /** l'utente insegna in questo turno */
  mio: boolean;
}

export interface PaginaLivelli {
  stagioneId: string;
  stagione: string;
  riferimento: string;
  /** ha il permesso «Livelli»: vede i turni di tutti */
  tutti: boolean;
  turni: TurnoLivelli[];
}

export type EsitoLivello = 'PASSA' | 'CONTINUA';

export interface BambinoLivelli {
  iscrizioneId: string;
  personaId: string;
  nome: string;
  cognome: string;
  eta: number | null;
  esito: EsitoLivello | null;
  /** passato di livello durante l'anno: in attesa di un posto nel livello nuovo (posizione migliore tra i turni) */
  passaggio: { id: string; decisoIl: string; posizione: number | null } | null;
}

export interface DettaglioLivelli {
  stagioneId: string;
  stagione: string;
  turno: TurnoLivelli;
  bambini: BambinoLivelli[];
}

export interface CorsoInput {
  impiantoId: string;
  nome: string;
  tipo: TipoCorso;
  livello: string | null;
  etaDa: number | null;
  etaA: number | null;
  /** il parco istruttori (il primo è quello del corso) */
  istruttori: string[];
  note: string | null;
  attivo: boolean;
  colore: string | null;
  livelloSuccessivoId: string | null;
}

/** Un collegamento tra livelli: il corso e quello in cui si passa dopo (null = nessuno). ADR 0033. */
export interface Collegamento {
  corsoId: string;
  successivoId: string | null;
}
/** Il salvataggio di più collegamenti di un impianto insieme (tutti o nessuno). Cambiano solo i corsi elencati. */
export interface PercorsiInput {
  impiantoId: string;
  collegamenti: Collegamento[];
}
/** La risposta: i collegamenti di tutti i corsi dell'impianto (anche spenti) dopo il salvataggio, in ordine di nome. */
export interface PercorsiSalvati {
  impiantoId: string;
  collegamenti: Collegamento[];
}

export interface LezioneInput {
  giornoSettimana: number;
  inizio: string;
  fine: string;
  validaDal: string;
  validaAl: string | null;
  spazi: string[];
  istruttori: string[];
  cadenza?: Cadenza;
  posti: number | null;
}

export interface Evento {
  id: string;
  impiantoId: string;
  tipo: TipoEvento;
  titolo: string;
  data: string;
  dataFine: string | null;
  inizio: string;
  fine: string;
  spazi: string[];
  istruttore: PersonaBreve | null;
  note: string | null;
  annullato: boolean;
}

export interface EventoInput {
  impiantoId: string;
  tipo: TipoEvento;
  titolo: string;
  data: string;
  dataFine: string | null;
  inizio: string;
  fine: string;
  spazi: string[];
  istruttoreId: string | null;
  note: string | null;
}

export interface EccezioneInput {
  data: string;
  tipo: 'SALTATA' | 'SPOSTATA';
  nuovaData?: string | null;
  nuovoInizio?: string | null;
  nuovoFine?: string | null;
  motivo?: string | null;
}

/** Dopo una modifica al piano: le sovrapposizioni che si sono create (avvisi, non errori). */
export interface Esito<T> {
  valore: T;
  avvisi: string[];
}

export type TipoRichiesta = 'CAMBIO_ORARIO' | 'SOSTITUZIONE' | 'SCAMBIO';
export type StatoRichiesta = 'IN_ATTESA_COLLEGA' | 'IN_ATTESA_APPROVAZIONE' | 'APPROVATA' | 'RESPINTA' | 'ANNULLATA';

export interface Richiesta {
  id: string;
  tipo: TipoRichiesta;
  stato: StatoRichiesta;
  turno: Turno;
  turnoCollega: Turno | null;
  richiedente: PersonaBreve;
  collega: PersonaBreve | null;
  nuovoInizio: string | null;
  nuovoFine: string | null;
  messaggio: string | null;
  creataIl: string;
  decisaIl: string | null;
  notaDecisione: string | null;
  /** il coordinatore che ha proposto la sostituzione al collega: accettandola è già approvata (ADR 0022) */
  propostaDa: PersonaBreve | null;
}

/** A chi proporre una sostituzione: occupato = il turno che ha già in quell'orario («09:00–12:00 · Atrio»), null se è libero. */
export interface Candidato {
  persona: PersonaBreve;
  occupato: string | null;
}

export interface NuovaRichiesta {
  tipo: TipoRichiesta;
  turnoId: string;
  collegaId?: string | null;
  turnoCollegaId?: string | null;
  nuovoInizio?: string | null;
  nuovoFine?: string | null;
  messaggio?: string | null;
}

export interface VoceRiepilogo {
  mansione: string;
  euroOra: number | null;
  ore: number;
  compenso: number;
}

export interface RigaRiepilogo {
  persona: PersonaBreve;
  turni: number;
  ore: number;
  compenso: number;
  tariffaMancante: boolean;
  voci: VoceRiepilogo[];
  /** il gruppo di staff (la mansione) in cui ha fatto più ore */
  gruppoId: string | null;
  gruppo: string | null;
}

/** Un gruppo di staff nel mese (ADR 0022). */
export interface GruppoRiepilogo {
  id: string;
  nome: string;
  coordinatori: string[];
  persone: number;
  ore: number;
  compenso: number;
  turniScoperti: number;
  tariffeMancanti: number;
  /** la mansione non c'è più: i suoi turni restano nei mesi passati (ADR 0030) */
  eliminato?: boolean;
}

export interface Riepilogo {
  mese: string;
  righe: RigaRiepilogo[];
  totaleOre: number;
  totaleCompenso: number;
  turniScoperti: number;
  /** i gruppi visibili (vuoto nel riepilogo personale) */
  gruppi: GruppoRiepilogo[];
  /** Ha «Ore dello staff» ma ha smesso di coordinare l'ultima mansione: non vede nessun gruppo (campo assente = falso). */
  senzaGruppi?: boolean;
}

export class NonAutenticato extends Error {}
export class ErroreApi extends Error {
  constructor(
    public status: number,
    messaggio: string,
    /** Qualcosa di insolito ma permesso (es. due turni accavallati): si può ripetere con «forza». */
    public avviso = false,
    /** Un codice stabile che il server aggiunge ad alcuni errori (es. `TURNO_PIENO`): si riconosce il caso senza cercare nel testo. */
    public codice: string | null = null,
    /** Il corpo dell'errore com'è arrivato: i dati in più di alcuni 409 (`peggiorano`, `lezioneId`). */
    public dati: Record<string, unknown> | null = null,
  ) {
    super(messaggio);
  }
}

/** Quante richieste scenderebbero di posizione: il 409 `POSIZIONI_PEGGIORANO` (campagne, fase 2). `null` se l'errore è un altro. */
export function ePeggiorano(e: unknown): number | null {
  if (!(e instanceof ErroreApi) || e.status !== 409 || e.codice !== 'POSIZIONI_PEGGIORANO') return null;
  const n = e.dati?.peggiorano;
  if (typeof n === 'number') return n;
  return Number(/\d+/.exec(e.message)?.[0] ?? 0);
}

/** Un 409 con questo `codice` (campagne: `GIA_RICHIESTA`, `HA_RICONFERMA`, `TURNO_PIENO`, `SENZA_EMAIL`…). */
export const eCodice = (e: unknown, codice: string): e is ErroreApi => e instanceof ErroreApi && e.status === 409 && e.codice === codice;

/**
 * Il turno è al completo? Il server (409) manda `codice: "TURNO_PIENO"`; se il codice manca (un server più vecchio) si
 * continua a cercare «al completo» nel testo.
 */
export function eTurnoPieno(e: unknown): e is ErroreApi {
  if (!(e instanceof ErroreApi) || e.status !== 409) return false;
  return e.codice != null ? e.codice === 'TURNO_PIENO' : e.message.includes('al completo');
}

/** Versamento o spesa oltre i contanti attesi: avviso (409) che si può confermare registrando comunque (ADR 0035). */
export function eOltreAttesi(e: unknown): e is ErroreApi {
  return e instanceof ErroreApi && e.avviso && e.codice === 'CASSA_OLTRE_ATTESI';
}

/** L'errore è un avviso che l'utente può confermare? */
export function eAvviso(e: unknown): e is ErroreApi {
  return e instanceof ErroreApi && e.avviso;
}

function leggiCookie(nome: string): string | undefined {
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${nome}=`))
    ?.slice(nome.length + 1);
}

// ── La cassa di questo computer ───────────────────────────────────────

const CHIAVE_CASSA = 'leone:cassa';

/**
 * Con una cassa per postazione ogni computer dice di quale cassa è (ADR 0018, parte 11): la scelta resta su questo
 * dispositivo, per tutti gli account, e va con ogni richiesta (intestazione X-Cassa). Senza, la cassa principale.
 */
export function cassaDelComputer(): string | null {
  try {
    return localStorage.getItem(CHIAVE_CASSA);
  } catch {
    return null;
  }
}

export function scegliCassaDelComputer(id: string | null) {
  try {
    if (id) localStorage.setItem(CHIAVE_CASSA, id);
    else localStorage.removeItem(CHIAVE_CASSA);
  } catch {
    /* niente memoria: i pagamenti vanno nella principale */
  }
}

async function richiesta<T>(metodo: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const cassa = cassaDelComputer();
  if (cassa) headers['X-Cassa'] = cassa;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    // anche la richiesta del token CSRF può trovare il server spento: è lo stesso errore «non risponde»
    if (metodo !== 'GET') {
      if (!leggiCookie('XSRF-TOKEN')) await fetch('/api/auth/csrf', { credentials: 'same-origin' });
      const token = leggiCookie('XSRF-TOKEN');
      if (token) headers['X-XSRF-TOKEN'] = decodeURIComponent(token);
    }
    res = await fetch(path, { method: metodo, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ErroreApi(0, 'Il server non risponde. Controlla la connessione.');
  }
  if (res.status === 401 && path !== '/api/auth/login') throw new NonAutenticato('Sessione scaduta.');
  const dati = leggiJson(await res.text());
  if (!res.ok) throw new ErroreApi(res.status, dati?.detail ?? messaggioDiStato(res.status), dati?.avviso === true, typeof dati?.codice === 'string' ? dati.codice : null, dati ?? null);
  return dati as T;
}

/** Il corpo della risposta come JSON; una pagina d'errore (es. HTML di un proxy) vale come corpo vuoto. */
function leggiJson(testo: string): { detail?: string; avviso?: boolean; codice?: string; [altro: string]: unknown } | undefined {
  if (!testo) return undefined;
  try {
    return JSON.parse(testo);
  } catch {
    return undefined;
  }
}

function messaggioDiStato(status: number): string {
  if (status === 403) return 'Non hai i permessi per questa operazione.';
  if (status === 502 || status === 503 || status === 504) return 'Il server non risponde. Riprova tra poco.';
  return `Errore ${status}`;
}

// ── Ricevute ──────────────────────────────────────────────────────────

export type TipoSerie = 'RICEVUTA' | 'FATTURA';
export type RiparteSerie = 'STAGIONE' | 'ANNO' | 'MAI';

export interface ImpostazioniRicevute {
  intestata: 'PAGANTE' | 'BENEFICIARIO';
  codiciFiscali: boolean;
  bollo: boolean;
  bolloSoglia: number;
  bolloImporto: number;
  dicitura: string | null;
  firma: boolean;
  dopo: 'CHIEDI' | 'STAMPA' | 'NIENTE';
  email: boolean;
  famiglia: 'CHIEDI' | 'FAMIGLIA' | 'PERSONA';
}

export interface SerieRicevute {
  id: string;
  nome: string;
  tipo: TipoSerie;
  attiva: boolean;
  formato: string;
  cifre: number;
  riparte: RiparteSerie;
  prossimoNumero: number | null;
  /** il periodo in corso (es. «2026/27») e quante ricevute ha */
  periodo: string;
  emesse: number;
  /** il numero della prossima ricevuta */
  prossima: string;
  /** solo per chi ha il permesso «Impostazioni»: se si può eliminare adesso (mai emessa una ricevuta) e, se no, perché */
  eliminabile?: boolean | null;
  motivoBlocco?: string | null;
  /** è l'ultima serie accesa di ricevute: serve al sistema, non si spegne né si elimina */
  richiesta?: boolean;
}

export interface ModificaSerieRicevute {
  nome: string;
  attiva: boolean;
  formato: string;
  cifre: number;
  riparte: RiparteSerie;
  prossimoNumero: number | null;
}

export interface PaginaRicevute {
  impostazioni: ImpostazioniRicevute;
  serie: SerieRicevute[];
  /** cosa manca ai dati della società perché l'intestazione sia completa */
  mancaIntestazione: string[];
}

export interface SoggettoRicevuta {
  id: string;
  nome: string;
  cognome: string;
  codiceFiscale: string | null;
  indirizzo: string | null;
  dataNascita: string | null;
  email: string | null;
}

export interface Ricevuta {
  id: string;
  numero: string;
  serieId: string;
  serie: string;
  tipo: TipoSerie;
  data: string;
  pagamentoId: string;
  intestatario: SoggettoRicevuta;
  beneficiari: SoggettoRicevuta[];
  righe: { addebitoId: string; personaId: string; descrizione: string; per: string; importo: number }[];
  totale: number;
  metodi: string;
  bollo: number | null;
  dicitura: string | null;
  creataIl: string;
  annullataIl: string | null;
  /** il testo libero di prima (annulli vecchi); i nuovi hanno `motivoVoce` e, con «Altro», `motivoTesto` */
  motivoAnnullamento: string | null;
  /** chi ha annullato (nome), la voce scelta e il testo libero (ADR 0031); `annulloAutomatico`: annullata col suo pagamento */
  annullatoDa?: string | null;
  motivoVoce?: string | null;
  motivoTesto?: string | null;
  annulloAutomatico?: boolean;
  sostituitaDa: string | null;
  sostituitaDaNumero: string | null;
  stampataIl: string | null;
  inviataIl: string | null;
  inviataA: string | null;
}

export const api = {
  /** per la pagina di accesso, senza accesso: il nome della società e se è la demo */
  ambiente: () => richiesta<{ societa: string; demo: boolean }>('GET', '/api/ambiente'),
  me: () => richiesta<Me>('GET', '/api/me'),
  login: (email: string, password: string) => richiesta<Me>('POST', '/api/auth/login', { email, password }),
  logout: () => richiesta<void>('POST', '/api/auth/logout'),
  turniMiei: (da: string, a: string) => richiesta<Turno[]>('GET', `/api/turni/miei?da=${da}&a=${a}`),
  turniTutti: (da: string, a: string) => richiesta<Turno[]>('GET', `/api/turni?da=${da}&a=${a}`),
  turniStaff: (da: string, a: string) => richiesta<Turno[]>('GET', `/api/turni/staff?da=${da}&a=${a}`),
  creaTurno: (t: TurnoInput) => richiesta<Turno>('POST', '/api/turni', t),
  modificaTurno: (id: string, t: TurnoInput) => richiesta<Turno>('PUT', `/api/turni/${id}`, t),
  annullaTurno: (id: string) => richiesta<Turno>('POST', `/api/turni/${id}/annulla`),
  postazioni: () => richiesta<Postazione[]>('GET', '/api/staff/postazioni'),
  personale: () => richiesta<PersonaStaff[]>('GET', '/api/staff/persone'),
  colleghi: () => richiesta<PersonaBreve[]>('GET', '/api/staff/colleghi'),
  modelli: () => richiesta<Modello[]>('GET', '/api/modelli'),
  creaModello: (m: ModelloInput) => richiesta<Modello>('POST', '/api/modelli', m),
  modificaModello: (id: string, m: ModelloInput) => richiesta<Modello>('PUT', `/api/modelli/${id}`, m),
  eliminaModello: (id: string) => richiesta<void>('DELETE', `/api/modelli/${id}`),
  aggiungiRiga: (id: string, r: RigaInput) => richiesta<Modello>('POST', `/api/modelli/${id}/righe`, r),
  modificaRiga: (id: string, rigaId: string, r: RigaInput) => richiesta<Modello>('PUT', `/api/modelli/${id}/righe/${rigaId}`, r),
  togliRiga: (id: string, rigaId: string) => richiesta<Modello>('DELETE', `/api/modelli/${id}/righe/${rigaId}`),
  impianti: () => richiesta<Impianto[]>('GET', '/api/staff/impianti'),
  spazi: () => richiesta<Spazio[]>('GET', '/api/staff/spazi'),
  mansioni: () => richiesta<Mansione[]>('GET', '/api/staff/mansioni'),
  creaMansione: (impiantoId: string, nome: string, voceFoglioOre: string | null) =>
    richiesta<Mansione>('POST', '/api/staff/mansioni', { impiantoId, nome, voceFoglioOre }),
  modificaMansione: (id: string, nome: string, voceFoglioOre: string | null, coordinatori?: string[]) =>
    richiesta<Mansione>('PUT', `/api/staff/mansioni/${id}`, { nome, voceFoglioOre, coordinatori: coordinatori ?? null }),
  creaPostazione: (mansioneId: string, nome: string, spazioId: string | null, soloSesso: Sesso | null = null, oreSettimanali: number | null = null) =>
    richiesta<PostazioneGestione>('POST', `/api/staff/mansioni/${mansioneId}/postazioni`, { nome, spazioId, soloSesso, oreSettimanali }),
  modificaPostazione: (id: string, nome: string, spazioId: string | null, attiva: boolean, soloSesso: Sesso | null, oreSettimanali: number | null) =>
    richiesta<{ postazione: PostazioneGestione; turniFuturi: number }>('PUT', `/api/staff/postazioni/${id}`, { nome, spazioId, attiva, soloSesso, oreSettimanali }),
  eliminazionePostazione: (id: string) => richiesta<EliminazionePostazione>('GET', `/api/staff/postazioni/${id}/eliminazione`),
  eliminaPostazione: (id: string, pesante = false) => richiesta<void>('DELETE', `/api/staff/postazioni/${id}${pesante ? '?pesante=true' : ''}`),
  eliminazioneMansione: (id: string) => richiesta<EliminazioneMansione>('GET', `/api/staff/mansioni/${id}/eliminazione`),
  eliminaMansione: (id: string, pesante = false) => richiesta<void>('DELETE', `/api/staff/mansioni/${id}${pesante ? '?pesante=true' : ''}`),
  /** `ids` = TUTTE le postazioni di un impianto nel nuovo ordine (il server rifiuta un elenco parziale). */
  ordinaPostazioni: (ids: string[]) => richiesta<Mansione[]>('PUT', '/api/staff/postazioni/ordine', { ids }),
  tariffe: () => richiesta<Tariffa[]>('GET', '/api/staff/tariffe'),
  nuovaTariffa: (t: { mansioneId: string; personaId: string | null; euroOra: number; dal: string }) => richiesta<Tariffa>('POST', '/api/staff/tariffe', t),
  correggiTariffa: (id: string, euroOra: number, al: string | null) => richiesta<Tariffa>('PUT', `/api/staff/tariffe/${id}`, { euroOra, al }),
  vociFoglioOre: () => richiesta<string[]>('GET', '/api/foglio-ore/voci'),
  urlFoglioOreMio: (mese: string) => `/api/foglio-ore/mio?mese=${mese}`,
  urlFoglioOrePersona: (personaId: string, mese: string) => `/api/foglio-ore/persone/${personaId}?mese=${mese}`,
  urlFogliOreTutti: (mese: string, gruppo?: string | null) => `/api/foglio-ore/tutti?mese=${mese}${gruppo ? `&gruppo=${gruppo}` : ''}`,
  piano: (da: string, a: string) => richiesta<Piano>('GET', `/api/piano?da=${da}&a=${a}`),
  corsi: () => richiesta<Corso[]>('GET', '/api/corsi'),
  creaCorso: (c: CorsoInput) => richiesta<Corso>('POST', '/api/corsi', c),
  modificaCorso: (id: string, c: CorsoInput) => richiesta<Corso>('PUT', `/api/corsi/${id}`, c),
  /** Salva insieme più collegamenti tra livelli (409 `LIVELLI_IN_TONDO` se girerebbero in tondo). */
  salvaPercorsi: (input: PercorsiInput) => richiesta<PercorsiSalvati>('PUT', '/api/corsi/percorsi', input),
  aggiungiLezione: (corsoId: string, l: LezioneInput) => richiesta<Esito<Lezione>>('POST', `/api/corsi/${corsoId}/lezioni`, l),
  /** Più turni dello stesso corso: tutti o nessuno. */
  aggiungiLezioni: (corsoId: string, lezioni: LezioneInput[]) =>
    richiesta<Esito<Lezione[]>>('POST', `/api/corsi/${corsoId}/lezioni/gruppo`, { lezioni }),
  modificaLezione: (id: string, l: LezioneInput) => richiesta<Esito<Lezione>>('PUT', `/api/lezioni/${id}`, l),
  togliLezione: (id: string) => richiesta<void>('DELETE', `/api/lezioni/${id}`),
  aggiungiEccezione: (lezioneId: string, e: EccezioneInput) => richiesta<Esito<string>>('POST', `/api/lezioni/${lezioneId}/eccezioni`, e),
  togliEccezione: (id: string) => richiesta<void>('DELETE', `/api/eccezioni/${id}`),
  evento: (id: string) => richiesta<Evento>('GET', `/api/eventi/${id}`),
  creaEvento: (e: EventoInput) => richiesta<Esito<Evento>>('POST', '/api/eventi', e),
  modificaEvento: (id: string, e: EventoInput) => richiesta<Esito<Evento>>('PUT', `/api/eventi/${id}`, e),
  annullaEvento: (id: string) => richiesta<Evento>('POST', `/api/eventi/${id}/annulla`),
  /** Il calendario della stagione: le chiusure di tutto l'impianto e dove le si può modificare. */
  chiusure: (da: string, a: string) => richiesta<{ impiantiGestiti: string[]; chiusure: Evento[] }>('GET', `/api/chiusure?da=${da}&a=${a}`),
  fasce: () => richiesta<FasciaOraria[]>('GET', '/api/fasce'),
  creaFasce: (f: { vascaId: string; giorni: number[]; inizio: string; fine: string; assetto: number | null; validaDal: string; validaAl: string | null }) =>
    richiesta<FasciaOraria[]>('POST', '/api/fasce', f),
  modificaFascia: (id: string, f: { inizio: string; fine: string; validaDal: string; validaAl: string | null }) =>
    richiesta<{ fascia: FasciaOraria; turniAggiornati: number }>('PUT', `/api/fasce/${id}`, f),
  cambiaAssetto: (id: string, assetto: number) => richiesta<{ fascia: FasciaOraria; turniAggiornati: number }>('POST', `/api/fasce/${id}/assetto`, { assetto }),
  eliminaFascia: (id: string) => richiesta<void>('DELETE', `/api/fasce/${id}`),
  iscritti: (lezioneId: string, data: string) => richiesta<ElencoIscritti>('GET', `/api/lezioni/${lezioneId}/iscritti?data=${data}`),
  iscrivi: (lezioneId: string, i: { personaId?: string; nuovaPersona?: { nome: string; cognome: string; dataNascita: string | null }; dal: string; forza?: boolean }) =>
    richiesta<Iscritto>('POST', `/api/lezioni/${lezioneId}/iscritti`, i),
  terminaIscrizione: (id: string, al: string) => richiesta<void>('POST', `/api/iscrizioni/${id}/termina`, { al }),
  abbinaLettore: () => richiesta<AbbinamentoLettore>('POST', '/api/lettori', {}),
  lettureLettore: (id: string, dopo: number) => richiesta<LettureLettore>('GET', `/api/lettori/${id}/letture?dopo=${dopo}`),
  scollegaLettore: (id: string) => richiesta<void>('DELETE', `/api/lettori/${id}`),
  tokenLettore: (codice: string) => richiesta<{ token: string }>('GET', `/api/lettori/codice/${encodeURIComponent(codice)}`),
  telefonoPresente: (token: string) => richiesta<void>('POST', `/api/lettori/telefono/${token}/presente`, {}),
  inviaLettura: (token: string, codice: string) => richiesta<void>('POST', `/api/lettori/telefono/${token}/letture`, { codice }),
  societa: () => richiesta<DatiSocieta>('GET', '/api/societa'),
  modificaSocieta: (d: DatiSocieta) => richiesta<DatiSocieta>('PUT', '/api/societa', d),
  stagioni: () => richiesta<Stagione[]>('GET', '/api/stagioni'),
  creaStagione: (s: NuovaStagione) => richiesta<Stagione>('POST', '/api/stagioni', s),
  modificaStagione: (id: string, s: NuovaStagione) => richiesta<Stagione>('PUT', `/api/stagioni/${id}`, s),
  eliminaStagione: (id: string) => richiesta<void>('DELETE', `/api/stagioni/${id}`),
  gruppi: () => richiesta<GruppoClienti[]>('GET', '/api/gruppi'),
  creaGruppo: (g: NuovoGruppo) => richiesta<{ id: string }>('POST', '/api/gruppi', g),
  modificaGruppo: (id: string, g: NuovoGruppo & { attivo: boolean }) => richiesta<void>('PUT', `/api/gruppi/${id}`, g),
  /** Il nuovo ordine dell'elenco (tutti gli id): risponde con i gruppi aggiornati. */
  ordinaGruppi: (ids: string[]) => richiesta<GruppoClienti[]>('PUT', '/api/gruppi/ordine', { ids }),
  eliminazioneGruppo: (id: string) => richiesta<EliminazioneGruppo>('GET', `/api/gruppi/${id}/eliminazione`),
  /** `pesante`: conferma dalla finestra con le conseguenze; senza, un gruppo con persone o prezzi risponde 409. */
  eliminaGruppo: (id: string, pesante = false) => richiesta<void>('DELETE', `/api/gruppi/${id}${pesante ? '?pesante=true' : ''}`),
  // ── Campagne di iscrizione (ADR 0026, fase 1) ──
  impostazioniCampagne: () => richiesta<ImpostazioniCampagne>('GET', '/api/impostazioni/campagne'),
  salvaImpostazioniCampagne: (i: ImpostazioniCampagne) => richiesta<ImpostazioniCampagne>('PUT', '/api/impostazioni/campagne', i),
  periodi: (stagioneId: string) => richiesta<Periodo[]>('GET', `/api/stagioni/${stagioneId}/periodi`),
  nuovoPeriodo: (stagioneId: string, p: PeriodoInput) => richiesta<Periodo>('POST', `/api/stagioni/${stagioneId}/periodi`, p),
  modificaPeriodo: (stagioneId: string, id: string, p: PeriodoInput) => richiesta<Periodo>('PUT', `/api/stagioni/${stagioneId}/periodi/${id}`, p),
  eliminaPeriodo: (stagioneId: string, id: string) => richiesta<void>('DELETE', `/api/stagioni/${stagioneId}/periodi/${id}`),
  campagne: (stagioneId?: string) => richiesta<CampagnaBreve[]>('GET', `/api/campagne${stagioneId ? `?stagione=${stagioneId}` : ''}`),
  campagna: (id: string) => richiesta<Campagna>('GET', `/api/campagne/${id}`),
  nuovaCampagna: (c: CampagnaInput) => richiesta<Campagna>('POST', '/api/campagne', c),
  modificaCampagna: (id: string, c: CampagnaInput) => richiesta<Campagna>('PUT', `/api/campagne/${id}`, c),
  eliminaCampagna: (id: string) => richiesta<void>('DELETE', `/api/campagne/${id}`),
  apriCampagna: (id: string) => richiesta<Campagna>('POST', `/api/campagne/${id}/apri`, {}),
  anteprimaRiconferme: (id: string) => richiesta<Anteprima>('GET', `/api/campagne/${id}/riconferme/anteprima`),
  preparaRiconferme: (id: string, voci: { iscrizioneId: string; corsoId: string }[]) =>
    richiesta<EsitoPreparazione>('POST', `/api/campagne/${id}/riconferme`, { voci }),
  riconfermaTardiva: (id: string, t: RiconfermaTardivaInput) => richiesta<RichiestaCampagna>('POST', `/api/campagne/${id}/riconferme/tardiva`, t),
  richiesteCampagna: (id: string, filtri: { tipo?: string; stato?: string[]; corso?: string } = {}) => {
    const q = new URLSearchParams();
    if (filtri.tipo) q.set('tipo', filtri.tipo);
    for (const st of filtri.stato ?? []) q.append('stato', st);
    if (filtri.corso) q.set('corso', filtri.corso);
    const testo = q.toString();
    return richiesta<RigaRichiesta[]>('GET', `/api/campagne/${id}/richieste${testo ? `?${testo}` : ''}`);
  },
  richiesta: (id: string) => richiesta<RichiestaCampagna>('GET', `/api/campagne/richieste/${id}`),
  /** I turni di un corso della campagna con iscritti, posti tenuti e liberi (forma da confermare col backend). */
  postiCampagna: (id: string, corsoId: string) => richiesta<PostoCampagna[]>('GET', `/api/campagne/${id}/posti?corsoId=${corsoId}`),
  richiesteDiPersona: (personaId: string) => richiesta<RigaRichiesta[]>('GET', `/api/persone/${personaId}/richieste-campagne`),
  inviaProposte: (campagnaId: string, c: InvioProposte) => richiesta<EsitoInvio>('POST', `/api/campagne/${campagnaId}/proposte/invio`, c),
  avvisata: (id: string, c: { canale: CanaleCampagna; giorno?: string | null; scadeIl?: string | null; nota?: string | null }) =>
    richiesta<RichiestaCampagna>('POST', `/api/campagne/richieste/${id}/avvisata`, c),
  rispondi: (id: string, r: RispostaRichiesta) => richiesta<RichiestaCampagna>('POST', `/api/campagne/richieste/${id}/risposta`, r),
  iscrizioneDaRichiesta: (id: string, offertaId?: string) =>
    richiesta<IscrizioneDaRichiesta>('GET', `/api/campagne/richieste/${id}/iscrizione${offertaId ? `?offerta=${offertaId}` : ''}`),
  iscriviRichiesta: (id: string, i: IscriviRichiesta) => richiesta<RichiestaCampagna>('POST', `/api/campagne/richieste/${id}/iscrivi`, i),
  ripristina: (id: string, scadeIl: string | null) => richiesta<RichiestaCampagna>('POST', `/api/campagne/richieste/${id}/ripristina`, { scadeIl }),
  segnaScaduta: (id: string) => richiesta<RichiestaCampagna>('POST', `/api/campagne/richieste/${id}/segna-scaduta`, {}),
  cambiaCorso: (id: string, corsoId: string) => richiesta<RichiestaCampagna>('PUT', `/api/campagne/richieste/${id}/corso`, { corsoId }),
  notaRichiesta: (id: string, n: { nota: string; canale?: CanaleCampagna | null; giorno?: string | null; perContoDellaFamiglia?: boolean | null }) =>
    richiesta<EventoRichiesta>('POST', `/api/campagne/richieste/${id}/nota`, n),
  annullaRichiestaCampagna: (id: string, motivo: string | null) => richiesta<RichiestaCampagna>('POST', `/api/campagne/richieste/${id}/annulla`, { motivo }),
  // ── Campagne di iscrizione (ADR 0026, fase 2): criteri, richieste nuove, graduatoria, ricevuta ──
  criteriCampagna: (id: string) => richiesta<CriterioCampagna[]>('GET', `/api/campagne/${id}/criteri`),
  salvaCriteriCampagna: (id: string, criteri: { tipo: TipoCriterio; gruppoId: string | null }[]) =>
    richiesta<CriterioCampagna[]>('PUT', `/api/campagne/${id}/criteri`, criteri),
  /** Niente viene salvato: dove andrebbe la richiesta (categoria e posizione) e gli avvisi prima di registrare. */
  anteprimaNuova: (id: string, i: NuovaRichiestaInput) => richiesta<AnteprimaNuova>('POST', `/api/campagne/${id}/richieste/anteprima`, i),
  nuovaRichiesta: (id: string, i: NuovaRichiestaInput) => richiesta<RichiestaCampagna>('POST', `/api/campagne/${id}/richieste`, i),
  modificaRichiesta: (id: string, i: ModificaRichiestaInput) => richiesta<RichiestaCampagna>('PUT', `/api/campagne/richieste/${id}`, i),
  /** `indice` null = torna al calcolo. */
  categoriaRichiesta: (id: string, c: { indice: number | null; nota: string; confermaPeggiorano?: boolean | null }) =>
    richiesta<RichiestaCampagna>('POST', `/api/campagne/richieste/${id}/categoria`, c),
  graduatoria: (id: string, corsoId: string) => richiesta<Graduatoria>('GET', `/api/campagne/${id}/graduatoria?corso=${encodeURIComponent(corsoId)}`),
  /** Cerca per codice (già normalizzato dal chiamante con `normalizzaCodice`). */
  cercaCodice: (codice: string) => richiesta<RigaRichiesta[]>('GET', `/api/campagne/richieste?codice=${encodeURIComponent(codice)}`),
  urlPdfRicevutaDomanda: (id: string) => `/api/campagne/richieste/${id}/ricevuta.pdf`,
  ricevutaDomandaEmail: (id: string) => richiesta<EsitoRicevutaDomanda>('POST', `/api/campagne/richieste/${id}/ricevuta/email`, {}),
  proponiTurno: (id: string, p: ProponiTurno) => richiesta<RichiestaCampagna>('POST', `/api/campagne/richieste/${id}/proposta`, p),
  rientraNuova: (id: string, r: { canale: CanaleCampagna | null; nota: string | null }) =>
    richiesta<RichiestaCampagna>('POST', `/api/campagne/richieste/${id}/rientra-nuova`, r),
  // ── Campagne di iscrizione, fase 3: la griglia di assegnazione (ADR 0026, 7b). Ogni scrittura risponde con l'`Assegnazione` aggiornata. ──
  assegnazione: (id: string, corsoId: string) => richiesta<Assegnazione>('GET', `/api/campagne/${id}/assegnazione?corso=${encodeURIComponent(corsoId)}`),
  salvaBozza: (richiestaId: string, b: { turni: string[]; soprannumero?: boolean | null }) =>
    richiesta<Assegnazione>('PUT', `/api/campagne/richieste/${richiestaId}/bozza`, b),
  togliBozza: (richiestaId: string) => richiesta<Assegnazione>('DELETE', `/api/campagne/richieste/${richiestaId}/bozza`),
  /** `posti` null = torna ai posti del turno. */
  salvaPostiCampagna: (id: string, lezioneId: string, p: { posti: number | null; confermaOltre?: boolean | null }) =>
    richiesta<Assegnazione>('PUT', `/api/campagne/${id}/turni/${lezioneId}/posti`, p),
  // ── Campagne di iscrizione, fase 4: scorrimento, attesa, rinuncia con recesso, chiusura (brief «campagne-fase-4») ──
  scorrimento: (id: string, f: { corso?: string | null; richiesta?: string | null } = {}) => {
    const q = new URLSearchParams();
    if (f.corso) q.set('corso', f.corso);
    if (f.richiesta) q.set('richiesta', f.richiesta);
    const testo = q.toString();
    return richiesta<Scorrimento>('GET', `/api/campagne/${id}/scorrimento${testo ? `?${testo}` : ''}`);
  },
  anteprimaScorrimento: (richiestaId: string, c: { turni: string[]; scadeIl?: string | null; motivo?: string | null }) =>
    richiesta<AnteprimaScorrimento>('POST', `/api/campagne/richieste/${richiestaId}/scorrimento/anteprima`, c),
  proponiScorrimento: (richiestaId: string, c: ProponiScorrimento) =>
    richiesta<EsitoScorrimento>('POST', `/api/campagne/richieste/${richiestaId}/scorrimento`, c),
  saltaRichiesta: (richiestaId: string, nota: string | null = null) => richiesta<void>('POST', `/api/campagne/richieste/${richiestaId}/salta`, { nota }),
  mettiInAttesa: (richiestaId: string, a: { turni: string[]; finoAl: string | null; nota: string | null }) =>
    richiesta<RichiestaCampagna>('POST', `/api/campagne/richieste/${richiestaId}/attesa`, a),
  anteprimaRinuncia: (richiestaId: string, giorno?: string | null) =>
    richiesta<AnteprimaRinuncia>('GET', `/api/campagne/richieste/${richiestaId}/rinuncia/anteprima${giorno ? `?giorno=${giorno}` : ''}`),
  rinunciaConRimborso: (richiestaId: string, r: RinunciaConRimborso) => richiesta<RichiestaCampagna>('POST', `/api/campagne/richieste/${richiestaId}/rinuncia`, r),
  anteprimaChiusura: (id: string) => richiesta<AnteprimaChiusura>('GET', `/api/campagne/${id}/chiusura/anteprima`),
  chiudiCampagna: (id: string, c: { rimaste: 'ATTESA' | 'CHIUDI'; finoAl?: string | null }) => richiesta<Campagna>('POST', `/api/campagne/${id}/chiudi`, c),
  livelli: () => richiesta<PaginaLivelli>('GET', '/api/livelli'),
  turnoLivelli: (lezioneId: string) => richiesta<DettaglioLivelli>('GET', `/api/livelli/turni/${lezioneId}`),
  esitiLivello: (lezioneId: string, esiti: { personaId: string; esito: EsitoLivello | null }[]) =>
    richiesta<DettaglioLivelli>('PUT', `/api/livelli/turni/${lezioneId}/esiti`, { esiti }),
  passaDiLivello: (iscrizioneId: string) => richiesta<DettaglioLivelli>('POST', '/api/livelli/passaggi', { iscrizioneId }),
  annullaPassaggio: (id: string) => richiesta<DettaglioLivelli>('POST', `/api/livelli/passaggi/${id}/annulla`, {}),
  gruppiDaVerificare: () => richiesta<AppartenenzaDaVerificare[]>('GET', '/api/gruppi/da-verificare'),
  verificaAppartenenza: (appartenenzaId: string) => richiesta<void>('POST', `/api/clienti/appartenenze/${appartenenzaId}/verifica`, {}),
  membriGruppo: (id: string) => richiesta<MembroGruppo[]>('GET', `/api/gruppi/${id}/persone`),
  aggiungiAlGruppo: (personaId: string, gruppoId: string) => richiesta<{ id: string }>('POST', `/api/clienti/${personaId}/gruppi`, { gruppoId }),
  togliDalGruppo: (appartenenzaId: string) => richiesta<void>('POST', `/api/clienti/appartenenze/${appartenenzaId}/chiudi`, {}),
  listino: (stagioneId: string) => richiesta<PaginaListino>('GET', `/api/listino?stagione=${stagioneId}`),
  creaOfferta: (o: NuovaOfferta) => richiesta<Offerta>('POST', '/api/listino/offerte', o),
  modificaOfferta: (id: string, o: NuovaOfferta) => richiesta<Offerta>('PUT', `/api/listino/offerte/${id}`, o),
  eliminaOfferta: (id: string) => richiesta<void>('DELETE', `/api/listino/offerte/${id}`),
  modificaRegolaPrezzo: (stagioneId: string, tipo: TipoRegolaPrezzo, attiva: boolean, parametri: Record<string, unknown>) =>
    richiesta<RegolaPrezzo>('PUT', `/api/listino/regole/${stagioneId}/${tipo}`, { attiva, parametri }),
  copiaListino: (da: string, a: string, aumentoPercentuale: number) => richiesta<{ offerte: number; saltate?: string[] }>('POST', '/api/listino/copia', { da, a, aumentoPercentuale }),
  propostaPrezzo: (personaId: string, offertaId: string, volte: number | null, dal: string) =>
    richiesta<PropostaPrezzo>('GET', `/api/clienti/${personaId}/proposta?offertaId=${offertaId}${volte == null ? '' : `&volte=${volte}`}&dal=${dal}`),
  recesso: (abbonamentoId: string, data: string) => richiesta<Rimborso | undefined>('GET', `/api/clienti/abbonamenti/${abbonamentoId}/recesso?data=${data}`),
  /** vuoto se la regola di sospensione non si applica (si allungano tutti i giorni sospesi) */
  restituzione: (abbonamentoId: string, dal: string, al: string, certificato: boolean) =>
    richiesta<Restituzione | undefined>('GET', `/api/clienti/abbonamenti/${abbonamentoId}/restituzione?dal=${dal}&al=${al}&certificato=${certificato}`),
  cambiaTurno: (iscrizioneId: string, c: { lezioneId: string; dal: string; forza?: boolean }) =>
    richiesta<CambioFatto>('POST', `/api/iscrizioni/${iscrizioneId}/cambia`, c),
  paginaAttesa: () => richiesta<PaginaAttesa>('GET', '/api/attesa'),
  turniDelCorso: (corsoId: string) => richiesta<TurnoPosti[]>('GET', `/api/corsi/${corsoId}/turni`),
  attesaDelTurno: (lezioneId: string) => richiesta<VoceAttesa[]>('GET', `/api/lezioni/${lezioneId}/attesa`),
  aggiungiAttesa: (lezioneId: string, a: Chi & { note?: string | null }) => richiesta<VoceAttesa>('POST', `/api/lezioni/${lezioneId}/attesa`, a),
  iscriviDaAttesa: (attesaId: string, i: { dal: string; forza?: boolean }) => richiesta<Iscritto>('POST', `/api/attesa/${attesaId}/iscrivi`, i),
  rinunciaAttesa: (attesaId: string) => richiesta<void>('POST', `/api/attesa/${attesaId}/rinuncia`, {}),
  avvisataAVoce: (attesaId: string) => richiesta<void>('POST', `/api/attesa/${attesaId}/avvisata-a-voce`, {}),
  senzaRisposta: (attesaId: string) => richiesta<void>('POST', `/api/attesa/${attesaId}/senza-risposta`, {}),
  confermataAttesa: (attesaId: string) => richiesta<void>('POST', `/api/attesa/${attesaId}/confermata`, {}),
  chiediConfermaAttesa: (c: { ids: string[]; oggetto: string; testo: string }) => richiesta<ConfermeChieste>('POST', '/api/attesa/chiedi-conferma', c),
  avvisaAttesa: (attesaId: string, a: { oggetto: string; testo: string }) =>
    richiesta<{ emailId: string; stato: StatoEmail; errore: string | null }>('POST', `/api/attesa/${attesaId}/avvisa`, a),
  segnaPresenze: (lezioneId: string, data: string, presenze: { personaId: string; presente: boolean }[]) =>
    richiesta<ElencoIscritti>('PUT', `/api/lezioni/${lezioneId}/presenze`, { data, presenze }),
  cercaPersone: (q: string) => richiesta<PersonaScheda[]>('GET', `/api/persone?q=${encodeURIComponent(q)}`),
  cercaPersonePaginata: (q: string, limite = 20, offset = 0) =>
    richiesta<RisultatoRicercaPersone>('GET', `/api/persone/ricerca?q=${encodeURIComponent(q)}&limite=${limite}&offset=${offset}`),
  account: () => richiesta<Account[]>('GET', '/api/account'),
  creaAccount: (a: { personaId?: string; nome?: string; cognome?: string; email: string; ruolo: string | null; impiantoId: string | null }) =>
    richiesta<PasswordTemporanea>('POST', '/api/account', a),
  reimpostaPassword: (id: string) => richiesta<PasswordTemporanea>('POST', `/api/account/${id}/password`, {}),
  disattivaAccount: (id: string) => richiesta<void>('POST', `/api/account/${id}/disattiva`, {}),
  riattivaAccount: (id: string) => richiesta<void>('POST', `/api/account/${id}/riattiva`, {}),
  emailAccount: (id: string, email: string) => richiesta<void>('PUT', `/api/account/${id}/email`, { email }),
  azzeraPinAccount: (id: string) => richiesta<void>('POST', `/api/account/${id}/azzera-pin`, {}),
  cambiaPassword: (attuale: string, nuova: string) => richiesta<void>('PUT', '/api/me/password', { attuale, nuova }),
  impostaProprioPin: (passwordAttuale: string, pin: string) => richiesta<void>('PUT', '/api/me/pin', { passwordAttuale, pin }),
  rimuoviProprioPin: (passwordAttuale: string) => richiesta<void>('POST', '/api/me/pin/rimuovi', { passwordAttuale }),
  scadenze: (entro: number, limite?: number) =>
    richiesta<Scadenze>('GET', `/api/scadenze?entro=${entro}${limite != null ? `&limite=${limite}` : ''}`),
  inviaPromemoria: (v: { personaId: string; tipo: TipoScadenza; riferimento: string }) =>
    richiesta<{ emailId: string; stato: StatoEmail; errore: string | null }>('POST', '/api/scadenze/promemoria', v),
  inviaPromemoriaBatch: (voci: { personaId: string; tipo: TipoScadenza; riferimento: string }[]) =>
    richiesta<ResocontoPromemoriaBatch>('POST', '/api/scadenze/promemoria/batch', voci),
  promemoria: () => richiesta<PaginaPromemoria>('GET', '/api/promemoria'),
  creaPromemoria: (tipo: TipoPromemoria) => richiesta<RegolaPromemoria>('POST', '/api/promemoria', { tipo }),
  modificaPromemoria: (id: string, r: { giorni: number; maxInvii: number | null; attivo: boolean; oggetto: string; testo: string }) =>
    richiesta<RegolaPromemoria>('PUT', `/api/promemoria/${id}`, r),
  eliminaPromemoria: (id: string) => richiesta<void>('DELETE', `/api/promemoria/${id}`),
  accendiTipoPromemoria: (tipo: TipoPromemoria, attivo: boolean) => richiesta<RegolaPromemoria[]>('PUT', `/api/promemoria/tipi/${tipo}`, { attivo }),
  eseguiPromemoria: () => richiesta<{ email: number; inviate: number; nonInviate: number; senzaEmail: number; errori: number }>('POST', '/api/promemoria/esegui', {}),
  contatti: (personaId: string, c: { email: string | null; telefono: string | null }) => richiesta<{ email: string | null; telefono: string | null }>('PUT', `/api/clienti/${personaId}/contatti`, c),
  ruoli: () => richiesta<PaginaRuoli>('GET', '/api/ruoli'),
  creaRuolo: (r: { nome: string; descrizione: string | null; copiaDa: string | null }) => richiesta<{ codice: string }>('POST', '/api/ruoli', r),
  modificaRuolo: (codice: string, r: { nome: string; descrizione: string | null; permessi: Permesso[] }) => richiesta<void>('PUT', `/api/ruoli/${codice}`, r),
  eliminazioneRuolo: (codice: string, sostituto?: string | null) =>
    richiesta<EliminazioneRuolo>('GET', `/api/ruoli/${codice}/eliminazione${sostituto ? `?sostituto=${encodeURIComponent(sostituto)}` : ''}`),
  /** In una sola operazione sul server: col sostituto (facoltativo) le persone passano al suo posto. */
  eliminaRuolo: (codice: string, o: { sostituto?: string | null; pesante?: boolean } = {}) => {
    const q = new URLSearchParams();
    if (o.sostituto) q.set('sostituto', o.sostituto);
    if (o.pesante) q.set('pesante', 'true');
    const qs = q.toString();
    return richiesta<void>('DELETE', `/api/ruoli/${codice}${qs ? `?${qs}` : ''}`);
  },
  assegnaRuolo: (codice: string, accountId: string, impiantoId: string | null) =>
    richiesta<{ id: string }>('POST', `/api/ruoli/${codice}/assegnazioni`, { accountId, impiantoId }),
  togliRuolo: (assegnazioneId: string) => richiesta<void>('DELETE', `/api/assegnazioni/${assegnazioneId}`),
  passa: (codice: string, verso: Verso = 'ENTRATA') => richiesta<EsitoTornello>('POST', '/api/accessi/passaggi', { codice, verso }),
  // ── Avvisi dello staff (la campanella, ADR 0039): contratti dell'API (il brief di lavoro è stato eliminato dopo l'unione, PR #82) ──
  /** `dopo`: l'`ora` del riepilogo precedente; senza, `nuoviUrgenti` è vuoto (al primo giro non si ripescano i passaggi già avvenuti). */
  avvisiRiepilogo: (dopo?: string) => richiesta<RiepilogoAvvisi>('GET', `/api/avvisi/riepilogo${dopo ? `?dopo=${encodeURIComponent(dopo)}` : ''}`),
  avvisi: () => richiesta<ElencoAvvisi>('GET', '/api/avvisi'),
  /** 204; già letto non cambia nulla; non visibile o inesistente 404. */
  avvisoLetto: (id: string) => richiesta<void>('POST', `/api/avvisi/${id}/letto`, {}),
  /** Segna letti gli avvisi creati fino a `fino` (senza: adesso). */
  avvisiLetti: (fino?: string) => richiesta<{ segnati: number }>('POST', '/api/avvisi/letti', fino ? { fino } : {}),
  impostazioniAvvisi: () => richiesta<ImpostazioniAvvisi>('GET', '/api/avvisi/impostazioni'),
  cambiaImpostazioniAvvisi: (i: ModificaImpostazioniAvvisi) => richiesta<ImpostazioniAvvisi>('PUT', '/api/avvisi/impostazioni', i),
  autorizza: (personaId: string, a: { tipo: Autorizzazione['tipo']; firmataDa: string | null; firmataIl: string | null; dal: string | null; al: string | null; note: string | null }) =>
    richiesta<{ id: string }>('POST', `/api/accessi/persone/${personaId}/autorizzazioni`, a),
  revocaAutorizzazione: (id: string) => richiesta<void>('POST', `/api/accessi/autorizzazioni/${id}/revoca`, {}),
  sospendi: (abbonamentoId: string, s: { dal: string; al: string; motivo: string | null; certificato?: boolean; restituzione?: 'ALLUNGA' | 'BORSELLINO' | null }) => richiesta<{ id: string }>('POST', `/api/clienti/abbonamenti/${abbonamentoId}/sospensioni`, s),
  annullaSospensione: (id: string) => richiesta<void>('POST', `/api/clienti/sospensioni/${id}/annulla`, {}),
  passaggi: (quanti = 20) => richiesta<Passaggio[]>('GET', `/api/accessi/passaggi?quanti=${quanti}`),
  braccialettoDiChi: (codice: string) => richiesta<{ personaId: string | null }>('GET', `/api/accessi/braccialetti?codice=${encodeURIComponent(codice)}`),
  giornataBanco: (quanti = 60) => richiesta<GiornataBanco>('GET', `/api/accessi/giornata?quanti=${quanti}`),
  schedaAccessi: (personaId: string) => richiesta<SchedaAccessi>('GET', `/api/accessi/persone/${personaId}`),
  assegnaBraccialetto: (personaId: string, codice: string, note?: string, cauzione = true) =>
    richiesta<Braccialetto>('POST', `/api/accessi/persone/${personaId}/braccialetti`, { codice, note: note ?? null, cauzione }),
  statoBraccialetto: (id: string, stato: StatoBraccialetto) => richiesta<{ creditiPersi: number }>('PUT', `/api/accessi/braccialetti/${id}/stato`, { stato }),
  riconsegnaBraccialetto: (id: string, r: { cauzione: ModoRestituzione | 'TRATTIENI' | null; crediti: ModoRestituzione | null; metodoId?: string | null }) =>
    richiesta<EsitoRiconsegna>('POST', `/api/accessi/braccialetti/${id}/riconsegna`, r),

  // ── Borsellino, servizi e dispositivi (ADR 0018, parti 7–9) ──
  borsellino: (personaId: string) => richiesta<SchedaBorsellino>('GET', `/api/borsellino/persone/${personaId}`),
  ricarica: (personaId: string, r: { paganteId?: string | null; importo: number; metodi: { metodoId: string; importo: number; riferimento?: string | null }[]; note?: string | null }) =>
    richiesta<{ pagamentoId: string }>('POST', `/api/borsellino/persone/${personaId}/ricariche`, r),
  trasferisci: (personaId: string, aPersonaId: string, importo: number) => richiesta<void>('POST', `/api/borsellino/persone/${personaId}/trasferimenti`, { aPersonaId, importo }),
  restituisci: (personaId: string, importo: number, metodoId: string | null) => richiesta<void>('POST', `/api/borsellino/persone/${personaId}/restituzioni`, { importo, metodoId }),
  correggi: (personaId: string, saldo: 'EURO' | 'CREDITI', quantita: number, motivo: string) =>
    richiesta<void>('POST', `/api/borsellino/persone/${personaId}/correzioni`, { saldo, quantita, motivo }),
  // ── Crediti sul braccialetto, macchine non collegate (ADR 0025) ──
  statoCreditiBraccialetto: () => richiesta<StatoCreditiBraccialetto>('GET', '/api/crediti-braccialetto/stato'),
  saldiChip: (personaId: string) => richiesta<SaldoChip[]>('GET', `/api/crediti-braccialetto/persone/${personaId}`),
  /** dal lettore (memoria) oppure scritti a mano dal display della macchina (crediti) */
  leggiChip: (braccialettoId: string, l: { memoria?: MemoriaChip; crediti?: number }) =>
    richiesta<EsitoLetturaChip>('POST', `/api/crediti-braccialetto/${braccialettoId}/letture`, l),
  preparaRicaricaChip: (braccialettoId: string, memoria: MemoriaChip, importo: number) =>
    richiesta<RicaricaPreparata>('POST', `/api/crediti-braccialetto/${braccialettoId}/ricariche`, { memoria, importo }),
  confermaRicaricaChip: (operazione: string, c: { memoria: MemoriaChip; paganteId?: string | null; metodi: { metodoId: string; importo: number }[]; note?: string | null }) =>
    richiesta<{ pagamentoId: string }>('POST', `/api/crediti-braccialetto/ricariche/${operazione}/conferma`, c),
  annullaRicaricaChip: (operazione: string, memoria: MemoriaChip | null) =>
    richiesta<void>('POST', `/api/crediti-braccialetto/ricariche/${operazione}/annulla`, { memoria }),
  azzeraChip: (braccialettoId: string, memoria: MemoriaChip) =>
    richiesta<{ creditiPrima: number; scrivi: Record<number, string> }>('POST', `/api/crediti-braccialetto/${braccialettoId}/azzeramento`, { memoria }),
  macchinaSimulata: (servizioId: string, memoria: MemoriaChip) =>
    richiesta<EsitoMacchinaSimulata>('POST', '/api/crediti-braccialetto/macchina-simulata', { servizioId, memoria }),
  regoleBorsellino: () => richiesta<RegoleBorsellino>('GET', '/api/borsellino/regole'),
  modificaRegoleBorsellino: (r: RegoleBorsellino) => richiesta<RegoleBorsellino>('PUT', '/api/borsellino/regole', r),
  servizi: () => richiesta<Servizio[]>('GET', '/api/servizi'),
  creaServizio: (s: NuovoServizio) => richiesta<Servizio>('POST', '/api/servizi', s),
  modificaServizio: (id: string, s: NuovoServizio) => richiesta<Servizio>('PUT', `/api/servizi/${id}`, s),
  ordinaServizi: (ids: string[]) => richiesta<Servizio[]>('PUT', '/api/servizi/ordine', { ids }),
  /** Risponde con i conteggi al momento dell'eliminazione (corpo vuoto se il server non li manda). */
  eliminaServizio: (id: string) => richiesta<{ utilizzi: number | null; macchine?: number | null } | undefined>('DELETE', `/api/servizi/${id}`),
  eliminaDispositivo: (id: string) => richiesta<{ utilizzi: number | null } | undefined>('DELETE', `/api/dispositivi/${id}`),
  dispositivi: () => richiesta<Dispositivo[]>('GET', '/api/dispositivi'),
  creaDispositivo: (d: NuovoDispositivo) => richiesta<DispositivoCreato>('POST', '/api/dispositivi', d),
  modificaDispositivo: (id: string, d: NuovoDispositivo) => richiesta<Dispositivo>('PUT', `/api/dispositivi/${id}`, d),
  nuovaChiaveDispositivo: (id: string) => richiesta<DispositivoCreato>('POST', `/api/dispositivi/${id}/chiave`, {}),
  provaDispositivo: (id: string, codice: string, azione: 'USA' | 'SALDO', postazione?: string | null) =>
    richiesta<RispostaMacchina>('POST', `/api/dispositivi/${id}/prova`, { codice, azione, postazione: postazione ?? null }),
  utilizzi: (filtro: { personaId?: string; dispositivoId?: string; quanti?: number }) =>
    richiesta<Utilizzo[]>('GET', `/api/utilizzi?${new URLSearchParams(Object.entries(filtro).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])).toString()}`),
  banna: (b: { tipo?: 'BAN' | 'SORVEGLIANZA'; personaId?: string; braccialettoId?: string; motivo: string; al: string | null }) => richiesta<{ id: string }>('POST', '/api/accessi/ban', b),
  revocaBan: (id: string) => richiesta<void>('POST', `/api/accessi/ban/${id}/revoca`, {}),
  goldenPass: (personaId: string, motivo: string, al: string | null) =>
    richiesta<{ id: string }>('POST', `/api/accessi/persone/${personaId}/golden-pass`, { motivo, al }),
  revocaGoldenPass: (id: string) => richiesta<void>('POST', `/api/accessi/golden-pass/${id}/revoca`, {}),
  regole: () => richiesta<RegolaAccesso[]>('GET', '/api/accessi/regole'),
  modificaRegola: (codice: string, attiva: boolean, parametri: Record<string, number | null>) =>
    richiesta<void>('PUT', `/api/accessi/regole/${codice}`, { attiva, parametri }),
  schedaCliente: (personaId: string) => richiesta<SchedaCliente>('GET', `/api/clienti/${personaId}`),
  elencoClienti: (q = '', filtro: FiltroElencoClienti = 'tutti', limite = 25, offset = 0) =>
    richiesta<ElencoClienti>('GET', `/api/clienti/elenco?q=${encodeURIComponent(q)}&filtro=${encodeURIComponent(filtro)}&limite=${limite}&offset=${offset}`),
  nuovoCliente: (c: { nome: string; cognome: string; dataNascita: string | null }) => richiesta<SchedaCliente['persona']>('POST', '/api/clienti', c),
  aggiornaAnagrafica: (personaId: string, a: ModificaAnagrafica) => richiesta<Anagrafica>('PUT', `/api/clienti/${personaId}/anagrafica`, a),
  aggiungiTutore: (personaId: string, t: NuovoTutore) => richiesta<{ id: string }>('POST', `/api/clienti/${personaId}/tutori`, t),
  modificaLegame: (legameId: string, l: { relazione: Relazione; comunicazioni: boolean; delegatoRitiro: boolean }) =>
    richiesta<void>('PUT', `/api/clienti/legami/${legameId}`, l),
  chiudiLegame: (legameId: string) => richiesta<void>('POST', `/api/clienti/legami/${legameId}/chiudi`, {}),
  nuovoConsenso: (personaId: string, c: NuovoConsenso) => richiesta<{ id: string }>('POST', `/api/clienti/${personaId}/consensi`, c),
  revocaConsenso: (id: string) => richiesta<void>('POST', `/api/clienti/consensi/${id}/revoca`, {}),
  nuovoCertificato: (personaId: string, c: { tipo: string; rilasciatoIl: string | null; scadenza: string; note?: string | null; firmatoDa?: string | null }) =>
    richiesta<{ id: string }>('POST', `/api/clienti/${personaId}/certificati`, c),
  nuovoTesseramento: (personaId: string, t: { stagione?: string; dal?: string; al?: string; importo?: number | null; pagatoIl?: string | null }) =>
    richiesta<{ id: string }>('POST', `/api/clienti/${personaId}/tesseramenti`, t),
  nuovoAbbonamento: (personaId: string, a: AbbonamentoInput) => richiesta<{ id: string }>('POST', `/api/clienti/${personaId}/abbonamenti`, a),
  terminaAbbonamento: (id: string, al: string, recesso = false, rimborso: 'BORSELLINO' | 'DENARO' | null = null) =>
    richiesta<EsitoTermine>('POST', `/api/clienti/abbonamenti/${id}/termina`, { al, recesso, rimborso }),

  // ── Pagamenti (ADR 0018, parte 5) ──
  conto: (personaId: string) => richiesta<Conto>('GET', `/api/pagamenti/persone/${personaId}`),
  registraPagamento: (p: NuovoPagamento) => richiesta<{ id: string; ids: string[] }>('POST', '/api/pagamenti', p),
  /** Le voci attive di un ambito, nell'ordine voluto: per il foglio «Annulla…». */
  motiviAnnullamento: (ambito: Ambito) => richiesta<VoceScelta[]>('GET', `/api/annullamenti/motivi?ambito=${ambito}`),
  /** L'elenco «Annullamenti» di un periodo (ANNULLAMENTI_ELENCO); il CSV ha gli stessi filtri e si scarica con il link. */
  annullamenti: (f: FiltriAnnullamenti) => richiesta<ElencoAnnullamenti>('GET', urlElencoAnnullamenti(f)),
  urlCsvAnnullamenti,
  /** Impostazioni › Annullamenti: le voci dei motivi, il limite di tempo dei pagamenti. */
  vociMotivi: () => richiesta<VoceMotivo[]>('GET', '/api/impostazioni/motivi-annullamento'),
  creaVoceMotivo: (v: NuovaVoceMotivo) => richiesta<VoceMotivo>('POST', '/api/impostazioni/motivi-annullamento', v),
  modificaVoceMotivo: (id: string, v: Partial<NuovaVoceMotivo>) => richiesta<VoceMotivo>('PUT', `/api/impostazioni/motivi-annullamento/${id}`, v),
  /** Tutte le voci nell'ordine voluto, in una chiamata sola; risponde con l'elenco aggiornato. */
  ordinaVociMotivi: (ids: string[]) => richiesta<VoceMotivo[]>('PUT', '/api/impostazioni/motivi-annullamento/ordine', { ids }),
  /** 409 su due righe se non si può (la voce richiesta dal sistema). */
  eliminaVoceMotivo: (id: string) => richiesta<void>('DELETE', `/api/impostazioni/motivi-annullamento/${id}`),
  impostazioniAnnullamenti: () => richiesta<ImpostazioniAnnullamenti>('GET', '/api/impostazioni/annullamenti'),
  cambiaImpostazioniAnnullamenti: (i: ImpostazioniAnnullamenti) => richiesta<ImpostazioniAnnullamenti>('PUT', '/api/impostazioni/annullamenti', i),
  annullaPagamento: (id: string, corpo: CorpoAnnullo) => richiesta<void>('POST', `/api/pagamenti/${id}/annulla`, corpo),
  // Ricevute (ADR 0018, parte 10)
  impostazioniRicevute: () => richiesta<PaginaRicevute>('GET', '/api/ricevute/impostazioni'),
  modificaImpostazioniRicevute: (i: ImpostazioniRicevute) => richiesta<ImpostazioniRicevute>('PUT', '/api/ricevute/impostazioni', i),
  creaSerieRicevute: (nome: string, tipo: TipoSerie) => richiesta<SerieRicevute>('POST', '/api/ricevute/serie', { nome, tipo }),
  modificaSerieRicevute: (id: string, s: ModificaSerieRicevute) => richiesta<SerieRicevute>('PUT', `/api/ricevute/serie/${id}`, s),
  /** Il nuovo ordine di tutte le serie, in una chiamata sola (400 se gli id non sono esattamente tutte le serie). */
  ordinaSerieRicevute: (ids: string[]) => richiesta<SerieRicevute[]>('PUT', '/api/ricevute/serie/ordine', { ids }),
  /** 204; 409 se la serie ha già emesso ricevute (il messaggio dice cosa fare), 404 se non c'è. */
  eliminaSerieRicevute: (id: string) => richiesta<void>('DELETE', `/api/ricevute/serie/${id}`),
  emettiRicevute: (pagamentoId: string, modo?: 'FAMIGLIA' | 'PERSONA') => richiesta<Ricevuta[]>('POST', '/api/ricevute', { pagamentoId, modo: modo ?? null }),
  ricevuteDiPagamento: (pagamentoId: string) => richiesta<Ricevuta[]>('GET', `/api/ricevute?pagamentoId=${pagamentoId}`),
  ricevuteDiPersona: (personaId: string) => richiesta<Ricevuta[]>('GET', `/api/ricevute?personaId=${personaId}`),
  annullaRicevuta: (id: string, corpo: CorpoAnnullo, rifai: boolean) => richiesta<Ricevuta[]>('POST', `/api/ricevute/${id}/annulla`, { ...corpo, rifai }),
  inviaRicevuta: (id: string, email?: string) => richiesta<{ stato: StatoEmail; errore: string | null; ricevuta: Ricevuta }>('POST', `/api/ricevute/${id}/invia`, { email: email ?? null }),
  ricevutaStampata: (id: string) => richiesta<Ricevuta>('POST', `/api/ricevute/${id}/stampata`, {}),
  urlPdfRicevuta: (id: string, scarica = false) => `/api/ricevute/${id}/pdf${scarica ? '?scarica=true' : ''}`,
  nuovoAddebito: (a: { personaId: string; descrizione: string; importo: number; scadenza?: string | null; offertaId?: string | null; note?: string | null }) =>
    richiesta<{ id: string }>('POST', '/api/pagamenti/addebiti', a),
  annullaAddebito: (id: string, corpo: CorpoAnnullo) => richiesta<void>('POST', `/api/pagamenti/addebiti/${id}/annulla`, corpo),
  incassa: (metodoUsatoId: string, il?: string) => richiesta<void>('POST', `/api/pagamenti/metodi-usati/${metodoUsatoId}/incassa`, { il: il ?? null }),
  incassi: (da: string, a: string) => richiesta<Incassi>('GET', `/api/pagamenti/incassi?da=${da}&a=${a}`),
  cassa: () => richiesta<PaginaCassa>('GET', '/api/cassa'),
  modificaImpostazioniCassa: (i: ImpostazioniCassa) => richiesta<ImpostazioniCassa>('PUT', '/api/cassa/impostazioni', i),
  creaCassa: (nome: string) => richiesta<Cassa>('POST', '/api/cassa/casse', { nome }),
  modificaCassa: (id: string, m: { nome?: string; attiva?: boolean; principale?: boolean; ordine?: number }) => richiesta<Cassa>('PUT', `/api/cassa/casse/${id}`, m),
  /** Il nuovo ordine di tutte le casse, in una chiamata sola (400 se gli id non sono esattamente tutte le casse). */
  ordinaCasse: (ids: string[]) => richiesta<Cassa[]>('PUT', '/api/cassa/casse/ordine', { ids }),
  /** 204; 409 se la cassa è stata aperta almeno una volta o è la principale, 404 se non c'è. */
  eliminaCassa: (id: string) => richiesta<void>('DELETE', `/api/cassa/casse/${id}`),
  apriCassa: (id: string, fondo?: number) => richiesta<SessioneCassa>('POST', `/api/cassa/casse/${id}/apri`, fondo == null ? {} : { fondo }),
  /** `forza`: si registra anche se versamento o spesa superano i contanti attesi (ADR 0035); va mandato solo dopo l'avviso, quindi solo se vero. */
  movimentoCassa: (id: string, tipo: TipoMovimentoCassa, importo: number, descrizione?: string, forza?: boolean) =>
    richiesta<SessioneCassa>('POST', `/api/cassa/casse/${id}/movimenti`, forza ? { tipo, importo, descrizione, forza: true } : { tipo, importo, descrizione }),
  annullaMovimentoCassa: (id: string) => richiesta<SessioneCassa>('POST', `/api/cassa/movimenti/${id}/annulla`, {}),
  chiudiCassa: (id: string, c: { contati: number; lasciato?: number | null; note?: string | null; attesiVisti?: number | null; riscontri?: RiscontroScritto[] }) =>
    richiesta<SessioneCassa>('POST', `/api/cassa/casse/${id}/chiudi`, c),
  confrontaCassa: (id: string, contati: number, riscontri: RiscontroScritto[]) => richiesta<EsitoConfronto>('POST', `/api/cassa/casse/${id}/confronta`, { contati, riscontri }),
  avvisiCassa: () => richiesta<AvvisiCassa>('GET', '/api/cassa/avvisi'),
  controllaChiusura: (sessioneId: string, nota?: string) => richiesta<SessioneCassa>('POST', `/api/cassa/sessioni/${sessioneId}/controlla`, { nota: nota || null }),
  cassaforte: () => richiesta<Cassaforte>('GET', '/api/cassa/cassaforte'),
  versaInBanca: (v: { data: string; distinta?: string; note?: string; chiusure?: string[] }) => richiesta<VersamentoBanca>('POST', '/api/cassa/versamenti', v),
  annullaVersamento: (id: string) => richiesta<VersamentoBanca>('POST', `/api/cassa/versamenti/${id}/annulla`, {}),
  riapriCassa: (sessioneId: string, motivo: string) => richiesta<SessioneCassa>('POST', `/api/cassa/sessioni/${sessioneId}/riapri`, { motivo }),
  chiusureCassa: (da: string, a: string, cassaId?: string) =>
    richiesta<SessioneCassa[]>('GET', `/api/cassa/sessioni?da=${da}&a=${a}${cassaId ? `&cassaId=${cassaId}` : ''}`),
  chiusuraCassa: (id: string) => richiesta<SessioneCassa>('GET', `/api/cassa/sessioni/${id}`),
  urlPdfChiusura: (id: string, scarica = false) => `/api/cassa/sessioni/${id}/pdf${scarica ? '?scarica=true' : ''}`,
  daIncassare: () => richiesta<DaIncassare[]>('GET', '/api/pagamenti/da-incassare'),
  metodiPagamento: () => richiesta<MetodoPagamento[]>('GET', '/api/pagamenti/metodi'),
  creaMetodoPagamento: (m: NuovoMetodoPagamento) => richiesta<MetodoPagamento>('POST', '/api/pagamenti/metodi', m),
  modificaMetodoPagamento: (id: string, m: NuovoMetodoPagamento) => richiesta<MetodoPagamento>('PUT', `/api/pagamenti/metodi/${id}`, m),
  /** Tutti i metodi nell'ordine voluto, in una chiamata sola; risponde con l'elenco aggiornato. */
  ordinaMetodiPagamento: (ids: string[]) => richiesta<MetodoPagamento[]>('PUT', '/api/pagamenti/metodi/ordine', { ids }),
  /** Elimina un metodo; 409 col messaggio di cosa manca («Satispay ha ancora 2 pagamenti da incassare») o se è il borsellino. */
  eliminaMetodoPagamento: (id: string) => richiesta<void>('DELETE', `/api/pagamenti/metodi/${id}`),
  /** Il motivo è facoltativo (corpo vuoto = senza motivo); per `certificati` mai un testo (400). */
  annullaVoce: (cosa: 'certificati' | 'tesseramenti' | 'abbonamenti', id: string, corpo: CorpoAnnullo = { motivoId: null, testo: null }) =>
    richiesta<void>('POST', `/api/clienti/${cosa}/${id}/annulla`, corpo),
  /** Il certificato non vale più dal giorno `dal` (sospeso o revocato dal medico): non è un annullamento, e non torna valido. */
  segnaNonValido: (id: string, dal: string, perche: PercheNonValido) => richiesta<void>('POST', `/api/clienti/certificati/${id}/non-valido`, { dal, perche }),
  /** Lo stato era segnato per errore: il certificato torna a valere fino alla sua scadenza. */
  togliNonValido: (id: string) => richiesta<void>('DELETE', `/api/clienti/certificati/${id}/non-valido`),
  generaMese: (modelloId: string, mese: string) => richiesta<EsitoGenerazione>('POST', `/api/modelli/${modelloId}/genera`, { mese }),
  creaRichiesta: (r: NuovaRichiesta) => richiesta<Richiesta>('POST', '/api/richieste', r),
  richiesteMie: () => richiesta<Richiesta[]>('GET', '/api/richieste/mie'),
  richiesteAperte: () => richiesta<Richiesta[]>('GET', '/api/richieste/aperte'),
  richiesteDaApprovare: () => richiesta<Richiesta[]>('GET', '/api/richieste'),
  /** per il coordinatore: da approvare e sostituzioni ancora senza sostituto */
  richiesteDaGestire: () => richiesta<Richiesta[]>('GET', '/api/richieste?stato=IN_ATTESA_APPROVAZIONE&stato=IN_ATTESA_COLLEGA'),
  candidati: (id: string) => richiesta<Candidato[]>('GET', `/api/richieste/${id}/candidati`),
  proponi: (id: string, collegaId: string, forza = false) => richiesta<Richiesta>('POST', `/api/richieste/${id}/proponi`, { collegaId, forza }),
  senzaSostituto: (id: string, nota?: string) => richiesta<Richiesta>('POST', `/api/richieste/${id}/senza-sostituto`, { nota: nota ?? null }),
  accetta: (id: string) => richiesta<Richiesta>('POST', `/api/richieste/${id}/accetta`),
  rifiuta: (id: string) => richiesta<Richiesta>('POST', `/api/richieste/${id}/rifiuta`),
  annullaRichiesta: (id: string) => richiesta<Richiesta>('POST', `/api/richieste/${id}/annulla`),
  /** copriBuco (cambio orario): l'orario lasciato libero diventa un turno da assegnare. */
  approva: (id: string, nota?: string, copriBuco = false) => richiesta<Richiesta>('POST', `/api/richieste/${id}/approva`, { nota: nota ?? null, copriBuco }),
  riepilogoMio: (mese: string) => richiesta<Riepilogo>('GET', `/api/riepilogo/mio?mese=${mese}`),
  riepilogo: (mese: string, gruppo?: string | null) => richiesta<Riepilogo>('GET', `/api/riepilogo?mese=${mese}${gruppo ? `&gruppo=${gruppo}` : ''}`),
  urlCsv: (mese: string, gruppo?: string | null) => `/api/riepilogo/csv?mese=${mese}${gruppo ? `&gruppo=${gruppo}` : ''}`,
  urlModelloImportazione: () => '/api/importazione/modello',
  anteprimaImportazione: (inData: RichiestaImportazioneCsv) => richiesta<EsitoImportazioneCsv>('POST', '/api/importazione/anteprima', inData),
  eseguiImportazione: (inData: RichiestaImportazioneCsv) => richiesta<EsitoImportazioneCsv>('POST', '/api/importazione/esegui', inData),
  // ── Dispositivi registrati e scheda essenziale (ADR 0036) ──
  dispositiviRegistrati: () => richiesta<DispositivoRegistrato[]>('GET', '/api/dispositivi-registrati'),
  creaDispositivoRegistrato: (d: { nome: string; postazione?: string | null; impiantoId?: string | null }) =>
    richiesta<DispositivoConCodice>('POST', '/api/dispositivi-registrati', d),
  modificaDispositivoRegistrato: (id: string, d: { nome: string; postazione?: string | null; impiantoId?: string | null }) =>
    richiesta<DispositivoRegistrato>('PUT', `/api/dispositivi-registrati/${id}`, d),
  rigeneraCodiceDispositivo: (id: string) =>
    richiesta<DispositivoConCodice>('POST', `/api/dispositivi-registrati/${id}/rigenera-codice`, {}),
  revocaDispositivoRegistrato: (id: string, motivo?: string | null) =>
    richiesta<DispositivoRegistrato>('POST', `/api/dispositivi-registrati/${id}/revoca`, { motivo: motivo ?? null }),
  eliminaDispositivoRegistrato: (id: string) =>
    richiesta<void>('DELETE', `/api/dispositivi-registrati/${id}`),
  abbinaDispositivo: (codice: string) =>
    richiesta<DispositivoAttivo>('POST', '/api/dispositivi-registrati/abbina', { codice }),
  scollegaQuestoDispositivo: () =>
    richiesta<void>('POST', '/api/dispositivi-registrati/scollega-questo', {}),
  impostazioniSicurezza: () =>
    richiesta<ImpostazioniSicurezza>('GET', '/api/dispositivi-registrati/impostazioni'),
  salvaImpostazioniSicurezza: (imp: ImpostazioniSicurezza) =>
    richiesta<ImpostazioniSicurezza>('PUT', '/api/dispositivi-registrati/impostazioni', imp),
  operatoriDispositivo: () =>
    richiesta<ElencoOperatoriPin>('GET', '/api/dispositivi-registrati/operatori'),
  cambiaOperatorePin: (accountId: string, pin: string) =>
    richiesta<Me>('POST', '/api/dispositivi-registrati/cambia-operatore', { accountId, pin }),
  schedaEssenziale: (id: string) =>
    richiesta<SchedaEssenziale>('GET', `/api/clienti/${id}/essenziale`),
  consultazioniSchede: (filtri?: { dispositivoId?: string; personaId?: string; limite?: number }) => {
    const p = new URLSearchParams();
    if (filtri?.dispositivoId) p.set('dispositivoId', filtri.dispositivoId);
    if (filtri?.personaId) p.set('personaId', filtri.personaId);
    if (filtri?.limite) p.set('limite', String(filtri.limite));
    const q = p.toString();
    return richiesta<ConsultazioneScheda[]>('GET', `/api/clienti/consultazioni${q ? `?${q}` : ''}`);
  },
};

// ── Clienti e tornello ─────────────────────────────────────────────────────

/** Perché il tornello dà rosso: codice stabile, messaggio per il tornellista, cosa fare. */
export interface Motivo {
  codice: string;
  regola: string;
  messaggio: string;
  rimedio: string;
  blocca: boolean;
}

export interface PersonaEsito {
  id: string;
  nome: string;
  cognome: string;
  eta: number | null;
  braccialettiAttivi: number;
}

export interface EsitoTornello {
  /** null quando è una simulazione (stato «adesso» nella scheda) */
  passaggioId: string | null;
  istante: string;
  codice: string | null;
  verso: Verso;
  verde: boolean;
  persona: PersonaEsito | null;
  statoBraccialetto: StatoBraccialetto | null;
  goldenPass: boolean;
  motivi: Motivo[];
  carnet: { abbonamentoId: string; ingressi: number; usati: number; scalato: boolean; rientro: boolean } | null;
}

export type Verso = 'ENTRATA' | 'USCITA';

export interface Passaggio {
  id: string;
  istante: string;
  codice: string;
  verso: Verso;
  verde: boolean;
  goldenPass: boolean;
  /** persona sotto controllo: la segreteria riceve un avviso */
  segnalato: boolean;
  persona: PersonaEsito | null;
  motivi: Motivo[];
  carnetScalato: boolean;
}

/** Un turno di oggi visto dal banco: corso, categoria (tipo), colore del livello, orario, iscritti di oggi. */
export interface TurnoAlBanco {
  lezioneId: string;
  corsoId: string;
  corso: string;
  tipo: TipoCorso | null;
  colore: string | null;
  inizio: string;
  fine: string;
  iscritti: number;
}

/** La giornata al banco del tornello. */
export interface GiornataBanco {
  /** dentro: entrati e non usciti; null se oggi nessuno è passato dall'uscita */
  conteggi: { entrati: number; conCarnet: number; dentro: number | null; entrate: number; uscite: number; fermati: number };
  /** un segno per passaggio, dal primo all'ultimo; per i rossi anche chi e perché */
  linea: { id: string; istante: string; verde: boolean; verso: Verso; chi: string | null; motivo: string | null }[];
  /** gli ultimi passaggi, il più recente per primo */
  passaggi: Passaggio[];
  /** per persona: i turni di oggi */
  turni: Record<string, TurnoAlBanco[]>;
  /** per turno di oggi: quanti iscritti sono già entrati */
  arrivati: Record<string, number>;
  /** chi ha preso un rosso in entrata e non è più passato in verde, il più recente per primo */
  daSistemare: { passaggioId: string; istante: string; primaVolta: string; volte: number; codice: string; persona: PersonaEsito | null; motivi: Motivo[] }[];
  /** chi era fuori ed è poi passato in verde, il più recente per primo */
  sistemati: { passaggioId: string; fermatoIl: string; passatoIl: string; codice: string; persona: PersonaEsito | null; motivi: Motivo[] }[];
}

export type StatoBraccialetto = 'ATTIVO' | 'SMARRITO' | 'DISATTIVATO' | 'RESTITUITO';

export interface Braccialetto {
  id: string;
  codice: string;
  /** come nel gestionale attuale (decimale a 10 cifre), per i seriali di 4 byte */
  decimale: string | null;
  stato: StatoBraccialetto;
  statoDal: string;
  assegnatoIl: string;
  note: string | null;
  bannato: boolean;
}

export interface Ban {
  id: string;
  /** BAN blocca; SORVEGLIANZA («sotto controllo») fa passare e avvisa la segreteria */
  tipo: 'BAN' | 'SORVEGLIANZA';
  personaId: string | null;
  braccialettoId: string | null;
  codice: string | null;
  motivo: string;
  dal: string;
  al: string | null;
  revocatoIl: string | null;
  attivo: boolean;
}

export interface GoldenPass {
  id: string;
  motivo: string | null;
  dal: string;
  al: string | null;
  revocatoIl: string | null;
  attivo: boolean;
}

export interface Autorizzazione {
  id: string;
  tipo: 'USCITA_AUTONOMA' | 'ACCOMPAGNATORE';
  firmataDa: string | null;
  firmataIl: string | null;
  dal: string;
  al: string | null;
  note: string | null;
  revocataIl: string | null;
  attiva: boolean;
}

export interface SchedaAccessi {
  braccialetti: Braccialetto[];
  blocchi: Ban[];
  goldenPass: GoldenPass[];
  autorizzazioni: Autorizzazione[];
  passaggi: Passaggio[];
  adesso: EsitoTornello;
}

export interface Certificato {
  id: string;
  tipo: 'NON_AGONISTICO' | 'AGONISTICO' | 'PROVVISORIO';
  rilasciatoIl: string | null;
  scadenza: string;
  note: string | null;
  firmatoDa: string | null;
  valido: boolean;
  /** «Non più valido» (sospeso o revocato dal medico): dal giorno, il perché e chi/quando l'ha segnato (ADR 0031). Se tolto, restano chi e quando. */
  nonValidoDal?: string | null;
  nonValidoPerche?: PercheNonValido | null;
  nonValidoSegnatoDa?: string | null;
  nonValidoSegnatoIl?: string | null;
  nonValidoToltoDa?: string | null;
  nonValidoToltoIl?: string | null;
}

export type PercheNonValido = 'SOSPESO' | 'REVOCATO';

/** Una registrazione della scheda annullata (certificato, tesseramento, abbonamento): in un elenco a parte, accanto ai validi. Dal più recente. */
export interface Annullato {
  tipo: 'CERTIFICATO' | 'TESSERAMENTO' | 'ABBONAMENTO';
  id: string;
  /** il tipo del certificato o dell'abbonamento, la stagione del tesseramento */
  dettaglio: string;
  /** abbonamento: il nome del corso, se c'è (anche un carnet legato a un corso) */
  corso?: string | null;
  /** abbonamento a carnet: gli ingressi */
  ingressi?: number | null;
  dal: string | null;
  al: string | null;
  annullatoIl: string;
  annullatoDa: string | null;
  motivoVoce: string | null;
  /** solo con «Altro»; mai per il certificato */
  motivoTesto: string | null;
}

export interface Tesseramento {
  id: string;
  stagione: string;
  dal: string;
  al: string;
  importo: number | null;
  pagatoIl: string | null;
  valido: boolean;
}

export interface Abbonamento {
  id: string;
  tipo: 'CORSO' | 'CARNET';
  corsoId: string | null;
  corso: string | null;
  volteASettimana: number | null;
  ingressi: number | null;
  usati: number;
  residui: number | null;
  ultimoIngresso: string | null;
  dal: string;
  al: string | null;
  /** la fine allungata dei giorni di sospensione */
  alEffettivo: string | null;
  /** giorniAllungati e credito: quanto ha restituito la sospensione (ADR 0024) */
  sospensioni: { id: string; dal: string; al: string; motivo: string | null; giorniAllungati: number; credito: number }[];
  sospesoOggi: boolean;
  importo: number | null;
  note: string | null;
  valido: boolean;
  /** venduto dal listino: l'offerta, l'importo proposto e il motivo se è stato cambiato */
  offertaId: string | null;
  importoListino: number | null;
  motivoImporto: string | null;
}

export interface TurnoFrequentato {
  iscrizioneId: string;
  lezioneId: string;
  corsoId: string;
  corso: string;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  dal: string;
  al: string | null;
}

export interface SchedaCliente {
  persona: { id: string; nome: string; cognome: string; dataNascita: string | null; eta: number | null };
  anagrafica: Anagrafica;
  contatti: { email: string | null; telefono: string | null };
  famiglia: { tutori: Familiare[]; assistiti: Familiare[]; fratelli: Familiare[]; destinatari: string[] };
  consensi: Consenso[];
  email: EmailBreve[];
  certificati: Certificato[];
  tesseramenti: Tesseramento[];
  abbonamenti: Abbonamento[];
  /** certificati, tesseramenti e abbonamenti annullati: non contano per validità, tornello e scadenze */
  annullati?: Annullato[];
  turni: TurnoFrequentato[];
  attesa: InAttesa[];
  /** la stagione in corso (o la prossima, se non ce n'è una in corso); null se la società non ne ha impostate */
  stagioneProposta: StagioneBreve | null;
  /** le stagioni per cui proporre il tesseramento: quella in corso e, se manca poco, la prossima */
  stagioniTesseramento: StagioneBreve[];
  gruppi: GruppoDi[];
}

export type Sesso = 'M' | 'F';
export interface ModificaAnagrafica {
  nome: string;
  cognome: string;
  dataNascita: string | null;
  sesso: Sesso | null;
  luogoNascita: string | null;
  codiceFiscale: string | null;
  indirizzo: string | null;
  cap: string | null;
  citta: string | null;
  provincia: string | null;
  nazione: string | null;
  note: string | null;
}
export interface Anagrafica extends ModificaAnagrafica {
  id: string;
  email: string | null;
  telefono: string | null;
}

export type Relazione = 'MADRE' | 'PADRE' | 'TUTORE' | 'NONNO' | 'ALTRO';
/** Un tutore o un assistito o un fratello, con i dati del legame (per i fratelli: quello con il tutore in comune). */
export interface Familiare {
  legameId: string;
  personaId: string;
  nome: string;
  cognome: string;
  dataNascita: string | null;
  relazione: Relazione;
  comunicazioni: boolean;
  delegatoRitiro: boolean;
  email: string | null;
  telefono: string | null;
}
export interface NuovoTutore {
  tutoreId?: string | null;
  nome?: string;
  cognome?: string;
  codiceFiscale?: string | null;
  email?: string | null;
  telefono?: string | null;
  relazione: Relazione;
  comunicazioni: boolean;
  delegatoRitiro: boolean;
}

export type TipoConsenso = 'TRATTAMENTO' | 'MARKETING' | 'IMMAGINI';
export interface Consenso {
  id: string;
  tipo: TipoConsenso;
  firmatoDa: string | null;
  datoIl: string;
  validoFino: string | null;
  email: boolean;
  sms: boolean;
  cartaceo: boolean;
  revocatoIl: string | null;
  valido: boolean;
}
export interface NuovoConsenso {
  tipo: TipoConsenso;
  firmatoDa: string | null;
  datoIl: string | null;
  validoFino: string | null;
  email: boolean;
  sms: boolean;
  cartaceo: boolean;
}

export interface StagioneBreve {
  stagione: string;
  dal: string;
  al: string;
  importo: number | null;
}

/** I dati della società che usa il gestionale (ADR 0018). */
export interface DatiSocieta {
  nome: string;
  ragioneSociale: string | null;
  partitaIva: string | null;
  codiceFiscale: string | null;
  indirizzo: string | null;
  cap: string | null;
  citta: string | null;
  provincia: string | null;
  email: string | null;
  telefono: string | null;
  giorniAnticipo: number;
  /** pagamenti di più familiari insieme: uno unico, uno per persona, o si sceglie ogni volta */
  pagamentiFamiglia: PagamentiFamiglia;
  /** giorni per rispondere a un avviso della lista d'attesa */
  giorniRispostaAttesa: number;
}
export interface Stagione {
  id: string;
  nome: string;
  dal: string;
  al: string;
  quota: number | null;
  quotaRimborsabile: boolean;
  /** Solo per chi ha IMPOSTAZIONI: false = una stagione usata, non si elimina (`motivoBlocco` dice perché). */
  eliminabile?: boolean | null;
  motivoBlocco?: string | null;
}
export interface NuovaStagione {
  nome: string;
  dal: string;
  al: string;
  quota: number | null;
  quotaRimborsabile: boolean;
}
export interface GruppoClienti {
  id: string;
  nome: string;
  descrizione: string | null;
  attivo: boolean;
  persone: number;
  /** Giorni per rispondere a una proposta della campagna (1–60); null = quelli della campagna. La precedenza non sta più qui: è nei criteri di Impostazioni › Campagne di iscrizione (ADR 0026). */
  giorniPerRispondere: number | null;
  /** Le famiglie lo possono dichiarare nelle richieste, con questa frase; la segreteria lo verifica. */
  dichiarabile: boolean;
  fraseDichiarazione: string | null;
  daVerificare: number;
  /** Posto nell'elenco (l'elenco arriva già in quest'ordine); non dà precedenza a nessuno. */
  ordine: number;
  /** Solo per chi ha IMPOSTAZIONI; per gli altri null. */
  eliminabile: boolean | null;
  motivoBlocco: string | null;
  /** Ha persone attive o prezzi nel listino: l'eliminazione chiede la finestra con le conseguenze. */
  eliminazionePesante: boolean | null;
}
/** Cosa succede eliminando un gruppo (`GET /api/gruppi/{id}/eliminazione`): le righe di `conseguenze` sono già col plurale giusto. */
export interface EliminazioneGruppo {
  gruppo: string;
  pesante: boolean;
  bloccata: boolean;
  motivoBlocco: string | null;
  persone: number;
  daVerificare: number;
  prezzi: number;
  offerte: string[];
  conseguenze: string[];
}
export interface NuovoGruppo {
  nome: string;
  descrizione: string | null;
  /** In creazione: false = il gruppo nasce spento (default acceso). */
  attivo?: boolean;
  giorniPerRispondere?: number | null;
  dichiarabile?: boolean;
  fraseDichiarazione?: string | null;
}
export interface AppartenenzaDaVerificare {
  appartenenzaId: string;
  gruppoId: string;
  gruppo: string;
  frase: string | null;
  personaId: string;
  nome: string;
  cognome: string;
  dataNascita: string | null;
  dal: string;
}
export interface MembroGruppo {
  appartenenzaId: string;
  personaId: string;
  nome: string;
  cognome: string;
  dataNascita: string | null;
  dal: string;
  verificata: boolean;
}
export interface GruppoDi {
  appartenenzaId: string;
  gruppoId: string;
  nome: string;
  dal: string;
  /** Falso se dichiarata da una famiglia e non ancora verificata: intanto non dà vantaggi né prezzi. */
  verificata: boolean;
}

export type TipoOfferta = 'CORSO' | 'CARNET' | 'ALTRO';
/** Un prezzo: volte a settimana (1–7, 0 = open, null = prezzo unico), facoltativamente per un gruppo di clienti. */
export interface PrezzoOfferta {
  volte: number | null;
  gruppoId: string | null;
  importo: number;
}
export interface Offerta {
  id: string;
  stagioneId: string;
  nome: string;
  tipo: TipoOfferta;
  descrizione: string | null;
  ingressi: number | null;
  validitaMesi: number | null;
  validitaGiorni: number | null;
  corsoId: string | null;
  corsi: string[];
  riduzioneTardiva: boolean;
  attiva: boolean;
  ordine: number;
  prezzi: PrezzoOfferta[];
  /** Solo per chi ha IMPOSTAZIONI: false = già venduta, non si elimina (`motivoBlocco` dice perché; si può spegnere). */
  eliminabile: boolean | null;
  motivoBlocco: string | null;
}
export type NuovaOfferta = Omit<Offerta, 'id' | 'eliminabile' | 'motivoBlocco'>;
export type TipoRegolaPrezzo = 'RIDUZIONE_TARDIVA' | 'RATE' | 'RECESSO' | 'SOSPENSIONE';
export interface RegolaPrezzo {
  tipo: TipoRegolaPrezzo;
  attiva: boolean;
  parametri: Record<string, unknown>;
}
export interface PaginaListino {
  stagione: Stagione;
  offerte: Offerta[];
  regole: RegolaPrezzo[];
}
export interface PropostaPrezzo {
  offertaId: string;
  offerta: string;
  tipo: TipoOfferta;
  volte: number | null;
  listino: number;
  /** il prezzo di base, se quello applicato è di un gruppo */
  prezzoBase: number | null;
  gruppoId: string | null;
  riduzionePercentuale: number;
  riduzione: number;
  proposto: number;
  rate: { numero: number; scadenza: string | null; importo: number }[];
  al: string | null;
}
export interface Rimborso {
  base: number;
  percentuale: number;
  importo: number;
  /** dove va: nel borsellino, in denaro, o lo sceglie il cliente al banco (ADR 0024) */
  modo: 'BORSELLINO' | 'DENARO' | 'A_SCELTA';
  finoAl: string | null;
}
/** Cosa restituisce la regola di sospensione per uno stop (ADR 0024). */
export interface Restituzione {
  giorniStop: number;
  giorniRestituiti: number;
  importo: number;
  modo: 'ALLUNGA' | 'BORSELLINO' | 'A_SCELTA' | 'NESSUNA';
  /** perché non si restituisce niente */
  perche: string | null;
  settimaneMinime: number;
  settimaneCertificato: number;
}

export interface ParametroRegola {
  nome: string;
  etichetta: string;
  unita: string;
  valore: number | null;
  predefinito: number | null;
  facoltativo: boolean;
  seVuoto: string | null;
  max: number;
}

export interface RegolaAccesso {
  codice: string;
  nome: string;
  descrizione: string;
  ordine: number;
  valeConGoldenPass: boolean;
  attiva: boolean;
  parametri: ParametroRegola[];
  modificataIl: string | null;
}

export interface AbbonamentoInput {
  tipo?: 'CORSO' | 'CARNET';
  offertaId?: string | null;
  motivoImporto?: string | null;
  corsoId?: string | null;
  volteASettimana?: number | null;
  ingressi?: number | null;
  dal: string;
  al: string | null;
  importo?: number | null;
  note?: string | null;
}

/** Messaggio leggibile per un errore qualsiasi delle API. */
export function messaggioErrore(e: unknown, predefinito = 'Operazione non riuscita.'): string {
  return e instanceof ErroreApi ? e.message : predefinito;
}

export const TIPI_RICHIESTA: Record<TipoRichiesta, string> = {
  CAMBIO_ORARIO: 'Cambio orario',
  SOSTITUZIONE: 'Sostituzione',
  SCAMBIO: 'Scambio',
};

export const STATI_RICHIESTA: Record<StatoRichiesta, string> = {
  IN_ATTESA_COLLEGA: 'Attende un collega',
  IN_ATTESA_APPROVAZIONE: 'Da approvare',
  APPROVATA: 'Approvata',
  RESPINTA: 'Respinta',
  ANNULLATA: 'Annullata',
};

// ── Pagamenti ──

export interface EsitoTermine {
  annullato: number;
  rimborso: Rimborso | null;
}

export type StatoAddebito = 'DA_PAGARE' | 'SCADUTO' | 'PAGATO' | 'ANNULLATO' | 'CREDITO';

export interface Addebito {
  id: string;
  personaId: string;
  persona: string | null;
  descrizione: string;
  importo: number;
  pagato: number;
  residuo: number;
  scadenza: string;
  stato: StatoAddebito;
  origine: 'ABBONAMENTO' | 'TESSERAMENTO' | 'ALTRO' | 'RIMBORSO';
  riferimentoId: string | null;
  rata: number | null;
  rate: number | null;
  note: string | null;
  annullatoIl: string | null;
  motivoAnnullamento: string | null;
  /** ADR 0031: chi ha annullato, la voce scelta, il testo libero (con «Altro»), annullato a catena */
  annullatoDa?: string | null;
  motivoVoce?: string | null;
  motivoTesto?: string | null;
  annulloAutomatico?: boolean;
  /** Solo per chi ha PAGAMENTI_ANNULLA: si può annullare adesso? `bloccoAnnullo` dice perché no (due righe) e cosa fare. */
  annullabile?: boolean | null;
  bloccoAnnullo?: string | null;
  pagamenti: { pagamentoId: string; data: string; importo: number }[];
}

export interface MetodoUsato {
  id: string;
  /** vuoto se il metodo è stato eliminato: restano nome e proprietà com'erano alla registrazione */
  metodoId: string | null;
  metodo: string;
  importo: number;
  daIncassare: boolean;
  /** finisce nel cassetto (di solito i contanti) */
  contanti: boolean;
  incassatoIl: string | null;
  riferimento: string | null;
}

export interface PagamentoRegistrato {
  id: string;
  data: string;
  importo: number;
  paganteId: string;
  pagante: string | null;
  metodi: MetodoUsato[];
  voci: { addebitoId: string; descrizione: string; personaId: string | null; persona: string | null; importo: number }[];
  note: string | null;
  registratoDa: string | null;
  registratoIl: string;
  annullatoIl: string | null;
  motivoAnnullamento: string | null;
  annullatoDa?: string | null;
  motivoVoce?: string | null;
  motivoTesto?: string | null;
  annulloAutomatico?: boolean;
  annullabile?: boolean | null;
  bloccoAnnullo?: string | null;
  /** Annullato con i contanti restituiti (ADR 0031): resta tra le entrate del suo giorno, compensato dall'uscita di restituzione. */
  annullatoDopo?: boolean;
  /** Con `annullatoDopo`: l'importo pagato davvero; `importo` e `metodi` portano solo la parte in contanti (la carta è stornata sul POS). */
  importoOriginale?: number | null;
}

export interface TotaliConto {
  daPagare: number;
  scaduto: number;
  credito: number;
  daIncassare: number;
}

/** Come un familiare del conto sta rispetto alla persona: ASSISTITO = ne è il tutore (un figlio), TUTORE, FRATELLO (ADR 0035). */
export type LegameFamiliare = 'ASSISTITO' | 'TUTORE' | 'FRATELLO';

export interface Conto {
  personaId: string;
  totali: TotaliConto;
  addebiti: Addebito[];
  pagamenti: PagamentoRegistrato[];
  famiglia: { personaId: string; nome: string; relazione: string | null; legame: LegameFamiliare; totali: TotaliConto; aperti: Addebito[] }[];
  paganti: { personaId: string; nome: string; relazione: string | null }[];
  /** il borsellino di chi può pagare: euro per il metodo «Borsellino» */
  borsellini: { personaId: string; euro: number; crediti: number }[];
}

export interface NuovoPagamento {
  paganteId: string;
  data?: string | null;
  importo?: number | null;
  addebiti: string[];
  metodi: { metodoId: string; importo: number; riferimento?: string | null }[];
  note?: string | null;
  /** con addebiti di più persone: un pagamento per persona (se la società lascia scegliere) */
  separati?: boolean;
}

export type PagamentiFamiglia = 'INSIEME' | 'PER_PERSONA' | 'A_SCELTA';

export interface ImpostazioniAnnullamenti {
  limitePagamenti: LimitePagamenti;
}

export interface MetodoPagamento {
  id: string;
  nome: string;
  daIncassare: boolean;
  /** finisce nel cassetto: conta nei contanti attesi alla chiusura di cassa */
  contanti: boolean;
  /** alla chiusura di cassa si riscontra con lo scontrino del POS */
  riscontro: boolean;
  attivo: boolean;
  ordine: number;
  borsellino: boolean;
  /** solo per chi ha il permesso «Impostazioni»: se si può eliminare adesso e, se no, perché (null per gli altri) */
  eliminabile?: boolean | null;
  motivoBlocco?: string | null;
}

export interface NuovoMetodoPagamento {
  nome: string;
  daIncassare?: boolean;
  contanti?: boolean;
  riscontro?: boolean;
  attivo?: boolean;
  ordine?: number;
}

export interface Incassi {
  da: string;
  a: string;
  totale: number;
  /** metodoId vuoto = metodo eliminato (il nome è quello della copia); più eliminati sono righe distinte */
  perMetodo: { metodoId: string | null; metodo: string; importo: number; daIncassare: number; uscite: number }[];
  pagamenti: PagamentoRegistrato[];
  /** soldi restituiti (cauzione, credito in denaro) */
  uscite: { id: string; data: string; personaId: string; persona: string | null; metodoId: string | null; metodo: string; contanti: boolean; importo: number; descrizione: string; registratoDa: string | null; registratoIl: string;
    /** per una restituzione: il pagamento annullato di cui rende i contanti (ADR 0031) */
    pagamentoId?: string | null }[];
}

export interface DaIncassare {
  id: string;
  pagamentoId: string;
  data: string;
  paganteId: string;
  pagante: string | null;
  metodo: string;
  importo: number;
  riferimento: string | null;
  per: string[];
}

// ── Borsellino, servizi e dispositivi ──

export type ModoRestituzione = 'DENARO' | 'BORSELLINO';

export interface RegoleBorsellino {
  valoreCredito: number;
  ricaricaMinima: number;
  validitaEuroMesi: number | null;
  trasferibile: boolean;
  restituibile: boolean;
  cauzione: number;
  cauzioneRiconsegna: ModoRestituzione | 'A_SCELTA';
  creditiRiconsegna: boolean;
  creditiSmarrimento: 'RESTANO' | 'PERSI';
  /** dove sta il credito di phon e docce (ADR 0025): nel gestionale (macchine collegate) o sul braccialetto */
  creditiSu: 'SERVER' | 'BRACCIALETTO';
}

/** La memoria di un braccialetto letta dal lettore: il seriale e i blocchi da 16 byte in esadecimale (ADR 0025). */
export interface MemoriaChip {
  uid: string;
  blocchi: Record<number, string>;
}
/** Cosa deve leggere il lettore: il tipo di chip, le chiavi dei settori, i blocchi. */
export interface AccessoChip {
  chip: string | null;
  chiavi: { settore: number; tipo: string; chiave: string }[];
  blocchi: number[];
}
export interface StatoCreditiBraccialetto {
  sulBraccialetto: boolean;
  formato: string;
  nomeFormato: string;
  /** false = il formato non è ancora noto: niente letture né scritture dal lettore */
  pronto: boolean;
  nota: string;
  /** solo a chi ricarica o imposta */
  accesso: AccessoChip | null;
}
export interface RicaricaInSospeso {
  operazione: string;
  creditiPrima: number;
  creditiDopo: number;
  importo: number;
  creataIl: string;
}
/** L'ultimo saldo visto su un braccialetto: con le macchine non collegate i crediti veri possono solo essere di meno. */
export interface SaldoChip {
  braccialettoId: string;
  codice: string;
  attivo: boolean;
  crediti: number | null;
  fonte: 'LETTURA' | 'SCRITTURA' | 'A_MANO' | null;
  aggiornatoIl: string | null;
  inSospeso: RicaricaInSospeso | null;
}
export interface EsitoLetturaChip {
  crediti: number;
  prima: number | null;
  consumati: number;
  inSospeso: RicaricaInSospeso | null;
}
export interface RicaricaPreparata {
  operazione: string;
  creditiPrima: number;
  creditiDopo: number;
  comprati: number;
  scrivi: Record<number, string>;
}
export interface EsitoMacchinaSimulata {
  via: boolean;
  messaggio: string;
  crediti: number;
  creditiUsati: number;
  scrivi: Record<number, string>;
}

export interface SaldoBorsellino {
  euro: number;
  crediti: number;
  valoreCrediti: number;
  prossimaScadenza: string | null;
  inScadenza: number;
}

export interface MovimentoBorsellino {
  id: string;
  saldo: 'EURO' | 'CREDITI';
  quantita: number;
  causale: string;
  descrizione: string;
  scadenza: string | null;
  controparte: string | null;
  creatoIl: string;
  creatoDa: string | null;
}

export interface SchedaBorsellino {
  personaId: string;
  saldo: SaldoBorsellino;
  regole: RegoleBorsellino;
  movimenti: MovimentoBorsellino[];
  trasferibileA: { personaId: string; nome: string; relazione: string | null }[];
}

export interface EsitoRiconsegna {
  cauzione: number;
  modoCauzione: string | null;
  crediti: number;
  valoreCrediti: number;
  modoCrediti: string | null;
}

export interface Servizio {
  id: string;
  nome: string;
  crediti: number;
  gratuitiAlGiorno: number;
  minuti: number | null;
  attivo: boolean;
  ordine: number;
  /** Solo per chi ha IMPOSTAZIONI; `false`: c'è qualcosa in corso che lo usa e `motivoBlocco` dice cosa. */
  eliminabile?: boolean | null;
  motivoBlocco?: string | null;
  /** Conteggi per chi ha IMPOSTAZIONI (altrimenti null): quante volte è stato usato e quante macchine ha. */
  utilizzi?: number | null;
  macchine?: number | null;
}

export interface NuovoServizio {
  nome: string;
  crediti: number;
  gratuitiAlGiorno?: number;
  minuti?: number | null;
  attivo?: boolean;
}

export interface Dispositivo {
  id: string;
  nome: string;
  tipo: 'SERVIZIO' | 'SALDO';
  servizioId: string | null;
  servizio: string | null;
  attivo: boolean;
  creatoIl: string;
  ultimoContatto: string | null;
  utilizziOggi: number;
  eliminabile?: boolean | null;
  motivoBlocco?: string | null;
  /** Gli utilizzi nello storico, per chi ha IMPOSTAZIONI (altrimenti null). */
  utilizzi?: number | null;
}

export interface NuovoDispositivo {
  nome: string;
  tipo?: 'SERVIZIO' | 'SALDO';
  servizioId?: string | null;
  attivo?: boolean;
}

export interface DispositivoCreato {
  dispositivo: Dispositivo;
  chiave: string;
}

export interface RispostaMacchina {
  via: boolean;
  esito: string;
  messaggio: string;
  nome: string | null;
  crediti: number | null;
  creditiUsati: number;
  minuti: number | null;
  euro: number | null;
}

export interface Utilizzo {
  id: string;
  istante: string;
  dispositivoId: string | null;
  dispositivo: string | null;
  servizio: string | null;
  codice: string;
  personaId: string | null;
  persona: string | null;
  esito: string;
  crediti: number;
  postazione: string | null;
  simulato: boolean;
}

// ── Cassa ─────────────────────────────────────────────────────────────

export type CasseModo = 'UNICA' | 'PER_POSTAZIONE';
export type FondoModo = 'FISSO' | 'RIPORTATO' | 'CONTATO';
export type ChiusuraModo = 'TURNO' | 'GIORNATA';
export type TipoMovimentoCassa = 'VERSAMENTO' | 'SPESA' | 'AGGIUNTA';

export type ControlloModo = 'NESSUNA' | 'OLTRE' | 'TUTTE';

export interface ImpostazioniCassa {
  casse: CasseModo;
  fondo: FondoModo;
  importoFondo: number;
  chiusura: ChiusuraModo;
  /** conta alla cieca: gli attesi si vedono al confronto */
  cieca: boolean;
  /** differenza tollerata (0 = ogni differenza) */
  tolleranza: number;
  controllo: ControlloModo;
  /** si pagano piccole spese con la cassa */
  spese: boolean;
  /** conto della cassaforte e dei versamenti in banca */
  banca: boolean;
  /** ore dopo cui una cassa aperta fa scattare l'avviso (0 = mai) */
  oreAvviso: number;
}

export interface RiscontroScritto {
  metodoId: string;
  importo: number;
}

/** Un metodo riscontrato con il POS: atteso dai pagamenti, scritto dallo scontrino (null = non scritto). */
export interface RiscontroCassa {
  /** vuoto per un metodo eliminato e per le chiusure salvate prima che si tenesse l'id */
  metodoId?: string | null;
  metodo: string;
  atteso: number;
  dichiarato: number | null;
  differenza: number;
}

export interface Cassa {
  id: string;
  nome: string;
  attiva: boolean;
  principale: boolean;
  ordine: number;
  /** solo per chi ha il permesso «Impostazioni»: se si può eliminare adesso (mai aperta) e, se no, perché */
  eliminabile?: boolean | null;
  motivoBlocco?: string | null;
  /** sessioni chiuse nello storico (solo per chi ha «Impostazioni») */
  sessioni?: number | null;
}

/** Con la conta alla cieca, finché la cassa è aperta, entrati, usciti e attesi sono null (e perMetodo è vuoto). */
export interface ContiCassa {
  fondo: number;
  entrati: number | null;
  usciti: number | null;
  versamenti: number;
  spese: number;
  aggiunte: number;
  attesi: number | null;
  perMetodo: { metodoId?: string | null; metodo: string; contanti: boolean; entrate: number; uscite: number }[];
  pagamenti: number;
  quanteEntrate: number;
  quanteUscite: number;
}

/** Un'apertura e chiusura; id vuoto = quella che si aprirebbe adesso. «contanti» e «movimenti» solo nel dettaglio. */
/** Un'entrata o un'uscita in contanti della sessione. */
export interface VoceContanti {
  id: string;
  tipo: 'ENTRATA' | 'USCITA';
  istante: string;
  metodo: string;
  importo: number;
  chi: string | null;
  descrizione: string;
  operatore: string | null;
  aCassaChiusa: boolean;
  /** (solo nell'elenco di una chiusura fatta) annullata dopo la chiusura, che però la conta com'era */
  annullatoDopo?: boolean;
  /** per un'uscita: il pagamento annullato di cui rende i contanti (ADR 0031) */
  pagamentoId?: string | null;
}

export interface SessioneCassa {
  id: string | null;
  cassaId: string;
  cassa: string;
  dal: string;
  apertaIl: string | null;
  apertaDa: string | null;
  esplicita: boolean;
  fondo: number;
  fondoAtteso: number | null;
  chiusaIl: string | null;
  chiusaDa: string | null;
  attesi: number | null;
  contati: number | null;
  differenza: number | null;
  lasciato: number | null;
  versato: number | null;
  note: string | null;
  conti: ContiCassa;
  contanti: VoceContanti[] | null;
  movimenti: { id: string; tipo: TipoMovimentoCassa; importo: number; descrizione: string; registratoDa: string | null; registratoIl: string; annullato: boolean }[] | null;
  /** conta alla cieca: gli importi si vedono al confronto */
  nascosti: boolean;
  primoConteggio: number | null;
  riscontri: RiscontroCassa[] | null;
  daControllare: boolean;
  controllataIl: string | null;
  controllataDa: string | null;
  notaControllo: string | null;
  /** finito in cassaforte (versato alla chiusura + versamenti durante il turno) */
  perCassaforte: number | null;
  inBanca: boolean;
}

export interface EsitoConfronto {
  sessione: SessioneCassa;
  contati: number;
  differenza: number;
  oltre: boolean;
  primoConteggio: number | null;
  riscontri: RiscontroCassa[];
  notaObbligatoria: boolean;
  daControllare: boolean;
}

export interface AvvisiCassa {
  daControllare: number;
  aperteDaTroppo: { cassaId: string; cassa: string; apertaIl: string; apertaDa: string | null }[];
  inCassaforte: number | null;
}

export interface VersamentoBanca {
  id: string;
  data: string;
  importo: number;
  distinta: string | null;
  note: string | null;
  registratoDa: string | null;
  registratoIl: string;
  annullato: boolean;
}

export interface Cassaforte {
  totale: number;
  chiusure: SessioneCassa[];
  versamenti: VersamentoBanca[];
}

export interface StatoCassa {
  cassa: Cassa;
  aperta: boolean;
  apertaDaTroppo: boolean;
  corrente: SessioneCassa;
  ultimaChiusa: SessioneCassa | null;
  fondoProposto: number;
}

export interface PaginaCassa {
  impostazioni: ImpostazioniCassa;
  casse: Cassa[];
  stati: StatoCassa[];
  /** i metodi da riscontrare con il POS alla chiusura */
  daRiscontrare: { id: string; nome: string }[];
  avvisi: AvvisiCassa;
}

// ── Campagne di iscrizione (ADR 0026, fase 1): il contratto dell'API ─────────────────────────────────
// I nomi che in questo file esistono già (`Richiesta`, `Evento`, `TipoEvento`…) sono quelli dello staff e del piano:
// qui portano il suffisso `Campagna` o `Richiesta` (`RichiestaCampagna`, `EventoRichiesta`).

export type { StatoCampagna };
export type StatoRichiestaDiCampagna = StatoRichiestaCampagna;
export type TipoRichiestaCampagna = 'RICONFERMA' | 'NUOVA';
export type StatoProposta = 'BOZZA' | 'APERTA' | 'ACCETTATA' | 'RIFIUTATA' | 'SCADUTA' | 'RITIRATA';
export type TipoProposta = 'RICONFERMA' | 'NUOVA' | 'SCORRIMENTO';
/** `APP` arriva solo dall'app delle famiglie: il gestionale non lo manda (400). */
export type CanaleCampagna = 'SPORTELLO' | 'TELEFONO' | 'EMAIL' | 'MODULO' | 'APP';
export type RifiutoTurno = 'RESTA' | 'ESCE';
export type TipoCriterio = 'FREQUENTAVA' | 'FRATELLO' | 'GRUPPO';
export type TipoEventoRichiesta = 'PREPARATA' | 'CORSO_CAMBIATO' | 'INVIATA' | 'AVVISATA' | 'CONFERMA' | 'RINUNCIA' | 'ISCRITTA' | 'SCADUTA' | 'RIPRISTINATA' | 'NOTA' | 'ANNULLATA'
  | 'RICHIESTA' | 'MODIFICATA' | 'CATEGORIA' | 'RIFIUTO_TURNO' | 'RIENTRATA' | 'RICEVUTA' | 'SALTATA' | 'IN_ATTESA' | 'CHIUSA' | 'RECESSO';
export type TipoCategoria = 'FREQUENTAVA' | 'FRATELLO' | 'GRUPPO' | 'ARRIVO' | 'DOPO_CHIUSURA';
export type AvvisoNuova = 'GIA_RICHIESTA' | 'HA_RICONFERMA' | 'RACCOLTA_NON_APERTA' | 'PRECEDENZE_CHIUSE';
export type AvvisoAnteprima = 'SENZA_ESITO' | 'SENZA_LIVELLO_SUCCESSIVO' | 'FUORI_CAMPAGNA' | 'PASSAGGIO' | 'GIA_PREPARATA';

export interface CriterioCampagna {
  tipo: TipoCriterio;
  gruppoId: string | null;
  gruppoNome: string | null;
}
export interface TestoCampagna { oggetto: string; testo: string }
export interface ImpostazioniCampagne {
  durataRiconferma: number;
  durataNuova: number;
  durataScorrimento: number;
  scadenzaAutomatica: boolean;
  rifiutoTurno: RifiutoTurno;
  fratelliStessoTurno: boolean;
  prefisso: string;
  /** Pagare per confermare (fase 4): spento di base; acceso serve l'importo (> 0). Assenti nei server più vecchi. */
  acconto?: boolean;
  accontoImporto?: number | null;
  criteri: CriterioCampagna[];
  testi: { riconferma: TestoCampagna; proposta: TestoCampagna; scorrimento: TestoCampagna; scadenza: TestoCampagna;
    /** lo scorrimento su un turno che la famiglia non aveva scelto: ha `{motivo}` e `{codice}` (fase 4, assente nei server più vecchi) */
    scorrimentoNonScelto?: TestoCampagna };
}

export interface Periodo {
  id: string;
  stagioneId: string;
  nome: string;
  dal: string;
  al: string;
  campagne: number;
  eliminabile: boolean;
  motivoBlocco: string | null;
}
export interface PeriodoInput { nome: string; dal: string; al: string }

/** Un turno visto dalla campagna: posti null = senza limite (liberi null); liberi negativo = soprannumero. */
export interface TurnoBreve {
  lezioneId: string;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  posti: number | null;
  occupati: number;
  liberi: number | null;
  /** i posti del turno, senza il limite della campagna (`posti` è quello della campagna; fase 3, assente nei server più vecchi) */
  postiTurno?: number | null;
  /** stesso giorno e ora del turno di provenienza */
  stessoOrario: boolean;
  /** posizione tra i turni preferiti della richiesta (1 = il primo) */
  preferenza: number | null;
}
export interface Contatori {
  totale: number;
  daProporre: number;
  /** DA_PROPORRE senza indirizzo email */
  daChiamare: number;
  proposte: number;
  scadute: number;
  /** confermate, turno da assegnare */
  accettate: number;
  iscritte: number;
  rinunciate: number;
  annullate: number;
}
/** Dove sta una richiesta nuova: le categorie e le posizioni le dà il server, il client non le calcola. */
export interface CategoriaRichiesta {
  indice: number;
  tipo: TipoCategoria;
  nome: string;
  /** solo per lo staff, mai nella ricevuta: «Nora Saggio in Delfino Giallo» */
  motivo: string | null;
  corretta: boolean;
}
/** Dove andrebbe la richiesta se i gruppi dichiarati non ancora verificati lo fossero. */
export interface SeVerificato { categoria: CategoriaRichiesta; posizione: number }
export interface GruppoDichiarato { appartenenzaId: string; gruppoId: string; nome: string; verificata: boolean }
export interface ContatoriNuove { totale: number; inGraduatoria: number; proposte: number; accettate: number; iscritte: number; scadute: number; rinunciate: number }

export interface CampagnaBreve {
  id: string;
  nome: string;
  impiantoId: string;
  stagioneId: string;
  periodoId: string | null;
  periodoNome: string | null;
  dal: string;
  al: string;
  stato: StatoCampagna;
  corsi: number;
  apertaIl: string | null;
  chiusaIl: string | null;
  contatori: Contatori;
  contatoriNuove: ContatoriNuove;
  /** il giorno in cui si sono fissate categoria e posizione di chi è arrivato entro la chiusura delle precedenze */
  precedenzeFotografateIl: string | null;
  /** dalla prima richiesta nuova non annullata i criteri non cambiano più */
  criteriBloccati: boolean;
}
export interface RigaCorso {
  corsoId: string;
  nome: string;
  colore: string | null;
  iscrittiAlRiferimento: number;
  confermati: number;
  rinunce: number;
  daProporre: number;
  posti: number | null;
  occupati: number;
  liberi: number | null;
  /** richieste nuove non annullate */
  nuove: number;
  /** null = un turno senza limite */
  postiPerINuovi: number | null;
  /** richieste con una bozza di assegnazione (fase 3; assente nei server più vecchi) */
  bozze?: number;
}
export interface Campagna extends Omit<CampagnaBreve, 'corsi'> {
  stagioneNome: string;
  dataRiferimento: string;
  durataRiconferma: number;
  durataNuova: number;
  durataScorrimento: number;
  scadenzaAutomatica: boolean;
  rifiutoTurno: RifiutoTurno;
  fratelliStessoTurno: boolean;
  prefisso: string;
  acconto?: boolean;
  accontoImporto?: number | null;
  raccoltaDal: string | null;
  chiusuraPrecedenze: string | null;
  criteri: CriterioCampagna[];
  corsi: RigaCorso[];
  prossimaScadenza: string | null;
  quantiAllaProssimaScadenza: number;
  /** ciò che l'utente può fare adesso */
  azioni: { modifica: boolean; elimina: boolean; apri: boolean; prepara: boolean; invia: boolean; nuovaRichiesta: boolean; criteri: boolean;
    /** campagna aperta e permesso «Iscrizioni»: fase 3, assente nei server più vecchi */
    assegna?: boolean;
    /** c'è qualcuno in coda e il permesso «Iscrizioni» (fase 4) */
    scorrimento?: boolean;
    /** campagna aperta e permesso «Campagne» (fase 4) */
    chiudi?: boolean };
}
export interface CampagnaInput {
  nome: string;
  impiantoId: string;
  stagioneId: string;
  periodoId: string | null;
  corsi: string[];
  dataRiferimento: string | null;
  durataRiconferma: number | null;
  durataNuova: number | null;
  durataScorrimento: number | null;
  scadenzaAutomatica: boolean | null;
  rifiutoTurno: RifiutoTurno | null;
  fratelliStessoTurno: boolean | null;
  prefisso: string | null;
  acconto?: boolean | null;
  accontoImporto?: number | null;
  raccoltaDal: string | null;
  chiusuraPrecedenze: string | null;
}

export interface RigaAnteprima {
  iscrizioneId: string;
  personaId: string;
  nome: string;
  cognome: string;
  eta: number | null;
  daCorsoId: string;
  daCorso: string;
  daTurno: { lezioneId: string; giornoSettimana: number; inizio: string; fine: string };
  esito: EsitoLivello | null;
  corsoPropostoId: string;
  corsoProposto: string;
  turnoPropostoId: string | null;
  avvisi: AvvisoAnteprima[];
  preparabile: boolean;
}
export interface Anteprima {
  dataRiferimento: string;
  righe: RigaAnteprima[];
  quanti: { righe: number; preparabili: number; senzaEsito: number; senzaLivelloSuccessivo: number; fuoriCampagna: number; passaggi: number; giaPreparate: number };
}
export interface EsitoPreparazione { preparate: number; saltate: { iscrizioneId: string; motivo: string }[] }
export interface PostoCampagna {
  lezioneId: string;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  posti: number | null;
  iscritti: number;
  postiTenuti: number;
  liberi: number | null;
}
export interface RiconfermaTardivaInput {
  personaId: string;
  corsoId: string;
  iscrizioneId: string | null;
  lezioneId: string | null;
  nota: string;
  soprannumero?: boolean;
}

export interface EventoRichiesta {
  id: string;
  tipo: TipoEventoRichiesta;
  registratoIl: string;
  /** null = «dal gestionale» (la scadenza automatica) */
  registratoDa: { personaId: string; nome: string } | null;
  giorno: string | null;
  canale: CanaleCampagna | null;
  nota: string | null;
  perContoDellaFamiglia: boolean;
}
export interface Proposta {
  id: string;
  tipo: TipoProposta;
  stato: StatoProposta;
  turni: TurnoBreve[];
  inviataIl: string | null;
  scadeIl: string | null;
  avvisataIl: string | null;
  avvisataCome: 'EMAIL' | 'A_VOCE' | null;
}
export interface RigaRichiesta {
  id: string;
  campagnaId: string;
  campagna: string;
  campagnaStato: StatoCampagna;
  tipo: TipoRichiestaCampagna;
  stato: StatoRichiestaCampagna;
  personaId: string;
  nome: string;
  cognome: string;
  eta: number | null;
  daCorsoId: string | null;
  daCorso: string | null;
  corsoId: string;
  corso: string;
  esito: EsitoLivello | null;
  volte: number;
  /** dell'iscrizione se ISCRITTA, altrimenti il primo della proposta corrente (null = turno da assegnare) */
  turno: TurnoBreve | null;
  scadeIl: string | null;
  scadutaDaGiorni: number | null;
  avvisataIl: string | null;
  avvisataCome: 'EMAIL' | 'A_VOCE' | null;
  conEmail: boolean;
  /** il gruppo che ha allungato la durata */
  gruppo: { nome: string; giorni: number } | null;
  tardiva: boolean;
  ultimoEvento: { tipo: TipoEventoRichiesta; registratoIl: string } | null;
  /** solo le richieste nuove */
  codice: string | null;
  posizione: number | null;
  /** fase 4: l'acconto della conferma («DA_PAGARE», «IN_PARTE», «PAGATO»); assenti nei server più vecchi */
  acconto?: { importo: number; scadenza: string | null; stato: 'DA_PAGARE' | 'IN_PARTE' | 'PAGATO' } | null;
  /** quando è stata passata alla prossima nello scorrimento (null = non saltata) */
  saltataIl?: string | null;
  aspettaFinoAl?: string | null;
}
export interface RichiestaCampagna extends RigaRichiesta {
  tutori: { personaId: string; nome: string; cognome: string; relazione: string; comunicazioni: boolean; email: string | null; telefono: string | null }[];
  preferenze: TurnoBreve[];
  stessoTurno: boolean;
  proposta: Proposta | null;
  proposte: Proposta[];
  storico: EventoRichiesta[];
  nota: string | null;
  iscrizioneId: string | null;
  abbonamentoId: string | null;
  motivoAnnullo: string | null;
  arrivataIl: string;
  canale: CanaleCampagna | null;
  qualsiasiTurno: boolean;
  /** categoria, posizione e `seVerificato` solo per le richieste nuove */
  categoria: CategoriaRichiesta | null;
  posizione: number | null;
  totaleInGraduatoria: number | null;
  seVerificato: SeVerificato | null;
  stessoTurnoDi: { richiestaId: string; nome: string } | null;
  gruppiDichiarati: GruppoDichiarato[];
  /** i turni rifiutati: non si propongono più (salvo rimetterli tra le preferenze) */
  turniEsclusi: TurnoBreve[];
  /** la riconferma da cui la richiesta è rientrata tra le nuove */
  daRichiestaId: string | null;
  /** sulla riconferma CHIUSA: la richiesta nuova nata da lei */
  versoRichiestaId: string | null;
  /** L'altro capo del rientro con il suo codice (`codice` null se è una riconferma); assente nei server vecchi: si ripiega sugli id. */
  daRichiesta?: { id: string; codice: string | null } | null;
  versoRichiesta?: { id: string; codice: string | null } | null;
  azioni: { invia: boolean; avvisata: boolean; rispondi: boolean; iscrivi: boolean; ripristina: boolean; segnaScaduta: boolean; cambiaCorso: boolean; annulla: boolean; nota: boolean;
    proponi: boolean; modifica: boolean; categoria: boolean; rientraNuova: boolean; ricevuta: boolean;
    /** fase 4: rinuncia dopo l'accettazione (recesso), lista d'attesa, «Passa alla prossima» */
    rinunciaConRimborso?: boolean; attesa?: boolean; salta?: boolean };
}
export interface InvioProposte {
  richieste: string[];
  scadeIl: string | null;
  modo: 'EMAIL' | 'A_VOCE';
  /** Entrambi null (o assenti) = per ogni richiesta il testo di partenza del suo tipo; uno solo → 400. */
  oggetto?: string | null;
  testo?: string | null;
  canale?: 'TELEFONO' | 'SPORTELLO' | null;
  giorno?: string | null;
}
export interface EsitoInvio { inviate: number; aVoce: number; nonInviate: number; daChiamare: { richiestaId: string; nome: string }[] }
export interface AbbonamentoProposto {
  offertaId: string;
  offerta: string;
  volte: number | null;
  listino: number;
  prezzoStagione: number;
  /** solo con il periodo: la percentuale di stagione che il periodo copre */
  percentualePeriodo: number | null;
  settimane: number | null;
  settimaneStagione: number | null;
  proposto: number;
  riduzionePercentuale: number;
  rate: { numero: number; scadenza: string | null; importo: number }[];
  al: string | null;
}
export interface IscrizioneDaRichiesta {
  dal: string;
  al: string;
  volte: number;
  turni: TurnoBreve[];
  abbonamento: { offerte: { id: string; nome: string }[]; proposta: AbbonamentoProposto | null };
}
export interface IscriviRichiesta {
  turni: string[];
  soprannumero?: boolean;
  abbonamento: { offertaId: string; volteASettimana?: number | null; importo?: number | null; motivoImporto?: string | null } | null;
}
export interface RispostaRichiesta {
  esito: 'CONFERMA' | 'RINUNCIA' | 'RIFIUTA_TURNO';
  canale: CanaleCampagna;
  giorno: string | null;
  nota: string | null;
  turni: string[] | null;
  stessoTurno: boolean | null;
  iscrivi: IscriviRichiesta | null;
  /** con l'acconto, la conferma senza `iscrivi` porta comunque l'abbonamento (fase 4) */
  abbonamento?: IscriviRichiesta['abbonamento'];
}

// ── Campagne di iscrizione, fase 2: richieste nuove, graduatoria, ricevuta ──────────────────────────

/** Una persona già nota (`personaId`) o una nuova (nome, cognome, nascita): come l'iscrizione a un turno. */
export type PersonaNuovaRichiesta = { personaId: string } | { nuovaPersona: { nome: string; cognome: string; dataNascita: string | null } };
export interface GruppoNuovaRichiesta { gruppoId: string; verificato: boolean }
export interface NuovaRichiestaInput {
  persona: PersonaNuovaRichiesta;
  richiedenteId: string | null;
  corsoId: string;
  volte: number;
  preferenze: string[];
  qualsiasiTurno: boolean;
  stessoTurnoDi: string | null;
  gruppi: GruppoNuovaRichiesta[];
  canale: CanaleCampagna;
  /** istante ISO; null = adesso */
  arrivataIl: string | null;
  nota: string | null;
  confermaPeggiorano?: boolean | null;
}
export interface ModificaRichiestaInput {
  volte: number;
  preferenze: string[];
  qualsiasiTurno: boolean;
  stessoTurnoDi: string | null;
  richiedenteId: string | null;
  /** solo aggiunte */
  gruppi: GruppoNuovaRichiesta[];
  /** cambia solo con il permesso CAMPAGNE, e vuole la nota */
  arrivataIl: string | null;
  nota: string | null;
  confermaPeggiorano?: boolean | null;
}
export interface AnteprimaNuova {
  categoria: CategoriaRichiesta;
  posizione: number;
  /** le righe del corso contando questa */
  totale: number;
  postiPerINuovi: number | null;
  seVerificato: SeVerificato | null;
  fratelli: { richiestaId: string; personaId: string; nome: string; corso: string; turno: TurnoBreve | null }[];
  gruppiDichiarabili: { gruppoId: string; nome: string; frase: string; appartenenza: GruppoDichiarato | null }[];
  avvisi: AvvisoNuova[];
}
export interface RigaGraduatoria {
  richiestaId: string;
  posizione: number | null;
  categoria: CategoriaRichiesta;
  codice: string;
  personaId: string;
  nome: string;
  cognome: string;
  eta: number | null;
  arrivataIl: string;
  canale: CanaleCampagna | null;
  volte: number;
  preferenze: TurnoBreve[];
  qualsiasiTurno: boolean;
  stato: StatoRichiestaCampagna;
  scadeIl: string | null;
  entroIPosti: boolean;
  /** i nomi dei gruppi dichiarati e non ancora verificati */
  daVerificare: string[];
}
export interface Graduatoria {
  campagnaId: string;
  corsoId: string;
  corso: string;
  chiusuraPrecedenze: string | null;
  precedenzeFotografateIl: string | null;
  /** la fotografia è fatta: le posizioni non cambiano più da sole */
  definitiva: boolean;
  postiPerINuovi: number | null;
  totale: number;
  categorie: { indice: number; tipo: TipoCategoria; nome: string; quante: number }[];
  righe: RigaGraduatoria[];
  /** rinunciate e chiuse: senza posizione */
  fuori: RigaGraduatoria[];
}
export interface EsitoRicevutaDomanda { stato: 'INVIATA' | 'NON_INVIATA' | 'SENZA_EMAIL' | 'ERRORE'; destinatari: string[] }
export interface ProponiTurno {
  turni: string[];
  scadeIl: string | null;
  modo: 'EMAIL' | 'A_VOCE';
  oggetto?: string | null;
  testo?: string | null;
  canale?: 'TELEFONO' | 'SPORTELLO' | null;
  giorno?: string | null;
  soprannumero?: boolean | null;
}

// ── Campagne di iscrizione, fase 3: la griglia di assegnazione (ADR 0026, sezione 7b) ──────────────────

export type TipoAvviso = 'LIVELLO_ETA' | 'LIVELLO_ESITO' | 'FRATELLI_ORARI' | 'TURNO_PIENO' | 'TURNO_NON_SCELTO' | 'SCAVALCAMENTO';
export type SezioneAssegnazione = 'RICONFERME' | 'GRADUATORIA';
/** Una frase pronta del server: non blocca mai; il client non calcola avvisi. */
export interface Avviso {
  tipo: TipoAvviso;
  testo: string;
  lezioneId: string | null;
  altraRichiestaId: string | null;
}
export interface Occupante {
  richiestaId: string;
  personaId: string;
  nome: string;
  cognome: string;
  tipo: TipoRichiestaCampagna;
  statoProposta: 'BOZZA' | 'APERTA' | 'ACCETTATA';
  posizione: number | null;
}
export interface TurnoAssegnazione {
  lezioneId: string;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  /** i posti del turno (null = senza limite) */
  postiTurno: number | null;
  /** i posti della campagna: quelli del turno, o quelli scelti con la matita */
  postiCampagna: number | null;
  tenuti: number;
  postiCambiati: boolean;
  continuano: number;
  proposte: number;
  bozze: number;
  /** proposte di altre campagne aperte con il periodo che si accavalla: occupano posti (assente nei server più vecchi) */
  altreCampagne?: number;
  occupati: number;
  /** negativo = oltre i posti; null = senza limite */
  liberi: number | null;
  /** solo chi ha una proposta della campagna sul turno: gli iscritti che continuano sono solo contati */
  occupanti: Occupante[];
}
export interface RigaAssegnazione {
  richiestaId: string;
  sezione: SezioneAssegnazione;
  tipo: TipoRichiestaCampagna;
  stato: StatoRichiestaCampagna;
  personaId: string;
  nome: string;
  cognome: string;
  eta: number | null;
  posizione: number | null;
  categoria: CategoriaRichiesta | null;
  codice: string | null;
  volte: number;
  /** i turni scelti, in ordine */
  preferenze: string[];
  qualsiasiTurno: boolean;
  turniEsclusi: string[];
  conEmail: boolean;
  /** quella che occupa i posti */
  proposta: { id: string; stato: 'BOZZA' | 'APERTA' | 'ACCETTATA'; turni: string[]; scadeIl: string | null } | null;
  bozzaCompleta: boolean;
  assegnabile: boolean;
  daIscrivere: boolean;
  avvisi: Avviso[];
  /** solo se assegnabile o da iscrivere: per ogni turno del corso non ancora nella proposta */
  avvisiPerTurno: Record<string, Avviso[]>;
}
export interface Assegnazione {
  campagnaId: string;
  corsoId: string;
  corso: string;
  colore: string | null;
  etaDa: number | null;
  etaA: number | null;
  statoCampagna: StatoCampagna;
  /** campagna aperta e permesso «Iscrizioni»: bozze, «Assegna», invio */
  modificabile: boolean;
  /** campagna non chiusa e permesso «Campagne»: la matita dei posti */
  postiModificabili: boolean;
  fratelliStessoTurno: boolean;
  riepilogo: { liberi: number | null; turniConPosto: number; turni: number; bozze: number; daInviare: number; senzaPosto: number };
  turni: TurnoAssegnazione[];
  /** prima le riconferme per cognome e nome, poi la graduatoria per posizione */
  richieste: RigaAssegnazione[];
}

// ── Importazione guidata da CSV (ADR 0038) ─────────────────────────────────

export type StrategiaDuplicatiImportazione = 'SALTA' | 'COMPLETA_VUOTI';
export type StatoRigaImportazione = 'NUOVO' | 'AGGIORNA' | 'SALTA' | 'ERRORE';

export interface RichiestaImportazioneCsv {
  righe: { numeroRiga: number; valori: Record<string, string> }[];
  mappatura: Record<string, string>;
  duplicati: StrategiaDuplicatiImportazione;
  stagioneId?: string | null;
}

export interface EsitoRigaImportazione {
  numeroRiga: number;
  stato: StatoRigaImportazione;
  persona: string;
  dettaglio: string | null;
  errore: string | null;
  valori: Record<string, string>;
}

export interface EsitoImportazioneCsv {
  anteprima: boolean;
  totaleRighe: number;
  nuovi: number;
  aggiornati: number;
  saltati: number;
  errori: number;
  braccialetti: number;
  certificati: number;
  tesseramenti: number;
  gruppi: number;
  righe: EsitoRigaImportazione[];
}

// ── Dispositivi registrati e scheda essenziale (ADR 0036) ───────────────────

export type StatoDispositivo = 'IN_ATTESA' | 'ATTIVO' | 'REVOCATO';

export interface DispositivoRegistrato {
  id: string;
  nome: string;
  postazione: string | null;
  impiantoId: string | null;
  impiantoNome: string | null;
  stato: StatoDispositivo;
  codiceScadeIl: string | null;
  creatoIl: string;
  abbinatoIl: string | null;
  ultimoUsoIl: string | null;
  revocatoIl: string | null;
  motivoRevoca: string | null;
  eQuestoDispositivo: boolean;
}

export interface DispositivoConCodice {
  dispositivo: DispositivoRegistrato;
  codice: string;
  scadeIl: string;
}

export interface ImpostazioniSicurezza {
  richiediDispositivoSchedaCompleta: boolean;
  durataCodiceOre: number;
  bloccoInattivitaMinuti?: number;
}

export interface OperatorePin {
  accountId: string;
  nome: string;
  cognome: string;
  iniziali: string;
  ruolo: string;
}

export interface ElencoOperatoriPin {
  dispositivo: DispositivoAttivo;
  bloccoInattivitaMinuti: number;
  operatori: OperatorePin[];
}

export type StatoCertificatoEssenziale = 'VALIDO' | 'SCADUTO' | 'MANCANTE' | 'NON_VALIDO';

export interface SchedaEssenziale {
  persona: { id: string; nome: string; cognome: string; dataNascita: string | null; eta: number | null; minorenne: boolean };
  certificato: { stato: StatoCertificatoEssenziale; tipo: string | null; scadenza: string | null };
  tesseramento: { valido: boolean; stagione: string | null };
  abbonamenti: { id: string; tipo: string; corso: string | null; dal: string; al: string; residui: number | null; sospesoOggi: boolean }[];
  turni: { corso: string; giornoSettimana: number; inizio: string; fine: string }[];
  tutori: { nome: string; cognome: string; relazione: string | null; telefono: string | null; delegatoRitiro: boolean }[];
}

export interface ConsultazioneScheda {
  id: string;
  personaId: string;
  personaNome: string;
  consultataDaId: string;
  consultataDaNome: string;
  istante: string;
  livello: 'ESSENZIALE' | 'COMPLETA';
  dispositivoId: string | null;
  dispositivoNome: string | null;
}

// ── Campagne di iscrizione, fase 4: «Posti liberati», attesa, rinuncia con recesso, chiusura (brief «campagne-fase-4», contratti API) ──

/** Un turno con posto per la persona corrente: `preferenza` 1 = prima scelta; `scelto` = tra le scelte o «qualsiasi turno». */
export interface TurnoScorrimento {
  lezioneId: string;
  giornoSettimana: number;
  inizio: string;
  fine: string;
  posti: number | null;
  /** null = senza limite */
  liberi: number | null;
  preferenza: number | null;
  scelto: boolean;
  stessoOrarioFratello: boolean;
  avvisi: Avviso[];
}
export interface TurnoCoda { lezioneId: string; giornoSettimana: number; inizio: string; fine: string }
export interface PersonaScorrimento {
  richiestaId: string;
  personaId: string;
  nome: string;
  cognome: string;
  eta: number | null;
  codice: string | null;
  posizione: number;
  categoria: CategoriaRichiesta | null;
  corsoId: string;
  corso: string;
  colore: string | null;
  volte: number;
  qualsiasiTurno: boolean;
  saltata: boolean;
  saltataIl: string | null;
  turni: TurnoScorrimento[];
  /** le sue scelte che oggi non hanno posto */
  sceltePiene: TurnoCoda[];
  destinatari: { personaId: string; nome: string; relazione: string; email: string | null }[];
  conEmail: boolean;
  /** i giorni per rispondere (il più lungo tra la durata dello scorrimento e quella del gruppo) */
  durataGiorni: number;
  scadenzaDiBase: string;
  gruppo: { nome: string; giorni: number } | null;
}
export interface RigaCodaScorrimento {
  richiestaId: string;
  personaId: string;
  nome: string;
  cognome: string;
  posizione: number;
  corsoId: string;
  corso: string;
  colore: string | null;
  primaSceltaConPosto: TurnoCoda | null;
  sceltePiene: boolean;
  saltata: boolean;
  saltataIl: string | null;
}
export interface Scorrimento {
  campagnaId: string;
  corsoId: string | null;
  statoCampagna: StatoCampagna;
  /** campagna aperta e permesso «Iscrizioni» */
  modificabile: boolean;
  /** quante persone in coda: il contatore «N da proporre» */
  totale: number;
  corsi: { corsoId: string; nome: string; colore: string | null; inCoda: number; liberi: number | null }[];
  corrente: PersonaScorrimento | null;
  /** tutta la coda dopo la corrente, le saltate in fondo */
  poi: RigaCodaScorrimento[];
  aspettano: { proposte: number; scadonoOggi: number };
  postiSenzaCandidati: { lezioneId: string; corsoId: string; corso: string; giornoSettimana: number; inizio: string; fine: string; liberi: number | null }[];
}
export interface AnteprimaScorrimento {
  oggetto: string;
  testo: string;
  nonScelto: boolean;
  serveMotivo: boolean;
  scadeIl: string;
  destinatari: string[];
  poi: { richiestaId: string; nome: string; posizione: number } | null;
}
export interface ProponiScorrimento {
  turni: string[];
  modo: 'EMAIL' | 'A_VOCE';
  canale?: 'TELEFONO' | 'SPORTELLO' | null;
  giorno?: string | null;
  scadeIl?: string | null;
  oggetto?: string | null;
  testo?: string | null;
  motivo?: string | null;
  nota?: string | null;
  soprannumero?: boolean | null;
}
export interface EsitoScorrimento {
  richiestaId: string;
  nome: string;
  scadeIl: string;
  modo: 'EMAIL' | 'A_VOCE';
  email: 'INVIATA' | 'NON_INVIATA' | 'NON_PARTITA' | null;
  destinatari: string[];
}
export type ModoRimborso = 'BORSELLINO' | 'DENARO' | 'A_SCELTA';
export interface AnteprimaRinuncia {
  abbonamentoId: string | null;
  /** quanto ha davvero pagato sull'abbonamento */
  pagato: number;
  /** la percentuale della regola «Recesso» di quel giorno */
  percentuale: number;
  scaglioneFinoAl: string | null;
  proposto: number;
  modo: ModoRimborso;
  regolaAccesa: boolean;
  iscrizioneIniziata: boolean;
  ultimoGiorno: string | null;
  /** ha «Cambiare l'importo proposto» */
  puoCorreggere: boolean;
}
export interface RinunciaConRimborso {
  canale: CanaleCampagna;
  giorno?: string | null;
  nota?: string | null;
  rimborso: { importo?: number | null; nota?: string | null; modo?: 'BORSELLINO' | 'DENARO' | null };
}
export interface AnteprimaChiusura {
  proposteAperte: RigaRichiesta[];
  bozze: number;
  rimaste: { nuoveInGraduatoria: number; nuoveScadute: number; riconferme: number };
  /** l'ultimo giorno del periodo della campagna: la proposta di «Aspetta fino al» */
  finoAlDiBase: string | null;
}

// ── Avvisi dello staff (la campanella) ────────────────────────────────

export type TipoAvvisoStaff = 'RICHIESTA_DA_GESTIRE' | 'RICHIESTA_PER_TE' | 'RICHIESTA_DECISA' | 'TURNO_SCOPERTO' | 'PERSONA_SOTTO_CONTROLLO' | 'CASSA_APERTA_DA_TROPPO';
export type CategoriaAvviso = 'SERVIZIO' | 'PROMOZIONALE' | 'URGENTE';
export interface CollegamentoAvviso { sezione: string; rif: string | null }
export interface AvvisoStaff {
  id: string;
  tipo: TipoAvvisoStaff;
  categoria: CategoriaAvviso;
  titolo: string;
  testo: string | null;
  luogo: string | null;
  /** istante ISO */
  creatoIl: string;
  letto: boolean;
  lettoIl: string | null;
  collegamento: CollegamentoAvviso | null;
}
/** Una voce della riga «Da fare»: un conto dal vivo del modulo che possiede la cosa (richieste dei turni, cassa). */
export interface VoceDaFare { codice: string; etichetta: string; numero: number; sezione: string; azione: string }
export interface RiepilogoAvvisi {
  /** istante del server: il `dopo` del giro successivo */
  ora: string;
  daLeggere: number;
  urgentiDaLeggere: number;
  daFare: VoceDaFare[];
  nuoviUrgenti: AvvisoStaff[];
  aggiornaTraSecondi: number;
}
export interface ElencoAvvisi { daLeggere: AvvisoStaff[]; altriDaLeggere: number; giaLetti: AvvisoStaff[] }
export interface TipoImpostazioneAvviso {
  tipo: TipoAvvisoStaff;
  nome: string;
  descrizione: string;
  categoria: CategoriaAvviso;
  destinatario: 'PERMESSO' | 'PERSONA';
  acceso: boolean;
  /** codice del permesso che lo riceve; `null` per i tipi a persona */
  permesso: string | null;
  permessiAmmessi: { codice: string; nome: string }[];
  /** solo il turno scoperto: da 1 a 14 */
  giorni: number | null;
}
export interface ImpostazioniAvvisi { conservazioneGiorni: number; tipi: TipoImpostazioneAvviso[] }
export interface ModificaImpostazioniAvvisi {
  conservazioneGiorni: number;
  tipi: { tipo: TipoAvvisoStaff; acceso: boolean; permesso: string | null; giorni: number | null }[];
}
