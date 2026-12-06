import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { campagna, entra, installaFetch, richiesta, riga } from '../../prova/campagne';
import FoglioAvvisata from './FoglioAvvisata.svelte';
import FoglioNota from './FoglioNota.svelte';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('FoglioNota', () => {
  it('con un canale c\'è «Per conto della famiglia» (acceso) e va nel corpo; senza canale niente', async () => {
    entra('ISCRIZIONI');
    const r = installaFetch({});
    render(FoglioNota, { richiesta: richiesta('r1', 'Luca', 'Bianchi'), chiudi: vi.fn(), fatto: vi.fn() });
    await userEvent.type(screen.getByLabelText('Nota'), 'ha telefonato');
    expect(screen.queryByRole('switch', { name: /Per conto della famiglia/ })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Canale'), 'TELEFONO');
    const sw = screen.getByRole('switch', { name: /Per conto della famiglia/ });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(sw);
    await userEvent.click(screen.getByRole('button', { name: 'Aggiungi la nota' }));
    await waitFor(() => expect(r.chiamate.some((c) => c.url.endsWith('/nota'))).toBe(true));
    expect(r.chiamate.find((c) => c.url.endsWith('/nota'))!.corpo).toMatchObject({ nota: 'ha telefonato', canale: 'TELEFONO', perContoDellaFamiglia: false });
  });
});

describe('FoglioAvvisata', () => {
  it('su una richiesta già PROPOSTA non c\'è la scadenza e non si manda', async () => {
    entra('ISCRIZIONI');
    const r = installaFetch({});
    render(FoglioAvvisata, { campagna: campagna(), richieste: [riga('r1', 'Luca', 'Bianchi', { stato: 'PROPOSTA' })], chiudi: vi.fn(), fatto: vi.fn() });
    expect(screen.queryByLabelText('Scadenza della proposta')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Segna avvisata' }));
    await waitFor(() => expect(r.chiamate.some((c) => c.url.endsWith('/avvisata'))).toBe(true));
    expect(r.chiamate.find((c) => c.url.endsWith('/avvisata'))!.corpo).not.toHaveProperty('scadeIl');
  });

  it('su una DA_PROPORRE la scadenza parte vuota (di base) e si manda solo se scelta', async () => {
    entra('ISCRIZIONI');
    const r = installaFetch({});
    render(FoglioAvvisata, { campagna: campagna(), richieste: [riga('r1', 'Luca', 'Bianchi', { stato: 'DA_PROPORRE' })], chiudi: vi.fn(), fatto: vi.fn() });
    expect(screen.getByLabelText('Scadenza della proposta')).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: 'Segna avvisata' }));
    await waitFor(() => expect(r.chiamate.some((c) => c.url.endsWith('/avvisata'))).toBe(true));
    expect(r.chiamate.find((c) => c.url.endsWith('/avvisata'))!.corpo).not.toHaveProperty('scadeIl');
  });
});
