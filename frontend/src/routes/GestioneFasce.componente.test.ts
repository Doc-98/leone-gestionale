import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { FasciaOraria, SpazioPiano } from '../lib/api';
import GestioneFasce from './GestioneFasce.svelte';
import sorgente from './GestioneFasce.svelte?raw';

/** Le fasce di un giorno (blocco 7, Piscina, lotto 1): chip con la ✓, StatoVuoto, principale del foglio. Dati inventati. */
const spazi: SpazioPiano[] = [{ id: 'v1', impiantoId: 'i1', nome: 'Vasca grande', tipo: 'VASCA', padreId: null, assetto: null }];
const fascia: FasciaOraria = { id: 'f1', vascaId: 'v1', giornoSettimana: 1, inizio: '17:00:00', fine: '17:45:00', assetto: null, validaDal: '2020-01-01', validaAl: null };

afterEach(cleanup);
const monta = (fasce: FasciaOraria[]) => render(GestioneFasce, { props: { giornoSettimana: 1, fasce, spazi, cambiato: () => {} } });

describe('GestioneFasce', () => {
  it('i giorni della nuova fascia sono chip: il giorno acceso porta la ✓', async () => {
    monta([]);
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

  it('nel foglio il principale è btn-accent e c\'è un solo principale', () => {
    const { container } = monta([fascia]);
    const aggiungi = screen.getByRole('button', { name: 'Aggiungi la fascia' });
    expect(aggiungi).toHaveClass('btn-accent');
    expect(container.querySelectorAll('.btn-primary, .btn-accent')).toHaveLength(1);
  });

  it('l\'orario della fascia si tocca su 44 px', () => {
    monta([fascia]);
    expect(screen.getByRole('button', { name: '17:00–17:45' })).toHaveClass('orario');
    expect(sorgente).toMatch(/\.orario \{[^}]*min-height: 44px/);
    expect(sorgente).toMatch(/\.piccolo \{[^}]*height: 44px/);
  });
});
