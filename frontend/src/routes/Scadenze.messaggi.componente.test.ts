import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me, type Scadenze as DatiScadenze, type VoceScadenza } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Scadenze from './Scadenze.svelte';

/** Scadenze: un solo messaggio per pagina, nel gruppo della riga toccata; riquadri colorati solo sopra zero; stati vuoti. Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI'], admin: false, deveCambiarePassword: false };
const voce = (n: string, giorni: number): VoceScadenza => ({
  tipo: 'ABBONAMENTO', personaId: `p-${n}`, nome: n, cognome: 'Prova', eta: 30, descrizione: 'Abbonamento', corso: null, stagione: null,
  scadenza: '2026-11-18', giorni, riferimento: `r-${n}`, email: `${n.toLowerCase()}@esempio.test`, ultimoPromemoria: null, importo: null,
});
const vuote: DatiScadenze = { oggi: '2026-11-18', entro: 30, certificati: [], abbonamenti: [], tesseramento: [], pagamenti: [], postaConfigurata: true };
const conRighe: DatiScadenze = { ...vuote, abbonamenti: [voce('Anna', -3), voce('Bruno', 3)] };

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const tile = (nome: string) => screen.getByText(nome, { selector: '.lbl' }).closest('.tile') as HTMLElement;

describe('Scadenze – messaggio nella card giusta', () => {
  it('«Promemoria inviato» compare sotto il gruppo della riga e il più recente toglie il precedente', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRighe);
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'INVIATA', errore: null });
    render(Scadenze);
    await fixture();
    const sezioni = document.querySelectorAll('section.gruppo');
    expect(sezioni.length).toBe(2);

    await fireEvent.click(screen.getByRole('button', { name: 'Manda un promemoria a Anna Prova' }));
    const primo = await within(sezioni[0] as HTMLElement).findByTestId('messaggio');
    expect(primo).toHaveTextContent('Promemoria inviato a anna@esempio.test.');
    expect(document.querySelectorAll('.msg').length).toBe(1);
    expect(document.querySelector('.pagina > .msg')).toBeNull(); // non in cima alla pagina

    await fireEvent.click(screen.getByRole('button', { name: 'Manda un promemoria a Bruno Prova' }));
    await waitFor(() => expect(within(sezioni[1] as HTMLElement).getByTestId('messaggio')).toHaveTextContent('bruno@esempio.test'));
    expect(within(sezioni[0] as HTMLElement).queryByTestId('messaggio')).toBeNull();
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });

  it('un invio non riuscito è un errore con l\'attacco in grassetto, nel gruppo della riga', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRighe);
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'ERRORE' as never, errore: 'casella piena' });
    render(Scadenze);
    await fixture();
    await fireEvent.click(screen.getByRole('button', { name: 'Manda un promemoria a Bruno Prova' }));
    const sezione = document.querySelectorAll('section.gruppo')[1] as HTMLElement;
    const allarme = await within(sezione).findByTestId('messaggio');
    expect(allarme.querySelector('b')?.textContent).toBe('Invio non riuscito:');
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });

  it('se il caricamento fallisce c\'è un solo messaggio e niente «Carico…»', async () => {
    vi.spyOn(api, 'scadenze').mockRejectedValue(new Error('no'));
    render(Scadenze);
    expect(await screen.findByTestId('messaggio')).toHaveTextContent('Non riesco a caricare le scadenze.');
    expect(screen.queryByText('Carico…')).toBeNull();
    expect(document.querySelectorAll('.msg').length).toBe(1);
  });
});

describe('Scadenze – altri messaggi', () => {
  it('senza email: due righe, la seconda dice cosa fare', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRighe);
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'SENZA_EMAIL', errore: null });
    render(Scadenze);
    await fixture();
    await fireEvent.click(screen.getByRole('button', { name: 'Manda un promemoria a Bruno Prova' }));
    const allarme = await screen.findByTestId('messaggio');
    const righe = allarme.querySelectorAll('.riga-b');
    expect(righe.length).toBe(2);
    expect(righe[0]).toHaveTextContent("Bruno Prova non ha un'email nella scheda.");
    expect(righe[1]).toHaveTextContent('Aggiungila dalla scheda del cliente, poi riprova.');
  });

  it('invio multiplo con un errore: attacco vero e seconda riga, nel posto sopra i gruppi', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, postaConfigurata: false, abbonamenti: [voce('Anna', -3), voce('Bruno', 3)] });
    const invia = vi.spyOn(api, 'inviaPromemoria');
    invia.mockResolvedValueOnce({ emailId: 'e1', stato: 'NON_INVIATA', errore: null });
    invia.mockRejectedValueOnce(new Error('no'));
    render(Scadenze);
    await fixture();
    for (const n of ['Anna', 'Bruno']) await fireEvent.click(screen.getByRole('checkbox', { name: `Scegli ${n} Prova` }));
    await fireEvent.click(screen.getByRole('button', { name: /Manda 2 promemoria/ }));
    // con la posta spenta in cima c'è anche l'avviso fisso: l'esito dell'invio si cerca per il suo testo
    const avviso = (await screen.findByText('Promemoria non riuscito:')).closest('.msg') as HTMLElement;
    const righe = avviso.querySelectorAll('.riga-b');
    expect(righe[0]).toHaveTextContent('Promemoria non riuscito: 1 su 2.');
    expect(righe[0].querySelector('b')?.textContent).toBe('Promemoria non riuscito:');
    expect(righe[1]).toHaveTextContent('1 promemoria registrato.');
  });

  it('«fatto» e cambio di vista: il messaggio non resta', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRighe);
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'INVIATA', errore: null });
    render(Scadenze);
    await fixture();
    await fireEvent.click(screen.getByRole('button', { name: 'Manda un promemoria a Anna Prova' }));
    await screen.findByTestId('messaggio');
    await fireEvent.click(within(screen.getByRole('group', { name: 'Come mostrare le scadenze' })).getByRole('button', { name: 'Calendario' }));
    await waitFor(() => expect(document.querySelectorAll('.msg').length).toBe(0));
  });

  it('se il ricaricamento dopo l\'invio fallisce resta l\'errore di caricamento, non il «fatto»', async () => {
    const spia = vi.spyOn(api, 'scadenze');
    spia.mockResolvedValueOnce(conRighe);
    spia.mockRejectedValue(new Error('no'));
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'INVIATA', errore: null });
    render(Scadenze);
    await fixture();
    await fireEvent.click(screen.getByRole('button', { name: 'Manda un promemoria a Anna Prova' }));
    expect(await screen.findByTestId('messaggio')).toHaveTextContent('Non riesco a caricare le scadenze.');
    expect(screen.queryByText(/Promemoria inviato/)).toBeNull();
  });
});

describe('Scadenze – riquadri', () => {
  it('a zero «Scaduti» e «Scadono oggi» non hanno colore', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(vuote);
    render(Scadenze);
    await screen.findByText('Nessuna scadenza nel periodo.');
    for (const n of ['Scaduti', 'Scadono oggi']) {
      expect(tile(n)).not.toHaveClass('t-ferma');
      expect(tile(n)).not.toHaveClass('t-warn');
    }
  });

  it('sopra zero «Scaduti» è rosso e «Scadono oggi» ambra', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, abbonamenti: [voce('Anna', -3), voce('Bruno', 0)] });
    render(Scadenze);
    await fixture();
    expect(tile('Scaduti')).toHaveClass('t-ferma');
    expect(tile('Scadono oggi')).toHaveClass('t-warn');
    expect(tile('Scaduti')).toHaveClass('tile');
    expect(tile('Scaduti').parentElement).toHaveClass('riep');
  });

  it('mentre carica i riquadri dicono «Carico…»', async () => {
    vi.spyOn(api, 'scadenze').mockReturnValue(new Promise(() => {}));
    render(Scadenze);
    expect(within(tile('Scaduti')).getByText('Carico…')).toBeInTheDocument();
    expect(screen.queryByText('…')).toBeNull();
  });
});

describe('Scadenze – stati vuoti', () => {
  it('senza scadenze: una riga grigia (StatoVuoto) dentro una card', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(vuote);
    render(Scadenze);
    const riga = (await screen.findByText('Nessuna scadenza nel periodo.')).closest('.stato-vuoto');
    expect(riga).not.toBeNull();
    expect(riga?.parentElement).toHaveClass('card');
  });
});

/** Aspetta che le righe siano disegnate */
async function fixture() {
  await screen.findByRole('link', { name: 'Anna Prova' });
}
