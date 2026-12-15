import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessione } from '../../lib/sessione.svelte';
import { campagna, entra, installaFetch, json, nuova, richiesta, riga, turno } from '../../prova/campagne';
import FoglioAvvisata from './FoglioAvvisata.svelte';
import FoglioCategoria from './FoglioCategoria.svelte';
import FoglioCriteri from './FoglioCriteri.svelte';
import FoglioNota from './FoglioNota.svelte';
import FoglioProponi from './FoglioProponi.svelte';
import FoglioVerificaGruppo from './FoglioVerificaGruppo.svelte';

/** I fogli delle campagne: categoria, criteri, nota e avvisata, proposta turno e verifica gruppi. */
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessione.utente = null;
});

describe('FoglioCategoria', () => {
  let rete: ReturnType<typeof installaFetch>;
  const apri = (fatto = vi.fn()) => {
    render(FoglioCategoria, { campagna: campagna(), richiesta: nuova('n4', 'Alice', 'Saggio'), chiudi: vi.fn(), fatto });
    return fatto;
  };

  beforeEach(() => {
    entra('CAMPAGNE');
    rete = installaFetch({ 'POST /api/campagne/richieste/n4/categoria': () => nuova('n4', 'Alice', 'Saggio') });
  });

  it('elenca i criteri della campagna, «Ordine di arrivo» e «Torna al calcolo»; la categoria attuale è preselezionata', () => {
    apri();
    const scelta = screen.getByRole('combobox', { name: 'Categoria' });
    expect([...(scelta as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['1 · Frequentava prima', '2 · Fratello o sorella iscritti', '3 · Ordine di arrivo', 'Torna al calcolo']);
    expect(scelta).toHaveValue('2');
    expect(screen.getByText(/ora 2 · Fratello o sorella/)).toBeTruthy();
  });

  it('senza cambiare categoria o senza la nota il pulsante resta spento', async () => {
    apri();
    const salva = screen.getByRole('button', { name: 'Correggi la categoria' });
    expect(salva).toBeDisabled();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), '1');
    expect(salva).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'Perché la correggi' }), 'Frequentava lo scorso anno');
    expect(salva).toBeEnabled();
  });

  it('manda indice e nota; «Torna al calcolo» manda indice null', async () => {
    const fatto = apri();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), 'calcolo');
    await userEvent.type(screen.getByRole('textbox', { name: 'Perché la correggi' }), 'Errore di segreteria');
    await userEvent.click(screen.getByRole('button', { name: 'Correggi la categoria' }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    expect(rete.chiamate.find((c) => c.metodo === 'POST')!.corpo).toEqual({ indice: null, nota: 'Errore di segreteria' });
  });

  it('409 POSIZIONI_PEGGIORANO: dice quante scendono e chiede due tocchi, poi rimanda con confermaPeggiorano', async () => {
    let n = 0;
    rete.scrivi('POST /api/campagne/richieste/n4/categoria', () => (++n === 1 ? json(409, { codice: 'POSIZIONI_PEGGIORANO', detail: 'Scendono 3 richieste.', peggiorano: 3 }) : nuova('n4', 'Alice', 'Saggio')));
    const fatto = apri();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), '1');
    await userEvent.type(screen.getByRole('textbox', { name: 'Perché la correggi' }), 'Frequentava');
    await userEvent.click(screen.getByRole('button', { name: 'Correggi la categoria' }));
    expect(await screen.findByText(/3 richieste scenderebbero/)).toBeTruthy();
    expect(fatto).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /Correggi comunque/ }));
    await userEvent.click(screen.getByRole('button', { name: /3 scendono: confermi/ }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    expect(rete.chiamate.filter((c) => c.metodo === 'POST').at(-1)!.corpo.confermaPeggiorano).toBe(true);
  });
});

describe('FoglioCriteri', () => {
  let rete: ReturnType<typeof installaFetch>;

  beforeEach(() => {
    entra('CAMPAGNE');
    rete = installaFetch({
      'GET /api/clienti/gruppi.*': () => [{ id: 'g1', nome: 'Istituto' }],
      'PUT /api/campagne/c1/criteri': (c) => c.criteri,
    });
  });

  it('mostra i criteri in ordine e «Ordine di arrivo» sempre ultimo', () => {
    render(FoglioCriteri, { campagna: campagna(), chiudi: vi.fn(), fatto: vi.fn() });
    expect(screen.getByText('Ordine di arrivo')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Criteri della graduatoria' })).toBeTruthy();
  });

  it('salva senza modifiche l\'elenco com\'è e lo passa a fatto', async () => {
    const fatto = vi.fn();
    render(FoglioCriteri, { campagna: campagna(), chiudi: vi.fn(), fatto });
    await userEvent.click(screen.getByRole('button', { name: 'Salva i criteri' }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    const put = rete.chiamate.find((c) => c.metodo === 'PUT')!;
    expect(put.corpo.criteri ?? put.corpo).toEqual([{ tipo: 'FREQUENTAVA', gruppoId: null }, { tipo: 'FRATELLO', gruppoId: null }]);
  });
});

describe('FoglioNota', () => {
  it('con un canale c\'è «Per conto della famiglia» (acceso) e va nel corpo; senza canale niente', async () => {
    entra('ISCRIZIONI');
    const r = installaFetch({});
    render(FoglioNota, { richiesta: richiesta('r1', 'Luca', 'Bianchi'), chiudi: vi.fn(), fatto: vi.fn() });
    await userEvent.type(screen.getByLabelText('Nota'), 'ha telefonato');
    expect(screen.queryByRole('switch', { name: /Per conto della famiglia/ })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Canale'), 'TELEFONO');
    const sw = screen.getByRole('switch', { name: /Per conto della famiglia/ });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(sw);
    await userEvent.click(screen.getByRole('button', { name: 'Aggiungi la nota' }));
    await waitFor(() => expect(r.chiamate.some((c) => c.url.endsWith('/nota'))).toBe(true));
    expect(r.chiamate.find((c) => c.url.endsWith('/nota'))!.corpo).toMatchObject({ nota: 'ha telefonato', canale: 'TELEFONO', perContoDellaFamiglia: false });
  });
});

describe('FoglioAvvisata', () => {
  it('su una richiesta già PROPOSTA non c\'è la scadenza e non si manda', async () => {
    entra('ISCRIZIONI');
    const r = installaFetch({});
    render(FoglioAvvisata, { campagna: campagna(), richieste: [riga('r1', 'Luca', 'Bianchi', { stato: 'PROPOSTA' })], chiudi: vi.fn(), fatto: vi.fn() });
    expect(screen.queryByLabelText('Scadenza della proposta')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Segna avvisata' }));
    await waitFor(() => expect(r.chiamate.some((c) => c.url.endsWith('/avvisata'))).toBe(true));
    expect(r.chiamate.find((c) => c.url.endsWith('/avvisata'))!.corpo).not.toHaveProperty('scadeIl');
  });

  it('su una DA_PROPORRE la scadenza parte vuota (di base) e si manda solo se scelta', async () => {
    entra('ISCRIZIONI');
    const r = installaFetch({});
    render(FoglioAvvisata, { campagna: campagna(), richieste: [riga('r1', 'Luca', 'Bianchi', { stato: 'DA_PROPORRE' })], chiudi: vi.fn(), fatto: vi.fn() });
    expect(screen.getByLabelText('Scadenza della proposta')).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: 'Segna avvisata' }));
    await waitFor(() => expect(r.chiamate.some((c) => c.url.endsWith('/avvisata'))).toBe(true));
    expect(r.chiamate.find((c) => c.url.endsWith('/avvisata'))!.corpo).not.toHaveProperty('scadeIl');
  });
});

describe('FoglioProponi', () => {
  let rete: ReturnType<typeof installaFetch>;
  const posti = () => [
    turno({ lezioneId: 'l1', giornoSettimana: 1, inizio: '17:45:00', liberi: 2 }),
    turno({ lezioneId: 'l2', giornoSettimana: 2, inizio: '17:00:00', liberi: 0 }),
    turno({ lezioneId: 'l3', giornoSettimana: 3, inizio: '16:15:00', liberi: 4 }),
  ];
  const apri = (extra = {}, fatto = vi.fn()) => {
    render(FoglioProponi, { campagna: campagna(), richiesta: nuova('n4', 'Alice', 'Saggio', { conEmail: true, ...extra }), chiudi: vi.fn(), fatto });
    return fatto;
  };

  beforeEach(() => {
    entra('ISCRIZIONI');
    rete = installaFetch({
      'GET /api/campagne/c1/posti\\?corsoId=k2': () => posti(),
      'POST /api/campagne/richieste/n4/proposta': () => nuova('n4', 'Alice', 'Saggio'),
    });
  });

  it('parte dalle preferenze della famiglia che hanno posto; il turno pieno non è preselezionato', async () => {
    apri({ preferenze: [turno({ lezioneId: 'l2' }), turno({ lezioneId: 'l3' })] });
    const l3 = await screen.findByRole('button', { name: /mer.*3ª|mer.*2ª scelta/ });
    expect(l3).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /mar.*pieno/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('un turno già rifiutato è spento', async () => {
    apri({ turniEsclusi: [{ lezioneId: 'l1', rifiutatoIl: '2027-06-20T10:00:00Z' }] as any });
    expect(await screen.findByRole('button', { name: /lun.*rifiutato/ })).toBeDisabled();
  });

  it('manda turni, modo email e scadenza non toccata come null', async () => {
    const fatto = apri();
    await userEvent.click(await screen.findByRole('button', { name: /mer.*liberi/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Manda la proposta' }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    const corpo = rete.chiamate.find((c) => c.metodo === 'POST')!.corpo;
    expect(corpo).toMatchObject({ turni: ['l3'], modo: 'EMAIL', scadeIl: null });
  });

  it('un turno pieno si propone solo in soprannumero, a due tocchi', async () => {
    apri();
    await userEvent.click(await screen.findByRole('button', { name: /mar.*pieno/ }));
    expect(screen.queryByRole('button', { name: 'Manda la proposta' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Proponi in soprannumero/ }));
    await userEvent.click(screen.getByRole('button', { name: /Proponi\?/ }));
    await waitFor(() => expect(rete.chiamate.some((c) => c.metodo === 'POST' && c.corpo.soprannumero === true)).toBe(true));
  });

  it('SENZA_EMAIL: passa ad «A voce» e lo dice', async () => {
    rete.scrivi('POST /api/campagne/richieste/n4/proposta', () => json(409, { codice: 'SENZA_EMAIL', detail: 'Nessun indirizzo email.' }));
    apri();
    await userEvent.click(await screen.findByRole('button', { name: /mer.*liberi/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Manda la proposta' }));
    expect(await screen.findByText(/Segna la proposta a voce/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'A voce' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('FoglioVerificaGruppo', () => {
  let rete: ReturnType<typeof installaFetch>;
  const due = () => nuova('n4', 'Alice', 'Saggio', {
    gruppiDichiarati: [
      { appartenenzaId: 'a1', gruppoId: 'g1', nome: 'Istituto', verificata: false },
      { appartenenzaId: 'a2', gruppoId: 'g2', nome: 'Società', verificata: false },
    ],
  });

  beforeEach(() => {
    entra('CLIENTI');
    rete = installaFetch({
      'POST /api/clienti/appartenenze/a1/verifica': () => json(204),
      'POST /api/clienti/appartenenze/a2/verifica': () => json(204),
      'GET /api/campagne/richieste/n4': () => nuova('n4', 'Alice', 'Saggio'),
    });
  });

  it('togliere tutte le caselle le lascia tolte e spegne il pulsante', async () => {
    render(FoglioVerificaGruppo, { richiesta: due(), chiudi: vi.fn(), fatto: vi.fn() });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Verifica «Istituto»' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Verifica «Società»' }));
    expect(screen.getByRole('checkbox', { name: 'Verifica «Istituto»' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Verifica «Società»' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Verifica il gruppo' })).toBeDisabled();
  });

  it('se la seconda fallisce, dice che la prima è andata e lascia da riprovare solo la seconda', async () => {
    rete.scrivi('POST /api/clienti/appartenenze/a2/verifica', () => json(500, { detail: 'Errore del server.' }));
    const fatto = vi.fn();
    render(FoglioVerificaGruppo, { richiesta: due(), chiudi: vi.fn(), fatto });
    await userEvent.click(screen.getByRole('button', { name: 'Verifica i gruppi' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent(/«Istituto» verificato, «Società» no/));
    expect(fatto).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: 'Verifica «Istituto»' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Verifica «Società»' })).toBeChecked();
    rete.scrivi('POST /api/clienti/appartenenze/a2/verifica', () => json(204));
    await userEvent.click(screen.getByRole('button', { name: 'Verifica il gruppo' }));
    await waitFor(() => expect(fatto).toHaveBeenCalled());
    expect(rete.chiamate.filter((c) => c.url.endsWith('/a1/verifica'))).toHaveLength(1);
  });
});
