import { describe, expect, it } from 'vitest';
import { generaCsvClienti } from './csvClienti';

describe('generaCsvClienti', () => {
  it('genera CSV con BOM UTF-8, separatore punto e virgola ed escape delle virgolette', () => {
    const csv = generaCsvClienti([
      {
        id: '1', nome: 'Marco', cognome: 'Bianchi; "Jr"', dataNascita: '2016-04-10', eta: 10,
        email: 'marco@esempio.test', telefono: '3331234567',
        attivo: true, certificatoStato: 'SCADUTO', tesserato: true, debito: 55.5,
      },
    ]);
    expect(csv.startsWith('\uFEFFCognome;Nome;')).toBe(true);
    expect(csv).toContain('"Bianchi; ""Jr""";Marco;2016-04-10;10;marco@esempio.test;3331234567;Attivo;Scaduto;Sì;55,50');
  });
});
