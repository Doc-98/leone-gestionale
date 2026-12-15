import { describe, expect, it } from 'vitest';
import type { EventoAttesa, PaginaAttesa, TurnoPosti, VoceAttesa } from './api';
import {
  azionePersona, descriviEvento, eta, erroreAvviso, erroreAVoce, esitoAVoce, esitoAvviso, esitoConferme, inTurni, nelFiltro, nonHannoRisposto, personeSelezionate, titoloAvviso, notaVoce, ordinaPersone, personeInAttesa, postiDaAssegnare, postoLibero, quandoBreve, riepilogo,
  rigaDaCampagna, statoPersona, statoVoce, testoAvviso, testoPoi, COLONNE_PERSONE_ATTESA, VECCHIO_ORDINE_ATTESA,
} from './attesa';
import { creaOrdine } from './ordine.svelte';

const OGGI = '2026-10-28'; // mercoledì
let n = 0;
const voce = (nome: string, o: Partial<VoceAttesa> = {}): VoceAttesa => ({
  id: `v${++n}`, personaId: `p-${nome}`, nome, cognome: 'Rossi', dataNascita: null, eta: 8, aggiuntaIl: '2026-10-01T09:00:00Z', note: null,
  avvisataIl: null, avvisoAVoce: false, rispostaEntro: null, senzaRispostaIl: null, confermaChiestaIl: null, confermataIl: null, posizione: 1,
  contatti: ['famiglia@example.org'], passaggio: false, ...o,
});
const turno = (corso: string, attesa: VoceAttesa[], o: Partial<TurnoPosti> = {}): TurnoPosti => ({
  lezioneId: `l-${corso}`, corsoId: `c-${corso}`, corso, tipo: 'SCUOLA_NUOTO', colore: null, etaDa: 6, etaA: 9, giornoSettimana: 1, inizio: '17:00:00',
  fine: '17:45:00', posti: 8, occupati: 8, liberi: 0, liberoDal: null, inAttesa: attesa.length,
  attesa: attesa.map((v, i) => ({ ...v, posizione: i + 1 })), ...o,
});
const pagina = (turni: TurnoPosti[]): PaginaAttesa => ({ oggi: OGGI, societa: 'Leone XIII Sport', giorniRisposta: 3, turni, storico: [] });

describe('stato di una voce', () => {
  it('nuovo, avvisata entro il termine, scaduto dopo, saltata se il posto è passato al prossimo', () => {
    expect(statoVoce(voce('A'), OGGI)).toBe('nuovo');
    expect(statoVoce(voce('A', { avvisataIl: '2026-10-27T10:00:00Z', rispostaEntro: '2026-10-30' }), OGGI)).toBe('avvisata');
    expect(statoVoce(voce('A', { avvisataIl: '2026-10-27T10:00:00Z', rispostaEntro: OGGI }), OGGI)).toBe('avvisata');
    expect(statoVoce(voce('A', { avvisataIl: '2026-10-22T10:00:00Z', rispostaEntro: '2026-10-25' }), OGGI)).toBe('scaduto');
    expect(statoVoce(voce('A', { avvisataIl: '2026-10-22T10:00:00Z', senzaRispostaIl: '2026-10-26T10:00:00Z' }), OGGI)).toBe('saltata');
  });

  it('la nota dice come e quando è stato avvisato', () => {
    expect(notaVoce(voce('A', { avvisataIl: '2026-10-27T10:00:00Z', rispostaEntro: '2026-10-30' }), OGGI).testo)
      .toBe('Avviso per email ieri, risposta entro ven 30/10');
    const scaduta = notaVoce(voce('A', { avvisataIl: '2026-10-22T10:00:00Z', avvisoAVoce: true, rispostaEntro: '2026-10-25' }), OGGI);
    expect(scaduta.tono).toBe('warn');
    expect(scaduta.testo).toContain('a voce gio 22/10');
    expect(notaVoce(voce('A', { contatti: [] }), OGGI).testo).toContain('va chiamato');
  });

  it('date vicine a parole', () => {
    expect(quandoBreve(OGGI, OGGI)).toBe('oggi');
    expect(quandoBreve('2026-10-29', OGGI)).toBe('domani');
    expect(quandoBreve('2026-11-02', OGGI)).toBe('lun 2/11');
  });
});

describe('posti da assegnare', () => {
  const saltata = voce('Giorgia', { avvisataIl: '2026-10-20T10:00:00Z', senzaRispostaIl: '2026-10-25T10:00:00Z' });
  const leo = voce('Leonardo');
  const emma = voce('Emma', { contatti: [] });
  const libero = turno('Squalo', [saltata, leo, emma], { occupati: 7, liberi: 1, liberoDal: OGGI });
  const dal = turno('Delfino', [voce('Chiara')], { liberoDal: '2026-11-02' });
  const pieno = turno('Pesciolini', [voce('Bianca'), voce('Tommaso')]);
  const p = pagina([pieno, dal, libero]);

  it('solo i turni con un posto, prima quelli liberi da oggi; tocca al primo non saltato', () => {
    const posti = postiDaAssegnare(p);
    expect(posti.map((x) => x.turno.corso)).toEqual(['Squalo', 'Delfino']);
    expect(posti[0].tocca?.nome).toBe('Leonardo');
    expect(posti[0].poi.map((v) => v.nome)).toEqual(['Emma']);
    expect(posti[0].saltati.map((v) => v.nome)).toEqual(['Giorgia']);
    expect(postoLibero(dal, OGGI).testo).toBe('Un posto dal lun 2/11');
    expect(postoLibero(turno('X', [], { liberi: 2, liberoDal: OGGI }), OGGI).testo).toBe('2 posti liberi');
  });

  it('il riepilogo conta posti, persone, avvisi e attesa', () => {
    const r = riepilogo(p);
    expect(r).toMatchObject({ posti: 2, turniConPosto: 2, persone: 6, turniPieni: 1, avvisi: 0, attesaMedia: 27, attesaMassima: 27 });
    const conAvviso = riepilogo(pagina([turno('Squalo', [voce('A', { avvisataIl: '2026-10-20T10:00:00Z', rispostaEntro: '2026-10-23' })], { liberoDal: OGGI, liberi: 1 })]));
    expect(conAvviso).toMatchObject({ avvisi: 1, scaduti: 1 });
  });

  it('chi viene dopo, in breve', () => {
    expect(testoPoi([])).toBe('Nessun altro in lista');
    expect(testoPoi([voce('A'), voce('B'), voce('C'), voce('D')])).toBe('Poi: A Rossi, B Rossi e altri 2');
    // con tre persone resta una sola da nominare: «e un altro», mai «e altri 1»
    expect(testoPoi([voce('A'), voce('B'), voce('C')])).toBe('Poi: A Rossi, B Rossi e un altro');
    expect(testoPoi([voce('A'), voce('B')])).toBe('Poi: A Rossi, B Rossi');
  });

  it('il testo dell\'avviso dice il turno, da quando e entro quando rispondere', () => {
    const t = testoAvviso(dal.attesa[0], dal, p);
    expect(t.oggetto).toBe('Un posto per Chiara nel corso Delfino');
    expect(t.testo).toContain('lunedì 17:00 dal 02/11/2026');
    expect(t.testo).toContain('entro sab 31/10');
    expect(t.testo).toContain('Leone XIII Sport');
  });
});

describe('persone in attesa', () => {
  const matteo1 = voce('Matteo', { personaId: 'matteo', aggiuntaIl: '2026-09-15T09:00:00Z' });
  const matteo2 = voce('Matteo', { personaId: 'matteo', aggiuntaIl: '2026-09-20T09:00:00Z' });
  const anna = voce('Anna', { personaId: 'anna', cognome: 'Bianchi', aggiuntaIl: '2026-10-21T09:00:00Z' });
  const zoe = voce('Zoe', { personaId: 'zoe', cognome: 'Alberti', aggiuntaIl: '2026-10-10T09:00:00Z' });
  const p = pagina([
    turno('Delfino Verde', [matteo1, anna], { liberoDal: OGGI, liberi: 1 }),
    turno('Delfino Giallo', [zoe, matteo2]),
    turno('AquaFitness', [voce('Franco', { personaId: 'franco', cognome: 'Neri', aggiuntaIl: '2026-08-01T09:00:00Z' })], { tipo: 'ACQUAGYM' }),
  ]);

  it('una riga per persona, con tutti i turni e da quanto aspetta (il più vecchio)', () => {
    const persone = personeInAttesa(p);
    expect(persone).toHaveLength(4);
    const m = persone.find((x) => x.personaId === 'matteo')!;
    expect(m.turni.map((t) => [t.turno.corso, t.voce.posizione, t.di, t.tocca])).toEqual([['Delfino Verde', 1, 2, true], ['Delfino Giallo', 2, 2, false]]);
    expect(m.giorni).toBe(43);
    expect(statoPersona(m, OGGI)).toEqual({ testo: 'c\'è un posto: da avvisare', tono: 'cloro' });
    expect(azionePersona(m, OGGI)).toEqual({ tipo: 'avvisa', testo: 'Avvisa' });
    expect(azionePersona(persone.find((x) => x.personaId === 'anna')!, OGGI)).toBeNull();
  });

  it('si ordina per nome, per corso (categoria e nome) o per attesa', () => {
    const persone = personeInAttesa(p);
    expect(ordinaPersone(persone, 'nome').map((x) => x.nome)).toEqual(['Zoe', 'Anna', 'Franco', 'Matteo']);
    expect(ordinaPersone(persone, 'attesa').map((x) => x.nome)).toEqual(['Franco', 'Matteo', 'Zoe', 'Anna']);
    expect(ordinaPersone(persone, 'corso').map((x) => x.nome)).toEqual(['Zoe', 'Matteo', 'Anna', 'Franco']);
  });

  it('le colonne dell\'ordine comune (ADR 0034) danno gli stessi ordini di prima, partendo dall\'elenco per attesa', () => {
    const base = ordinaPersone(personeInAttesa(p), 'attesa');
    const o = creaOrdine('attesa-prova', COLONNE_PERSONE_ATTESA, { colonna: 'da-quanto' });
    expect([o.colonna, o.verso]).toEqual(['da-quanto', 'giu']); // chi aspetta di più per primo
    expect(o.ordina(base).map((x) => x.nome)).toEqual(['Franco', 'Matteo', 'Zoe', 'Anna']);
    o.tocca('da-quanto');
    expect(o.versoInParole('da-quanto', o.verso)).toBe('dal più breve');
    expect(o.ordina(base).map((x) => x.nome)).toEqual(['Anna', 'Zoe', 'Matteo', 'Franco']);
    o.imposta('persona', 'su');
    expect(o.ordina(base).map((x) => x.nome)).toEqual(['Zoe', 'Anna', 'Franco', 'Matteo']);
    o.imposta('corso', 'su');
    expect(o.ordina(base).map((x) => x.nome)).toEqual(['Zoe', 'Matteo', 'Anna', 'Franco']);
  });

  it('la vecchia preferenza «attesa.ordine» si traduce nella colonna e nel verso di adesso', () => {
    expect(VECCHIO_ORDINE_ATTESA.chiave).toBe('attesa.ordine');
    expect(VECCHIO_ORDINE_ATTESA.traduci('nome')).toEqual({ colonna: 'persona', verso: 'su' });
    expect(VECCHIO_ORDINE_ATTESA.traduci('corso')).toEqual({ colonna: 'corso', verso: 'su' });
    expect(VECCHIO_ORDINE_ATTESA.traduci('attesa')).toEqual({ colonna: 'da-quanto', verso: 'giu' });
    expect(VECCHIO_ORDINE_ATTESA.traduci('altro')).toBeNull();
  });

  it('filtri: con un posto, avvisati, da più di 30 giorni', () => {
    const persone = personeInAttesa(p);
    expect(persone.filter((x) => nelFiltro(x, 'posto', OGGI)).map((x) => x.nome)).toEqual(['Matteo']);
    expect(persone.filter((x) => nelFiltro(x, 'lunga', OGGI)).map((x) => x.nome).sort()).toEqual(['Franco', 'Matteo']);
    expect(persone.filter((x) => nelFiltro(x, 'avvisati', OGGI))).toHaveLength(0);
  });
});

it('lo storico a parole', () => {
  const e: EventoAttesa = { quando: '2026-10-27T16:00:00Z', tipo: 'AVVISATA', personaId: 'x', nome: 'Sara', cognome: 'Neri', corso: 'Delfino Giallo',
    giornoSettimana: 2, inizio: '17:00:00', da: 'Carla Bianchi' };
  expect(descriviEvento(e, OGGI)).toEqual({ chi: 'Sara Neri', cosa: 'avviso per email · Delfino Giallo mar 17:00', quando: 'ieri · Carla Bianchi' });
  expect(descriviEvento({ ...e, tipo: 'CONFERMATA', da: null }, OGGI).cosa).toBe('conferma che aspetta');
});

describe('plurali e frasi dopo un\'azione', () => {
  it('i numeri col loro nome, al singolare e al plurale', () => {
    expect(postoLibero(turno('X', [], { liberi: 1, liberoDal: OGGI }), OGGI).testo).toBe('1 posto libero');
    expect(eta(1)).toBe('1 anno');
    expect(eta(8)).toBe('8 anni');
    expect(eta(null)).toBe('');
    expect(inTurni(1)).toBe('in 1 turno');
    expect(inTurni(3)).toBe('in 3 turni');
    expect(nonHannoRisposto(1)).toBe('1 non ha risposto');
    expect(nonHannoRisposto(2)).toBe('2 non hanno risposto');
    expect(personeSelezionate(1)).toBe('1 persona selezionata');
    expect(personeSelezionate(4)).toBe('4 persone selezionate');
  });

  const ctx = (o: Partial<{ contatti: string[]; avvisata: boolean }> = {}) => ({ chi: 'Anna Rossi', contatti: ['a@esempio.test'], giorniRisposta: 3, avvisata: false, ...o });

  it('l\'esito dell\'avviso: partito = «fatto»; posta non configurata = registrato, ambra su due righe; il resto è un errore del foglio', () => {
    expect(esitoAvviso({ stato: 'INVIATA', errore: null }, ctx({ contatti: ['a@esempio.test', 'b@esempio.test'] }))).toEqual({ tipo: 'ok', testo: 'Avviso inviato a a@esempio.test, b@esempio.test.' });
    // NON_INVIATA è già registrata: il conto è partito, la seconda riga lo dice e non chiede di segnare «a voce»
    const registrato = esitoAvviso({ stato: 'NON_INVIATA', errore: null }, ctx());
    expect(registrato.tipo).toBe('avviso');
    expect(registrato.testo.split('\n')).toEqual(['Avviso registrato, non partito: il server di posta non è configurato.', 'Telefona alla famiglia: ha 3 giorni per rispondere da oggi.']);
    expect(esitoAvviso({ stato: 'NON_INVIATA', errore: null }, ctx({ avvisata: true })).testo).not.toContain('Avvisato a voce');
    expect(esitoAvviso({ stato: 'NON_INVIATA', errore: null }, { ...ctx(), giorniRisposta: 1 }).testo).toContain('ha 1 giorno per rispondere');
    // senza email e invio fallito non sono registrati: errore nel foglio, su due righe
    for (const [stato, errore, contiene] of [['SENZA_EMAIL', null, 'Anna Rossi non ha un\'email'], ['ERRORE', 'casella piena', 'casella piena']] as const) {
      const e = esitoAvviso({ stato, errore }, ctx({ contatti: [] }));
      expect(e.tipo).toBe('err');
      const righe = e.testo.split('\n');
      expect(righe).toHaveLength(2);
      expect(righe[0]).toMatch(/^Avviso non partito:/);
      expect(righe[0]).toContain(contiene);
      expect(righe[1]).toMatch(/^Puoi telefonare: poi segna «Avvisato a voce»/);
    }
    // chi risulta già avvisata non ha bisogno di «Avvisato a voce»
    expect(esitoAvviso({ stato: 'ERRORE', errore: null }, ctx({ avvisata: true })).testo).not.toContain('segna');
    expect(esitoAVoce('Anna Rossi', 1)).toBe('Anna Rossi: avviso a voce segnato, ha 1 giorno per rispondere.');
    expect(esitoAVoce('Anna Rossi', 3)).toContain('ha 3 giorni');
    expect(erroreAVoce('server spento.').split('\n')).toEqual(['Avviso a voce non segnato: server spento.', 'Puoi riprovare tra poco.']);
  });

  it('il titolo del foglio: «ad» davanti a una vocale', () => {
    expect(titoloAvviso('Anna Prova')).toBe('Avviso ad Anna Prova');
    expect(titoloAvviso('Elena Neri')).toBe('Avviso a Elena Neri');
    expect(titoloAvviso('Bruno Prova')).toBe('Avviso a Bruno Prova');
  });

  it('l\'esito delle domande: «fatto» se partite tutte; ambra su due righe se qualcuna no o nessuna', () => {
    expect(esitoConferme({ inviate: 1, nonInviate: 0, daChiamare: [] })).toEqual({ tipo: 'ok', testo: '1 email partita.' });
    expect(esitoConferme({ inviate: 3, daChiamare: [] })).toEqual({ tipo: 'ok', testo: '3 email partite.' });
    const parziale = esitoConferme({ inviate: 3, nonInviate: 1, daChiamare: ['Anna Rossi'] });
    expect(parziale.tipo).toBe('avviso');
    expect(parziale.testo.split('\n')).toEqual(['3 email partite, ma non per 1 persona: senza email o invio non riuscito.', 'Da chiamare: Anna Rossi.']);
    const nessuna = esitoConferme({ inviate: 0, nonInviate: 2, daChiamare: ['Anna Rossi', 'Bruno Rossi'] });
    expect(nessuna.tipo).toBe('avviso');
    expect(nessuna.testo.split('\n')).toEqual(['Email non partite per 2 persone: senza email o invio non riuscito.', 'Da chiamare: Anna Rossi, Bruno Rossi.']);
    // `nonInviate` conta anche senza i nomi
    expect(esitoConferme({ inviate: 2, nonInviate: 1, daChiamare: [] }).tipo).toBe('avviso');
  });

  it('l\'errore di un invio ha due righe con l\'attacco: si legge cosa è andato storto e cosa si può fare', () => {
    const righe = erroreAvviso('server di posta spento.').split('\n');
    expect(righe).toHaveLength(2);
    expect(righe[0]).toBe('Avviso non partito: server di posta spento.');
    expect(righe[1]).toMatch(/^Puoi riprovare:/);
  });
});

describe('voci che vengono da una campagna (fase 4)', () => {
  it('«Campagna · codice · fino al gg/mm»; senza «fino al» solo il codice; una voce normale non ha riga', () => {
    expect(rigaDaCampagna(voce('Alice', { daCampagna: true, codiceDomanda: 'ISC27-H6DX5J', finoAl: '2027-09-30' }))).toBe('Campagna · ISC27-H6DX5J · fino al 30/09');
    expect(rigaDaCampagna(voce('Alice', { daCampagna: true, codiceDomanda: 'ISC27-H6DX5J', finoAl: null }))).toBe('Campagna · ISC27-H6DX5J');
    expect(rigaDaCampagna(voce('Alice'))).toBeNull();
  });
  it('lo storico dice «uscita alla data»', () => {
    const e: EventoAttesa = { tipo: 'USCITA', personaId: 'p1', nome: 'Alice', cognome: 'Saggio', corso: 'Delfino Verde', giornoSettimana: 2, inizio: '17:00', quando: '2026-10-27T09:00:00Z', da: null };
    expect(descriviEvento(e, OGGI).cosa).toContain('uscita alla data');
  });
});
