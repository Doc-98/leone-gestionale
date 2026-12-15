import { describe, expect, it } from 'vitest';
import {
  azioneDellaFase, campagnaInEvidenza, contaCode, giornoConData, giornoScadenza, dateFasi, ETICHETTE_STATO, faseInCorso, fraseAdesso, frasiAnteprima, gruppiPerScadenza, haPosto, indirizzoRiconferme, inCoda,
  leggiIndirizzoCampagne, nomeCriterio, prefissoProposto, scadenza, sottoRiga, testoEvento, testoPeriodo, testoPosti, testoRate, turnoBreve,
  type Coda, type RigaCoda, type StatoCampagna, type StatoRichiesta,
} from './campagne';

const OGGI = '2027-06-10';
const r = (stato: StatoRichiesta, scadeIl: string | null = null, extra: Partial<RigaCoda> = {}): RigaCoda => ({ stato, scadeIl, conEmail: true, cognome: 'Rossi', nome: 'Anna', ...extra });

describe('ETICHETTE_STATO', () => {
  it('ogni stato ha la sua etichetta italiana e nessun altro', () => {
    expect(ETICHETTE_STATO).toEqual({
      DA_PROPORRE: 'Da proporre', IN_GRADUATORIA: 'In graduatoria', PROPOSTA: 'Proposta', ACCETTATA: 'Accettata',
      ISCRITTA: 'Iscritta', SCADUTA: 'Scaduta', RINUNCIATA: 'Rinunciata', IN_ATTESA: 'In attesa', CHIUSA: 'Chiusa', ANNULLATA: 'Annullata',
    });
  });
});

describe('scadenza', () => {
  it('senza data niente', () => expect(scadenza(null, OGGI)).toBeNull());
  it.each([
    ['2027-06-10', 0, 'scade oggi'], ['2027-06-11', 1, 'scade domani'], ['2027-06-14', 4, 'scade tra 4 giorni'],
    ['2027-06-09', -1, 'scaduta ieri'], ['2027-06-05', -5, 'scaduta da 5 giorni'],
  ])('%s', (d, giorni, testo) => expect(scadenza(d, OGGI)).toEqual({ giorni, testo }));
  it('attraversa fine mese, fine anno e anni bisestili', () => {
    expect(scadenza('2028-01-02', '2027-12-30')?.giorni).toBe(3);
    expect(scadenza('2027-12-31', '2028-01-01')?.giorni).toBe(-1);
    expect(scadenza('2027-03-01', '2027-02-28')?.giorni).toBe(1);
    expect(scadenza('2028-03-01', '2028-02-28')?.giorni).toBe(2);
    expect(scadenza('2028-02-28', '2028-03-01')?.giorni).toBe(-2);
  });
  it('il cambio dell\'ora legale non sposta i giorni', () => {
    expect(scadenza('2027-03-29', '2027-03-27')?.giorni).toBe(2);
    expect(scadenza('2027-10-25', '2027-10-23')?.giorni).toBe(2);
    expect(scadenza('2027-11-01', '2027-10-30')?.giorni).toBe(2);
  });
});

describe('inCoda', () => {
  const CODE: Coda[] = ['tutte', 'daInviare', 'daChiamare', 'aspettano', 'scadute', 'confermate'];
  it('daInviare è DA_PROPORRE; daChiamare solo se senza email (ed è in entrambe)', () => {
    expect(inCoda(r('DA_PROPORRE'), 'daInviare', OGGI)).toBe(true);
    expect(inCoda(r('DA_PROPORRE'), 'daChiamare', OGGI)).toBe(false);
    const senzaEmail = r('DA_PROPORRE', null, { conEmail: false });
    expect(inCoda(senzaEmail, 'daInviare', OGGI)).toBe(true);
    expect(inCoda(senzaEmail, 'daChiamare', OGGI)).toBe(true);
    expect(inCoda(r('PROPOSTA', '2027-06-12', { conEmail: false }), 'daChiamare', OGGI)).toBe(false);
  });
  it('aspettano e scadute partizionano PROPOSTA; SCADUTA è sempre scaduta', () => {
    for (const scadeIl of [null, '2027-06-09', OGGI, '2027-06-11']) {
      const p = r('PROPOSTA', scadeIl);
      expect(inCoda(p, 'aspettano', OGGI) !== inCoda(p, 'scadute', OGGI)).toBe(true);
    }
    expect(inCoda(r('PROPOSTA'), 'aspettano', OGGI)).toBe(true);
    expect(inCoda(r('PROPOSTA', OGGI), 'aspettano', OGGI)).toBe(true);
    expect(inCoda(r('PROPOSTA', '2027-06-09'), 'scadute', OGGI)).toBe(true);
    expect(inCoda(r('SCADUTA', null), 'scadute', OGGI)).toBe(true);
    expect(inCoda(r('SCADUTA', '2027-06-30'), 'scadute', OGGI)).toBe(true);
    expect(inCoda(r('PROPOSTA', '2027-12-31'), 'scadute', '2028-01-01')).toBe(true);
  });
  it('confermate: ACCETTATA e ISCRITTA; ANNULLATA esclusa da ogni coda', () => {
    expect(inCoda(r('ACCETTATA'), 'confermate', OGGI)).toBe(true);
    expect(inCoda(r('ISCRITTA'), 'confermate', OGGI)).toBe(true);
    expect(inCoda(r('RINUNCIATA'), 'confermate', OGGI)).toBe(false);
    expect(inCoda(r('RINUNCIATA'), 'tutte', OGGI)).toBe(true);
    for (const coda of CODE) expect(inCoda(r('ANNULLATA', '2027-06-01', { conEmail: false }), coda, OGGI)).toBe(false);
  });
});

describe('contaCode', () => {
  const righe = [
    r('DA_PROPORRE'), r('DA_PROPORRE', null, { conEmail: false }), r('PROPOSTA', '2027-06-14'), r('PROPOSTA', '2027-06-14'), r('PROPOSTA', '2027-06-21'),
    r('PROPOSTA', '2027-06-08'), r('SCADUTA', '2027-06-01'), r('ACCETTATA'), r('ISCRITTA'), r('ISCRITTA'), r('RINUNCIATA'), r('ANNULLATA'),
  ];
  it('conta ogni coda in accordo con inCoda senza mutare l\'input', () => {
    const congelate = Object.freeze(righe.map((x) => Object.freeze({ ...x }))) as RigaCoda[];
    const c = contaCode(congelate, OGGI);
    expect(c).toMatchObject({ tutte: 11, daInviare: 2, daChiamare: 1, aspettano: 3, scadute: 2, confermate: 3, iscritte: 2, senzaTurno: 1 });
    for (const coda of ['tutte', 'daInviare', 'daChiamare', 'aspettano', 'scadute', 'confermate'] as Coda[]) {
      expect(c[coda]).toBe(righe.filter((x) => inCoda(x, coda, OGGI)).length);
    }
  });
  it('prossimaScadenza: prima non passata tra le PROPOSTA (incluso oggi), ignora altri stati e null', () => {
    expect(contaCode(righe, OGGI)).toMatchObject({ prossimaScadenza: '2027-06-14', allaProssima: 2 });
    expect(contaCode([r('PROPOSTA', OGGI), r('PROPOSTA', '2027-06-11')], OGGI)).toMatchObject({ prossimaScadenza: OGGI, allaProssima: 1 });
    expect(contaCode([r('PROPOSTA', null), r('PROPOSTA', '2027-06-15')], OGGI)).toMatchObject({ aspettano: 2, prossimaScadenza: '2027-06-15', allaProssima: 1 });
    expect(contaCode([r('PROPOSTA', '2028-01-03'), r('PROPOSTA', '2027-12-31')], '2027-12-30')).toMatchObject({ prossimaScadenza: '2027-12-31', allaProssima: 1 });
    expect(contaCode([r('ISCRITTA'), r('SCADUTA', '2027-06-20'), r('ACCETTATA', '2027-06-11'), r('PROPOSTA', null)], OGGI)).toMatchObject({ prossimaScadenza: null, allaProssima: 0 });
    expect(contaCode([r('PROPOSTA', '2027-06-09')], OGGI)).toMatchObject({ scadute: 1, prossimaScadenza: null, allaProssima: 0 });
  });
  it('un elenco vuoto è tutto a zero', () => {
    expect(contaCode([], OGGI)).toEqual({ tutte: 0, daInviare: 0, daChiamare: 0, aspettano: 0, scadute: 0, confermate: 0, iscritte: 0, senzaTurno: 0, prossimaScadenza: null, allaProssima: 0 });
  });
});

describe('gruppiPerScadenza', () => {
  const c = (cognome: string, nome: string, scadeIl: string | null) => r('PROPOSTA', scadeIl, { cognome, nome });
  it('i gruppi nell\'ordine, senza i vuoti, con i titoli e conservando i campi extra', () => {
    const conId = [
      { ...c('A', 'a', null), id: '4' }, { ...c('B', 'b', '2027-06-21'), id: '3' },
      { ...c('C', 'c', '2027-06-14'), id: '2' }, { ...c('D', 'd', '2027-06-05'), id: '1' },
    ];
    const g = gruppiPerScadenza(conId, OGGI);
    expect(g.map((x) => [x.chiave, x.titolo, x.righe.map((y) => y.id)])).toEqual([
      ['oltre', 'Oltre la scadenza', ['1']], ['prossima', 'Scadono lunedì 14 giugno', ['2']],
      ['avanti', 'Scadono più avanti', ['3']], ['senza', 'Senza scadenza', ['4']],
    ]);
  });
  it('titoli di «prossima»: oggi, domani, giorni/mesi vari (senza zero davanti) e Capodanno', () => {
    expect(gruppiPerScadenza([c('A', 'a', OGGI)], OGGI)[0].titolo).toBe('Scadono oggi');
    expect(gruppiPerScadenza([c('A', 'a', '2027-06-11')], OGGI)[0].titolo).toBe('Scadono domani');
    expect(gruppiPerScadenza([c('A', 'a', '2027-06-01')], '2027-05-30')[0].titolo).toBe('Scadono martedì 1 giugno');
    expect(gruppiPerScadenza([c('A', 'a', '2028-02-29')], '2028-02-20')[0].titolo).toBe('Scadono martedì 29 febbraio');
    expect(gruppiPerScadenza([c('A', 'a', '2027-12-30'), c('B', 'b', '2028-01-03')], '2028-01-01')[1].titolo).toBe('Scadono lunedì 3 gennaio');
  });
  it('senza righe non ci sono gruppi', () => expect(gruppiPerScadenza([], OGGI)).toEqual([]));
  it('dentro ogni gruppo: scadenza, cognome, nome (localeCompare it: accenti e maiuscole)', () => {
    const g = gruppiPerScadenza([
      c('Zanni', 'Zoe', '2027-06-21'), c('Èlia', 'Ada', '2027-06-21'), c('de Luca', 'Bea', '2027-06-21'),
      c('Elia', 'Álvaro', '2027-06-21'), c('Elia', 'Alberto', '2027-06-21'), c('Zanni', 'Anna', '2027-06-12'),
      c('Verdi', 'Anna', null), c('Bianchi', 'Zeno', null),
    ], OGGI);
    const avanti = g.find((x) => x.chiave === 'avanti')!;
    expect(avanti.righe.map((x) => `${x.cognome} ${x.nome}`)).toEqual(['de Luca Bea', 'Elia Alberto', 'Elia Álvaro', 'Èlia Ada', 'Zanni Zoe']);
    expect(g.find((x) => x.chiave === 'senza')!.righe.map((x) => x.cognome)).toEqual(['Bianchi', 'Verdi']);
  });
  it('non cambia l\'array ricevuto nemmeno se congelato', () => {
    const dato = Object.freeze([Object.freeze(c('B', 'b', '2027-06-21')), Object.freeze(c('A', 'a', '2027-06-14'))]);
    expect(() => gruppiPerScadenza(dato as RigaCoda[], OGGI)).not.toThrow();
  });
  it('senza scadenze future non c\'è «prossima»: restano solo «oltre» e «senza»', () => {
    expect(gruppiPerScadenza([c('A', 'a', '2027-06-01'), c('B', 'b', null)], OGGI).map((x) => x.chiave)).toEqual(['oltre', 'senza']);
  });
});

describe('faseInCorso', () => {
  const base = { dal: '2027-09-13', raccoltaDal: '2027-06-15', chiusuraPrecedenze: '2027-06-30' };
  it('chiusa è sempre la sesta, bozza sempre la prima', () => {
    expect(faseInCorso({ ...base, stato: 'CHIUSA' }, '2027-01-01')).toBe(6);
    expect(faseInCorso({ ...base, stato: 'CHIUSA' }, '2027-06-20')).toBe(6);
    expect(faseInCorso({ ...base, stato: 'BOZZA' }, '2027-10-01')).toBe(1);
    expect(faseInCorso({ ...base, stato: 'BOZZA' }, '2027-08-01')).toBe(1);
  });
  it('aperta: riconferme, richieste nuove, assegnazione, chiusura e casi limite sulle date', () => {
    expect(faseInCorso({ ...base, stato: 'APERTA' }, '2027-06-10')).toBe(2);
    expect(faseInCorso({ ...base, stato: 'APERTA' }, '2027-06-15')).toBe(3);
    expect(faseInCorso({ ...base, stato: 'APERTA' }, '2027-06-30')).toBe(3);
    expect(faseInCorso({ ...base, stato: 'APERTA' }, '2027-07-01')).toBe(4);
    expect(faseInCorso({ ...base, stato: 'APERTA' }, '2027-09-12')).toBe(4);
    expect(faseInCorso({ ...base, stato: 'APERTA' }, '2027-09-13')).toBe(6);
    // raccolta e chiusura lo stesso giorno: quel giorno è 3, il dopo è 4
    expect(faseInCorso({ stato: 'APERTA', dal: '2027-09-13', raccoltaDal: '2027-06-10', chiusuraPrecedenze: '2027-06-10' }, '2027-06-10')).toBe(3);
    expect(faseInCorso({ stato: 'APERTA', dal: '2027-09-13', raccoltaDal: '2027-06-10', chiusuraPrecedenze: '2027-06-10' }, '2027-06-11')).toBe(4);
    // solo chiusuraPrecedenze senza raccoltaDal
    expect(faseInCorso({ stato: 'APERTA', dal: '2027-09-13', raccoltaDal: null, chiusuraPrecedenze: '2027-07-15' }, '2027-07-15')).toBe(2);
    expect(faseInCorso({ stato: 'APERTA', dal: '2027-09-13', raccoltaDal: null, chiusuraPrecedenze: '2027-07-15' }, '2027-07-16')).toBe(4);
  });
  it('senza le date resta la seconda fino al giorno prima del periodo; fase 5 mai «in corso»', () => {
    expect(faseInCorso({ stato: 'APERTA', dal: '2028-01-01', raccoltaDal: null, chiusuraPrecedenze: null }, '2027-12-31')).toBe(2);
    expect(faseInCorso({ stato: 'APERTA', dal: '2028-01-01', raccoltaDal: null, chiusuraPrecedenze: null }, '2028-01-01')).toBe(6);
    for (const stato of ['BOZZA', 'APERTA', 'CHIUSA'] as StatoCampagna[]) {
      for (const oggi of ['2027-06-10', '2027-06-20', '2027-07-10', '2027-09-13']) {
        expect(faseInCorso({ ...base, stato }, oggi)).not.toBe(5);
      }
    }
  });
});

describe('testoPosti', () => {
  it.each([
    [{ posti: null, liberi: null }, 'senza limite'], [{ posti: null, liberi: 5 }, 'senza limite'],
    [{ posti: 8, liberi: 2 }, 'ha 2 posti'], [{ posti: 8, liberi: 1 }, 'ha 1 posto'],
    [{ posti: 8, liberi: 0 }, 'è pieno'], [{ posti: 8, liberi: -1 }, 'è pieno · 1 oltre i posti'], [{ posti: 8, liberi: -2 }, 'è pieno · 2 oltre i posti'],
  ])('%j', (t, testo) => expect(testoPosti(t)).toBe(testo));
  it('haPosto: anche senza limite', () => {
    expect(haPosto({ posti: null, liberi: null })).toBe(true);
    expect(haPosto({ posti: 8, liberi: 1 })).toBe(true);
    expect(haPosto({ posti: 8, liberi: 0 })).toBe(false);
    expect(haPosto(null)).toBe(false);
  });
});

describe('le frasi delle pagine', () => {
  const turno = { giornoSettimana: 6, inizio: '10:00:00', fine: '10:45:00', posti: 8, liberi: 2 };
  it('il turno breve', () => {
    expect(turnoBreve(turno)).toBe('sab 10:00');
    expect(turnoBreve(turno, true)).toBe('sab 10:00–10:45');
  });
  it('la riga di una richiesta: passa di corso, turno e posti', () => {
    expect(sottoRiga({ daCorso: 'Delfino Giallo', corso: 'Delfino Verde', turno, gruppo: null })).toBe('Delfino Giallo → Delfino Verde · sab 10:00 ha 2 posti');
  });
  it('stesso corso: «continua»; gruppo che allunga i giorni', () => {
    expect(sottoRiga({ daCorso: 'Delfino Azzurro', corso: 'Delfino Azzurro', turno: { ...turno, liberi: 0 }, gruppo: { nome: 'Istituto', giorni: 7 } }))
      .toBe('Delfino Azzurro · continua · sab 10:00 è pieno · gruppo Istituto, 7 giorni per rispondere');
  });
  it('senza turno: da assegnare se confermata', () => {
    expect(sottoRiga({ daCorso: null, corso: 'Delfino Verde', turno: null, gruppo: null, stato: 'ACCETTATA' })).toBe('Delfino Verde · continua · turno da assegnare');
  });
  it('un\'iscritta non ha i posti nella frase', () => {
    expect(sottoRiga({ daCorso: 'A', corso: 'B', turno, gruppo: null, stato: 'ISCRITTA' })).toBe('A → B · sab 10:00');
  });
  it('indirizzi: si scrivono e si rileggono', () => {
    expect(indirizzoRiconferme('c1')).toBe('#/campagne/c1/riconferme');
    expect(indirizzoRiconferme('c1', { coda: 'aspettano', richiesta: 'r9' })).toBe('#/campagne/c1/riconferme?coda=aspettano&richiesta=r9');
    expect(leggiIndirizzoCampagne('#/campagne/c1/riconferme?coda=aspettano&richiesta=r9')).toEqual({ id: 'c1', riconferme: true, coda: 'aspettano', prepara: false, richiesta: 'r9', corso: null });
    expect(leggiIndirizzoCampagne('#/campagne')).toEqual({ id: null, riconferme: false, coda: null, prepara: false, richiesta: null, corso: null });
    expect(leggiIndirizzoCampagne('#/campagne/c1')).toMatchObject({ id: 'c1', riconferme: false });
    expect(leggiIndirizzoCampagne('#/campagne/c1/riconferme?prepara=1').prepara).toBe(true);
    expect(leggiIndirizzoCampagne('#/campagne/c1/riconferme?coda=inventata').coda).toBeNull();
    expect(indirizzoRiconferme('c1', { corso: 'k2' })).toBe('#/campagne/c1/riconferme?corso=k2');
    expect(leggiIndirizzoCampagne('#/campagne/c1/riconferme?corso=k2').corso).toBe('k2');
  });
  it('le date sotto le fasi', () => {
    const d = dateFasi({ stato: 'APERTA', apertaIl: '2027-05-24T08:00:00Z', dal: '2027-09-13', raccoltaDal: '2027-06-15', chiusuraPrecedenze: '2027-06-30', prossimaScadenza: '2027-06-14' }, (i) => i.slice(0, 10));
    expect(d).toEqual({ 1: 'aperta il 24/05/2027', 2: 'scadono lun 14/6', 3: 'dal 15/06/2027', 4: 'precedenze chiuse 30/06/2027', 5: 'fino al 13/09/2027', 6: 'dopo il 13/09/2027' });
    expect(dateFasi({ stato: 'BOZZA', apertaIl: null, dal: '2027-09-13', raccoltaDal: null, chiusuraPrecedenze: null, prossimaScadenza: null }, (i) => i)[1]).toBe('in bozza');
  });
  it('il pulsante della fase', () => {
    const tutto = { apri: true, prepara: true, invia: true };
    expect(azioneDellaFase({ stato: 'BOZZA', contatori: { totale: 0, daProporre: 0 }, azioni: tutto })).toEqual({ tipo: 'prepara', testo: 'Prepara le riconferme…' });
    expect(azioneDellaFase({ stato: 'BOZZA', contatori: { totale: 12, daProporre: 12 }, azioni: tutto })).toEqual({ tipo: 'apri', testo: 'Apri la campagna' });
    expect(azioneDellaFase({ stato: 'APERTA', contatori: { totale: 12, daProporre: 18 }, azioni: tutto })).toEqual({ tipo: 'invia', testo: 'Invia 18 riconferme…' });
    expect(azioneDellaFase({ stato: 'APERTA', contatori: { totale: 12, daProporre: 1 }, azioni: tutto })?.testo).toBe('Invia 1 riconferma…');
    expect(azioneDellaFase({ stato: 'APERTA', contatori: { totale: 12, daProporre: 0 }, azioni: tutto })).toEqual({ tipo: 'vai', testo: 'Vai alle riconferme' });
    expect(azioneDellaFase({ stato: 'APERTA', contatori: { totale: 12, daProporre: 5 }, azioni: { ...tutto, invia: false } })?.tipo).toBe('vai');
    expect(azioneDellaFase({ stato: 'BOZZA', contatori: { totale: 0, daProporre: 0 }, azioni: { apri: false, prepara: false, invia: false } })).toBeNull();
    expect(azioneDellaFase({ stato: 'CHIUSA', contatori: { totale: 0, daProporre: 0 }, azioni: tutto })).toBeNull();
  });
  it('la frase «Adesso:»', () => {
    expect(fraseAdesso({ stato: 'APERTA', prossimaScadenza: '2027-06-14', quantiAllaProssimaScadenza: 12, contatori: { totale: 100, daProporre: 18, proposte: 41, scadute: 0 } }))
      .toBe('41 famiglie devono rispondere, la prima entro lunedì 14 giugno; 18 riconferme non sono ancora partite.');
    expect(fraseAdesso({ stato: 'APERTA', prossimaScadenza: null, quantiAllaProssimaScadenza: 0, contatori: { totale: 3, daProporre: 0, proposte: 0, scadute: 0 } })).toBe('Niente da fare per ora.');
    expect(fraseAdesso({ stato: 'BOZZA', prossimaScadenza: null, quantiAllaProssimaScadenza: 0, contatori: { totale: 0, daProporre: 0, proposte: 0, scadute: 0 } })).toContain('in bozza');
  });
  it('il prezzo in proporzione al periodo', () => {
    expect(testoPeriodo({ percentualePeriodo: 45, settimane: 14, settimaneStagione: 31 })).toBe('45% della stagione · 14 settimane su 31');
    expect(testoPeriodo({ percentualePeriodo: 3, settimane: 1, settimaneStagione: 31 })).toBe('3% della stagione · 1 settimana su 31');
    expect(testoPeriodo({ percentualePeriodo: null, settimane: null, settimaneStagione: null })).toBeNull();
  });
  it('le rate', () => {
    expect(testoRate([{ numero: 1, scadenza: null }, { numero: 2, scadenza: '2027-09-13' }, { numero: 3, scadenza: '2027-11-13' }])).toBe('in 3 rate · prima il 13/09');
    expect(testoRate([{ numero: 1, scadenza: null }])).toBeNull();
  });
  it('i contatori dell\'anteprima', () => {
    expect(frasiAnteprima({ senzaEsito: 12, senzaLivelloSuccessivo: 3, fuoriCampagna: 4, passaggi: 0, giaPreparate: 1 })).toEqual([
      '12 senza esito: restano nello stesso corso', '3 corsi senza livello successivo', '4 fuori dalla campagna: scegli il corso', '1 già preparata',
    ]);
    expect(frasiAnteprima({ senzaEsito: 0, senzaLivelloSuccessivo: 1, fuoriCampagna: 0, passaggi: 2, giaPreparate: 0 })).toEqual(['1 corso senza livello successivo', '2 passaggi di livello in attesa']);
  });
  it('lo storico: «dal gestionale» lo dice il pannello, qui il testo dell\'evento', () => {
    expect(testoEvento({ tipo: 'PREPARATA', nota: null, giorno: null, canale: null })).toBe('Riconferma preparata');
    expect(testoEvento({ tipo: 'AVVISATA', nota: 'richiama sabato', giorno: null, canale: 'TELEFONO' })).toBe('Avvisata a voce: richiama sabato');
    expect(testoEvento({ tipo: 'SCADUTA', nota: null, giorno: null, canale: null })).toBe('Proposta scaduta');
    expect(testoEvento({ tipo: 'NOTA', nota: 'Ha chiamato', giorno: null, canale: null })).toBe('Ha chiamato');
  });
  it('i criteri e il prefisso', () => {
    expect(nomeCriterio({ tipo: 'FREQUENTAVA', gruppoNome: null })).toBe('Frequentava prima');
    expect(nomeCriterio({ tipo: 'FRATELLO', gruppoNome: null })).toBe('Fratello o sorella iscritti');
    expect(nomeCriterio({ tipo: 'GRUPPO', gruppoNome: 'Alunni dell\'Istituto' })).toBe('Alunni dell\'Istituto');
    expect(prefissoProposto('ISC', '2027-09-01')).toBe('ISC27');
  });  it('il giorno di una scadenza in una parola', () => {
    expect(giornoScadenza('2027-06-10', OGGI)).toBe('oggi');
    expect(giornoScadenza('2027-06-11', OGGI)).toBe('domani');
    expect(giornoScadenza('2027-06-14', OGGI)).toBe('lunedì');
    expect(giornoConData('2027-06-14')).toBe('lunedì 14/06');
  });
  it('la campagna in evidenza: l\'aperta, poi la bozza, poi l\'ultima chiusa', () => {
    const c = (id: string, stato: 'BOZZA' | 'APERTA' | 'CHIUSA', dal: string) => ({ id, stato, dal });
    expect(campagnaInEvidenza([c('a', 'CHIUSA', '2026-09-01'), c('b', 'BOZZA', '2028-01-31'), c('c', 'APERTA', '2027-09-13')])?.id).toBe('c');
    expect(campagnaInEvidenza([c('a', 'CHIUSA', '2026-09-01'), c('b', 'BOZZA', '2028-01-31'), c('d', 'BOZZA', '2027-09-13')])?.id).toBe('d');
    expect(campagnaInEvidenza([c('a', 'CHIUSA', '2026-09-01'), c('e', 'CHIUSA', '2027-02-01')])?.id).toBe('e');
    expect(campagnaInEvidenza([])).toBeNull();
  });
});
