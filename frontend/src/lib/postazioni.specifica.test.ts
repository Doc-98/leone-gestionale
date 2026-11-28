import { describe, expect, it } from 'vitest';
import { nomeNellArea, ordineConArea, sottoPostazione, testoEliminata } from './postazioni';

/**
 * Specifica (brief coerenza blocco 7, lotto 5, A1 «lib/postazioni.ts»): funzioni pure per la pagina «Mansioni e tariffe».
 * - `nomeNellArea(nome)`: la parte dopo il primo « · », senza spazi ai lati; senza « · » il nome intero.
 * - `sottoPostazione({ oreSettimanali }, spazio)`: le parti in fila con « · »: le ore («20 h da coprire», con `formatH`,
 *   «7,5 h da coprire»), poi il nome dello spazio; vuoto se non c'è niente.
 * - `ordineConArea(tutte, area)`: gli id di tutte in ordine di `ordine`, con le posizioni occupate dalle postazioni di
 *   `area` riempite nell'ordine nuovo di `area` (le altre restano al loro posto); errore se `area` non corrisponde.
 * - `testoEliminata(nome, turni, femminile = true)`: ««X» eliminata: i suoi 120 turni restano nello storico.» /
 *   «…: il suo turno resta nello storico.» / ««X» eliminata.»; con `femminile = false` «eliminato»; numeri con `numero()`.
 */
describe('nomeNellArea', () => {
  it('prende la parte dopo « · »', () => {
    expect(nomeNellArea('Spogliatoio M · Postazione 1')).toBe('Postazione 1');
    expect(nomeNellArea('Spogliatoio piccoli · Postazione 12')).toBe('Postazione 12');
  });

  it('senza « · » resta il nome intero', () => {
    expect(nomeNellArea('Atrio')).toBe('Atrio');
    expect(nomeNellArea('Tornelli')).toBe('Tornelli');
  });

  it('con più « · » si taglia al primo', () => {
    expect(nomeNellArea('Vasca grande · Bagnino · turno 1')).toBe('Bagnino · turno 1');
  });

  it('senza spazi ai lati', () => {
    expect(nomeNellArea('Spogliatoio M ·   Postazione 1  ')).toBe('Postazione 1');
    expect(nomeNellArea('  Spogliatoio M · Postazione 1')).toBe('Postazione 1');
  });

  it('senza « · » anche gli spazi ai lati del nome intero spariscono', () => {
    expect(nomeNellArea('  Atrio ')).toBe('Atrio');
  });
});

describe('sottoPostazione', () => {
  it('ore intere e spazio, in fila con « · »', () => {
    expect(sottoPostazione({ oreSettimanali: 20 }, 'Spogliatoio maschile')).toBe('20 h da coprire · Spogliatoio maschile');
  });

  it('le ore decimali hanno la virgola', () => {
    expect(sottoPostazione({ oreSettimanali: 7.5 }, 'Spogliatoio femminile')).toBe('7,5 h da coprire · Spogliatoio femminile');
    expect(sottoPostazione({ oreSettimanali: 12.25 }, '')).toBe('12,25 h da coprire');
  });

  it('solo le ore', () => {
    expect(sottoPostazione({ oreSettimanali: 20 }, '')).toBe('20 h da coprire');
    expect(sottoPostazione({ oreSettimanali: 7.5 }, '')).toBe('7,5 h da coprire');
  });

  it('solo lo spazio, quando le ore non sono indicate', () => {
    expect(sottoPostazione({ oreSettimanali: null }, 'Atrio')).toBe('Atrio');
  });

  it('niente ore e niente spazio: stringa vuota', () => {
    expect(sottoPostazione({ oreSettimanali: null }, '')).toBe('');
  });
});

describe('ordineConArea', () => {
  const tutte = [
    { id: 'a', ordine: 1 }, { id: 'b', ordine: 2 }, { id: 'c', ordine: 3 }, { id: 'd', ordine: 4 }, { id: 'e', ordine: 5 },
  ];

  it('area contigua riordinata: le altre restano al loro posto', () => {
    expect(ordineConArea(tutte, ['c', 'b', 'd'])).toEqual(['a', 'c', 'b', 'd', 'e']);
    expect(ordineConArea(tutte, ['d', 'c', 'b'])).toEqual(['a', 'd', 'c', 'b', 'e']);
  });

  it('area con postazioni intercalate ad altre: l\'area prende l\'ordine nuovo nelle sue posizioni', () => {
    // area = b, d (posizioni 2 e 4): scambiate, a, c, e non si muovono
    expect(ordineConArea(tutte, ['d', 'b'])).toEqual(['a', 'd', 'c', 'b', 'e']);
  });

  it('stesso ordine di prima: nessun cambiamento', () => {
    expect(ordineConArea(tutte, ['b', 'c'])).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('il risultato contiene tutte le postazioni, una volta sola', () => {
    const r = ordineConArea(tutte, ['e', 'a']);
    expect(r).toEqual(['e', 'b', 'c', 'd', 'a']);
    expect([...r].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('la base è l\'ordine di `ordine`, non quello dell\'array dato', () => {
    const mescolate = [{ id: 'c', ordine: 30 }, { id: 'a', ordine: 10 }, { id: 'd', ordine: 40 }, { id: 'b', ordine: 20 }];
    expect(ordineConArea(mescolate, ['b', 'a'])).toEqual(['b', 'a', 'c', 'd']);
    // i valori di `ordine` non devono essere consecutivi
    expect(ordineConArea([{ id: 'x', ordine: 7 }, { id: 'y', ordine: 2 }, { id: 'z', ordine: 99 }], ['z', 'y'])).toEqual(['z', 'x', 'y']);
  });

  it('un\'area di una sola postazione lascia tutto com\'era', () => {
    expect(ordineConArea(tutte, ['c'])).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('non modifica gli argomenti', () => {
    const copia = JSON.parse(JSON.stringify(tutte));
    const area = ['c', 'b'];
    ordineConArea(tutte, area);
    expect(tutte).toEqual(copia);
    expect(area).toEqual(['c', 'b']);
  });

  it('errore se l\'area contiene un id che non c\'è tra tutte', () => {
    expect(() => ordineConArea(tutte, ['b', 'zzz'])).toThrow();
  });

  it('errore se l\'area ripete una postazione', () => {
    expect(() => ordineConArea(tutte, ['b', 'b'])).toThrow();
  });
});

describe('testoEliminata', () => {
  const nome = 'Spogliatoio M · Postazione 3';

  it('molti turni: «i suoi N turni restano nello storico»', () => {
    expect(testoEliminata(nome, 120)).toBe('«Spogliatoio M · Postazione 3» eliminata: i suoi 120 turni restano nello storico.');
    expect(testoEliminata(nome, 2)).toBe('«Spogliatoio M · Postazione 3» eliminata: i suoi 2 turni restano nello storico.');
  });

  it('un turno: singolare', () => {
    expect(testoEliminata(nome, 1)).toBe('«Spogliatoio M · Postazione 3» eliminata: il suo turno resta nello storico.');
  });

  it('nessun turno: solo «eliminata.»', () => {
    expect(testoEliminata(nome, 0)).toBe('«Spogliatoio M · Postazione 3» eliminata.');
  });

  it('le migliaia hanno il punto', () => {
    expect(testoEliminata(nome, 1200)).toBe('«Spogliatoio M · Postazione 3» eliminata: i suoi 1.200 turni restano nello storico.');
    expect(testoEliminata(nome, 12345)).toContain('12.345 turni');
  });

  it('maschile: «eliminato»', () => {
    expect(testoEliminata('Istruttore senior', 840, false)).toBe('«Istruttore senior» eliminato: i suoi 840 turni restano nello storico.');
    expect(testoEliminata('Istruttore senior', 1, false)).toBe('«Istruttore senior» eliminato: il suo turno resta nello storico.');
    expect(testoEliminata('Istruttore senior', 0, false)).toBe('«Istruttore senior» eliminato.');
  });

  it('`femminile = true` è il predefinito', () => {
    expect(testoEliminata(nome, 0, true)).toBe(testoEliminata(nome, 0));
  });
});
