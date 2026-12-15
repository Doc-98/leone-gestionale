import { cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MetodiPagamento from '../routes/MetodiPagamento.svelte';
import type { Me, MetodoPagamento } from '../lib/api';
import { annunciCorrenti } from '../lib/annuncia';
import { sessione } from '../lib/sessione.svelte';
import ElencoModificabile from './ElencoModificabile.svelte';

afterEach(cleanup);

interface Voce { id: string; nome: string; acceso: boolean; fisso?: boolean }
const voci = (): Voce[] => [
  { id: 'a', nome: 'Contanti', acceso: true },
  { id: 'b', nome: 'Carta', acceso: false },
  { id: 'c', nome: 'Satispay', acceso: true },
  { id: 'd', nome: 'Borsellino', acceso: true, fisso: true },
];
const riga = createRawSnippet((el: () => Voce) => ({ render: () => `<strong>${el().nome}</strong>` }));

function monta(extra: Record<string, unknown> = {}) {
  const prop = {
    elementi: voci(),
    modificabile: true,
    nome: (v: Voce) => v.nome,
    nomeElemento: 'metodo',
    riga,
    acceso: (v: Voce) => v.acceso,
    haCestino: (v: Voce) => !v.fisso,
    onriordina: vi.fn(),
    onaggiungi: vi.fn(),
    onacceso: vi.fn(),
    onelimina: vi.fn(),
    ...extra,
  };
  render(ElencoModificabile, { props: prop as never });
  return prop as typeof prop & { onriordina: ReturnType<typeof vi.fn>; onaggiungi: ReturnType<typeof vi.fn>; onacceso: ReturnType<typeof vi.fn>; onelimina: ReturnType<typeof vi.fn> };
}
const nomiInOrdine = () => screen.getAllByLabelText(/^Sposta «/).map((e) => e.getAttribute('aria-label')!.slice(8, -1));

describe('ElencoModificabile – maniglia e tastiera', () => {
  it('freccia giù sposta di un posto, chiama onriordina con gli id e annuncia', async () => {
    const p = monta();
    screen.getByLabelText('Sposta «Contanti»').focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(p.onriordina).toHaveBeenCalledWith(['b', 'a', 'c', 'd']);
    expect(nomiInOrdine()).toEqual(['Carta', 'Contanti', 'Satispay', 'Borsellino']);
    expect(screen.getByRole('status')).toHaveTextContent('Contanti spostato al posto 2 di 4');
  });

  it('il fuoco resta sulla maniglia dopo lo spostamento, così si può continuare', async () => {
    monta();
    screen.getByLabelText('Sposta «Contanti»').focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    await waitFor(() => expect(nomiInOrdine()).toEqual(['Carta', 'Satispay', 'Contanti', 'Borsellino']));
    expect(screen.getByLabelText('Sposta «Contanti»')).toHaveFocus();
  });

  it('ai bordi non cambia nulla e non chiama onriordina', async () => {
    const p = monta();
    screen.getByLabelText('Sposta «Contanti»').focus();
    await userEvent.keyboard('{ArrowUp}');
    screen.getByLabelText('Sposta «Borsellino»').focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(p.onriordina).not.toHaveBeenCalled();
    expect(nomiInOrdine()).toEqual(['Contanti', 'Carta', 'Satispay', 'Borsellino']);
  });

  it('se onriordina fallisce: prima l\'ordine cambia, poi torna com\'era, il fuoco torna sulla maniglia e si annuncia', async () => {
    let rifiuta!: (e: Error) => void;
    const p = monta({ onriordina: vi.fn(() => new Promise((_, r) => (rifiuta = r))) });
    screen.getByLabelText('Sposta «Contanti»').focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(p.onriordina).toHaveBeenCalledWith(['b', 'a', 'c', 'd']);
    expect(nomiInOrdine()).toEqual(['Carta', 'Contanti', 'Satispay', 'Borsellino']);
    rifiuta(new Error('no'));
    await waitFor(() => expect(nomiInOrdine()).toEqual(['Contanti', 'Carta', 'Satispay', 'Borsellino']));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Ordine non salvato: Contanti è tornato al posto 1'));
    expect(screen.getByLabelText('Sposta «Contanti»')).toHaveFocus();
  });

  it('due frecce di fila con salvataggio lento: l\'ordine non salta, le chiamate partono una alla volta e il fuoco resta', async () => {
    const attesa = () => new Promise((r) => setTimeout(r, 15));
    let ordine = voci();
    const chiamate: string[][] = [];
    let aggiorna!: (props: Record<string, unknown>) => Promise<void>;
    const onriordina = vi.fn(async (ids: string[]) => {
      chiamate.push(ids);
      await attesa();
      ordine = ids.map((id) => ordine.find((v) => v.id === id)!);
      await aggiorna({ elementi: ordine });
    });
    const risultato = render(ElencoModificabile, { props: {
      elementi: ordine, modificabile: true, nome: (v: Voce) => v.nome, nomeElemento: 'metodo', riga, acceso: (v: Voce) => v.acceso, onriordina,
    } as never });
    aggiorna = risultato.rerender as never;
    screen.getByLabelText('Sposta «Contanti»').focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(nomiInOrdine()).toEqual(['Carta', 'Satispay', 'Contanti', 'Borsellino']);
    await waitFor(() => expect(onriordina).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 80));
    expect(chiamate).toEqual([['b', 'a', 'c', 'd'], ['b', 'c', 'a', 'd']]);
    expect(nomiInOrdine()).toEqual(['Carta', 'Satispay', 'Contanti', 'Borsellino']);
    expect(screen.getByLabelText('Sposta «Contanti»')).toHaveFocus();
  });

  it('la maniglia dice come si usa (aria-describedby)', () => {
    monta();
    const d = screen.getByLabelText('Sposta «Contanti»').getAttribute('aria-describedby')!;
    expect(document.getElementById(d)).toHaveTextContent('Frecce su e giù per spostare');
  });

  it('due spostamenti uguali di fila vengono annunciati tutti e due (la regione si svuota prima)', async () => {
    monta();
    screen.getByLabelText('Sposta «Contanti»').focus();
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Contanti spostato al posto 2 di 4'));
    await userEvent.keyboard('{ArrowUp}{ArrowDown}');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Contanti spostato al posto 2 di 4'));
  });
});

describe('ElencoModificabile – interruttore', () => {
  it('è un switch con aria-checked secondo lo stato e chiama onacceso con il valore nuovo', async () => {
    const p = monta();
    expect(screen.getByRole('switch', { name: 'Acceso: «Contanti»' })).toHaveAttribute('aria-checked', 'true');
    const carta = screen.getByRole('switch', { name: 'Acceso: «Carta»' });
    expect(carta).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(carta);
    expect(p.onacceso).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }), true);
    await userEvent.click(screen.getByRole('switch', { name: 'Acceso: «Contanti»' }));
    expect(p.onacceso).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'a' }), false);
  });

  it('una riga spenta ha tutti i controlli attivi', () => {
    monta();
    expect(screen.getByRole('switch', { name: 'Acceso: «Carta»' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Elimina «Carta»' })).toBeEnabled();
    expect(screen.getByLabelText('Sposta «Carta»')).toBeEnabled();
  });

  it('haInterruttore falso nasconde l\'interruttore di quella riga', () => {
    monta({ haInterruttore: (v: Voce) => !v.fisso });
    expect(screen.queryByRole('switch', { name: 'Acceso: «Borsellino»' })).toBeNull();
    expect(screen.getByRole('switch', { name: 'Acceso: «Carta»' })).toBeTruthy();
  });
});

describe('ElencoModificabile – cestino a due tocchi', () => {
  it('il primo tocco arma («Elimina?»), il secondo elimina', async () => {
    const p = monta();
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «Carta»' }));
    expect(p.onelimina).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Elimina\?/ })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /Elimina\?/ }));
    expect(p.onelimina).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
  });

  it('il messaggio di blocco restituito da onelimina compare sotto la riga', async () => {
    monta({ onelimina: vi.fn().mockResolvedValue('Satispay ha ancora 2 pagamenti da incassare') });
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «Satispay»' }));
    await userEvent.click(screen.getByRole('button', { name: /Elimina\?/ }));
    const avviso = await screen.findByTestId('messaggio');
    expect(avviso).toHaveTextContent('Satispay ha ancora 2 pagamenti da incassare');
    expect(avviso).not.toHaveAttribute('role');
    await vi.waitFor(() => expect(annunciCorrenti().alert).toBe('Satispay ha ancora 2 pagamenti da incassare'));
    // la regione dello spostamento è un'altra: l'errore non viene letto due volte
    expect(screen.getByRole('status')).not.toHaveTextContent('Satispay ha ancora');
    expect(screen.getByLabelText('Sposta «Satispay»')).toBeTruthy();
  });

  it('il messaggio di blocco su due righe: ogni riga ha l\'attacco in grassetto', async () => {
    monta({ onelimina: vi.fn().mockResolvedValue("Non si può eliminare: 120 turni nello storico usano Postazione 3.\nPuoi spegnerla: quei turni restano com'erano.") });
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «Satispay»' }));
    await userEvent.click(screen.getByRole('button', { name: /Elimina\?/ }));
    const avviso = await screen.findByTestId('messaggio');
    const grassetti = [...avviso.querySelectorAll('b')].map((b) => b.textContent);
    expect(grassetti).toEqual(['Non si può eliminare:', 'Puoi spegnerla:']);
    expect(avviso.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(avviso).toHaveTextContent("Non si può eliminare: 120 turni nello storico usano Postazione 3. Puoi spegnerla: quei turni restano com'erano.");
  });

  it('un messaggio di una riga senza «:» resta normale, senza grassetto', async () => {
    monta({ onelimina: vi.fn().mockResolvedValue('Satispay ha ancora 2 pagamenti da incassare') });
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «Satispay»' }));
    await userEvent.click(screen.getByRole('button', { name: /Elimina\?/ }));
    const avviso = await screen.findByTestId('messaggio');
    expect(avviso.querySelector('b')).toBeNull();
  });

  it('con conferma «Rimuovi?» il cestino si chiama «Rimuovi «X»»', async () => {
    const p = monta({ conferma: 'Rimuovi?' });
    expect(screen.queryByRole('button', { name: 'Elimina «Carta»' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Rimuovi «Carta»' }));
    await userEvent.click(screen.getByRole('button', { name: /Rimuovi\?/ }));
    expect(p.onelimina).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
  });

  it('il messaggio di blocco sparisce alla prossima azione nell\'elenco', async () => {
    monta({ onelimina: vi.fn().mockResolvedValue('Satispay ha ancora 2 pagamenti da incassare') });
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «Satispay»' }));
    await userEvent.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await screen.findByTestId('messaggio');
    screen.getByLabelText('Sposta «Contanti»').focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.queryByTestId('messaggio')).toBeNull();
  });

  it('dopo un\'eliminazione riuscita il fuoco va alla maniglia della riga dopo, o prima se era l\'ultima, o ad «Aggiungi»', async () => {
    let aggiorna!: (props: Record<string, unknown>) => Promise<void>;
    let el = voci().filter((v) => !v.fisso);
    const onelimina = vi.fn(async (v: Voce) => {
      el = el.filter((x) => x.id !== v.id);
      await aggiorna({ elementi: el });
    });
    const r = render(ElencoModificabile, { props: { elementi: el, modificabile: true, nome: (v: Voce) => v.nome, nomeElemento: 'metodo', riga, acceso: (v: Voce) => v.acceso, onelimina, onaggiungi: vi.fn() } as never });
    aggiorna = r.rerender as never;
    const elimina = async (nome: string) => {
      await userEvent.click(screen.getByRole('button', { name: `Elimina «${nome}»` }));
      await userEvent.click(screen.getByRole('button', { name: /Elimina\?/ }));
    };
    await elimina('Carta');
    await waitFor(() => expect(screen.getByLabelText('Sposta «Satispay»')).toHaveFocus());
    await elimina('Satispay');
    await waitFor(() => expect(screen.getByLabelText('Sposta «Contanti»')).toHaveFocus());
    await elimina('Contanti');
    await waitFor(() => expect(screen.getByRole('button', { name: /Aggiungi un metodo/ })).toHaveFocus());
  });

  it('una riga senza cestino (il borsellino) non lo mostra', () => {
    monta();
    expect(screen.queryByRole('button', { name: 'Elimina «Borsellino»' })).toBeNull();
  });
});

describe('ElencoModificabile – aggiungere, vuoto, sola lettura', () => {
  it('«Aggiungi un metodo…» (con i puntini) chiama onaggiungi', async () => {
    const p = monta();
    await userEvent.click(screen.getByRole('button', { name: 'Aggiungi un metodo…' }));
    expect(p.onaggiungi).toHaveBeenCalledOnce();
  });

  it('senza foglio niente puntini', () => {
    monta({ apreFoglio: false });
    expect(screen.getByRole('button', { name: 'Aggiungi un metodo' })).toBeTruthy();
  });

  it('elenco vuoto: «Nessun metodo.» senza pulsante e sotto la riga «Aggiungi»', () => {
    monta({ elementi: [] });
    const vuoto = screen.getByText('Nessun metodo.');
    expect(within(vuoto.parentElement!).queryByRole('button')).toBeNull();
    expect(screen.getAllByRole('button', { name: /Aggiungi un metodo/ })).toHaveLength(1);
  });

  it('con «una» il testo si accorda', () => {
    monta({ elementi: [], nomeElemento: 'voce', articolo: 'una' });
    expect(screen.getByText('Nessuna voce.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aggiungi una voce…' })).toBeTruthy();
  });

  it('sola lettura: niente maniglia, interruttore, cestino né «Aggiungi»; la riga spenta dice «Spento»', () => {
    monta({ modificabile: false });
    expect(screen.queryByLabelText(/^Sposta «/)).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Elimina «/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Aggiungi/ })).toBeNull();
    expect(screen.getByText('Contanti')).toBeVisible();
    expect(screen.getAllByText('Spento')).toHaveLength(1);
  });

  it('sola lettura e vuoto: «Nessun metodo.» e nessun «Aggiungi»', () => {
    monta({ elementi: [], modificabile: false });
    expect(screen.getByText('Nessun metodo.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Aggiungi/ })).toBeNull();
  });
});

describe('ElencoModificabile – riordinabile', () => {
  it('riordinabile false: niente maniglia né suggerimento delle frecce, il resto resta', () => {
    monta({ riordinabile: false });
    expect(screen.queryByLabelText(/^Sposta «/)).toBeNull();
    expect(screen.queryByText('Frecce su e giù per spostare')).toBeNull();
    expect(screen.getAllByRole('switch')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Elimina «Carta»' })).toBeTruthy();
  });
  it('di default si riordina (come nei metodi di pagamento)', () => {
    monta();
    expect(screen.getAllByLabelText(/^Sposta «/)).toHaveLength(4);
  });
});

describe('ElencoModificabile – fuoco senza maniglie', () => {
  it('riordinabile false: dopo un\'eliminazione il fuoco passa a un controllo della riga vicina, non si perde', async () => {
    const { default: Prova } = await import('../prova/ElencoRiordinaProva.svelte');
    render(Prova);
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «Contanti»' }));
    await userEvent.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(screen.queryByText('Contanti')).toBeNull());
    expect(document.body).not.toBe(document.activeElement);
    expect(within(screen.getByRole('list')).getByText('Carta').closest('li')!.contains(document.activeElement)).toBe(true);
  });
});

describe('ElencoModificabile – apertura', () => {
  it('con onapri il contenuto è un pulsante che passa l\'elemento e dichiara il foglio', async () => {
    const onapri = vi.fn();
    monta({ onapri });
    expect(screen.getByText('Carta').closest('button')).toHaveAttribute('aria-haspopup', 'dialog');
    await userEvent.click(screen.getByText('Carta'));
    expect(onapri).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
  });
});

describe('ElencoModificabile – cestinoApre', () => {
  const riDi = (nome: string) => screen.getByText(nome).closest('li') as HTMLElement;

  it('per la riga che apre il primo tocco chiama subito onelimina, senza «Elimina?», l\'etichetta finisce con «…» e non resta armata', async () => {
    const p = monta({ cestinoApre: (v: Voce) => v.id === 'a' || v.id === 'c' });
    expect(screen.getByRole('button', { name: 'Elimina «Contanti»…' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elimina «Satispay»…' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «Contanti»…' }));
    expect(p.onelimina).toHaveBeenCalledTimes(1);
    expect(p.onelimina.mock.calls[0][0]).toMatchObject({ id: 'a', nome: 'Contanti' });
    expect(screen.queryByRole('button', { name: /Elimina\?/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Elimina «Contanti»…' })).toBeInTheDocument();
  });

  it('non chiede conferma nemmeno con `conferma` personalizzata («Rimuovi?»)', async () => {
    const p = monta({ cestinoApre: (v: Voce) => v.id === 'a', conferma: 'Rimuovi?' });
    await userEvent.click(screen.getByRole('button', { name: 'Rimuovi «Contanti»…' }));
    expect(p.onelimina).toHaveBeenCalledTimes(1);
  });

  it('le altre righe e il default senza cestinoApre restano a due tocchi senza puntini', async () => {
    const p = monta({ cestinoApre: (v: Voce) => v.id === 'a' });
    expect(screen.getByRole('button', { name: 'Elimina «Carta»' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Elimina «Carta»…' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «Carta»' }));
    expect(p.onelimina).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /Elimina\?/ }));
    expect(p.onelimina).toHaveBeenCalledTimes(1);
    expect(p.onelimina.mock.calls[0][0]).toMatchObject({ id: 'b' });

    cleanup();
    monta();
    expect(screen.queryByRole('button', { name: /^Elimina .*…$/ })).toBeNull();
  });

  it('un testo restituito (sincrono o promessa) compare solo sotto la riga che ha aperto, con grassetto su più righe; undefined non mostra nulla', async () => {
    monta({
      cestinoApre: (v: Voce) => v.id === 'a' || v.id === 'c',
      onelimina: vi.fn((v: Voce) =>
        v.id === 'a'
          ? 'Non si può eliminare: «Contanti» è in uso.\nPuoi spegnerlo: resta nello storico.'
          : Promise.resolve('Satispay è in uso.'),
      ),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «Contanti»…' }));
    const testo = await screen.findByText(/«Contanti» è in uso\./);
    expect(riDi('Contanti').contains(testo)).toBe(true);
    expect(riDi('Satispay').contains(testo)).toBe(false);
    expect([...riDi('Contanti').querySelectorAll('b')].map((b) => b.textContent)).toEqual(['Non si può eliminare:', 'Puoi spegnerlo:']);

    await userEvent.click(screen.getByRole('button', { name: 'Elimina «Satispay»…' }));
    const testo2 = await screen.findByText(/Satispay è in uso\./);
    expect(riDi('Satispay').contains(testo2)).toBe(true);

    cleanup();
    monta({ cestinoApre: () => true, onelimina: vi.fn(() => undefined) });
    await userEvent.click(screen.getByRole('button', { name: 'Elimina «Contanti»…' }));
    await waitFor(() => expect(within(riDi('Contanti')).queryByTestId('messaggio')).toBeNull());
  });
});

describe('ElencoModificabile – sotto e controlli', () => {
  it('`sotto` compare sotto ogni riga, a tutta larghezza', () => {
    const sotto = createRawSnippet((el: () => Voce) => ({ render: () => `<span class="tagprova">tag di ${el().nome}</span>` }));
    monta({ sotto });
    expect(screen.getByText('tag di Carta').closest('.sotto-riga')).toBeTruthy();
    expect(document.querySelectorAll('.sotto-riga')).toHaveLength(4);
  });

  it('la colonna stretta si attiva solo con `soloCestino`, non da sola', () => {
    monta({ haInterruttore: () => false });
    expect(document.querySelectorAll('.ctl.solo-cestino').length).toBe(0);
    cleanup();
    monta({ haInterruttore: () => false, soloCestino: true });
    expect(document.querySelectorAll('.ctl.solo-cestino').length).toBe(4);
  });
});

describe('Metodi di pagamento – integrazione con ElencoModificabile', () => {
  type Chiamata = { metodo: string; url: string; corpo: unknown };
  let chiamate: Chiamata[];
  let metodi: MetodoPagamento[];
  let forzate: Record<string, { status: number; corpo?: unknown }>;

  const metodo = (id: string, nome: string, extra: Partial<MetodoPagamento> = {}): MetodoPagamento => ({
    id, nome, daIncassare: false, contanti: false, riscontro: false, attivo: true, ordine: 0,
    borsellino: false, eliminabile: true, motivoBlocco: null, ...extra,
  });
  const elenco = (): MetodoPagamento[] => [
    metodo('m1', 'Contanti', { contanti: true, ordine: 1 }),
    metodo('m2', 'Carta', { riscontro: true, ordine: 2 }),
    metodo('m3', 'Satispay', { daIncassare: true, ordine: 3, eliminabile: false, motivoBlocco: 'Satispay ha ancora 2 pagamenti da incassare' }),
    metodo('m4', 'Bonifico', { daIncassare: true, ordine: 4 }),
    metodo('m5', 'Borsellino', { borsellino: true, ordine: 5, eliminabile: false, motivoBlocco: 'Il borsellino è richiesto dal sistema' }),
  ];
  const utente = (permessi: Me['permessi']): Me => ({
    accountId: 'a1', personaId: 'p1', email: 'prova@example.test', nome: 'Anna', cognome: 'Prova',
    ruoli: [], permessi, admin: false, deveCambiarePassword: false,
  });
  const json = (status: number, corpo?: unknown) =>
    new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

  beforeEach(() => {
    chiamate = [];
    forzate = {};
    metodi = elenco();
    sessione.utente = utente(['IMPOSTAZIONI', 'PAGAMENTI']);
    sessione.pronto = true;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const m = init?.method ?? 'GET';
      const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (url === '/api/auth/csrf') return json(204);
      chiamate.push({ metodo: m, url, corpo });
      const f = forzate[`${m} ${url}`];
      if (f) return json(f.status, f.corpo);
      if (m === 'GET' && url === '/api/pagamenti/metodi') return json(200, metodi);
      if (m === 'PUT' && url === '/api/pagamenti/metodi/ordine') {
        const ids = (corpo as { ids: string[] }).ids;
        metodi = ids.map((id, i) => ({ ...metodi.find((x) => x.id === id)!, ordine: i + 1 }));
        return json(204);
      }
      const id = url.match(/^\/api\/pagamenti\/metodi\/([^/]+)$/)?.[1];
      if (m === 'DELETE' && id) {
        metodi = metodi.filter((x) => x.id !== id);
        return json(204);
      }
      if (m === 'PUT' && id) {
        const i = metodi.findIndex((x) => x.id === id);
        metodi[i] = { ...metodi[i], ...(corpo as object) } as MetodoPagamento;
        return json(200, metodi[i]);
      }
      return json(200, {});
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    sessione.utente = null;
  });

  const ordineRighe = () =>
    screen.queryAllByLabelText(/^Sposta «/).map((e) => e.getAttribute('aria-label')!.replace(/^Sposta «|»$/g, ''));
  const attese = async () => { await screen.findByLabelText('Sposta «Contanti»'); };
  const put = (url: string) => chiamate.filter((c) => c.metodo === 'PUT' && c.url === url);

  it('con IMPOSTAZIONI mostra maniglia, interruttore, cestino, «Aggiungi un metodo…», borsellino senza cestino e ordine del server', async () => {
    render(MetodiPagamento);
    await attese();
    for (const nome of ['Contanti', 'Carta', 'Satispay', 'Bonifico']) {
      expect(screen.getByLabelText(`Sposta «${nome}»`)).toBeTruthy();
      expect(screen.getByRole('switch', { name: `Acceso: «${nome}»` })).toBeTruthy();
      expect(screen.getByRole('button', { name: `Elimina «${nome}»` })).toBeTruthy();
    }
    expect(ordineRighe().slice(0, 4)).toEqual(['Contanti', 'Carta', 'Satispay', 'Bonifico']);
    expect(screen.getByText('Borsellino')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Elimina «Borsellino»' })).toBeNull();
    expect(screen.getByRole('button', { name: /Aggiungi un metodo/ })).toBeTruthy();
  });

  it('senza IMPOSTAZIONI (sola lettura): niente maniglia, interruttore, cestino né «Aggiungi», anche se vuoto', async () => {
    sessione.utente = utente(['PAGAMENTI']);
    render(MetodiPagamento);
    await screen.findByText('Carta');
    expect(screen.getByText('Contanti')).toBeTruthy();
    expect(screen.queryByLabelText(/^Sposta «/)).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Elimina «/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Aggiungi un metodo/ })).toBeNull();

    cleanup();
    metodi = [];
    render(MetodiPagamento);
    await screen.findByText('Nessun metodo.');
    expect(screen.queryByRole('button', { name: /Aggiungi un metodo/ })).toBeNull();
  });

  it('elenco vuoto con IMPOSTAZIONI: «Nessun metodo.» senza pulsante dentro e sotto la riga «Aggiungi un metodo…»', async () => {
    metodi = [];
    render(MetodiPagamento);
    const vuoto = await screen.findByText('Nessun metodo.');
    expect(within(vuoto.parentElement!).queryByRole('button')).toBeNull();
    expect(screen.getAllByRole('button', { name: /Aggiungi un metodo/ })).toHaveLength(1);
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('interruttore: spegne (PUT attivo=false), lascia attivi i controlli della riga spenta e riaccende (PUT attivo=true)', async () => {
    const user = userEvent.setup();
    render(MetodiPagamento);
    await attese();
    expect(screen.getByRole('switch', { name: 'Acceso: «Contanti»' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('switch', { name: 'Acceso: «Carta»' }));
    await waitFor(() => expect(put('/api/pagamenti/metodi/m2')).toHaveLength(1));
    expect((put('/api/pagamenti/metodi/m2')[0].corpo as { attivo: boolean }).attivo).toBe(false);
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Acceso: «Carta»' })).toHaveAttribute('aria-checked', 'false'));
    expect(screen.getByRole('switch', { name: 'Acceso: «Carta»' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Elimina «Carta»' })).toBeEnabled();
    expect(screen.getByLabelText('Sposta «Carta»').getAttribute('aria-disabled')).not.toBe('true');
    expect(screen.getByText('Carta')).toBeVisible();

    await user.click(screen.getByRole('switch', { name: 'Acceso: «Carta»' }));
    await waitFor(() => expect(put('/api/pagamenti/metodi/m2')).toHaveLength(2));
    expect((put('/api/pagamenti/metodi/m2')[1].corpo as { attivo: boolean }).attivo).toBe(true);
  });

  it('cestino a due tocchi: DELETE rimuove la riga; 409 mostra il messaggio del backend e lascia la riga intatta', async () => {
    forzate['DELETE /api/pagamenti/metodi/m3'] = { status: 409, corpo: { detail: 'Satispay ha ancora 2 pagamenti da incassare' } };
    const user = userEvent.setup();
    render(MetodiPagamento);
    await attese();
    await user.click(screen.getByRole('button', { name: 'Elimina «Bonifico»' }));
    expect(screen.getByRole('button', { name: /Elimina\?/ })).toBeTruthy();
    expect(chiamate.filter((c) => c.metodo === 'DELETE')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    await waitFor(() => expect(chiamate.filter((c) => c.metodo === 'DELETE' && c.url === '/api/pagamenti/metodi/m4')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByLabelText('Sposta «Bonifico»')).toBeNull());
    expect(screen.getByLabelText('Sposta «Carta»')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Elimina «Satispay»' }));
    await user.click(screen.getByRole('button', { name: /Elimina\?/ }));
    expect(await screen.findByText(/Satispay ha ancora 2 pagamenti da incassare/)).toBeTruthy();
    expect(ordineRighe()).toContain('Satispay');
  });

  it('riordino via tastiera: chiama PUT /ordine, annuncia, rispetta i bordi e ripristina in caso di errore 500', async () => {
    const user = userEvent.setup();
    render(MetodiPagamento);
    await attese();
    screen.getByLabelText('Sposta «Contanti»').focus();
    await user.keyboard('{ArrowUp}');
    expect(put('/api/pagamenti/metodi/ordine')).toHaveLength(0);

    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(put('/api/pagamenti/metodi/ordine')).toHaveLength(1));
    expect(put('/api/pagamenti/metodi/ordine')[0].corpo).toEqual({ ids: ['m2', 'm1', 'm3', 'm4', 'm5'] });
    await waitFor(() => expect(ordineRighe().slice(0, 2)).toEqual(['Carta', 'Contanti']));
    await waitFor(() => {
      const testi = screen.getAllByRole('status').map((s) => s.textContent ?? '');
      expect(testi.some((t) => /Contanti spostato al posto 2 di 5/.test(t))).toBe(true);
    });

    screen.getByLabelText('Sposta «Bonifico»').focus();
    await user.keyboard('{ArrowUp}');
    await waitFor(() => expect(put('/api/pagamenti/metodi/ordine')).toHaveLength(2));
    expect(put('/api/pagamenti/metodi/ordine')[1].corpo).toEqual({ ids: ['m2', 'm1', 'm4', 'm3', 'm5'] });

    forzate['PUT /api/pagamenti/metodi/ordine'] = { status: 500 };
    const prima = ordineRighe();
    screen.getByLabelText('Sposta «Carta»').focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(put('/api/pagamenti/metodi/ordine')).toHaveLength(3));
    await waitFor(() => expect(ordineRighe()).toEqual(prima));
  });

  it('«Aggiungi un metodo…» e clic sul nome aprono il foglio senza scrivere sul server', async () => {
    const user = userEvent.setup();
    render(MetodiPagamento);
    await attese();
    await user.click(screen.getByRole('button', { name: /Aggiungi un metodo/ }));
    const foglio = await screen.findByRole('dialog');
    expect(within(foglio).getByText(/Nuovo metodo/)).toBeTruthy();
    for (const scelta of ['Incassato subito', 'Nel cassetto', 'Da incassare']) {
      expect(within(foglio).getByText(scelta)).toBeTruthy();
    }
    expect(within(foglio).getAllByRole('switch').length).toBeGreaterThanOrEqual(1);

    cleanup();
    render(MetodiPagamento);
    await attese();
    const prima = chiamate.length;
    await user.click(screen.getByText('Bonifico'));
    const modifica = await screen.findByRole('dialog');
    expect(within(modifica).getByDisplayValue('Bonifico')).toBeTruthy();
    expect(chiamate.slice(prima).filter((c) => c.metodo !== 'GET')).toHaveLength(0);
  });
});
