import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Incassi as DatiIncassi, type Me, type Permesso, type SessioneCassa } from '../lib/api';
import type { ElencoAnnullamenti, RigaAnnullamento } from '../lib/annullamenti';
import { ambiente } from '../lib/ambiente.svelte';
import { iso } from '../lib/date';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Incassi from './Incassi.svelte';

/**
 * Incassi, ADR 0034: il file principale di ogni vista è nella barra (spento se non c'è niente) con il nome
 * `<prefisso>-incassi-…`; i pagamenti si ordinano dalle intestazioni (o dal menu «Ordina per» con le schede); il registro
 * di cassa e «Chi ha chiuso» hanno le loro regole. Dati inventati.
 */
const oggi = iso(new Date());
const utente = (permessi: Permesso[]): Me => ({ accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi, admin: false, deveCambiarePassword: false });
const nessuno: DatiIncassi = { da: oggi, a: oggi, totale: 0, perMetodo: [], pagamenti: [], uscite: [] };
const metodo = (id: string, nome: string, importo: number) => ({ id, metodoId: nome, metodo: nome, importo, daIncassare: false, contanti: nome === 'Contanti', incassatoIl: null, riferimento: null });
const pagamento = (id: string, pagante: string, importo: number, ora: string, nomeMetodo = 'Contanti') => ({
  id, data: oggi, importo, paganteId: 'c' + id, pagante, note: null, registratoDa: null, registratoIl: `${oggi}T${ora}:00Z`, annullatoIl: null, motivoAnnullamento: null,
  metodi: [metodo('mu' + id, nomeMetodo, importo)], voci: [{ addebitoId: 'a' + id, descrizione: 'Abbonamento', personaId: 'c' + id, persona: pagante, importo }],
});
const tre: DatiIncassi = {
  da: oggi, a: oggi, totale: 90, perMetodo: [{ metodoId: 'Contanti', metodo: 'Contanti', importo: 90, daIncassare: 0, uscite: 0 }],
  pagamenti: [pagamento('p3', 'Chiara Neri', 30, '12:00'), pagamento('p2', 'Bruno Verdi', 50, '11:00', 'POS'), pagamento('p1', 'Anna Bianchi', 10, '10:00')],
  uscite: [{ id: 'u1', data: oggi, personaId: 'c1', persona: 'Anna Bianchi', metodoId: 'Contanti', metodo: 'Contanti', contanti: true, importo: 5, descrizione: 'Cauzione restituita', registratoDa: null, registratoIl: `${oggi}T13:00:00Z`, pagamentoId: null }],
} as unknown as DatiIncassi;

const chiusura = (id: string, da: string, differenza: number): SessioneCassa => ({
  id, cassaId: 'k1', cassa: 'Segreteria', dal: `${oggi}T08:00:00Z`, apertaIl: null, apertaDa: null, esplicita: false, fondo: 0, fondoAtteso: null, chiusaIl: `${oggi}T17:30:00Z`, chiusaDa: da,
  attesi: 45, contati: 45 + differenza, differenza, lasciato: 0, versato: 45, note: null,
  conti: { fondo: 0, entrati: 45, usciti: 0, versamenti: 0, spese: 0, aggiunte: 0, attesi: 45, perMetodo: [], pagamenti: 1, quanteEntrate: 1, quanteUscite: 0 },
  contanti: null, movimenti: null, nascosti: false, primoConteggio: null, riscontri: null, daControllare: false, controllataIl: null, controllataDa: null, notaControllo: null, perCassaforte: 45, inBanca: false,
}) as unknown as SessioneCassa;

function prepara(vista: string, dati: DatiIncassi = nessuno, chiusure: SessioneCassa[] = [], permessi: Permesso[] = ['PAGAMENTI']) {
  sessione.utente = utente(permessi);
  sessione.pronto = true;
  localStorage.setItem('leone:a1:incassi.vista', vista);
  vi.spyOn(api, 'incassi').mockResolvedValue(dati);
  vi.spyOn(api, 'daIncassare').mockResolvedValue([]);
  vi.spyOn(api, 'chiusureCassa').mockResolvedValue(chiusure);
  vi.spyOn(api, 'avvisiCassa').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'cassa').mockRejectedValue(new Error('no'));
}

/** I file scaricati dal browser: nome e testo. */
let file: { nome: string | null; byte: Uint8Array }[];
beforeEach(() => {
  schermo.larga = true;
  ambiente.societa = 'Leone XIII Sport';
  file = [];
  const blob: Blob[] = [];
  Object.assign(URL, { createObjectURL: (b: Blob) => (blob.push(b), `blob:${blob.length - 1}`), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    const i = Number(this.getAttribute('href')?.replace('blob:', ''));
    void blob[i]?.arrayBuffer().then((a) => file.push({ nome: this.getAttribute('download'), byte: new Uint8Array(a) }));
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  ambiente.societa = '';
});

const testo = (f: { byte: Uint8Array }) => new TextDecoder().decode(f.byte.slice(3));
const pulsanteCsv = (nome: RegExp | string) => screen.findByRole('button', { name: nome });
const nomiTabella = () => [...document.querySelectorAll('table tbody tr td:nth-child(2) strong')].map((e) => e.textContent);

describe('Incassi – file nella barra, spenti se non c\'è niente', () => {
  it.each(['cassa', 'periodo', 'registro'])('vista «%s» senza pagamenti: «Scarica i pagamenti (.csv)» c\'è, spento', async (vista) => {
    prepara(vista);
    render(Incassi);
    expect(await pulsanteCsv('Scarica i pagamenti (.csv)')).toBeDisabled();
  });

  it('chiusure senza chiusure: «Scarica le chiusure (.csv)» c\'è, spento', async () => {
    prepara('chiusure');
    render(Incassi);
    expect(await pulsanteCsv('Scarica le chiusure (.csv)')).toBeDisabled();
  });

  it.each(['cassa', 'periodo', 'registro'])('vista «%s»: si scarica «leone-incassi-<giorno>.csv» con BOM, «;» e virgola decimale', async (vista) => {
    prepara(vista, tre);
    render(Incassi);
    const b = await pulsanteCsv('Scarica i pagamenti (.csv)');
    await waitFor(() => expect(b).toBeEnabled());
    await fireEvent.click(b);
    await waitFor(() => expect(file).toHaveLength(1));
    expect(file[0].nome).toBe(`leone-incassi-${oggi}.csv`);
    expect([...file[0].byte.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const righe = testo(file[0]).split('\r\n');
    expect(righe[0]).toBe('"Data";"Importo";"Chi paga";"Metodi";"Per";"Note";"Annullato"');
    expect(righe[1]).toBe(`"${oggi}";"30,00";"Chiara Neri";"Contanti 30,00";"Chiara Neri · Abbonamento";"";""`);
    expect(righe).toHaveLength(5); // intestazione, 3 pagamenti e la restituzione (importo negativo)
    expect(righe[4]).toContain('"-5,00"');
  });

  it('le chiusure: «leone-incassi-chiusure-<giorno>.csv»', async () => {
    prepara('chiusure', nessuno, [chiusura('s1', 'Paolo Neri', 0)]);
    render(Incassi);
    const b = await pulsanteCsv('Scarica le chiusure (.csv)');
    await waitFor(() => expect(b).toBeEnabled());
    await fireEvent.click(b);
    await waitFor(() => expect(file).toHaveLength(1));
    expect(file[0].nome).toBe(`leone-incassi-chiusure-${oggi}.csv`);
    const righe = testo(file[0]).split('\r\n');
    expect(righe).toHaveLength(2);
    expect(righe[0].startsWith('"Chiusa il";"Cassa";"Chiusa da"')).toBe(true);
    expect(righe[1]).toContain('"Segreteria";"Paolo Neri";"0,00"');
  });

  it('senza nome della società il prefisso è «gestionale»', async () => {
    ambiente.societa = '';
    prepara('registro', tre);
    render(Incassi);
    const b = await pulsanteCsv('Scarica i pagamenti (.csv)');
    await waitFor(() => expect(b).toBeEnabled());
    await fireEvent.click(b);
    await waitFor(() => expect(file).toHaveLength(1));
    expect(file[0].nome).toBe(`gestionale-incassi-${oggi}.csv`);
  });
});

describe('Incassi – i pagamenti del periodo si ordinano', () => {
  it('di partenza i più recenti per primi; le intestazioni ordinano e invertono, con aria-sort', async () => {
    prepara('periodo', tre);
    render(Incassi);
    await screen.findByText('Chiara Neri');
    expect(nomiTabella()).toEqual(['Chiara Neri', 'Bruno Verdi', 'Anna Bianchi']);
    const th = (n: string) => screen.getAllByRole('columnheader').find((h) => h.textContent?.trim() === n)!;
    expect(th('Data')).toHaveAttribute('aria-sort', 'descending');
    expect(th('Chi paga')).toHaveAttribute('aria-sort', 'none');
    const u = userEvent.setup();
    await u.click(within(th('Chi paga')).getByRole('button'));
    expect(nomiTabella()).toEqual(['Anna Bianchi', 'Bruno Verdi', 'Chiara Neri']);
    await u.click(within(th('Chi paga')).getByRole('button'));
    expect(nomiTabella()).toEqual(['Chiara Neri', 'Bruno Verdi', 'Anna Bianchi']);
    await u.click(within(th('Importo')).getByRole('button'));
    expect(nomiTabella()).toEqual(['Bruno Verdi', 'Chiara Neri', 'Anna Bianchi']); // l'importo parte dal più grande
    await u.click(within(th('Metodo')).getByRole('button'));
    expect(nomiTabella()[0]).toBe('Chiara Neri'); // «Contanti» prima di «POS»; a parità resta l'ordine di prima
    expect(localStorage.getItem('leone:a1:ordine.incassi.pagamenti')).toBe('metodo:su');
  });

  it('sotto i 768 px sono schede e l\'ordine si sceglie dal menu «Ordina per» nella barra', async () => {
    schermo.larga = false;
    prepara('periodo', tre);
    render(Incassi);
    await screen.findByText('Chiara Neri');
    expect(screen.queryByRole('table')).toBeNull();
    const schede = within(screen.getByRole('list', { name: 'Pagamenti del periodo' })).getAllByRole('listitem');
    expect(schede).toHaveLength(3);
    expect(schede[0].querySelector('.nome-s')).toHaveTextContent('Chiara Neri');
    expect(within(schede[0]).getByText('Importo')).toBeInTheDocument();
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: 'Ordina per: Data, dal più recente' }));
    await u.click(screen.getByRole('menuitemradio', { name: 'Importo' }));
    await waitFor(() => expect([...document.querySelectorAll('.nome-s')].map((e) => e.textContent?.trim())).toEqual(['Bruno Verdi', 'Chiara Neri', 'Anna Bianchi']));
  });

  it('un pagamento annullato è attenuato e ha il tag «annullato»', async () => {
    const annullato = { ...pagamento('p9', 'Dario Gialli', 20, '09:00'), annullatoIl: `${oggi}T09:30:00Z` };
    prepara('periodo', { ...tre, pagamenti: [...tre.pagamenti, annullato as never] });
    render(Incassi);
    const riga = (await screen.findByText('Dario Gialli')).closest('tbody')!;
    expect(riga).toHaveClass('attenuata');
    expect(within(riga).getByText('Annullato')).toHaveClass('tag', 't-neutro');
  });

  it('la vista cassa e il registro mostrano le righe annullate come la tabella: opacità 0,6 e tag «Annullato»', async () => {
    const annullato = { ...pagamento('p9', 'Dario Gialli', 20, '09:00'), annullatoIl: `${oggi}T09:30:00Z` };
    const dati = { ...tre, pagamenti: [...tre.pagamenti, annullato as never] };
    prepara('cassa', dati);
    render(Incassi);
    const li = (await screen.findByText('Dario Gialli')).closest('li')!;
    expect(li).toHaveClass('annullato');
    expect(within(li).getByText('Annullato')).toHaveClass('tag', 't-neutro');
    expect(li.textContent).not.toMatch(/annullato:/);
    cleanup();
    prepara('registro', dati);
    render(Incassi);
    const riga = (await screen.findByText('Dario Gialli')).closest('tbody')!;
    expect(riga).toHaveClass('attenuata');
    expect(within(riga).getByText('Annullato')).toHaveClass('tag', 't-neutro');
  });
});

describe('Incassi – il registro di cassa non si ordina', () => {
  it('niente intestazioni da toccare, niente menu «Ordina per» sul telefono; in tabella entrata e uscita sono colonne', async () => {
    prepara('registro', tre);
    render(Incassi);
    await screen.findByText('Cauzione restituita', { exact: false });
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent?.trim())).toEqual(['Ora', 'Cosa', 'Metodo', 'Entrata', 'Uscita', 'Contanti']);
    expect(document.querySelector('th[aria-sort]')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Ordina per/ })).toBeNull();
    cleanup();
    schermo.larga = false;
    prepara('registro', tre);
    render(Incassi);
    await screen.findByText('Cauzione restituita', { exact: false });
    expect(screen.queryByRole('button', { name: /^Ordina per/ })).toBeNull();
  });

  it('sotto i 768 px le righe sono schede con un solo «Importo» e i contanti progressivi dove ci sono', async () => {
    schermo.larga = false;
    prepara('registro', tre);
    render(Incassi);
    await screen.findByText('Cauzione restituita', { exact: false });
    const schede = within(screen.getByRole('list', { name: 'Registro di cassa' })).getAllByRole('listitem');
    expect(schede).toHaveLength(4);
    for (const s of schede) {
      expect(within(s).getByText('Importo')).toBeInTheDocument();
      expect(within(s).queryByText('Entrata')).toBeNull();
      expect(within(s).queryByText('Uscita')).toBeNull();
    }
    const conSoloCard = schede.filter((s) => within(s).queryByText('Contanti', { selector: '.lbl' }));
    expect(conSoloCard.length).toBeGreaterThan(0);
    // il POS non tocca i contanti: la sua scheda non ha l'etichetta «Contanti»
    const pos = schede.find((s) => s.textContent?.includes('Bruno Verdi'))!;
    expect(within(pos).queryByText('Contanti', { selector: '.lbl' })).toBeNull();
  });
});

describe('Incassi – «Chi ha chiuso»', () => {
  const chiusure = [chiusura('s1', 'Paolo Neri', 1), chiusura('s2', 'Anna Bianchi', -2), chiusura('s3', 'Paolo Neri', 0)];
  const persone = () => [...document.querySelectorAll('table[aria-label="Chi ha chiuso"] tbody tr td:first-child')].map((e) => e.textContent?.trim());

  it('è una tabella ordinabile: parte da chi ha più chiusure e le intestazioni ordinano', async () => {
    prepara('chiusure', nessuno, chiusure);
    render(Incassi);
    const tab = await screen.findByRole('table', { name: 'Chi ha chiuso' });
    expect(persone()).toEqual(['Paolo Neri', 'Anna Bianchi']);
    const th = (n: string) => within(tab).getAllByRole('columnheader').find((h) => h.textContent?.trim() === n)!;
    expect(th('Chiusure')).toHaveAttribute('aria-sort', 'descending');
    const u = userEvent.setup();
    await u.click(within(th('Persona')).getByRole('button'));
    expect(persone()).toEqual(['Anna Bianchi', 'Paolo Neri']);
    await u.click(within(th('Differenze')).getByRole('button'));
    expect(persone()).toEqual(['Anna Bianchi', 'Paolo Neri']); // −2,00 € poi +1,00 €
    await u.click(within(th('Differenze')).getByRole('button'));
    expect(persone()).toEqual(['Paolo Neri', 'Anna Bianchi']);
  });

  it('sotto i 768 px resta una tabella (niente schede) e non ha il menu «Ordina per»', async () => {
    schermo.larga = false;
    prepara('chiusure', nessuno, chiusure);
    render(Incassi);
    expect(await screen.findByRole('table', { name: 'Chi ha chiuso' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Ordina per/ })).toBeNull();
  });
});

describe('Incassi – gli annullamenti si ordinano', () => {
  const r = (id: string, quando: string, persona: string, importo: number | null): RigaAnnullamento => ({
    id, quando: `${oggi}T${quando}:00Z`, tipo: 'PAGAMENTO', descrizione: `Pagamento ${id}`, importo, personaId: null, persona, daId: null, da: 'Giulia Verdi', motivoVoce: 'Registrato due volte', motivoTesto: null,
    automatico: false, restituito: null, collegateTesto: null, collegate: [],
  });
  const elenco: ElencoAnnullamenti = {
    dal: oggi, al: oggi, operatori: [{ id: 'o1', nome: 'Giulia Verdi' }],
    righe: [r('a', '12:00', 'Zoe Gialli', 30), r('b', '11:00', 'Anna Bianchi', null), r('c', '10:00', 'Marta Neri', 5)],
  };
  const cose = () => [...document.querySelectorAll('table tbody .cosa-t')].map((e) => e.textContent?.trim());

  it('le intestazioni ordinano; le righe senza importo vanno in fondo anche scendendo; il motivo non si ordina', async () => {
    prepara('annullamenti', nessuno, [], ['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elenco);
    render(Incassi);
    await screen.findByText('Pagamento a');
    expect(cose()).toEqual(['Pagamento a', 'Pagamento b', 'Pagamento c']);
    const th = (n: string) => screen.getAllByRole('columnheader').find((h) => h.textContent?.trim() === n)!;
    expect(th('Quando')).toHaveAttribute('aria-sort', 'descending');
    expect(th('Motivo')).not.toHaveAttribute('aria-sort');
    const u = userEvent.setup();
    await u.click(within(th('Importo')).getByRole('button')); // dal più grande
    expect(cose()).toEqual(['Pagamento a', 'Pagamento c', 'Pagamento b']);
    await u.click(within(th('Importo')).getByRole('button'));
    expect(cose()).toEqual(['Pagamento c', 'Pagamento a', 'Pagamento b']);
    await u.click(within(th('Persona')).getByRole('button'));
    expect(cose()).toEqual(['Pagamento b', 'Pagamento c', 'Pagamento a']);
  });

  it('sotto i 768 px: schede e menu «Ordina per» nella barra; il CSV resta nella barra', async () => {
    schermo.larga = false;
    prepara('annullamenti', nessuno, [], ['PAGAMENTI', 'ANNULLAMENTI_ELENCO']);
    vi.spyOn(api, 'annullamenti').mockResolvedValue(elenco);
    render(Incassi);
    await screen.findByText('Pagamento a');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getAllByRole('listitem').filter((li) => li.classList.contains('scheda'))).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Ordina per: Quando, dal più recente' }).closest('header')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Scarica gli annullamenti (.csv)' }).closest('header')).not.toBeNull();
  });
});
