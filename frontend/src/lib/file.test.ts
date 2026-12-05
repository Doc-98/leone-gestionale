// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ambiente } from './ambiente.svelte';
import { nomeFile, periodoFile, prefissoFile, scarica, scaricaTesto, testoCsv } from './file';

afterEach(() => {
  vi.restoreAllMocks();
  ambiente.societa = '';
});

describe('scarica', () => {
  it('clicca un link nascosto con l\'indirizzo dato e poi lo toglie dalla pagina', () => {
    const visti: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      visti.push(this.getAttribute('href') ?? '');
      expect(document.body.contains(this)).toBe(true);
    });
    scarica('/api/riepilogo/csv?mese=2026-09');
    expect(visti).toEqual(['/api/riepilogo/csv?mese=2026-09']);
    expect(document.querySelector('a[href^="/api/riepilogo"]')).toBeNull();
  });
});

describe('prefissoFile (ADR 0034)', () => {
  it('prende la prima parola, minuscola', () => {
    expect(prefissoFile('Leone XIII Sport')).toBe('leone');
  });
  it('toglie gli accenti', () => {
    expect(prefissoFile('Società Nuoto Rho')).toBe('societa');
    expect(prefissoFile('Àncora Più')).toBe('ancora');
  });
  it('tiene solo lettere e cifre', () => {
    expect(prefissoFile("L'Aquila Nuoto")).toBe('laquila');
    expect(prefissoFile('A.S.D. Delfino')).toBe('asd');
    expect(prefissoFile('Club-80 Sport')).toBe('club80');
  });
  it('ignora gli spazi in testa', () => {
    expect(prefissoFile('   Delfino   Blu')).toBe('delfino');
  });
  it('senza nome (vuoto, spazi, null, solo simboli) è «gestionale»', () => {
    expect(prefissoFile('')).toBe('gestionale');
    expect(prefissoFile('   ')).toBe('gestionale');
    expect(prefissoFile(null)).toBe('gestionale');
    expect(prefissoFile(undefined)).toBe('gestionale');
    expect(prefissoFile('&&& Club')).toBe('gestionale');
  });
});

describe('periodoFile', () => {
  it('un mese resta AAAA-MM', () => {
    expect(periodoFile('2026-11')).toBe('2026-11');
  });
  it('un giorno', () => {
    expect(periodoFile('2026-11-05')).toBe('2026-11-05');
  });
  it('due giorni uniti da «_»', () => {
    expect(periodoFile('2026-11-01', '2026-11-15')).toBe('2026-11-01_2026-11-15');
  });
  it('lo stesso giorno, o la seconda data assente: un giorno solo', () => {
    expect(periodoFile('2026-11-05', '2026-11-05')).toBe('2026-11-05');
    expect(periodoFile('2026-11-05', null)).toBe('2026-11-05');
    expect(periodoFile('2026-11-05', '')).toBe('2026-11-05');
  });
  it('le date al contrario si rimettono in ordine', () => {
    expect(periodoFile('2026-11-15', '2026-11-01')).toBe('2026-11-01_2026-11-15');
  });
});

describe('nomeFile', () => {
  it('i casi del contratto', () => {
    expect(nomeFile('incassi', '2026-11', 'csv', 'Leone XIII Sport')).toBe('leone-incassi-2026-11.csv');
    expect(nomeFile('incassi-chiusure', periodoFile('2026-11-01', '2026-11-15'), 'csv', 'Leone XIII Sport')).toBe('leone-incassi-chiusure-2026-11-01_2026-11-15.csv');
    expect(nomeFile('scadenze', '2026-12-05', 'csv', 'Leone XIII Sport')).toBe('leone-scadenze-2026-12-05.csv');
    expect(nomeFile('ore', '2026-11', 'zip', 'Leone XIII Sport')).toBe('leone-ore-2026-11.zip');
    expect(nomeFile('ore-riepilogo', '2026-11', '.csv', 'Leone XIII Sport')).toBe('leone-ore-riepilogo-2026-11.csv');
  });
  it('senza società usa «gestionale»', () => {
    expect(nomeFile('incassi', '2026-11-05', 'csv', '')).toBe('gestionale-incassi-2026-11-05.csv');
    expect(nomeFile('incassi', '2026-11-05', 'csv', null)).toBe('gestionale-incassi-2026-11-05.csv');
  });
  it('il nome della società viene dall\'ambiente di pagina', () => {
    ambiente.societa = 'Società Nuoto Rho';
    expect(nomeFile('incassi', '2026-11-05', 'csv')).toBe('societa-incassi-2026-11-05.csv');
  });
});

describe('testoCsv', () => {
  it('inizia con il BOM UTF-8', () => {
    expect(testoCsv([['a']]).charCodeAt(0)).toBe(0xfeff);
  });
  it('separa con «;», racchiude in virgolette e va a capo con \\r\\n', () => {
    expect(testoCsv([['Data', 'Importo'], ['2026-11-05', '12,50']])).toBe('\uFEFF"Data";"Importo"\r\n"2026-11-05";"12,50"');
  });
  it('raddoppia le virgolette e tiene «;» e a capo dentro il valore', () => {
    expect(testoCsv([['Il "Delfino"; blu', 'a\nb']])).toBe('\uFEFF"Il ""Delfino""; blu";"a\nb"');
  });
  it('null e undefined sono vuoti, i numeri sono scritti come sono', () => {
    expect(testoCsv([[null, undefined, 3, 0]])).toBe('\uFEFF"";"";"3";"0"');
  });
  it('senza righe c\'è solo il BOM', () => {
    expect(testoCsv([])).toBe('\uFEFF');
  });
});

describe('scaricaTesto', () => {
  it('scarica il testo con il nome dato e toglie il link e l\'indirizzo temporaneo', async () => {
    const creato = vi.fn(() => 'blob:prova');
    const revocato = vi.fn();
    Object.assign(URL, { createObjectURL: creato, revokeObjectURL: revocato });
    const visti: { href: string | null; download: string | null }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      visti.push({ href: this.getAttribute('href'), download: this.getAttribute('download') });
    });
    scaricaTesto('leone-incassi-2026-11.csv', testoCsv([['a']]));
    expect(visti).toEqual([{ href: 'blob:prova', download: 'leone-incassi-2026-11.csv' }]);
    const blob = (creato.mock.calls[0] as unknown as [Blob])[0];
    expect(blob.type).toBe('text/csv;charset=utf-8');
    // Blob.text() toglie il BOM: si guardano i byte (EF BB BF, poi «"a"»)
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([0xef, 0xbb, 0xbf, 0x22, 0x61, 0x22]);
    expect(revocato).toHaveBeenCalledWith('blob:prova');
    expect(document.querySelector('a[download]')).toBeNull();
  });
});
