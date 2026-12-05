import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Abbonamento, type Braccialetto, type MetodoPagamento, type SchedaCliente, type StatoCreditiBraccialetto } from '../../lib/api';
import { iso } from '../../lib/date';
import { lettoreTelefono } from '../../lib/lettore.svelte';
import FoglioAnagrafica from './FoglioAnagrafica.svelte';
import FoglioAssegnaBraccialetto from './FoglioAssegnaBraccialetto.svelte';
import FoglioRiconsegna from './FoglioRiconsegna.svelte';
import FoglioTermina from './FoglioTermina.svelte';

const nfc = vi.hoisted(() => ({ leggi: vi.fn() }));
vi.mock('../../lib/nfc', async (originale) => ({
  ...(await originale<typeof import('../../lib/nfc')>()),
  nfcDisponibile: () => true,
  leggiConNfc: nfc.leggi,
}));

const oggi = iso(new Date());
/** Un `salva` finto: fa l'azione e registra il «fatto» (anche quando dipende dall'esito). */
function salvaFinto() {
  const fatti: string[] = [];
  const salva = vi.fn(async (azione: () => Promise<unknown>, fatto: string | ((e: never) => string)) => {
    const esito = await azione();
    fatti.push(typeof fatto === 'function' ? fatto(esito as never) : fatto);
    return esito;
  });
  return { salva, fatti };
}
beforeEach(() => nfc.leggi.mockReset());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const abbonamento = { id: 'ab1', tipo: 'CORSO', corso: 'Nuoto base', ingressi: null } as Abbonamento;

describe('FoglioTermina', () => {
  const principale = () => screen.getByRole('button', { name: "Termina l'abbonamento" });

  it('con il recesso (di base) chiama terminaAbbonamento con id, oggi, recesso e nessuna scelta', async () => {
    vi.spyOn(api, 'recesso').mockResolvedValue(undefined);
    const termina = vi.spyOn(api, 'terminaAbbonamento').mockResolvedValue({ annullato: 0, rimborso: null });
    const { salva, fatti } = salvaFinto();
    render(FoglioTermina, { props: { abbonamento, salva: salva as never, chiudi: vi.fn() } });
    await waitFor(() => expect(principale()).toBeEnabled());
    await fireEvent.click(principale());
    await waitFor(() => expect(termina).toHaveBeenCalledWith('ab1', oggi, true, null));
    expect(fatti).toEqual(['Abbonamento terminato oggi.']);
  });

  it('senza recesso: recesso falso, e il «fatto» è quello semplice', async () => {
    vi.spyOn(api, 'recesso').mockResolvedValue(undefined);
    const termina = vi.spyOn(api, 'terminaAbbonamento').mockResolvedValue({ annullato: 40, rimborso: null });
    const { salva, fatti } = salvaFinto();
    render(FoglioTermina, { props: { abbonamento, salva: salva as never, chiudi: vi.fn() } });
    await fireEvent.click(screen.getByRole('switch', { name: 'Recesso' }));
    await fireEvent.click(principale());
    await waitFor(() => expect(termina).toHaveBeenCalledWith('ab1', oggi, false, null));
    expect(fatti).toEqual(['Abbonamento terminato oggi.']);
  });

  it('se il rimborso è a scelta si sceglie dove va: borsellino di base, denaro se scelto', async () => {
    vi.spyOn(api, 'recesso').mockResolvedValue({ base: 100, percentuale: 50, importo: 50, modo: 'A_SCELTA', finoAl: null });
    const termina = vi.spyOn(api, 'terminaAbbonamento').mockResolvedValue({ annullato: 0, rimborso: { base: 100, percentuale: 50, importo: 50, modo: 'DENARO', finoAl: null } });
    const { salva, fatti } = salvaFinto();
    render(FoglioTermina, { props: { abbonamento, salva: salva as never, chiudi: vi.fn() } });
    const dove = await screen.findByRole('group', { name: 'Dove va il rimborso' });
    await fireEvent.click(within(dove).getByRole('button', { name: 'In denaro' }));
    await fireEvent.click(principale());
    await waitFor(() => expect(termina).toHaveBeenCalledWith('ab1', oggi, true, 'DENARO'));
    expect(fatti[0]).toMatch(/^Abbonamento terminato oggi con il recesso: .* da restituire in denaro\.$/);
  });

  it('se il calcolo non arriva: «Rimborso non calcolato» e il pulsante «Riprova» (che ricalcola)', async () => {
    const recesso = vi.spyOn(api, 'recesso').mockRejectedValueOnce(new Error('no')).mockResolvedValue(undefined);
    render(FoglioTermina, { props: { abbonamento, salva: salvaFinto().salva as never, chiudi: vi.fn() } });
    expect(await screen.findByText('Rimborso non calcolato')).toBeInTheDocument();
    expect(screen.queryByText(/riprova/)).toBeNull(); // il «riprova» è il pulsante, non il testo
    await fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
    expect(await screen.findByText('Niente da rimborsare')).toBeInTheDocument();
    expect(recesso).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'Riprova' })).toBeNull();
  });

  it('durante il calcolo con il recesso acceso il principale è disabilitato; senza recesso no', async () => {
    vi.spyOn(api, 'recesso').mockReturnValue(new Promise(() => {}));
    render(FoglioTermina, { props: { abbonamento, salva: salvaFinto().salva as never, chiudi: vi.fn() } });
    expect(principale()).toBeDisabled();
    await fireEvent.click(screen.getByRole('switch', { name: 'Recesso' }));
    expect(principale()).toBeEnabled();
  });
});

describe('un foglio che sta salvando', () => {
  it('non si chiude con Esc, né dal velo né da «Chiudi»; se il salvataggio fallisce l\'errore è ancora nel foglio', async () => {
    let fallisci: (e: unknown) => void = () => {};
    vi.spyOn(api, 'recesso').mockResolvedValue(undefined);
    const salva = vi.fn(() => new Promise<never>((_, no) => { fallisci = no; }));
    const chiudi = vi.fn();
    render(FoglioTermina, { props: { abbonamento, salva: salva as never, chiudi } });
    await waitFor(() => expect(screen.getByRole('button', { name: "Termina l'abbonamento" })).toBeEnabled());
    await fireEvent.click(screen.getByRole('button', { name: "Termina l'abbonamento" }));
    await fireEvent.keyDown(window, { key: 'Escape' });
    await fireEvent.click(document.querySelector('.velo')!);
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(chiudi).not.toHaveBeenCalled();
    fallisci(new Error('Non si può terminare: prova.\nRiprova: tra poco.'));
    expect(await screen.findByTestId('messaggio')).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(chiudi).toHaveBeenCalledTimes(1);
  });
});

describe('FoglioAssegnaBraccialetto', () => {
  it("l'ascolto del telefono parte all'apertura e si toglie alla chiusura; il codice arriva nel campo", () => {
    const stop = vi.fn();
    let gestore: (c: string) => void = () => {};
    const ascolta = vi.spyOn(lettoreTelefono, 'ascolta').mockImplementation((g) => { gestore = g; return stop; });
    const { unmount } = render(FoglioAssegnaBraccialetto, { props: { personaId: 'p1', regole: null, salva: salvaFinto().salva as never, chiudi: vi.fn() } });
    expect(ascolta).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
    gestore('AB12CD34');
    return waitFor(() => expect(screen.getByLabelText('Codice del braccialetto')).toHaveValue('AB12CD34')).then(() => {
      unmount();
      expect(stop).toHaveBeenCalledTimes(1);
    });
  });

  it('un doppio tocco su «Leggi con NFC» avvia un solo lettore; chiudendo il foglio la lettura si ferma', async () => {
    let segnale: AbortSignal | undefined;
    nfc.leggi.mockImplementation((_: unknown, s: AbortSignal) => { segnale = s; return Promise.resolve(); });
    const { unmount } = render(FoglioAssegnaBraccialetto, { props: { personaId: 'p1', regole: null, salva: salvaFinto().salva as never, chiudi: vi.fn() } });
    const nfcBtn = screen.getByRole('button', { name: 'Leggi con NFC' });
    await fireEvent.click(nfcBtn);
    await fireEvent.click(nfcBtn);
    expect(nfc.leggi).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Avvicina…' })).toBeDisabled();
    expect(segnale!.aborted).toBe(false);
    unmount();
    expect(segnale!.aborted).toBe(true);
  });

  it('un codice letto dall\'NFC finisce nel campo e ferma la lettura; se l\'NFC non parte l\'errore sta nel foglio', async () => {
    let segnale: AbortSignal | undefined;
    nfc.leggi.mockImplementationOnce(async (suCodice: (c: string) => void, s: AbortSignal) => { segnale = s; setTimeout(() => suCodice('0A1B2C3D'), 0); });
    render(FoglioAssegnaBraccialetto, { props: { personaId: 'p1', regole: null, salva: salvaFinto().salva as never, chiudi: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: 'Leggi con NFC' }));
    await waitFor(() => expect(screen.getByLabelText('Codice del braccialetto')).toHaveValue('0A1B2C3D'));
    expect(segnale!.aborted).toBe(true);
    expect(screen.getByRole('button', { name: 'Leggi con NFC' })).toBeEnabled();
    nfc.leggi.mockRejectedValueOnce(new Error('no'));
    await fireEvent.click(screen.getByRole('button', { name: 'Leggi con NFC' }));
    expect(await screen.findByTestId('messaggio')).toHaveTextContent("L'NFC non parte");
  });
});

describe('FoglioRiconsegna', () => {
  const braccialetto = { id: 'b1', codice: 'AB12CD34' } as Braccialetto;
  const contanti = { id: 'm1', nome: 'Contanti', borsellino: false, attivo: true } as MetodoPagamento;
  const principale = () => screen.getByRole('button', { name: 'Registra la riconsegna' });

  it('il payload: cauzione in denaro con il primo metodo, niente crediti se non è l\'ultimo braccialetto', async () => {
    const riconsegna = vi.spyOn(api, 'riconsegnaBraccialetto').mockResolvedValue({ cauzione: 5, modoCauzione: 'DENARO', crediti: 0, valoreCrediti: 0, modoCrediti: null });
    const { salva, fatti } = salvaFinto();
    render(FoglioRiconsegna, { props: { braccialetto, regole: null, metodi: [contanti], chip: null, ultimoAttivo: false, salva: salva as never, chiudi: vi.fn() } });
    await fireEvent.click(principale());
    await waitFor(() => expect(riconsegna).toHaveBeenCalledWith('b1', { cauzione: 'DENARO', crediti: null, metodoId: 'm1' }));
    expect(fatti[0]).toMatch(/^AB12CD34 riconsegnato: cauzione di .* restituita in denaro\.$/);
  });

  it('cauzione trattenuta: nessun metodo nel payload', async () => {
    const riconsegna = vi.spyOn(api, 'riconsegnaBraccialetto').mockResolvedValue({ cauzione: 0, modoCauzione: 'TRATTIENI', crediti: 0, valoreCrediti: 0, modoCrediti: null });
    render(FoglioRiconsegna, { props: { braccialetto, regole: null, metodi: [contanti], chip: null, ultimoAttivo: false, salva: salvaFinto().salva as never, chiudi: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: 'Trattenuta' }));
    await fireEvent.click(principale());
    await waitFor(() => expect(riconsegna).toHaveBeenCalledWith('b1', { cauzione: 'TRATTIENI', crediti: null, metodoId: null }));
  });

  it('con i crediti sul braccialetto da leggere il principale è disabilitato', () => {
    const chip = { sulBraccialetto: true, formato: 'x', nomeFormato: 'x', pronto: true, nota: '', accesso: null } as StatoCreditiBraccialetto;
    render(FoglioRiconsegna, { props: { braccialetto, regole: { cauzioneRiconsegna: 'A_SCELTA', creditiRiconsegna: true } as never, metodi: [contanti], chip, ultimoAttivo: true, salva: salvaFinto().salva as never, chiudi: vi.fn() } });
    expect(principale()).toBeDisabled();
  });
});

describe('FoglioAnagrafica', () => {
  const cliente = {
    persona: { id: 'p1', nome: 'Elia', cognome: 'Prova', dataNascita: '1990-05-04', eta: 36 },
    anagrafica: { nome: 'Elia', cognome: 'Prova', dataNascita: '1990-05-04', sesso: 'M', luogoNascita: null, codiceFiscale: null, indirizzo: null, cap: null, citta: null, provincia: null, nazione: null, note: null },
    contatti: { email: 'elia@esempio.test', telefono: null },
  } as unknown as SchedaCliente;

  it('salva anagrafica e contatti, con i campi vuoti a null e quelli scritti ripuliti', async () => {
    const anagrafica = vi.spyOn(api, 'aggiornaAnagrafica').mockResolvedValue(undefined as never);
    const contatti = vi.spyOn(api, 'contatti').mockResolvedValue({ email: null, telefono: null });
    const { salva, fatti } = salvaFinto();
    render(FoglioAnagrafica, { props: { cliente, salva: salva as never, chiudi: vi.fn() } });
    await fireEvent.input(screen.getByLabelText('Telefono'), { target: { value: ' 333 000 0000 ' } });
    await fireEvent.input(screen.getByLabelText('Città'), { target: { value: 'Milano' } });
    await fireEvent.click(screen.getByRole('button', { name: "Salva l'anagrafica" }));
    await waitFor(() => expect(contatti).toHaveBeenCalled());
    expect(anagrafica).toHaveBeenCalledWith('p1', {
      nome: 'Elia', cognome: 'Prova', dataNascita: '1990-05-04', sesso: 'M', luogoNascita: null, codiceFiscale: null, indirizzo: null, cap: null,
      citta: 'Milano', provincia: null, nazione: null, note: null,
    });
    expect(contatti).toHaveBeenCalledWith('p1', { email: 'elia@esempio.test', telefono: '333 000 0000' });
    expect(fatti).toEqual(['Anagrafica salvata.']);
  });
});
