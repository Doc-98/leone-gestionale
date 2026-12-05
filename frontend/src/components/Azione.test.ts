import { cleanup, render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Azione from './Azione.svelte';

afterEach(cleanup);

describe('Azione con href (il file da scaricare)', () => {
  it('è un link che scarica', () => {
    render(Azione, { props: { icona: 'scarica', etichetta: 'Scarica i fogli ore (.zip)', href: '/api/foglio-ore/tutti?mese=2026-11', download: true } });
    const a = screen.getByRole('link', { name: 'Scarica i fogli ore (.zip)' });
    expect(a).toHaveAttribute('href', '/api/foglio-ore/tutti?mese=2026-11');
    expect(a).toHaveAttribute('download');
  });

  it('spento resta nella barra come pulsante spento: non è un link e non scarica niente', async () => {
    const clic = vi.fn();
    render(Azione, { props: { icona: 'scarica', etichetta: 'Scarica i fogli ore (.zip)', href: '/api/foglio-ore/tutti?mese=2026-11', download: true, disabled: true, onclick: clic } });
    expect(screen.queryByRole('link')).toBeNull();
    const b = screen.getByRole('button', { name: 'Scarica i fogli ore (.zip)' });
    expect(b).toBeDisabled();
    await userEvent.setup().click(b);
    expect(clic).not.toHaveBeenCalled();
  });
});
