import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me, type Scadenze as DatiScadenze, type VoceScadenza } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';
import Scadenze from './Scadenze.svelte';

/** Scadenze: barra di selezione comune, azioni vere con l'icona, avviso della posta, «Mostra tutte». Dati inventati. */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI'], admin: false, deveCambiarePassword: false };
const voce = (n: string, giorni: number, email: string | null = `${n.toLowerCase()}@esempio.test`, tipo = 'ABBONAMENTO'): VoceScadenza => ({
  tipo, personaId: `p-${n}`, nome: n, cognome: 'Prova', eta: 30, descrizione: 'Abbonamento', corso: null, stagione: null,
  scadenza: '2026-11-18', giorni, riferimento: `r-${n}`, email, ultimoPromemoria: null, importo: null,
} as VoceScadenza);
const vuote: DatiScadenze = { oggi: '2026-11-18', entro: 30, certificati: [], abbonamenti: [], tesseramento: [], pagamenti: [], postaConfigurata: true };
const conRighe: DatiScadenze = { ...vuote, abbonamenti: [voce('Anna', -3), voce('Bruno', -2, null)] };

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Scadenze – selezione', () => {
  it('scegliere una riga mostra la barra comune con il conto, la nota e «Deseleziona tutto»', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRighe);
    render(Scadenze);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Scegli Anna Prova' }));
    const barra = screen.getByRole('region', { name: 'Azioni sulle scadenze scelte' });
    expect(barra).toHaveClass('selezione'); // BarraSelezione, non una copia locale
    expect(within(barra).getByText('1 scadenza selezionata')).toBeInTheDocument();
    expect(barra).toHaveTextContent("1 con l'email");
    expect(within(barra).getByRole('button', { name: 'Manda 1 promemoria' })).toHaveClass('b-chiaro');
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Scegli Bruno Prova' }));
    expect(within(barra).getByText('2 scadenze selezionate')).toBeInTheDocument();
    expect(barra).toHaveTextContent("l'altra va chiamata");
  });

  it('«Deseleziona tutto» toglie la barra e porta il fuoco sulla prima casella', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRighe);
    render(Scadenze);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Scegli Bruno Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Deseleziona tutto' }));
    expect(screen.queryByRole('region', { name: 'Azioni sulle scadenze scelte' })).toBeNull();
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Scegli Anna Prova' })).toHaveFocus());
  });

  it('dopo l\'invio la selezione si toglie e il fuoco va alla prima casella', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRighe);
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'INVIATA', errore: null });
    render(Scadenze);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Scegli Anna Prova' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Scegli Bruno Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Manda 1 promemoria' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Azioni sulle scadenze scelte' })).toBeNull());
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Scegli Anna Prova' })).toHaveFocus());
  });
});

describe('Scadenze – azioni vere', () => {
  it('«Scegli il gruppo» e il rimedio sono pulsanti con l\'icona, senza la freccia scritta nel testo', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, certificati: [voce('Anna', -3, null, 'CERTIFICATO_MANCANTE')] });
    render(Scadenze);
    const gruppo = await screen.findByRole('button', { name: 'Scegli il gruppo' });
    expect(gruppo).toHaveClass('btn', 'btn-sm');
    expect(gruppo.querySelector('svg')).not.toBeNull();
    const rimedio = screen.getByRole('link', { name: /Registra il certificato/ });
    expect(rimedio).toHaveClass('btn', 'btn-sm', 'rimedio');
    expect(rimedio.querySelector('svg')).not.toBeNull();
    expect(rimedio.textContent).not.toContain('→');
    expect(document.body.textContent).not.toContain('→');
  });

  it('il rimedio è bordato di `ferma` solo per chi è già scaduto', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, abbonamenti: [voce('Anna', -3), voce('Dario', 10)] });
    render(Scadenze);
    expect(await screen.findByRole('link', { name: 'Rinnova: Anna Prova' })).toHaveClass('btn-sm', 'rimedio');
    const altro = screen.getByRole('link', { name: 'Rinnova: Dario Prova' });
    expect(altro).toHaveClass('btn', 'btn-secondary', 'btn-sm');
    expect(altro).not.toHaveClass('rimedio');
  });

  it('nel calendario «Vedi le altre N nell\'elenco» è un pulsante con la freccia', async () => {
    const molte = Array.from({ length: 14 }, (_, i) => voce(`P${String.fromCharCode(65 + i)}`, -5));
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, abbonamenti: molte });
    render(Scadenze);
    await fireEvent.click(within(await screen.findByRole('group', { name: 'Come mostrare le scadenze' })).getByRole('button', { name: 'Calendario' }));
    const altre = await screen.findByRole('button', { name: 'Vedi le altre 2 nell\'elenco' });
    expect(altre).toHaveClass('btn', 'btn-sm');
    expect(altre.querySelector('svg')).not.toBeNull();
  });
});

describe('Scadenze – «Mostra tutte»', () => {
  it('un gruppo lungo mostra 25 righe e «Mostra tutte le 30», poi «Solo le prime 25»', async () => {
    const molte = Array.from({ length: 30 }, (_, i) => voce(`Q${i}`, -5));
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, abbonamenti: molte });
    render(Scadenze);
    const apri = await screen.findByRole('button', { name: 'Mostra tutte le 30' });
    expect(apri).toHaveClass('btn-quieto', 'btn-sm');
    expect(apri).toHaveAttribute('aria-expanded', 'false');
    expect(document.querySelectorAll('.riga-scadenza').length).toBe(25);
    await fireEvent.click(apri);
    expect(document.querySelectorAll('.riga-scadenza').length).toBe(30);
    expect(screen.getByRole('button', { name: 'Solo le prime 25' })).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Scadenze – posta non configurata', () => {
  it('l\'avviso è ambra, su due righe con l\'attacco in grassetto, non un .hint', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, postaConfigurata: false });
    render(Scadenze);
    await screen.findByText(/Posta non configurata/);
    const avviso = document.querySelector('.msg') as HTMLElement;
    expect(avviso).toHaveAttribute('role', 'status');
    expect(avviso).toHaveClass('msg', 'err');
    const righe = avviso.querySelectorAll('.riga-b');
    expect(righe.length).toBe(2);
    expect(righe[0].querySelector('b')?.textContent).toBe('Posta non configurata:');
    expect(righe[1].querySelector('b')?.textContent).toBe('Dove vederli:');
    expect(document.querySelector('.hint')).toBeNull();
  });

  it('con la posta configurata l\'avviso non c\'è', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(vuote);
    render(Scadenze);
    await screen.findByText('Nessuna scadenza nel periodo.');
    expect(screen.queryByText(/Posta non configurata/)).toBeNull();
  });
});

describe('Scadenze – nota della selezione e righe nascoste', () => {
  it('un certificato mancante con l\'email non conta come «con l\'email»: nessun promemoria possibile', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, certificati: [voce('Anna', -3, 'anna@esempio.test', 'CERTIFICATO_MANCANTE')] });
    render(Scadenze);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Scegli Anna Prova' }));
    const barra = screen.getByRole('region', { name: 'Azioni sulle scadenze scelte' });
    expect(barra).toHaveTextContent('Nessun promemoria possibile: va chiamata');
    expect(barra).not.toHaveTextContent(/senza email/i);
  });

  it('cercando un nome, le righe scelte che non si vedono più escono dalla selezione', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRighe);
    render(Scadenze);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Scegli Anna Prova' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Scegli Bruno Prova' }));
    expect(screen.getByText('2 scadenze selezionate')).toBeInTheDocument();
    await fireEvent.input(screen.getByRole('searchbox', { name: 'Cerca per nome' }), { target: { value: 'Bruno' } });
    await waitFor(() => expect(screen.getByText('1 scadenza selezionata')).toBeInTheDocument());
    await fireEvent.input(screen.getByRole('searchbox', { name: 'Cerca per nome' }), { target: { value: '' } });
    expect(await screen.findByText('1 scadenza selezionata')).toBeInTheDocument(); // Anna non è tornata
    expect(screen.getByRole('checkbox', { name: 'Scegli Anna Prova' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Scegli Bruno Prova' })).toBeChecked();
  });

  it('cambiando filtro l\'invio parte solo per le righe visibili', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, abbonamenti: [voce('Anna', -3)], tesseramento: [voce('Carla', -2, 'carla@esempio.test', 'TESSERAMENTO')] });
    const invia = vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'INVIATA', errore: null });
    render(Scadenze);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Scegli Anna Prova' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Scegli Carla Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: /^Tesseramento/ }));
    const manda = await screen.findByRole('button', { name: 'Manda 1 promemoria' });
    await fireEvent.click(manda);
    await waitFor(() => expect(invia).toHaveBeenCalledTimes(1));
    expect(invia.mock.calls[0][0]).toMatchObject({ personaId: 'p-Carla' });
  });
});

describe('Scadenze – posta spenta', () => {
  it('tutti NON_INVIATA: un solo messaggio ambra (l\'avviso fisso) e il «fatto» verde', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, postaConfigurata: false, abbonamenti: [voce('Anna', -3), voce('Bruno', -2)] });
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'NON_INVIATA', errore: null });
    render(Scadenze);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Scegli Anna Prova' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Scegli Bruno Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Manda 2 promemoria' }));
    const fatto = await screen.findByText('2 promemoria registrati.');
    expect(fatto).toHaveClass('msg', 'ok');
    expect(document.querySelectorAll('.msg.err').length).toBe(1);
    expect(document.querySelector('.msg.err')).toHaveTextContent('Posta non configurata:');
  });

  it('invio singolo NON_INVIATA: «1 promemoria registrato.» in verde', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, postaConfigurata: false, abbonamenti: [voce('Anna', -3)] });
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'NON_INVIATA', errore: null });
    render(Scadenze);
    await fireEvent.click(await screen.findByRole('button', { name: 'Manda un promemoria a Anna Prova' }));
    const fatto = await screen.findByText('1 promemoria registrato.');
    expect(fatto).toHaveClass('msg', 'ok');
    expect(document.querySelectorAll('.msg.err').length).toBe(1);
  });
});
