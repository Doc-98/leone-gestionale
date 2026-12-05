import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, type Evento, type Occorrenza, type SpazioPiano } from '../lib/api';
import Foglio from '../components/Foglio.svelte';
import CorsoForm from './CorsoForm.svelte';
import EccezioneForm from './EccezioneForm.svelte';
import EventoForm from './EventoForm.svelte';
import LezioneForm from './LezioneForm.svelte';

/** I moduli della Piscina nei fogli (blocco 7, lotto 2): `ModuloFoglio`, `btn-accent`, «Annulla», gerundio, errore su due righe. Dati inventati. */
const spazi: SpazioPiano[] = [
  { id: 'v1', impiantoId: 'i1', nome: 'Vasca grande', tipo: 'VASCA', padreId: null, assetto: null },
  { id: 'c1', impiantoId: 'i1', nome: 'Corsia 1', tipo: 'CORSIA', padreId: 'v1', assetto: 2 },
];
const evento: Evento = {
  id: 'e1', impiantoId: 'i1', tipo: 'LEZIONE_PRIVATA', titolo: 'Lezione di prova', data: '2026-12-02', dataFine: null, inizio: '17:00:00', fine: '18:00:00',
  spazi: ['c1'], istruttore: null, note: null, annullato: false,
};
const occorrenza: Occorrenza = {
  chiave: 'o1', tipo: 'LEZIONE', categoria: 'SCUOLA_NUOTO', colore: null, titolo: 'Delfini', dettaglio: null, data: '2026-12-02', inizio: '17:00:00', fine: '17:45:00',
  spazi: ['c1'], istruttore: null, stato: 'REGOLARE', nota: null, lezioneId: 'l1', corsoId: 'k1', eventoId: null, eccezioneId: null, dataOriginale: null, conflitti: [], iscritti: 1, posti: 8,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Un modulo dentro il suo foglio, come lo apre la pagina. */
function nelFoglio(Modulo: never, props: Record<string, unknown>, titolo: string, chiudi = () => {}) {
  return render(Foglio, {
    props: {
      titolo, chiudi,
      children: ((anchor: Comment) => (Modulo as (a: Comment, p: unknown) => void)(anchor, { ...props, chiudi })) as never,
    },
  });
}

describe('EccezioneForm – senza turno ricorrente', () => {
  it('invece di chiudersi in silenzio mostra un errore su due righe e il foglio resta aperto', async () => {
    const chiudi = vi.fn();
    const aggiungi = vi.spyOn(api, 'aggiungiEccezione');
    nelFoglio(EccezioneForm as never, { occorrenza: { ...occorrenza, lezioneId: null }, fatto: () => {} }, 'Salta o sposta · Delfini', chiudi);
    await fireEvent.click(screen.getByRole('button', { name: 'Segna come non tenuta' }));
    const errore = await screen.findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(aggiungi).not.toHaveBeenCalled();
    expect(chiudi).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('Moduli della Piscina – tutti in un ModuloFoglio', () => {
  const casi: [string, never, Record<string, unknown>, string, string][] = [
    ['CorsoForm', CorsoForm as never, { corso: null, impiantoId: 'i1', personale: [], fatto: () => {} }, 'Nuovo corso', 'Aggiungi il corso'],
    ['LezioneForm', LezioneForm as never, { corso: null, corsi: [], lezione: null, spazi, personale: [], fatto: () => {} }, 'Nuovo turno', 'Aggiungi il turno'],
    ['EventoForm', EventoForm as never, { evento: null, impiantoId: 'i1', spazi, personale: [], fatto: () => {}, annullato: () => {} }, 'Nuovo evento', "Aggiungi l'evento"],
    ['EccezioneForm', EccezioneForm as never, { occorrenza, fatto: () => {} }, 'Salta o sposta · Delfini', 'Segna come non tenuta'],
  ];
  for (const [nome, Modulo, props, titolo, primario] of casi) {
    it(`${nome}: un solo principale accent con il verbo e l'oggetto, «Annulla» accanto`, () => {
      const { container } = nelFoglio(Modulo, props, titolo);
      const foglio = screen.getByRole('dialog', { name: titolo });
      expect(within(foglio).getByRole('button', { name: primario })).toHaveClass('btn-accent');
      expect(within(foglio).getByRole('button', { name: 'Annulla' })).toHaveClass('btn-secondary');
      expect(container.querySelectorAll('.btn-primary')).toHaveLength(0);
      expect(foglio.querySelectorAll('.btn-accent')).toHaveLength(1);
      expect(foglio.querySelector('form.modulo')).not.toBeNull();
    });
  }

  it('«Annulla» chiude il foglio', async () => {
    const chiudi = vi.fn();
    nelFoglio(CorsoForm as never, { corso: null, impiantoId: 'i1', personale: [], fatto: () => {} }, 'Nuovo corso', chiudi);
    await fireEvent.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(chiudi).toHaveBeenCalled();
  });

  it('il salvataggio dice «Salvo…» (gerundio), il foglio non si chiude con Esc e «Annulla» è spento finché non finisce', async () => {
    let finisci: (v: unknown) => void = () => {};
    vi.spyOn(api, 'creaEvento').mockReturnValue(new Promise((r) => (finisci = r)) as never);
    const chiudi = vi.fn();
    const fatto = vi.fn();
    nelFoglio(EventoForm as never, { evento: null, impiantoId: 'i1', spazi, personale: [], fatto, annullato: () => {} }, 'Nuovo evento', chiudi);
    await fireEvent.submit(document.querySelector('form')!);
    const principale = await screen.findByRole('button', { name: 'Aggiungo…' });
    expect(principale).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Annulla' })).toBeDisabled();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(chiudi).not.toHaveBeenCalled();
    finisci({ valore: evento, avvisi: [] });
    await waitFor(() => expect(fatto).toHaveBeenCalledWith('Evento aggiunto al piano.', []));
    await waitFor(() => expect(chiudi).toHaveBeenCalled());
  });

  it('se il salvataggio fallisce l\'errore resta nel foglio, su due righe, con ciò che si era scritto', async () => {
    const { ErroreApi } = await import('../lib/api');
    vi.spyOn(api, 'creaEvento').mockRejectedValue(new ErroreApi(409, 'Lo spazio è occupato: c\'è già un evento.\nScegli un altro orario: poi riprova.'));
    const chiudi = vi.fn();
    nelFoglio(EventoForm as never, { evento: null, impiantoId: 'i1', spazi, personale: [], fatto: () => {}, annullato: () => {} }, 'Nuovo evento', chiudi);
    await fireEvent.input(document.querySelector('#evento-titolo')!, { target: { value: 'Gara di prova' } });
    await fireEvent.submit(document.querySelector('form')!);
    const errore = await screen.findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(errore.querySelector('b')).toHaveTextContent('Lo spazio è occupato:');
    expect((document.querySelector('#evento-titolo') as HTMLInputElement).value).toBe('Gara di prova');
    expect(chiudi).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: "Aggiungi l'evento" })).not.toBeDisabled();
  });

  it('un turno senza corso dice cosa manca in due righe e non chiama il server', async () => {
    const aggiungi = vi.spyOn(api, 'aggiungiLezione');
    nelFoglio(LezioneForm as never, { corso: null, corsi: [], lezione: null, spazi, personale: [], fatto: () => {} }, 'Nuovo turno');
    await fireEvent.submit(document.querySelector('form')!);
    const errore = await screen.findByTestId('messaggio');
    expect(errore.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(aggiungi).not.toHaveBeenCalled();
  });
});

describe('EventoForm – «Annulla l\'evento» è rosso e accanto c\'è «Torna indietro»', () => {
  it('un evento già fatto: uscita «Torna indietro», principale «Salva l\'evento», e «Annulla l\'evento» in rosso a due tocchi', async () => {
    const annullato = vi.fn();
    vi.spyOn(api, 'annullaEvento').mockResolvedValue({ ...evento, annullato: true });
    nelFoglio(EventoForm as never, { evento, impiantoId: 'i1', spazi, personale: [], fatto: () => {}, annullato }, "Modifica l'evento");
    const foglio = screen.getByRole('dialog', { name: "Modifica l'evento" });
    expect(within(foglio).getByRole('button', { name: 'Torna indietro' })).toBeInTheDocument();
    expect(within(foglio).queryByRole('button', { name: 'Annulla' })).toBeNull();
    expect(within(foglio).getByRole('button', { name: "Salva l'evento" })).toHaveClass('btn-accent');
    const rosso = within(foglio).getByRole('button', { name: "Annulla l'evento" });
    expect(rosso).toHaveClass('btn-danger');
    await fireEvent.click(rosso);
    expect(annullato).not.toHaveBeenCalled(); // il primo tocco arma, il secondo esegue
    await fireEvent.click(within(foglio).getByRole('button', { name: /Annulla\?/ }));
    await waitFor(() => expect(annullato).toHaveBeenCalled());
  });

  it('un evento nuovo non ha «Annulla l\'evento» e l\'uscita è «Annulla»', () => {
    nelFoglio(EventoForm as never, { evento: null, impiantoId: 'i1', spazi, personale: [], fatto: () => {}, annullato: () => {} }, 'Nuovo evento');
    expect(screen.queryByRole('button', { name: "Annulla l'evento" })).toBeNull();
    expect(screen.getByRole('button', { name: 'Annulla' })).toBeInTheDocument();
  });
});
