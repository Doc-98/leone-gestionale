import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import Oggi from './Oggi.svelte';
import { api, type Me } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';

const segreteria: Me = {
  accountId: 'a1', personaId: 'p0', email: 'segr@esempio.test',
  nome: 'Sara', cognome: 'Prova', ruoli: [{ ruolo: 'SEGRETERIA', impiantoId: null }],
  permessi: ['CLIENTI', 'BRACCIALETTI', 'PAGAMENTI'], admin: false, deveCambiarePassword: false,
};

describe('Oggi (Cockpit)', () => {
  beforeEach(() => {
    sessione.utente = segreteria;
    sessione.pronto = true;
    vi.spyOn(api, 'giornataBanco').mockResolvedValue({
      conteggi: { entrati: 18, conCarnet: 2, dentro: 7, entrate: 18, uscite: 11, fermati: 1 },
      linea: [],
      passaggi: [],
      turni: {},
      arrivati: {},
      sistemati: [],
      daSistemare: [
        {
          passaggioId: 'pass-1', istante: '2026-12-15T10:15:00Z', primaVolta: '2026-12-15T10:15:00Z',
          volte: 1, codice: 'B100',
          persona: { id: 'p-1', nome: 'Luca', cognome: 'Verdi', eta: 10, braccialettiAttivi: 1 },
          motivi: [{ regola: 'CERTIFICATO', codice: 'CERTIFICATO_SCADUTO', blocca: true, messaggio: 'Certificato scaduto', rimedio: 'Rinnova il certificato' }],
        },
      ],
    });
    vi.spyOn(api, 'scadenze').mockResolvedValue({ certificati: [], abbonamenti: [], tesseramento: [], daPagare: [] } as never);
    vi.spyOn(api, 'incassi').mockResolvedValue({ totale: 240, pagamenti: [{ id: '1' }, { id: '2' }] } as never);
    vi.spyOn(api, 'piano').mockResolvedValue({
      da: '2026-12-15', a: '2026-12-15', spazi: [], fasce: [], impiantiGestiti: [], impiantiIscrizioni: [],
      occorrenze: [
        {
          chiave: 'lez-1', tipo: 'LEZIONE', categoria: 'SCUOLA_NUOTO', colore: '#0b6e78',
          titolo: 'Delfino Giallo', dettaglio: null, data: '2026-12-15', inizio: '17:00:00', fine: '17:45:00',
          spazi: [], istruttore: null, stato: 'REGOLARE', nota: null, lezioneId: 'l1', corsoId: 'c1',
          eventoId: null, eccezioneId: null, dataOriginale: null, conflitti: [], iscritti: 10, posti: 10,
        },
      ],
    });
    vi.spyOn(api, 'schedaCliente').mockRejectedValue(new Error('non serve'));
    vi.spyOn(api, 'schedaAccessi').mockRejectedValue(new Error('non serve'));
    vi.spyOn(api, 'conto').mockRejectedValue(new Error('non serve'));
    vi.spyOn(api, 'borsellino').mockRejectedValue(new Error('non serve'));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    sessione.utente = null;
  });

  it('mostra KPI, lezioni di oggi e apre il Quick-Drawer cliccando un cliente da sistemare', async () => {
    render(Oggi);
    expect(await screen.findByText('Entrati oggi')).toBeInTheDocument();
    expect(screen.getByText('Delfino Giallo')).toBeInTheDocument();
    expect(screen.getByText('10/10')).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: /Luca Verdi/i }));
    expect(await screen.findByRole('dialog', { name: 'Luca Verdi' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Apri scheda completa/i })).toHaveAttribute('href', '#/clienti/p-1');
  });
});
