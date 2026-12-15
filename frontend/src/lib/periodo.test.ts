import { describe, expect, it } from 'vitest';
import { contiene, limitaPeriodo, daCalendario, etichettaPeriodo, finePeriodo, inizioPeriodo, perCalendario, sidopo, spostaPeriodo, tipoCalendario, vistaControllo, type Passo } from './periodo';

describe('inizio e fine del periodo', () => {
  it('il giorno è se stesso', () => {
    expect(inizioPeriodo('2026-11-11', 'giorno')).toBe('2026-11-11');
    expect(finePeriodo('2026-11-11', 'giorno')).toBe('2026-11-11');
  });
  it('la settimana va da lunedì a domenica, anche tra mesi e anni', () => {
    expect(inizioPeriodo('2026-11-11', 'settimana')).toBe('2026-11-09');
    expect(inizioPeriodo('2026-11-15', 'settimana')).toBe('2026-11-09');
    expect(finePeriodo('2026-11-11', 'settimana')).toBe('2026-11-15');
    expect(inizioPeriodo('2026-11-01', 'settimana')).toBe('2026-10-26');
    expect(finePeriodo('2026-10-26', 'settimana')).toBe('2026-11-01');
    expect(inizioPeriodo('2026-01-01', 'settimana')).toBe('2025-12-29');
    expect(inizioPeriodo('2026-12-31', 'settimana')).toBe('2026-12-28');
    expect(finePeriodo('2026-12-31', 'settimana')).toBe('2027-01-03');
  });
  it('il mese va dal primo all\'ultimo, anche a febbraio bisestile e secolare', () => {
    expect(inizioPeriodo('2026-11-18', 'mese')).toBe('2026-11-01');
    expect(finePeriodo('2026-11-18', 'mese')).toBe('2026-11-30');
    expect(finePeriodo('2028-02-10', 'mese')).toBe('2028-02-29');
    expect(finePeriodo('2027-02-10', 'mese')).toBe('2027-02-28');
    expect(finePeriodo('2100-02-01', 'mese')).toBe('2100-02-28');
    expect(finePeriodo('2000-02-01', 'mese')).toBe('2000-02-29');
    expect(finePeriodo('2026-12-31', 'mese')).toBe('2026-12-31');
  });
});

describe('sposta il periodo', () => {
  it('di un giorno, una settimana, un mese (anche tra anni e bisestili)', () => {
    expect(spostaPeriodo('2026-11-11', 'giorno', 1)).toBe('2026-11-12');
    expect(spostaPeriodo('2028-02-28', 'giorno', 1)).toBe('2028-02-29');
    expect(spostaPeriodo('2028-02-29', 'giorno', 1)).toBe('2028-03-01');
    expect(spostaPeriodo('2026-02-28', 'giorno', 1)).toBe('2026-03-01');
    expect(spostaPeriodo('2026-11-09', 'settimana', 1)).toBe('2026-11-16');
    expect(spostaPeriodo('2026-11-09', 'settimana', -1)).toBe('2026-11-02');
    expect(spostaPeriodo('2026-12-28', 'settimana', 1)).toBe('2027-01-04');
    expect(spostaPeriodo('2026-11-01', 'mese', 1)).toBe('2026-12-01');
    expect(spostaPeriodo('2026-01-01', 'mese', -1)).toBe('2025-12-01');
  });
  it('parte sempre dal primo giorno del periodo e non risente dell\'ora legale', () => {
    expect(spostaPeriodo('2026-11-12', 'settimana', 1)).toBe('2026-11-16');
    expect(spostaPeriodo('2026-01-31', 'mese', 1)).toBe('2026-02-01');
    expect(spostaPeriodo('2026-03-28', 'giorno', 1)).toBe('2026-03-29');
    expect(spostaPeriodo('2026-03-29', 'giorno', 1)).toBe('2026-03-30');
    expect(spostaPeriodo('2026-10-25', 'giorno', 1)).toBe('2026-10-26');
    expect(spostaPeriodo('2026-03-23', 'settimana', 1)).toBe('2026-03-30');
    expect(spostaPeriodo('2026-10-19', 'settimana', 1)).toBe('2026-10-26');
  });
});

describe('contiene', () => {
  it('estremi compresi, anche tra anni e a febbraio bisestile', () => {
    expect(contiene('2026-11-09', 'settimana', '2026-11-09')).toBe(true);
    expect(contiene('2026-11-09', 'settimana', '2026-11-15')).toBe(true);
    expect(contiene('2026-11-09', 'settimana', '2026-11-16')).toBe(false);
    expect(contiene('2026-11-09', 'settimana', '2026-11-08')).toBe(false);
    expect(contiene('2025-12-29', 'settimana', '2026-01-01')).toBe(true);
    expect(contiene('2026-11-01', 'mese', '2026-11-30')).toBe(true);
    expect(contiene('2026-11-01', 'mese', '2026-12-01')).toBe(false);
    expect(contiene('2028-02-01', 'mese', '2028-02-29')).toBe(true);
    expect(contiene('2026-11-11', 'giorno', '2026-11-11')).toBe(true);
  });
});

describe('coerenza su cinque anni e indipendenza dal fuso', () => {
  it('per ogni giorno 2024–2028 e ogni passo: estremi, idempotenza, andata/ritorno, lunedì-domenica', () => {
    const passi: Passo[] = ['giorno', 'settimana', 'mese'];
    const errori: string[] = [];
    for (let t = Date.UTC(2024, 0, 1); t <= Date.UTC(2028, 11, 31); t += 86_400_000) {
      const g = new Date(t).toISOString().slice(0, 10);
      for (const passo of passi) {
        const ini = inizioPeriodo(g, passo);
        const fine = finePeriodo(ini, passo);
        if (!(ini <= g && g <= fine) || !contiene(ini, passo, g)) errori.push(`${passo} ${g}: fuori da ${ini}..${fine}`);
        if (inizioPeriodo(ini, passo) !== ini) errori.push(`${passo} ${g}: non idempotente`);
        const dopo = spostaPeriodo(ini, passo, 1);
        if (spostaPeriodo(dopo, passo, -1) !== ini) errori.push(`${passo} ${g}: avanti/indietro`);
        if (spostaPeriodo(fine, 'giorno', 1) !== dopo) errori.push(`${passo} ${g}: buco dopo ${fine}`);
      }
      if (new Date(inizioPeriodo(g, 'settimana') + 'T12:00:00Z').getUTCDay() !== 1) errori.push(`${g}: non lunedì`);
      if (new Date(finePeriodo(g, 'settimana') + 'T12:00:00Z').getUTCDay() !== 0) errori.push(`${g}: non domenica`);
    }
    expect(errori.slice(0, 5)).toEqual([]);
  });

  it('le date da calendario e le etichette non dipendono dal fuso del computer', () => {
    const prima = process.env.TZ;
    try {
      for (const fuso of ['Europe/Rome', 'UTC', 'America/New_York', 'Pacific/Auckland']) {
        process.env.TZ = fuso;
        expect(inizioPeriodo('2026-03-29', 'settimana')).toBe('2026-03-23');
        expect(finePeriodo('2026-03-23', 'settimana')).toBe('2026-03-29');
        expect(spostaPeriodo('2026-10-25', 'giorno', 1)).toBe('2026-10-26');
        expect(etichettaPeriodo('2026-03-29', 'giorno', false)).toBe('Domenica 29 marzo');
        expect(etichettaPeriodo('2026-10-25', 'giorno', false)).toBe('Domenica 25 ottobre');
        expect(etichettaPeriodo('2026-03-23', 'settimana', false)).toBe('23–29 marzo');
      }
    } finally {
      if (prima === undefined) delete process.env.TZ;
      else process.env.TZ = prima;
    }
  });
});

describe('la scritta del periodo', () => {
  it('settimana nello stesso mese, tra due mesi e tra due anni', () => {
    expect(etichettaPeriodo('2026-11-09', 'settimana', false)).toBe('9–15 novembre');
    expect(etichettaPeriodo('2026-11-09', 'settimana', true)).toBe('9–15 novembre');
    expect(etichettaPeriodo('2026-10-26', 'settimana', false)).toBe('26 ottobre – 1 novembre');
    expect(etichettaPeriodo('2026-10-26', 'settimana', true)).toBe('26 ott – 1 nov');
    expect(etichettaPeriodo('2025-12-29', 'settimana', false)).toBe('29 dicembre – 4 gennaio');
    expect(etichettaPeriodo('2025-12-29', 'settimana', true)).toBe('29 dic – 4 gen');
    expect(etichettaPeriodo('2028-02-28', 'settimana', false)).toBe('28 febbraio – 5 marzo');
  });
  it('mese e giorno (lungo e corto)', () => {
    expect(etichettaPeriodo('2026-11-01', 'mese', false)).toBe('Novembre 2026');
    const meseCorto = etichettaPeriodo('2026-11-01', 'mese', true);
    expect(meseCorto.length).toBeLessThanOrEqual('Novembre 2026'.length);
    expect(meseCorto.toLowerCase().startsWith('nov')).toBe(true);
    expect(etichettaPeriodo('2026-11-09', 'giorno', false)).toBe('Lunedì 9 novembre');
    expect(etichettaPeriodo('2028-02-29', 'giorno', false)).toBe('Martedì 29 febbraio');
    expect(etichettaPeriodo('2026-11-09', 'giorno', true)).toBe('lun 9/11');
  });
});

describe('vista: segmentato o tendina', () => {
  it('fino a 3 opzioni il segmentato', () => {
    expect([0, 1, 2, 3].map(vistaControllo)).toEqual(['segmentato', 'segmentato', 'segmentato', 'segmentato']);
    expect([4, 5, 9].map(vistaControllo)).toEqual(['tendina', 'tendina', 'tendina']);
  });
});

describe('calendario nativo', () => {
  it('il mese ha il suo selettore solo se il browser lo sa fare', () => {
    expect(tipoCalendario('mese', true)).toBe('month');
    expect(tipoCalendario('mese', false)).toBe('date');
    expect(tipoCalendario('settimana', true)).toBe('date');
  });
  it('dal valore scelto al primo giorno del periodo', () => {
    expect(daCalendario('2026-11-12', 'settimana')).toBe('2026-11-09');
    expect(daCalendario('2026-11-12', 'mese')).toBe('2026-11-01');
    expect(daCalendario('2026-11', 'mese')).toBe('2026-11-01');
    expect(daCalendario('', 'mese')).toBeNull();
    expect(daCalendario('boh', 'giorno')).toBeNull();
  });
  it('dal periodo al valore del campo', () => {
    expect(perCalendario('2026-11-01', 'month')).toBe('2026-11');
    expect(perCalendario('2026-11-09', 'date')).toBe('2026-11-09');
  });
});

describe('oltre il massimo', () => {
  it('con max non si va avanti oltre', () => {
    expect(sidopo('2026-11-09', 'settimana', '2026-11-15')).toBe(false);
    expect(sidopo('2026-11-09', 'settimana', '2026-11-16')).toBe(true);
    expect(sidopo('2026-11-01', 'mese')).toBe(true);
  });
});

describe('limitaPeriodo', () => {
  it('oltre il massimo torna al periodo del massimo', () => {
    expect(limitaPeriodo('2026-12-10', 'mese', '2026-11-18')).toBe('2026-11-01');
    expect(limitaPeriodo('2026-11-30', 'settimana', '2026-11-18')).toBe('2026-11-16');
    expect(limitaPeriodo('2026-11-19', 'giorno', '2026-11-18')).toBe('2026-11-18');
  });
  it('dentro il massimo (o senza) porta solo al primo giorno del periodo', () => {
    expect(limitaPeriodo('2026-11-18', 'mese', '2026-11-18')).toBe('2026-11-01');
    expect(limitaPeriodo('2026-11-12', 'settimana')).toBe('2026-11-09');
  });
});
