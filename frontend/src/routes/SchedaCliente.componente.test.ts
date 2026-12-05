import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Me, type SchedaAccessi, type SchedaCliente as DatiScheda } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import SchedaCliente from './SchedaCliente.svelte';

/**
 * La scheda con l'`api` finta: il messaggio dell'ultima azione finisce nella card dove si è toccato, e uno solo per
 * tutta la pagina. Persone inventate.
 */
const utente: Me = { accountId: 'a1', personaId: 'p0', email: 'segreteria@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: [], admin: true, deveCambiarePassword: false };

const scheda = {
  persona: { id: 'p1', nome: 'Elia', cognome: 'Prova', dataNascita: '1990-05-04', eta: 36 },
  anagrafica: { sesso: 'M', luogoNascita: null, codiceFiscale: null },
  contatti: { email: null, telefono: null },
  famiglia: { tutori: [], assistiti: [], fratelli: [], destinatari: [] },
  consensi: [{ id: 'c1', tipo: 'TRATTAMENTO', firmatoDa: 'Elia Prova', datoIl: '2026-09-01', validoFino: null, email: true, sms: false, cartaceo: false, revocatoIl: null, valido: true }],
  email: [],
  certificati: [{ id: 'k1', tipo: 'NON_AGONISTICO', rilasciatoIl: '2026-09-01', scadenza: '2027-09-01', note: null, firmatoDa: null, valido: true }],
  tesseramenti: [],
  abbonamenti: [],
  turni: [],
  attesa: [],
  stagioneProposta: null,
  stagioniTesseramento: [],
  gruppi: [],
} as unknown as DatiScheda;
const accessi = {
  braccialetti: [], blocchi: [], goldenPass: [], autorizzazioni: [], passaggi: [],
  adesso: { verde: true, verso: 'ENTRATA', persona: null, codice: null, motivi: [], goldenPass: false },
} as unknown as SchedaAccessi;

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  sessionStorage.setItem('scheda-cliente', 'documenti');
  vi.spyOn(api, 'schedaAccessi').mockResolvedValue(accessi);
  vi.spyOn(api, 'corsi').mockResolvedValue([]);
  vi.spyOn(api, 'gruppi').mockResolvedValue([]);
  vi.spyOn(api, 'regoleBorsellino').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'metodiPagamento').mockResolvedValue([]);
  vi.spyOn(api, 'statoCreditiBraccialetto').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'conto').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'borsellino').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'motiviAnnullamento').mockResolvedValue([{ id: 'm1', testo: 'Date sbagliate', conTesto: false }]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

const card = (titolo: string) => screen.getByRole('heading', { name: titolo, level: 3 }).closest('section') as HTMLElement;

/** Annulla il certificato dal «⋯»: si apre il foglio «Annulla…» (motivo facoltativo) e si preme il rosso. Restituisce il foglio. */
async function annullaIlCertificato() {
  await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
  await fireEvent.click(screen.getByRole('menuitem', { name: 'Annulla il certificato…' }));
  const foglio = await screen.findByRole('dialog', { name: /Annullare il certificato/ });
  const rosso = within(foglio).getByRole('button', { name: 'Annulla il certificato' });
  await waitFor(() => expect(rosso).toBeEnabled());
  await fireEvent.click(rosso);
  return foglio;
}

describe('SchedaCliente – il messaggio sta nella card dove si è toccato', () => {
  it('un «fatto» compare nella card del certificato e non nelle altre', async () => {
    vi.spyOn(api, 'schedaCliente').mockResolvedValue(scheda);
    vi.spyOn(api, 'annullaVoce').mockResolvedValue(undefined as never);
    render(SchedaCliente, { props: { personaId: 'p1' } });
    await annullaIlCertificato();
    await waitFor(() => expect(within(card('Certificato medico')).getByText('Certificato annullato.')).toBeInTheDocument());
    expect(within(card('Tesseramento')).queryByText('Certificato annullato.')).toBeNull();
    expect(within(card('Consensi privacy')).queryByText('Certificato annullato.')).toBeNull();
    expect(screen.getAllByText('Certificato annullato.')).toHaveLength(1);
  });

  it('un errore dell\'azione resta dentro il foglio (che resta aperto), su due righe con l\'attacco in grassetto', async () => {
    vi.spyOn(api, 'schedaCliente').mockResolvedValue(scheda);
    vi.spyOn(api, 'annullaVoce').mockRejectedValue(new ErroreApi(409, 'Non si può annullare: il certificato è già stato usato.\nRevocalo: dal tornello.'));
    render(SchedaCliente, { props: { personaId: 'p1' } });
    const foglio = await annullaIlCertificato();
    const msg = await within(foglio).findByTestId('messaggio');
    expect(foglio).toBeInTheDocument();
    expect(within(card('Certificato medico')).queryByTestId('messaggio')).toBeNull();
    expect(msg.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(msg.querySelector('b')).toHaveTextContent('Non si può annullare:');
  });

  it('se il ricaricamento dopo l\'azione fallisce, un solo messaggio nella card: il «fatto» più l\'avviso (l\'azione è registrata)', async () => {
    const leggi = vi.spyOn(api, 'schedaCliente').mockResolvedValueOnce(scheda).mockRejectedValue(new ErroreApi(503, 'Il server non risponde.'));
    vi.spyOn(api, 'annullaVoce').mockResolvedValue(undefined as never);
    render(SchedaCliente, { props: { personaId: 'p1' } });
    await annullaIlCertificato();
    const msg = await within(card('Certificato medico')).findByText(/Non riesco ad aggiornare la scheda/);
    const riquadro = msg.closest('p') as HTMLElement;
    expect(riquadro).not.toHaveAttribute('role'); // non è un errore: l'azione è riuscita
    expect(riquadro.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(riquadro.querySelector('.riga-b')).toHaveTextContent('Certificato annullato.');
    expect(riquadro.querySelectorAll('b')).toHaveLength(1); // il grassetto solo sull'avviso
    expect(screen.getByTestId('messaggio')).not.toHaveAttribute('role'); // non è un errore: l'azione è riuscita
    expect(screen.queryByText(/Il server non risponde/)).toBeNull();
    expect(leggi).toHaveBeenCalledTimes(2);
  });

  it('una scheda che non si apre mostra l\'errore in una card, non una riga nuda', async () => {
    vi.spyOn(api, 'schedaCliente').mockRejectedValue(new ErroreApi(404, 'Persona non trovata: la scheda non esiste.\nTorna ai clienti: e cerca di nuovo.'));
    render(SchedaCliente, { props: { personaId: 'p1' } });
    const msg = await screen.findByTestId('messaggio');
    expect(msg.closest('section')).not.toBeNull();
    expect(msg.querySelector('b')).toHaveTextContent('Persona non trovata:');
  });
});
