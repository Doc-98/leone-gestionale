import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, type FasciaOraria, type SpazioPiano } from '../lib/api';
import GestioneFasce from './GestioneFasce.svelte';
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

  it('«4 corsie / 6 corsie» (i numeri dell\'assetto) si toccano su 44 px anche in larghezza', () => {
    expect(sorgente).toMatch(/\.assetto button \{[^}]*min-width: 44px/);
  });

  it('l\'orario della fascia si tocca su 44 px', () => {
    monta([fascia]);
    expect(screen.getByRole('button', { name: '17:00–17:45' })).toHaveClass('orario');
    expect(sorgente).toMatch(/\.orario \{[^}]*min-height: 44px/);
    expect(sorgente).toMatch(/\.piccolo \{[^}]*height: 44px/);
  });
});
