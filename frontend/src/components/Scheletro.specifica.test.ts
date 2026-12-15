import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import Scheletro from './Scheletro.svelte';

describe('Scheletro (specifica brief §2.A.3)', () => {
  afterEach(cleanup);

  for (const variante of ['righe', 'tile', 'scheda'] as const) {
    it(`variante ${variante}: role="status", aria-busy e testo «Carico…»`, () => {
      render(Scheletro, { props: { variante } });
      const stato = screen.getByRole('status');
      expect(stato.getAttribute('aria-busy')).toBe('true');
      expect(stato.textContent).toContain('Carico…');
    });
  }

  it('usa l\'etichetta personalizzata', () => {
    render(Scheletro, { props: { etichetta: 'Carico i clienti…' } });
    expect(screen.getByRole('status').textContent).toContain('Carico i clienti…');
  });

  it('un solo role="status" anche con più righe', () => {
    render(Scheletro, { props: { variante: 'righe', righe: 6 } });
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });
});
