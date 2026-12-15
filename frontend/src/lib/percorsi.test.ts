import { describe, expect, it } from 'vitest';
import {
  aggiungiRamo, applica, attaccaInCoda, costruisciPercorsi, corsiDelPercorso, creaGiro, inserisci, nuovoPercorso, riassuntoMappa, riordina, rimuovi,
  sciogli, assegnaChiavi, successiviPossibili, testoInGiro, type CorsoPercorso, type Percorso,
} from './percorsi';

/** Dati inventati: una scuola di nuoto «Pesci» di 5 corsi con una confluenza, un percorso «Adulti» di 3, due corsi soli, uno spento. */
const c = (id: string, nome: string, successivo: string | null = null, extra: Partial<CorsoPercorso> = {}): CorsoPercorso =>
  ({ id, impiantoId: 'i1', nome, attivo: true, colore: null, livelloSuccessivoId: successivo, ...extra });

const CORSI: CorsoPercorso[] = [
  c('p1', 'Pesci 1', 'p2'),
  c('p2', 'Pesci 2', 'p3'),
  c('p3', 'Pesci 3', 'p4'),
  c('p4', 'Pesci 4', 'p5'),
  c('p5', 'Pesci 5'),
  c('ac', 'Tuffo 3-5', 'p3'), // confluenza in «Pesci 3»
  c('a1', 'Adulti · base', 'a2'),
  c('a2', 'Adulti · medio', 'a3'),
  c('a3', 'Adulti · alto'),
  c('s1', 'Solo uno'),
  c('s2', 'Solo due'),
  c('sp', 'Ex corso', null, { attivo: false }),
  c('altro', 'Altro impianto', null, { impiantoId: 'i2' }),
];
const costruisci = (corsi = CORSI) => costruisciPercorsi(corsi, 'i1');
const percorso = (corsi: CorsoPercorso[], id: string): Percorso => costruisci(corsi).percorsi.find((p) => p.id === id)!;
const succ = (corsi: CorsoPercorso[]) => Object.fromEntries(corsi.map((x) => [x.id, x.livelloSuccessivoId]));

describe('costruisciPercorsi', () => {
  it('trova i percorsi, il binario, i rami e i corsi senza percorso', () => {
    const r = costruisci();
    expect(r.percorsi.map((p) => p.id)).toEqual(['a3', 'p5']);
    const pesci = r.percorsi[1];
    expect(pesci.binario).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(pesci.rami).toEqual([{ arrivaIn: 'p3', corsi: ['ac'] }]);
    expect(pesci.totale).toBe(6);
    expect(pesci.titolo).toBe('Pesci 1 → Pesci 5');
    expect(r.senzaPercorso).toEqual(['s2', 's1', 'sp']); // gli attivi prima, lo spento in fondo
    expect(r.inGiro).toEqual([]);
  });

  it('il titolo breve è la parte prima di « · » se primo e ultimo la hanno uguale', () => {
    const [adulti, pesci] = costruisci().percorsi;
    expect(adulti.titolo).toBe('Adulti · base → Adulti · alto');
    expect(adulti.titoloBreve).toBe('Adulti');
    expect(pesci.titoloBreve).toBe(pesci.titolo);
    const diverse = costruisciPercorsi([c('a', 'Adulti · base', 'b'), c('b', 'Master · avanzato')], 'i1').percorsi[0];
    expect(diverse.titoloBreve).toBe(diverse.titolo);
  });

  it('un corso spento dentro un percorso ci resta; un successivo fuori impianto o inesistente vale come nessuno', () => {
    const corsi = [...CORSI, c('x', 'Esterno', 'altro'), c('m', 'Mancante', 'non-esiste')];
    const r = costruisci(corsi);
    expect(r.senzaPercorso).toEqual(expect.arrayContaining(['x', 'm']));
    expect(r.percorsi.flatMap(corsiDelPercorso)).not.toContain('altro');
    const conSpento = costruisciPercorsi([c('a', 'A', 'b'), c('b', 'B', 'c', { attivo: false }), c('c', 'C')], 'i1');
    expect(conSpento.percorsi[0].binario).toEqual(['a', 'b', 'c']);
    expect(conSpento.senzaPercorso).toEqual([]);
  });

  it('il binario sceglie il predecessore con più corsi a monte (confluenze incluse); a parità, nome poi id', () => {
    const corsi = [c('a', 'A', 'z'), c('b', 'B', 'z'), c('b0', 'B0', 'b'), c('z', 'Z')];
    const p = costruisciPercorsi(corsi, 'i1').percorsi[0];
    expect(p.binario).toEqual(['b0', 'b', 'z']);
    expect(p.rami).toEqual([{ arrivaIn: 'z', corsi: ['a'] }]);
    // a ha 3 corsi a monte (confluenza), b ne ha 2 (linea): vince a anche con nome peggiore
    const confl = [c('a1', 'A1', 'a'), c('a2', 'A2', 'a'), c('a', 'Zeta', 'z'), c('b0', 'B0', 'b'), c('b', 'Beta', 'z'), c('z', 'Fine')];
    expect(costruisciPercorsi(confl, 'i1').percorsi[0].binario.slice(-2)).toEqual(['a', 'z']);
    // parità di corsi: decide il nome, poi l'id
    const pari = costruisciPercorsi([c('z-id', 'Alfa', 'z'), c('a-id', 'Beta', 'z'), c('z', 'Z')], 'i1').percorsi[0];
    expect(pari.binario).toEqual(['z-id', 'z']);
    const pariNome = costruisciPercorsi([c('id-2', 'Pari', 'z'), c('id-1', 'Pari', 'z'), c('z', 'Z')], 'i1').percorsi[0];
    expect(pariNome.binario).toEqual(['id-1', 'z']);
  });

  it('un ramo lungo porta la sua linea, e i rami dei rami seguono subito il ramo da cui partono', () => {
    const corsi = [
      c('m1', 'M1', 'm2'), c('m2', 'M2', 'm3'), c('m3', 'M3', 'm4'), c('m4', 'M4', 'm5'), c('m5', 'M5', 'm6'), c('m6', 'M6'),
      c('t', 'T', 'm3'), c('x', 'X', 'm6'), c('xb', 'XB', 'x'), c('xa', 'XA', 'xb'), c('xc', 'XC', 'x'),
    ];
    const p = costruisciPercorsi(corsi, 'i1').percorsi[0];
    expect(p.binario).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6']);
    expect(p.rami).toEqual([
      { arrivaIn: 'm3', corsi: ['t'] },
      { arrivaIn: 'm6', corsi: ['xa', 'xb', 'x'] },
      { arrivaIn: 'x', corsi: ['xc'] },
    ]);
    expect(p.totale).toBe(11);
  });

  it('rami nella stessa fermata: per nome del corso che entra', () => {
    const corsi = [c('z', 'Z'), c('k', 'K', 'z'), c('b', 'B', 'z'), c('a', 'A', 'z'), c('a0', 'A0', 'a')];
    const p = costruisciPercorsi(corsi, 'i1').percorsi[0];
    expect(p.binario).toEqual(['a0', 'a', 'z']);
    expect(p.rami).toEqual([{ arrivaIn: 'z', corsi: ['b'] }, { arrivaIn: 'z', corsi: ['k'] }]);
  });

  it('i corsi in giro (dati vecchi) stanno a parte per nome, con chi ci arriva; senzaPercorso ordina all\'italiana poi id', () => {
    const corsi = [c('g1', 'Beta', 'g2'), c('g2', 'Alfa', 'g1'), c('g0', 'Gamma', 'g1'), c('v1', 'Zeta'), c('v2', 'Àlfa'), c('v4', 'Pari'), c('v3', 'Pari')];
    const r = costruisciPercorsi(corsi, 'i1');
    expect(r.inGiro).toEqual(['g2', 'g1', 'g0']);
    expect(r.percorsi).toEqual([]);
    expect(r.senzaPercorso).toEqual(['v2', 'v3', 'v4', 'v1']);
  });

  it('un corso che punta a se stesso è in giro', () => {
    expect(costruisciPercorsi([c('a', 'A', 'a')], 'i1').inGiro).toEqual(['a']);
  });

  it('senza corsi non c\'è niente', () => {
    expect(costruisciPercorsi([], 'i1')).toEqual({ percorsi: [], senzaPercorso: [], inGiro: [] });
  });
});

describe('creaGiro e successiviPossibili', () => {
  it('creaGiro: vero se dal successivo si torna al corso, o se sono lo stesso; confluenze senza giro sono false', () => {
    expect(creaGiro(CORSI, 'p1', 'p5')).toBe(false);
    expect(creaGiro(CORSI, 'p5', 'p1')).toBe(true);
    expect(creaGiro(CORSI, 'p3', 'p3')).toBe(true);
    expect(creaGiro(CORSI, 'ac', 'p5')).toBe(false);
    expect(creaGiro(CORSI, 'ac', 'p2')).toBe(false);
    expect(creaGiro(CORSI, 'p4', 'ac')).toBe(true);
  });

  it('creaGiro non si pianta su un giro che c\'era già', () => {
    const corsi = [c('a', 'A', 'b'), c('b', 'B', 'a'), c('z', 'Z')];
    expect(creaGiro(corsi, 'z', 'a')).toBe(false);
  });

  it('successiviPossibili: stesso impianto, non il corso, niente giri, spenti no (tranne l\'attuale), per nome', () => {
    const r = successiviPossibili(CORSI, 'i1', 'p3', 'p4').map((x) => x.id);
    expect(r).not.toContain('p3');
    expect(r).not.toContain('p1'); // p1 → p2 → p3: p3 → p1 girerebbe
    expect(r).not.toContain('p2');
    expect(r).not.toContain('ac'); // ac → p3
    expect(r).not.toContain('altro');
    expect(r).not.toContain('sp');
    expect(r).toContain('p4');
    expect(r).toContain('s1');
    const nomi = successiviPossibili(CORSI, 'i1', 'p3', null).map((x) => x.nome);
    expect(nomi).toEqual([...nomi].sort((a, b) => a.localeCompare(b, 'it')));
  });

  it('uno spento che è già il successivo resta nella tendina; un corso nuovo (null) vede tutti gli attivi', () => {
    const corsi = [c('a', 'A', 'sp'), c('sp', 'Spento', null, { attivo: false }), c('b', 'B')];
    expect(successiviPossibili(corsi, 'i1', 'a', 'sp').map((x) => x.id)).toEqual(['b', 'sp']);
    expect(successiviPossibili(corsi, 'i1', null, null).map((x) => x.id)).toEqual(['a', 'b']);
  });
});

describe('le mosse', () => {
  const pesci = percorso(CORSI, 'p5');

  it('riordina: ognuno punta al seguente, solo le coppie che cambiano; i rami restano', () => {
    const r = riordina(CORSI, pesci, ['p1', 'p3', 'p2', 'p4', 'p5']);
    expect(r).toHaveLength(3);
    const dopo = applica(CORSI, r);
    expect(succ(dopo)).toMatchObject({ p1: 'p3', p3: 'p2', p2: 'p4', p4: 'p5', p5: null, ac: 'p3' });
    const nuovo = costruisci(dopo).percorsi.find((p) => p.id === 'p5')!;
    expect(nuovo.binario).toEqual(['p1', 'p3', 'p2', 'p4', 'p5']);
    expect(nuovo.rami).toEqual([{ arrivaIn: 'p3', corsi: ['ac'] }]);
  });

  it('riordina: lo stesso ordine o un ordine che non è una permutazione non cambiano niente; scambiare due vicini cambia al più 3 coppie', () => {
    expect(riordina(CORSI, pesci, pesci.binario)).toEqual([]);
    expect(riordina(CORSI, pesci, [])).toEqual([]);
    expect(riordina(CORSI, pesci, ['p1', 'p2'])).toEqual([]);
    expect(riordina(CORSI, pesci, ['p1', 'p1', 'p3', 'p4', 'p5'])).toEqual([]);
    expect(riordina(CORSI, pesci, ['p1', 'p2', 'p3', 'p4', 's1'])).toEqual([]);
    for (let i = 0; i < pesci.binario.length - 1; i++) {
      const nuovo = [...pesci.binario];
      [nuovo[i], nuovo[i + 1]] = [nuovo[i + 1], nuovo[i]];
      expect(riordina(CORSI, pesci, nuovo).length).toBeLessThanOrEqual(3);
    }
  });

  it('riordina: spostare in testa l\'ultimo cambia il collegamento di chi lo precedeva', () => {
    const r = riordina(CORSI, pesci, ['p5', 'p1', 'p2', 'p3', 'p4']);
    expect(succ(applica(CORSI, r))).toMatchObject({ p5: 'p1', p4: null });
  });

  it('rimuovi: chi puntava al corso punta al suo successivo, il corso resta senza percorso', () => {
    const dopo = applica(CORSI, rimuovi(CORSI, 'p3'));
    expect(succ(dopo)).toMatchObject({ p2: 'p4', ac: 'p4', p3: null });
    expect(costruisci(dopo).senzaPercorso).toContain('p3');
  });

  it('rimuovi: il primo e l\'ultimo, e un corso già solo non cambia niente', () => {
    expect(rimuovi(CORSI, 'p1')).toEqual([{ corsoId: 'p1', successivoId: null }]);
    expect(applica(CORSI, rimuovi(CORSI, 'p5')).find((x) => x.id === 'p4')!.livelloSuccessivoId).toBeNull();
    expect(rimuovi(CORSI, 's1')).toEqual([]);
    expect(rimuovi(CORSI, 'inesistente')).toEqual([]);
  });

  it('rimuovi in un giro vecchio di due corsi li libera, senza far puntare un corso a se stesso', () => {
    const corsi = [c('a', 'A', 'b'), c('b', 'B', 'a')];
    expect(succ(applica(corsi, rimuovi(corsi, 'a')))).toEqual({ a: null, b: null });
    const tre = [c('a', 'A', 'b'), c('b', 'B', 'c'), c('c', 'C', 'a')];
    expect(costruisciPercorsi(applica(tre, rimuovi(tre, 'a')), 'i1').inGiro).toEqual(['b', 'c']);
  });

  it('rimuovi il corso su cui confluisce un ramo: il ramo passa alla fermata dopo (o a null se era l\'ultimo)', () => {
    const dopo = applica(CORSI, rimuovi(CORSI, 'p3'));
    expect(costruisci(dopo).percorsi.find((p) => p.id === 'p5')!.rami).toEqual([{ arrivaIn: 'p4', corsi: ['ac'] }]);
    const fineConRamo = [c('a', 'A', 'b'), c('b', 'B'), c('x', 'X', 'b')];
    expect(succ(applica(fineConRamo, rimuovi(fineConRamo, 'b')))).toEqual({ a: null, b: null, x: null });
  });

  it('inserisci: all\'inizio, in mezzo e in fondo (i rami restano dov\'erano)', () => {
    expect(inserisci(CORSI, pesci, 's1', 0)).toEqual([{ corsoId: 's1', successivoId: 'p1' }]);
    expect(inserisci(CORSI, pesci, 's1', 5)).toEqual([{ corsoId: 'p5', successivoId: 's1' }]);
    const mezzo = inserisci(CORSI, pesci, 's1', 2);
    expect(mezzo).toHaveLength(2);
    expect(mezzo.map((m) => m.corsoId)).not.toContain('ac');
    expect(succ(applica(CORSI, mezzo))).toMatchObject({ p2: 's1', s1: 'p3' });
  });

  it('inserisci: solo un corso senza percorso, con un posto che esiste, nello stesso impianto', () => {
    expect(inserisci(CORSI, pesci, 'p2', 1)).toEqual([]);
    expect(inserisci(CORSI, pesci, 'a1', 1)).toEqual([]);
    expect(inserisci(CORSI, pesci, 's1', 6)).toEqual([]);
    expect(inserisci(CORSI, pesci, 's1', -1)).toEqual([]);
    expect(inserisci(CORSI, pesci, 's1', 1.5)).toEqual([]);
    expect(inserisci(CORSI, pesci, 'altro', 1)).toEqual([]);
    expect(inserisci(CORSI, pesci, 'inesistente', 1)).toEqual([]);
  });

  it('aggiungiRamo: un corso senza percorso arriva in una fermata (anche su un altro ramo)', () => {
    expect(aggiungiRamo(CORSI, 's1', 'p4')).toEqual([{ corsoId: 's1', successivoId: 'p4' }]);
    expect(aggiungiRamo(CORSI, 's1', 'ac')).toEqual([{ corsoId: 's1', successivoId: 'ac' }]);
    expect(aggiungiRamo(CORSI, 's1', 's2')).toEqual([]); // s2 non è dentro un percorso
    expect(aggiungiRamo(CORSI, 'p1', 'p4')).toEqual([]); // p1 ha già un percorso
    expect(aggiungiRamo(CORSI, 's1', 's1')).toEqual([]);
    expect(aggiungiRamo(CORSI, 's1', 'inesistente')).toEqual([]);
  });

  it('attaccaInCoda: l\'ultimo di un percorso punta al primo dell\'altro; lo stesso percorso no', () => {
    const adulti = percorso(CORSI, 'a3');
    expect(attaccaInCoda(CORSI, pesci, adulti)).toEqual([{ corsoId: 'p5', successivoId: 'a1' }]);
    expect(attaccaInCoda(CORSI, pesci, pesci)).toEqual([]);
    const dopo = applica(CORSI, attaccaInCoda(CORSI, pesci, adulti));
    expect(costruisci(dopo).percorsi).toHaveLength(1);
  });

  it('nuovoPercorso: due corsi distinti senza percorso', () => {
    expect(nuovoPercorso(CORSI, 's1', 's2')).toEqual([{ corsoId: 's1', successivoId: 's2' }]);
    expect(nuovoPercorso(CORSI, 's1', 's1')).toEqual([]);
    expect(nuovoPercorso(CORSI, 's1', 'p1')).toEqual([]);
    expect(nuovoPercorso(CORSI, 's1', 'altro')).toEqual([]);
  });

  it('sciogli: tutti i corsi del percorso (anche i rami) tornano senza percorso', () => {
    const r = sciogli(CORSI, pesci);
    expect(r.map((x) => x.corsoId).sort()).toEqual(['ac', 'p1', 'p2', 'p3', 'p4']); // p5 non aveva successivo
    const dopo = costruisci(applica(CORSI, r));
    expect(dopo.percorsi.map((p) => p.id)).toEqual(['a3']);
    expect(dopo.senzaPercorso).toEqual(expect.arrayContaining(['p1', 'p5', 'ac']));
  });

  it('applica non tocca l\'array ricevuto (nemmeno se congelato) e conserva i campi extra', () => {
    const estesi = Object.freeze(CORSI.map((x) => Object.freeze({ ...x, extra: 42 }))) as (CorsoPercorso & { extra: number })[];
    const dopo = applica(estesi, [{ corsoId: 's1', successivoId: 's2' }]);
    expect(dopo).not.toBe(estesi);
    expect(dopo.find((x) => x.id === 's1')!.livelloSuccessivoId).toBe('s2');
    expect(dopo.find((x) => x.id === 'p1')).toBe(estesi.find((x) => x.id === 'p1'));
    expect(dopo.every((x) => x.extra === 42)).toBe(true);
    expect(applica(estesi, [])).toEqual(estesi);
  });
});

describe('nessuna mossa crea un giro', () => {
  /** Un generatore ripetibile (non c'è Math.random: il test deve dare sempre lo stesso risultato). */
  const generatore = (seme: number) => () => ((seme = (seme * 1664525 + 1013904223) % 4294967296) / 4294967296);

  it('dopo centinaia di mosse a caso `inGiro` resta vuoto e ogni mossa emette solo cambi reali e unici', () => {
    const caso = generatore(7);
    const scegli = <T,>(v: T[]): T => v[Math.floor(caso() * v.length)];
    let corsi = CORSI;
    for (let giro = 0; giro < 400; giro++) {
      const r = costruisci(corsi);
      const mossa = Math.floor(caso() * 7);
      let cambi: ReturnType<typeof rimuovi> = [];
      if (mossa === 0 && r.percorsi.length) {
        const p = scegli(r.percorsi);
        cambi = riordina(corsi, p, [...p.binario].sort(() => caso() - 0.5));
      } else if (mossa === 1) cambi = rimuovi(corsi, scegli(corsi).id);
      else if (mossa === 2 && r.percorsi.length && r.senzaPercorso.length) cambi = inserisci(corsi, scegli(r.percorsi), scegli(r.senzaPercorso), Math.floor(caso() * 8));
      else if (mossa === 3 && r.percorsi.length && r.senzaPercorso.length) cambi = aggiungiRamo(corsi, scegli(r.senzaPercorso), scegli(corsiDelPercorso(scegli(r.percorsi))));
      else if (mossa === 4 && r.percorsi.length > 1) cambi = attaccaInCoda(corsi, scegli(r.percorsi), scegli(r.percorsi));
      else if (mossa === 5 && r.senzaPercorso.length > 1) cambi = nuovoPercorso(corsi, scegli(r.senzaPercorso), scegli(r.senzaPercorso));
      else if (mossa === 6 && r.percorsi.length) cambi = sciogli(corsi, scegli(r.percorsi));
      expect(new Set(cambi.map((m) => m.corsoId)).size).toBe(cambi.length);
      for (const m of cambi) expect(corsi.find((x) => x.id === m.corsoId)?.livelloSuccessivoId).not.toBe(m.successivoId);
      corsi = applica(corsi, cambi);
      expect(costruisci(corsi).inGiro).toEqual([]);
      // ogni corso compare in un posto solo: binario, ramo o senza percorso
      const nuovo = costruisci(corsi);
      const posti = [...nuovo.percorsi.flatMap(corsiDelPercorso), ...nuovo.senzaPercorso];
      expect(new Set(posti).size).toBe(posti.length);
      expect(posti.length).toBe(CORSI.filter((x) => x.impiantoId === 'i1').length);
    }
  });
});

describe('assegnaChiavi', () => {
  it('la chiave resta quando si toglie il corso con l\'id più piccolo, si aggiunge un ramo o cambia l\'ultimo', () => {
    const note = new Map<string, string>();
    const prima = assegnaChiavi(costruisci().percorsi, note);
    const chiavePesci = prima.get('p5')!;
    const dopo = applica(CORSI, rimuovi(CORSI, 'ac'));
    expect(assegnaChiavi(costruisci(dopo).percorsi, note).get('p5')).toBe(chiavePesci);
    const piu = applica(dopo, [{ corsoId: 'p4', successivoId: 's1' }, { corsoId: 's1', successivoId: null }]);
    expect(assegnaChiavi(costruisci(piu).percorsi, note).get('s1')).toBe(chiavePesci);
    const ramo = applica(piu, aggiungiRamo(piu, 's2', 'p3'));
    expect(assegnaChiavi(costruisci(ramo).percorsi, note).get('s1')).toBe(chiavePesci);
  });

  it('due percorsi hanno chiavi diverse', () => {
    const k = assegnaChiavi(costruisci().percorsi, new Map());
    expect(new Set(k.values()).size).toBe(2);
  });
});

describe('testi della pagina', () => {
  it('riassuntoMappa', () => {
    expect(riassuntoMappa(costruisci())).toBe('2 percorsi · 9 corsi collegati · 3 senza percorso');
    expect(riassuntoMappa({ percorsi: [], senzaPercorso: [], inGiro: [] })).toBe('0 percorsi · 0 corsi collegati · 0 senza percorso');
  });

  it('testoInGiro ha due righe con l\'attacco', () => {
    const t = testoInGiro(['Uno', 'Due']).split('\n');
    expect(t).toHaveLength(2);
    expect(t[0]).toMatch(/^Non si possono ordinare:/);
    expect(t[1]).toMatch(/^Cosa fare:/);
    expect(testoInGiro(['Uno'])).toContain('«Uno» gira in tondo');
    expect(testoInGiro(['Uno'])).toContain('cestino');
    expect(testoInGiro(['Uno'], false)).not.toContain('cestino');
  });
});
