import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import Scheletro from './Scheletro.svelte';
import { CARICO } from '../lib/testi';

describe('Scheletro', () => {
  afterEach(cleanup);
  it('espone una regione status accessibile con il testo di caricamento predefinito', () => {
    render(Scheletro);
    const stato = screen.getByRole('status');
    expect(stato.getAttribute('aria-busy')).toBe('true');
    expect(stato.textContent?.trim()).toBe(CARICO);
  });

  it('rende il numero di righe richiesto nella variante righe con un solo role="status"', () => {
    const { container } = render(Scheletro, { props: { variante: 'righe', righe: 5 } });
    expect(container.querySelectorAll('.sch-riga')).toHaveLength(5);
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('rende i riquadri nella variante tile e la scheda nella variante scheda', () => {
    const a = render(Scheletro, { props: { variante: 'tile', righe: 3, etichetta: 'Aggiorno i totali…' } });
    expect(a.container.querySelectorAll('.sch-tile')).toHaveLength(3);
    expect(a.getByRole('status').textContent?.trim()).toBe('Aggiorno i totali…');
    a.unmount();

    const b = render(Scheletro, { props: { variante: 'scheda', righe: 2 } });
    expect(b.container.querySelector('.sch-scheda')).not.toBeNull();
  });
});
