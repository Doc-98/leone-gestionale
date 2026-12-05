import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ConsensiCliente from './ConsensiCliente.svelte';
import { ErroreApi, type SchedaCliente } from '../lib/api';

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
    const { container } = render(ConsensiCliente, { props: { cliente: cliente([consenso('IMMAGINI')]), esegui: vi.fn(), salva: vi.fn() } });
    const pill = [...container.querySelectorAll('.pill')].map((p) => [p.textContent, p.classList.contains('warn') ? 'warn' : p.classList.contains('cloro') ? 'cloro' : '']);
    expect(pill).toEqual([
      ['Manca', 'warn'],
      ['No', ''],
      ['Sì', 'cloro'],
    ]);
  });

  it('il messaggio dell\'ultima azione sta nella card', () => {
    const { container } = render(ConsensiCliente, { props: { cliente: cliente(), esegui: vi.fn(), salva: vi.fn(), esito: { tipo: 'ok', testo: 'Consenso registrato.' } } });
    expect(container.querySelector('p.msg.ok')).toHaveTextContent('Consenso registrato.');
  });

  it('i canali del marketing sono chip con la ✓ quando sono scelti', async () => {
    render(ConsensiCliente, { props: { cliente: cliente(), esegui: vi.fn(), salva: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: /Registra un consenso/ }));
    await fireEvent.click(within(screen.getByRole('group', { name: 'Quale consenso' })).getByRole('button', { name: 'Comunicazioni promozionali' }));
    const email = screen.getByRole('button', { name: 'Email' });
    expect(email).toHaveAttribute('aria-pressed', 'true');
    expect(email.querySelector('svg, .ic')).not.toBeNull();
    const sms = screen.getByRole('button', { name: 'SMS' });
    expect(sms).toHaveAttribute('aria-pressed', 'false');
    expect(sms.querySelector('svg, .ic')).toBeNull();
    await fireEvent.click(sms);
    expect(screen.getByRole('button', { name: 'SMS' }).querySelector('svg, .ic')).not.toBeNull();
  });

  it('un consenso si registra dalla riga «Registra un consenso…», in un foglio con la scelta del tipo (segmentato)', async () => {
    render(ConsensiCliente, { props: { cliente: cliente(), esegui: vi.fn(), salva: vi.fn() } });
    expect(screen.queryByRole('button', { name: /^Registra il consenso «/ })).toBeNull(); // niente più icona «firma» per ogni consenso
    await fireEvent.click(screen.getByRole('button', { name: /Registra un consenso/ }));
    const foglio = screen.getByRole('dialog', { name: 'Registra un consenso' });
    const scelta = within(foglio).getByRole('group', { name: 'Quale consenso' });
    expect(scelta.querySelectorAll('button')).toHaveLength(3);
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('con un solo consenso da registrare il titolo lo nomina e non c\'è la scelta; senza consensi da registrare non c\'è la riga', async () => {
    render(ConsensiCliente, { props: { cliente: cliente([consenso('TRATTAMENTO'), consenso('MARKETING')]), esegui: vi.fn(), salva: vi.fn() } });
    await fireEvent.click(screen.getByRole('button', { name: /Registra un consenso/ }));
    expect(screen.getByRole('dialog', { name: 'Registra il consenso «Foto e video»' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Quale consenso' })).toBeNull();
    cleanup();
    render(ConsensiCliente, { props: { cliente: cliente([consenso('TRATTAMENTO'), consenso('MARKETING'), consenso('IMMAGINI')]), esegui: vi.fn(), salva: vi.fn() } });
    expect(screen.queryByRole('button', { name: /Registra un consenso/ })).toBeNull();
  });

  it('salva nel foglio: l\'errore resta nel foglio, a buon fine il foglio si chiude', async () => {
    const salva = vi.fn().mockRejectedValueOnce(new ErroreApi(409, 'Non si può registrare: manca la firma.\nControlla: il modulo cartaceo.')).mockResolvedValue(undefined);
    render(ConsensiCliente, { props: { cliente: cliente([consenso('MARKETING'), consenso('IMMAGINI')]), esegui: vi.fn(), salva } });
    await fireEvent.click(screen.getByRole('button', { name: /Registra un consenso/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Registra il consenso' }));
    expect(await within(screen.getByRole('dialog')).findByTestId('messaggio')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Registra il consenso' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(salva).toHaveBeenCalledTimes(2);
  });
});
