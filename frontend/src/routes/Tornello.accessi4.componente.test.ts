import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type EsitoTornello, type GiornataBanco, type Me, type Passaggio } from '../lib/api';
import { schermo } from '../lib/schermo.svelte';
import { sessione } from '../lib/sessione.svelte';
import Tornello from './Tornello.svelte';

/**
 * Banco del tornello (blocco 7, lotto 4): un solo pulsante scuro per vista, golden pass sempre `.pill.oro`, azioni vere
 * con l'icona, campo del codice a tutta riga sul telefono, «Entrata / Uscita» che si impila. Dati inventati.
 */
const utente: Me = { accountId: 'a1', personaId: 'p1', email: 'prova@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['CLIENTI', 'BRACCIALETTI'], admin: false, deveCambiarePassword: false };
const anna = { id: 'p-anna', nome: 'Anna', cognome: 'Prova', eta: 30, braccialettiAttivi: 1 };
const passaggio = (id: string, extra: Partial<Passaggio> = {}): Passaggio => ({
  id, istante: '2026-11-18T09:00:00Z', codice: 'AB12CD34', verso: 'ENTRATA', verde: true, goldenPass: false, segnalato: false, persona: anna, motivi: [], carnetScalato: false, ...extra,
});
const fuori = {
  passaggioId: 'x1', istante: '2026-11-18T16:00:00Z', primaVolta: '2026-11-18T16:00:00Z', volte: 1, codice: 'AB12CD34', persona: anna,
  motivi: [{ codice: 'PAGAMENTO_SCADUTO', regola: 'PAGAMENTI', messaggio: 'Da pagare 35,00 €, scaduto dal 03/11/2026.', rimedio: 'Pagare in segreteria (scheda del cliente, «Pagamenti»).', blocca: true }],
};
const giornata = (extra: Partial<GiornataBanco> = {}): GiornataBanco => ({
  conteggi: { entrati: 2, conCarnet: 0, dentro: null, entrate: 2, uscite: 0, fermati: 1 },
  linea: [], passaggi: [passaggio('a'), passaggio('b', { goldenPass: true })], turni: {}, arrivati: {}, daSistemare: [fuori], sistemati: [], ...extra,
});
const esitoRosso: EsitoTornello = {
  passaggioId: 'x1', istante: '2026-11-18T16:00:00Z', codice: 'AB12CD34', verso: 'ENTRATA', verde: false, persona: anna, statoBraccialetto: 'ATTIVO', goldenPass: false,
  motivi: fuori.motivi, carnet: null,
};

beforeEach(() => {
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'statoCreditiBraccialetto').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'schedaCliente').mockResolvedValue({ tesseramenti: [], certificati: [], abbonamenti: [] } as never);
  vi.spyOn(api, 'schedaAccessi').mockResolvedValue({ braccialetti: [], goldenPass: [{ attivo: true }] } as never);
  vi.spyOn(api, 'conto').mockResolvedValue({ totali: { daPagare: 0, scaduto: 0 }, famiglia: [], addebiti: [] } as never);
  vi.spyOn(api, 'borsellino').mockResolvedValue({ saldo: { euro: 0, crediti: 0, valoreCrediti: 0, inScadenza: 0, prossimaScadenza: null } } as never);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const primari = () => [...document.querySelectorAll('.btn-primary')];

describe('Tornello – un solo pulsante scuro per vista', () => {
  it('con il pannello «Lettori» aperto resta «Controlla il codice»; «Collega un telefono» è secondario', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
    render(Tornello);
    await screen.findByText('Entrati oggi');
    await fireEvent.click(screen.getByRole('button', { name: /Lettori/ }));
    expect(screen.getByRole('button', { name: 'Collega un telefono' })).toHaveClass('btn-secondary');
    expect(primari().map((b) => b.textContent)).toEqual(['Controlla il codice']);
  });

  it('con un esito rosso, il riepilogo del cliente e «Da sistemare» in tutte le viste, i pulsanti scuri sono ancora uno', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
    vi.spyOn(api, 'passa').mockResolvedValue(esitoRosso);
    render(Tornello);
    await screen.findByText('Entrati oggi');
    const campo = screen.getByLabelText('Codice del braccialetto');
    await fireEvent.input(campo, { target: { value: 'AB12CD34' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Controlla il codice' }));
    await screen.findByText('Riepilogo del cliente');
    for (const vista of ['Schede', 'Righe', 'Pillole', 'Per motivo']) {
      await fireEvent.change(screen.getByRole('combobox', { name: 'Come mostrare i da sistemare' }), { target: { value: { Schede: 'schede', Righe: 'righe', Pillole: 'pillole', 'Per motivo': 'motivi' }[vista] } });
      expect(primari().length, vista).toBe(1);
    }
  });
});

describe('Tornello – azioni vere e icone', () => {
  it('«Scheda completa» ha l\'icona freccia', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
    vi.spyOn(api, 'passa').mockResolvedValue(esitoRosso);
    render(Tornello);
    await screen.findByText('Entrati oggi');
    await fireEvent.input(screen.getByLabelText('Codice del braccialetto'), { target: { value: 'AB12CD34' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Controlla il codice' }));
    const scheda = await screen.findByRole('link', { name: 'Scheda completa' });
    expect(scheda).toHaveClass('btn-sm');
    expect(scheda.querySelector('svg.ic, .ic')).not.toBeNull();
  });

  it('vista «Schede»: il rimedio e «Riapri l\'esito» sono pulsanti `.btn-sm` con la freccia, niente link di testo', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
    render(Tornello);
    const rimedio = await screen.findByRole('link', { name: 'Fai pagare' });
    expect(rimedio).toHaveClass('btn', 'btn-sm', 'rimedio');
    expect(rimedio.querySelector('.ic')).not.toBeNull();
    const riapri = screen.getByRole('button', { name: "Riapri l'esito" });
    expect(riapri).toHaveClass('btn', 'btn-sm');
    expect(riapri.querySelector('.ic')).not.toBeNull();
    expect(document.querySelector('.link-azione, .link-muto')).toBeNull();
  });

  it('vista «Righe»: il rimedio è lo stesso pulsante', async () => {
    localStorage.setItem('leone:a1:tornello.sistemare', 'righe');
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
    render(Tornello);
    const rimedio = await screen.findByRole('link', { name: 'Fai pagare' });
    expect(rimedio).toHaveClass('btn', 'btn-sm', 'rimedio');
    expect(rimedio.querySelector('.ic')).not.toBeNull();
  });
});

describe('Tornello – pillole e golden pass', () => {
  // «Per corso» non segna il golden pass (solo le persone nei gruppi)
  const viste = ['tessere', 'tabella', 'tempo'];
  for (const v of viste) {
    it(`vista «${v}»: il golden pass è sempre .pill.oro, mai le forme locali`, async () => {
      localStorage.setItem('leone:a1:tornello.passaggi', v);
      vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
      render(Tornello);
      await screen.findByText('Entrati oggi');
      await waitFor(() => expect(document.querySelectorAll('.pill.oro').length).toBeGreaterThan(0));
      for (const p of document.querySelectorAll('.pill.oro')) expect(p).toHaveTextContent('Golden pass');
      expect(document.querySelector('.tag-o, .esito-tag, .tag.oro')).toBeNull();
    });
  }

  it('tabella: l\'esito è una .pill globale (verde per le entrate)', async () => {
    localStorage.setItem('leone:a1:tornello.passaggi', 'tabella');
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
    render(Tornello);
    await screen.findByText('Entrati oggi');
    const tabella = document.querySelector('.tabella') as HTMLElement;
    const entrata = within(tabella).getAllByText('Entrata')[0];
    expect(entrata).toHaveClass('pill', 'passa');
  });

  it('il riepilogo del cliente mostra il golden pass come .pill.oro', async () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
    vi.spyOn(api, 'passa').mockResolvedValue(esitoRosso);
    render(Tornello);
    await screen.findByText('Entrati oggi');
    await fireEvent.input(screen.getByLabelText('Codice del braccialetto'), { target: { value: 'AB12CD34' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Controlla il codice' }));
    const riepilogo = await screen.findByRole('region', { name: 'Riepilogo del cliente' });
    await waitFor(() => expect(within(riepilogo).getByText('Golden pass')).toHaveClass('pill', 'oro'));
  });
});

describe('Tornello – telefono', () => {
  it('il campo del codice e «Controlla il codice» stanno nella stessa riga `.campo-codice`, il pulsante dopo il campo', () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
    render(Tornello);
    const riga = document.querySelector('.campo-codice') as HTMLElement;
    const campo = within(riga).getByLabelText('Codice del braccialetto');
    const invia = within(riga).getByRole('button', { name: 'Controlla il codice' });
    expect(invia).toHaveClass('btn', 'btn-primary', 'invia-codice');
    expect(campo).toHaveClass('inp');
    expect(campo.compareDocumentPosition(invia) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(invia.parentElement).toBe(riga);
  });

  it('sotto i 480px il segnaposto è «Codice», altrimenti «Codice del braccialetto»', () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
    schermo.stretta = true;
    render(Tornello);
    expect(screen.getByLabelText('Codice del braccialetto')).toHaveAttribute('placeholder', 'Codice');
    cleanup();
    schermo.stretta = false;
    render(Tornello);
    expect(screen.getByLabelText('Codice del braccialetto')).toHaveAttribute('placeholder', 'Codice del braccialetto');
  });

  it('«Entrata / Uscita» è un segmentato a due voci con `--n` (le colonne le decide use:impila)', () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
    render(Tornello);
    const lati = screen.getByRole('group', { name: 'Lato del tornello' });
    expect(lati).toHaveClass('seg', 'lati');
    expect(lati.style.getPropertyValue('--n')).toBe('2');
    expect(within(lati).getAllByRole('button').map((b) => b.textContent)).toEqual(['Entrata', 'Uscita']);
  });

  it('senza NFC la spiegazione è una riga corta e il resto sta nel fumetto', () => {
    vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
    render(Tornello);
    expect(screen.getByText('NFC non disponibile.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Spiega l'NFC" })).toBeInTheDocument();
  });
});

describe('Tornello – elemento riaperto', () => {
  const rosso = passaggio('r', { verde: false, motivi: fuori.motivi });
  const conRosso = () => giornata({ passaggi: [passaggio('a'), rosso], daSistemare: [{ ...fuori, passaggioId: 'r' }] });

  // le viste dei passaggi: l'elemento che si clicca e quello che deve risultare scelto
  const viste: [string, string][] = [['tessere', '.tessera'], ['tabella', '.riga'], ['corsi', '.persona'], ['tempo', '.q-btn']];
  for (const [v, sel] of viste) {
    it(`passaggi «${v}»: un clic sul rosso lo segna \`.scelto\` (e solo lui)`, async () => {
      localStorage.setItem('leone:a1:tornello.passaggi', v);
      vi.spyOn(api, 'giornataBanco').mockResolvedValue(conRosso());
      render(Tornello);
      await screen.findByText('Entrati oggi');
      // il passaggio rosso sta in un elemento (o in un gruppo) `.fermati`
      const el = await waitFor(() => {
        const r = [...document.querySelectorAll(sel)].find((x) => x.classList.contains('fermati') || x.closest('.fermati')) as HTMLElement | undefined;
        expect(r).toBeTruthy();
        return r as HTMLElement;
      });
      expect(el).not.toHaveClass('scelto');
      await fireEvent.click(el);
      await waitFor(() => expect(el).toHaveClass('scelto'));
      expect(document.querySelectorAll(`.${sel.slice(1)}.scelto`).length).toBe(1);
    });
  }

  const sistemare: [string, string][] = [['schede', '.scheda'], ['righe', '.riga'], ['pillole', '.pillola'], ['motivi', '.riga-da-sistemare']];
  for (const [v, sel] of sistemare) {
    it(`«Da sistemare» «${v}»: l'esito riaperto è \`.scelto\` sull'elemento di quella persona`, async () => {
      localStorage.setItem('leone:a1:tornello.sistemare', v);
      localStorage.setItem('leone:a1:tornello.passaggi', 'tessere');
      vi.spyOn(api, 'giornataBanco').mockResolvedValue(giornata());
      render(Tornello);
      await screen.findByText('Entrati oggi');
      const area = document.querySelector('.sx') as HTMLElement;
      const cand = () => [...area.querySelectorAll(sel)] as HTMLElement[];
      await waitFor(() => expect(cand().length).toBeGreaterThan(0));
      expect(cand().some((x) => x.classList.contains('scelto'))).toBe(false);
      const bottone = cand()[0].matches('button') ? cand()[0] : (cand()[0].querySelector('button.nome, button') as HTMLElement);
      await fireEvent.click(bottone);
      await waitFor(() => expect(cand().filter((x) => x.classList.contains('scelto')).length).toBe(1));
    });
  }
});
