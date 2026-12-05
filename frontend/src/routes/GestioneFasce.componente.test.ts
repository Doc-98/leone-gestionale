import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type FasciaOraria, type SpazioPiano } from '../lib/api';
import GestioneFasce from './GestioneFasce.svelte';
import { ICONE } from '../lib/icone';
import sorgente from './GestioneFasce.svelte?raw';

/** Le fasce di un giorno (blocco 7, Piscina, lotto 1): chip con la ✓, StatoVuoto, principale del foglio. Dati inventati. */
const spazi: SpazioPiano[] = [{ id: 'v1', impiantoId: 'i1', nome: 'Vasca grande', tipo: 'VASCA', padreId: null, assetto: null }];
const fascia: FasciaOraria = { id: 'f1', vascaId: 'v1', giornoSettimana: 1, inizio: '17:00:00', fine: '17:45:00', assetto: null, validaDal: '2020-01-01', validaAl: null };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const monta = (fasce: FasciaOraria[], extra: Record<string, unknown> = {}) => render(GestioneFasce, { props: { giornoSettimana: 1, fasce, spazi, cambiato: () => {}, creata: () => {}, ...extra } });
const apriNuova = () => fireEvent.click(screen.getByRole('button', { name: 'Aggiungi una fascia…' }));

describe('GestioneFasce', () => {
  it('i giorni della nuova fascia sono chip: il giorno acceso porta la ✓', async () => {
    monta([]);
    await apriNuova();
    const lunedi = screen.getByRole('button', { name: 'lun' });
    const martedi = screen.getByRole('button', { name: 'mar' });
    expect(lunedi).toHaveAttribute('aria-pressed', 'true');
    expect(lunedi.querySelector('svg')).not.toBeNull();
    expect(martedi.querySelector('svg')).toBeNull();
    await fireEvent.click(martedi);
    expect(martedi.querySelector('svg')).not.toBeNull();
    await fireEvent.click(lunedi);
    expect(lunedi.querySelector('svg')).toBeNull();
  });

  it('senza fasce c\'è «Nessuna fascia.» in una riga di StatoVuoto, con la spiegazione nel fumetto', () => {
    monta([]);
    expect(screen.getByText('Nessuna fascia.')).toHaveClass('testo');
    expect(screen.getAllByRole('button', { name: 'Spiega le fasce' }).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('il piano raggruppa da solo');
  });

  it('la nuova fascia è un modulo nel foglio: un solo principale accent, «Annulla» riporta all\'elenco', async () => {
    const { container } = monta([fascia]);
    expect(container.querySelectorAll('.btn-primary, .btn-accent')).toHaveLength(0);
    await apriNuova();
    const aggiungi = screen.getByRole('button', { name: 'Aggiungi la fascia' });
    expect(aggiungi).toHaveClass('btn-accent');
    expect(container.querySelectorAll('.btn-primary, .btn-accent')).toHaveLength(1);
    await fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(screen.getByRole('button', { name: 'Aggiungi una fascia…' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aggiungi la fascia' })).toBeNull();
  });

  it('con «Nuova fascia» aperta Esc torna all\'elenco come «Annulla» (non chiude il foglio)', async () => {
    monta([fascia]);
    await apriNuova();
    expect(screen.getByRole('button', { name: 'Aggiungi la fascia' })).toBeInTheDocument();
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    window.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Aggiungi la fascia' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Aggiungi una fascia…' })).toBeInTheDocument();
  });

  it('se la nuova fascia salva, la pagina lo sa (`creata`) con il «fatto»; se no, l\'errore resta nel modulo su due righe', async () => {
    const creata = vi.fn();
    const crea = vi.spyOn(api, 'creaFasce').mockResolvedValue([fascia, fascia]);
    monta([], { creata });
    await apriNuova();
    await fireEvent.click(screen.getByRole('button', { name: 'mar' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Aggiungi la fascia' }));
    await waitFor(() => expect(creata).toHaveBeenCalledWith('Fascia 17:00–17:45 aggiunta in 2 giorni.'));
    expect(crea.mock.calls[0][0]).toMatchObject({ vascaId: 'v1', giorni: [1, 2], inizio: '17:00', fine: '17:45' });
  });

  it('una modifica dall\'elenco scrive il suo messaggio nel foglio (uno solo, della pagina se c\'è `segnala`)', async () => {
    vi.spyOn(api, 'eliminaFascia').mockResolvedValue(undefined);
    const segnala = vi.fn();
    const cambiato = vi.fn();
    monta([fascia], { cambiato, segnala });
    const cestino = screen.getByRole('button', { name: 'Elimina la fascia 17:00–17:45' });
    await fireEvent.click(cestino);
    await fireEvent.click(cestino);
    await waitFor(() => expect(segnala).toHaveBeenCalledWith({ dove: 'fasce', tipo: 'ok', testo: 'Fascia 17:00–17:45 eliminata.' }));
    expect(cambiato).toHaveBeenCalled();
  });

  it('ogni vasca è un elenco modificabile: niente icone ✓/✕ né orario modificabile in riga, il tocco apre il modulo', async () => {
    const { container } = monta([fascia]);
    expect(container.querySelector('ul.elenco')).not.toBeNull();
    expect(screen.queryByRole('button', { name: "Salva l'orario" })).toBeNull();
    expect(container.querySelector('input[type="time"]')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: '17:00–17:45' }));
    expect(screen.getByRole('heading', { name: 'Modifica la fascia' })).toBeInTheDocument();
    expect(screen.getByLabelText('Inizio')).toHaveValue('17:00');
    expect(screen.getByRole('button', { name: 'Salva la fascia' })).toHaveClass('btn-accent');
    expect(container.querySelectorAll('.btn-primary, .btn-accent')).toHaveLength(1);
  });

  it('l\'orario si cambia nel modulo con la stessa API; «Annulla» e Esc tornano all\'elenco senza chiamarla', async () => {
    const cambia = vi.spyOn(api, 'modificaFascia').mockResolvedValue({ fascia: { ...fascia, inizio: '17:15:00', fine: '18:00:00' }, turniAggiornati: 2 });
    const segnala = vi.fn();
    const cambiato = vi.fn();
    monta([fascia], { segnala, cambiato });
    await fireEvent.click(screen.getByRole('button', { name: '17:00–17:45' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(screen.getByRole('button', { name: 'Aggiungi una fascia…' })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: '17:00–17:45' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Salva la fascia' })).toBeNull());
    expect(cambia).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: '17:00–17:45' }));
    await fireEvent.input(screen.getByLabelText('Inizio'), { target: { value: '17:15' } });
    await fireEvent.input(screen.getByLabelText('Fine'), { target: { value: '18:00' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Salva la fascia' }));
    await waitFor(() => expect(cambia).toHaveBeenCalledWith('f1', { inizio: '17:15', fine: '18:00', validaDal: '2020-01-01', validaAl: null }));
    await waitFor(() => expect(segnala).toHaveBeenCalledWith({ dove: 'fasce', tipo: 'ok', testo: 'Fascia spostata alle 17:15: 2 turni l\'hanno seguita.' }));
    expect(cambiato).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Salva la fascia' })).toBeNull());
  });

  it('le corsie (assetto) si cambiano nel modulo con cambiaAssetto; il cestino della riga è «Elimina?» in due tocchi', async () => {
    const piu: SpazioPiano[] = [...spazi,
      { id: 'c4', impiantoId: 'i1', nome: 'Corsia 1', tipo: 'CORSIA', padreId: 'v1', assetto: 4 },
      { id: 'c6', impiantoId: 'i1', nome: 'Corsia 1', tipo: 'CORSIA', padreId: 'v1', assetto: 6 }];
    const assetto = vi.spyOn(api, 'cambiaAssetto').mockResolvedValue({ turniAggiornati: 0 } as never);
    render(GestioneFasce, { props: { giornoSettimana: 1, fasce: [{ ...fascia, assetto: 4 }], spazi: piu, cambiato: () => {}, creata: () => {} } });
    expect(screen.getByText('4 corsie')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: '17:00–17:45 4 corsie' }));
    await fireEvent.click(screen.getByRole('button', { name: '6 corsie' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Salva la fascia' }));
    await waitFor(() => expect(assetto).toHaveBeenCalledWith('f1', 6));
  });

  it('il cestino della fascia chiede «Elimina?» e chiama eliminaFascia con lo stesso id', async () => {
    const elimina = vi.spyOn(api, 'eliminaFascia').mockResolvedValue(undefined);
    monta([fascia]);
    const cestino = screen.getByRole('button', { name: 'Elimina la fascia 17:00–17:45' });
    await fireEvent.click(cestino);
    expect(elimina).not.toHaveBeenCalled();
    expect(cestino).toHaveTextContent('Elimina?');
    await fireEvent.click(cestino);
    await waitFor(() => expect(elimina).toHaveBeenCalledWith('f1'));
  });

  it('le fasce hanno la loro icona (non «regole»)', () => {
    expect(ICONE.fasce).toBeTruthy();
    expect(ICONE.fasce).not.toBe(ICONE.regole);
  });

  it('«Salva la fascia» è spento finché non cambia niente', async () => {
    monta([fascia]);
    await fireEvent.click(screen.getByRole('button', { name: '17:00–17:45' }));
    const salva = screen.getByRole('button', { name: 'Salva la fascia' });
    expect(salva).toBeDisabled();
    await fireEvent.input(screen.getByLabelText('Fine'), { target: { value: '18:00' } });
    expect(salva).not.toBeDisabled();
  });

  it('il fuoco va al primo campo del modulo e, tornando, alla riga della fascia', async () => {
    monta([fascia]);
    await fireEvent.click(screen.getByRole('button', { name: '17:00–17:45' }));
    expect(screen.getByLabelText('Inizio')).toHaveFocus();
    await fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '17:00–17:45' })).toHaveFocus());
  });

  it('orario salvato ma corsie no: il modulo si chiude, la pagina ricarica e l\'avviso ha due righe', async () => {
    const piu: SpazioPiano[] = [...spazi,
      { id: 'c4', impiantoId: 'i1', nome: 'Corsia 1', tipo: 'CORSIA', padreId: 'v1', assetto: 4 },
      { id: 'c6', impiantoId: 'i1', nome: 'Corsia 1', tipo: 'CORSIA', padreId: 'v1', assetto: 6 }];
    vi.spyOn(api, 'modificaFascia').mockResolvedValue({ fascia: { ...fascia, inizio: '17:15:00', fine: '18:00:00' }, turniAggiornati: 0 });
    vi.spyOn(api, 'cambiaAssetto').mockRejectedValue(new ErroreApi(409, 'Non si può cambiare: ci sono corsi.\nSpostali prima.'));
    const segnala = vi.fn();
    const cambiato = vi.fn();
    render(GestioneFasce, { props: { giornoSettimana: 1, fasce: [{ ...fascia, assetto: 4 }], spazi: piu, cambiato, creata: () => {}, segnala } });
    await fireEvent.click(screen.getByRole('button', { name: '17:00–17:45 4 corsie' }));
    await fireEvent.input(screen.getByLabelText('Inizio'), { target: { value: '17:15' } });
    await fireEvent.click(screen.getByRole('button', { name: '6 corsie' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Salva la fascia' }));
    await waitFor(() => expect(cambiato).toHaveBeenCalled());
    const m = segnala.mock.calls.at(-1)![0];
    expect(m.tipo).toBe('avviso');
    expect(m.testo.split('\n')).toHaveLength(2);
    expect(m.testo).toMatch(/^Orario salvato, corsie non cambiate: Non si può cambiare: ci sono corsi\./);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Salva la fascia' })).toBeNull());
  });

  it('«Aggiungi una fascia…» c\'è per ogni vasca, anche sotto «Nessuna fascia.», con la vasca già scelta', async () => {
    const due: SpazioPiano[] = [...spazi, { id: 'v2', impiantoId: 'i1', nome: 'Vasca piccola', tipo: 'VASCA', padreId: null, assetto: null }];
    render(GestioneFasce, { props: { giornoSettimana: 1, fasce: [fascia], spazi: due, cambiato: () => {}, creata: () => {} } });
    const righe = screen.getAllByRole('button', { name: 'Aggiungi una fascia…' });
    expect(righe).toHaveLength(2);
    expect(screen.getByText('Nessuna fascia.')).toBeInTheDocument();
    await fireEvent.click(righe[1]);
    expect(screen.getByLabelText('Vasca')).toHaveValue('v2');
    expect(screen.getByLabelText('Vasca')).toHaveFocus();
  });

  it('se l\'eliminazione non si può, il motivo compare sotto la riga (restituito a ElencoModificabile)', async () => {
    vi.spyOn(api, 'eliminaFascia').mockRejectedValue(new ErroreApi(409, 'Non si può eliminare: ci sono corsi.\nSpostali prima.'));
    monta([fascia]);
    const cestino = screen.getByRole('button', { name: 'Elimina la fascia 17:00–17:45' });
    await fireEvent.click(cestino);
    await fireEvent.click(cestino);
    const errore = await screen.findByTestId('messaggio');
    expect(errore).toHaveTextContent('Non si può eliminare: ci sono corsi.');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
  });

  it('il fumetto delle fasce spiega anche che il piano raggruppa da solo le lezioni per orario', () => {
    expect(sorgente).toContain('Il piano raggruppa da solo le lezioni per orario.');
  });
});
