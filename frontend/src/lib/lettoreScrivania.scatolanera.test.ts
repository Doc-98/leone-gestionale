import { afterEach, describe, expect, it, vi } from 'vitest';
import { ascoltaLettoreNfc, avviaLettoreNfc, fermaLettoreNfc, lettoriNfc, nelProgramma, statoLettoreNfc } from './dispositivi';
import { creaCatturaTastiera, invertiByteCodice } from './lettoreScrivania';

// Test in scatola nera dal brief docs/brief/lettore-nfc-desktop.md e ADR 0037.

describe('invertiByteCodice', () => {
  it('inverte a coppie di byte', () => {
    expect(invertiByteCodice('04A1B2C3')).toBe('C3B2A104');
    expect(invertiByteCodice('04112233445566')).toBe('66554433221104');
  });
  it('è un\'involuzione', () => {
    expect(invertiByteCodice(invertiByteCodice('04A1B2C3'))).toBe('04A1B2C3');
  });
  it('lunghezza dispari o non esadecimale: invariato', () => {
    expect(invertiByteCodice('04A1B')).toBe('04A1B');
    expect(invertiByteCodice('ZZXX')).toBe('ZZXX');
    expect(invertiByteCodice('04A1B2G3')).toBe('04A1B2G3');
  });
  it('stringa vuota: invariata', () => {
    expect(invertiByteCodice('')).toBe('');
  });
});

function prova(opzioni: Parameters<typeof creaCatturaTastiera>[1] = {}) {
  let t = 1_000_000;
  const codici: string[] = [];
  const c = creaCatturaTastiera((x) => codici.push(x), { adesso: () => t, ...opzioni });
  const tasto = (key: string, extra: Record<string, unknown> = {}) => c.gestisci({ key, ...extra });
  const scrivi = (testo: string, delta: number, extra: Record<string, unknown> = {}) => {
    for (const ch of testo) {
      tasto(ch, extra);
      t += delta;
    }
  };
  return { codici, tasto, scrivi, avanza: (ms: number) => (t += ms), c };
}

describe('cattura tastiera', () => {
  it('raffica decimale a 10 cifre + Enter emette il codice normalizzato', () => {
    const p = prova();
    p.scrivi('0983503556', 15);
    p.tasto('Enter');
    expect(p.codici).toEqual(['3A9F12C4']);
  });
  it('raffica esadecimale emessa maiuscola', () => {
    const p = prova();
    p.scrivi('04a1b2c3', 10);
    p.tasto('Enter');
    expect(p.codici).toEqual(['04A1B2C3']);
  });
  it('digitazione umana lenta (120 ms) ignorata', () => {
    const p = prova();
    p.scrivi('0983503556', 120);
    p.tasto('Enter');
    expect(p.codici).toEqual([]);
  });
  it('sequenza troppo corta ignorata', () => {
    const p = prova();
    p.scrivi('AB', 10);
    p.tasto('Enter');
    expect(p.codici).toEqual([]);
  });
  it('lunghezza minima: 3 ignorato, 4 accettato', () => {
    const p = prova();
    p.scrivi('ABC', 10);
    p.tasto('Enter');
    p.avanza(5000);
    p.scrivi('ABCD', 10);
    p.tasto('Enter');
    expect(p.codici).toEqual(['ABCD']);
  });
  it('oltre 32 caratteri non emette', () => {
    const p = prova();
    p.scrivi('A'.repeat(33), 5);
    p.tasto('Enter');
    expect(p.codici).toEqual([]);
  });
  it('Enter senza raffica non emette', () => {
    const p = prova();
    p.tasto('Enter');
    expect(p.codici).toEqual([]);
  });
  it('Ctrl+V, Alt, Meta ignorati', () => {
    const p = prova();
    p.scrivi('ABCDEF', 10, { ctrlKey: true });
    p.tasto('Enter');
    p.scrivi('ABCDEF', 10, { altKey: true });
    p.tasto('Enter');
    p.scrivi('ABCDEF', 10, { metaKey: true });
    p.tasto('Enter');
    expect(p.codici).toEqual([]);
  });
  it('raffica dentro input/textarea/select/contentEditable ignorata', () => {
    for (const target of [
      { tagName: 'INPUT' },
      { tagName: 'TEXTAREA' },
      { tagName: 'SELECT' },
      { tagName: 'DIV', isContentEditable: true },
    ]) {
      const p = prova();
      p.scrivi('04A1B2C3', 10, { target });
      p.tasto('Enter', { target });
      expect(p.codici, JSON.stringify(target)).toEqual([]);
    }
  });
  it('fuori dai campi (body/div) funziona', () => {
    const p = prova();
    p.scrivi('04A1B2C3', 10, { target: { tagName: 'DIV' } });
    p.tasto('Enter', { target: { tagName: 'DIV' } });
    expect(p.codici).toEqual(['04A1B2C3']);
  });
  it('Shift e tasti non carattere non rompono la raffica', () => {
    const p = prova();
    p.scrivi('04A1', 10);
    p.tasto('Shift');
    p.scrivi('B2C3', 10);
    p.tasto('Enter');
    expect(p.codici).toEqual(['04A1B2C3']);
  });
  it('debounce: stesso codice entro 2500 ms scartato', () => {
    const p = prova();
    p.scrivi('04A1B2C3', 10);
    p.tasto('Enter');
    p.avanza(1000);
    p.scrivi('04A1B2C3', 10);
    p.tasto('Enter');
    expect(p.codici).toEqual(['04A1B2C3']);
  });
  it('debounce: codice diverso entro 2500 ms accettato subito', () => {
    const p = prova();
    p.scrivi('04A1B2C3', 10);
    p.tasto('Enter');
    p.avanza(500);
    p.scrivi('11223344', 10);
    p.tasto('Enter');
    expect(p.codici).toEqual(['04A1B2C3', '11223344']);
  });
  it('debounce: stesso codice dopo 2500 ms accettato di nuovo', () => {
    const p = prova();
    p.scrivi('04A1B2C3', 10);
    p.tasto('Enter');
    p.avanza(2600);
    p.scrivi('04A1B2C3', 10);
    p.tasto('Enter');
    expect(p.codici).toEqual(['04A1B2C3', '04A1B2C3']);
  });
  it('una pausa lunga azzera il buffer: non si fonde con i tasti precedenti', () => {
    const p = prova();
    p.scrivi('04A1', 10);
    p.avanza(500);
    p.scrivi('B2C3', 10);
    p.tasto('Enter');
    expect(p.codici).not.toContain('04A1B2C3');
  });
  it('azzera() scarta il buffer', () => {
    const p = prova();
    p.scrivi('04A1B2C3', 10);
    p.c.azzera();
    p.tasto('Enter');
    expect(p.codici).toEqual([]);
  });
  it('rispetta le opzioni (maxIntervalloMs, minLunghezza)', () => {
    const p = prova({ maxIntervalloMs: 200, minLunghezza: 6 });
    p.scrivi('04A1B2', 150);
    p.tasto('Enter');
    p.avanza(5000);
    p.scrivi('04A1B', 10);
    p.tasto('Enter');
    expect(p.codici).toEqual(['04A1B2']);
  });
});

describe('wrapper dispositivi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fuori da Tauri: nessuna chiamata, valori neutri', async () => {
    expect(nelProgramma()).toBe(false);
    expect(await lettoriNfc()).toEqual([]);
    expect(await statoLettoreNfc()).toBeNull();
    expect(await avviaLettoreNfc('X', 'invertito')).toBeNull();
    expect(await fermaLettoreNfc()).toBeNull();
    const smetti = await ascoltaLettoreNfc(() => {});
    expect(() => smetti()).not.toThrow();
  });

  it('dentro Tauri: invoca i comandi autorizzati con i parametri del brief', async () => {
    const invoke = vi.fn(async () => ({ attivo: true }));
    vi.stubGlobal('window', { __TAURI__: { core: { invoke } } });
    await lettoriNfc();
    await statoLettoreNfc();
    await avviaLettoreNfc('ACR122U', 'invertito');
    await fermaLettoreNfc();
    const nomi = (invoke.mock.calls as unknown as unknown[][]).map((c) => c[0]);
    expect(nomi).toEqual(['lettori_nfc', 'stato_lettore_nfc', 'avvia_lettore_nfc', 'ferma_lettore_nfc']);
    expect((invoke.mock.calls as unknown as unknown[][])[2][1]).toMatchObject({ lettore: 'ACR122U', ordineByte: 'invertito' });
  });

  it('avvia senza lettore: ordine standard di default', async () => {
    const invoke = vi.fn(async () => ({}));
    vi.stubGlobal('window', { __TAURI__: { core: { invoke } } });
    await avviaLettoreNfc();
    const args = (invoke.mock.calls as unknown as unknown[][])[0][1] as Record<string, unknown>;
    expect(args.ordineByte).toBe('standard');
    expect(args.lettore ?? null).toBeNull();
  });

  it('ascolta gli eventi nfc-lettura e nfc-stato e permette di smettere', async () => {
    const gestori = new Map<string, (e: { payload: unknown }) => void>();
    const off = vi.fn();
    const listen = vi.fn(async (nome: string, f: (e: { payload: unknown }) => void) => {
      gestori.set(nome, f);
      return off;
    });
    vi.stubGlobal('window', { __TAURI__: { core: { invoke: vi.fn() }, event: { listen } } });
    const lett = vi.fn();
    const stato = vi.fn();
    const smetti = await ascoltaLettoreNfc(lett, stato);
    gestori.get('nfc-lettura')!({ payload: { codice: '04A1B2C3', lettore: 'L', istante: 'i' } });
    gestori.get('nfc-stato')!({ payload: { attivo: true } });
    expect(lett).toHaveBeenCalledWith({ codice: '04A1B2C3', lettore: 'L', istante: 'i' });
    expect(stato).toHaveBeenCalledWith({ attivo: true });
    smetti();
    expect(off).toHaveBeenCalledTimes(2);
  });
});
