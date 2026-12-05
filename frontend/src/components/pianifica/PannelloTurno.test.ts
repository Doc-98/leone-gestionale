import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PannelloTurno from './PannelloTurno.svelte';
import { api, ErroreApi, type PersonaStaff, type Postazione, type Richiesta, type Turno } from '../../lib/api';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const personale: PersonaStaff[] = [{ id: 'l', nome: 'Luca Bianchi', sesso: 'M' }, { id: 'g', nome: 'Giulia Conti', sesso: 'F' }];
const postazioni: Postazione[] = [{ id: 'm1', nome: 'Spogliatoio M · Postazione 1', mansione: 'Assistente spogliatoio', impiantoId: 'i' }];
const turno = (postazioneId: string | null): Turno => ({
  id: 't1', data: '2026-11-02', inizio: '16:00', fine: '19:00', ore: 3, impiantoId: 'i', postazioneId, mansione: 'Assistente spogliatoio',
  postazione: 'Spogliatoio M · Postazione 9', stato: 'PIANIFICATO', note: null, persona: { id: 'l', nome: 'Luca Bianchi' },
});

function monta(t: Turno) {
  render(PannelloTurno, { props: { turno: t, postazioni, personale, turni: [t], fatto: vi.fn(), chiudi: vi.fn() } as never });
}

describe('PannelloTurno', () => {
  it('turno di una postazione eliminata: dati e riga di spiegazione, nessuna modifica', () => {
    monta(turno(null));
    expect(screen.getByRole('note')).toHaveTextContent("La postazione «Spogliatoio M · Postazione 9» è stata eliminata: il turno resta nello storico com'era.");
    expect(screen.getByText('Spogliatoio M · Postazione 9', { selector: 'b' })).toBeInTheDocument();
    expect(screen.getByLabelText('Inizio')).toBeDisabled();
    expect(screen.getByLabelText('Fine')).toBeDisabled();
    expect(screen.getByText('Luca Bianchi')).toBeInTheDocument();
    for (const nome of [/^Assegna/, /Annulla il turno/, /Lascia scoperto/, /Salva il nuovo orario/]) expect(screen.queryByRole('button', { name: nome })).toBeNull();
  });

  it('un turno con la postazione resta modificabile', () => {
    monta(turno('m1'));
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getByLabelText('Inizio')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Assegna a Giulia Conti' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Annulla il turno/ })).toBeInTheDocument();
  });
});

const scoperto = (): Turno => ({ ...turno('m1'), persona: null });
const conPersona = () => turno('m1');
const montaConChiudi = (t: Turno | null, extra: Record<string, unknown> = {}) => {
  const chiudi = vi.fn();
  const fatto = vi.fn();
  render(PannelloTurno, { props: { turno: t, nuovo: t ? undefined : { postazioneId: 'm1', data: '2026-11-17' }, postazioni, personale, turni: t ? [t] : [], fatto, chiudi, ...extra } as never });
  return { chiudi, fatto };
};

describe('PannelloTurno – pulsanti del design system', () => {
  it('nessun .mini-btn né .x-btn: la chiusura sta nel contenitore', () => {
    monta(conPersona());
    expect(document.querySelector('.mini-btn')).toBeNull();
    expect(document.querySelector('.x-btn')).toBeNull();
  });

  it('«Annulla il turno» è btn-danger con la conferma «Annulla?» e accanto l\'uscita «Torna indietro»', async () => {
    const annulla = vi.spyOn(api, 'annullaTurno').mockResolvedValue(conPersona());
    const { chiudi, fatto } = montaConChiudi(conPersona());
    const rosso = screen.getByRole('button', { name: 'Annulla il turno' });
    expect(rosso).toHaveClass('btn', 'btn-danger');
    expect(rosso.className).not.toContain('rosso-pieno');
    const uscita = screen.getByRole('button', { name: 'Torna indietro' });
    expect(uscita).toHaveClass('btn-secondary');
    expect(uscita.parentElement).toBe(rosso.parentElement);
    expect(screen.queryByRole('button', { name: 'Annulla' })).toBeNull();
    await fireEvent.click(rosso);
    expect(annulla).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: /^Annulla\?/ }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('t1'));
    expect(fatto).toHaveBeenCalledWith('Turno annullato.', true);
    expect(chiudi).toHaveBeenCalled();
  });

  it('«Torna indietro» esce senza chiamare niente', async () => {
    const annulla = vi.spyOn(api, 'annullaTurno');
    const { chiudi } = montaConChiudi(conPersona());
    await fireEvent.click(screen.getByRole('button', { name: 'Torna indietro' }));
    expect(chiudi).toHaveBeenCalledTimes(1);
    expect(annulla).not.toHaveBeenCalled();
  });

  it('un turno nuovo: uscita «Annulla» e «Crea scoperto» (crea con gli stessi dati)', async () => {
    const crea = vi.spyOn(api, 'creaTurno').mockResolvedValue(scoperto());
    const { fatto, chiudi } = montaConChiudi(null);
    expect(screen.getByRole('button', { name: 'Annulla' })).toHaveClass('btn-secondary');
    expect(screen.queryByRole('button', { name: 'Torna indietro' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Annulla il turno/ })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Crea scoperto' }));
    await waitFor(() => expect(crea).toHaveBeenCalledWith({ postazioneId: 'm1', data: '2026-11-17', inizio: '16:00', fine: '19:00', personaId: null, note: null, forza: false }));
    // il turno è nato: il pannello si chiude, così un secondo tocco non ne crea un doppione
    expect(fatto).toHaveBeenCalledWith('Turno scoperto creato.', true);
    expect(chiudi).toHaveBeenCalledTimes(1);
  });

  it('«Lascia scoperto» è btn-sm secondario con l\'icona, senza conferma, e toglie la persona', async () => {
    const mod = vi.spyOn(api, 'modificaTurno').mockResolvedValue(scoperto());
    const { fatto } = montaConChiudi(conPersona());
    const b = screen.getByRole('button', { name: 'Lascia scoperto' });
    expect(b).toHaveClass('btn', 'btn-sm', 'btn-secondary');
    expect(b.querySelector('svg')).not.toBeNull();
    await fireEvent.click(b);
    await waitFor(() => expect(mod).toHaveBeenCalledWith('t1', { postazioneId: 'm1', data: '2026-11-02', inizio: '16:00', fine: '19:00', personaId: null, note: null, forza: false }));
    expect(fatto).toHaveBeenCalledWith('Il turno ora è scoperto.');
  });

  it('un turno già scoperto non ha «Lascia scoperto»', () => {
    monta(scoperto());
    expect(screen.queryByRole('button', { name: 'Lascia scoperto' })).toBeNull();
  });

  it('«Assegna» chiama l\'API con gli stessi dati di prima', async () => {
    const mod = vi.spyOn(api, 'modificaTurno').mockResolvedValue(conPersona());
    montaConChiudi(scoperto());
    await fireEvent.click(screen.getByRole('button', { name: 'Assegna a Giulia Conti' }));
    await waitFor(() => expect(mod).toHaveBeenCalledWith('t1', { postazioneId: 'm1', data: '2026-11-02', inizio: '16:00', fine: '19:00', personaId: 'g', note: null, forza: false }));
  });

  it('«Salva il nuovo orario» è il principale (btn-accent) e compare solo se l\'orario cambia', async () => {
    const mod = vi.spyOn(api, 'modificaTurno').mockResolvedValue(conPersona());
    montaConChiudi(conPersona());
    expect(screen.queryByRole('button', { name: 'Salva il nuovo orario' })).toBeNull();
    await fireEvent.input(screen.getByLabelText('Fine'), { target: { value: '20:00' } });
    const salva = screen.getByRole('button', { name: 'Salva il nuovo orario' });
    expect(salva).toHaveClass('btn-accent');
    await fireEvent.click(salva);
    await waitFor(() => expect(mod).toHaveBeenCalledWith('t1', expect.objectContaining({ inizio: '16:00', fine: '20:00', personaId: 'l', forza: false })));
  });
});

describe('PannelloTurno – «Mostra anche chi è già in turno»', () => {
  const occupato: Turno = { ...turno('m1'), id: 't2', persona: { id: 'g', nome: 'Giulia Conti' } };
  it('è btn-sm btn-quieto con la freccia e aria-expanded; apre e chiude l\'elenco', async () => {
    const t = scoperto();
    render(PannelloTurno, { props: { turno: t, postazioni, personale, turni: [t, occupato], fatto: vi.fn(), chiudi: vi.fn() } as never });
    const b = screen.getByRole('button', { name: 'Mostra anche chi è già in turno (1)' });
    expect(b).toHaveClass('btn', 'btn-sm', 'btn-quieto');
    expect(b.querySelector('svg')).not.toBeNull();
    expect(b).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Assegna comunque a Giulia Conti' })).toBeNull();
    await fireEvent.click(b);
    expect(screen.getByRole('button', { name: 'Nascondi chi è già in turno' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Assegna comunque a Giulia Conti' })).toBeInTheDocument();
  });
});

describe('PannelloTurno – la richiesta sul turno', () => {
  it('«Apri la richiesta» è un btn-sm con la freccia e porta alla richiesta', () => {
    const t = conPersona();
    const richiesta = { id: 'r9', tipo: 'SOSTITUZIONE', stato: 'IN_ATTESA_COLLEGA', turno: t, turnoCollega: null, richiedente: { id: 'l', nome: 'Luca Bianchi' }, collega: null, nuovoInizio: null, nuovoFine: null,
      messaggio: null, creataIl: '2026-11-02T10:00:00Z', decisaIl: null, notaDecisione: null, propostaDa: null } as Richiesta;
    render(PannelloTurno, { props: { turno: t, postazioni, personale, turni: [t], richiesta, fatto: vi.fn(), chiudi: vi.fn() } as never });
    const a = screen.getByRole('link', { name: 'Apri la richiesta' });
    expect(a).toHaveClass('btn', 'btn-sm');
    expect(a.querySelector('svg')).not.toBeNull();
    expect(a).toHaveAttribute('href', '#/approva/r9');
    expect(a.textContent).not.toContain('→');
  });
});

describe('PannelloTurno – errore dentro', () => {
  it('un errore del server sta nel pannello su due righe, con l\'attacco in grassetto', async () => {
    vi.spyOn(api, 'modificaTurno').mockRejectedValue(new ErroreApi(400, 'Non si può assegnare: Luca è in ferie.\nPuoi scegliere un altro: chi è libero.'));
    montaConChiudi(scoperto());
    await fireEvent.click(screen.getByRole('button', { name: 'Assegna a Luca Bianchi' }));
    const errore = await screen.findByTestId('messaggio');
    expect(within(errore).getAllByText(/./, { selector: '.riga-b' })).toHaveLength(2);
    expect(errore.querySelectorAll('b')).toHaveLength(2);
  });
});

describe('PannelloTurno – testo corto con il fumetto (blocco 7, lotto 3)', () => {
  it('«Prima chi è libero, dal meno carico» è una riga corta; la barretta è spiegata nel fumetto', () => {
    monta(turno('m1'));
    const riga = screen.getByText(/Prima chi è libero, dal meno carico$/).closest('.riga-corta') as HTMLElement;
    expect(riga).not.toBeNull();
    expect(riga.textContent).not.toContain('La barretta');
    expect(within(riga).getByRole('button', { name: 'Spiega chi può fare il turno' })).toBeInTheDocument();
  });

  it('con una postazione riservata «Solo donne» sta nella riga corta, in pagina; il fumetto spiega solo la barretta', async () => {
    const riservata: Postazione[] = [{ ...postazioni[0], soloSesso: 'F' }];
    const t = turno('m1');
    render(PannelloTurno, { props: { turno: t, postazioni: riservata, personale, turni: [t], fatto: vi.fn(), chiudi: vi.fn() } as never });
    const riga = screen.getByText(/^Solo donne · prima chi è libero, dal meno carico$/).closest('.riga-corta') as HTMLElement;
    expect(riga).not.toBeNull();
    await fireEvent.click(within(riga).getByRole('button', { name: 'Spiega chi può fare il turno' }));
    await waitFor(() => expect(within(riga).getByRole('status')).toHaveTextContent(/^La barretta/));
    expect(within(riga).getByRole('status').textContent).not.toMatch(/Solo/);
  });
});
