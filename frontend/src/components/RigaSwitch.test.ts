import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RigaSwitch from './RigaSwitch.svelte';

afterEach(cleanup);

describe('RigaSwitch', () => {
  it('è un interruttore vero con il nome della scelta e lo stato', () => {
    render(RigaSwitch, { props: { etichetta: 'Rimborsa i crediti', acceso: true } });
    const sw = screen.getByRole('switch', { name: 'Rimborsa i crediti' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(sw).toHaveClass('tap44');
  });

  it('con onchange la riga non cambia da sola: dice cosa si vuole', async () => {
    const onchange = vi.fn();
    render(RigaSwitch, { props: { etichetta: 'Riceve i promemoria', acceso: false, onchange } });
    const sw = screen.getByRole('switch');
    await fireEvent.click(sw);
    expect(onchange).toHaveBeenCalledWith(true);
    expect(sw).toHaveAttribute('aria-checked', 'false');
  });

  it('il nome per lo screen reader può dire di più dell\'etichetta', () => {
    render(RigaSwitch, { props: { etichetta: 'Ritira all\'uscita', nome: 'Anna Rossi ritira all\'uscita' } });
    expect(screen.getByRole('switch', { name: "Anna Rossi ritira all'uscita" })).toBeInTheDocument();
  });

  it('disabilitato è un pulsante disabilitato', () => {
    render(RigaSwitch, { props: { etichetta: 'Recesso', disabled: true } });
    expect(screen.getByRole('switch')).toBeDisabled();
  });
});
