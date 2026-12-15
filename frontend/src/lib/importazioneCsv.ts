import { testoCsv } from './file';

export type CampoImportazione =
  | 'nome'
  | 'cognome'
  | 'codiceFiscale'
  | 'dataNascita'
  | 'sesso'
  | 'luogoNascita'
  | 'indirizzo'
  | 'cap'
  | 'citta'
  | 'provincia'
  | 'nazione'
  | 'email'
  | 'telefono'
  | 'note'
  | 'braccialetto'
  | 'certificatoScadenza'
  | 'certificatoTipo'
  | 'tesseramento'
  | 'gruppo';

export interface DefinizioneCampo {
  chiave: CampoImportazione;
  etichetta: string;
  gruppo: 'Anagrafica' | 'Contatti' | 'Accessi e documenti';
}

export const CAMPI_IMPORTAZIONE: readonly DefinizioneCampo[] = [
  { chiave: 'cognome', etichetta: 'Cognome', gruppo: 'Anagrafica' },
  { chiave: 'nome', etichetta: 'Nome', gruppo: 'Anagrafica' },
  { chiave: 'codiceFiscale', etichetta: 'Codice fiscale', gruppo: 'Anagrafica' },
  { chiave: 'dataNascita', etichetta: 'Data di nascita', gruppo: 'Anagrafica' },
  { chiave: 'sesso', etichetta: 'Sesso (M/F)', gruppo: 'Anagrafica' },
  { chiave: 'luogoNascita', etichetta: 'Luogo di nascita', gruppo: 'Anagrafica' },
  { chiave: 'indirizzo', etichetta: 'Indirizzo', gruppo: 'Anagrafica' },
  { chiave: 'cap', etichetta: 'CAP', gruppo: 'Anagrafica' },
  { chiave: 'citta', etichetta: 'Città', gruppo: 'Anagrafica' },
  { chiave: 'provincia', etichetta: 'Provincia (2 lettere)', gruppo: 'Anagrafica' },
  { chiave: 'nazione', etichetta: 'Nazione', gruppo: 'Anagrafica' },
  { chiave: 'email', etichetta: 'Email', gruppo: 'Contatti' },
  { chiave: 'telefono', etichetta: 'Telefono', gruppo: 'Contatti' },
  { chiave: 'note', etichetta: 'Note anagrafiche', gruppo: 'Contatti' },
  { chiave: 'braccialetto', etichetta: 'Braccialetto (codice RFID/NFC)', gruppo: 'Accessi e documenti' },
  { chiave: 'certificatoScadenza', etichetta: 'Scadenza certificato medico', gruppo: 'Accessi e documenti' },
  { chiave: 'certificatoTipo', etichetta: 'Tipo certificato medico', gruppo: 'Accessi e documenti' },
  { chiave: 'tesseramento', etichetta: 'Tesseramento (sì / data pagamento)', gruppo: 'Accessi e documenti' },
  { chiave: 'gruppo', etichetta: 'Gruppo clienti', gruppo: 'Accessi e documenti' },
];

export interface RigaCsvParsata {
  numeroRiga: number;
  valori: Record<string, string>;
}

export interface CsvParsato {
  separatore: ';' | ',';
  intestazioni: string[];
  righe: RigaCsvParsata[];
}

/** Decodifica un file CSV provando prima UTF-8 rigoroso, poi Windows-1252 (export Excel italiani). */
export function decodificaFileCsv(buffer: ArrayBuffer): { testo: string; codifica: 'UTF-8' | 'Windows-1252' } {
  try {
    const testo = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return { testo: testo.replace(/^\uFEFF/, ''), codifica: 'UTF-8' };
  } catch {
    const testo = new TextDecoder('windows-1252').decode(buffer);
    return { testo: testo.replace(/^\uFEFF/, ''), codifica: 'Windows-1252' };
  }
}

/** Rileva il separatore più probabile (`;` o `,`) sulla prima riga non vuota, ignorando le virgolette. */
export function rilevaSeparatore(testo: string): ';' | ',' {
  const pulito = testo.replace(/^\uFEFF/, '');
  const primaRiga = pulito.split(/\r?\n/).find((r) => r.trim().length > 0) ?? '';
  let puntiVirgola = 0;
  let virgole = 0;
  let inVirgolette = false;
  for (let i = 0; i < primaRiga.length; i++) {
    const ch = primaRiga[i];
    if (ch === '"') {
      if (inVirgolette && primaRiga[i + 1] === '"') i++;
      else inVirgolette = !inVirgolette;
    } else if (!inVirgolette) {
      if (ch === ';') puntiVirgola++;
      else if (ch === ',') virgole++;
    }
  }
  return virgole > puntiVirgola ? ',' : ';';
}

/**
 * Parser CSV RFC 4180: gestisce separatore `;` o `,`, campi tra virgolette con separatori o a capo,
 * virgolette doppie `""`, BOM UTF-8 e righe vuote. Mantiene i numeri di riga originali (intestazione = 1).
 */
export function parsaCsv(testo: string, separatoreForzato?: ';' | ','): CsvParsato {
  const pulito = testo.replace(/^\uFEFF/, '');
  if (!pulito.trim()) throw new Error('Il file CSV è vuoto.');
  const separatore = separatoreForzato ?? rilevaSeparatore(pulito);

  const matrice: { numeroRiga: number; celle: string[] }[] = [];
  let celle: string[] = [];
  let campo = '';
  let inVirgolette = false;
  let rigaCorrente = 1;
  let rigaInizio = 1;

  for (let i = 0; i < pulito.length; i++) {
    const ch = pulito[i];
    if (inVirgolette) {
      if (ch === '"') {
        if (pulito[i + 1] === '"') {
          campo += '"';
          i++;
        } else {
          inVirgolette = false;
        }
      } else {
        if (ch === '\n') rigaCorrente++;
        campo += ch;
      }
      continue;
    }

    if (ch === '"' && campo.length === 0) {
      inVirgolette = true;
    } else if (ch === separatore) {
      celle.push(campo.trim());
      campo = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && pulito[i + 1] === '\n') i++;
      celle.push(campo.trim());
      if (celle.some((c) => c.length > 0)) {
        matrice.push({ numeroRiga: rigaInizio, celle });
      }
      celle = [];
      campo = '';
      rigaCorrente++;
      rigaInizio = rigaCorrente;
    } else {
      campo += ch;
    }
  }
  if (campo.length > 0 || celle.length > 0) {
    celle.push(campo.trim());
    if (celle.some((c) => c.length > 0)) {
      matrice.push({ numeroRiga: rigaInizio, celle });
    }
  }

  if (matrice.length < 2) {
    throw new Error('Servono almeno la riga delle intestazioni e una riga di dati.');
  }

  // Deduplica eventuali nomi di colonna ripetuti nel CSV
  const usati = new Map<string, number>();
  const intestazioni = matrice[0].celle.map((h, idx) => {
    const base = h || `Colonna ${idx + 1}`;
    const n = (usati.get(base) ?? 0) + 1;
    usati.set(base, n);
    return n === 1 ? base : `${base} (${n})`;
  });

  const righe: RigaCsvParsata[] = [];
  for (let r = 1; r < matrice.length; r++) {
    const { numeroRiga, celle: vals } = matrice[r];
    const record: Record<string, string> = {};
    for (let c = 0; c < intestazioni.length; c++) {
      record[intestazioni[c]] = vals[c] ?? '';
    }
    righe.push({ numeroRiga, valori: record });
  }

  return { separatore, intestazioni, righe };
}

const normalizzaIntestazione = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

const SINONIMI: [CampoImportazione, string[]][] = [
  ['cognome', ['cognome', 'surname', 'lastname', 'cognomecliente', 'cognomeutente']],
  ['nome', ['nome', 'name', 'firstname', 'nomecliente', 'nomeutente']],
  ['codiceFiscale', ['codicefiscale', 'cf', 'codfiscale', 'codfisc', 'fiscalcode', 'codicefiscalecliente']],
  ['dataNascita', ['datadinascita', 'datanascita', 'natoil', 'natail', 'nascita', 'birthdate', 'datanasc']],
  ['sesso', ['sesso', 'genere', 'sex', 'gender']],
  ['luogoNascita', ['luogodinascita', 'luogonascita', 'comunenascita', 'comunedinascita', 'natoa', 'nataa']],
  ['indirizzo', ['indirizzo', 'via', 'residenza', 'address', 'indirizzoresidenza']],
  ['cap', ['cap', 'codicepostale', 'zip', 'capresidenza']],
  ['citta', ['citta', 'comune', 'comuneresidenza', 'localita', 'city', 'cittaresidenza']],
  ['provincia', ['provincia', 'prov', 'pr']],
  ['nazione', ['nazione', 'paese', 'stato', 'country']],
  ['email', ['email', 'mail', 'posta', 'postaelettronica', 'indirizzoemail']],
  ['telefono', ['telefono', 'cellulare', 'cell', 'tel', 'telefono1', 'recapito', 'mobile', 'phone']],
  ['note', ['note', 'nota', 'annotazioni', 'noteinterne', 'noteesterne', 'commenti']],
  ['braccialetto', ['braccialetto', 'tessera', 'badge', 'badgerfid', 'rfid', 'nfc', 'codicetessera', 'codicebraccialetto', 'numerotessera', 'card', 'serialebraccialetto']],
  ['certificatoScadenza', ['scadenzacertificato', 'scadcertificato', 'certificatoscadenza', 'certificato', 'certificatomedico', 'scadenzacertificatomedico', 'scadcert']],
  ['certificatoTipo', ['tipocertificato', 'certificatotipo', 'tipocertificatomedico']],
  ['tesseramento', ['tesseramento', 'quota', 'quotaassociativa', 'quotastagionale', 'tesserato', 'tesseramentopagatoil']],
  ['gruppo', ['gruppo', 'gruppoclienti', 'categoria', 'convenzione', 'classe']],
];

/** Propone una mappatura automatica `colonnaCsv -> campoCanonico` riconoscendo i sinonimi italiani più comuni. */
export function proponiMappatura(intestazioni: readonly string[]): Record<string, CampoImportazione | ''> {
  const mappatura: Record<string, CampoImportazione | ''> = {};
  const assegnati = new Set<CampoImportazione>();

  for (const col of intestazioni) {
    const norm = normalizzaIntestazione(col);
    let trovato: CampoImportazione | '' = '';
    for (const [campo, nomi] of SINONIMI) {
      if (assegnati.has(campo)) continue;
      if (nomi.includes(norm)) {
        trovato = campo;
        assegnati.add(campo);
        break;
      }
    }
    mappatura[col] = trovato;
  }
  return mappatura;
}

/** Raccoglie fino a `quanti` valori non vuoti e distinti di esempio per la colonna indicata. */
export function esempiColonna(righe: readonly RigaCsvParsata[], colonna: string, quanti = 3): string[] {
  const out: string[] = [];
  for (const r of righe) {
    const v = (r.valori[colonna] ?? '').trim();
    if (v && !out.includes(v)) {
      out.push(v);
      if (out.length >= quanti) break;
    }
  }
  return out;
}

/** Costruisce il CSV Excel italiano delle righe scartate (con la colonna «Motivo errore» in testa). */
export function csvRigheScartate(
  intestazioni: readonly string[],
  scartate: readonly { errore: string | null; valori: Record<string, string> }[],
): string {
  const tabella: string[][] = [
    ['Motivo errore', ...intestazioni],
    ...scartate.map((r) => [r.errore ?? 'Errore', ...intestazioni.map((h) => r.valori[h] ?? '')]),
  ];
  return testoCsv(tabella);
}
