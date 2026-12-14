import { describe, expect, it } from 'vitest';
import type {
  AnteprimaChiusura,
  AnteprimaRinuncia,
  Campagna,
  EsitoScorrimento,
  PersonaScorrimento,
  RichiestaCampagna,
  RigaCodaScorrimento,
  TurnoScorrimento,
  VoceAttesa,
} from './api';
import { rigaDaCampagna } from './attesa';
import {
  avanzamentoTurni,
  avvisiDelTurno,
  corpoAnteprima,
  corpoProposta,
  corpoRinuncia,
  dividiPoi,
  effettoChiusura,
  etichettaScelta,
  finoAlProposto,
  importoCorretto,
  importoFinale,
  indirizzoScorrimento,
  leggiIndirizzoScorrimento,
  manca,
  mancaRinuncia,
  offerteFineCampagna,
  ordinaTurni,
  puoChiudere,
  rigaPersona,
  rigaPoi,
  testoAltre,
  testoAspettano,
  testoAvevaScelto,
  testoContatore,
  testoEffettoChiusura,
  testoEsitoAttesa,
  testoEsitoChiusura,
  testoEsitoProposta,
  testoEsitoRinuncia,
  testoProposto,
  testoSceltePiene,
  turniDopoProponi,
  turniPerAttesa,
  attesaValida,
  type DatiBozza,
  type DatiRinuncia,
} from './scorrimentoCampagna';

/**
 * Test in scatola nera della logica pura del frontend per Campagne fase 4.
 * Scritti esclusivamente dalla sezione «Logica pura del frontend (per i test in scatola nera)»
 * di `docs/brief/campagne-fase-4.md` e dai tipi di `src/lib/api.ts`, senza leggere l'implementazione.
 */

const NBSP = '\u00A0';

function turno(o: Partial<TurnoScorrimento> = {}): TurnoScorrimento {
  return {
    lezioneId: 't1',
    giornoSettimana: 3,
    inizio: '17:00',
    fine: '17:45',
    posti: 10,
    liberi: 2,
    preferenza: null,
    scelto: false,
    stessoOrarioFratello: false,
    avvisi: [],
    ...o,
  };
}

function persona(o: Partial<PersonaScorrimento> = {}): PersonaScorrimento {
  return {
    richiestaId: 'r1',
    personaId: 'p1',
    nome: 'Nina',
    cognome: 'Prova',
    eta: 7,
    codice: 'PIS27-K7QH4M',
    posizione: 15,
    categoria: null,
    corsoId: 'c1',
    corso: 'Delfino Verde',
    colore: '#2a9d8f',
    volte: 1,
    qualsiasiTurno: false,
    saltata: false,
    saltataIl: null,
    turni: [],
    sceltePiene: [],
    destinatari: [{ personaId: 'tut1', nome: 'Chiara Prova', relazione: 'MADRE', email: 'chiara@example.org' }],
    conEmail: true,
    durataGiorni: 2,
    scadenzaDiBase: '2027-07-07',
    gruppo: null,
    ...o,
  };
}

function rigaCoda(o: Partial<RigaCodaScorrimento> = {}): RigaCodaScorrimento {
  return {
    richiestaId: 'r2',
    personaId: 'p2',
    nome: 'Davide',
    cognome: 'Esempio',
    posizione: 16,
    corsoId: 'c1',
    corso: 'Delfino Verde',
    colore: null,
    primaSceltaConPosto: { lezioneId: 't1', giornoSettimana: 1, inizio: '17:45', fine: '18:30' },
    sceltePiene: false,
    saltata: false,
    saltataIl: null,
    ...o,
  };
}

function bozza(o: Partial<DatiBozza> = {}): DatiBozza {
  return {
    turni: ['t1'],
    volte: 1,
    serveMotivo: false,
    motivo: '',
    scadeIl: '2027-07-07',
    oggi: '2027-07-05',
    modo: 'EMAIL',
    conEmail: true,
    testoModificato: false,
    oggetto: '',
    testo: '',
    canale: 'TELEFONO',
    giorno: '2027-07-05',
    nota: '',
    ...o,
  } as DatiBozza;
}

function anteprimaRinuncia(o: Partial<AnteprimaRinuncia> = {}): AnteprimaRinuncia {
  return {
    abbonamentoId: 'abb1',
    pagato: 150,
    percentuale: 40,
    scaglioneFinoAl: '2027-12-31',
    proposto: 60,
    modo: 'BORSELLINO',
    regolaAccesa: true,
    iscrizioneIniziata: false,
    ultimoGiorno: '2027-08-31',
    puoCorreggere: true,
    ...o,
  };
}

function datiRinuncia(o: Partial<DatiRinuncia> = {}): DatiRinuncia {
  return {
    canale: 'SPORTELLO',
    giorno: '2027-07-05',
    oggi: '2027-07-05',
    nota: '',
    importo: '',
    motivoImporto: '',
    modo: '',
    anteprima: anteprimaRinuncia(),
    ...o,
  };
}

function anteprimaChiusura(o: Partial<AnteprimaChiusura> = {}): AnteprimaChiusura {
  return {
    proposteAperte: [],
    bozze: 0,
    rimaste: { nuoveInGraduatoria: 10, nuoveScadute: 2, riconferme: 3 },
    finoAlDiBase: '2027-06-30',
    ...o,
  };
}

function voceAttesa(o: Partial<VoceAttesa> = {}): VoceAttesa {
  return {
    id: 'v1',
    personaId: 'p1',
    nome: 'Nina',
    cognome: 'Prova',
    dataNascita: '2019-05-01',
    eta: 7,
    aggiuntaIl: '2027-05-01T10:00:00Z',
    note: null,
    avvisataIl: null,
    avvisoAVoce: false,
    rispostaEntro: null,
    senzaRispostaIl: null,
    confermaChiestaIl: null,
    confermataIl: null,
    posizione: 1,
    contatti: [],
    passaggio: false,
    daCampagna: false,
    richiestaId: null,
    codiceDomanda: null,
    finoAl: null,
    ...o,
  };
}

function campagna(o: Partial<Campagna> = {}): Campagna {
  return {
    id: 'camp1',
    nome: 'Estate 2027',
    impiantoId: 'imp1',
    stagioneId: 'stg1',
    stagioneNome: '2027/28',
    periodoId: null,
    periodoNome: null,
    dal: '2027-09-01',
    al: '2028-06-30',
    stato: 'APERTA',
    apertaIl: '2027-05-01T10:00:00Z',
    chiusaIl: null,
    dataRiferimento: '2027-05-01',
    durataRiconferma: 7,
    durataNuova: 3,
    durataScorrimento: 2,
    scadenzaAutomatica: true,
    rifiutoTurno: 'RESTA',
    fratelliStessoTurno: true,
    prefisso: 'PIS27',
    raccoltaDal: null,
    chiusuraPrecedenze: null,
    precedenzeFotografateIl: null,
    criteriBloccati: false,
    criteri: [],
    corsi: [],
    contatori: {} as Campagna['contatori'],
    contatoriNuove: {} as Campagna['contatoriNuove'],
    prossimaScadenza: null,
    quantiAllaProssimaScadenza: 0,
    azioni: {
      modifica: true,
      elimina: false,
      apri: false,
      prepara: true,
      invia: true,
      nuovaRichiesta: true,
      criteri: true,
      assegna: true,
      scorrimento: true,
      chiudi: true,
    },
    ...o,
  };
}

// ── Indirizzo ─────────────────────────────────────────────────────────────────────────────────────────────────

describe('Indirizzo dello scorrimento', () => {
  it('legge indirizzo senza parametri, con uno o entrambi i parametri e ignora indirizzi diversi', () => {
    expect(leggiIndirizzoScorrimento('#/campagne/c1/scorrimento')).toEqual({ id: 'c1', corso: null, richiesta: null });
    expect(leggiIndirizzoScorrimento('#/campagne/c1/scorrimento?corso=k1&richiesta=r1')).toEqual({
      id: 'c1',
      corso: 'k1',
      richiesta: 'r1',
    });
    expect(leggiIndirizzoScorrimento('#/campagne/c1/scorrimento?richiesta=r1&corso=k1')).toEqual({
      id: 'c1',
      corso: 'k1',
      richiesta: 'r1',
    });
    expect(leggiIndirizzoScorrimento('#/campagne/c1/scorrimento?corso=k1')).toEqual({
      id: 'c1',
      corso: 'k1',
      richiesta: null,
    });
    expect(leggiIndirizzoScorrimento('#/campagne/c1/scorrimento?richiesta=r1')).toEqual({
      id: 'c1',
      corso: null,
      richiesta: 'r1',
    });

    expect(leggiIndirizzoScorrimento('')).toBeNull();
    expect(leggiIndirizzoScorrimento('#/')).toBeNull();
    expect(leggiIndirizzoScorrimento('#/campagne/c1')).toBeNull();
    expect(leggiIndirizzoScorrimento('#/campagne/c1/assegnazione')).toBeNull();
    expect(leggiIndirizzoScorrimento('#/campagne/c1/graduatoria?corso=k1')).toBeNull();
  });

  it('costruisce indirizzo con soli parametri presenti nell ordine corso poi richiesta', () => {
    expect(indirizzoScorrimento('c1')).toBe('#/campagne/c1/scorrimento');
    expect(indirizzoScorrimento('c1', {})).toBe('#/campagne/c1/scorrimento');
    expect(indirizzoScorrimento('c1', { corso: null, richiesta: null })).toBe('#/campagne/c1/scorrimento');
    expect(indirizzoScorrimento('c1', { corso: 'k1' })).toBe('#/campagne/c1/scorrimento?corso=k1');
    expect(indirizzoScorrimento('c1', { richiesta: 'r1' })).toBe('#/campagne/c1/scorrimento?richiesta=r1');
    expect(indirizzoScorrimento('c1', { corso: 'k1', richiesta: 'r1' })).toBe(
      '#/campagne/c1/scorrimento?corso=k1&richiesta=r1',
    );
    expect(leggiIndirizzoScorrimento(indirizzoScorrimento('c1', { corso: 'k1', richiesta: 'r1' }))).toEqual({
      id: 'c1',
      corso: 'k1',
      richiesta: 'r1',
    });
  });
});

// ── Persona corrente e turni ──────────────────────────────────────────────────────────────────────────────────

describe('Persona corrente e turni', () => {
  it('ordinaTurni mette preferenze, poi qualsiasi turno per giorno/ora, poi non scelti per giorno/ora senza mutare ingresso', () => {
    const tNonSceltoGio = turno({ lezioneId: 'ns-gio', giornoSettimana: 4, inizio: '16:00', scelto: false, preferenza: null });
    const tNonSceltoMar = turno({ lezioneId: 'ns-mar', giornoSettimana: 2, inizio: '18:00', scelto: false, preferenza: null });
    const tQualsiasiVen = turno({ lezioneId: 'q-ven', giornoSettimana: 5, inizio: '15:00', scelto: true, preferenza: null });
    const tQualsiasiLunTardi = turno({ lezioneId: 'q-lun-18', giornoSettimana: 1, inizio: '18:00', scelto: true, preferenza: null });
    const tQualsiasiLunPresto = turno({ lezioneId: 'q-lun-16', giornoSettimana: 1, inizio: '16:00', scelto: true, preferenza: null });
    const tPref2 = turno({ lezioneId: 'p2', giornoSettimana: 1, inizio: '15:00', scelto: true, preferenza: 2 });
    const tPref1 = turno({ lezioneId: 'p1', giornoSettimana: 5, inizio: '19:00', scelto: true, preferenza: 1 });

    const ingresso = [tNonSceltoGio, tQualsiasiVen, tPref2, tNonSceltoMar, tQualsiasiLunTardi, tPref1, tQualsiasiLunPresto];
    const copia = [...ingresso];
    const ordinati = ordinaTurni(ingresso);

    expect(ordinati.map((t) => t.lezioneId)).toEqual([
      'p1',
      'p2',
      'q-lun-16',
      'q-lun-18',
      'q-ven',
      'ns-mar',
      'ns-gio',
    ]);
    expect(ingresso).toEqual(copia);
  });

  it('etichettaScelta distingue preferenza, qualsiasi turno e non scelto', () => {
    expect(etichettaScelta(turno({ preferenza: 1, scelto: true }))).toBe('1ª scelta');
    expect(etichettaScelta(turno({ preferenza: 2, scelto: true }))).toBe('2ª scelta');
    expect(etichettaScelta(turno({ preferenza: null, scelto: true }))).toBe('Qualsiasi turno');
    expect(etichettaScelta(turno({ preferenza: null, scelto: false }))).toBe("Non l'aveva scelto");
  });

  it('avvisiDelTurno esclude TURNO_NON_SCELTO e TURNO_PIENO e mantiene gli altri', () => {
    const t = turno({
      avvisi: [
        { tipo: 'TURNO_NON_SCELTO', testo: 'Non scelto', lezioneId: null, altraRichiestaId: null },
        { tipo: 'LIVELLO_ETA', testo: 'Età fuori fascia', lezioneId: null, altraRichiestaId: null },
        { tipo: 'TURNO_PIENO', testo: 'Turno pieno', lezioneId: 't1', altraRichiestaId: null },
        { tipo: 'SCAVALCAMENTO', testo: 'Scavalca qualcuno', lezioneId: null, altraRichiestaId: 'r0' },
      ],
    });
    expect(avvisiDelTurno(t).map((a) => a.tipo)).toEqual(['LIVELLO_ETA', 'SCAVALCAMENTO']);
  });

  it('testoSceltePiene restituisce null se non ci sono scelte piene o esiste una scelta con posto, altrimenti singolare/plurale', () => {
    expect(testoSceltePiene(persona({ sceltePiene: [], turni: [turno({ scelto: false })] }))).toBeNull();
    expect(
      testoSceltePiene(
        persona({
          sceltePiene: [{ lezioneId: 'p1', giornoSettimana: 3, inizio: '17:00', fine: '17:45' }],
          turni: [turno({ lezioneId: 't2', scelto: true, preferenza: 2 })],
        }),
      ),
    ).toBeNull();

    expect(
      testoSceltePiene(
        persona({
          sceltePiene: [{ lezioneId: 'p1', giornoSettimana: 3, inizio: '17:00', fine: '17:45' }],
          turni: [turno({ scelto: false })],
        }),
      ),
    ).toBe('La sua scelta, mer 17:00, è piena');

    expect(
      testoSceltePiene(
        persona({
          sceltePiene: [
            { lezioneId: 'p1', giornoSettimana: 3, inizio: '17:00', fine: '17:45' },
            { lezioneId: 'p2', giornoSettimana: 4, inizio: '17:45', fine: '18:30' },
          ],
          turni: [turno({ scelto: false })],
        }),
      ),
    ).toBe('Le sue scelte, mer 17:00 e gio 17:45, sono piene');

    expect(
      testoSceltePiene(
        persona({
          sceltePiene: [
            { lezioneId: 'p1', giornoSettimana: 3, inizio: '17:00', fine: '17:45' },
            { lezioneId: 'p2', giornoSettimana: 4, inizio: '17:45', fine: '18:30' },
            { lezioneId: 'p3', giornoSettimana: 5, inizio: '18:00', fine: '18:45' },
          ],
          turni: [],
        }),
      ),
    ).toBe('Le sue scelte, mer 17:00, gio 17:45 e ven 18:00, sono piene');
  });

  it('testoAvevaScelto gestisce una scelta piena, piu scelte piene e nessuna scelta piena', () => {
    expect(
      testoAvevaScelto(persona({ sceltePiene: [{ lezioneId: 'p1', giornoSettimana: 3, inizio: '17:00', fine: '17:45' }] })),
    ).toBe('Aveva scelto mer 17:00, oggi piena.');
    expect(
      testoAvevaScelto(
        persona({
          sceltePiene: [
            { lezioneId: 'p1', giornoSettimana: 3, inizio: '17:00', fine: '17:45' },
            { lezioneId: 'p2', giornoSettimana: 4, inizio: '17:45', fine: '18:30' },
          ],
        }),
      ),
    ).toBe('Aveva scelto mer 17:00 e gio 17:45, oggi piene.');
    expect(testoAvevaScelto(persona({ sceltePiene: [] }))).toBe('Non era tra i turni che aveva scelto.');
  });

  it('rigaPersona compone le parti presenti e omette quelle mancanti', () => {
    expect(rigaPersona(persona())).toEqual(['7 anni', '15ª in graduatoria', '1 volta a settimana', 'PIS27-K7QH4M']);
    expect(rigaPersona(persona({ eta: null, volte: 2, codice: null }))).toEqual([
      '15ª in graduatoria',
      '2 volte a settimana',
    ]);
  });
});

// ── Coda a lato ───────────────────────────────────────────────────────────────────────────────────────────────

describe('Coda a lato', () => {
  it('dividiPoi separa prossime (default 3), conteggio altre e saltate senza mutare ingresso', () => {
    const lista = [
      rigaCoda({ richiestaId: 'n1', saltata: false }),
      rigaCoda({ richiestaId: 'n2', saltata: false }),
      rigaCoda({ richiestaId: 'n3', saltata: false }),
      rigaCoda({ richiestaId: 'n4', saltata: false }),
      rigaCoda({ richiestaId: 'n5', saltata: false }),
      rigaCoda({ richiestaId: 's1', saltata: true }),
      rigaCoda({ richiestaId: 's2', saltata: true }),
    ];
    const copia = [...lista];
    const res = dividiPoi(lista);

    expect(res.prossime.map((r) => r.richiestaId)).toEqual(['n1', 'n2', 'n3']);
    expect(res.altre).toBe(2);
    expect(res.saltate.map((r) => r.richiestaId)).toEqual(['s1', 's2']);
    expect(lista).toEqual(copia);

    const conDue = dividiPoi(lista, 2);
    expect(conDue.prossime.map((r) => r.richiestaId)).toEqual(['n1', 'n2']);
    expect(conDue.altre).toBe(3);

    const corta = dividiPoi([rigaCoda({ richiestaId: 'n1', saltata: false })]);
    expect(corta.prossime).toHaveLength(1);
    expect(corta.altre).toBe(0);
    expect(corta.saltate).toHaveLength(0);
  });

  it('rigaPoi formatta turno con posto, scelte piene e saltata', () => {
    expect(rigaPoi(rigaCoda())).toBe('16ª · Delfino Verde · lun 17:45');
    expect(rigaPoi(rigaCoda({ primaSceltaConPosto: null, sceltePiene: true }))).toBe(
      '16ª · Delfino Verde · scelte piene',
    );
    expect(rigaPoi(rigaCoda({ posizione: 21, saltata: true }))).toBe('21ª · torna dopo gli altri');
  });

  it('testoAspettano, testoContatore e testoAltre formattano singolare e plurale', () => {
    expect(testoAspettano({ proposte: 3, scadonoOggi: 0 })).toBe('3 proposte');
    expect(testoAspettano({ proposte: 1, scadonoOggi: 1 })).toBe('1 proposta · scade oggi');
    expect(testoAspettano({ proposte: 2, scadonoOggi: 1 })).toBe('2 proposte · 1 scade oggi');
    expect(testoAspettano({ proposte: 3, scadonoOggi: 2 })).toBe('3 proposte · 2 scadono oggi');

    expect(testoContatore(7)).toBe('7 da proporre');
    expect(testoContatore(0)).toBe('0 da proporre');

    expect(testoAltre(1)).toBe("e un'altra persona");
    expect(testoAltre(2)).toBe('e altre 2 persone');
  });
});

// ── Bozza della proposta ──────────────────────────────────────────────────────────────────────────────────────

describe('Bozza della proposta di scorrimento', () => {
  it('avanzamentoTurni e turniDopoProponi gestiscono 1 o piu volte senza mutare l array', () => {
    expect(avanzamentoTurni(1, 1)).toBeNull();
    expect(avanzamentoTurni(1, 2)).toBe('1 di 2 turni');
    expect(avanzamentoTurni(2, 2)).toBe('2 di 2 turni');

    const base = ['t1'];
    expect(turniDopoProponi(base, 't2', 1)).toEqual({ turni: ['t2'] });
    expect(base).toEqual(['t1']);

    expect(turniDopoProponi(['t1'], 't2', 2)).toEqual({ turni: ['t1', 't2'] });
    expect(turniDopoProponi(['t1'], 't1', 2)).toEqual({ turni: ['t1'] });
    expect(turniDopoProponi(['t1', 't2'], 't3', 2)).toMatchObject({
      errore: 'Ha già 2 turni nella proposta: togline uno prima.',
    });
  });

  it('manca applica i 5 controlli nell ordine stabilito dal brief', () => {
    expect(manca(bozza())).toBe('');
    expect(manca(bozza({ scadeIl: '2027-07-05', oggi: '2027-07-05' }))).toBe(''); // oggi va
    expect(manca(bozza({ modo: 'A_VOCE', conEmail: false, canale: 'SPORTELLO', giorno: '2027-07-05' }))).toBe('');

    // 1. turni != volte (vince su tutto)
    expect(manca(bozza({ turni: [], volte: 1, serveMotivo: true, motivo: '', scadeIl: '' }))).toBe('Scegli il turno.');
    expect(manca(bozza({ turni: ['t1'], volte: 2 }))).toBe('Scegli 2 turni.');

    // 2. motivo obbligatorio se serveMotivo, max 300
    expect(manca(bozza({ serveMotivo: true, motivo: '   ', scadeIl: '' }))).toBe('Scrivi perché proponi questo turno.');
    expect(manca(bozza({ serveMotivo: true, motivo: 'a'.repeat(301) }))).toBe(
      'Il motivo è al massimo di 300 caratteri.',
    );
    expect(manca(bozza({ serveMotivo: true, motivo: 'a'.repeat(300) }))).toBe('');

    // 3. scadeIl vuota o prima di oggi
    expect(manca(bozza({ scadeIl: '' }))).toBe('La scadenza non può essere prima di oggi.');
    expect(manca(bozza({ scadeIl: '2027-07-04', oggi: '2027-07-05' }))).toBe(
      'La scadenza non può essere prima di oggi.',
    );

    // 4. EMAIL: conEmail e testo modificato; A_VOCE: canale e giorno
    expect(manca(bozza({ modo: 'EMAIL', conEmail: false }))).toBe(
      'Nessun indirizzo email: segna la proposta avvisata a voce.',
    );
    expect(manca(bozza({ modo: 'EMAIL', testoModificato: true, oggetto: '  ', testo: 'Corpo' }))).toBe(
      "Servono l'oggetto e il testo del messaggio.",
    );
    expect(manca(bozza({ modo: 'EMAIL', testoModificato: true, oggetto: 'Oggetto', testo: '' }))).toBe(
      "Servono l'oggetto e il testo del messaggio.",
    );
    expect(manca(bozza({ modo: 'EMAIL', testoModificato: true, oggetto: 'Ogg', testo: 'Testo' }))).toBe('');

    expect(manca(bozza({ modo: 'A_VOCE', canale: 'EMAIL' as unknown as DatiBozza['canale'] }))).toBe(
      'Scegli come hai avvisato la famiglia.',
    );
    expect(manca(bozza({ modo: 'A_VOCE', canale: 'TELEFONO', giorno: '' }))).toBe(
      "Il giorno dell'avviso non può essere nel futuro.",
    );
    expect(manca(bozza({ modo: 'A_VOCE', canale: 'TELEFONO', giorno: '2027-07-06', oggi: '2027-07-05' }))).toBe(
      "Il giorno dell'avviso non può essere nel futuro.",
    );

    // 5. nota max 300
    expect(manca(bozza({ nota: 'n'.repeat(301) }))).toBe('La nota è al massimo di 300 caratteri.');
    expect(manca(bozza({ nota: 'n'.repeat(300) }))).toBe('');
  });

  it('corpoProposta e corpoAnteprima includono solo i campi necessari secondo il brief', () => {
    const baseEmail = corpoProposta({ ...bozza(), scadenzaDiBase: '2027-07-07' });
    expect(baseEmail).toEqual({ turni: ['t1'], modo: 'EMAIL' });

    const customEmail = corpoProposta({
      ...bozza({
        turni: ['t1', 't2'],
        serveMotivo: true,
        motivo: '  Turno vuoto  ',
        scadeIl: '2027-07-10',
        testoModificato: true,
        oggetto: '  Oggetto  ',
        testo: '  Testo  ',
        nota: '  Nota interna  ',
      }),
      scadenzaDiBase: '2027-07-07',
      soprannumero: true,
    });
    expect(customEmail).toEqual({
      turni: ['t1', 't2'],
      modo: 'EMAIL',
      scadeIl: '2027-07-10',
      oggetto: 'Oggetto',
      testo: 'Testo',
      motivo: 'Turno vuoto',
      nota: 'Nota interna',
      soprannumero: true,
    });

    const aVoce = corpoProposta({
      ...bozza({ modo: 'A_VOCE', canale: 'SPORTELLO', giorno: '2027-07-05', nota: '   ' }),
      scadenzaDiBase: '2027-07-07',
    });
    expect(aVoce).toEqual({
      turni: ['t1'],
      modo: 'A_VOCE',
      canale: 'SPORTELLO',
      giorno: '2027-07-05',
    });

    expect(corpoAnteprima(bozza(), '2027-07-07')).toEqual({ turni: ['t1'] });
    expect(
      corpoAnteprima(bozza({ scadeIl: '2027-07-09', serveMotivo: true, motivo: '  Posto libero  ' }), '2027-07-07'),
    ).toEqual({ turni: ['t1'], scadeIl: '2027-07-09', motivo: 'Posto libero' });
    expect(corpoAnteprima(bozza({ serveMotivo: true, motivo: '   ' }), '2027-07-07')).toEqual({ turni: ['t1'] });
  });

  it('testoEsitoProposta formatta email inviata, a voce e email non partita', () => {
    const inviataUno: EsitoScorrimento = {
      richiestaId: 'r1',
      nome: 'Nina',
      scadeIl: '2027-07-07', // mercoledì 07/07/2027
      modo: 'EMAIL',
      email: 'INVIATA',
      destinatari: ['Chiara Prova'],
    };
    expect(testoEsitoProposta(inviataUno)).toEqual({
      tipo: 'ok',
      testo: 'Proposta inviata a Chiara Prova per Nina · scade mer 07/07',
    });

    const inviataDue: EsitoScorrimento = {
      ...inviataUno,
      destinatari: ['Chiara Prova', 'Marco Prova'],
    };
    expect(testoEsitoProposta(inviataDue)).toEqual({
      tipo: 'ok',
      testo: 'Proposta inviata a Chiara Prova e Marco Prova per Nina · scade mer 07/07',
    });

    const aVoce: EsitoScorrimento = {
      ...inviataUno,
      modo: 'A_VOCE',
      email: null,
    };
    expect(testoEsitoProposta(aVoce)).toEqual({
      tipo: 'ok',
      testo: 'Avvisata a voce (Chiara Prova) per Nina · scade mer 07/07',
    });

    const nonPartita: EsitoScorrimento = {
      ...inviataUno,
      email: 'NON_PARTITA',
    };
    const esitoAvviso = testoEsitoProposta(nonPartita);
    expect(esitoAvviso.tipo).toBe('avviso');
    expect(esitoAvviso.testo).toContain('Proposta registrata per Nina · scade mer 07/07');
    expect(esitoAvviso.testo.split('\n').length).toBeGreaterThanOrEqual(2);
    expect(esitoAvviso.testo.toLowerCase()).toMatch(/voce|telefono/);
  });
});

// ── Metti in lista d'attesa… ──────────────────────────────────────────────────────────────────────────────────

describe('Metti in lista d attesa', () => {
  const tutti = [
    { lezioneId: 't1', giornoSettimana: 1, inizio: '16:00', fine: '16:45' },
    { lezioneId: 't2', giornoSettimana: 2, inizio: '17:00', fine: '17:45' },
    { lezioneId: 't3', giornoSettimana: 3, inizio: '18:00', fine: '18:45' },
  ];

  it('turniPerAttesa sceglie preferenze o tutti con qualsiasiTurno, escludendo sempre i turni esclusi', () => {
    const rPref = {
      preferenze: [tutti[2], tutti[0]],
      qualsiasiTurno: false,
      turniEsclusi: [tutti[0]],
    } as unknown as RichiestaCampagna;
    expect(turniPerAttesa(rPref, tutti)).toEqual(['t3']);

    const rQualsiasi = {
      preferenze: [tutti[0]],
      qualsiasiTurno: true,
      turniEsclusi: [tutti[1]],
    } as unknown as RichiestaCampagna;
    expect(turniPerAttesa(rQualsiasi, tutti)).toEqual(['t1', 't3']);

    const rSenzaPref = {
      preferenze: [],
      qualsiasiTurno: false,
      turniEsclusi: [tutti[2]],
    } as unknown as RichiestaCampagna;
    expect(turniPerAttesa(rSenzaPref, tutti)).toEqual(['t1', 't2']);
  });

  it('finoAlProposto, attesaValida, testoEsitoAttesa e rigaDaCampagna', () => {
    expect(finoAlProposto('2027-06-30', '2027-05-01')).toBe('2027-06-30');
    expect(finoAlProposto('2027-05-01', '2027-05-01')).toBe('2027-05-01');
    expect(finoAlProposto('2027-04-30', '2027-05-01')).toBe('');
    expect(finoAlProposto(null, '2027-05-01')).toBe('');

    expect(attesaValida(['t1'], '', '2027-05-01', '')).toBe(true);
    expect(attesaValida(['t1'], '2027-05-01', '2027-05-01', 'Nota')).toBe(true);
    expect(attesaValida([], '2027-06-01', '2027-05-01', '')).toBe(false);
    expect(attesaValida(['t1'], '2027-04-30', '2027-05-01', '')).toBe(false);
    expect(attesaValida(['t1'], '', '2027-05-01', 'x'.repeat(301))).toBe(false);

    expect(testoEsitoAttesa('Nina Prova', '2027-06-10')).toBe("Nina Prova è in lista d'attesa fino al 10/06.");
    expect(testoEsitoAttesa('Nina Prova', '')).toBe("Nina Prova è in lista d'attesa.");

    expect(rigaDaCampagna(voceAttesa({ daCampagna: false }))).toBeNull();
    expect(
      rigaDaCampagna(voceAttesa({ daCampagna: true, codiceDomanda: 'ISC27-K7QH4M', finoAl: '2027-06-10' })),
    ).toBe('Campagna · ISC27-K7QH4M · fino al 10/06');
    expect(rigaDaCampagna(voceAttesa({ daCampagna: true, codiceDomanda: 'ISC27-K7QH4M', finoAl: null }))).toBe(
      'Campagna · ISC27-K7QH4M',
    );
    expect(rigaDaCampagna(voceAttesa({ daCampagna: true, codiceDomanda: null, finoAl: null }))).toBe('Campagna');
  });
});

// ── Rinuncia ──────────────────────────────────────────────────────────────────────────────────────────────────

describe('Rinuncia con recesso', () => {
  it('testoProposto gestisce regola spenta, nulla pagato e percentuale sul pagato', () => {
    expect(testoProposto(anteprimaRinuncia({ regolaAccesa: false, proposto: 0 }))).toBe(
      `Nessuna regola di recesso accesa: rimborso proposto 0,00${NBSP}€.`,
    );
    expect(testoProposto(anteprimaRinuncia({ regolaAccesa: true, pagato: 0, proposto: 0 }))).toBe(
      `Non ha pagato niente: rimborso proposto 0,00${NBSP}€.`,
    );
    expect(testoProposto(anteprimaRinuncia({ regolaAccesa: true, percentuale: 40, pagato: 150, proposto: 60 }))).toBe(
      `Recesso al 40%: 60,00${NBSP}€ su 150,00${NBSP}€ pagati.`,
    );
  });

  it('importoFinale e importoCorretto parsano virgola/punto e rilevano scostamento >= 0,005', () => {
    expect(importoFinale(datiRinuncia({ importo: '' }))).toBe(60);
    expect(importoFinale(datiRinuncia({ importo: '20,5' }))).toBe(20.5);
    expect(importoFinale(datiRinuncia({ importo: '20.50' }))).toBe(20.5);
    expect(importoFinale(datiRinuncia({ importo: 'abc' }))).toBeNull();

    expect(importoCorretto(datiRinuncia({ importo: '' }))).toBe(false);
    expect(importoCorretto(datiRinuncia({ importo: '60,00' }))).toBe(false);
    expect(importoCorretto(datiRinuncia({ importo: '60,01' }))).toBe(true);
    expect(importoCorretto(datiRinuncia({ importo: '59,99' }))).toBe(true);
  });

  it('importoFinale arrotonda al centesimo un importo con tre decimali come indicato nel brief', () => {
    expect(importoFinale(datiRinuncia({ importo: '20,556' }))).toBe(20.56);
    expect(importoFinale(datiRinuncia({ importo: '20.556' }))).toBe(20.56);
  });

  it('mancaRinuncia applica tutti i controlli nell ordine del brief', () => {
    expect(mancaRinuncia(datiRinuncia())).toBe('');

    // 1. canale non valido
    expect(mancaRinuncia(datiRinuncia({ canale: 'APP' }))).toBe('Scegli come ha avvisato.');
    // 2. giorno vuoto o futuro
    expect(mancaRinuncia(datiRinuncia({ giorno: '' }))).toBe('Il giorno non può essere nel futuro.');
    expect(mancaRinuncia(datiRinuncia({ giorno: '2027-07-06', oggi: '2027-07-05' }))).toBe(
      'Il giorno non può essere nel futuro.',
    );
    // 3. nota > 300
    expect(mancaRinuncia(datiRinuncia({ nota: 'n'.repeat(301) }))).not.toBe('');
    // 4. importo non valido
    expect(mancaRinuncia(datiRinuncia({ importo: 'xyz' }))).toBe('Scrivi un importo valido.');
    // 5. negativo o oltre il pagato
    expect(mancaRinuncia(datiRinuncia({ importo: '-1' }))).toBe(
      `L'importo va da 0,00${NBSP}€ a 150,00${NBSP}€.`,
    );
    expect(mancaRinuncia(datiRinuncia({ importo: '150,01' }))).toBe(
      `L'importo va da 0,00${NBSP}€ a 150,00${NBSP}€.`,
    );
    // 6. importo corretto senza permesso
    expect(
      mancaRinuncia(
        datiRinuncia({ importo: '80', motivoImporto: 'Accordo', anteprima: anteprimaRinuncia({ puoCorreggere: false }) }),
      ),
    ).toBe("Per cambiare l'importo serve il permesso «Cambiare l'importo proposto».");
    // 7. importo corretto senza motivo
    expect(mancaRinuncia(datiRinuncia({ importo: '80', motivoImporto: '   ' }))).toBe('Scrivi il motivo della correzione.');
    expect(mancaRinuncia(datiRinuncia({ importo: '80', motivoImporto: 'Accordo con famiglia' }))).toBe('');
    // 8. A_SCELTA con importo > 0 senza modo
    expect(
      mancaRinuncia(datiRinuncia({ anteprima: anteprimaRinuncia({ modo: 'A_SCELTA' }), modo: '' })),
    ).toBe('Scegli dove va il rimborso.');
    expect(
      mancaRinuncia(datiRinuncia({ anteprima: anteprimaRinuncia({ modo: 'A_SCELTA', proposto: 0 }), importo: '0', modo: '' })),
    ).toBe('');
    expect(
      mancaRinuncia(datiRinuncia({ anteprima: anteprimaRinuncia({ modo: 'A_SCELTA' }), modo: 'DENARO' })),
    ).toBe('');
  });

  it('corpoRinuncia e testoEsitoRinuncia gestiscono proposto, correzione e A_SCELTA', () => {
    expect(corpoRinuncia(datiRinuncia())).toEqual({
      canale: 'SPORTELLO',
      giorno: '2027-07-05',
      nota: null,
      rimborso: {},
    });

    expect(
      corpoRinuncia(
        datiRinuncia({
          nota: '  Nota  ',
          importo: '80,5',
          motivoImporto: '  Accordo  ',
          modo: 'DENARO',
          anteprima: anteprimaRinuncia({ modo: 'A_SCELTA' }),
        }),
      ),
    ).toEqual({
      canale: 'SPORTELLO',
      giorno: '2027-07-05',
      nota: 'Nota',
      rimborso: { importo: 80.5, nota: 'Accordo', modo: 'DENARO' },
    });

    expect(testoEsitoRinuncia('Nina Prova', datiRinuncia({ importo: '0', motivoImporto: 'Nessun rimborso' }))).toBe(
      'Nina Prova ha rinunciato: nessun rimborso.',
    );
    expect(testoEsitoRinuncia('Nina Prova', datiRinuncia())).toBe(
      `Nina Prova ha rinunciato: rimborso 60,00${NBSP}€ nel borsellino.`,
    );
    expect(
      testoEsitoRinuncia(
        'Nina Prova',
        datiRinuncia({ anteprima: anteprimaRinuncia({ modo: 'A_SCELTA' }), modo: 'DENARO' }),
      ),
    ).toBe(`Nina Prova ha rinunciato: rimborso 60,00${NBSP}€ da restituire in denaro.`);
  });
});

// ── Chiusura e pagina della campagna ──────────────────────────────────────────────────────────────────────────

describe('Chiusura e pagina della campagna', () => {
  it('puoChiudere, effettoChiusura, testoEffettoChiusura e testoEsitoChiusura', () => {
    expect(puoChiudere(anteprimaChiusura({ proposteAperte: [] }))).toBe(true);
    expect(puoChiudere(anteprimaChiusura({ proposteAperte: [{} as AnteprimaChiusura['proposteAperte'][number]] }))).toBe(false);

    const effAttesa = effettoChiusura(anteprimaChiusura(), 'ATTESA');
    expect(effAttesa).toEqual({ inAttesa: 12, chiuse: 3 });
    expect(effettoChiusura(anteprimaChiusura(), 'CHIUDI')).toEqual({ inAttesa: 0, chiuse: 15 });

    expect(testoEffettoChiusura({ inAttesa: 12, chiuse: 3 })).toBe("12 vanno in lista d'attesa, 3 si chiudono.");
    expect(testoEffettoChiusura({ inAttesa: 1, chiuse: 1 })).toBe("1 va in lista d'attesa, 1 si chiude.");
    expect(testoEffettoChiusura({ inAttesa: 4, chiuse: 0 })).toBe("4 vanno in lista d'attesa.");
    expect(testoEffettoChiusura({ inAttesa: 0, chiuse: 2 })).toBe('2 si chiudono.');
    expect(testoEffettoChiusura({ inAttesa: 0, chiuse: 0 })).toBe('Nessuna richiesta rimasta.');

    expect(testoEsitoChiusura('Estate 2027', { inAttesa: 12, chiuse: 3 })).toBe(
      "Campagna «Estate 2027» chiusa. 12 vanno in lista d'attesa, 3 si chiudono.",
    );
    expect(testoEsitoChiusura('Estate 2027', { inAttesa: 0, chiuse: 0 })).toBe(
      'Campagna «Estate 2027» chiusa. Nessuna richiesta rimasta.',
    );
  });

  it('offerteFineCampagna rispetta stato campagna, daProporre e puoLeggere', () => {
    expect(offerteFineCampagna(campagna({ stato: 'BOZZA' }), 5, true)).toEqual({ scorrimento: false, chiudi: false });
    expect(offerteFineCampagna(campagna({ stato: 'CHIUSA' }), 5, true)).toEqual({ scorrimento: false, chiudi: false });

    expect(offerteFineCampagna(campagna(), 3, true)).toEqual({ scorrimento: true, chiudi: true });
    expect(offerteFineCampagna(campagna(), 0, true)).toEqual({ scorrimento: false, chiudi: true });
    expect(offerteFineCampagna(campagna(), 3, false)).toEqual({ scorrimento: false, chiudi: true });

    // con daProporre sconosciuto (null/undefined) vale azioni.scorrimento (solo se puoLeggere)
    expect(offerteFineCampagna(campagna(), null, true)).toEqual({ scorrimento: true, chiudi: true });
    expect(offerteFineCampagna(campagna({ azioni: { ...campagna().azioni, scorrimento: false } }), null, true)).toEqual({
      scorrimento: false,
      chiudi: true,
    });
    expect(offerteFineCampagna(campagna(), null, false)).toEqual({ scorrimento: false, chiudi: true });
  });
});
