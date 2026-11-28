import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ConsensiCliente from './ConsensiCliente.svelte';
import type { SchedaCliente } from '../lib/api';

afterEach(cleanup);

/** Un cliente inventato, con solo ciò che serve ai consensi. */
function cliente(consensi: SchedaCliente['consensi'] = []): SchedaCliente {
  return {
    persona: { id: 'p1', nome: 'Alessandro', cognome: 'Bianco', dataNascita: '2001-05-04', eta: 25 },
    consensi,
    famiglia: { tutori: [], assistiti: [], fratelli: [], destinatari: [] },
    stagioneProposta: null,
  } as unknown as SchedaCliente;
}
const consenso = (tipo: 'TRATTAMENTO' | 'MARKETING' | 'IMMAGINI') => ({
  id: 'c-' + tipo, tipo, firmatoDa: 'Alessandro Bianco', datoIl: '2026-09-01', validoFino: null, email: true, sms: false, cartaceo: false, revocatoIl: null, valido: true,
});

describe('ConsensiCliente', () => {
  it('lo stato è una pillola: «Manca» per il trattamento dei dati, «No» per gli altri, «Sì» se dato', () => {
    const { container } = render(ConsensiCliente, { props: { cliente: cliente([consenso('IMMAGINI')]), esegui: vi.fn() } });
    const pill = [...container.querySelectorAll('.pill')].map((p) => [p.textContent, p.classList.contains('warn') ? 'warn' : p.classList.contains('cloro') ? 'cloro' : '']);
    expect(pill).toEqual([
      ['Manca', 'warn'],
      ['No', ''],
      ['Sì', 'cloro'],
    ]);
  });

  it('il messaggio dell\'ultima azione sta nella card', () => {
    const { container } = render(ConsensiCliente, { props: { cliente: cliente(), esegui: vi.fn(), esito: { tipo: 'ok', testo: 'Consenso registrato.' } } });
    expect(container.querySelector('p.msg.ok')).toHaveTextContent('Consenso registrato.');
  });

  it('i canali del marketing sono chip con la ✓ quando sono scelti', async () => {
    const { fireEvent } = await import('@testing-library/svelte');
    render(ConsensiCliente, { props: { cliente: cliente(), esegui: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: 'Registra il consenso «Comunicazioni promozionali»' }));
    const email = screen.getByRole('button', { name: 'Email' });
    expect(email).toHaveAttribute('aria-pressed', 'true');
    expect(email.querySelector('svg, .ic')).not.toBeNull();
    const sms = screen.getByRole('button', { name: 'SMS' });
    expect(sms).toHaveAttribute('aria-pressed', 'false');
    expect(sms.querySelector('svg, .ic')).toBeNull();
    await fireEvent.click(sms);
    expect(screen.getByRole('button', { name: 'SMS' }).querySelector('svg, .ic')).not.toBeNull();
  });
});
