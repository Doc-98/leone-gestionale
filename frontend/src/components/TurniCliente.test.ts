import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TurniCliente from './TurniCliente.svelte';
import { api, ErroreApi, type Corso, type SchedaCliente, type TurnoPosti } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
beforeEach(() => {
  vi.spyOn(sessione, 'puo').mockReturnValue(true);
});

const cliente = {
  persona: { id: 'p1', nome: 'Greta', cognome: 'Prova', dataNascita: '2017-03-02', eta: 9 },
  turni: [],
  attesa: [],
  abbonamenti: [],
} as unknown as SchedaCliente;
const corsi = [{ id: 'c1', nome: 'Corso di prova' }] as unknown as Corso[];
const turno = { lezioneId: 'l1', corsoId: 'c1', corso: 'Corso di prova', giornoSettimana: 1, inizio: '17:50', fine: '18:35', posti: 8, occupati: 8, liberi: 0, liberoDal: null, inAttesa: 0 } as unknown as TurnoPosti;

/** Apre il modulo e prova a iscrivere al turno pieno: il backend risponde 409. */
async function iscriviAlTurnoPieno(err: ErroreApi) {
  vi.spyOn(api, 'turniDelCorso').mockResolvedValue([{ ...turno, liberi: 3, occupati: 5 }]);
  vi.spyOn(api, 'iscrivi').mockRejectedValue(err);
  render(TurniCliente, { props: { cliente, corsi, esegui: vi.fn(), salva: vi.fn() } });
  await fireEvent.click(screen.getByRole('button', { name: /Iscrivi a un turno/ }));
  await fireEvent.change(screen.getByLabelText('Corso'), { target: { value: 'c1' } });
  await fireEvent.click(await screen.findByRole('button', { name: /Iscrivi a Corso di prova/ }));
}

describe('TurniCliente – turno al completo', () => {
  it('con il codice TURNO_PIENO propone la lista d\'attesa e l\'iscrizione in soprannumero', async () => {
    await iscriviAlTurnoPieno(new ErroreApi(409, 'Il turno è al completo: 8 iscritti su 8.\nPer iscriverlo lo stesso: usa il soprannumero.', false, 'TURNO_PIENO'));
    expect(await screen.findByRole('button', { name: "Metti in lista d'attesa" })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Iscrivi in soprannumero' })).toBeInTheDocument();
    expect(screen.getByTestId('messaggio').querySelectorAll('.riga-b')).toHaveLength(2);
  });

  it('senza codice, con «al completo» nel messaggio, fa lo stesso', async () => {
    await iscriviAlTurnoPieno(new ErroreApi(409, 'Il turno è al completo: 8 iscritti su 8.\nPer iscriverlo lo stesso: usa il soprannumero.'));
    expect(await screen.findByRole('button', { name: "Metti in lista d'attesa" })).toBeInTheDocument();
  });

  it('un altro 409 è solo un errore, senza le scorciatoie', async () => {
    await iscriviAlTurnoPieno(new ErroreApi(409, 'Già iscritto: questo turno lo frequenta già.'));
    await waitFor(() => expect(screen.getByTestId('messaggio')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Iscrivi in soprannumero' })).toBeNull();
  });

  it('dopo «Iscrivi in soprannumero» il messaggio lo dice, come la pagina Iscritti', async () => {
    const esegui = vi.fn().mockResolvedValue(true);
    vi.spyOn(api, 'turniDelCorso').mockResolvedValue([{ ...turno, liberi: 3, occupati: 5 }]);
    const iscrivi = vi.spyOn(api, 'iscrivi')
      .mockRejectedValueOnce(new ErroreApi(409, 'Il turno è al completo: 8 iscritti su 8.\nPer iscriverlo lo stesso: usa il soprannumero.', false, 'TURNO_PIENO'))
      .mockResolvedValue(undefined as never);
    render(TurniCliente, { props: { cliente, corsi, esegui, salva: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: /Iscrivi a un turno/ }));
    await fireEvent.change(screen.getByLabelText('Corso'), { target: { value: 'c1' } });
    await fireEvent.click(await screen.findByRole('button', { name: /Iscrivi a Corso di prova/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi in soprannumero' }));
    await waitFor(() => expect(esegui).toHaveBeenCalled());
    expect(iscrivi).toHaveBeenLastCalledWith('l1', expect.objectContaining({ forza: true }));
    expect(esegui.mock.calls[0][1]).toMatch(/^Iscritto in soprannumero a Corso di prova/);
  });

  it('si iscrive da un foglio, dalla riga «Iscrivi a un turno…»: l\'uscita si chiama «Annulla», Esc chiude', async () => {
    vi.spyOn(api, 'turniDelCorso').mockResolvedValue([]);
    render(TurniCliente, { props: { cliente, corsi, esegui: vi.fn(), salva: vi.fn() } });
    expect(screen.queryByRole('dialog')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: /Iscrivi a un turno/ }));
    expect(await screen.findByRole('dialog', { name: 'Iscrivi a un turno' })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: /Iscrivi a un turno/ }));
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('la lista d\'attesa si salva nel foglio: a buon fine il foglio si chiude, se fallisce l\'errore resta nel foglio', async () => {
    vi.spyOn(api, 'turniDelCorso').mockResolvedValue([turno]);
    const salva = vi.fn().mockRejectedValueOnce(new ErroreApi(409, 'Già in lista: è già in attesa per questo turno.\nControlla: la lista d\'attesa del corso.')).mockResolvedValue(undefined);
    render(TurniCliente, { props: { cliente, corsi, esegui: vi.fn(), salva } });
    await fireEvent.click(screen.getByRole('button', { name: /Iscrivi a un turno/ }));
    await fireEvent.change(screen.getByLabelText('Corso'), { target: { value: 'c1' } });
    await fireEvent.click(await screen.findByRole('button', { name: /Metti in lista d'attesa per Corso di prova/ }));
    const msg = await within(screen.getByRole('dialog')).findByTestId('messaggio');
    expect(msg.querySelector('b')).toHaveTextContent('Già in lista:');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: /Metti in lista d'attesa per Corso di prova/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(salva).toHaveBeenCalledTimes(2);
    expect(salva.mock.calls[1][1]).toMatch(/^In lista d'attesa per Corso di prova/);
  });

  it('mentre una chiamata è in corso i pulsanti dei turni sono fermi e il foglio non si chiude con Esc; se la lista d\'attesa fallisce l\'opzione «in soprannumero» resta', async () => {
    vi.spyOn(api, 'turniDelCorso').mockResolvedValue([{ ...turno, liberi: 3, occupati: 5 }]);
    let fallisci: (e: unknown) => void = () => {};
    const salva = vi.fn(() => new Promise<never>((_, no) => { fallisci = no; }));
    vi.spyOn(api, 'iscrivi').mockRejectedValueOnce(new ErroreApi(409, 'Turno pieno: non ci sono posti.\nScegli: lista d\'attesa o soprannumero.', false, 'TURNO_PIENO'));
    render(TurniCliente, { props: { cliente, corsi, esegui: vi.fn(), salva } });
    await fireEvent.click(screen.getByRole('button', { name: /Iscrivi a un turno/ }));
    await fireEvent.change(screen.getByLabelText('Corso'), { target: { value: 'c1' } });
    await fireEvent.click(await screen.findByRole('button', { name: /Iscrivi a Corso di prova/ }));
    const attesa = await screen.findByRole('button', { name: "Metti in lista d'attesa" });
    const soprannumero = screen.getByRole('button', { name: /in soprannumero/ });
    await fireEvent.click(attesa);
    expect(attesa).toBeDisabled();
    expect(soprannumero).toBeDisabled();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fallisci(new ErroreApi(500, 'Errore: riprova.\nRiprova: tra poco.'));
    await waitFor(() => expect(screen.getByRole('button', { name: /in soprannumero/ })).toBeEnabled());
    expect(screen.getByRole('button', { name: "Metti in lista d'attesa" })).toBeEnabled();
  });
});
