import { describe, expect, it } from 'vitest';
import { csvRigheScartate, decodificaFileCsv, esempiColonna, parsaCsv, proponiMappatura, rilevaSeparatore } from './importazioneCsv';

describe('rilevaSeparatore e parsaCsv', () => {
  it('riconosce punto e virgola di Excel italiano, BOM UTF-8 e virgolette escapate', () => {
    const csv = '\uFEFFCognome;Nome;Note\r\nProva;Marco;"Via Roma, 10; ""scala B"""\r\n\r\nEsempio;Elena;Normale\r\n';
    expect(rilevaSeparatore(csv)).toBe(';');
    const p = parsaCsv(csv);
    expect(p.separatore).toBe(';');
    expect(p.intestazioni).toEqual(['Cognome', 'Nome', 'Note']);
    expect(p.righe).toEqual([
      { numeroRiga: 2, valori: { Cognome: 'Prova', Nome: 'Marco', Note: 'Via Roma, 10; "scala B"' } },
      { numeroRiga: 4, valori: { Cognome: 'Esempio', Nome: 'Elena', Note: 'Normale' } },
    ]);
  });

  it('riconosce la virgola e mantiene i numeri di riga con campi su più righe', () => {
    const csv = 'Cognome,Nome,Indirizzo\nProva,Marco,"Via Uno\nMilano"\nTest,Luca,Via Due';
    const p = parsaCsv(csv);
    expect(p.separatore).toBe(',');
    expect(p.righe).toHaveLength(2);
    expect(p.righe[0].valori.Indirizzo).toBe('Via Uno\nMilano');
    expect(p.righe[1].numeroRiga).toBe(4);
  });

  it('rifiuta file vuoti o con sola intestazione', () => {
    expect(() => parsaCsv('   ')).toThrow(/vuoto/i);
    expect(() => parsaCsv('Cognome;Nome\n')).toThrow(/intestazioni/i);
  });

  it('decodifica sia UTF-8 sia Windows-1252 con lettere accentate', () => {
    const utf8 = new TextEncoder().encode('\uFEFFCittà;Nome\nForlì;Niccolò').buffer;
    expect(decodificaFileCsv(utf8)).toEqual({ testo: 'Città;Nome\nForlì;Niccolò', codifica: 'UTF-8' });

    // 0xE0 = 'à' in Windows-1252 (invalido in UTF-8)
    const win1252 = new Uint8Array([0x43, 0x69, 0x74, 0x74, 0xe0]).buffer;
    expect(decodificaFileCsv(win1252)).toEqual({ testo: 'Città', codifica: 'Windows-1252' });
  });
});

describe('proponiMappatura, esempiColonna e csvRigheScartate', () => {
  it('abbina automaticamente i sinonimi italiani senza duplicare i campi di destinazione', () => {
    const mappa = proponiMappatura([
      'Cognome',
      'Nome',
      'CodFiscale',
      'Nato il',
      'Cellulare',
      'Telefono',
      'BadgeRFID',
      'ScadCertificato',
      'ColonnaSconosciuta',
    ]);
    expect(mappa).toEqual({
      Cognome: 'cognome',
      Nome: 'nome',
      CodFiscale: 'codiceFiscale',
      'Nato il': 'dataNascita',
      Cellulare: 'telefono',
      Telefono: '',
      BadgeRFID: 'braccialetto',
      ScadCertificato: 'certificatoScadenza',
      ColonnaSconosciuta: '',
    });
  });

  it('raccoglie fino a 3 esempi distinti non vuoti e genera il CSV degli scarti in formato Excel', () => {
    const righe = [
      { numeroRiga: 2, valori: { Cognome: 'Prova', Nome: 'Marco' } },
      { numeroRiga: 3, valori: { Cognome: 'Prova', Nome: '' } },
      { numeroRiga: 4, valori: { Cognome: 'Esempio', Nome: 'Elena' } },
    ];
    expect(esempiColonna(righe, 'Cognome')).toEqual(['Prova', 'Esempio']);

    const scarti = csvRigheScartate(['Cognome', 'Nome'], [{ errore: 'Manca il nome', valori: { Cognome: 'Prova', Nome: '' } }]);
    expect(scarti).toBe('\uFEFF"Motivo errore";"Cognome";"Nome"\r\n"Manca il nome";"Prova";""');
  });
});
