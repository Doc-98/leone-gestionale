import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CambioOperatorePin from './CambioOperatorePin.svelte';
import { api, ErroreApi, type ElencoOperatoriPin, type Me } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';

const elencoDemo: ElencoOperatoriPin = {
  dispositivo: {
    id: 'disp-1',
    nome: 'Tablet atrio tornelli',
    postazione: 'Atrio ingresso',
    impiantoId: 'imp-1',
  },
  bloccoInattivitaMinuti: 10,
  operatori: [
    { accountId: 'acc-1', nome: 'Elena', cognome: 'Bianchi', iniziali: 'EB', ruolo: 'Segreteria' },
    { accountId: 'acc-2', nome: 'Marco', cognome: 'Verdi', iniziali: 'MV', ruolo: 'Staff' },
  ],
};

const meMarco: Me = {
  accountId: 'acc-2',
  personaId: 'per-2',
  email: 'staff@demo.leone',
  nome: 'Marco',
  cognome: 'Verdi',
  ruoli: [{ ruolo: 'STAFF', impiantoId: null }],
  permessi: ['TURNI', 'CLIENTI_ESSENZIALE'],
  admin: false,
  deveCambiarePassword: false,
  dispositivo: elencoDemo.dispositivo,
  haPin: true,
  bloccoInattivitaMinuti: 10,
};

describe('CambioOperatorePin (ADR 0040)', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    sessione.utente = null;
  });

  it('mostra gli operatori senza email, permette di scegliere e di entrare con tastierino numerico', async () => {
    const cambiaSpy = vi.spyOn(api, 'cambiaOperatorePin').mockResolvedValue(meMarco);
    const suAccesso = vi.fn();

    render(CambioOperatorePin, { inizialiOperatori: elencoDemo, suAccesso });

    expect(screen.getByText('Tablet atrio tornelli')).toBeInTheDocument();
    expect(screen.getByText('Elena Bianchi')).toBeInTheDocument();
    expect(screen.getByText('Marco Verdi')).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();

    // Scegliamo Marco Verdi
    await fireEvent.click(screen.getByRole('button', { name: /Marco Verdi/ }));

    const entra = screen.getByRole('button', { name: 'Entra' });
    expect(entra).toBeDisabled();

    // Digitiamo 1-2-3-4 dal tastierino
    await fireEvent.click(screen.getByRole('button', { name: '1' }));
    await fireEvent.click(screen.getByRole('button', { name: '2' }));
    await fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(entra).toBeDisabled();
    await fireEvent.click(screen.getByRole('button', { name: '4' }));
    expect(entra).toBeEnabled();

    await fireEvent.click(entra);
    await waitFor(() => expect(cambiaSpy).toHaveBeenCalledWith('acc-2', '1234'));
    expect(sessione.utente?.accountId).toBe('acc-2');
    expect(suAccesso).toHaveBeenCalledTimes(1);
  });

  it('supporta la tastiera fisica, cancella il PIN su errore 401 e consente il ritorno al login classico', async () => {
    vi.spyOn(api, 'cambiaOperatorePin').mockRejectedValue(new ErroreApi(401, 'PIN non valido.'));
    const suLoginClassico = vi.fn();

    render(CambioOperatorePin, { inizialiOperatori: elencoDemo, suLoginClassico });

    await fireEvent.keyDown(window, { key: '9' });
    await fireEvent.keyDown(window, { key: '9' });
    await fireEvent.keyDown(window, { key: '9' });
    await fireEvent.keyDown(window, { key: '9' });
    await fireEvent.keyDown(window, { key: 'Enter' });

    expect(await screen.findByText('PIN non valido.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', '0 cifre inserite');

    await fireEvent.click(screen.getByRole('button', { name: /Accedi con email e password/ }));
    expect(suLoginClassico).toHaveBeenCalledTimes(1);
  });

  it('mostra lo stato vuoto quando nessun operatore ha ancora un PIN', async () => {
    const suLoginClassico = vi.fn();
    render(CambioOperatorePin, {
      inizialiOperatori: { ...elencoDemo, operatori: [] },
      suLoginClassico,
    });

    expect(screen.getByText(/Nessun operatore ha ancora impostato un PIN/)).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Accedi con email e password' }));
    expect(suLoginClassico).toHaveBeenCalledTimes(1);
  });
});
