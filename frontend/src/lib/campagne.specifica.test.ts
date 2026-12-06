import { describe, expect, it } from 'vitest';
import {
  ETICHETTE_STATO,
  contaCode,
  faseInCorso,
  gruppiPerScadenza,
  inCoda,
  scadenza,
  testoPosti,
  type Coda,
  type RigaCoda,
  type StatoCampagna,
  type StatoRichiesta,
} from './campagne';

/**
 * Scritto dalla specifica (brief «Campagne · fase 1», sezione `lib/campagne.ts`), non dal codice: funzioni pure su date
 * «AAAA-MM-GG» confrontate come giorni di calendario (niente fusi, niente ore).
 */

const TUTTI_GLI_STATI: StatoRichiesta[] = [
  'DA_PROPORRE', 'IN_GRADUATORIA', 'PROPOSTA', 'ACCETTATA', 'ISCRITTA', 'SCADUTA',
  'RINUNCIATA', 'IN_ATTESA', 'CHIUSA', 'ANNULLATA',
];
const CODE: Coda[] = ['tutte', 'daInviare', 'daChiamare', 'aspettano', 'scadute', 'confermate'];

function riga(stato: StatoRichiesta, scadeIl: string | null = null, conEmail = true, cognome = 'Rossi', nome = 'Anna'): RigaCoda {
  return { stato, scadeIl, conEmail, cognome, nome };
}

describe('ETICHETTE_STATO', () => {
  it('ha l\'etichetta italiana di ognuno dei dieci stati', () => {
    expect(ETICHETTE_STATO).toEqual({
      DA_PROPORRE: 'Da proporre',
      IN_GRADUATORIA: 'In graduatoria',
      PROPOSTA: 'Proposta',
      ACCETTATA: 'Accettata',
      ISCRITTA: 'Iscritta',
      SCADUTA: 'Scaduta',
      RINUNCIATA: 'Rinunciata',
      IN_ATTESA: 'In attesa',
      CHIUSA: 'Chiusa',
      ANNULLATA: 'Annullata',
    });
  });

  it('non ha stati in più né in meno', () => {
    expect(Object.keys(ETICHETTE_STATO).sort()).toEqual([...TUTTI_GLI_STATI].sort());
  });
});

describe('scadenza', () => {
  it('senza data di scadenza non c\'è niente da dire', () => {
    expect(scadenza(null, '2027-06-10')).toBeNull();
  });

  it.each([
    ['2027-06-12', 2, 'scade tra 2 giorni'],
    ['2027-06-11', 1, 'scade domani'],
    ['2027-06-10', 0, 'scade oggi'],
    ['2027-06-09', -1, 'scaduta ieri'],
    ['2027-06-08', -2, 'scaduta da 2 giorni'],
  ])('scadeIl %s visto dal 2027-06-10: giorni %i, «%s»', (scadeIl, giorni, testo) => {
    expect(scadenza(scadeIl, '2027-06-10')).toEqual({ giorni, testo });
  });

  it('con molti giorni di anticipo o di ritardo usa il numero', () => {
    expect(scadenza('2027-07-10', '2027-06-10')).toEqual({ giorni: 30, testo: 'scade tra 30 giorni' });
    expect(scadenza('2027-05-10', '2027-06-10')).toEqual({ giorni: -31, testo: 'scaduta da 31 giorni' });
  });

  it('attraversa la fine del mese', () => {
    expect(scadenza('2027-07-01', '2027-06-30')).toEqual({ giorni: 1, testo: 'scade domani' });
    expect(scadenza('2027-07-02', '2027-06-30')).toEqual({ giorni: 2, testo: 'scade tra 2 giorni' });
    expect(scadenza('2027-06-30', '2027-07-01')).toEqual({ giorni: -1, testo: 'scaduta ieri' });
    expect(scadenza('2027-06-29', '2027-07-01')).toEqual({ giorni: -2, testo: 'scaduta da 2 giorni' });
  });

  it('attraversa la fine dell\'anno', () => {
    expect(scadenza('2028-01-01', '2027-12-31')).toEqual({ giorni: 1, testo: 'scade domani' });
    expect(scadenza('2028-01-02', '2027-12-31')).toEqual({ giorni: 2, testo: 'scade tra 2 giorni' });
    expect(scadenza('2027-12-31', '2028-01-01')).toEqual({ giorni: -1, testo: 'scaduta ieri' });
    expect(scadenza('2027-12-30', '2028-01-01')).toEqual({ giorni: -2, testo: 'scaduta da 2 giorni' });
  });

  it('conta il 29 febbraio degli anni bisestili (2028) e non lo inventa negli altri (2027)', () => {
    expect(scadenza('2028-02-29', '2028-02-28')).toEqual({ giorni: 1, testo: 'scade domani' });
    expect(scadenza('2028-03-01', '2028-02-28')).toEqual({ giorni: 2, testo: 'scade tra 2 giorni' });
    expect(scadenza('2028-02-28', '2028-03-01')).toEqual({ giorni: -2, testo: 'scaduta da 2 giorni' });
    expect(scadenza('2027-03-01', '2027-02-28')).toEqual({ giorni: 1, testo: 'scade domani' });
    expect(scadenza('2027-02-28', '2027-03-01')).toEqual({ giorni: -1, testo: 'scaduta ieri' });
  });

  it('non risente del cambio dell\'ora legale (i giorni sono di calendario)', () => {
    expect(scadenza('2027-03-29', '2027-03-28')).toEqual({ giorni: 1, testo: 'scade domani' });
    expect(scadenza('2027-03-29', '2027-03-27')).toEqual({ giorni: 2, testo: 'scade tra 2 giorni' });
    expect(scadenza('2027-10-31', '2027-10-30')).toEqual({ giorni: 1, testo: 'scade domani' });
    expect(scadenza('2027-11-01', '2027-10-30')).toEqual({ giorni: 2, testo: 'scade tra 2 giorni' });
  });
});

describe('inCoda', () => {
  const OGGI = '2027-06-10';

  // Per ogni coda: gli stati che ci stanno (con una scadenza qualunque, dove non conta).
  const ATTESI: Record<Exclude<Coda, 'aspettano' | 'scadute'>, StatoRichiesta[]> = {
    tutte: TUTTI_GLI_STATI.filter((s) => s !== 'ANNULLATA'),
    daInviare: ['DA_PROPORRE'],
    daChiamare: [], // dipende da conEmail: vedi sotto
    confermate: ['ACCETTATA', 'ISCRITTA'],
  };

  it.each(TUTTI_GLI_STATI)('stato %s: tutte, daInviare e confermate', (stato) => {
    expect(inCoda(riga(stato), 'tutte', OGGI)).toBe(ATTESI.tutte.includes(stato));
    expect(inCoda(riga(stato), 'daInviare', OGGI)).toBe(ATTESI.daInviare.includes(stato));
    expect(inCoda(riga(stato), 'confermate', OGGI)).toBe(ATTESI.confermate.includes(stato));
  });

  it('ANNULLATA è fuori da «tutte» e da ogni altra coda', () => {
    for (const coda of CODE) expect(inCoda(riga('ANNULLATA', '2027-06-01', false), coda, OGGI)).toBe(false);
  });

  it('«tutte» comprende rinunciate, in attesa, chiuse e in graduatoria', () => {
    for (const s of ['RINUNCIATA', 'IN_ATTESA', 'CHIUSA', 'IN_GRADUATORIA'] as StatoRichiesta[]) {
      expect(inCoda(riga(s), 'tutte', OGGI)).toBe(true);
    }
  });

  it.each(TUTTI_GLI_STATI)('stato %s: daChiamare vale solo per DA_PROPORRE senza email', (stato) => {
    expect(inCoda(riga(stato, null, false), 'daChiamare', OGGI)).toBe(stato === 'DA_PROPORRE');
    expect(inCoda(riga(stato, null, true), 'daChiamare', OGGI)).toBe(false);
  });

  it('una DA_PROPORRE con email è da inviare ma non da chiamare', () => {
    const r = riga('DA_PROPORRE', null, true);
    expect(inCoda(r, 'daInviare', OGGI)).toBe(true);
    expect(inCoda(r, 'daChiamare', OGGI)).toBe(false);
  });

  it('una DA_PROPORRE senza email è sia da inviare sia da chiamare', () => {
    const r = riga('DA_PROPORRE', null, false);
    expect(inCoda(r, 'daInviare', OGGI)).toBe(true);
    expect(inCoda(r, 'daChiamare', OGGI)).toBe(true);
  });

  describe('aspettano: PROPOSTA con scadeIl null o ≥ oggi', () => {
    it.each([
      ['senza scadenza', null, true],
      ['scade tra due giorni', '2027-06-12', true],
      ['scade oggi', '2027-06-10', true],
      ['scaduta ieri', '2027-06-09', false],
      ['scaduta da un mese', '2027-05-10', false],
    ])('PROPOSTA %s', (_nome, scadeIl, atteso) => {
      expect(inCoda(riga('PROPOSTA', scadeIl), 'aspettano', OGGI)).toBe(atteso);
    });

    it.each(TUTTI_GLI_STATI.filter((s) => s !== 'PROPOSTA'))('stato %s non aspetta mai', (stato) => {
      expect(inCoda(riga(stato, '2027-06-20'), 'aspettano', OGGI)).toBe(false);
      expect(inCoda(riga(stato, null), 'aspettano', OGGI)).toBe(false);
    });
  });

  describe('scadute: SCADUTA, oppure PROPOSTA con scadeIl < oggi', () => {
    it('SCADUTA è sempre scaduta, con o senza data', () => {
      expect(inCoda(riga('SCADUTA', null), 'scadute', OGGI)).toBe(true);
      expect(inCoda(riga('SCADUTA', '2027-06-01'), 'scadute', OGGI)).toBe(true);
      expect(inCoda(riga('SCADUTA', '2027-06-30'), 'scadute', OGGI)).toBe(true);
    });

    it.each([
      ['scaduta ieri', '2027-06-09', true],
      ['scade oggi', '2027-06-10', false],
      ['scade domani', '2027-06-11', false],
      ['senza scadenza', null, false],
    ])('PROPOSTA %s', (_nome, scadeIl, atteso) => {
      expect(inCoda(riga('PROPOSTA', scadeIl), 'scadute', OGGI)).toBe(atteso);
    });

    it.each(TUTTI_GLI_STATI.filter((s) => s !== 'PROPOSTA' && s !== 'SCADUTA'))('stato %s non è mai tra le scadute', (stato) => {
      expect(inCoda(riga(stato, '2027-01-01'), 'scadute', OGGI)).toBe(false);
    });
  });

  it('una PROPOSTA sta in «aspettano» oppure in «scadute», mai in tutte e due', () => {
    for (const scadeIl of [null, '2027-06-08', '2027-06-09', '2027-06-10', '2027-06-11', '2027-07-01']) {
      const r = riga('PROPOSTA', scadeIl);
      expect(inCoda(r, 'aspettano', OGGI) !== inCoda(r, 'scadute', OGGI)).toBe(true);
    }
  });

  it('il confronto è tra giorni di calendario anche a cavallo di mese e anno', () => {
    expect(inCoda(riga('PROPOSTA', '2027-12-31'), 'aspettano', '2027-12-31')).toBe(true);
    expect(inCoda(riga('PROPOSTA', '2027-12-31'), 'scadute', '2028-01-01')).toBe(true);
    expect(inCoda(riga('PROPOSTA', '2028-02-29'), 'aspettano', '2028-02-29')).toBe(true);
    expect(inCoda(riga('PROPOSTA', '2028-02-29'), 'scadute', '2028-03-01')).toBe(true);
  });
});

describe('contaCode', () => {
  const OGGI = '2027-06-10';

  it('con nessuna riga: tutto a zero, nessuna scadenza', () => {
    expect(contaCode([], OGGI)).toEqual({
      tutte: 0, daInviare: 0, daChiamare: 0, aspettano: 0, scadute: 0, confermate: 0,
      iscritte: 0, senzaTurno: 0, prossimaScadenza: null, allaProssima: 0,
    });
  });

  it('conta ogni coda come inCoda e i conteggi propri', () => {
    const righe: RigaCoda[] = [
      riga('DA_PROPORRE', null, true, 'A', 'a'),
      riga('DA_PROPORRE', null, false, 'B', 'b'),
      riga('DA_PROPORRE', null, false, 'C', 'c'),
      riga('PROPOSTA', '2027-06-14', true, 'D', 'd'),
      riga('PROPOSTA', '2027-06-12', true, 'E', 'e'),
      riga('PROPOSTA', '2027-06-12', true, 'F', 'f'),
      riga('PROPOSTA', '2027-06-08', true, 'G', 'g'),
      riga('SCADUTA', '2027-06-05', true, 'H', 'h'),
      riga('ACCETTATA', null, true, 'I', 'i'),
      riga('ACCETTATA', null, true, 'J', 'j'),
      riga('ISCRITTA', null, true, 'K', 'k'),
      riga('RINUNCIATA', null, true, 'L', 'l'),
      riga('ANNULLATA', null, true, 'M', 'm'),
    ];
    const c = contaCode(righe, OGGI);
    expect(c.tutte).toBe(12);
    expect(c.daInviare).toBe(3);
    expect(c.daChiamare).toBe(2);
    expect(c.aspettano).toBe(3);
    expect(c.scadute).toBe(2); // la SCADUTA e la PROPOSTA oltre la data
    expect(c.confermate).toBe(3);
    expect(c.iscritte).toBe(1);
    expect(c.senzaTurno).toBe(2);
    for (const coda of CODE) {
      expect(c[coda]).toBe(righe.filter((r) => inCoda(r, coda, OGGI)).length);
    }
  });

  it('prossimaScadenza è il minimo scadeIl ≥ oggi tra le PROPOSTA e allaProssima quante hanno quella data', () => {
    const c = contaCode([
      riga('PROPOSTA', '2027-06-14'),
      riga('PROPOSTA', '2027-06-12'),
      riga('PROPOSTA', '2027-06-12'),
      riga('PROPOSTA', '2027-06-09'), // già scaduta: non conta
    ], OGGI);
    expect(c.prossimaScadenza).toBe('2027-06-12');
    expect(c.allaProssima).toBe(2);
  });

  it('una scadenza che cade oggi è ancora la prossima', () => {
    const c = contaCode([riga('PROPOSTA', '2027-06-10'), riga('PROPOSTA', '2027-06-11')], OGGI);
    expect(c.prossimaScadenza).toBe('2027-06-10');
    expect(c.allaProssima).toBe(1);
  });

  it('solo le PROPOSTA contano per la prossima scadenza, non le altre righe con una data', () => {
    const c = contaCode([riga('SCADUTA', '2027-06-20'), riga('ACCETTATA', '2027-06-11'), riga('DA_PROPORRE', '2027-06-12')], OGGI);
    expect(c.prossimaScadenza).toBeNull();
    expect(c.allaProssima).toBe(0);
  });

  it('proposte senza data: contano tra chi aspetta ma non danno una prossima scadenza', () => {
    const c = contaCode([riga('PROPOSTA', null), riga('PROPOSTA', null)], OGGI);
    expect(c.aspettano).toBe(2);
    expect(c.prossimaScadenza).toBeNull();
    expect(c.allaProssima).toBe(0);
  });

  it('proposte senza data e con data: la prossima viene solo da quelle con la data', () => {
    const c = contaCode([riga('PROPOSTA', null), riga('PROPOSTA', '2027-06-15'), riga('PROPOSTA', null)], OGGI);
    expect(c.aspettano).toBe(3);
    expect(c.prossimaScadenza).toBe('2027-06-15');
    expect(c.allaProssima).toBe(1);
  });

  it('con tutte le proposte già scadute non c\'è una prossima scadenza', () => {
    const c = contaCode([riga('PROPOSTA', '2027-06-01'), riga('PROPOSTA', '2027-06-09')], OGGI);
    expect(c.scadute).toBe(2);
    expect(c.prossimaScadenza).toBeNull();
    expect(c.allaProssima).toBe(0);
  });

  it('a cavallo dell\'anno sceglie la data più vicina, non la più piccola come testo', () => {
    const c = contaCode([riga('PROPOSTA', '2028-01-03'), riga('PROPOSTA', '2027-12-31')], '2027-12-30');
    expect(c.prossimaScadenza).toBe('2027-12-31');
    expect(c.allaProssima).toBe(1);
  });

  it('non cambia l\'array ricevuto', () => {
    const righe = Object.freeze([riga('PROPOSTA', '2027-06-12'), riga('ACCETTATA')].map((r) => Object.freeze(r))) as RigaCoda[];
    expect(() => contaCode(righe, OGGI)).not.toThrow();
  });
});

describe('gruppiPerScadenza', () => {
  type R = RigaCoda & { id: string };
  function r(id: string, scadeIl: string | null, cognome = 'Rossi', nome = 'Anna'): R {
    return { id, stato: scadeIl === null ? 'DA_PROPORRE' : 'PROPOSTA', scadeIl, conEmail: true, cognome, nome };
  }
  const ids = (g: { righe: R[] }) => g.righe.map((x) => x.id);

  it('senza righe non ci sono gruppi', () => {
    expect(gruppiPerScadenza([], '2027-06-10')).toEqual([]);
  });

  it('mette i gruppi nell\'ordine oltre, prossima, avanti, senza, con i titoli esatti', () => {
    const gruppi = gruppiPerScadenza([
      r('senza', null),
      r('avanti', '2027-06-20'),
      r('prossima', '2027-06-14'),
      r('oltre', '2027-06-09'),
    ], '2027-06-10');
    expect(gruppi.map((g) => g.chiave)).toEqual(['oltre', 'prossima', 'avanti', 'senza']);
    expect(gruppi.map((g) => g.titolo)).toEqual([
      'Oltre la scadenza', 'Scadono lunedì 14 giugno', 'Scadono più avanti', 'Senza scadenza',
    ]);
    expect(gruppi.map((g) => ids(g))).toEqual([['oltre'], ['prossima'], ['avanti'], ['senza']]);
  });

  it('i gruppi vuoti non ci sono', () => {
    expect(gruppiPerScadenza([r('a', '2027-06-14')], '2027-06-10').map((g) => g.chiave)).toEqual(['prossima']);
    expect(gruppiPerScadenza([r('a', null)], '2027-06-10').map((g) => g.chiave)).toEqual(['senza']);
    expect(gruppiPerScadenza([r('a', '2027-06-01')], '2027-06-10').map((g) => g.chiave)).toEqual(['oltre']);
    expect(gruppiPerScadenza([r('a', '2027-06-14'), r('b', null)], '2027-06-10').map((g) => g.chiave)).toEqual(['prossima', 'senza']);
    expect(gruppiPerScadenza([r('a', '2027-06-01'), r('b', '2027-06-30')], '2027-06-10').map((g) => g.chiave)).toEqual(['oltre', 'prossima']);
  });

  describe('titolo del gruppo «prossima»', () => {
    it('«Scadono oggi» se la prima scadenza è oggi', () => {
      const [g] = gruppiPerScadenza([r('a', '2027-06-10')], '2027-06-10');
      expect(g.chiave).toBe('prossima');
      expect(g.titolo).toBe('Scadono oggi');
    });

    it('«Scadono domani» se la prima scadenza è domani', () => {
      const [g] = gruppiPerScadenza([r('a', '2027-06-11'), r('b', '2027-06-11')], '2027-06-10');
      expect(g.titolo).toBe('Scadono domani');
      expect(ids(g)).toEqual(['a', 'b']);
    });

    it('altrimenti giorno della settimana, giorno e mese per esteso, tutto minuscolo', () => {
      const [g] = gruppiPerScadenza([r('a', '2027-06-14')], '2027-06-10');
      expect(g.titolo).toBe('Scadono lunedì 14 giugno');
    });

    it.each([
      ['2027-06-01', '2027-05-30', 'Scadono martedì 1 giugno'], // niente zero davanti al giorno
      ['2027-06-05', '2027-06-01', 'Scadono sabato 5 giugno'],
      ['2027-06-13', '2027-06-10', 'Scadono domenica 13 giugno'],
      ['2027-12-31', '2027-12-20', 'Scadono venerdì 31 dicembre'],
      ['2028-02-29', '2028-02-20', 'Scadono martedì 29 febbraio'],
      ['2027-03-03', '2027-02-26', 'Scadono mercoledì 3 marzo'],
      ['2027-07-08', '2027-07-01', 'Scadono giovedì 8 luglio'],
    ])('scadeIl %s visto dal %s: «%s»', (scadeIl, oggi, titolo) => {
      const [g] = gruppiPerScadenza([r('a', scadeIl)], oggi);
      expect(g.chiave).toBe('prossima');
      expect(g.titolo).toBe(titolo);
    });

    it('la prossima è il minimo scadeIl ≥ oggi delle righe ricevute, non una data fissa', () => {
      const gruppi = gruppiPerScadenza([r('a', '2027-06-20'), r('b', '2027-06-25')], '2027-06-10');
      expect(gruppi.map((g) => g.chiave)).toEqual(['prossima', 'avanti']);
      expect(gruppi[0].titolo).toBe('Scadono domenica 20 giugno');
      expect(ids(gruppi[0])).toEqual(['a']);
      expect(ids(gruppi[1])).toEqual(['b']);
    });

    it('le scadute non fanno la prossima anche se hanno una data più vicina a oggi', () => {
      const gruppi = gruppiPerScadenza([r('ieri', '2027-06-09'), r('dopo', '2027-06-17')], '2027-06-10');
      expect(gruppi.map((g) => g.chiave)).toEqual(['oltre', 'prossima']);
      expect(gruppi[1].titolo).toBe('Scadono giovedì 17 giugno');
    });
  });

  it('«avanti» raccoglie tutte le date dopo la prossima, in ordine di data', () => {
    const gruppi = gruppiPerScadenza([
      r('c', '2027-06-30'), r('a', '2027-06-14'), r('d', '2027-07-02'), r('b', '2027-06-20'),
    ], '2027-06-10');
    expect(gruppi.map((g) => g.chiave)).toEqual(['prossima', 'avanti']);
    expect(ids(gruppi[0])).toEqual(['a']);
    expect(ids(gruppi[1])).toEqual(['b', 'c', 'd']);
  });

  it('«oltre» comprende solo scadeIl < oggi: oggi è già «prossima»', () => {
    const gruppi = gruppiPerScadenza([r('ieri', '2027-06-09'), r('oggi', '2027-06-10')], '2027-06-10');
    expect(gruppi.map((g) => g.chiave)).toEqual(['oltre', 'prossima']);
    expect(ids(gruppi[0])).toEqual(['ieri']);
    expect(ids(gruppi[1])).toEqual(['oggi']);
  });

  it('con sole righe oltre la scadenza o senza scadenza non c\'è né «prossima» né «avanti»', () => {
    const gruppi = gruppiPerScadenza([r('a', '2027-06-01'), r('b', null), r('c', '2027-06-09')], '2027-06-10');
    expect(gruppi.map((g) => g.chiave)).toEqual(['oltre', 'senza']);
  });

  describe('ordine dentro ogni gruppo: scadeIl crescente, poi cognome e nome (localeCompare it)', () => {
    it('per data e poi per cognome', () => {
      const gruppi = gruppiPerScadenza([
        r('z', '2027-06-30', 'Bianchi'),
        r('y', '2027-06-20', 'Verdi'),
        r('x', '2027-06-20', 'Bianchi'),
        r('w', '2027-06-25', 'Alfieri'),
      ], '2027-06-10');
      expect(ids(gruppi[0])).toEqual(['x', 'y']);
      expect(ids(gruppi[1])).toEqual(['w', 'z']);
    });

    it('a pari cognome, per nome', () => {
      const [g] = gruppiPerScadenza([
        r('3', '2027-06-14', 'Neri', 'Marco'),
        r('1', '2027-06-14', 'Neri', 'Anna'),
        r('2', '2027-06-14', 'Neri', 'Luca'),
      ], '2027-06-10');
      expect(ids(g)).toEqual(['1', '2', '3']);
    });

    it('i cognomi con gli accenti stanno al loro posto alfabetico, non in fondo', () => {
      const [g] = gruppiPerScadenza([
        r('zanella', '2027-06-14', 'Zanella'),
        r('evola', '2027-06-14', 'Èvola'),
        r('eco', '2027-06-14', 'Eco'),
        r('esposito', '2027-06-14', 'Esposito'),
      ], '2027-06-10');
      expect(ids(g)).toEqual(['eco', 'esposito', 'evola', 'zanella']);
    });

    it('i nomi con gli accenti stanno al loro posto alfabetico', () => {
      const [g] = gruppiPerScadenza([
        r('alvaro', '2027-06-14', 'Neri', 'Álvaro'),
        r('alberto', '2027-06-14', 'Neri', 'Alberto'),
        r('agata', '2027-06-14', 'Neri', 'Ágata'),
        r('agnese', '2027-06-14', 'Neri', 'Agnese'),
      ], '2027-06-10');
      expect(ids(g)).toEqual(['agata', 'agnese', 'alberto', 'alvaro']);
    });

    it('maiuscole e minuscole non cambiano l\'ordine alfabetico', () => {
      const [g] = gruppiPerScadenza([
        r('b', '2027-06-14', 'de Luca'),
        r('a', '2027-06-14', 'Dall\'Agnol'),
        r('c', '2027-06-14', 'Esposito'),
      ], '2027-06-10');
      expect(ids(g)).toEqual(['a', 'b', 'c']);
    });

    it('anche in «oltre» e «senza» (senza data: solo cognome e nome)', () => {
      const gruppi = gruppiPerScadenza([
        r('o2', '2027-06-09', 'Rossi'),
        r('o1', '2027-06-01', 'Verdi'),
        r('s2', null, 'Verdi', 'Anna'),
        r('s1', null, 'Bianchi', 'Zeno'),
        r('s3', null, 'Verdi', 'Carla'),
      ], '2027-06-10');
      expect(gruppi.map((g) => g.chiave)).toEqual(['oltre', 'senza']);
      expect(ids(gruppi[0])).toEqual(['o1', 'o2']);
      expect(ids(gruppi[1])).toEqual(['s1', 's2', 's3']);
    });
  });

  it('conserva i campi in più delle righe (è generica sul tipo di riga)', () => {
    const ricevute = [r('a', '2027-06-14')];
    const [g] = gruppiPerScadenza(ricevute, '2027-06-10');
    expect(g.righe[0].id).toBe('a');
    expect(g.righe[0]).toEqual(ricevute[0]);
  });

  it('non cambia l\'array ricevuto né le sue righe', () => {
    const righe = [
      r('c', '2027-06-30', 'Verdi'), r('a', '2027-06-09', 'Rossi'), r('d', null, 'Neri'), r('b', '2027-06-14', 'Bianchi'),
    ];
    const copia = JSON.parse(JSON.stringify(righe));
    gruppiPerScadenza(righe, '2027-06-10');
    expect(righe).toEqual(copia);
    // anche se l'array e le righe sono congelati non si deve rompere niente
    const congelate = Object.freeze(righe.map((x) => Object.freeze({ ...x })));
    expect(() => gruppiPerScadenza(congelate as unknown as R[], '2027-06-10')).not.toThrow();
  });

  it('ogni riga finisce in un solo gruppo', () => {
    const righe = [
      r('1', '2027-06-01'), r('2', '2027-06-10'), r('3', '2027-06-10'), r('4', '2027-06-11'),
      r('5', '2027-07-11'), r('6', null), r('7', null),
    ];
    const gruppi = gruppiPerScadenza(righe, '2027-06-10');
    const tutte = gruppi.flatMap((g) => ids(g)).sort();
    expect(tutte).toEqual(['1', '2', '3', '4', '5', '6', '7']);
  });

  it('a cavallo dell\'anno la «prossima» è quella di gennaio se dicembre è già passato', () => {
    const gruppi = gruppiPerScadenza([r('dic', '2027-12-30'), r('gen', '2028-01-03')], '2028-01-01');
    expect(gruppi.map((g) => g.chiave)).toEqual(['oltre', 'prossima']);
    expect(gruppi[1].titolo).toBe('Scadono lunedì 3 gennaio');
  });
});

describe('faseInCorso', () => {
  // Le 6 fasi: 1 Prepara, 2 Riconferme, 3 Richieste nuove, 4 Assegnazione, 5 Scorrimento, 6 Chiusura.
  const campagna = (
    stato: StatoCampagna,
    extra: { dal?: string; raccoltaDal?: string | null; chiusuraPrecedenze?: string | null } = {},
  ) => ({ stato, dal: '2027-09-01', raccoltaDal: null, chiusuraPrecedenze: null, ...extra });

  it('CHIUSA è sempre la fase 6, anche prima dell\'inizio del periodo', () => {
    expect(faseInCorso(campagna('CHIUSA'), '2027-06-01')).toBe(6);
    expect(faseInCorso(campagna('CHIUSA'), '2027-09-01')).toBe(6);
    expect(faseInCorso(campagna('CHIUSA', { raccoltaDal: '2027-06-01', chiusuraPrecedenze: '2027-07-01' }), '2027-06-15')).toBe(6);
  });

  it('BOZZA è sempre la fase 1, anche a periodo iniziato', () => {
    expect(faseInCorso(campagna('BOZZA'), '2027-06-01')).toBe(1);
    expect(faseInCorso(campagna('BOZZA'), '2027-09-01')).toBe(1);
    expect(faseInCorso(campagna('BOZZA'), '2028-01-01')).toBe(1);
    expect(faseInCorso(campagna('BOZZA', { raccoltaDal: '2027-06-01', chiusuraPrecedenze: '2027-07-01' }), '2027-08-01')).toBe(1);
  });

  describe('APERTA', () => {
    it('senza date: fase 2 (riconferme) fino al giorno prima del periodo, poi 6', () => {
      expect(faseInCorso(campagna('APERTA'), '2027-06-01')).toBe(2);
      expect(faseInCorso(campagna('APERTA'), '2027-08-31')).toBe(2);
    });

    it('oggi = dal è già la fase 6', () => {
      expect(faseInCorso(campagna('APERTA'), '2027-09-01')).toBe(6);
    });

    it('dopo l\'inizio del periodo resta la fase 6', () => {
      expect(faseInCorso(campagna('APERTA'), '2027-09-02')).toBe(6);
      expect(faseInCorso(campagna('APERTA'), '2028-03-01')).toBe(6);
    });

    it('a periodo iniziato vince su raccolta e chiusura delle precedenze', () => {
      const c = campagna('APERTA', { raccoltaDal: '2027-06-01', chiusuraPrecedenze: '2027-07-01' });
      expect(faseInCorso(c, '2027-09-01')).toBe(6);
      expect(faseInCorso(c, '2027-10-01')).toBe(6);
    });

    it('oggi = giorno prima del periodo non è ancora la fase 6', () => {
      expect(faseInCorso(campagna('APERTA', { dal: '2027-09-01' }), '2027-08-31')).toBe(2);
      expect(faseInCorso(campagna('APERTA', { dal: '2027-09-01', raccoltaDal: '2027-06-01' }), '2027-08-31')).toBe(3);
      expect(faseInCorso(campagna('APERTA', { dal: '2027-09-01', chiusuraPrecedenze: '2027-07-01' }), '2027-08-31')).toBe(4);
    });

    it('a cavallo dell\'anno il periodo che inizia il 1 gennaio', () => {
      expect(faseInCorso(campagna('APERTA', { dal: '2028-01-01' }), '2027-12-31')).toBe(2);
      expect(faseInCorso(campagna('APERTA', { dal: '2028-01-01' }), '2028-01-01')).toBe(6);
    });

    describe('raccolta delle richieste nuove (raccoltaDal)', () => {
      const c = campagna('APERTA', { raccoltaDal: '2027-06-15' });

      it('il giorno prima della raccolta è ancora la fase 2', () => {
        expect(faseInCorso(c, '2027-06-14')).toBe(2);
      });

      it('oggi = raccoltaDal è la fase 3', () => {
        expect(faseInCorso(c, '2027-06-15')).toBe(3);
      });

      it('dopo raccoltaDal e prima del periodo resta la fase 3', () => {
        expect(faseInCorso(c, '2027-06-16')).toBe(3);
        expect(faseInCorso(c, '2027-08-31')).toBe(3);
      });
    });

    describe('chiusura delle precedenze (chiusuraPrecedenze)', () => {
      const c = campagna('APERTA', { chiusuraPrecedenze: '2027-07-15' });

      it('fino al giorno della chiusura incluso non è ancora la fase 4', () => {
        expect(faseInCorso(c, '2027-07-14')).toBe(2);
        expect(faseInCorso(c, '2027-07-15')).toBe(2);
      });

      it('il giorno dopo la chiusura è la fase 4', () => {
        expect(faseInCorso(c, '2027-07-16')).toBe(4);
        expect(faseInCorso(c, '2027-08-31')).toBe(4);
      });
    });

    describe('tutte e due le date', () => {
      const c = campagna('APERTA', { raccoltaDal: '2027-06-15', chiusuraPrecedenze: '2027-07-15' });

      it('prima della raccolta: 2', () => {
        expect(faseInCorso(c, '2027-06-14')).toBe(2);
      });

      it('dalla raccolta alla chiusura delle precedenze inclusa: 3', () => {
        expect(faseInCorso(c, '2027-06-15')).toBe(3);
        expect(faseInCorso(c, '2027-07-01')).toBe(3);
        expect(faseInCorso(c, '2027-07-15')).toBe(3);
      });

      it('dopo la chiusura delle precedenze e prima del periodo: 4', () => {
        expect(faseInCorso(c, '2027-07-16')).toBe(4);
        expect(faseInCorso(c, '2027-08-31')).toBe(4);
      });

      it('dal primo giorno del periodo: 6', () => {
        expect(faseInCorso(c, '2027-09-01')).toBe(6);
      });
    });

    it('la chiusura delle precedenze vince sulla raccolta quando sono già passate tutte e due', () => {
      const c = campagna('APERTA', { raccoltaDal: '2027-06-01', chiusuraPrecedenze: '2027-06-10' });
      expect(faseInCorso(c, '2027-06-11')).toBe(4);
    });

    it('chiusura delle precedenze e raccolta lo stesso giorno: quel giorno è 3, il dopo è 4', () => {
      const c = campagna('APERTA', { raccoltaDal: '2027-06-10', chiusuraPrecedenze: '2027-06-10' });
      expect(faseInCorso(c, '2027-06-09')).toBe(2);
      expect(faseInCorso(c, '2027-06-10')).toBe(3);
      expect(faseInCorso(c, '2027-06-11')).toBe(4);
    });
  });

  it('la fase 5 (scorrimento) non è mai «in corso» in questa fase del progetto', () => {
    const stati: StatoCampagna[] = ['BOZZA', 'APERTA', 'CHIUSA'];
    const date = ['2027-05-01', '2027-06-14', '2027-06-15', '2027-07-15', '2027-07-16', '2027-08-31', '2027-09-01', '2027-12-01'];
    for (const stato of stati) {
      for (const oggi of date) {
        for (const raccoltaDal of [null, '2027-06-15']) {
          for (const chiusuraPrecedenze of [null, '2027-07-15']) {
            const fase = faseInCorso({ stato, dal: '2027-09-01', raccoltaDal, chiusuraPrecedenze }, oggi);
            expect([1, 2, 3, 4, 6]).toContain(fase);
          }
        }
      }
    }
  });
});

describe('testoPosti', () => {
  it('senza limite di posti', () => {
    expect(testoPosti({ posti: null, liberi: null })).toBe('senza limite');
  });

  it('senza limite anche se i liberi fossero indicati', () => {
    expect(testoPosti({ posti: null, liberi: 5 })).toBe('senza limite');
  });

  it('più di un posto libero: «ha N posti»', () => {
    expect(testoPosti({ posti: 10, liberi: 2 })).toBe('ha 2 posti');
    expect(testoPosti({ posti: 10, liberi: 10 })).toBe('ha 10 posti');
    expect(testoPosti({ posti: 4, liberi: 3 })).toBe('ha 3 posti');
  });

  it('un solo posto libero: «ha 1 posto» (singolare)', () => {
    expect(testoPosti({ posti: 8, liberi: 1 })).toBe('ha 1 posto');
    expect(testoPosti({ posti: 1, liberi: 1 })).toBe('ha 1 posto');
  });

  it('nessun posto libero: «è pieno»', () => {
    expect(testoPosti({ posti: 8, liberi: 0 })).toBe('è pieno');
    expect(testoPosti({ posti: 1, liberi: 0 })).toBe('è pieno');
  });

  it('oltre i posti: «è pieno · N oltre i posti» con N positivo', () => {
    expect(testoPosti({ posti: 8, liberi: -2 })).toBe('è pieno · 2 oltre i posti');
    expect(testoPosti({ posti: 8, liberi: -1 })).toBe('è pieno · 1 oltre i posti');
    expect(testoPosti({ posti: 8, liberi: -10 })).toBe('è pieno · 10 oltre i posti');
  });
});
