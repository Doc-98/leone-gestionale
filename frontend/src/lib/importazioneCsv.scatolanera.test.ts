import { describe, expect, it } from 'vitest';
import {
  CAMPI_IMPORTAZIONE,
  csvRigheScartate,
  decodificaFileCsv,
  esempiColonna,
  parsaCsv,
  proponiMappatura,
  rilevaSeparatore,
} from './importazioneCsv';

/** Prove in scatola nera dal brief «Importazione CSV» (ADR 0038, ADR 0034): parser, intestazioni italiane, scarti. */

function byte(...b: number[]): ArrayBuffer {
  return new Uint8Array(b).buffer;
}

function codifica(testo: string): ArrayBuffer {
  const u = new TextEncoder().encode(testo);
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
}

describe('parsaCsv', () => {
  it('legge il separatore punto e virgola con righe CRLF', () => {
    const p = parsaCsv('Cognome;Nome\r\nRossi;Mario\r\nVerdi;Anna\r\n');
    expect(p.separatore).toBe(';');
    expect(p.intestazioni).toEqual(['Cognome', 'Nome']);
    expect(p.righe).toHaveLength(2);
    expect(p.righe[0].valori).toEqual({ Cognome: 'Rossi', Nome: 'Mario' });
    expect(p.righe[1].valori).toEqual({ Cognome: 'Verdi', Nome: 'Anna' });
  });

  it('legge il separatore virgola con righe LF', () => {
    const p = parsaCsv('Cognome,Nome\nRossi,Mario\nVerdi,Anna');
    expect(p.separatore).toBe(',');
    expect(p.intestazioni).toEqual(['Cognome', 'Nome']);
    expect(p.righe.map((r) => r.valori.Nome)).toEqual(['Mario', 'Anna']);
  });

  it('toglie il BOM UTF-8 dalla prima intestazione', () => {
    const p = parsaCsv('﻿Cognome;Nome\r\nRossi;Mario\r\n');
    expect(p.intestazioni[0]).toBe('Cognome');
    expect(p.righe[0].valori.Cognome).toBe('Rossi');
  });

  it('rispetta i separatori dentro le virgolette e le virgolette raddoppiate', () => {
    const p = parsaCsv('Cognome;Note\r\n"Rossi; Bianchi";"Dice ""ciao"" a tutti"\r\n');
    expect(p.righe[0].valori.Cognome).toBe('Rossi; Bianchi');
    expect(p.righe[0].valori.Note).toBe('Dice "ciao" a tutti');
    const q = parsaCsv('Cognome,Note\n"Rossi, Mario","x,y"\n');
    expect(q.separatore).toBe(',');
    expect(q.righe[0].valori).toEqual({ Cognome: 'Rossi, Mario', Note: 'x,y' });
  });

  it('salta le righe vuote e conserva il numero di riga del file', () => {
    const p = parsaCsv('Cognome;Nome\r\n\r\nRossi;Mario\r\n\r\n\r\nVerdi;Anna\r\n');
    expect(p.righe.map((r) => r.valori.Cognome)).toEqual(['Rossi', 'Verdi']);
    expect(p.righe[1].numeroRiga).toBeGreaterThan(p.righe[0].numeroRiga);
    expect(p.righe[0].numeroRiga).toBeGreaterThanOrEqual(2);
  });

  it('la prima riga di dati è la riga 2 del file', () => {
    const p = parsaCsv('Cognome;Nome\r\nRossi;Mario\r\n');
    expect(p.righe[0].numeroRiga).toBe(2);
  });

  it('un file vuoto dà un errore chiaro', () => {
    expect(() => parsaCsv('')).toThrow();
    expect(() => parsaCsv('﻿')).toThrow();
    expect(() => parsaCsv('\r\n\r\n')).toThrow();
  });

  it('le celle vuote restano stringhe vuote e i valori si lasciano come scritti', () => {
    const p = parsaCsv('Cognome;Nome;Email\r\nRossi;;mario@esempio.it\r\n');
    expect(p.righe[0].valori.Nome).toBe('');
    expect(p.righe[0].valori.Email).toBe('mario@esempio.it');
  });

  it('accetta il separatore forzato', () => {
    const p = parsaCsv('a,b;c\r\n1,2;3\r\n', ';');
    expect(p.separatore).toBe(';');
    expect(p.intestazioni).toEqual(['a,b', 'c']);
  });

  it('il solo file di intestazioni non ha righe di dati', () => {
    // il brief non dice cosa fare: o un errore chiaro o nessuna riga, mai righe inventate
    try {
      const p = parsaCsv('Cognome;Nome\r\n');
      expect(p.righe).toEqual([]);
    } catch (e) {
      expect((e as Error).message).not.toBe('');
    }
  });
});

describe('rilevaSeparatore', () => {
  it('sceglie il separatore più frequente fuori dalle virgolette', () => {
    expect(rilevaSeparatore('a;b;c\r\n1;2;3')).toBe(';');
    expect(rilevaSeparatore('a,b,c\n1,2,3')).toBe(',');
    expect(rilevaSeparatore('a;b\r\n"1,5";"2,5"')).toBe(';');
  });
});

describe('decodificaFileCsv', () => {
  it('riconosce UTF-8', () => {
    const r = decodificaFileCsv(codifica('Città;Nome\r\nTeramo;Nicolò\r\n'));
    expect(r.codifica).toBe('UTF-8');
    expect(r.testo).toContain('Città');
    expect(r.testo).toContain('Nicolò');
  });

  it('ricade su Windows-1252 per i file di Excel italiano', () => {
    // «Città» in Windows-1252: 0xE0 è la «à», non UTF-8 valido
    const r = decodificaFileCsv(byte(0x43, 0x69, 0x74, 0x74, 0xe0, 0x3b, 0x4e, 0x6f, 0x6d, 0x65));
    expect(r.codifica).toBe('Windows-1252');
    expect(r.testo).toContain('Città');
  });
});

describe('proponiMappatura', () => {
  it('riconosce le intestazioni italiane comuni', () => {
    const m = proponiMappatura([
      'Cognome',
      'Nome',
      'Codice Fiscale',
      'Data di nascita',
      'Cellulare',
      'Badge',
      'Scadenza certificato',
      'Tesseramento',
      'Gruppo',
    ]);
    expect(m['Cognome']).toBe('cognome');
    expect(m['Nome']).toBe('nome');
    expect(m['Codice Fiscale']).toBe('codiceFiscale');
    expect(m['Data di nascita']).toBe('dataNascita');
    expect(m['Cellulare']).toBe('telefono');
    expect(m['Badge']).toBe('braccialetto');
    expect(m['Scadenza certificato']).toBe('certificatoScadenza');
    expect(m['Tesseramento']).toBe('tesseramento');
    expect(m['Gruppo']).toBe('gruppo');
  });

  it('riconosce le varianti CF, Tessera e Braccialetto', () => {
    expect(proponiMappatura(['CF'])['CF']).toBe('codiceFiscale');
    expect(proponiMappatura(['Tessera'])['Tessera']).toBe('braccialetto');
    expect(proponiMappatura(['Braccialetto'])['Braccialetto']).toBe('braccialetto');
  });

  it('non tiene conto di maiuscole e spazi attorno', () => {
    const m = proponiMappatura(['  COGNOME ', 'nome']);
    expect(m['  COGNOME ']).toBe('cognome');
    expect(m['nome']).toBe('nome');
  });

  it('lascia vuote le colonne sconosciute', () => {
    const m = proponiMappatura(['Cognome', 'Colonna misteriosa xyz']);
    expect(m['Colonna misteriosa xyz'] ?? '').toBe('');
  });

  it('non propone mai due colonne per lo stesso campo senza motivo: ogni campo proposto è canonico', () => {
    const canonici = new Set<string>(CAMPI_IMPORTAZIONE.map((c) => c.chiave));
    const m = proponiMappatura(['Cognome', 'Nome', 'Email', 'Telefono', 'Note', 'Sesso', 'CAP', 'Provincia']);
    for (const v of Object.values(m)) if (v) expect(canonici.has(v)).toBe(true);
  });
});

describe('CAMPI_IMPORTAZIONE', () => {
  it('elenca tutti i campi canonici del brief, ciascuno una volta sola', () => {
    const attesi = [
      'nome', 'cognome', 'codiceFiscale', 'dataNascita', 'sesso', 'luogoNascita', 'indirizzo', 'cap', 'citta', 'provincia',
      'nazione', 'email', 'telefono', 'note', 'braccialetto', 'certificatoScadenza', 'certificatoTipo', 'tesseramento', 'gruppo',
    ];
    const chiavi = CAMPI_IMPORTAZIONE.map((c) => c.chiave as string);
    expect([...chiavi].sort()).toEqual([...attesi].sort());
    expect(new Set(chiavi).size).toBe(chiavi.length);
    for (const c of CAMPI_IMPORTAZIONE) expect(c.etichetta.trim()).not.toBe('');
  });
});

describe('esempiColonna', () => {
  const righe = [
    { numeroRiga: 2, valori: { Cognome: 'Rossi', Nome: '' } },
    { numeroRiga: 3, valori: { Cognome: 'Verdi', Nome: 'Anna' } },
    { numeroRiga: 4, valori: { Cognome: 'Neri', Nome: 'Luca' } },
    { numeroRiga: 5, valori: { Cognome: 'Bianchi', Nome: 'Eva' } },
  ];

  it('dà al massimo tre esempi, nell\'ordine del file', () => {
    expect(esempiColonna(righe, 'Cognome')).toEqual(['Rossi', 'Verdi', 'Neri']);
  });

  it('salta i valori vuoti', () => {
    expect(esempiColonna(righe, 'Nome')).toEqual(['Anna', 'Luca', 'Eva']);
  });

  it('rispetta il numero richiesto e una colonna inesistente dà un elenco vuoto', () => {
    expect(esempiColonna(righe, 'Cognome', 2)).toEqual(['Rossi', 'Verdi']);
    expect(esempiColonna(righe, 'Inesistente')).toEqual([]);
    expect(esempiColonna([], 'Cognome')).toEqual([]);
  });
});

describe('csvRigheScartate', () => {
  const intestazioni = ['Cognome', 'Nome', 'Note'];
  const scartate = [
    { errore: 'Data di nascita non valida: usa GG/MM/AAAA', valori: { Cognome: 'Rossi', Nome: 'Mario', Note: 'a;b' } },
    { errore: null, valori: { Cognome: 'Verdi', Nome: 'Anna', Note: '' } },
  ];

  it('è un CSV per Excel italiano: BOM, punto e virgola, righe CRLF', () => {
    const csv = csvRigheScartate(intestazioni, scartate);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('\r\n');
    expect(csv.replace(/\r\n/g, '')).not.toContain('\n');
    const righe = csv.slice(1).split('\r\n').filter((r) => r !== '');
    expect(righe).toHaveLength(3);
    for (const r of righe) expect(r).toContain(';');
  });

  it('aggiunge la colonna «Motivo errore» alle colonne originali', () => {
    const csv = csvRigheScartate(intestazioni, scartate);
    const testata = parsaCsv(csv).intestazioni;
    expect(testata).toContain('Motivo errore');
    for (const i of intestazioni) expect(testata).toContain(i);
    expect(testata).toHaveLength(intestazioni.length + 1);
  });

  it('riporta il motivo di ogni riga e i suoi valori originali', () => {
    const csv = csvRigheScartate(intestazioni, scartate);
    expect(csv).toContain('Data di nascita non valida');
    expect(csv).toContain('Rossi');
    expect(csv).toContain('Verdi');
  });

  it('chiude tra virgolette i valori con il punto e virgola, così il file si rilegge identico', () => {
    const csv = csvRigheScartate(intestazioni, scartate);
    const p = parsaCsv(csv);
    expect(p.intestazioni).toContain('Motivo errore');
    expect(p.righe).toHaveLength(2);
    expect(p.righe[0].valori.Note).toBe('a;b');
    expect(p.righe[0].valori.Cognome).toBe('Rossi');
    expect(p.righe[0].valori['Motivo errore']).toContain('Data di nascita non valida');
    expect(p.righe[1].valori.Cognome).toBe('Verdi');
  });

  it('senza scarti resta il solo rigo di intestazioni', () => {
    const csv = csvRigheScartate(intestazioni, []);
    const righe = csv.slice(1).split('\r\n').filter((r) => r !== '');
    expect(righe).toHaveLength(1);
    expect(righe[0]).toContain('Motivo errore');
  });
});
