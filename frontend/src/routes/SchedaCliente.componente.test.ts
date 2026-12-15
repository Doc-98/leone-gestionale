import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ErroreApi, type Abbonamento, type Braccialetto, type Conto, type Me, type Ricevuta, type SchedaAccessi, type SchedaCliente as DatiScheda } from '../lib/api';
import { invalidaCataloghi } from '../lib/cacheCataloghi';
import { sessione } from '../lib/sessione.svelte';
import SchedaCliente from './SchedaCliente.svelte';

/**
 * Scheda cliente: messaggi nella card toccata, riquadri e pulsante scuro del riassunto, credito/figli/braccialetto,
 * azioni frequenti e menu «⋯», pagamenti e ricevute, borsellino e righe annullate. Persone inventate.
 */
const utente: Me = { accountId: 'a1', personaId: 'p0', email: 'segreteria@esempio.test', nome: 'Sara', cognome: 'Prova', ruoli: [], permessi: ['PAGAMENTI', 'PAGAMENTI_ANNULLA', 'BORSELLINO'], admin: true, deveCambiarePassword: false };

const abbonamento = {
  id: 'ab1', tipo: 'CORSO', corsoId: 'c1', corso: 'Nuoto base', volteASettimana: 2, ingressi: null, usati: 0, residui: null, ultimoIngresso: null,
  dal: '2026-09-01', al: '2099-06-30', alEffettivo: null, sospensioni: [], sospesoOggi: false, importo: 300, note: null, valido: true,
  offertaId: null, importoListino: null, motivoImporto: null,
} as Abbonamento;
const certificato = (extra: Record<string, unknown> = {}) => ({
  id: 'k1', tipo: 'NON_AGONISTICO', rilasciatoIl: '2026-09-01', scadenza: '2027-09-01', note: null, firmatoDa: null, valido: true, ...extra,
});
const datiScheda = (extra: Record<string, unknown> = {}) => ({
  persona: { id: 'p1', nome: 'Elia', cognome: 'Prova', dataNascita: '1990-05-04', eta: 36 },
  anagrafica: { sesso: 'M', luogoNascita: null, codiceFiscale: null },
  contatti: { email: null, telefono: null },
  famiglia: { tutori: [], assistiti: [], fratelli: [], destinatari: [] },
  consensi: [], email: [], certificati: [], tesseramenti: [], abbonamenti: [], annullati: [], turni: [], attesa: [],
  stagioneProposta: null, stagioniTesseramento: [], gruppi: [], ...extra,
}) as unknown as DatiScheda;
const braccialetto = { id: 'b1', codice: 'BR-0001', decimale: null, stato: 'ATTIVO', statoDal: '2026-09-01T10:00:00', assegnatoIl: '2026-09-01T10:00:00', note: null, bannato: false } as Braccialetto;
const datiAccessi = (braccialetti: Braccialetto[]) => ({
  braccialetti, blocchi: [], goldenPass: [], autorizzazioni: [], passaggi: [],
  adesso: { verde: true, verso: 'ENTRATA', persona: null, codice: null, motivi: [], goldenPass: false },
}) as unknown as SchedaAccessi;
const addebito = (stato: string) => ({
  id: 'd1', personaId: 'p1', persona: 'Elia Prova', descrizione: 'Quota di prova', importo: 50, pagato: 0, residuo: 50, scadenza: '2099-01-01', stato, origine: 'ALTRO',
  riferimentoId: null, rata: null, rate: null, note: null, annullatoIl: null, motivoAnnullamento: null, pagamenti: [],
});
const datiConto = (stato: string | null, totali: { daPagare: number; scaduto: number }, pagamenti: unknown[] = []) => ({
  personaId: 'p1', totali: { ...totali, credito: 0, daIncassare: 0 },
  addebiti: stato ? [addebito(stato)] : [], pagamenti, famiglia: [], paganti: [{ personaId: 'p1', nome: 'Elia Prova', relazione: null }], borsellini: [{ personaId: 'p1', euro: 0, crediti: 0 }],
}) as unknown as Conto;

const riassunto = () => document.querySelector('.riassunto') as HTMLElement;
const card = (titolo: string) => screen.getByRole('heading', { name: titolo, level: 3 }).closest('section') as HTMLElement;
const tile = (nome: string) => within(riassunto()).getByText(nome, { selector: '.lbl' }).closest('.tile') as HTMLElement;

/** Apre la scheda e aspetta il riassunto (la scheda arriva dopo le letture). */
async function apri(tab: string, scheda?: DatiScheda) {
  sessionStorage.setItem('scheda-cliente', tab);
  if (scheda) vi.spyOn(api, 'schedaCliente').mockResolvedValue(scheda);
  render(SchedaCliente, { props: { personaId: 'p1' } });
  await waitFor(() => expect(riassunto()).not.toBeNull());
}

beforeEach(() => {
  invalidaCataloghi();
  sessione.utente = utente;
  sessione.pronto = true;
  vi.spyOn(api, 'schedaCliente').mockResolvedValue(datiScheda());
  vi.spyOn(api, 'schedaAccessi').mockResolvedValue(datiAccessi([]));
  vi.spyOn(api, 'corsi').mockResolvedValue([]);
  vi.spyOn(api, 'gruppi').mockResolvedValue([]);
  vi.spyOn(api, 'regoleBorsellino').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'metodiPagamento').mockResolvedValue([]);
  vi.spyOn(api, 'statoCreditiBraccialetto').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'conto').mockResolvedValue(datiConto(null, { daPagare: 0, scaduto: 0 }));
  vi.spyOn(api, 'borsellino').mockRejectedValue(new Error('no'));
  vi.spyOn(api, 'societa').mockResolvedValue({ pagamentiFamiglia: 'A_SCELTA' } as never);
  vi.spyOn(api, 'ricevuteDiPersona').mockResolvedValue([] as never);
  vi.spyOn(api, 'motiviAnnullamento').mockResolvedValue([{ id: 'm1', testo: 'Date sbagliate', conTesto: false }]);
});
afterEach(() => {
  cleanup();
  invalidaCataloghi();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('SchedaCliente – il messaggio sta nella card dove si è toccato', () => {
  const schedaConDoc = datiScheda({
    consensi: [{ id: 'c1', tipo: 'TRATTAMENTO', firmatoDa: 'Elia Prova', datoIl: '2026-09-01', validoFino: null, email: true, sms: false, cartaceo: false, revocatoIl: null, valido: true }],
    certificati: [certificato()],
  });

  beforeEach(() => {
    sessionStorage.setItem('scheda-cliente', 'documenti');
    vi.spyOn(api, 'conto').mockRejectedValue(new Error('no'));
  });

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

  it('un «fatto» compare nella card del certificato e non nelle altre', async () => {
    vi.spyOn(api, 'schedaCliente').mockResolvedValue(schedaConDoc);
    vi.spyOn(api, 'annullaVoce').mockResolvedValue(undefined as never);
    render(SchedaCliente, { props: { personaId: 'p1' } });
    await annullaIlCertificato();
    await waitFor(() => expect(within(card('Certificato medico')).getByText('Certificato annullato.')).toBeInTheDocument());
    expect(within(card('Tesseramento')).queryByText('Certificato annullato.')).toBeNull();
    expect(within(card('Consensi privacy')).queryByText('Certificato annullato.')).toBeNull();
    expect(screen.getAllByText('Certificato annullato.')).toHaveLength(1);
  });

  it('un errore dell\'azione resta dentro il foglio (che resta aperto), su due righe con l\'attacco in grassetto', async () => {
    vi.spyOn(api, 'schedaCliente').mockResolvedValue(schedaConDoc);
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
    const leggi = vi.spyOn(api, 'schedaCliente').mockResolvedValueOnce(schedaConDoc).mockRejectedValue(new ErroreApi(503, 'Il server non risponde.'));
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

describe('Riassunto – riquadri e pulsante scuro', () => {
  it('con qualcosa da pagare «Registra un pagamento…» è l\'unico pulsante scuro del riassunto', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(datiConto('DA_PAGARE', { daPagare: 50, scaduto: 0 }));
    await apri('corsi');
    await waitFor(() => expect(within(riassunto()).getByRole('button', { name: /Registra un pagamento/ })).toBeEnabled());
    const scuri = riassunto().querySelectorAll('.btn-primary');
    expect(scuri).toHaveLength(1);
    expect(scuri[0]).toHaveTextContent('Registra un pagamento…');
  });

  it('senza niente da pagare il riassunto non ha pulsanti scuri né «Registra un pagamento…»', async () => {
    await apri('corsi');
    await within(riassunto()).findByText('In regola');
    expect(riassunto().querySelectorAll('.btn-primary')).toHaveLength(0);
    // senza addebiti non c'è un pagamento da registrare, nemmeno con «Acconti e pagamenti misti»: il pulsante non compare
    expect(within(riassunto()).queryByRole('button', { name: /Registra un pagamento/ })).toBeNull();
  });

  it('anche con «Acconti e pagamenti misti» senza addebiti il pulsante non compare', async () => {
    sessione.utente = { ...utente, permessi: [...utente.permessi, 'PAGAMENTI_FLESSIBILI'] };
    await apri('corsi');
    await within(riassunto()).findByText('In regola');
    expect(within(riassunto()).queryByRole('button', { name: /Registra un pagamento/ })).toBeNull();
  });

  it('i riquadri sono i `.tile` comuni, la cifra nella classe `v`', async () => {
    await apri('corsi');
    await within(riassunto()).findByText('In regola');
    expect(riassunto().querySelector('.riep')).not.toBeNull();
    expect(riassunto().querySelectorAll('.tile')).toHaveLength(4);
    expect(riassunto().querySelector('.kpi')).toBeNull();
    expect(tile('Da pagare').querySelector('.v')).toHaveTextContent(/^0/);
  });

  it('da pagare: rosso se scaduto, ambra se solo da pagare, neutro se niente', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(datiConto('SCADUTO', { daPagare: 50, scaduto: 50 }));
    await apri('corsi');
    await waitFor(() => expect(tile('Da pagare')).toHaveClass('t-ferma'));
    expect(tile('Da pagare')).not.toHaveClass('t-warn');
    cleanup();
    vi.spyOn(api, 'conto').mockResolvedValue(datiConto('DA_PAGARE', { daPagare: 50, scaduto: 0 }));
    await apri('corsi');
    await waitFor(() => expect(tile('Da pagare')).toHaveClass('t-warn'));
    cleanup();
    vi.spyOn(api, 'conto').mockResolvedValue(datiConto(null, { daPagare: 0, scaduto: 0 }));
    await apri('corsi');
    await within(riassunto()).findByText('In regola');
    expect(tile('Da pagare')).not.toHaveClass('t-warn');
    expect(tile('Da pagare')).not.toHaveClass('t-ferma');
  });

  it('braccialetto: senza abbonamento neutro, con un abbonamento attivo ambra, smarrito ambra', async () => {
    await apri('corsi');
    await within(riassunto()).findByText('Da assegnare');
    expect(tile('Braccialetto')).not.toHaveClass('t-warn');
    cleanup();

    await apri('corsi', datiScheda({ abbonamenti: [abbonamento] }));
    await within(riassunto()).findByText('Da assegnare');
    expect(tile('Braccialetto')).toHaveClass('t-warn');
    cleanup();

    vi.spyOn(api, 'schedaAccessi').mockResolvedValue(datiAccessi([{ ...braccialetto, stato: 'SMARRITO' }]));
    await apri('corsi');
    await within(riassunto()).findByText('Smarrito', { selector: '.n' });
    expect(tile('Braccialetto')).toHaveClass('t-warn');
    cleanup();

    vi.spyOn(api, 'schedaAccessi').mockResolvedValue(datiAccessi([braccialetto]));
    await apri('corsi');
    await within(riassunto()).findByText('Attivo', { selector: '.n' });
    expect(tile('Braccialetto')).not.toHaveClass('t-warn');
  });
});

describe('Riassunto – credito nel conto, figli e braccialetto', () => {
  const NB = '\u00A0';
  /** `findByText` normalizza gli spazi (anche l'inseparabile): il testo cercato va scritto con lo spazio normale; negli attributi no. */
  const nota = (t: string) => t.replace(/\u00A0/g, ' ');
  const figlio = (legame: string, daPagare: number, scaduto = 0) => ({ personaId: `f-${legame}`, nome: 'Gaia Prova', relazione: null, legame, totali: { daPagare, scaduto, credito: 0, daIncassare: 0 }, aperti: [] });
  const contoCon = (credito: number, famiglia: unknown[], totali = { daPagare: 20, scaduto: 0 }) => ({ ...datiConto('DA_PAGARE', totali), totali: { ...totali, credito, daIncassare: 0 }, famiglia }) as unknown as Conto;
  const saldo = (euro: number, inScadenza = 0) => ({ saldo: { euro, crediti: 0, valoreCrediti: 0, inScadenza, prossimaScadenza: inScadenza ? '2026-12-31' : null } }) as never;

  it('credito nel conto: la cifra resta il borsellino, la nota è «+ 20,00 € nel conto»; la scadenza va nel title', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(contoCon(20, []));
    vi.spyOn(api, 'borsellino').mockResolvedValue(saldo(8, 5));
    await apri('corsi');
    await within(tile('Credito')).findByText(nota(`+ 20,00${NB}€ nel conto`));
    expect(tile('Credito').querySelector('.v')).toHaveTextContent(/^8/);
    expect(tile('Credito')).not.toHaveTextContent('Nel borsellino');
    expect(tile('Credito').querySelector('.n')).toHaveAttribute('title', expect.stringContaining('in scadenza'));
  });

  it('senza credito nel conto la nota resta «Nel borsellino»', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(contoCon(0, []));
    vi.spyOn(api, 'borsellino').mockResolvedValue(saldo(8));
    await apri('corsi');
    await within(tile('Credito')).findByText('Nel borsellino');
  });

  it('genitore: «Da pagare» comprende i figli e dice «di cui 260,00 € dei figli»; tutori e fratelli non si sommano', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(contoCon(0, [figlio('ASSISTITO', 260), figlio('TUTORE', 900, 100), figlio('FRATELLO', 40)]));
    await apri('corsi');
    await within(tile('Da pagare')).findByText(nota(`di cui 260,00${NB}€ dei figli`));
    expect(tile('Da pagare').querySelector('.v')).toHaveTextContent(/^280/);
    expect(tile('Da pagare')).toHaveClass('t-warn');
  });

  it('figlio: «Da pagare» resta il suo debito, anche se il tutore ha debiti scaduti', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(contoCon(0, [figlio('TUTORE', 900, 100)], { daPagare: 15, scaduto: 0 }));
    await apri('corsi');
    await within(tile('Da pagare')).findByText('Da registrare');
    expect(tile('Da pagare').querySelector('.v')).toHaveTextContent(/^15/);
    expect(tile('Da pagare')).not.toHaveClass('t-ferma');
  });

  it('con lo scaduto la nota è lo scaduto e quella dei figli passa nel title', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(contoCon(0, [figlio('ASSISTITO', 260)], { daPagare: 20, scaduto: 10 }));
    await apri('corsi');
    const riga = await within(tile('Da pagare')).findByText(nota(`10,00${NB}€ scaduti`));
    expect(riga).toHaveAttribute('title', `di cui 260,00${NB}€ dei figli`);
    expect(tile('Da pagare')).toHaveClass('t-ferma');
  });

  it('braccialetto: l\'abbonamento sospeso oggi non rende ambra, quello che deve ancora cominciare sì', async () => {
    await apri('corsi', datiScheda({ abbonamenti: [{ ...abbonamento, sospesoOggi: true }] }));
    await within(riassunto()).findByText('Da assegnare');
    expect(tile('Braccialetto')).not.toHaveClass('t-warn');
    cleanup();
    await apri('corsi', datiScheda({ abbonamenti: [{ ...abbonamento, dal: '2098-01-01' }] }));
    await within(riassunto()).findByText('Da assegnare');
    expect(tile('Braccialetto')).toHaveClass('t-warn');
  });
});

describe('Righe con più azioni – azione frequente e «⋯»', () => {
  it('braccialetto: «Riconsegna…» sulla riga; nel menu smarrito, ban e, per ultima, «Disattiva» a due tocchi', async () => {
    vi.spyOn(api, 'schedaAccessi').mockResolvedValue(datiAccessi([braccialetto]));
    const stato = vi.spyOn(api, 'statoBraccialetto').mockResolvedValue({ creditiPersi: 0 } as never);
    await apri('accessi');
    const riga = (await screen.findByText('BR-0001', { selector: '.codice' })).closest('li') as HTMLElement;
    expect(within(riga).getByRole('button', { name: 'Riconsegna BR-0001' })).toHaveTextContent('Riconsegna…');
    expect(within(riga).queryByRole('button', { name: /Disattiva|smarrito|Banna/ })).toBeNull();

    await fireEvent.click(within(riga).getByRole('button', { name: 'Altre azioni per BR-0001' }));
    const voci = screen.getAllByRole('menuitem').map((v) => v.textContent?.trim());
    expect(voci).toEqual(['Segna come smarrito', 'Banna il braccialetto…', 'Disattiva il braccialetto']);

    await fireEvent.click(screen.getByRole('menuitem', { name: /Disattiva il braccialetto/ }));
    expect(stato).not.toHaveBeenCalled();
    const armata = screen.getByRole('menuitem', { name: /Disattiva\?/ });
    expect(armata).toHaveTextContent('Disattiva?');
    await fireEvent.click(armata);
    await waitFor(() => expect(stato).toHaveBeenCalledWith('b1', 'DISATTIVATO'));
  });

  it('braccialetto: «Segna come smarrito» dal menu agisce subito', async () => {
    vi.spyOn(api, 'schedaAccessi').mockResolvedValue(datiAccessi([braccialetto]));
    const stato = vi.spyOn(api, 'statoBraccialetto').mockResolvedValue({ creditiPersi: 0 } as never);
    await apri('accessi');
    await fireEvent.click(await screen.findByRole('button', { name: 'Altre azioni per BR-0001' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Segna come smarrito' }));
    await waitFor(() => expect(stato).toHaveBeenCalledWith('b1', 'SMARRITO'));
  });

  it('braccialetto già bannato: il menu non offre un secondo ban', async () => {
    vi.spyOn(api, 'schedaAccessi').mockResolvedValue(datiAccessi([{ ...braccialetto, bannato: true }]));
    await apri('accessi');
    await fireEvent.click(await screen.findByRole('button', { name: 'Altre azioni per BR-0001' }));
    expect(screen.getAllByRole('menuitem').map((v) => v.textContent?.trim())).toEqual(['Segna come smarrito', 'Disattiva il braccialetto']);
  });

  it('abbonamento: «Sospendi…» sulla riga; nel menu «Termina…» e, per ultimo, «Annulla l\'abbonamento…» che apre il foglio', async () => {
    const annulla = vi.spyOn(api, 'annullaVoce').mockResolvedValue(undefined as never);
    await apri('corsi', datiScheda({ abbonamenti: [abbonamento] }));
    const riga = (await screen.findByText('Nuoto base', { selector: 'strong' })).closest('li') as HTMLElement;
    expect(within(riga).getByRole('button', { name: "Sospendi l'abbonamento Nuoto base" })).toHaveTextContent('Sospendi…');
    expect(within(riga).queryByRole('button', { name: /Termina|Annulla/ })).toBeNull();

    await fireEvent.click(within(riga).getByRole('button', { name: 'Altre azioni per Nuoto base' }));
    expect(screen.getAllByRole('menuitem').map((v) => v.textContent?.trim())).toEqual(["Termina l'abbonamento…", "Annulla l'abbonamento…"]);

    // «Annulla…» apre il foglio (motivo facoltativo): niente parte finché non si preme il rosso
    await fireEvent.click(screen.getByRole('menuitem', { name: "Annulla l'abbonamento…" }));
    const foglio = await screen.findByRole('dialog', { name: "Annullare l'abbonamento Nuoto base?" });
    expect(annulla).not.toHaveBeenCalled();
    await fireEvent.click(within(foglio).getByRole('button', { name: "Annulla l'abbonamento" }));
    await waitFor(() => expect(annulla).toHaveBeenCalledWith('abbonamenti', 'ab1', { motivoId: null, testo: null }));
  });

  it('abbonamento: «Termina l\'abbonamento…» dal menu apre il foglio', async () => {
    vi.spyOn(api, 'recesso').mockResolvedValue(undefined);
    await apri('corsi', datiScheda({ abbonamenti: [abbonamento] }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Altre azioni per Nuoto base' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: "Termina l'abbonamento…" }));
    expect(await screen.findByRole('dialog', { name: "Termina l'abbonamento Nuoto base" })).toBeInTheDocument();
  });

  it('abbonamento già finito: il menu ha solo l\'annullamento', async () => {
    await apri('corsi', datiScheda({ abbonamenti: [{ ...abbonamento, al: '2026-01-31' }] }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Altre azioni per Nuoto base' }));
    expect(screen.getAllByRole('menuitem').map((v) => v.textContent?.trim())).toEqual(["Annulla l'abbonamento…"]);
  });
});

describe('Pagamenti e ricevute', () => {
  const ricevuta = {
    id: 'r1', numero: '2026/27-0001', serieId: 's1', serie: 'Ricevute', tipo: 'RICEVUTA', data: '2026-11-10', pagamentoId: 'pg1',
    intestatario: { personaId: 'p1', nome: 'Elia Prova', email: 'elia@esempio.test', codiceFiscale: null }, beneficiari: [{ personaId: 'p1', nome: 'Elia Prova', email: null, codiceFiscale: null }],
    righe: [{ addebitoId: 'd1', personaId: 'p1', descrizione: 'Quota di prova', per: 'Elia Prova', importo: 50 }], totale: 50, metodi: 'Contanti', bollo: null, dicitura: null,
    creataIl: '2026-11-10T10:00:00', annullataIl: null, motivoAnnullamento: null, sostituitaDa: null, sostituitaDaNumero: null, stampataIl: null, inviataIl: null, inviataA: null,
  } as unknown as Ricevuta;
  const pagamento = {
    id: 'pg1', data: '2026-11-10', importo: 50, paganteId: 'p1', pagante: 'Elia Prova', metodi: [{ id: 'mu1', metodo: 'Contanti', importo: 50, daIncassare: false, incassatoIl: null }],
    voci: [{ addebitoId: 'd1', descrizione: 'Quota di prova', personaId: 'p1', persona: 'Elia Prova', importo: 50 }], note: null, registratoDa: null, registratoIl: '2026-11-10T10:00:00', annullatoIl: null, motivoAnnullamento: null,
  };

  beforeEach(() => {
    vi.spyOn(api, 'conto').mockResolvedValue(datiConto(null, { daPagare: 0, scaduto: 0 }, [pagamento]));
    vi.spyOn(api, 'ricevuteDiPersona').mockResolvedValue([ricevuta]);
    vi.spyOn(api, 'ricevuteDiPagamento').mockResolvedValue([ricevuta]);
    vi.spyOn(api, 'impostazioniRicevute').mockResolvedValue({ impostazioni: { intestata: 'PAGANTE', codiciFiscali: false, bollo: false, bolloSoglia: 77.47, bolloImporto: 2, dicitura: null, firma: false, dopo: 'CHIEDI', email: true, famiglia: 'CHIEDI' } } as never);
  });

  it('la scheda Pagamenti non ripete i totali del riassunto', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(datiConto('DA_PAGARE', { daPagare: 50, scaduto: 0 }, [pagamento]));
    await apri('pagamenti');
    const conto = (await screen.findByRole('heading', { name: 'Pagamenti', level: 3 })).closest('section') as HTMLElement;
    await within(conto).findByText('Pagamenti registrati');
    expect(conto.querySelector('.totali')).toBeNull();
    expect(within(conto).queryByText('Da pagare', { selector: '.lbl' })).toBeNull();
    expect(within(conto).queryByText('Credito', { selector: '.lbl' })).toBeNull();
    // nessun pulsante scuro nella card, e «Registra un pagamento…» resta solo nel riassunto finché non si spunta niente
    expect(conto.querySelectorAll('.btn-primary')).toHaveLength(0);
    expect(within(conto).queryByRole('button', { name: /Registra un pagamento/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /Registra un pagamento/ })).toHaveLength(1);
  });

  it('spuntando una voce compare «Registra un pagamento (1)…», secondario', async () => {
    vi.spyOn(api, 'conto').mockResolvedValue(datiConto('DA_PAGARE', { daPagare: 50, scaduto: 0 }));
    await apri('pagamenti');
    await fireEvent.click(await screen.findByRole('checkbox', { name: /Paga Quota di prova/ }));
    const b = await screen.findByRole('button', { name: 'Registra un pagamento (1)…' });
    expect(b).toHaveClass('btn-secondary');
    expect(b).not.toHaveClass('btn-primary');
  });

  it('i totali che il riassunto non dice restano: bonifici da incassare', async () => {
    const c = datiConto(null, { daPagare: 0, scaduto: 0 });
    c.totali.daIncassare = 120;
    vi.spyOn(api, 'conto').mockResolvedValue(c);
    await apri('pagamenti');
    expect(await screen.findByText('Bonifici da incassare')).toBeInTheDocument();
  });

  it('dopo aver aperto la ricevuta di un pagamento, la ricevuta compare una volta sola', async () => {
    await apri('pagamenti');
    await screen.findByText('Ricevute', { selector: '.lbl' });
    expect(screen.getAllByText('Ricevuta 2026/27-0001')).toHaveLength(1);
    await fireEvent.click(await screen.findByRole('button', { name: 'Le ricevute di questo pagamento' }));
    await screen.findByLabelText('Le ricevute del pagamento');
    await waitFor(() => expect(screen.queryByText('Ricevute', { selector: '.lbl' })).toBeNull());
    expect(screen.getAllByText('Ricevuta 2026/27-0001')).toHaveLength(1);
    expect(within(screen.getByLabelText('Le ricevute del pagamento')).getByText('Ricevuta 2026/27-0001')).toBeInTheDocument();
  });

  it('la riga della ricevuta: stampa, PDF ed email sono icone, nessun pulsante scuro; l\'annullo sta nel «⋯» e apre il foglio «Annulla…»', async () => {
    await apri('pagamenti');
    const riga = (await screen.findByText('Ricevuta 2026/27-0001')).closest('.ric') as HTMLElement;
    const stampa = within(riga).getByRole('link', { name: 'Stampa la ricevuta' });
    expect(stampa).toHaveAttribute('target', '_blank');
    expect(stampa).toHaveAttribute('rel', 'noopener');
    expect(within(riga).getByRole('link', { name: 'Scarica il PDF' })).toBeInTheDocument();
    expect(within(riga).getByRole('button', { name: 'Manda la ricevuta a elia@esempio.test' })).toBeInTheDocument();
    expect(riga.querySelectorAll('.btn-primary')).toHaveLength(0);
    expect(within(riga).queryByRole('button', { name: /Annulla la ricevuta/ })).toBeNull();

    await fireEvent.click(within(riga).getByRole('button', { name: /Altre azioni per la ricevuta/ }));
    expect(screen.getAllByRole('menuitem').map((v) => v.textContent?.trim())).toEqual(['Annulla la ricevuta 2026/27-0001…']);
    vi.spyOn(api, 'motiviAnnullamento').mockResolvedValue([{ id: 'r-1', testo: 'Dati sbagliati', conTesto: false }]);
    await fireEvent.click(screen.getByRole('menuitem'));
    expect(await screen.findByRole('dialog', { name: 'Annullare la ricevuta 2026/27-0001?' })).toBeInTheDocument();
  });

  it('chiudendo il riquadro della ricevuta, la ricevuta torna nell\'elenco, una volta sola', async () => {
    await apri('pagamenti');
    await fireEvent.click(await screen.findByRole('button', { name: 'Le ricevute di questo pagamento' }));
    await screen.findByLabelText('Le ricevute del pagamento');
    await waitFor(() => expect(screen.queryByText('Ricevute', { selector: '.lbl' })).toBeNull());
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi le ricevute' }));
    await waitFor(() => expect(screen.queryByLabelText('Le ricevute del pagamento')).toBeNull());
    expect(await screen.findByText('Ricevute', { selector: '.lbl' })).toBeInTheDocument();
    expect(screen.getAllByText('Ricevuta 2026/27-0001')).toHaveLength(1);
  });

  it('«Rimanda la ricevuta» è segnato come già inviato (aria-pressed), «Manda» no', async () => {
    vi.spyOn(api, 'ricevuteDiPersona').mockResolvedValue([{ ...ricevuta, inviataIl: '2026-11-10T11:00:00' }] as never);
    await apri('pagamenti');
    expect(await screen.findByRole('button', { name: 'Rimanda la ricevuta a elia@esempio.test' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('un pagamento con un bonifico da incassare: «Segna incassato» sulla riga, ricevute e annullo nel «⋯»', async () => {
    const bonifico = { ...pagamento, metodi: [{ id: 'mu1', metodo: 'Bonifico', importo: 50, daIncassare: true, incassatoIl: null }] };
    vi.spyOn(api, 'conto').mockResolvedValue(datiConto(null, { daPagare: 0, scaduto: 0 }, [bonifico]));
    const incassa = vi.spyOn(api, 'incassa').mockResolvedValue(undefined as never);
    await apri('pagamenti');
    const riga = (await screen.findByText('Bonifico', { exact: false, selector: '.pill' })).closest('li') as HTMLElement;
    expect(within(riga).queryByRole('button', { name: 'Annulla il pagamento' })).toBeNull();
    expect(within(riga).queryByRole('button', { name: 'Le ricevute di questo pagamento' })).toBeNull();
    await fireEvent.click(within(riga).getByRole('button', { name: /Segna incassato/ }));
    await waitFor(() => expect(incassa).toHaveBeenCalledWith('mu1'));
    await fireEvent.click(within(riga).getByRole('button', { name: /Altre azioni per il pagamento/ }));
    expect(screen.getAllByRole('menuitem').map((v) => v.textContent?.trim())).toEqual(['Mostra le ricevute', 'Annulla il pagamento…']);
    vi.spyOn(api, 'motiviAnnullamento').mockResolvedValue([{ id: 'p-1', testo: 'Registrato due volte', conTesto: false }]);
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Annulla il pagamento…' }));
    expect(await screen.findByRole('dialog', { name: /^Annullare il pagamento di 50,00/ })).toBeInTheDocument();
  });

  it('«Manda la ricevuta» dall\'icona spedisce l\'email', async () => {
    const invia = vi.spyOn(api, 'inviaRicevuta').mockResolvedValue({ stato: 'INVIATA', errore: null } as never);
    await apri('pagamenti');
    await fireEvent.click(await screen.findByRole('button', { name: 'Manda la ricevuta a elia@esempio.test' }));
    await waitFor(() => expect(invia).toHaveBeenCalledWith('r1', undefined));
  });
});

describe('Borsellino', () => {
  const borsellino = {
    saldo: { euro: 12, crediti: 3, valoreCrediti: 6, inScadenza: 5, prossimaScadenza: '2099-03-31' },
    regole: { valoreCredito: 2, ricaricaMinima: 4, trasferibile: false, restituibile: false },
    movimenti: [], trasferibileA: [],
  };

  it('non ripete credito e crediti del riassunto né la «Ricarica i crediti…»: resta la scadenza del credito', async () => {
    vi.spyOn(api, 'borsellino').mockResolvedValue(borsellino as never);
    vi.spyOn(api, 'utilizzi').mockResolvedValue([]);
    await apri('pagamenti');
    const c = (await screen.findByRole('heading', { name: 'Borsellino', level: 3 })).closest('section') as HTMLElement;
    expect(await within(c).findByText(/scadono il/)).toBeInTheDocument();
    expect(within(c).queryByText('Credito', { selector: '.lbl' })).toBeNull();
    expect(within(c).queryByText('Phon e docce', { selector: '.lbl' })).toBeNull();
    expect(within(c).queryByRole('button', { name: /Ricarica i crediti/ })).toBeNull();
    expect(c.querySelectorAll('.btn-primary')).toHaveLength(0);
    // il riassunto ha i suoi numeri e il pulsante per ricaricare
    expect(within(tile('Credito')).getByText(/12/)).toBeInTheDocument();
    expect(within(riassunto()).getByRole('button', { name: /Ricarica i crediti/ })).toBeInTheDocument();
  });

  it('con i crediti sul braccialetto il riquadro «Phon e docce» dice «Ultima lettura»', async () => {
    vi.spyOn(api, 'borsellino').mockResolvedValue(borsellino as never);
    vi.spyOn(api, 'statoCreditiBraccialetto').mockResolvedValue({ sulBraccialetto: true } as never);
    vi.spyOn(api, 'utilizzi').mockResolvedValue([]);
    await apri('corsi');
    await waitFor(() => expect(within(tile('Phon e docce')).getByText('Ultima lettura')).toBeInTheDocument());
  });
});

describe('Scheda – righe annullate', () => {
  const base = { annullatoIl: '2026-11-12T10:30:00Z', annullatoDa: 'Giulia Rossi', motivoTesto: null };

  beforeEach(() => {
    vi.spyOn(api, 'conto').mockRejectedValue(new Error('no'));
  });

  it('certificato annullato: sbiadito, pillola «Annullato» e sotto la riga dello storico; il valido resta com\'è', async () => {
    await apri('documenti', datiScheda({
      certificati: [certificato({ scadenza: '2099-09-01' })],
      annullati: [{ ...base, tipo: 'CERTIFICATO', id: 'k0', dettaglio: 'AGONISTICO', dal: '2026-09-03', al: '2027-10-15', motivoVoce: 'Persona sbagliata' }],
    }));
    const riga = (await screen.findByText('annullato il 12/11 da Giulia Rossi · Persona sbagliata')).closest('li') as HTMLElement;
    expect(riga).toHaveClass('spento');
    expect(within(riga).getByText('Annullato', { selector: '.pill' })).toBeInTheDocument();
    expect(within(riga).getByText(/Agonistico · scade il 15\/10\/2027/)).toBeInTheDocument();
    expect(within(riga).queryByRole('button')).toBeNull();
    expect(within(card('Certificato medico')).getByText('Valido', { selector: '.pill' })).toBeInTheDocument();
    expect(screen.getByText('annullato il 12/11 da Giulia Rossi · Persona sbagliata')).toHaveClass('riga-annullo', 'nome-2r');
  });

  it('tesseramento e abbonamento annullati: il testo libero solo con «Altro»; senza motivo la riga finisce con chi', async () => {
    await apri('documenti', datiScheda({
      annullati: [
        { ...base, tipo: 'TESSERAMENTO', id: 't0', dettaglio: '2025/26', dal: '2025-09-01', al: '2026-08-31', motivoVoce: 'Altro', motivoTesto: 'Doppione della segreteria' },
        { ...base, tipo: 'ABBONAMENTO', id: 'a0', dettaglio: 'CARNET', dal: '2026-10-01', al: null, motivoVoce: null },
      ],
    }));
    expect(await screen.findByText('annullato il 12/11 da Giulia Rossi · Altro: Doppione della segreteria')).toBeInTheDocument();
    expect(within(card('Tesseramento')).getByText('2025/26 · 01/09/2025 – 31/08/2026')).toBeInTheDocument();
    // l'abbonamento è nell'altra scheda
    cleanup();
    await apri('corsi', datiScheda({ annullati: [{ ...base, tipo: 'ABBONAMENTO', id: 'a0', dettaglio: 'CARNET', dal: '2026-10-01', al: null, motivoVoce: null }] }));
    expect(await screen.findByText('annullato il 12/11 da Giulia Rossi')).toBeInTheDocument();
    expect(screen.getByText('Carnet · dal 01/10/2026')).toBeInTheDocument();
    expect(screen.queryByText('Nessun abbonamento.')).toBeNull();
  });
});

describe('Scheda – cache dei cataloghi statici', () => {
  it('cambiando scheda cliente i cataloghi statici non vengono ri-scaricati entro il TTL', async () => {
    const corsi = vi.spyOn(api, 'corsi').mockResolvedValue([]);
    const gruppi = vi.spyOn(api, 'gruppi').mockResolvedValue([]);
    const metodi = vi.spyOn(api, 'metodiPagamento').mockResolvedValue([]);
    await apri('corsi');
    await waitFor(() => expect(corsi).toHaveBeenCalledTimes(1));
    expect(gruppi).toHaveBeenCalledTimes(1);
    expect(metodi).toHaveBeenCalledTimes(1);

    cleanup();
    await apri('corsi');
    expect(corsi).toHaveBeenCalledTimes(1);
    expect(gruppi).toHaveBeenCalledTimes(1);
    expect(metodi).toHaveBeenCalledTimes(1);
  });
});
