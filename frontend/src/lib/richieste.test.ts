import { describe, it, expect } from 'vitest';
import { schedeRichieste, classePill, SPIEGA_RICHIESTE, VISTE_RICHIESTE, prendeScambio, classeGruppo, conteggioRichieste, effettoCambioOrario, effettoScambio, sceltaCollega, tagRichiesta, conteggioRichiesteAperte, cosaCambia, cosaDaFare, descrivi, descriviRichiestaSulTurno, esito, gruppoRichiesta, ordinaDaCoprire, passi, titoloDecisione } from './richieste';
import type { Richiesta, Turno } from './api';

const turno = (data: string): Turno => ({
  id: 't', data, inizio: '15:00:00', fine: '20:00:00', ore: 5, impiantoId: 'i', postazioneId: 'p',
  mansione: 'Assistente spogliatoio', postazione: 'Spogliatoio M · postazione 2', stato: 'PIANIFICATO', note: null, persona: null,
});
const base = (x: Partial<Richiesta>): Richiesta => ({
  id: 'r', tipo: 'SOSTITUZIONE', stato: 'IN_ATTESA_COLLEGA', turno: turno('2026-10-19'), turnoCollega: null,
  richiedente: { id: 'luca', nome: 'Luca Bianchi' }, collega: null, nuovoInizio: null, nuovoFine: null,
  messaggio: null, creataIl: '', decisaIl: null, notaDecisione: null, propostaDa: null, ...x,
});

describe('descrivi', () => {
  it('sostituzione aperta, vista da altri e da chi la chiede', () => {
    expect(descrivi(base({})).titolo).toBe('Luca Bianchi cerca un sostituto');
    expect(descrivi(base({}), 'luca').titolo).toBe('Cerchi un sostituto');
    expect(descrivi(base({})).dettaglio).toBe('lunedì 19 ottobre, 15:00–20:00 · Spogliatoio M · postazione 2');
  });
  it('sostituzione rivolta a un collega', () => {
    const r = base({ collega: { id: 'marta', nome: 'Marta Ricci' } });
    expect(descrivi(r, 'marta').titolo).toBe('Luca Bianchi ti chiede di sostituirlo');
    expect(descrivi(r, 'luca').titolo).toBe('Marta Ricci ti sostituisce');
    expect(descrivi(r, 'paolo').titolo).toBe('Marta Ricci sostituisce Luca Bianchi');
    const proposta = base({ collega: { id: 'marta', nome: 'Marta Ricci' }, propostaDa: { id: 'c', nome: 'Paolo Neri' } });
    expect(descrivi(proposta, 'marta').titolo).toBe('Paolo Neri ti propone di sostituire Luca Bianchi');
  });
  it('cambio orario', () => {
    const r = base({ tipo: 'CAMBIO_ORARIO', nuovoInizio: '16:00:00', nuovoFine: '19:00:00' });
    expect(descrivi(r).dettaglio).toBe('lunedì 19 ottobre · Spogliatoio M · postazione 2: 15:00–20:00 → 16:00–19:00');
  });
});

describe('area personale', () => {
  const turno = (data: string, inizio: string, fine: string) => ({ id: `${data}${inizio}`, data, inizio, fine, ore: 3, impiantoId: 'i', postazioneId: 'p',
    mansione: 'm', postazione: 'Spogliatoio M', stato: 'PIANIFICATO' as const, note: null, persona: null });
  const r = (o: Partial<Richiesta>): Richiesta => ({ id: 'r', tipo: 'SOSTITUZIONE', stato: 'IN_ATTESA_COLLEGA', turno: turno('2026-11-03', '17:00:00', '20:30:00'),
    turnoCollega: null, richiedente: { id: 'io', nome: 'Luca Ferraris' }, collega: null, nuovoInizio: null, nuovoFine: null, messaggio: null,
    creataIl: '', decisaIl: null, notaDecisione: null, propostaDa: null, ...o });

  it('passi ed esito', () => {
    expect(passi(r({})).map((p) => `${p.nome}:${p.stato}`)).toEqual(['Inviata:fatto', 'Un collega:ora', 'Coordinatore:']);
    expect(passi(r({ tipo: 'CAMBIO_ORARIO', stato: 'IN_ATTESA_APPROVAZIONE' })).map((p) => p.stato)).toEqual(['fatto', 'ora']);
    expect(esito(r({ collega: { id: 'g', nome: 'Giulia Bassi' } }), 'io')).toEqual({ testo: 'aspetta Giulia', tono: 'warn' });
    expect(esito(r({ stato: 'RESPINTA' }), 'io').testo).toBe('non confermata');
    expect(esito(r({ tipo: 'SCAMBIO', stato: 'RESPINTA' }), 'io').testo).toBe('respinto');
  });

  it('cosa cambia', () => {
    expect(cosaCambia(r({ tipo: 'CAMBIO_ORARIO', turno: turno('2026-11-02', '16:00:00', '19:00:00'), nuovoInizio: '16:30:00', nuovoFine: '19:00:00' }), 'io'))
      .toBe('lun 2/11 · 16:00 → 16:30–19:00');
    expect(cosaCambia(r({ stato: 'APPROVATA', collega: { id: 'g', nome: 'Giulia Bassi' } }), 'io')).toBe('mar 3/11 17:00–20:30 · ti ha sostituito Giulia Bassi');
  });

  it('da coprire: i liberi prima, gli occupati in fondo anche se più recenti', () => {
    const a = r({ id: 'a', turno: turno('2026-11-07', '09:30:00', '12:00:00') });
    const b = r({ id: 'b', turno: turno('2026-11-05', '17:00:00', '20:00:00') });
    const c = r({ id: 'c', turno: turno('2026-11-02', '15:00:00', '18:00:00') });
    const o = ordinaDaCoprire([a, b, c], (x) => x.id === 'c' || x.id === 'a');
    expect(o.liberi.map((x) => x.id)).toEqual(['b']);
    expect(o.occupati.map((x) => x.id)).toEqual(['c', 'a']);
  });
});

describe('richieste per il coordinatore', () => {
  it('buchi del cambio orario, asse e quando', async () => {
    const { asse, buchi, quandoInviata } = await import('./richieste');
    expect(buchi('15:30:00', '19:15:00', '16:00', '19:15')).toEqual([['15:30', '16:00']]);
    expect(buchi('15:30', '19:15', '16:00', '18:00')).toEqual([['15:30', '16:00'], ['18:00', '19:15']]);
    expect(buchi('15:30', '19:15', '15:00', '20:00')).toEqual([]);
    const a = asse([['15:30', '19:15'], ['16:00', '20:00']]);
    expect(a.ore).toEqual(['15:00', '16:00', '17:00', '18:00', '19:00', '20:00']);
    expect(a.pos('17:30')).toBe(50);
    expect(quandoInviata('2026-11-01T08:12:00Z', '2026-11-01')).toBe('chiesta oggi alle 9:12');
    expect(quandoInviata('2026-10-31T20:40:00Z', '2026-11-01')).toBe('chiesta ieri alle 21:40');
    expect(quandoInviata('2026-10-28T10:00:00Z', '2026-11-01')).toBe('chiesta il 28/10');
  });
});

describe('le richieste viste dal coordinatore', () => {
  const marta = { id: 'marta', nome: 'Marta Neri' };

  it('sostituzione: da coprire finché nessuno la prende, da decidere quando un collega c\'è', () => {
    const aperta = base({});
    expect(gruppoRichiesta(aperta)).toBe('Da coprire');
    expect(cosaDaFare(aperta)).toBe('Sostituzione da coprire');
    expect(descriviRichiestaSulTurno(aperta)).toBe('Luca Bianchi ha chiesto una sostituzione: proponila a un collega da «Richieste»');
    const proposta = base({ collega: marta });
    expect(gruppoRichiesta(proposta)).toBe('Aspettano il collega');
    const presa = base({ stato: 'IN_ATTESA_APPROVAZIONE', collega: marta });
    expect(gruppoRichiesta(presa)).toBe('Da decidere');
    expect(cosaDaFare(presa)).toBe('Sostituzione da decidere');
    expect(descriviRichiestaSulTurno(presa)).toBe('Marta Neri sostituirebbe Luca Bianchi: da decidere in «Richieste»');
  });

  it('cambio orario e scambio', () => {
    const cambio = base({ tipo: 'CAMBIO_ORARIO', stato: 'IN_ATTESA_APPROVAZIONE', nuovoInizio: '16:00:00', nuovoFine: '19:00:00' });
    expect(cosaDaFare(cambio)).toBe('Cambio orario da decidere');
    expect(gruppoRichiesta(cambio)).toBe('Da decidere');
    expect(descriviRichiestaSulTurno(cambio)).toBe('C\'è un cambio orario da decidere su questo turno (16:00–19:00)');
    const scambio = base({ tipo: 'SCAMBIO', collega: marta });
    expect(cosaDaFare(scambio)).toBe('Scambio in attesa del collega');
    expect(gruppoRichiesta(scambio)).toBe('Aspettano il collega');
    expect(descriviRichiestaSulTurno(scambio)).toBe('C\'è uno scambio con Marta Neri in corso su questo turno');
    expect(descriviRichiestaSulTurno(base({ tipo: 'SCAMBIO' }))).toContain('un collega');
    expect(cosaDaFare(base({ tipo: 'SCAMBIO', stato: 'IN_ATTESA_APPROVAZIONE', collega: marta }))).toBe('Scambio da decidere');
  });
});

describe('le righe delle richieste', () => {
  it('conteggioRichieste scrive sempre le due voci', () => {
    expect(conteggioRichieste(2, 1)).toBe('2 da decidere · 1 da coprire');
    expect(conteggioRichieste(0, 0)).toBe('0 da decidere · 0 da coprire');
  });
  it('conteggioRichiesteAperte salta le voci a zero', () => {
    expect(conteggioRichiesteAperte(2, 1)).toBe('2 da decidere · 1 da coprire');
    expect(conteggioRichiesteAperte(0, 3)).toBe('3 da coprire');
    expect(conteggioRichiesteAperte(0, 0)).toBe('');
  });
});

describe('titoloDecisione', () => {
  it('verbo e oggetto per ogni tipo, con il giorno breve', () => {
    const turnoR = { data: '2026-11-17' } as Turno;
    expect(titoloDecisione({ tipo: 'SOSTITUZIONE', turno: turnoR })).toBe('Decidi la sostituzione di mar 17/11');
    expect(titoloDecisione({ tipo: 'CAMBIO_ORARIO', turno: turnoR })).toBe("Decidi il cambio d'orario di mar 17/11");
    expect(titoloDecisione({ tipo: 'SCAMBIO', turno: turnoR })).toBe('Decidi lo scambio di mar 17/11');
  });
});

describe('tipo della richiesta: tag neutro, ambra solo «Da coprire»', () => {
  const r = (o: Partial<Richiesta>): Richiesta => ({ ...base({}), ...o } as Richiesta);
  const luca = { id: 'l', nome: 'Luca Bianchi' };
  const sara = { id: 's', nome: 'Sara Neri' };

  it('il tipo è sempre un tag neutro, mai ambra', () => {
    for (const tipo of ['SOSTITUZIONE', 'CAMBIO_ORARIO', 'SCAMBIO'] as const) {
      const [tipoTag] = tagRichiesta(r({ tipo, stato: 'IN_ATTESA_APPROVAZIONE', collega: sara }));
      expect(tipoTag.classe).toBe('t-neutro');
    }
    expect(tagRichiesta(r({ tipo: 'CAMBIO_ORARIO', stato: 'IN_ATTESA_APPROVAZIONE' })).map((t) => t.testo)).toEqual(['Cambio orario']);
    expect(tagRichiesta(r({ tipo: 'SCAMBIO', stato: 'IN_ATTESA_APPROVAZIONE', collega: sara })).map((t) => t.testo)).toEqual(['Scambio']);
  });

  it('l\'ambra c\'è solo per una sostituzione che nessuno ha ancora preso («Da coprire»)', () => {
    const daCoprire = tagRichiesta(r({ tipo: 'SOSTITUZIONE', stato: 'IN_ATTESA_COLLEGA', collega: null, richiedente: luca }));
    expect(daCoprire).toEqual([{ testo: 'Sostituzione', classe: 't-neutro' }, { testo: 'Da coprire', classe: 't-warn' }]);
    // già presa dal collega (da decidere) o in attesa del collega: nessun ambra
    expect(tagRichiesta(r({ tipo: 'SOSTITUZIONE', stato: 'IN_ATTESA_APPROVAZIONE', collega: sara })).some((t) => t.classe === 't-warn')).toBe(false);
    expect(tagRichiesta(r({ tipo: 'SOSTITUZIONE', stato: 'IN_ATTESA_COLLEGA', collega: sara })).some((t) => t.classe === 't-warn')).toBe(false);
  });

  it('nell\'elenco solo il titolo «Da coprire» è ambra', () => {
    expect(classeGruppo('Da coprire')).toBe('t-warn');
    expect(classeGruppo('Da decidere')).toBe('');
    expect(classeGruppo('Aspettano il collega')).toBe('');
  });
});

describe('scelta del collega: titolo breve e riga di stato', () => {
  const sara = { id: 's', nome: 'Sara Neri' };
  it('nessuno l\'ha presa: «A chi la proponi?» senza riga', () => {
    expect(sceltaCollega({ collega: null, stato: 'IN_ATTESA_COLLEGA', propostaDa: null })).toEqual({ titolo: 'A chi la proponi?', riga: '' });
  });
  it('un collega l\'ha presa: si conferma o si propone a un altro', () => {
    expect(sceltaCollega({ collega: sara, stato: 'IN_ATTESA_APPROVAZIONE', propostaDa: null })).toEqual({ titolo: 'Confermala o proponila a un altro', riga: 'Sara l\'ha presa' });
  });
  it('proposta o chiesta a un collega che non ha risposto: la riga dice a che punto è', () => {
    expect(sceltaCollega({ collega: sara, stato: 'IN_ATTESA_COLLEGA', propostaDa: { id: 'x', nome: 'Gianni' } }).riga).toBe('Proposta a Sara Neri: aspetta la risposta');
    expect(sceltaCollega({ collega: sara, stato: 'IN_ATTESA_COLLEGA', propostaDa: null }).riga).toBe('Chiesta a Sara Neri: aspetta la risposta');
    expect(sceltaCollega({ collega: sara, stato: 'IN_ATTESA_COLLEGA', propostaDa: null }).titolo.length).toBeLessThan(40);
  });
});

describe('effetto della richiesta: una riga corta e il resto nel fumetto', () => {
  it('cambio orario: «Dalle 15:00 alle 16:00 la postazione 3 resta scoperta»; cosa fanno i pulsanti sta nella spiegazione', () => {
    const e = effettoCambioOrario([['15:00', '16:00']], 'postazione 3');
    expect(e.riga).toBe('Dalle 15:00 alle 16:00 la postazione 3 resta scoperta');
    expect(e.spiega).toContain('«Approva e crea il turno»');
    expect(e.spiega).toContain('«Approva senza turno»');
    expect(e.riga).not.toContain('Approva');
  });
  it('due buchi stanno nella stessa riga; nessun buco: la riga basta', () => {
    expect(effettoCambioOrario([['15:00', '16:00'], ['19:00', '20:00']], 'postazione').riga).toBe('Dalle 15:00 alle 16:00 e dalle 19:00 alle 20:00 la postazione resta scoperta');
    expect(effettoCambioOrario([], 'postazione')).toEqual({ riga: 'Il turno si allunga: non resta nessun buco.', spiega: '' });
  });
  it('scambio: la riga dice chi si scambia, il fumetto chi fa cosa', () => {
    const e = effettoScambio({ richiedente: { id: 'l', nome: 'Luca Bianchi' }, collega: { id: 's', nome: 'Sara Neri' }, turno: turno('2026-11-17') }, 'giovedì 19 novembre', 'Femminile 3, 16:00–19:00');
    expect(e.riga).toBe('Luca e Sara si scambiano i turni');
    expect(e.spiega).toContain('Sara fa il turno di Luca');
    expect(e.spiega).toContain('(Femminile 3, 16:00–19:00)');
  });
});

describe('scambio: il turno del collega in pagina', () => {
  it('«Luca prende gio 19/11 · 16:00–19:00 · Femminile 3»', () => {
    const r = { richiedente: { id: 'l', nome: 'Luca Bianchi' }, turnoCollega: { ...turno('2026-11-19'), inizio: '16:00:00', fine: '19:00:00' } };
    expect(prendeScambio(r, 'Femminile 3')).toBe('Luca prende gio 19/11 · 16:00–19:00 · Femminile 3');
    expect(prendeScambio({ ...r, turnoCollega: null }, 'x')).toBe('');
  });
});

describe('schede delle mie richieste', () => {
  it('«Per te» ha il conto ambra sopra zero, «Da coprire» e «Le mie» il conto neutro, lo storico nessun segno', () => {
    const s = schedeRichieste({ perTe: 2, daCoprire: 1, mie: 3 });
    expect(s.map((x) => x.nome)).toEqual(['Per te', 'Da coprire', 'Le mie', 'Storico']);
    expect(s[0].segno).toEqual({ testo: '2', warn: true });
    expect(s[1].segno).toEqual({ testo: '1' });
    expect(s[2].segno).toEqual({ testo: '3' });
    expect(s[3].segno).toBeUndefined();
  });
  it('a zero non c\'è nessun segno', () => {
    expect(schedeRichieste({ perTe: 0, daCoprire: 0, mie: 0 }).every((x) => !x.segno)).toBe(true);
  });
  it('gli esiti sono ambra, cloro o neutri: mai verde né rosso', () => {
    expect(classePill('warn')).toBe('warn');
    expect(classePill('ok')).toBe('cloro');
    expect(classePill('muted')).toBe('');
    expect(classePill('ferma')).toBe('');
  });
  it('ogni sezione ha la riga corta e la spiegazione per il fumetto', () => {
    for (const k of ['perte', 'coprire', 'mie', 'storico'] as const) {
      expect(SPIEGA_RICHIESTE[k].corta.length).toBeLessThan(36);
      expect(SPIEGA_RICHIESTE[k].testo.length).toBeGreaterThan(SPIEGA_RICHIESTE[k].corta.length);
    }
  });
  it('le due viste hanno un nome corto per il telefono', () => {
    expect(VISTE_RICHIESTE.map((v) => v.breve)).toEqual(['Pagina', 'Schede']);
  });
});
