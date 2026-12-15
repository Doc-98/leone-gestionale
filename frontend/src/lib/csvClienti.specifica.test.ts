import { describe, expect, it } from 'vitest';
import { generaCsvClienti } from './csvClienti';
import type { VoceElencoClienti } from './api';

function voce(p: Partial<VoceElencoClienti> = {}): VoceElencoClienti {
  return {
    id: 'id-1',
    nome: 'Aldo',
    cognome: 'Prova',
    dataNascita: '1990-05-05',
    eta: 36,
    email: 'aldo.prova@esempio.it',
    telefono: '0123456789',
    attivo: true,
    certificatoStato: 'VALIDO',
    tesserato: true,
    debito: 0,
    ...p,
  };
}

describe('generaCsvClienti (specifica)', () => {
  it('comincia con il BOM UTF-8 così Excel legge gli accenti', () => {
    expect(generaCsvClienti([voce()]).startsWith('﻿')).toBe(true);
  });

  it('con l’elenco vuoto restituisce solo l’intestazione, con il BOM e il separatore «;»', () => {
    const csv = generaCsvClienti([]);
    expect(csv.startsWith('﻿')).toBe(true);
    const righe = csv.slice(1).split(/\r?\n/).filter((r) => r.length > 0);
    expect(righe).toHaveLength(1);
    expect(righe[0]).toContain(';');
  });

  it('usa il punto e virgola come separatore e ha una riga per cliente più l’intestazione', () => {
    const csv = generaCsvClienti([voce(), voce({ id: 'id-2', nome: 'Bruna' })]);
    const righe = csv.slice(1).split(/\r?\n/).filter((r) => r.length > 0);
    expect(righe).toHaveLength(3);
    expect(righe[1]).toContain('Aldo');
    expect(righe[2]).toContain('Bruna');
    const colonne = righe[0].split(';').length;
    expect(colonne).toBeGreaterThan(3);
    expect(righe[1].split(';')).toHaveLength(colonne);
  });

  it('racchiude tra virgolette i campi con «;» e raddoppia le virgolette interne', () => {
    const csv = generaCsvClienti([voce({ cognome: 'Rossi; Verdi', nome: 'Dall"Olio' })]);
    expect(csv).toContain('"Rossi; Verdi"');
    expect(csv).toContain('"Dall""Olio"');
  });

  it('un a capo dentro un campo resta dentro le virgolette e non spezza la riga', () => {
    const csv = generaCsvClienti([voce({ cognome: 'Riga\nDue' })]);
    expect(csv).toContain('"Riga\nDue"');
  });

  it('scrive l’importo con la virgola decimale italiana e a due decimali, senza il punto', () => {
    const csv = generaCsvClienti([voce({ debito: 55.5 })]);
    expect(csv).toMatch(/55,50/);
    expect(csv).not.toContain('55.5');
  });

  it('i campi vuoti non diventano «null» né «undefined»', () => {
    const csv = generaCsvClienti([voce({ email: null, telefono: null, dataNascita: null, eta: null })]);
    expect(csv).not.toMatch(/null|undefined/);
  });
});
