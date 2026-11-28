import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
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
  render(TurniCliente, { props: { cliente, corsi, esegui: vi.fn() } });
  await fireEvent.click(screen.getByRole('button', { name: /Iscrivi a un turno/ }));
  await fireEvent.change(screen.getByLabelText('Corso'), { target: { value: 'c1' } });
  await fireEvent.click(await screen.findByRole('button', { name: /Iscrivi a Corso di prova/ }));
}

describe('TurniCliente – turno al completo', () => {
  it('con il codice TURNO_PIENO propone la lista d\'attesa e l\'iscrizione in soprannumero', async () => {
    await iscriviAlTurnoPieno(new ErroreApi(409, 'Il turno è al completo: 8 iscritti su 8.\nPer iscriverlo lo stesso: usa il soprannumero.', false, 'TURNO_PIENO'));
    expect(await screen.findByRole('button', { name: "Metti in lista d'attesa" })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Iscrivi in soprannumero' })).toBeInTheDocument();
    expect(screen.getByRole('alert').querySelectorAll('.riga-b')).toHaveLength(2);
  });

  it('senza codice, con «al completo» nel messaggio, fa lo stesso', async () => {
    await iscriviAlTurnoPieno(new ErroreApi(409, 'Il turno è al completo: 8 iscritti su 8.\nPer iscriverlo lo stesso: usa il soprannumero.'));
    expect(await screen.findByRole('button', { name: "Metti in lista d'attesa" })).toBeInTheDocument();
  });

  it('un altro 409 è solo un errore, senza le scorciatoie', async () => {
    await iscriviAlTurnoPieno(new ErroreApi(409, 'Già iscritto: questo turno lo frequenta già.'));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Iscrivi in soprannumero' })).toBeNull();
  });

  it('dopo «Iscrivi in soprannumero» il messaggio lo dice, come la pagina Iscritti', async () => {
    const esegui = vi.fn().mockResolvedValue(true);
    vi.spyOn(api, 'turniDelCorso').mockResolvedValue([{ ...turno, liberi: 3, occupati: 5 }]);
    const iscrivi = vi.spyOn(api, 'iscrivi')
      .mockRejectedValueOnce(new ErroreApi(409, 'Il turno è al completo: 8 iscritti su 8.\nPer iscriverlo lo stesso: usa il soprannumero.', false, 'TURNO_PIENO'))
      .mockResolvedValue(undefined as never);
    render(TurniCliente, { props: { cliente, corsi, esegui } });
    await fireEvent.click(screen.getByRole('button', { name: /Iscrivi a un turno/ }));
    await fireEvent.change(screen.getByLabelText('Corso'), { target: { value: 'c1' } });
    await fireEvent.click(await screen.findByRole('button', { name: /Iscrivi a Corso di prova/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Iscrivi in soprannumero' }));
    await waitFor(() => expect(esegui).toHaveBeenCalled());
    expect(iscrivi).toHaveBeenLastCalledWith('l1', expect.objectContaining({ forza: true }));
    expect(esegui.mock.calls[0][1]).toMatch(/^Iscritto in soprannumero a Corso di prova/);
  });

  it('l\'uscita dal modulo si chiama «Annulla»', async () => {
    vi.spyOn(api, 'turniDelCorso').mockResolvedValue([]);
    render(TurniCliente, { props: { cliente, corsi, esegui: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: /Iscrivi a un turno/ }));
    expect(await screen.findByRole('button', { name: 'Annulla' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chiudi' })).toBeNull();
  });
});
