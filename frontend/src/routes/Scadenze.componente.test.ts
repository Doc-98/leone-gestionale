import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Me, type Scadenze as DatiScadenze, type VoceScadenza } from '../lib/api';
import { ambiente } from '../lib/ambiente.svelte';
import { sessione } from '../lib/sessione.svelte';
import Scadenze from './Scadenze.svelte';

/**
 * Scadenze: barra e filtro «entro», caselle, scarico CSV (ADR 0034), un solo messaggio nella card giusta,
 * riquadri e stati vuoti, barra di selezione comune, azioni con icona, «Mostra tutte» e posta non configurata. Dati inventati.
 */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI'], admin: false, deveCambiarePassword: false };
const vuote: DatiScadenze = { oggi: '2026-11-18', entro: 30, certificati: [], abbonamenti: [], tesseramento: [], pagamenti: [], postaConfigurata: true };
const voce = (n: string, giorni: number, email: string | null = `${n.toLowerCase()}@esempio.test`, tipo = 'ABBONAMENTO'): VoceScadenza => ({
  tipo, personaId: `p-${n}`, nome: n, cognome: 'Prova', eta: 30, descrizione: 'Abbonamento', corso: null, stagione: null,
  scadenza: '2026-11-18', giorni, riferimento: `r-${n}`, email, ultimoPromemoria: null, importo: null,
} as VoceScadenza);
const conDueGruppi: DatiScadenze = { ...vuote, abbonamenti: [voce('Anna', -3), voce('Bruno', 3)] };
const conRigheSelezione: DatiScadenze = { ...vuote, abbonamenti: [voce('Anna', -3), voce('Bruno', -2, null)] };

let chiesti: number[];
beforeEach(() => {
  chiesti = [];
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'scadenze').mockImplementation(async (entro: number) => {
    chiesti.push(entro);
    return { ...vuote, entro };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  ambiente.societa = '';
});

const tile = (nome: string) => screen.getByText(nome, { selector: '.lbl' }).closest('.tile') as HTMLElement;
const attendiRighe = () => screen.findByRole('link', { name: 'Anna Prova' });

describe('Scadenze – barra e «entro»', () => {
  it('«Entro quanti giorni» ha tre voci (7, 30, 60) e parte da 30', async () => {
    render(Scadenze);
    const gruppo = await screen.findByRole('group', { name: 'Entro quanti giorni' });
    const voci = within(gruppo).getAllByRole('button');
    expect(voci.map((b) => b.textContent)).toEqual(['7 giorni', '30 giorni', '60 giorni']);
    expect(within(gruppo).getByRole('button', { name: '30 giorni' })).toHaveAttribute('aria-pressed', 'true');
    expect(gruppo).toHaveClass('seg');
    expect(gruppo.style.getPropertyValue('--n')).toBe('3');
    await waitFor(() => expect(chiesti).toEqual([30]));
  });

  it('scegliere 60 chiede le scadenze a 60 giorni', async () => {
    render(Scadenze);
    const gruppo = await screen.findByRole('group', { name: 'Entro quanti giorni' });
    await fireEvent.click(within(gruppo).getByRole('button', { name: '60 giorni' }));
    await waitFor(() => expect(chiesti.at(-1)).toBe(60));
    expect(within(gruppo).getByRole('button', { name: '60 giorni' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('la vista sta nella barra di pagina e nella barra c\'è un solo segmentato', async () => {
    render(Scadenze);
    expect(screen.getByRole('heading', { level: 1, name: 'Scadenze' })).toBeInTheDocument();
    const vista = screen.getByRole('group', { name: 'Come mostrare le scadenze' });
    expect(vista.closest('header')).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Entro quanti giorni' }).closest('header')).toBeNull();
    await fireEvent.click(within(vista).getByRole('button', { name: 'Calendario' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Entro quanti giorni' })).toBeNull());
  });
});

describe('Scadenze – caselle', () => {
  it('la casella di ogni riga sta dentro una label (area di tocco da 44px)', async () => {
    const cert = {
      tipo: 'CERTIFICATO', personaId: 'p-anna', nome: 'Anna', cognome: 'Prova', eta: 30, descrizione: 'Certificato scaduto', corso: null, stagione: null,
      scadenza: '2026-11-10', giorni: -8, riferimento: 'c1', email: null, ultimoPromemoria: null, importo: null,
    };
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, certificati: [cert as never] });
    render(Scadenze);
    const casella = await screen.findByRole('checkbox', { name: 'Scegli Anna Prova' });
    const label = casella.closest('label');
    expect(label).toHaveClass('casella');
    expect(label?.querySelector('.quadro')).not.toBeNull();
  });
});

describe('Scadenze – scarica l\'elenco (ADR 0034)', () => {
  const cert = {
    tipo: 'CERTIFICATO', personaId: 'p-anna', nome: 'Anna', cognome: 'Prova', eta: 30, descrizione: 'Certificato "medico" scaduto', corso: null, stagione: null,
    scadenza: '2026-11-10', giorni: -8, riferimento: 'c1', email: null, ultimoPromemoria: null, importo: null,
  };

  it('senza scadenze il pulsante resta nella barra, spento', async () => {
    render(Scadenze);
    await waitFor(() => expect(chiesti).toEqual([30]));
    expect(screen.getByRole('button', { name: "Scarica l'elenco (.csv)" })).toBeDisabled();
  });

  it('scarica «<prefisso>-scadenze-<oggi>.csv» con BOM, «;» e virgolette', async () => {
    ambiente.societa = 'Leone XIII Sport';
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, certificati: [cert as never] });
    const creato = vi.fn(() => 'blob:prova');
    Object.assign(URL, { createObjectURL: creato, revokeObjectURL: vi.fn() });
    const nomi: (string | null)[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nomi.push(this.getAttribute('download')); });
    render(Scadenze);
    const pulsante = await screen.findByRole('button', { name: "Scarica l'elenco (.csv)" });
    await waitFor(() => expect(pulsante).toBeEnabled());
    await fireEvent.click(pulsante);
    expect(nomi).toEqual(['leone-scadenze-2026-11-18.csv']);
    const byte = new Uint8Array(await (creato.mock.calls[0] as unknown as [Blob])[0].arrayBuffer());
    expect([...byte.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const testo = new TextDecoder().decode(byte.slice(3));
    expect(testo).toBe('"Cognome";"Nome";"Età";"Cosa";"Scadenza";"Email";"Ultimo promemoria"\r\n"Prova";"Anna";"30";"Certificato ""medico"" scaduto";"10/11/2026";"";""');
  });
});

describe('Scadenze – messaggio nella card giusta', () => {
  it('«Promemoria inviato» compare sotto il gruppo della riga e il più recente toglie il precedente', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conDueGruppi);
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'INVIATA', errore: null });
    render(Scadenze);
    await attendiRighe();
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
    vi.spyOn(api, 'scadenze').mockResolvedValue(conDueGruppi);
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'ERRORE' as never, errore: 'casella piena' });
    render(Scadenze);
    await attendiRighe();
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
    vi.spyOn(api, 'scadenze').mockResolvedValue(conDueGruppi);
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'SENZA_EMAIL', errore: null });
    render(Scadenze);
    await attendiRighe();
    await fireEvent.click(screen.getByRole('button', { name: 'Manda un promemoria a Bruno Prova' }));
    const allarme = await screen.findByTestId('messaggio');
    const righe = allarme.querySelectorAll('.riga-b');
    expect(righe.length).toBe(2);
    expect(righe[0]).toHaveTextContent("Bruno Prova non ha un'email nella scheda.");
    expect(righe[1]).toHaveTextContent('Aggiungila dalla scheda del cliente, poi riprova.');
  });

  it('invio multiplo con un errore: attacco vero e seconda riga, nel posto sopra i gruppi', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, postaConfigurata: false, abbonamenti: [voce('Anna', -3), voce('Bruno', 3)] });
    const batch = vi.spyOn(api, 'inviaPromemoriaBatch').mockResolvedValue({ inviati: 0, registrati: 1, senzaEmail: 0, falliti: 1 });
    render(Scadenze);
    await attendiRighe();
    for (const n of ['Anna', 'Bruno']) await fireEvent.click(screen.getByRole('checkbox', { name: `Scegli ${n} Prova` }));
    await fireEvent.click(screen.getByRole('button', { name: /Manda 2 promemoria/ }));
    expect(batch).toHaveBeenCalledTimes(1);
    // con la posta spenta in cima c'è anche l'avviso fisso: l'esito dell'invio si cerca per il suo testo
    const avviso = (await screen.findByText('Promemoria non riuscito:')).closest('.msg') as HTMLElement;
    const righe = avviso.querySelectorAll('.riga-b');
    expect(righe[0]).toHaveTextContent('Promemoria non riuscito: 1 su 2.');
    expect(righe[0].querySelector('b')?.textContent).toBe('Promemoria non riuscito:');
    expect(righe[1]).toHaveTextContent('1 promemoria registrato.');
  });

  it('«fatto» e cambio di vista: il messaggio non resta', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conDueGruppi);
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'INVIATA', errore: null });
    render(Scadenze);
    await attendiRighe();
    await fireEvent.click(screen.getByRole('button', { name: 'Manda un promemoria a Anna Prova' }));
    await screen.findByTestId('messaggio');
    await fireEvent.click(within(screen.getByRole('group', { name: 'Come mostrare le scadenze' })).getByRole('button', { name: 'Calendario' }));
    await waitFor(() => expect(document.querySelectorAll('.msg').length).toBe(0));
  });

  it('se il ricaricamento dopo l\'invio fallisce resta l\'errore di caricamento, non il «fatto»', async () => {
    const spia = vi.spyOn(api, 'scadenze');
    spia.mockResolvedValueOnce(conDueGruppi);
    spia.mockRejectedValue(new Error('no'));
    vi.spyOn(api, 'inviaPromemoria').mockResolvedValue({ emailId: 'e1', stato: 'INVIATA', errore: null });
    render(Scadenze);
    await attendiRighe();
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
    await attendiRighe();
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

describe('Scadenze – selezione', () => {
  it('scegliere una riga mostra la barra comune con il conto, la nota e «Deseleziona tutto»', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRigheSelezione);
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
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRigheSelezione);
    render(Scadenze);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Scegli Bruno Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Deseleziona tutto' }));
    expect(screen.queryByRole('region', { name: 'Azioni sulle scadenze scelte' })).toBeNull();
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Scegli Anna Prova' })).toHaveFocus());
  });

  it('dopo l\'invio la selezione si toglie e il fuoco va alla prima casella', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRigheSelezione);
    vi.spyOn(api, 'inviaPromemoriaBatch').mockResolvedValue({ inviati: 1, registrati: 0, senzaEmail: 0, falliti: 0 });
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
    expect(avviso).not.toHaveAttribute('role');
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
    vi.spyOn(api, 'scadenze').mockResolvedValue(conRigheSelezione);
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
    const batch = vi.spyOn(api, 'inviaPromemoriaBatch').mockResolvedValue({ inviati: 1, registrati: 0, senzaEmail: 0, falliti: 0 });
    render(Scadenze);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Scegli Anna Prova' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Scegli Carla Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: /^Tesseramento/ }));
    const manda = await screen.findByRole('button', { name: 'Manda 1 promemoria' });
    await fireEvent.click(manda);
    await waitFor(() => expect(batch).toHaveBeenCalledTimes(1));
    expect(batch.mock.calls[0][0]).toEqual([{ personaId: 'p-Carla', tipo: 'TESSERAMENTO', riferimento: 'r-Carla' }]);
  });
});

describe('Scadenze – posta spenta', () => {
  it('tutti NON_INVIATA: un solo messaggio ambra (l\'avviso fisso) e il «fatto» verde', async () => {
    vi.spyOn(api, 'scadenze').mockResolvedValue({ ...vuote, postaConfigurata: false, abbonamenti: [voce('Anna', -3), voce('Bruno', -2)] });
    const batch = vi.spyOn(api, 'inviaPromemoriaBatch').mockResolvedValue({ inviati: 0, registrati: 2, senzaEmail: 0, falliti: 0 });
    const singolo = vi.spyOn(api, 'inviaPromemoria');
    render(Scadenze);
    await fireEvent.click(await screen.findByRole('checkbox', { name: 'Scegli Anna Prova' }));
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Scegli Bruno Prova' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Manda 2 promemoria' }));
    const fatto = await screen.findByText('2 promemoria registrati.');
    expect(fatto).toHaveClass('msg', 'ok');
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch).toHaveBeenCalledWith([
      { personaId: 'p-Anna', tipo: 'ABBONAMENTO', riferimento: 'r-Anna' },
      { personaId: 'p-Bruno', tipo: 'ABBONAMENTO', riferimento: 'r-Bruno' },
    ]);
    expect(singolo).not.toHaveBeenCalled();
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
