import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Campagne from './Campagne.svelte';
import ListaAttesa from './ListaAttesa.svelte';
import Percorsi from './Percorsi.svelte';

/** Brief «Audit UI/UX Ondata 3» §1.5: durante il caricamento iniziale, skeleton con role=status, aria-busy e «Carico…». */
const admin: Me = {
  accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova',
  ruoli: [{ ruolo: 'ADMIN', impiantoId: null }], permessi: ['CLIENTI', 'CORSI', 'CAMPAGNE', 'PAGAMENTI'] as Me['permessi'], admin: true, deveCambiarePassword: false,
};
beforeEach(() => {
  sessione.utente = admin;
  sessione.pronto = true;
  location.hash = '';
  // il backend non risponde mai: la schermata resta nel caricamento iniziale
  vi.stubGlobal('fetch', () => new Promise(() => {}));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessione.utente = null; localStorage.clear(); });

describe.each([['Campagne', Campagne], ['Lista d\'attesa', ListaAttesa], ['Percorsi', Percorsi]] as const)('%s – caricamento iniziale', (_nome, Componente) => {
  it('mostra lo skeleton: role=status, aria-busy=true e testo «Carico…»', () => {
    render(Componente as never);
    const stati = screen.getAllByRole('status');
    const scheletro = stati.find((s) => s.getAttribute('aria-busy') === 'true');
    expect(scheletro).toBeDefined();
    expect(scheletro!.textContent).toContain('Carico…');
  });
});
