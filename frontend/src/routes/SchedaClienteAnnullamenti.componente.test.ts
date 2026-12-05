import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Abbonamento, type Me, type SchedaAccessi, type SchedaCliente as DatiScheda } from '../lib/api';
import { iso } from '../lib/date';
import { sessione } from '../lib/sessione.svelte';
import SchedaCliente from './SchedaCliente.svelte';

/**
 * Gli annullamenti nella scheda del cliente (ADR 0031): certificato, tesseramento e abbonamento si annullano dal foglio comune (motivo
 * facoltativo); la sospensione resta a due tocchi; il certificato «non più valido» ha il suo foglio e la sua pillola; le righe annullate
 * stanno a parte, sbiadite, con la riga dello storico. Persone e date inventate.
 */
const utente: Me = { accountId: 'a1', personaId: 'p0', email: 'segreteria@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: [], admin: true, deveCambiarePassword: false };
const oggi = iso(new Date());

const certificato = (extra: Record<string, unknown> = {}) => ({ id: 'k1', tipo: 'NON_AGONISTICO', rilasciatoIl: '2026-09-01', scadenza: '2099-09-01', note: null, firmatoDa: null, valido: true, ...extra });
const tesseramento = { id: 't1', stagione: '2026/27', dal: '2026-09-01', al: '2099-08-31', importo: null, pagatoIl: null, valido: true };
const abbonamento = {
  id: 'ab1', tipo: 'CORSO', corsoId: 'c1', corso: 'Nuoto base', volteASettimana: 2, ingressi: null, usati: 0, residui: null, ultimoIngresso: null,
  dal: '2026-09-01', al: '2099-06-30', alEffettivo: null, sospensioni: [], sospesoOggi: false, importo: 300, note: null, valido: true,
  offertaId: null, importoListino: null, motivoImporto: null,
} as Abbonamento;
const dati = (extra: Record<string, unknown> = {}) => ({
  persona: { id: 'p1', nome: 'Elia', cognome: 'Prova', dataNascita: '1990-05-04', eta: 36 },
  anagrafica: { sesso: 'M', luogoNascita: null, codiceFiscale: null },
  contatti: { email: null, telefono: null },
  famiglia: { tutori: [], assistiti: [], fratelli: [], destinatari: [] },
  consensi: [], email: [], certificati: [certificato()], tesseramenti: [], abbonamenti: [], annullati: [], turni: [], attesa: [],
  stagioneProposta: null, stagioniTesseramento: [], gruppi: [], ...extra,
}) as unknown as DatiScheda;
const accessi = {
  braccialetti: [], blocchi: [], goldenPass: [], autorizzazioni: [], passaggi: [],
  adesso: { verde: true, verso: 'ENTRATA', persona: null, codice: null, motivi: [], goldenPass: false },
} as unknown as SchedaAccessi;

const motivi = [{ id: 'm1', testo: 'Date sbagliate', conTesto: false }, { id: 'altro', testo: 'Altro', conTesto: true }];
async function apri(tab: 'documenti' | 'corsi', d: DatiScheda = dati()) {
  sessionStorage.setItem('scheda-cliente', tab);
  vi.spyOn(api, 'schedaCliente').mockResolvedValue(d);
  render(SchedaCliente, { props: { personaId: 'p1' } });
  await waitFor(() => expect(document.querySelector('.riassunto')).not.toBeNull());
}
const card = (titolo: string) => screen.getByRole('heading', { name: titolo, level: 3 }).closest('section') as HTMLElement;
const voci = () => screen.getAllByRole('menuitem').map((v) => v.textContent?.trim());

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'schedaAccessi').mockResolvedValue(accessi);
  vi.spyOn(api, 'corsi').mockResolvedValue([]);
  vi.spyOn(api, 'gruppi').mockResolvedValue([]);
  vi.spyOn(api, 'regoleBorsellino').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'metodiPagamento').mockResolvedValue([]);
  vi.spyOn(api, 'statoCreditiBraccialetto').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'conto').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'borsellino').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'motiviAnnullamento').mockResolvedValue(motivi);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('Scheda – certificato', () => {
  it('il «⋯» del certificato valido: «Annulla il certificato…» e, ultima e rossa, «Segna non più valido…»', async () => {
    await apri('documenti');
    await fireEvent.click(await screen.findByRole('button', { name: 'Altre azioni per il certificato non agonistico' }));
    expect(voci()).toEqual(['Annulla il certificato…', 'Segna non più valido…']);
    const items = screen.getAllByRole('menuitem');
    expect(items[1]).toHaveClass('rossa');
    expect(items[0]).not.toHaveClass('rossa');
  });

  it('«Annulla il certificato…» apre il foglio con il motivo facoltativo e niente testo: senza scelta il corpo è vuoto', async () => {
    const annulla = vi.spyOn(api, 'annullaVoce').mockResolvedValue(undefined);
    await apri('documenti');
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Annulla il certificato…' }));
    const foglio = await screen.findByRole('dialog', { name: /^Annullare il certificato con scadenza/ });
    expect(api.motiviAnnullamento).toHaveBeenCalledWith('CERTIFICATO');
    expect(within(foglio).getByText('facoltativo')).toBeInTheDocument();
    // una voce «Altro» non apre un campo di testo: il certificato non ha testo libero
    await fireEvent.click(await within(foglio).findByRole('button', { name: 'Altro' }));
    expect(within(foglio).queryByLabelText('Scrivi il motivo')).toBeNull();
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Altro' })); // un secondo tocco toglie la scelta
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Annulla il certificato' }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('certificati', 'k1', { motivoId: null, testo: null }));
    expect(await within(card('Certificato medico')).findByText('Certificato annullato.')).toBeInTheDocument();
  });

  it('«Segna non più valido…» apre il suo foglio: data di oggi, «Sospeso / Revocato» senza scelta, pulsante spento finché manca la causa', async () => {
    const segna = vi.spyOn(api, 'segnaNonValido').mockResolvedValue(undefined);
    await apri('documenti');
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Segna non più valido…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Segna il certificato non più valido' });
    const data = within(foglio).getByLabelText('Non vale dal') as HTMLInputElement;
    expect(data.value).toBe(oggi);
    expect(data.min).toBe('2026-09-01');
    const sospeso = within(foglio).getByRole('button', { name: 'Sospeso' });
    const revocato = within(foglio).getByRole('button', { name: 'Revocato' });
    expect(sospeso).toHaveAttribute('aria-pressed', 'false');
    expect(revocato).toHaveAttribute('aria-pressed', 'false');
    expect(within(foglio).getByRole('button', { name: 'Torna indietro' })).toBeInTheDocument();
    expect(within(foglio).getByText('Non torna valido: serve un certificato nuovo.')).toBeInTheDocument();
    expect(within(foglio).getByRole('button', { name: 'Spiega questo stato' })).toBeInTheDocument();
    const rosso = within(foglio).getByRole('button', { name: 'Segna non più valido' });
    expect(rosso).toBeDisabled();
    await fireEvent.click(revocato);
    expect(revocato).toHaveAttribute('aria-pressed', 'true');
    expect(rosso).toBeEnabled();
    await fireEvent.click(rosso);
    await waitFor(() => expect(segna).toHaveBeenCalledWith('k1', oggi, 'REVOCATO'));
    expect(await within(card('Certificato medico')).findByText('Certificato segnato non più valido.')).toBeInTheDocument();
  });

  it('una data prima del rilascio tiene spento il pulsante', async () => {
    await apri('documenti');
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Segna non più valido…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Segna il certificato non più valido' });
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Sospeso' }));
    expect(within(foglio).getByRole('button', { name: 'Segna non più valido' })).toBeEnabled();
    expect(within(foglio).queryByText(/prima del rilascio/)).toBeNull();
    await fireEvent.input(within(foglio).getByLabelText('Non vale dal'), { target: { value: '2026-08-01' } });
    expect(within(foglio).getByRole('button', { name: 'Segna non più valido' })).toBeDisabled();
    // il perché è detto sotto il campo
    expect(within(foglio).getByText('La data è prima del rilascio (01/09/2026).')).toBeInTheDocument();
    expect(within(foglio).getByLabelText('Non vale dal')).toHaveAttribute('aria-invalid', 'true');
  });

  it('la causa ancora da scegliere non è un errore della data: nessun messaggio sotto il campo', async () => {
    await apri('documenti');
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Segna non più valido…' }));
    const foglio = await screen.findByRole('dialog', { name: 'Segna il certificato non più valido' });
    expect(within(foglio).getByRole('button', { name: 'Segna non più valido' })).toBeDisabled();
    expect(within(foglio).getByLabelText('Non vale dal')).not.toHaveAttribute('aria-invalid');
    expect(foglio.querySelector('.msg.err')).toBeNull();
  });

  const segnato = certificato({ valido: false, nonValidoDal: '2026-11-03', nonValidoPerche: 'SOSPESO', nonValidoSegnatoDa: 'Giulia Rossi', nonValidoSegnatoIl: '2026-11-04T09:00:00Z' });

  it('segnato: la pillola «Non più valido dal 03/11/2026» (rossa) e sotto chi e quando; la riga non è sbiadita', async () => {
    await apri('documenti', dati({ certificati: [segnato] }));
    const riga = (await screen.findByText('sospeso · segnato il 04/11/2026 da Giulia Rossi')).closest('li') as HTMLElement;
    expect(within(riga).getByText('Non più valido dal 03/11/2026', { selector: '.pill' })).toHaveClass('ferma');
    expect(riga).not.toHaveClass('spento');
  });

  it('segnato: nel menu «Rimuovi lo stato «non più valido»» con la conferma a due tocchi color cloro, non rossa', async () => {
    const toglie = vi.spyOn(api, 'togliNonValido').mockResolvedValue(undefined);
    await apri('documenti', dati({ certificati: [segnato] }));
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    expect(voci()).toEqual(['Annulla il certificato…', 'Rimuovi lo stato «non più valido»']);
    expect(screen.queryByRole('menuitem', { name: 'Segna non più valido…' })).toBeNull();
    const voce = screen.getByRole('menuitem', { name: 'Rimuovi lo stato «non più valido»' });
    expect(voce).not.toHaveClass('rossa');
    await fireEvent.click(voce);
    expect(toglie).not.toHaveBeenCalled();
    const armata = screen.getByRole('menuitem', { name: /Rimuovi\?/ });
    expect(armata).toHaveClass('conf-armata', 'conf-cloro');
    await fireEvent.click(armata);
    await waitFor(() => expect(toglie).toHaveBeenCalledWith('k1'));
    expect(await within(card('Certificato medico')).findByText('Stato «non più valido» tolto.')).toBeInTheDocument();
  });

  it('un certificato scaduto non offre «Segna non più valido…»', async () => {
    await apri('documenti', dati({ certificati: [certificato({ valido: false, scadenza: '2026-01-01' })] }));
    await fireEvent.click(await screen.findByRole('button', { name: /Altre azioni per il certificato/ }));
    expect(voci()).toEqual(['Annulla il certificato…']);
  });
});

describe('Scheda – tesseramento e abbonamento', () => {
  it('tesseramento: l\'icona apre il foglio, con la conseguenza; un 409 sta dentro il foglio su due righe', async () => {
    vi.spyOn(api, 'annullaVoce').mockRejectedValue(new ErroreApi(409, 'Non si può annullare: ci sono già dei pagamenti.\nAnnullali prima: dal conto.'));
    await apri('documenti', dati({ tesseramenti: [tesseramento] }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla il tesseramento 2026/27 (registrato per errore)' }));
    const foglio = await screen.findByRole('dialog', { name: 'Annullare il tesseramento 2026/27?' });
    expect(api.motiviAnnullamento).toHaveBeenCalledWith('TESSERAMENTO');
    expect(within(foglio).getByText('Si annullano anche gli addebiti non pagati.')).toBeInTheDocument();
    await fireEvent.click(await within(foglio).findByRole('button', { name: 'Date sbagliate' }));
    await fireEvent.click(within(foglio).getByRole('button', { name: 'Annulla il tesseramento' }));
    const msg = await within(foglio).findByTestId('messaggio');
    expect(msg.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(msg.querySelector('b')).toHaveTextContent('Non si può annullare:');
    expect(api.annullaVoce).toHaveBeenCalledWith('tesseramenti', 't1', { motivoId: 'm1', testo: null });
    expect(within(card('Tesseramento')).queryByTestId('messaggio')).toBeNull();
  });

  it('abbonamento: «Altro» manda il testo; la conseguenza è nel foglio', async () => {
    const annulla = vi.spyOn(api, 'annullaVoce').mockResolvedValue(undefined);
    await apri('corsi', dati({ certificati: [], abbonamenti: [abbonamento] }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Altre azioni per Nuoto base' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: "Annulla l'abbonamento…" }));
    const foglio = await screen.findByRole('dialog', { name: "Annullare l'abbonamento Nuoto base?" });
    expect(within(foglio).getByText('Si annullano anche gli addebiti non pagati.')).toBeInTheDocument();
    await fireEvent.click(await within(foglio).findByRole('button', { name: 'Altro' }));
    await fireEvent.input(within(foglio).getByLabelText('Scrivi il motivo'), { target: { value: 'Iscritto al corso sbagliato' } });
    await fireEvent.click(within(foglio).getByRole('button', { name: "Annulla l'abbonamento" }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('abbonamenti', 'ab1', { motivoId: 'altro', testo: 'Iscritto al corso sbagliato' }));
  });

  it('la sospensione resta a due tocchi, senza foglio', async () => {
    const annulla = vi.spyOn(api, 'annullaSospensione').mockResolvedValue(undefined as never);
    const sosp = { id: 's1', dal: '2026-10-01', al: '2026-10-10', motivo: null, giorniAllungati: 10, credito: 0 };
    await apri('corsi', dati({ certificati: [], abbonamenti: [{ ...abbonamento, sospensioni: [sosp] }] }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Annulla la sospensione' }));
    expect(annulla).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.motiviAnnullamento).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: /Annulla\?/ }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('s1'));
  });
});

describe('Scheda – righe annullate', () => {
  const base = { annullatoIl: '2026-11-12T10:30:00Z', annullatoDa: 'Giulia Rossi', motivoTesto: null };

  it('certificato annullato: sbiadito, pillola «Annullato» e sotto la riga dello storico; il valido resta com\'è', async () => {
    await apri('documenti', dati({ annullati: [{ ...base, tipo: 'CERTIFICATO', id: 'k0', dettaglio: 'AGONISTICO', dal: '2026-09-03', al: '2027-10-15', motivoVoce: 'Persona sbagliata' }] }));
    const riga = (await screen.findByText('annullato il 12/11 da Giulia Rossi · Persona sbagliata')).closest('li') as HTMLElement;
    expect(riga).toHaveClass('spento');
    expect(within(riga).getByText('Annullato', { selector: '.pill' })).toBeInTheDocument();
    expect(within(riga).getByText(/Agonistico · scade il 15\/10\/2027/)).toBeInTheDocument();
    expect(within(riga).queryByRole('button')).toBeNull();
    expect(within(card('Certificato medico')).getByText('Valido', { selector: '.pill' })).toBeInTheDocument();
    expect(screen.getByText('annullato il 12/11 da Giulia Rossi · Persona sbagliata')).toHaveClass('riga-annullo', 'nome-2r');
  });

  it('tesseramento e abbonamento annullati: il testo libero solo con «Altro»; senza motivo la riga finisce con chi', async () => {
    await apri('documenti', dati({
      certificati: [],
      annullati: [
        { ...base, tipo: 'TESSERAMENTO', id: 't0', dettaglio: '2025/26', dal: '2025-09-01', al: '2026-08-31', motivoVoce: 'Altro', motivoTesto: 'Doppione della segreteria' },
        { ...base, tipo: 'ABBONAMENTO', id: 'a0', dettaglio: 'CARNET', dal: '2026-10-01', al: null, motivoVoce: null },
      ],
    }));
    expect(await screen.findByText('annullato il 12/11 da Giulia Rossi · Altro: Doppione della segreteria')).toBeInTheDocument();
    expect(within(card('Tesseramento')).getByText('2025/26 · 01/09/2025 – 31/08/2026')).toBeInTheDocument();
    // l'abbonamento è nell'altra scheda
    cleanup();
    await apri('corsi', dati({ certificati: [], annullati: [{ ...base, tipo: 'ABBONAMENTO', id: 'a0', dettaglio: 'CARNET', dal: '2026-10-01', al: null, motivoVoce: null }] }));
    expect(await screen.findByText('annullato il 12/11 da Giulia Rossi')).toBeInTheDocument();
    expect(screen.getByText('Carnet · dal 01/10/2026')).toBeInTheDocument();
    expect(screen.queryByText('Nessun abbonamento.')).toBeNull();
  });
});
