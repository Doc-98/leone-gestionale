import { describe, expect, it } from 'vitest';
import { apriGruppo, AVVISO_POSTA, eAltre, ENTRO_PARTENZA, ENTRO_SCADENZE, notaSelezione, RIGHE_VISIBILI, quanteScadenze, scadenzeSelezionate } from './scadenze';

describe('scadenze', () => {
  it('«entro» ha tre scelte e la partenza è tra quelle', () => {
    expect(ENTRO_SCADENZE).toEqual([7, 30, 60]);
    expect(ENTRO_SCADENZE).toContain(ENTRO_PARTENZA);
  });
});

describe('scadenze – lingua', () => {
  it('il conto della selezione usa il plurale giusto e il genere', () => {
    expect(scadenzeSelezionate(1)).toBe('1 scadenza selezionata');
    expect(scadenzeSelezionate(3)).toBe('3 scadenze selezionate');
    expect(scadenzeSelezionate(1200)).toBe('1.200 scadenze selezionate');
  });
  it('la nota dice quante hanno l\'email e che le altre vanno chiamate', () => {
    expect(notaSelezione(3, 3)).toBe("3 con l'email");
    expect(notaSelezione(3, 2)).toBe("2 con l'email · l'altra va chiamata");
    expect(notaSelezione(4, 2)).toBe("2 con l'email · le altre vanno chiamate");
    expect(notaSelezione(2, 1)).toBe("1 con l'email · l'altra va chiamata");
    expect(notaSelezione(2, 0)).toBe('Nessun promemoria possibile: vanno chiamate');
    expect(notaSelezione(1, 0)).toBe('Nessun promemoria possibile: va chiamata');
  });
  it('«e un\'altra» e non «e altre 1»', () => {
    expect(eAltre(1)).toBe("e un'altra");
    expect(eAltre(4)).toBe('e altre 4');
    expect(quanteScadenze(1)).toBe('1 scadenza');
    expect(quanteScadenze(2)).toBe('2 scadenze');
  });
  it('il pulsante del gruppo dice cosa fa, senza «gg» né «altre N di N»', () => {
    expect(apriGruppo(false, 38)).toBe('Mostra tutte le 38');
    expect(apriGruppo(true, 38)).toBe(`Solo le prime ${RIGHE_VISIBILI}`);
  });
  it('l\'avviso della posta ha due righe con l\'attacco prima dei due punti', () => {
    const righe = AVVISO_POSTA.split('\n');
    expect(righe).toHaveLength(2);
    righe.forEach((r) => expect(r).toMatch(/^[^:]+:\s/));
  });
});
