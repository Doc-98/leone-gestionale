import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ascoltaLettoreNfc,
  avviaLettoreNfc,
  cambiaServer,
  cercaAggiornamento,
  fermaLettoreNfc,
  infoProgramma,
  installaAggiornamento,
  lettoriNfc,
  nelProgramma,
  statoLettoreNfc,
} from './dispositivi';

/** Nel browser queste funzioni non fanno niente; nel programma per Windows chiamano i comandi di Tauri. */
function nelProgrammaFinto(risposte: Record<string, unknown> = {}) {
  const invoke = vi.fn(async (comando: string, _args?: Record<string, unknown>) => {
    const r = risposte[comando];
    if (r instanceof Error) throw r;
    return r;
  });
  const ascoltatori = new Map<string, (e: { payload: unknown }) => void>();
  const listen = vi.fn(async (evento: string, fn: (e: { payload: unknown }) => void) => {
    ascoltatori.set(evento, fn);
    return () => {
      ascoltatori.delete(evento);
    };
  });
  vi.stubGlobal('window', { __TAURI__: { core: { invoke }, event: { listen } } });
  return { invoke, listen, ascoltatori };
}

afterEach(() => vi.unstubAllGlobals());

describe('nel browser', () => {
  it('non è il programma e non chiama niente', async () => {
    vi.stubGlobal('window', {});
    expect(nelProgramma()).toBe(false);
    expect(await infoProgramma()).toBeNull();
    expect(await cercaAggiornamento()).toBeNull();
    await expect(cambiaServer()).resolves.toBeUndefined();
    await expect(installaAggiornamento()).resolves.toBeUndefined();
    expect(await lettoriNfc()).toEqual([]);
    expect(await statoLettoreNfc()).toBeNull();
    expect(await avviaLettoreNfc()).toBeNull();
    expect(await fermaLettoreNfc()).toBeNull();
    const smetti = await ascoltaLettoreNfc(() => {});
    expect(() => smetti()).not.toThrow();
  });
});

describe('nel programma per Windows', () => {
  it('chiede versione, aggiornamenti e i comandi del programma', async () => {
    const { invoke } = nelProgrammaFinto({
      informazioni: { versione: '0.2.4', sistema: 'windows' },
      cerca_aggiornamento: { versione: '0.2.5', attuale: '0.2.4', note: null },
    });
    expect(nelProgramma()).toBe(true);
    expect(await infoProgramma()).toEqual({ versione: '0.2.4', sistema: 'windows' });
    expect(await cercaAggiornamento()).toMatchObject({ versione: '0.2.5' });
    await cambiaServer();
    await installaAggiornamento();
    expect(invoke.mock.calls.map((c) => c[0])).toEqual(['informazioni', 'cerca_aggiornamento', 'torna_all_avvio', 'installa_aggiornamento']);
  });

  it('se il programma non sa dire la versione, la pagina di accesso va avanti senza', async () => {
    nelProgrammaFinto({ informazioni: new Error('comando sconosciuto') });
    expect(await infoProgramma()).toBeNull();
  });

  it('espone i comandi e gli eventi del lettore NFC PC/SC', async () => {
    const statoAttivo = {
      attivo: true,
      lettore: 'ACS ACR122U PICC Interface 0',
      lettori: ['ACS ACR122U PICC Interface 0'],
      ordineByte: 'invertito',
      ultimoCodice: null,
      errore: null,
    };
    const { invoke, ascoltatori } = nelProgrammaFinto({
      lettori_nfc: ['ACS ACR122U PICC Interface 0'],
      stato_lettore_nfc: { ...statoAttivo, attivo: false },
      avvia_lettore_nfc: statoAttivo,
      ferma_lettore_nfc: { ...statoAttivo, attivo: false },
    });

    expect(await lettoriNfc()).toEqual(['ACS ACR122U PICC Interface 0']);
    expect(await statoLettoreNfc()).toMatchObject({ attivo: false });
    expect(await avviaLettoreNfc('ACS ACR122U PICC Interface 0', 'invertito')).toEqual(statoAttivo);
    expect(invoke).toHaveBeenCalledWith('avvia_lettore_nfc', {
      lettore: 'ACS ACR122U PICC Interface 0',
      ordineByte: 'invertito',
    });
    expect(await fermaLettoreNfc()).toMatchObject({ attivo: false });

    const letti: string[] = [];
    const stati: boolean[] = [];
    const smetti = await ascoltaLettoreNfc(
      (ev) => letti.push(ev.codice),
      (st) => stati.push(st.attivo),
    );
    ascoltatori.get('nfc-lettura')?.({ payload: { codice: 'C3B2A104', lettore: 'ACS ACR122U', istante: '2026-04-14T10:00:00Z' } });
    ascoltatori.get('nfc-stato')?.({ payload: statoAttivo });
    expect(letti).toEqual(['C3B2A104']);
    expect(stati).toEqual([true]);

    smetti();
    expect(ascoltatori.size).toBe(0);
  });
});
