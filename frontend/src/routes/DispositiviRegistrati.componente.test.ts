import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DispositiviRegistrati from './DispositiviRegistrati.svelte';
import SchedaEssenziale from './SchedaEssenziale.svelte';
import { api, type DispositivoRegistrato } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,abc') },
}));

const dispDemo: DispositivoRegistrato[] = [
  {
    id: 'd1',
    nome: 'Tablet atrio tornelli',
    postazione: 'Atrio ingresso',
    impiantoId: 'imp-1',
    impiantoNome: 'Piscina',
    stato: 'ATTIVO',
    codiceScadeIl: null,
    creatoIl: '2026-12-01T08:00:00Z',
    abbinatoIl: '2026-12-01T08:05:00Z',
    ultimoUsoIl: '2026-12-14T08:30:00Z',
    revocatoIl: null,
    motivoRevoca: null,
    eQuestoDispositivo: true,
  },
  {
    id: 'd2',
    nome: 'Tablet vecchio',
    postazione: 'Spogliatoio',
    impiantoId: null,
    impiantoNome: null,
    stato: 'REVOCATO',
    codiceScadeIl: null,
    creatoIl: '2026-11-01T08:00:00Z',
    abbinatoIl: '2026-11-01T08:10:00Z',
    ultimoUsoIl: '2026-11-20T08:00:00Z',
    revocatoIl: '2026-11-25T09:00:00Z',
    motivoRevoca: 'Sostituito',
    eQuestoDispositivo: false,
  },
];

describe('DispositiviRegistrati (Variante B)', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    schermo.larga = true;
    vi.spyOn(api, 'dispositiviRegistrati').mockResolvedValue(dispDemo);
    vi.spyOn(api, 'impostazioniSicurezza').mockResolvedValue({
      richiediDispositivoSchedaCompleta: false,
      durataCodiceOre: 1,
      bloccoInattivitaMinuti: 10,
    });
    vi.spyOn(api, 'impianti').mockResolvedValue([{ id: 'imp-1', nome: 'Piscina' }]);
    vi.spyOn(api, 'consultazioniSchede').mockResolvedValue([
      {
        id: 'c1',
        personaId: 'p1',
        personaNome: 'Sofia Conti',
        consultataDaId: 's1',
        consultataDaNome: 'Luca Bianchi',
        istante: '2026-12-14T08:30:00Z',
        livello: 'ESSENZIALE',
        dispositivoId: 'd1',
        dispositivoNome: 'Tablet atrio tornelli',
      },
    ]);
    vi.spyOn(sessione, 'aggiorna').mockResolvedValue();
  });

  it('mostra le regole in ore, elenco dispositivi e pannello dettaglio con consultazioni', async () => {
    render(DispositiviRegistrati);
    expect(await screen.findByText('Regole di sicurezza')).toBeInTheDocument();
    expect(screen.getByText('Tempo per abbinare il dispositivo')).toBeInTheDocument();
    expect(await screen.findByText('Sofia Conti')).toBeInTheDocument();
  });

  it('salva le regole di sicurezza tramite BarraSalva', async () => {
    const salvaSpy = vi.spyOn(api, 'salvaImpostazioniSicurezza').mockResolvedValue({
      richiediDispositivoSchedaCompleta: true,
      durataCodiceOre: 4,
      bloccoInattivitaMinuti: 15,
    });
    render(DispositiviRegistrati);
    await screen.findByText('Sofia Conti');

    await fireEvent.click(screen.getByRole('checkbox', { name: 'Scheda completa solo su dispositivi registrati' }));
    const inp = screen.getByRole('spinbutton', { name: 'Tempo per abbinare il dispositivo in ore' });
    await fireEvent.input(inp, { target: { value: '4' } });
    const inpBlocco = screen.getByRole('spinbutton', { name: 'Blocco automatico per inattività in minuti' });
    await fireEvent.input(inpBlocco, { target: { value: '15' } });

    await fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(salvaSpy).toHaveBeenCalledWith({
      richiediDispositivoSchedaCompleta: true,
      durataCodiceOre: 4,
      bloccoInattivitaMinuti: 15,
    }));
  });

  it('crea un dispositivo e mostra il codice di abbinamento monouso', async () => {
    vi.spyOn(api, 'creaDispositivoRegistrato').mockResolvedValue({
      dispositivo: { ...dispDemo[0], id: 'd3', nome: 'Tablet bordo vasca', stato: 'IN_ATTESA', eQuestoDispositivo: false },
      codice: 'K7M4-P9X2',
      scadeIl: '2026-12-14T10:00:00Z',
    });
    render(DispositiviRegistrati);
    await screen.findByText('Sofia Conti');

    await fireEvent.click(screen.getByRole('button', { name: /Nuovo dispositivo/ }));
    await fireEvent.input(screen.getByPlaceholderText('Es. Tablet atrio tornelli'), { target: { value: 'Tablet bordo vasca' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Crea e mostra il codice' }));

    expect(await screen.findByTestId('codice-abbinamento')).toHaveTextContent('K7M4-P9X2');
  });

  it('revoca a due tocchi il dispositivo selezionato', async () => {
    const revSpy = vi.spyOn(api, 'revocaDispositivoRegistrato').mockResolvedValue({
      ...dispDemo[0],
      stato: 'REVOCATO',
      eQuestoDispositivo: false,
      revocatoIl: '2026-12-14T09:00:00Z',
    });
    render(DispositiviRegistrati);
    await screen.findByText('Sofia Conti');

    await fireEvent.click(screen.getByRole('button', { name: 'Revoca' }));
    expect(revSpy).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Revoca?' }));
    await waitFor(() => expect(revSpy).toHaveBeenCalledWith('d1'));
  });
});

describe('SchedaEssenziale (Livello 2)', () => {
  afterEach(() => {
    cleanup();
  });

  it('mostra solo dati essenziali in sola lettura con tutori di emergenza', async () => {
    vi.restoreAllMocks();
    sessione.utente = {
      accountId: 'a1', personaId: 'p0', email: 'staff@demo.leone', nome: 'Luca', cognome: 'Bianchi',
      ruoli: [{ ruolo: 'STAFF', impiantoId: null }], permessi: ['CLIENTI_ESSENZIALE'], admin: false,
      deveCambiarePassword: false,
      dispositivo: { id: 'd1', nome: 'Tablet atrio tornelli', postazione: 'Atrio', impiantoId: null },
    };
    vi.spyOn(api, 'schedaEssenziale').mockResolvedValue({
      persona: { id: 'p1', nome: 'Sofia', cognome: 'Conti', dataNascita: '2015-05-14', eta: 11, minorenne: true },
      certificato: { stato: 'VALIDO', tipo: 'NON_AGONISTICO', scadenza: '2027-09-18' },
      tesseramento: { valido: true, stagione: '2026/27' },
      abbonamenti: [{ id: 'ab1', tipo: 'CORSO', corso: 'Delfino Giallo', dal: '2026-09-15', al: '2027-06-30', residui: null, sospesoOggi: false }],
      turni: [{ corso: 'Delfino Giallo', giornoSettimana: 2, inizio: '17:00:00', fine: '17:45:00' }],
      tutori: [{ nome: 'Elena', cognome: 'Conti', relazione: 'Madre', telefono: '339 000 1122', delegatoRitiro: true }],
    });

    render(SchedaEssenziale, { id: 'p1' });
    expect(await screen.findByText('Sofia Conti')).toBeInTheDocument();
    expect(screen.getByText('Elena Conti')).toBeInTheDocument();
    expect(screen.getByText('Delegato al ritiro')).toBeInTheDocument();
    expect(screen.getByText(/Tablet atrio tornelli/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
