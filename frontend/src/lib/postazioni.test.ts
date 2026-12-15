import { describe, expect, it } from 'vitest';
import { sessione } from './sessione.svelte';
import { PERMESSI_MANSIONI, conseguenzeConSenzaGruppi, coordinatoriCheRestanoSenzaGruppi, nomeNellArea, ordineConArea, rigaSenzaGruppi, sottoPostazione, testoEliminata, testoMansioneEliminata } from './postazioni';

describe('postazioni', () => {
  it('nomeNellArea taglia al primo « · » e toglie gli spazi ai lati', () => {
    expect(nomeNellArea('Spogliatoio M · Postazione 1')).toBe('Postazione 1');
    expect(nomeNellArea('Spogliatoio M ·   Postazione 1  ')).toBe('Postazione 1');
    expect(nomeNellArea('  Atrio ')).toBe('Atrio');
    expect(nomeNellArea('A · B · C')).toBe('B · C');
  });
  it('sottoPostazione', () => {
    expect(sottoPostazione({ oreSettimanali: 20 }, 'Spogliatoio maschile')).toBe('20 h da coprire · Spogliatoio maschile');
    expect(sottoPostazione({ oreSettimanali: 7.5 }, 'Spogliatoio femminile')).toBe('7,5 h da coprire · Spogliatoio femminile');
    expect(sottoPostazione({ oreSettimanali: 12.25 }, '')).toBe('12,25 h da coprire');
    expect(sottoPostazione({ oreSettimanali: null }, 'Atrio')).toBe('Atrio');
    expect(sottoPostazione({ oreSettimanali: null }, '')).toBe('');
  });
  it('ordineConArea segue `ordine`, lascia ferme le altre, non muta gli argomenti', () => {
    const tutte = [{ id: 'c', ordine: 30 }, { id: 'a', ordine: 10 }, { id: 'b', ordine: 20 }, { id: 'd', ordine: 40 }];
    const copia = JSON.parse(JSON.stringify(tutte));
    expect(ordineConArea(tutte, ['d', 'a'])).toEqual(['d', 'b', 'c', 'a']);
    expect(ordineConArea(tutte, ['c', 'b'])).toEqual(['a', 'c', 'b', 'd']);
    expect(ordineConArea(tutte, ['b'])).toEqual(['a', 'b', 'c', 'd']);
    expect(tutte).toEqual(copia);
    expect(() => ordineConArea(tutte, ['x', 'a'])).toThrow();
    expect(() => ordineConArea(tutte, ['a', 'a'])).toThrow();
  });
  it('testoEliminata', () => {
    expect(testoEliminata('X', 0)).toBe('«X» eliminata.');
    expect(testoEliminata('X', 1)).toBe('«X» eliminata: il suo turno resta nello storico.');
    expect(testoEliminata('X', 1200)).toBe('«X» eliminata: i suoi 1.200 turni restano nello storico.');
    expect(testoEliminata('X', 0, false)).toBe('«X» eliminato.');
    expect(testoEliminata('X', 1, false)).toBe('«X» eliminato: il suo turno resta nello storico.');
    expect(testoEliminata('X', 840, false)).toBe('«X» eliminato: i suoi 840 turni restano nello storico.');
  });
  it('testoMansioneEliminata', () => {
    expect(testoMansioneEliminata('Istruttori', 4, 840)).toBe('«Istruttori» eliminata con le sue 4 postazioni: i suoi 840 turni restano nello storico.');
    expect(testoMansioneEliminata('Istruttori', 1, 1)).toBe('«Istruttori» eliminata con la sua postazione: il suo turno resta nello storico.');
    expect(testoMansioneEliminata('Istruttori', 2, 0)).toBe('«Istruttori» eliminata con le sue 2 postazioni.');
    expect(testoMansioneEliminata('Istruttori', 0, 3)).toBe('«Istruttori» eliminata: i suoi 3 turni restano nello storico.');
  });
});

describe('chi resta senza gruppi', () => {
  it('rigaSenzaGruppi: singolare, plurale, nessuno', () => {
    expect(rigaSenzaGruppi(['Paola Rossi'])).toBe('Paola Rossi resterà senza gruppi e non vedrà più le ore dello staff.');
    expect(rigaSenzaGruppi(['Paola Rossi', 'Luca Neri'])).toBe('Paola Rossi e Luca Neri resteranno senza gruppi e non vedranno più le ore dello staff.');
    expect(rigaSenzaGruppi(['A', 'B', 'C'])).toBe('A, B e C resteranno senza gruppi e non vedranno più le ore dello staff.');
    expect(rigaSenzaGruppi([])).toBe('');
    expect(rigaSenzaGruppi(undefined)).toBe('');
  });
  it('conseguenzeConSenzaGruppi aggiunge la riga in coda solo se ci sono nomi', () => {
    expect(conseguenzeConSenzaGruppi(['uno'], ['Paola Rossi'])).toEqual(['uno', 'Paola Rossi resterà senza gruppi e non vedrà più le ore dello staff.']);
    expect(conseguenzeConSenzaGruppi(['uno'], [])).toEqual(['uno']);
    expect(conseguenzeConSenzaGruppi(['uno'], undefined)).toEqual(['uno']);
  });
  it('coordinatoriCheRestanoSenzaGruppi: tolti qui e non coordinatori altrove', () => {
    expect(coordinatoriCheRestanoSenzaGruppi(['a', 'b', 'c'], ['a'], ['c'])).toEqual(['b']);
    expect(coordinatoriCheRestanoSenzaGruppi(['a'], ['a'], [])).toEqual([]);
    expect(coordinatoriCheRestanoSenzaGruppi([], [], [])).toEqual([]);
  });
});

describe('«Mansioni e tariffe» nel menu', () => {
  const con = (...permessi: string[]) => {
    sessione.utente = { accountId: 'a', personaId: 'p', email: 'x@example.test', nome: 'A', cognome: 'B', ruoli: [], permessi, admin: false, deveCambiarePassword: false } as never;
    return sessione.puo(...PERMESSI_MANSIONI);
  };
  it('si vede con ANAGRAFICHE_STAFF o con la sola PIANIFICAZIONE, non con altro', () => {
    expect(con('ANAGRAFICHE_STAFF')).toBe(true);
    expect(con('PIANIFICAZIONE')).toBe(true);
    expect(con('TURNI')).toBe(false);
    sessione.utente = null;
  });
});
