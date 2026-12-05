import { describe, expect, it } from 'vitest';
import {
  aggiungiRamo,
  applica,
  attaccaInCoda,
  costruisciPercorsi,
  creaGiro,
  inserisci,
  nuovoPercorso,
  riordina,
  rimuovi,
  sciogli,
  successiviPossibili,
} from './percorsi';
import type { Collegamento, CorsoPercorso, Percorso } from './percorsi';

/**
 * Specifica (ADR 0033 e brief «Percorsi dei corsi»): funzioni pure su elenchi di corsi.
 * Un percorso è l'insieme dei corsi collegati da `livelloSuccessivoId`; il binario è la linea principale, i rami sono
 * le confluenze. Le mosse restituiscono solo le coppie che cambiano davvero; input non valido → [].
 */
const IMP = 'imp-1';
const ALTRO_IMP = 'imp-2';
const ARROW = '→';

function c(id: string, nome: string, succ: string | null = null, extra: Partial<CorsoPercorso> = {}): CorsoPercorso {
  return { id, impiantoId: IMP, nome, attivo: true, colore: null, livelloSuccessivoId: succ, ...extra };
}

/** Catena lineare: ogni corso punta al seguente; nome = id maiuscolo. */
function catena(...ids: string[]): CorsoPercorso[] {
  return ids.map((id, i) => c(id, id.toUpperCase(), i < ids.length - 1 ? ids[i + 1] : null));
}

function ordinate(cc: Collegamento[]): Collegamento[] {
  return [...cc].sort((x, y) => x.corsoId.localeCompare(y.corsoId));
}

function trovaPercorso(corsi: CorsoPercorso[], ultimoId: string): Percorso {
  const p = costruisciPercorsi(corsi, IMP).percorsi.find((x) => x.id === ultimoId);
  if (!p) throw new Error(`percorso ${ultimoId} non trovato`);
  return p;
}

// ── costruisciPercorsi ─────────────────────────────────────────────────────────────────────────────────────────

describe('costruisciPercorsi – catena semplice', () => {
  it('una catena A→B→C è un percorso con id dell\'ultimo, binario dal primo all\'ultimo, nessun ramo', () => {
    const r = costruisciPercorsi(catena('a', 'b', 'c'), IMP);
    expect(r.percorsi).toHaveLength(1);
    const p = r.percorsi[0];
    expect(p.id).toBe('c');
    expect(p.binario).toEqual(['a', 'b', 'c']);
    expect(p.rami).toEqual([]);
    expect(p.totale).toBe(3);
    expect(p.titolo).toBe(`A ${ARROW} C`);
    expect(r.senzaPercorso).toEqual([]);
    expect(r.inGiro).toEqual([]);
  });

  it('due catene separate sono due percorsi, in ordine di titolo', () => {
    const corsi = [...catena('b1', 'b2'), ...catena('a1', 'a2')];
    const r = costruisciPercorsi(corsi, IMP);
    expect(r.percorsi.map((p) => p.titolo)).toEqual([`A1 ${ARROW} A2`, `B1 ${ARROW} B2`]);
    expect(r.percorsi.map((p) => p.id)).toEqual(['a2', 'b2']);
  });

  it('elenco vuoto: niente da mostrare', () => {
    expect(costruisciPercorsi([], IMP)).toEqual({ percorsi: [], senzaPercorso: [], inGiro: [] });
  });

  it('un corso spento resta nel percorso (non finisce tra i senza percorso)', () => {
    const corsi = [c('a', 'A', 'b'), c('b', 'B', 'c', { attivo: false }), c('c', 'C')];
    const r = costruisciPercorsi(corsi, IMP);
    expect(r.percorsi[0].binario).toEqual(['a', 'b', 'c']);
    expect(r.senzaPercorso).toEqual([]);
  });
});

describe('costruisciPercorsi – confluenza e binario', () => {
  it('ramo di un corso: X→Z e Y→Z; sul binario il predecessore con più corsi a monte', () => {
    const corsi = [c('p1', 'P1', 'p2'), c('p2', 'P2', 'z'), c('q', 'Q', 'z'), c('z', 'Z')];
    const p = costruisciPercorsi(corsi, IMP).percorsi[0];
    expect(p.binario).toEqual(['p1', 'p2', 'z']);
    expect(p.rami).toEqual([{ arrivaIn: 'z', corsi: ['q'] }]);
    expect(p.totale).toBe(4);
  });

  it('ramo di due corsi, dal primo all\'ultimo, e l\'ultimo arriva nella fermata', () => {
    const corsi = [
      c('a0', 'A0', 'a'), c('a', 'A', 'b'), c('b', 'B', 'c'), c('c', 'C', 'd'), c('d', 'D'),
      c('x', 'X', 'y'), c('y', 'Y', 'c'),
    ];
    const p = costruisciPercorsi(corsi, IMP).percorsi[0];
    expect(p.binario).toEqual(['a0', 'a', 'b', 'c', 'd']);
    expect(p.rami).toEqual([{ arrivaIn: 'c', corsi: ['x', 'y'] }]);
    expect(p.totale).toBe(7);
  });

  it('a parità di corsi a monte vince il nome, poi l\'id', () => {
    // due predecessori con un solo corso a monte: «Alfa» (id z-id) batte «Beta» (id a-id)
    const perNome = [c('a-id', 'Beta', 'fine'), c('z-id', 'Alfa', 'fine'), c('fine', 'Fine')];
    const p1 = costruisciPercorsi(perNome, IMP).percorsi[0];
    expect(p1.binario).toEqual(['z-id', 'fine']);
    expect(p1.rami).toEqual([{ arrivaIn: 'fine', corsi: ['a-id'] }]);
    // stesso nome: decide l'id
    const perId = [c('id-2', 'Pari', 'fine'), c('id-1', 'Pari', 'fine'), c('fine', 'Fine')];
    const p2 = costruisciPercorsi(perId, IMP).percorsi[0];
    expect(p2.binario).toEqual(['id-1', 'fine']);
    expect(p2.rami).toEqual([{ arrivaIn: 'fine', corsi: ['id-2'] }]);
  });

  it('il binario non è per forza il nome migliore: conta chi ha più corsi a monte', () => {
    const corsi = [c('b0', 'B0', 'b'), c('b', 'Beta', 'z'), c('a', 'Alfa', 'z'), c('z', 'Z')];
    const p = costruisciPercorsi(corsi, IMP).percorsi[0];
    expect(p.binario).toEqual(['b0', 'b', 'z']);
    expect(p.rami).toEqual([{ arrivaIn: 'z', corsi: ['a'] }]);
  });

  it('i corsi a monte contano tutti, anche quelli che confluiscono (non solo la linea più lunga)', () => {
    // A ha due predecessori (3 corsi a monte, lui compreso); B ha una linea di 2
    const corsi = [
      c('a1', 'A1', 'a'), c('a2', 'A2', 'a'), c('a', 'Zeta', 'z'),
      c('b0', 'B0', 'b'), c('b', 'Beta', 'z'), c('z', 'Fine'),
    ];
    const p = costruisciPercorsi(corsi, IMP).percorsi[0];
    expect(p.binario[p.binario.length - 2]).toBe('a');
    expect(p.totale).toBe(6);
  });

  it('rami nell\'ordine della fermata lungo il binario, a parità per nome del corso che entra', () => {
    const corsi = [
      c('m0', 'M0', 'm1'), c('m1', 'M1', 'm2'), c('m2', 'M2', 'm3'), c('m3', 'M3'),
      // verso m3: due rami, ids al contrario del nome
      c('q', 'Delta', 'm3'), c('p', 'Charlie', 'm3'),
      // verso m1: un ramo, nome peggiore ma fermata prima
      c('r', 'Zulu', 'm1'),
    ];
    const p = costruisciPercorsi(corsi, IMP).percorsi[0];
    expect(p.binario).toEqual(['m0', 'm1', 'm2', 'm3']);
    expect(p.rami).toEqual([
      { arrivaIn: 'm1', corsi: ['r'] },
      { arrivaIn: 'm3', corsi: ['p'] },
      { arrivaIn: 'm3', corsi: ['q'] },
    ]);
    expect(p.totale).toBe(7);
  });

  it('ramo dentro un ramo: l\'altro predecessore di un corso del ramo segue subito il ramo da cui parte', () => {
    const corsi = [
      c('m0', 'M0', 'm1'), c('m1', 'M1', 'm2'), c('m2', 'M2', 'm3'), c('m3', 'M3', 'm4'), c('m4', 'M4', 'z'), c('z', 'Z'),
      // ramo P0→P1→P2→z, con R che entra in P2
      c('p0', 'P0', 'p1'), c('p1', 'P1', 'p2'), c('p2', 'P2', 'z'), c('r', 'R', 'p2'),
      // un altro ramo verso z, dopo quello di P2 per nome
      c('q', 'Q', 'z'),
    ];
    const p = costruisciPercorsi(corsi, IMP).percorsi[0];
    expect(p.binario).toEqual(['m0', 'm1', 'm2', 'm3', 'm4', 'z']);
    expect(p.rami).toEqual([
      { arrivaIn: 'z', corsi: ['p0', 'p1', 'p2'] },
      { arrivaIn: 'p2', corsi: ['r'] },
      { arrivaIn: 'z', corsi: ['q'] },
    ]);
    expect(p.totale).toBe(11);
  });

  it('due ultimi diversi sono due percorsi; un corso con due successivi non esiste: ogni corso ne ha uno solo', () => {
    const corsi = [c('a', 'A', 'b'), c('b', 'B'), c('x', 'X', 'y'), c('y', 'Y')];
    expect(costruisciPercorsi(corsi, IMP).percorsi.map((p) => p.id).sort()).toEqual(['b', 'y']);
  });
});

describe('costruisciPercorsi – impianto', () => {
  it('guarda solo i corsi dell\'impianto indicato', () => {
    const corsi = [...catena('a', 'b'), c('x', 'X', 'y', { impiantoId: ALTRO_IMP }), c('y', 'Y', null, { impiantoId: ALTRO_IMP })];
    const r = costruisciPercorsi(corsi, IMP);
    expect(r.percorsi.map((p) => p.id)).toEqual(['b']);
    expect(r.senzaPercorso).toEqual([]);
    expect(costruisciPercorsi(corsi, ALTRO_IMP).percorsi.map((p) => p.id)).toEqual(['y']);
  });

  it('un successivo fuori dall\'impianto vale come nessuno: il corso diventa ultimo o senza percorso', () => {
    const corsi = [
      c('a', 'A', 'b'), c('b', 'B', 'fuori'), c('fuori', 'Fuori', null, { impiantoId: ALTRO_IMP }),
      c('solo', 'Solo', 'fuori'),
      c('mancante', 'Mancante', 'non-esiste'),
    ];
    const r = costruisciPercorsi(corsi, IMP);
    expect(r.percorsi).toHaveLength(1);
    expect(r.percorsi[0].id).toBe('b');
    expect(r.percorsi[0].binario).toEqual(['a', 'b']);
    expect(r.senzaPercorso).toEqual(['mancante', 'solo']);
    expect(r.inGiro).toEqual([]);
  });
});

describe('costruisciPercorsi – senzaPercorso', () => {
  it('prima gli attivi poi gli spenti, ciascuno per nome all\'italiana, poi id', () => {
    const corsi = [
      c('1', 'Zeta'), c('2', 'Àlfa'), c('3', 'Beta'),
      c('4', 'Omega', null, { attivo: false }), c('5', 'Alfa spenta', null, { attivo: false }),
      c('7', 'Pari'), c('6', 'Pari'),
    ];
    expect(costruisciPercorsi(corsi, IMP).senzaPercorso).toEqual(['2', '3', '6', '7', '1', '5', '4']);
  });

  it('un corso con un predecessore ma senza successivo non è «senza percorso»', () => {
    const r = costruisciPercorsi([c('a', 'A', 'b'), c('b', 'B'), c('x', 'X')], IMP);
    expect(r.senzaPercorso).toEqual(['x']);
  });
});

describe('costruisciPercorsi – inGiro', () => {
  it('i dati che girano finiscono in inGiro, per nome, e non in percorsi né in senzaPercorso', () => {
    const corsi = [c('a', 'Beta', 'b'), c('b', 'Alfa', 'a'), ...catena('p', 'q')];
    const r = costruisciPercorsi(corsi, IMP);
    expect(r.inGiro).toEqual(['b', 'a']);
    expect(r.percorsi.map((p) => p.id)).toEqual(['q']);
    expect(r.senzaPercorso).toEqual([]);
  });

  it('anche chi entra in un giro senza farne parte ha una catena che non arriva mai in fondo', () => {
    const corsi = [c('a', 'A', 'b'), c('b', 'B', 'c'), c('c', 'C', 'a'), c('ingresso', 'Ingresso', 'a')];
    const r = costruisciPercorsi(corsi, IMP);
    expect(r.inGiro).toEqual(['a', 'b', 'c', 'ingresso']);
    expect(r.percorsi).toEqual([]);
    expect(r.senzaPercorso).toEqual([]);
  });

  it('un corso che punta a sé stesso gira', () => {
    expect(costruisciPercorsi([c('a', 'A', 'a')], IMP).inGiro).toEqual(['a']);
  });
});

describe('costruisciPercorsi – titoli', () => {
  it('titolo «primo → ultimo» con la freccia e uno spazio per lato', () => {
    const p = costruisciPercorsi(catena('a', 'b', 'c'), IMP).percorsi[0];
    expect(p.titolo).toBe(`A ${ARROW} C`);
    expect(p.titolo).toContain(' → ');
  });

  it('titoloBreve: parte prima del primo « · » se primo e ultimo la hanno uguale', () => {
    const corsi = [c('a', 'Adulti · base', 'b'), c('b', 'Adulti · avanzato')];
    const p = costruisciPercorsi(corsi, IMP).percorsi[0];
    expect(p.titolo).toBe(`Adulti · base ${ARROW} Adulti · avanzato`);
    expect(p.titoloBreve).toBe('Adulti');
  });

  it('titoloBreve = titolo se le parti iniziali sono diverse o manca il « · »', () => {
    const diverse = costruisciPercorsi([c('a', 'Adulti · base', 'b'), c('b', 'Master · avanzato')], IMP).percorsi[0];
    expect(diverse.titoloBreve).toBe(diverse.titolo);
    const senza = costruisciPercorsi([c('a', 'Delfino Giallo', 'b'), c('b', 'Delfino Verde')], IMP).percorsi[0];
    expect(senza.titoloBreve).toBe(`Delfino Giallo ${ARROW} Delfino Verde`);
  });

  it('il titolo usa il primo e l\'ultimo del binario, non i corsi dei rami', () => {
    const corsi = [c('a', 'Primo', 'b'), c('b', 'Ultimo'), c('r', 'Ramo', 'b')];
    // binario: a (nome «Primo» < «Ramo») → b
    expect(costruisciPercorsi(corsi, IMP).percorsi[0].titolo).toBe(`Primo ${ARROW} Ultimo`);
  });
});

// ── creaGiro ──────────────────────────────────────────────────────────────────────────────────────────────────

describe('creaGiro', () => {
  const corsi = catena('a', 'b', 'c');

  it('vero se seguendo i successivi da successivoId si arriva a corsoId', () => {
    expect(creaGiro(corsi, 'c', 'a')).toBe(true);
    expect(creaGiro(corsi, 'b', 'a')).toBe(true);
    expect(creaGiro(corsi, 'c', 'b')).toBe(true);
  });

  it('vero se corso e successivo sono lo stesso', () => {
    expect(creaGiro(corsi, 'b', 'b')).toBe(true);
  });

  it('falso per i collegamenti in avanti e per corsi non collegati', () => {
    expect(creaGiro(corsi, 'a', 'c')).toBe(false);
    expect(creaGiro(corsi, 'a', 'b')).toBe(false);
    expect(creaGiro([...corsi, c('x', 'X')], 'x', 'a')).toBe(false);
    expect(creaGiro([...corsi, c('x', 'X')], 'a', 'x')).toBe(false);
  });

  it('con una confluenza: due corsi verso lo stesso non sono un giro, tornare indietro sì', () => {
    const conf = [c('x', 'X', 'z'), c('y', 'Y', 'z'), c('z', 'Z')];
    expect(creaGiro(conf, 'x', 'z')).toBe(false);
    expect(creaGiro(conf, 'y', 'z')).toBe(false);
    expect(creaGiro(conf, 'x', 'y')).toBe(false); // x→y: y→z, z non torna a x
    expect(creaGiro(conf, 'z', 'x')).toBe(true);
  });

  it('non si blocca se altrove nei dati c\'è già un giro', () => {
    const sporco = [...corsi, c('g1', 'G1', 'g2'), c('g2', 'G2', 'g1'), c('d', 'D')];
    expect(creaGiro(sporco, 'd', 'g1')).toBe(false);
    expect(creaGiro(sporco, 'c', 'a')).toBe(true);
  });
});

// ── successiviPossibili ───────────────────────────────────────────────────────────────────────────────────────

describe('successiviPossibili', () => {
  const corsi = [
    c('a', 'Alfa', 'b'), c('b', 'Beta', 'c'), c('c', 'Gamma'),
    c('d', 'Delta'), c('e', 'Epsilon'),
    c('f', 'Fox spento', null, { attivo: false }),
    c('x', 'Estraneo', null, { impiantoId: ALTRO_IMP }),
  ];
  const nomi = (r: CorsoPercorso[]) => r.map((x) => x.id);

  it('stesso impianto, diverso dal corso, senza giro, solo attivi, per nome', () => {
    // per Beta: non Alfa (giro), non sé stesso, non lo spento, non l'altro impianto
    expect(nomi(successiviPossibili(corsi, IMP, 'b', 'c'))).toEqual(['d', 'e', 'c']);
  });

  it('il successivo attuale resta anche se spento', () => {
    const r = successiviPossibili(corsi, IMP, 'd', 'f');
    expect(nomi(r)).toContain('f');
    expect(nomi(r)).not.toContain('d');
    expect(nomi(r)).not.toContain('x');
  });

  it('corsoId null = corso nuovo: tutti gli attivi dell\'impianto, per nome', () => {
    expect(nomi(successiviPossibili(corsi, IMP, null, null))).toEqual(['a', 'b', 'd', 'e', 'c']);
  });

  it('per l\'ultimo di una catena non propone chi lo precede', () => {
    const r = nomi(successiviPossibili(corsi, IMP, 'c', null));
    expect(r).not.toContain('a');
    expect(r).not.toContain('b');
    expect(r).not.toContain('c');
    expect(r).toEqual(['d', 'e']);
  });

  it('restituisce gli stessi oggetti ricevuti (tipo generico)', () => {
    const estesi = corsi.map((x) => ({ ...x, extra: x.id }));
    const r = successiviPossibili(estesi, IMP, 'd', null);
    expect(r.every((x) => x.extra === x.id)).toBe(true);
  });
});

// ── Mosse ─────────────────────────────────────────────────────────────────────────────────────────────────────

describe('riordina', () => {
  const corsi = catena('a', 'b', 'c', 'd');
  const p = () => trovaPercorso(corsi, 'd');

  it('A→B→C→D in A→C→B→D: tre coppie', () => {
    expect(ordinate(riordina(corsi, p(), ['a', 'c', 'b', 'd']))).toEqual([
      { corsoId: 'a', successivoId: 'c' },
      { corsoId: 'b', successivoId: 'd' },
      { corsoId: 'c', successivoId: 'b' },
    ]);
  });

  it('stesso ordine: nessuna coppia', () => {
    expect(riordina(corsi, p(), ['a', 'b', 'c', 'd'])).toEqual([]);
  });

  it('un nuovo ultimo: il vecchio ultimo punta al seguente, il nuovo ultimo a null', () => {
    expect(ordinate(riordina(corsi, p(), ['d', 'a', 'b', 'c']))).toEqual([
      { corsoId: 'c', successivoId: null },
      { corsoId: 'd', successivoId: 'a' },
    ]);
  });

  it('input non valido → []: non è una permutazione del binario', () => {
    expect(riordina(corsi, p(), ['a', 'b', 'c'])).toEqual([]);
    expect(riordina(corsi, p(), ['a', 'b', 'c', 'd', 'e'])).toEqual([]);
    expect(riordina(corsi, p(), ['a', 'b', 'b', 'd'])).toEqual([]);
    expect(riordina(corsi, p(), ['a', 'b', 'c', 'zzz'])).toEqual([]);
    expect(riordina(corsi, p(), [])).toEqual([]);
  });

  it('i rami non cambiano: restano agganciati alla loro fermata', () => {
    const conRamo = [...catena('a', 'b', 'c'), c('x', 'X', 'b')];
    const pr = trovaPercorso(conRamo, 'c');
    const mosse = riordina(conRamo, pr, ['b', 'a', 'c']);
    expect(mosse.map((m) => m.corsoId)).not.toContain('x');
    const dopo = applica(conRamo, mosse);
    expect(dopo.find((k) => k.id === 'x')?.livelloSuccessivoId).toBe('b');
    expect(costruisciPercorsi(dopo, IMP).inGiro).toEqual([]);
  });

  it('spostare di un posto cambia al più 3 coppie', () => {
    const lunga = catena('a', 'b', 'c', 'd', 'e', 'f');
    const pr = trovaPercorso(lunga, 'f');
    const ids = pr.binario;
    for (let i = 0; i < ids.length - 1; i++) {
      const nuovo = [...ids];
      [nuovo[i], nuovo[i + 1]] = [nuovo[i + 1], nuovo[i]];
      expect(riordina(lunga, pr, nuovo).length).toBeLessThanOrEqual(3);
    }
  });

  it('un corso al più una volta', () => {
    const m = riordina(corsi, p(), ['d', 'c', 'b', 'a']);
    expect(new Set(m.map((x) => x.corsoId)).size).toBe(m.length);
  });
});

describe('rimuovi', () => {
  it('di un corso in mezzo: chi lo precede punta al suo successivo, il corso a null', () => {
    expect(ordinate(rimuovi(catena('a', 'b', 'c'), 'b'))).toEqual([
      { corsoId: 'a', successivoId: 'c' },
      { corsoId: 'b', successivoId: null },
    ]);
  });

  it('dell\'ultimo: il penultimo diventa ultimo (null); l\'ultimo non cambia', () => {
    expect(rimuovi(catena('a', 'b', 'c'), 'c')).toEqual([{ corsoId: 'b', successivoId: null }]);
  });

  it('del primo: solo lui va a null', () => {
    expect(rimuovi(catena('a', 'b', 'c'), 'a')).toEqual([{ corsoId: 'a', successivoId: null }]);
  });

  it('di una fermata dove arriva un ramo: anche il ramo passa al successivo', () => {
    const corsi = [...catena('a', 'b', 'c'), c('x', 'X', 'b')];
    expect(ordinate(rimuovi(corsi, 'b'))).toEqual([
      { corsoId: 'a', successivoId: 'c' },
      { corsoId: 'b', successivoId: null },
      { corsoId: 'x', successivoId: 'c' },
    ]);
  });

  it('di una fermata che è l\'ultimo dove arriva un ramo: il ramo resta senza successivo', () => {
    const corsi = [...catena('a', 'b'), c('x', 'X', 'b')];
    expect(ordinate(rimuovi(corsi, 'b'))).toEqual([
      { corsoId: 'a', successivoId: null },
      { corsoId: 'x', successivoId: null },
    ]);
  });

  it('input non valido o niente da cambiare → []', () => {
    expect(rimuovi(catena('a', 'b'), 'zzz')).toEqual([]);
    expect(rimuovi([c('solo', 'Solo')], 'solo')).toEqual([]);
  });
});

describe('inserisci', () => {
  const base = [...catena('a', 'b', 'c'), c('n', 'N')];
  const pr = () => trovaPercorso(base, 'c');

  it('posto 0: il corso punta al primo', () => {
    expect(inserisci(base, pr(), 'n', 0)).toEqual([{ corsoId: 'n', successivoId: 'a' }]);
  });

  it('in fondo (posto = lunghezza del binario): l\'ultimo punta al corso', () => {
    expect(inserisci(base, pr(), 'n', 3)).toEqual([{ corsoId: 'c', successivoId: 'n' }]);
  });

  it('in mezzo: precedente → corso → seguente', () => {
    expect(ordinate(inserisci(base, pr(), 'n', 1))).toEqual([
      { corsoId: 'a', successivoId: 'n' },
      { corsoId: 'n', successivoId: 'b' },
    ]);
    expect(ordinate(inserisci(base, pr(), 'n', 2))).toEqual([
      { corsoId: 'b', successivoId: 'n' },
      { corsoId: 'n', successivoId: 'c' },
    ]);
  });

  it('input non valido → []: corso già in un percorso, posto fuori misura, corso sconosciuto', () => {
    expect(inserisci(base, pr(), 'b', 1)).toEqual([]);
    expect(inserisci(base, pr(), 'n', -1)).toEqual([]);
    expect(inserisci(base, pr(), 'n', 4)).toEqual([]);
    expect(inserisci(base, pr(), 'n', 1.5)).toEqual([]);
    expect(inserisci(base, pr(), 'zzz', 1)).toEqual([]);
  });

  it('un corso di un altro percorso non si inserisce', () => {
    const due = [...base, ...catena('x', 'y')];
    expect(inserisci(due, trovaPercorso(due, 'c'), 'x', 1)).toEqual([]);
  });

  it('inserire con un ramo: il ramo resta dov\'era', () => {
    const conRamo = [...base, c('r', 'R', 'b')];
    const mosse = inserisci(conRamo, trovaPercorso(conRamo, 'c'), 'n', 1);
    expect(mosse.map((m) => m.corsoId)).not.toContain('r');
  });
});

describe('aggiungiRamo', () => {
  const base = [...catena('a', 'b', 'c'), c('n', 'N')];

  it('corso senza percorso e fermata dentro un percorso → [corso → fermata]', () => {
    expect(aggiungiRamo(base, 'n', 'b')).toEqual([{ corsoId: 'n', successivoId: 'b' }]);
    expect(aggiungiRamo(base, 'n', 'a')).toEqual([{ corsoId: 'n', successivoId: 'a' }]);
  });

  it('la fermata può essere un corso di un altro ramo', () => {
    const conRamo = [...base, c('r', 'R', 'b')];
    expect(aggiungiRamo(conRamo, 'n', 'r')).toEqual([{ corsoId: 'n', successivoId: 'r' }]);
  });

  it('input non valido → []', () => {
    expect(aggiungiRamo(base, 'b', 'c')).toEqual([]); // già in un percorso
    expect(aggiungiRamo([...base, c('m', 'M')], 'n', 'm')).toEqual([]); // fermata senza percorso
    expect(aggiungiRamo(base, 'n', 'n')).toEqual([]);
    expect(aggiungiRamo(base, 'n', 'zzz')).toEqual([]);
    expect(aggiungiRamo(base, 'zzz', 'b')).toEqual([]);
  });
});

describe('attaccaInCoda', () => {
  const corsi = [...catena('a', 'b', 'c'), ...catena('x', 'y', 'z')];
  const p1 = () => trovaPercorso(corsi, 'c');
  const p2 = () => trovaPercorso(corsi, 'z');

  it('percorsi diversi: l\'ultimo del primo → il primo dell\'altro', () => {
    expect(attaccaInCoda(corsi, p1(), p2())).toEqual([{ corsoId: 'c', successivoId: 'x' }]);
    expect(attaccaInCoda(corsi, p2(), p1())).toEqual([{ corsoId: 'z', successivoId: 'a' }]);
  });

  it('lo stesso percorso → []', () => {
    expect(attaccaInCoda(corsi, p1(), p1())).toEqual([]);
  });

  it('dopo l\'attacco i due percorsi sono uno solo, senza giri', () => {
    const dopo = applica(corsi, attaccaInCoda(corsi, p1(), p2()));
    const r = costruisciPercorsi(dopo, IMP);
    expect(r.inGiro).toEqual([]);
    expect(r.percorsi).toHaveLength(1);
    expect(r.percorsi[0].binario).toEqual(['a', 'b', 'c', 'x', 'y', 'z']);
  });
});

describe('nuovoPercorso', () => {
  const corsi = [c('p', 'P'), c('q', 'Q'), ...catena('a', 'b')];

  it('due corsi distinti senza percorso → [primo → secondo]', () => {
    expect(nuovoPercorso(corsi, 'p', 'q')).toEqual([{ corsoId: 'p', successivoId: 'q' }]);
    expect(nuovoPercorso(corsi, 'q', 'p')).toEqual([{ corsoId: 'q', successivoId: 'p' }]);
  });

  it('input non valido → []', () => {
    expect(nuovoPercorso(corsi, 'p', 'p')).toEqual([]);
    expect(nuovoPercorso(corsi, 'p', 'a')).toEqual([]);
    expect(nuovoPercorso(corsi, 'b', 'q')).toEqual([]);
    expect(nuovoPercorso(corsi, 'p', 'zzz')).toEqual([]);
  });
});

describe('sciogli', () => {
  it('ogni corso del percorso va a null (solo quelli che cambiano), rami compresi', () => {
    const corsi = [...catena('a', 'b', 'c'), c('x', 'X', 'b')];
    const pr = trovaPercorso(corsi, 'c');
    expect(ordinate(sciogli(corsi, pr))).toEqual([
      { corsoId: 'a', successivoId: null },
      { corsoId: 'b', successivoId: null },
      { corsoId: 'x', successivoId: null },
    ]);
  });

  it('dopo lo scioglimento tutti i corsi sono senza percorso', () => {
    const corsi = [...catena('a', 'b', 'c'), c('x', 'X', 'b'), c('altro', 'Altro')];
    const dopo = applica(corsi, sciogli(corsi, trovaPercorso(corsi, 'c')));
    const r = costruisciPercorsi(dopo, IMP);
    expect(r.percorsi).toEqual([]);
    expect([...r.senzaPercorso].sort()).toEqual(['a', 'altro', 'b', 'c', 'x']);
  });

  it('non tocca gli altri percorsi', () => {
    const corsi = [...catena('a', 'b'), ...catena('x', 'y')];
    const m = sciogli(corsi, trovaPercorso(corsi, 'b'));
    expect(m.map((k) => k.corsoId)).toEqual(['a']);
  });
});

// ── applica ───────────────────────────────────────────────────────────────────────────────────────────────────

describe('applica', () => {
  function congela<T>(o: T): T {
    Object.freeze(o);
    if (o && typeof o === 'object') Object.values(o).forEach((v) => { if (typeof v === 'object' && v !== null) congela(v); });
    return o;
  }

  it('restituisce un array nuovo con i successivi cambiati e gli altri uguali', () => {
    const corsi = congela(catena('a', 'b', 'c'));
    const dopo = applica(corsi, [{ corsoId: 'a', successivoId: 'c' }, { corsoId: 'b', successivoId: null }]);
    expect(dopo).not.toBe(corsi);
    expect(dopo.map((k) => [k.id, k.livelloSuccessivoId])).toEqual([['a', 'c'], ['b', null], ['c', null]]);
    expect(dopo.map((k) => k.nome)).toEqual(['A', 'B', 'C']);
  });

  it('non tocca l\'array ricevuto né i suoi corsi', () => {
    const corsi = catena('a', 'b', 'c');
    const copia = JSON.parse(JSON.stringify(corsi));
    applica(corsi, [{ corsoId: 'a', successivoId: null }]);
    expect(corsi).toEqual(copia);
  });

  it('nessun collegamento: stesso contenuto', () => {
    const corsi = catena('a', 'b');
    expect(applica(corsi, [])).toEqual(corsi);
  });

  it('conserva i campi extra del tipo generico', () => {
    const corsi = catena('a', 'b').map((k) => ({ ...k, extra: 42 }));
    const dopo = applica(corsi, [{ corsoId: 'a', successivoId: null }]);
    expect(dopo.every((k) => k.extra === 42)).toBe(true);
  });
});

// ── Proprietà: nessuna mossa crea un giro ─────────────────────────────────────────────────────────────────────

/** Generatore pseudo-casuale con seme fisso (mulberry32). */
function generatore(seme: number): () => number {
  let a = seme >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Corsi casuali senza giri: ordine nascosto, ogni corso può puntare solo a uno più avanti (confluenze comprese). */
function corsiCasuali(rnd: () => number): CorsoPercorso[] {
  const n = 2 + Math.floor(rnd() * 11);
  const ordine = Array.from({ length: n }, (_, i) => i).sort(() => rnd() - 0.5);
  const posto = (i: number) => ordine.indexOf(i);
  const ids = Array.from({ length: n }, (_, i) => `k${i}`);
  return ids.map((id, i) => {
    const piuAvanti = ids.filter((_, j) => posto(j) > posto(i));
    const collega = piuAvanti.length > 0 && rnd() < 0.65;
    return c(id, `Corso ${String.fromCharCode(65 + Math.floor(rnd() * 8))}${i}`, collega ? piuAvanti[Math.floor(rnd() * piuAvanti.length)] : null, { attivo: rnd() < 0.8 });
  });
}

function rimescola<T>(xs: T[], rnd: () => number): T[] {
  return [...xs].sort(() => rnd() - 0.5);
}

describe('proprietà: se inGiro è vuoto, nessuna mossa lo riempie', () => {
  it('su 150 insiemi casuali (seme fisso), ogni mossa possibile lascia inGiro vuoto', () => {
    const rnd = generatore(20261205);
    let mosseProvate = 0;

    for (let giro = 0; giro < 150; giro++) {
      const corsi = corsiCasuali(rnd);
      const prima = costruisciPercorsi(corsi, IMP);
      expect(prima.inGiro).toEqual([]);
      const ids = new Set(corsi.map((k) => k.id));

      const verifica = (mosse: Collegamento[], nome: string) => {
        // coppie valide: id esistenti, un corso una volta sola, davvero diverse da prima
        expect(new Set(mosse.map((m) => m.corsoId)).size, nome).toBe(mosse.length);
        for (const m of mosse) {
          expect(ids.has(m.corsoId), nome).toBe(true);
          if (m.successivoId !== null) expect(ids.has(m.successivoId), nome).toBe(true);
          expect(corsi.find((k) => k.id === m.corsoId)?.livelloSuccessivoId, nome).not.toBe(m.successivoId);
        }
        const dopo = applica(corsi, mosse);
        expect(costruisciPercorsi(dopo, IMP).inGiro, nome).toEqual([]);
        mosseProvate++;
      };

      for (const p of prima.percorsi) {
        // riordino casuale del binario
        for (let t = 0; t < 3; t++) verifica(riordina(corsi, p, rimescola(p.binario, rnd)), 'riordina');
        // scambio di due vicini
        for (let i = 0; i < p.binario.length - 1; i++) {
          const nuovo = [...p.binario];
          [nuovo[i], nuovo[i + 1]] = [nuovo[i + 1], nuovo[i]];
          const m = riordina(corsi, p, nuovo);
          expect(m.length).toBeLessThanOrEqual(3);
          verifica(m, 'riordina di un posto');
        }
        for (const l of prima.senzaPercorso) {
          for (let posto = 0; posto <= p.binario.length; posto++) verifica(inserisci(corsi, p, l, posto), 'inserisci');
        }
        verifica(sciogli(corsi, p), 'sciogli');
        for (const altro of prima.percorsi) verifica(attaccaInCoda(corsi, p, altro), 'attaccaInCoda');
        const dentro = [...p.binario, ...p.rami.flatMap((r) => r.corsi)];
        for (const l of prima.senzaPercorso) for (const f of dentro) verifica(aggiungiRamo(corsi, l, f), 'aggiungiRamo');
      }
      for (const k of corsi) verifica(rimuovi(corsi, k.id), 'rimuovi');
      for (const x of prima.senzaPercorso) for (const y of prima.senzaPercorso) verifica(nuovoPercorso(corsi, x, y), 'nuovoPercorso');
    }
    expect(mosseProvate).toBeGreaterThan(1000);
  });
});
