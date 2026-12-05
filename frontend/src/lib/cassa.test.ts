import { describe, expect, it } from 'vitest';
import type { PagamentoRegistrato, VoceScadenza } from './api';
import type { PaginaCassa, StatoCassa } from './api';
import { COLONNE_CHI_HA_CHIUSO, COLONNE_PAGAMENTI, perPagamento, righeCsvChiusure, annullatoDopo, attesaLunga, CONSEGUENZA_RIAPERTURA, fattoIncasso, fattoMovimento, fattoRiapertura, fattoVersamento, giorniInAttesa, importoUscita, MAX_MOTIVO_RIAPERTURA, testoAttesa, titoloRiapertura, righeCsvPagamenti, testoUscita, traLeEntrate, visteIncassiPer, andamento, chiaveMetodo, conSegno, oltreTolleranza, perPersona, statoChiusura, contanti, esitoDifferenza, lasciatoProposto, nelFiltro, perGiornoScadenze, quando, registro, serveAprire, metodiRiscontrati, testoCassaEliminata, settimane, sommaTagli, testoRiscontro, statoDaMostrare, tipoBreve, urgenza } from './cassa';
import { euro, numeroDa } from './numeri';

const voce = (p: Partial<VoceScadenza>): VoceScadenza => ({
  tipo: 'CERTIFICATO', personaId: 'p', nome: 'A', cognome: 'B', eta: 30, descrizione: 'd', corso: null, stagione: null, scadenza: null, giorni: null,
  riferimento: 'r', email: null, ultimoPromemoria: null, importo: null, ...p,
});
let n = 0;
const pag = (data: string, ora: string, metodi: [string, number][], o: Partial<PagamentoRegistrato> = {}): PagamentoRegistrato => ({
  id: String(++n), data, importo: metodi.reduce((a, m) => a + m[1], 0), paganteId: 'x', pagante: 'Paola', note: null, registratoDa: null,
  registratoIl: `${data}T${ora}:00Z`, annullatoIl: null, motivoAnnullamento: null,
  metodi: metodi.map(([metodo, importo], i) => ({ id: `${n}-${i}`, metodoId: metodo, metodo, importo, daIncassare: false, contanti: metodo === 'Contanti', incassatoIl: null, riferimento: null })),
  voci: [{ addebitoId: 'a', descrizione: 'Quota', personaId: 's', persona: 'Sofia', importo: 0 }], ...o,
});

describe('scadenze', () => {
  it('raggruppa per urgenza e dice quando', () => {
    expect(urgenza(voce({ giorni: null }))).toBe('scaduti');
    expect(urgenza(voce({ giorni: -3 }))).toBe('scaduti');
    expect(urgenza(voce({ giorni: 0 }))).toBe('oggi');
    expect(urgenza(voce({ giorni: 7 }))).toBe('settimana');
    expect(urgenza(voce({ giorni: 8 }))).toBe('avanti');
    expect(quando(voce({ giorni: -15 })).testo).toBe('Scaduto da 15 giorni');
    expect(quando(voce({ giorni: null, tipo: 'CARNET' })).testo).toBe('Da rinnovare');
    expect(quando(voce({ giorni: 1 }))).toEqual({ testo: 'Domani', classe: 'arancio' });
  });

  it('i carnet stanno con gli abbonamenti nel filtro', () => {
    expect(tipoBreve('TESSERAMENTO_MANCANTE')).toBe('tess');
    expect(nelFiltro(voce({ tipo: 'CARNET' }), 'abb')).toBe(true);
    expect(nelFiltro(voce({ tipo: 'CARNET' }), 'cert')).toBe(false);
  });

  it('i pagamenti scaduti hanno il loro filtro e restano tra gli scaduti', () => {
    const p = voce({ tipo: 'PAGAMENTO', giorni: -12 });
    expect(tipoBreve('PAGAMENTO')).toBe('pag');
    expect(nelFiltro(p, 'pag')).toBe(true);
    expect(nelFiltro(p, 'abb')).toBe(false);
    expect(urgenza(p)).toBe('scaduti');
    expect(quando(p).testo).toBe('Scaduto da 12 giorni');
  });

  it('il calendario parte dal lunedì della settimana e mette le scadenze nel loro giorno', () => {
    const s = settimane('2026-10-28', 2);
    expect(s[0][0]).toBe('2026-10-26');
    expect(s[1][6]).toBe('2026-11-08');
    const m = perGiornoScadenze([voce({ scadenza: '2026-10-30', giorni: 2 }), voce({ scadenza: '2026-10-20', giorni: -8 }), voce({ giorni: null })]);
    expect([...m.keys()]).toEqual(['2026-10-30']);
  });
});

describe('incassi', () => {
  it('conta i contanti entrati e usciti, senza gli annullati', () => {
    const d = {
      pagamenti: [pag('2026-10-27', '09:00', [['Contanti', 50]]), pag('2026-10-27', '10:00', [['Carta', 40], ['Contanti', 10.5]]),
        pag('2026-10-27', '11:00', [['Contanti', 99]], { annullatoIl: '2026-10-27T11:05:00Z' })],
      uscite: [{ id: 'u', data: '2026-10-27', personaId: 'x', persona: 'Mario', metodoId: 'Contanti', metodo: 'Contanti', contanti: true, importo: 5, descrizione: 'Cauzione', registratoDa: null, registratoIl: '2026-10-27T09:30:00Z' }],
    };
    expect(contanti(d)).toEqual({ entrati: 60.5, usciti: 5 });
    const r = registro(d);
    expect(r.map((x) => x.contanti)).toEqual([50, 45, 55.5, null]);
    expect(r[3].annullato).toBe(true);
  });

  it('il motivo dell\'annullo nel registro: la voce, con il testo di «Altro»; un annullo vecchio ha solo il testo di prima', () => {
    const d = {
      pagamenti: [
        pag('2026-10-27', '09:00', [['Contanti', 5]], { annullatoIl: '2026-10-27T09:05:00Z', motivoVoce: 'Importo sbagliato' }),
        pag('2026-10-27', '10:00', [['Contanti', 5]], { annullatoIl: '2026-10-27T10:05:00Z', motivoVoce: 'Altro', motivoTesto: 'Pagato due volte' }),
        pag('2026-10-27', '11:00', [['Contanti', 5]], { annullatoIl: '2026-10-27T11:05:00Z', motivoAnnullamento: 'registrato per sbaglio' }),
        pag('2026-10-27', '12:00', [['Contanti', 5]]),
      ],
      uscite: [],
    };
    expect(registro(d).map((x) => x.motivo)).toEqual(['Importo sbagliato', 'Altro: Pagato due volte', 'registrato per sbaglio', null]);
  });

  it('raggruppa per giorno e per settimana, divisi per metodo', () => {
    const p = [pag('2026-10-01', '09:00', [['Contanti', 10]]), pag('2026-10-05', '09:00', [['Carta', 20]]), pag('2026-10-06', '09:00', [['Contanti', 5], ['Carta', 5]])];
    const g = andamento(p, ['Contanti', 'Carta'], '2026-10-01', '2026-10-07', 'giorno');
    expect(g).toHaveLength(7);
    expect(g[5]).toMatchObject({ etichetta: '6', totale: 10, pezzi: [5, 5] });
    const s = andamento(p, ['Contanti', 'Carta'], '2026-10-01', '2026-10-07', 'settimana');
    expect(s.map((x) => [x.etichetta, x.totale])).toEqual([['1–4', 10], ['5–7', 30]]);
  });
});

describe('metodi negli incassi', () => {
  it('la chiave è l\'id; per i metodi eliminati (id vuoto) il nome, così due eliminati restano distinti', () => {
    expect(chiaveMetodo({ metodoId: 'a1', metodo: 'Carta' })).toBe('a1');
    const x = chiaveMetodo({ metodoId: null, metodo: 'Satispay' }), y = chiaveMetodo({ metodoId: null, metodo: 'Bonifico' });
    expect(x).not.toBe(y);
    expect(x).not.toBe('Satispay');
  });

  it('il grafico segue l\'id anche se il nome nel pagamento è quello di prima della rinomina', () => {
    const p = pag('2026-10-02', '09:00', [['Carta', 10]]);
    p.metodi[0] = { ...p.metodi[0], metodoId: 'carta-id', metodo: 'Carta' };
    const g = andamento([p], ['carta-id', chiaveMetodo({ metodoId: null, metodo: 'Satispay' })], '2026-10-01', '2026-10-03', 'giorno');
    expect(g[1].pezzi).toEqual([10, 0]);
    const e = pag('2026-10-02', '10:00', [['Satispay', 5]]);
    e.metodi[0] = { ...e.metodi[0], metodoId: null };
    expect(andamento([e], ['carta-id', chiaveMetodo({ metodoId: null, metodo: 'Satispay' })], '2026-10-01', '2026-10-03', 'giorno')[1].pezzi).toEqual([0, 5]);
  });
});

describe('chiusura di cassa', () => {
  it('legge gli importi scritti a mano', () => {
    expect(numeroDa('1.234,50')).toBe(1234.5);
    expect(numeroDa('12.5')).toBe(12.5);
    expect(numeroDa(' € 20 ')).toBe(20);
    expect(numeroDa('')).toBeNull();
    expect(numeroDa('dieci')).toBeNull();
  });

  it('conta per tagli senza errori di arrotondamento', () => {
    expect(sommaTagli({ '50': 2, '20': 1, '0.1': 3, '0.2': 1, '0.05': 1 })).toBe(120.55);
    expect(sommaTagli({ '10': -2, '5': 1.7 })).toBe(5);
    expect(sommaTagli({})).toBe(0);
  });

  it('dice se la cassa torna e con il segno', () => {
    expect(esitoDifferenza(0.001).tono).toBe('ok');
    expect(esitoDifferenza(3).tono).toBe('piu');
    expect(esitoDifferenza(-2).testo).toBe('Mancano dei contanti');
    expect(conSegno(-2, euro)).toBe(`−${euro(2)}`);
    expect(conSegno(3, euro)).toBe(`+${euro(3)}`);
    expect(lasciatoProposto(80, { importoFondo: 100 })).toBe(80);
    expect(lasciatoProposto(250, { importoFondo: 100 })).toBe(100);
  });

  it('sceglie la cassa del computer e sa quando serve aprire', () => {
    const stato = (id: string, principale: boolean) => ({ cassa: { id, nome: id, attiva: true, principale, ordine: 0 } }) as StatoCassa;
    const p = { impostazioni: { casse: 'PER_POSTAZIONE', fondo: 'RIPORTATO', importoFondo: 100, chiusura: 'TURNO' }, casse: [], stati: [stato('a', true), stato('b', false)] } as unknown as PaginaCassa;
    expect(statoDaMostrare(p, 'b')?.cassa.id).toBe('b');
    expect(statoDaMostrare(p, 'sparita')?.cassa.id).toBe('a');
    expect(statoDaMostrare({ ...p, impostazioni: { ...p.impostazioni, casse: 'UNICA' } }, 'b')?.cassa.id).toBe('a');
    expect(serveAprire({ chiusura: 'GIORNATA', fondo: 'RIPORTATO' })).toBe(false);
    expect(serveAprire({ chiusura: 'GIORNATA', fondo: 'CONTATO' })).toBe(true);
    expect(serveAprire({ chiusura: 'TURNO', fondo: 'FISSO' })).toBe(true);
  });
});

describe('controlli della chiusura', () => {
  it('sa quando la differenza va oltre la tolleranza', () => {
    expect(oltreTolleranza(-5, 5)).toBe(false);
    expect(oltreTolleranza(-5.01, 5)).toBe(true);
    expect(oltreTolleranza(0.1 + 0.2 - 0.3, 0)).toBe(false);
    expect(oltreTolleranza(0.01, 0)).toBe(true);
  });

  it('dà lo stato di una chiusura', () => {
    const base = { daControllare: false, controllataIl: null, differenza: 0, riscontri: null };
    expect(statoChiusura(base).testo).toBe('Torna');
    expect(statoChiusura({ ...base, differenza: -2 }).testo).toBe('Non torna');
    expect(statoChiusura({ ...base, riscontri: [{ metodo: 'Bancomat', atteso: 40, dichiarato: 35, differenza: -5 }] }).testo).toBe('Non torna');
    expect(statoChiusura({ ...base, riscontri: [{ metodo: 'Bancomat', atteso: 40, dichiarato: null, differenza: 0 }] }).testo).toBe('Torna');
    expect(statoChiusura({ ...base, daControllare: true, differenza: -12 }).tono).toBe('warn');
    expect(statoChiusura({ ...base, daControllare: true, controllataIl: '2030-07-01T10:00:00Z' }).testo).toBe('Controllata');
  });

  it('somma le differenze per persona', () => {
    const r = perPersona([
      { chiusaDa: 'Carla Ferri', differenza: -12.5 },
      { chiusaDa: 'Anna Villa', differenza: 0.5 },
      { chiusaDa: 'Carla Ferri', differenza: 0 },
      { chiusaDa: null, differenza: 0.1 },
    ]);
    expect(r[0]).toEqual({ chi: 'Carla Ferri', chiusure: 2, differenze: -12.5, nonTornano: 1 });
    expect(r.map((x) => x.chi).sort()).toEqual(['Anna Villa', 'Carla Ferri', '—'].sort());
  });
});


describe('riscontro con il POS', () => {
  const m = (nome: string, attivo: boolean, riscontro: boolean) => ({ nome, attivo, riscontro });

  it('si riscontrano i metodi accesi con il riscontro, nell\'ordine dell\'elenco', () => {
    expect(metodiRiscontrati([m('Carta', true, true), m('Contanti', true, false), m('Satispay', true, true), m('Buono', false, true)])).toEqual(['Carta', 'Satispay']);
    expect(metodiRiscontrati([])).toEqual([]);
  });

  it('la riga di sola lettura', () => {
    expect(testoRiscontro(['Carta', 'Satispay'])).toBe('Si riscontrano: Carta, Satispay');
    expect(testoRiscontro([])).toBe('Si riscontrano: Nessun metodo');
  });
});

describe('testoCassaEliminata', () => {
  it('dice quante sessioni restano nello storico', () => {
    expect(testoCassaEliminata('Segreteria 2', 58)).toBe('«Segreteria 2» eliminata: le sue 58 sessioni restano nello storico.');
    expect(testoCassaEliminata('Segreteria 2', 1)).toBe('«Segreteria 2» eliminata: la sua sessione resta nello storico.');
    expect(testoCassaEliminata('Segreteria 2', 0)).toBe('Cassa «Segreteria 2» eliminata.');
  });
});

describe('annullati con i contanti restituiti (ADR 0031)', () => {
  const metodo = { id: 'mu1', metodoId: 'm1', metodo: 'Contanti', importo: 45, daIncassare: false, contanti: true, incassatoIl: null, riferimento: null };
  const pag = (extra: object = {}) => ({ id: 'p1', data: '2026-11-12', importo: 45, paganteId: 'c1', pagante: 'Marta Prova', metodi: [metodo], voci: [], note: null, registratoDa: null,
    registratoIl: '2026-11-12T10:00:00Z', annullatoIl: '2026-11-20T09:00:00Z', motivoAnnullamento: null, ...extra }) as never;
  const uscita = { id: 'u1', data: '2026-11-20', personaId: 'c1', persona: 'Marta Prova', metodoId: 'm1', metodo: 'Contanti', contanti: true, importo: 45,
    descrizione: 'Contanti restituiti · pagamento del 12/11 annullato', registratoDa: null, registratoIl: '2026-11-20T09:00:00Z', pagamentoId: 'p1' };

  it('il pagamento annullato con restituzione resta tra le entrate, dal flag `annullatoDopo`', () => {
    expect(traLeEntrate(pag())).toBe(false);
    expect(traLeEntrate(pag({ annullatoDopo: true }))).toBe(true);
    expect(annullatoDopo(pag({ annullatoIl: null, annullatoDopo: true }))).toBe(false);
  });
  it('i contanti del registro seguono la stessa regola: entrata e uscita si compensano', () => {
    const righe = registro({ pagamenti: [pag({ annullatoDopo: true })], uscite: [uscita] });
    expect(righe.map((r) => r.contanti)).toEqual([45, 0]);
    expect(righe[0]).toMatchObject({ annullato: false, annullatoDopo: true });
    expect(contanti({ pagamenti: [pag({ annullatoDopo: true })], uscite: [uscita] })).toEqual({ entrati: 45, usciti: 45 });
  });
  it('il CSV dei pagamenti ha le uscite con importo negativo: pagamento e restituzione danno zero', () => {
    const righe = righeCsvPagamenti({ pagamenti: [pag({ annullatoDopo: true })], uscite: [uscita] });
    expect(righe.map((r) => r[1])).toEqual(['Importo', '45,00', '-45,00']);
    expect(righe[1][6]).toBe('annullato dopo la chiusura');
    expect(righe[2][4]).toBe('Contanti restituiti · pagamento del 12/11 annullato');
  });
  it('senza restituzione l\'annullato esce dalle entrate come prima', () => {
    expect(contanti({ pagamenti: [pag()], uscite: [] })).toEqual({ entrati: 0, usciti: 0 });
  });
  it('l\'uscita di restituzione si legge con il giorno del pagamento', () => {
    expect(testoUscita(uscita)).toBe('Contanti restituiti · pagamento del 12/11 annullato');
    expect(testoUscita({ descrizione: 'x', pagamentoId: 'p1' }, { data: '2026-11-12' })).toBe('Contanti restituiti · pagamento del 12/11 annullato');
    expect(testoUscita({ descrizione: 'x', pagamentoId: 'p1' })).toBe('Contanti restituiti · pagamento annullato');
    expect(testoUscita({ descrizione: 'Cauzione', pagamentoId: null })).toBe('Cauzione');
  });
  it('«Annullamenti» è tra le viste solo con il permesso', () => {
    expect(visteIncassiPer(true).map((v) => v.id)).toContain('annullamenti');
    expect(visteIncassiPer(false).map((v) => v.id)).toEqual(['cassa', 'periodo', 'registro', 'chiusure']);
  });
});

describe('moduli della cassa nel foglio e «fatto»', () => {
  // 17:37 UTC = 18:37 a Roma (novembre, ora solare)
  const chiusa = '2026-11-12T17:37:00Z';

  it('il titolo della riapertura è la domanda intera con giorno e ora', () => {
    expect(titoloRiapertura(chiusa)).toBe('Riaprire la chiusura del 12/11 delle 18:37?');
  });

  it('il «fatto» della riapertura dice quale chiusura', () => {
    expect(fattoRiapertura(chiusa)).toBe('Chiusura del 12/11 delle 18:37 riaperta: la cassa è di nuovo aperta.');
  });

  it('la conseguenza è una riga corta e il resto sta nel fumetto', () => {
    expect(CONSEGUENZA_RIAPERTURA.testo.length).toBeLessThan(60);
    expect(CONSEGUENZA_RIAPERTURA.dettaglio.length).toBeGreaterThan(CONSEGUENZA_RIAPERTURA.testo.length);
    expect(MAX_MOTIVO_RIAPERTURA).toBe(300);
  });

  it('i «fatto» di movimento, versamento e incasso', () => {
    expect(fattoMovimento('Versamento', 50, euro)).toBe(`Versamento di ${euro(50)}: registrato.`);
    expect(fattoVersamento(350, '2026-11-12', euro)).toBe(`Versati in banca ${euro(350)}, il 12/11/2026.`);
    expect(fattoIncasso({ metodo: 'Bonifico', importo: 120, pagante: 'Luca Prova' }, euro)).toBe(`Bonifico di ${euro(120)} da Luca Prova segnato incassato.`);
    expect(fattoIncasso({ metodo: 'Bonifico', importo: 120, pagante: null }, euro)).toBe(`Bonifico di ${euro(120)} segnato incassato.`);
  });

  it('da incassare: ambra dal terzo giorno, mai un secondo livello; il testo dice da quanto', () => {
    expect(giorniInAttesa('2026-11-30', '2026-11-30')).toBe(0);
    expect(giorniInAttesa('2026-11-30', '2026-11-20')).toBe(10);
    expect([0, 1, 2].map(attesaLunga)).toEqual([false, false, false]);
    expect([3, 7, 30].map(attesaLunga)).toEqual([true, true, true]);
    expect([0, 1, 5].map(testoAttesa)).toEqual(['registrato oggi', 'in attesa da ieri', 'in attesa da 5 giorni']);
  });

  it('un\'uscita ha solo il «−» davanti', () => {
    expect(importoUscita(5, euro)).toBe(`−${euro(5)}`);
  });
});

describe('CSV delle chiusure e colonne ordinabili (ADR 0034)', () => {
  const chiusura = (extra: object = {}) => ({
    id: 's1', cassa: 'Cassa 1', cassaId: 'c1', chiusaIl: '2026-11-12T19:30:00+01:00', chiusaDa: 'Sara "Prova"', fondo: 100,
    conti: { entrati: 250.5, usciti: 20, versamenti: 50, spese: 10 }, attesi: 270.5, primoConteggio: null, contati: 270, differenza: -0.5, lasciato: 100, perCassaforte: null, versato: 170,
    daControllare: false, controllataIl: null, controllataDa: null, note: null, riscontri: [], ...extra }) as never;

  it('righeCsvChiusure: intestazione, poi una chiusura per riga con le cifre alla virgola', () => {
    const righe = righeCsvChiusure([chiusura()]);
    expect(righe).toHaveLength(2);
    expect(righe[0]).toHaveLength(16);
    expect(righe[0].slice(0, 3)).toEqual(['Chiusa il', 'Cassa', 'Chiusa da']);
    expect(righe[1].slice(1, 9)).toEqual(['Cassa 1', 'Sara "Prova"', '100,00', '250,50', '20,00', '60,00', '270,50', '270,00']);
    expect(righe[1][10]).toBe('-0,50');
    expect(righe[1][12]).toBe('170,00'); // senza «perCassaforte» vale il versato
    expect(righeCsvChiusure([])).toHaveLength(1);
  });

  const pagamento = (id: string, extra: object = {}) => ({ id, data: '2026-11-12', importo: 10, paganteId: 'c1', pagante: 'Anna Prova', metodi: [{ metodo: 'Contanti' }], voci: [],
    note: null, registratoDa: null, registratoIl: '2026-11-12T10:00:00Z', annullatoIl: null, motivoAnnullamento: null, ...extra }) as never as import('./api').PagamentoRegistrato;
  const colonna = (id: string) => COLONNE_PAGAMENTI.find((c) => c.id === id)!;

  it('i pagamenti: la data ordina anche per ora, l\'importo come numero, il metodo come testo', () => {
    const a = pagamento('a', { importo: 100, registratoIl: '2026-11-12T09:00:00Z', metodi: [{ metodo: 'POS' }] });
    const b = pagamento('b', { importo: 25, registratoIl: '2026-11-12T11:00:00Z', metodi: [{ metodo: 'Bonifico' }] });
    const c = pagamento('c', { importo: 9, data: '2026-11-10', pagante: 'Bruno Prova', metodi: [{ metodo: 'Contanti' }, { metodo: 'POS' }] });
    expect([a, b, c].sort(colonna('data').confronta).map((p) => p.id)).toEqual(['c', 'a', 'b']);
    expect([a, b, c].sort(colonna('importo').confronta).map((p) => p.id)).toEqual(['c', 'b', 'a']);
    expect([a, b, c].sort(colonna('metodo').confronta).map((p) => p.id)).toEqual(['b', 'c', 'a']);
    expect([a, b, c].sort(colonna('chi').confronta).map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(colonna('data').versoIniziale).toBe('giu');
  });

  it('perPagamento: il nome di chi riceve c\'è solo se non è chi paga', () => {
    const p = pagamento('a', { voci: [{ persona: 'Anna Prova', descrizione: 'Carnet 10' }, { persona: 'Luca Prova', descrizione: 'Abbonamento' }] });
    expect(perPagamento(p)).toBe('Carnet 10 · Luca Prova · Abbonamento');
    expect(colonna('per').confronta(p, pagamento('b'))).toBeGreaterThan(0);
  });

  it('chi ha chiuso: persone, chiusure (parte da chi ne ha di più) e differenze', () => {
    const x = (chi: string, chiusure: number, differenze: number) => ({ chi, chiusure, differenze, nonTornano: 0 });
    const gente = [x('Bruno', 2, -1), x('Anna', 5, 0.5), x('Carla', 2, 3)];
    const col = (id: string) => COLONNE_CHI_HA_CHIUSO.find((c) => c.id === id)!;
    expect([...gente].sort(col('persona').confronta).map((g) => g.chi)).toEqual(['Anna', 'Bruno', 'Carla']);
    expect([...gente].sort(col('differenze').confronta).map((g) => g.chi)).toEqual(['Bruno', 'Anna', 'Carla']);
    expect(col('chiusure').versoIniziale).toBe('giu');
  });
});
