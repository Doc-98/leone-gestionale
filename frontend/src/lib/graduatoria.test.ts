import { describe, expect, it } from 'vitest';
import {
  arrivataIlBreve, avvisoNuova, codiceDaTesto, etichettaTessera, fasce, indirizzoCriteri, indirizzoGraduatoria, leggiIndirizzoGraduatoria, mancaPerRegistrare, nelPassato,
  normalizzaCodice, notaNuove, ordinale, daCampoDataOra, perCampoDataOra, riepilogoGraduatoria, testoAnteprima, testoEsitoRicevuta, testoLiberi, testoLineaPosti, testoPeggiorano, testoPosizione,
  testoPreferenze, testoSeVerificato, testoStatoGraduatoria, toccaTurno, toneStatoGraduatoria, turnoPieno, ultimaEntroIPosti, type FormNuovaRichiesta,
} from './graduatoria';

describe('toccaTurno', () => {
  it('toccando in ordine nasce la 1ª, 2ª, 3ª scelta; ritoccare toglie e rimettere porta in fondo', () => {
    const a = toccaTurno([], 'x');
    const b = toccaTurno(a, 'y');
    const c = toccaTurno(b, 'z');
    expect(c).toEqual(['x', 'y', 'z']);
    expect(toccaTurno(c, 'y')).toEqual(['x', 'z']);
    expect(toccaTurno(c, 'x')).toEqual(['y', 'z']);
    expect(toccaTurno(c, 'z')).toEqual(['x', 'y']);
    expect(toccaTurno(toccaTurno(c, 'x'), 'x')).toEqual(['y', 'z', 'x']);
    expect(toccaTurno(['x'], 'x')).toEqual([]);
  });
  it('non cambia l\'ingresso e restituisce un array nuovo', () => {
    const scelti = ['x', 'y'];
    const tolto = toccaTurno(scelti, 'y');
    const aggiunto = toccaTurno(scelti, 'z');
    expect(scelti).toEqual(['x', 'y']);
    expect(tolto).not.toBe(scelti);
    expect(aggiunto).not.toBe(scelti);
  });
});

describe('ordinale', () => {
  it('è femminile', () => {
    expect(ordinale(1)).toBe('1ª');
    expect(ordinale(2)).toBe('2ª');
    expect(ordinale(10)).toBe('10ª');
    expect(ordinale(123)).toBe('123ª');
  });
});

describe('normalizzaCodice', () => {
  it('maiuscole, niente spazi né trattini, trattino prima degli ultimi 6; idempotente', () => {
    expect(normalizzaCodice(' isc27 k7qh4m ')).toBe('ISC27-K7QH4M');
    expect(normalizzaCodice('isc27-k7qh4m')).toBe('ISC27-K7QH4M');
    expect(normalizzaCodice('ISC27K7QH4M')).toBe('ISC27-K7QH4M');
    expect(normalizzaCodice('i-s-c-2-7 - k7qh4m')).toBe('ISC27-K7QH4M');
    for (const s of [' isc27 k7qh4m ', 'k7qh4m', 'ak7qh4m', '']) {
      expect(normalizzaCodice(normalizzaCodice(s))).toBe(normalizzaCodice(s));
    }
  });
  it('con 6 caratteri o meno non c\'è prefisso', () => {
    expect(normalizzaCodice('k7qh4m')).toBe('K7QH4M');
    expect(normalizzaCodice(' k7q-h4m ')).toBe('K7QH4M');
    expect(normalizzaCodice('k7q')).toBe('K7Q');
    expect(normalizzaCodice('')).toBe('');
    expect(normalizzaCodice('  - ')).toBe('');
  });
  it('7 caratteri: un solo carattere di prefisso', () => {
    expect(normalizzaCodice('ak7qh4m')).toBe('A-K7QH4M');
  });
});

describe('codiceDaTesto', () => {
  it('trova il codice nella nota e ignora il resto', () => {
    expect(codiceDaTesto('Rientrata con il codice ISC27-K7QH4M: non ha risposto')).toBe('ISC27-K7QH4M');
    expect(codiceDaTesto('nessun codice qui')).toBeNull();
    expect(codiceDaTesto(null)).toBeNull();
    expect(codiceDaTesto('ISC27-K0QH4M')).toBeNull(); // lo 0 non c'è nell'alfabeto
  });
});

describe('fasce', () => {
  const r = (indice: number, nome = `c${indice}`) => ({ categoria: { indice, nome }, id: `${indice}-${Math.random()}` });
  it('raggruppa le righe consecutive con la stessa categoria, nell\'ordine dato (senza mutare l\'ingresso)', () => {
    const righe = [r(1), r(1), r(2), r(4), r(4), r(4)];
    const copia = JSON.parse(JSON.stringify(righe));
    const f = fasce(righe);
    expect(f.map((x) => [x.indice, x.righe.length])).toEqual([[1, 2], [2, 1], [4, 3]]);
    expect(f[2].nome).toBe('c4');
    expect(f[0].righe[0].id).toBe(righe[0].id);
    expect(righe).toEqual(copia);
  });
  it('nessuna riga, nessuna fascia; non riordina per indice e un indice che ricompare è una fascia nuova', () => {
    expect(fasce([])).toEqual([]);
    expect(fasce([r(3), r(1)]).map((x) => x.indice)).toEqual([3, 1]);
    expect(fasce([r(1), r(2), r(1)]).map((x) => x.indice)).toEqual([1, 2, 1]);
  });
});

describe('ultimaEntroIPosti', () => {
  it('l\'indice dell\'ultima riga dentro, −1 se nessuna', () => {
    expect(ultimaEntroIPosti([{ entroIPosti: true }])).toBe(0);
    expect(ultimaEntroIPosti([{ entroIPosti: true }, { entroIPosti: true }, { entroIPosti: false }])).toBe(1);
    expect(ultimaEntroIPosti([{ entroIPosti: false }])).toBe(-1);
    expect(ultimaEntroIPosti([])).toBe(-1);
    expect(ultimaEntroIPosti([{ entroIPosti: false }, { entroIPosti: true }, { entroIPosti: false }, { entroIPosti: true }, { entroIPosti: false }])).toBe(3);
  });
});

describe('testoPosizione', () => {
  it('definitiva: «4ª di 23»; indicativa con chiusura (anche fine/inizio anno e bisestile) o senza', () => {
    expect(testoPosizione(4, 23, true, '2027-06-30')).toBe('4ª di 23');
    expect(testoPosizione(4, 23, true, null)).toBe('4ª di 23');
    expect(testoPosizione(4, 23, false, '2027-06-30')).toBe('4ª di 23, indicativa fino al 30/06/2027');
    expect(testoPosizione(10, 12, false, '2027-03-05')).toBe('10ª di 12, indicativa fino al 05/03/2027');
    expect(testoPosizione(1, 1, false, '2027-12-31')).toBe('1ª di 1, indicativa fino al 31/12/2027');
    expect(testoPosizione(1, 1, false, '2028-01-01')).toBe('1ª di 1, indicativa fino al 01/01/2028');
    expect(testoPosizione(2, 5, false, '2028-02-29')).toBe('2ª di 5, indicativa fino al 29/02/2028');
    expect(testoPosizione(4, 23, false, null)).toBe('4ª di 23, indicativa');
  });
  it('senza posizione niente', () => {
    expect(testoPosizione(null, 23, true, null)).toBe('');
    expect(testoPosizione(null, 23, false, '2027-06-30')).toBe('');
  });
});

describe('testoPreferenze', () => {
  it('numera i turni nell\'ordine dato; «qualsiasi turno» vince; vuoto resta vuoto', () => {
    expect(testoPreferenze([{ giornoSettimana: 1, inizio: '17:45' }], false)).toBe('1 lun 17:45');
    expect(testoPreferenze([{ giornoSettimana: 6, inizio: '09:00:00' }, { giornoSettimana: 2, inizio: '18:30' }, { giornoSettimana: 7, inizio: '10:15' }], false)).toBe('1 sab 09:00 · 2 mar 18:30 · 3 dom 10:15');
    expect(testoPreferenze([{ giornoSettimana: 1, inizio: '17:45' }], true)).toBe('qualsiasi turno');
    expect(testoPreferenze([], false)).toBe('');
    expect(testoPreferenze([], true)).toBe('qualsiasi turno');
  });
});

describe('mancaPerRegistrare', () => {
  const ok: FormNuovaRichiesta = { persona: true, corsoId: 'k1', volte: 1, preferenze: ['l1'], qualsiasiTurno: false, canale: 'TELEFONO', arrivataNelPassato: false, nota: '' };
  it('null quando c\'è tutto', () => expect(mancaPerRegistrare(ok)).toBeNull());
  it('il primo problema, in ordine', () => {
    expect(mancaPerRegistrare({ ...ok, persona: false, corsoId: null, canale: null })).toBe('Scegli chi frequenta.');
    expect(mancaPerRegistrare({ ...ok, corsoId: null, preferenze: [] })).toBe('Scegli il corso.');
    expect(mancaPerRegistrare({ ...ok, preferenze: [], canale: null })).toBe('Tocca almeno 1 turno, o scegli «Qualsiasi turno».');
    expect(mancaPerRegistrare({ ...ok, canale: null })).toBe('Scegli il canale.');
    expect(mancaPerRegistrare({ ...ok, arrivataNelPassato: true, nota: ' \t\n ' })).toBe('Scrivi una nota: la data di arrivo è nel passato.');
    expect(mancaPerRegistrare({ ...ok, nota: 'x'.repeat(301) })).toBe('La nota è troppo lunga (massimo 300 caratteri).');
    expect(mancaPerRegistrare({ ...ok, arrivataNelPassato: true, nota: 'x'.repeat(301) })).toBe('La nota è troppo lunga (massimo 300 caratteri).');
  });
  it('con più volte servono almeno tanti turni quante le volte, a meno di «Qualsiasi turno»', () => {
    expect(mancaPerRegistrare({ ...ok, volte: 2, preferenze: [] })).toBe('Tocca almeno 2 turni, o scegli «Qualsiasi turno».');
    expect(mancaPerRegistrare({ ...ok, volte: 3, preferenze: ['a', 'b'] })).toBe('Tocca almeno 3 turni, o scegli «Qualsiasi turno».');
    expect(mancaPerRegistrare({ ...ok, volte: 2, preferenze: ['a', 'b'] })).toBeNull();
    expect(mancaPerRegistrare({ ...ok, volte: 1, preferenze: ['a', 'b'] })).toBeNull();
    expect(mancaPerRegistrare({ ...ok, volte: 3, preferenze: [], qualsiasiTurno: true })).toBeNull();
  });
  it('300 caratteri di nota vanno bene; nel passato la nota con solo spazi no, con testo sì', () => {
    expect(mancaPerRegistrare({ ...ok, nota: 'x'.repeat(300) })).toBeNull();
    expect(mancaPerRegistrare({ ...ok, arrivataNelPassato: true, nota: ' telefonata di ieri ' })).toBeNull();
  });
});

describe('indirizzi', () => {
  it('legge la graduatoria con corso e richiesta in qualsiasi ordine', () => {
    expect(leggiIndirizzoGraduatoria('#/campagne/c1/graduatoria?corso=k1&richiesta=r9')).toEqual({ id: 'c1', pagina: 'graduatoria', corso: 'k1', richiesta: 'r9' });
    expect(leggiIndirizzoGraduatoria('#/campagne/c1/graduatoria?richiesta=r9&corso=k1')).toEqual({ id: 'c1', pagina: 'graduatoria', corso: 'k1', richiesta: 'r9' });
    expect(leggiIndirizzoGraduatoria('#/campagne/c1/graduatoria?corso=k1')).toEqual({ id: 'c1', pagina: 'graduatoria', corso: 'k1', richiesta: null });
    expect(leggiIndirizzoGraduatoria('#/campagne/c1/graduatoria?richiesta=r9')).toEqual({ id: 'c1', pagina: 'graduatoria', corso: null, richiesta: 'r9' });
    expect(leggiIndirizzoGraduatoria('#/campagne/c1/graduatoria')).toEqual({ id: 'c1', pagina: 'graduatoria', corso: null, richiesta: null });
    expect(leggiIndirizzoGraduatoria('#/campagne/c1/criteri')).toEqual({ id: 'c1', pagina: 'criteri', corso: null, richiesta: null });
  });
  it('ogni altro indirizzo è null: le pagine della fase 1 restano a leggiIndirizzoCampagne', () => {
    for (const h of ['#/campagne', '#/campagne/c1', '#/campagne/c1/riconferme?coda=scadute', '#/clienti', '#/', '', '#/campagne//graduatoria', '#/campagne/c1/graduatoria/x'])
      expect(leggiIndirizzoGraduatoria(h)).toBeNull();
  });
  it('compone gli indirizzi: corso poi richiesta, solo i valori dati, e si rilegge uguale', () => {
    expect(indirizzoGraduatoria('c1')).toBe('#/campagne/c1/graduatoria');
    expect(indirizzoGraduatoria('c1', {})).toBe('#/campagne/c1/graduatoria');
    expect(indirizzoGraduatoria('c1', { richiesta: 'r1', corso: 'k1' })).toBe('#/campagne/c1/graduatoria?corso=k1&richiesta=r1');
    expect(indirizzoGraduatoria('c1', { corso: undefined, richiesta: 'r1' })).toBe('#/campagne/c1/graduatoria?richiesta=r1');
    for (const o of [{}, { corso: 'k1' }, { richiesta: 'r1' }, { corso: 'k1', richiesta: 'r1' }]) {
      expect(leggiIndirizzoGraduatoria(indirizzoGraduatoria('c1', o))).toEqual({ id: 'c1', pagina: 'graduatoria', corso: o.corso ?? null, richiesta: o.richiesta ?? null });
    }
    expect(indirizzoCriteri('c1')).toBe('#/campagne/c1/criteri');
  });
});

describe('testi della graduatoria', () => {
  it('la riga sotto il titolo', () => {
    expect(riepilogoGraduatoria({ totale: 23, postiPerINuovi: 15, definitiva: true, chiusuraPrecedenze: '2027-06-30' })).toBe('23 richieste · 15 posti per i nuovi · precedenze chiuse il 30/06: posizioni definitive');
    expect(riepilogoGraduatoria({ totale: 1, postiPerINuovi: 1, definitiva: false, chiusuraPrecedenze: '2027-06-30' })).toBe('1 richiesta · 1 posto per i nuovi · posizioni indicative fino al 30/06');
    expect(riepilogoGraduatoria({ totale: 0, postiPerINuovi: null, definitiva: false, chiusuraPrecedenze: null })).toBe('0 richieste · posti senza limite · posizioni indicative');
  });
  it('la linea dei posti', () => {
    expect(testoLineaPosti(15, 'Delfino Verde')).toBe('Fin qui c\'è posto · 15 posti per i nuovi in Delfino Verde');
    expect(testoLineaPosti(null, 'Delfino Verde')).toContain('senza limite');
  });
  it('arrivata il, stato e colore', () => {
    expect(arrivataIlBreve('2027-06-15T07:12:00Z')).toBe('15/06 · 09:12');
    expect(testoStatoGraduatoria({ stato: 'IN_GRADUATORIA', scadeIl: null })).toBe('in graduatoria');
    expect(testoStatoGraduatoria({ stato: 'PROPOSTA', scadeIl: '2027-07-05' })).toBe('proposta · scade 05/07');
    expect(testoStatoGraduatoria({ stato: 'PROPOSTA', scadeIl: null })).toBe('proposta');
    expect(testoStatoGraduatoria({ stato: 'SCADUTA', scadeIl: '2027-07-05' })).toBe('scaduta');
    expect(toneStatoGraduatoria('PROPOSTA')).toBe('cloro');
    expect(toneStatoGraduatoria('SCADUTA')).toBe('warn');
    expect(toneStatoGraduatoria('IN_GRADUATORIA')).toBe('');
  });
  it('la nota del riquadro «Richieste nuove»', () => {
    expect(notaNuove({ proposte: 3, scadute: 1, totale: 20 }, null, '2027-08-10')).toBe('3 proposte · 1 scaduta');
    expect(notaNuove({ proposte: 1, scadute: 0, totale: 5 }, null, '2027-08-10')).toBe('1 proposta');
    expect(notaNuove({ proposte: 0, scadute: 2, totale: 5 }, null, '2027-08-10')).toBe('2 scadute');
    expect(notaNuove({ proposte: 0, scadute: 0, totale: 0 }, '2027-08-20', '2027-08-10')).toBe('dal 20/08');
    expect(notaNuove({ proposte: 0, scadute: 0, totale: 4 }, '2027-08-01', '2027-08-10')).toBe('nessuna proposta');
  });
});

describe('tessere dei turni', () => {
  it('posti e nome per lo screen reader', () => {
    expect(testoLiberi({ posti: 8, liberi: 1 })).toBe('1 libero');
    expect(testoLiberi({ posti: 8, liberi: 4 })).toBe('4 liberi');
    expect(testoLiberi({ posti: 8, liberi: 0 })).toBe('pieno');
    expect(testoLiberi({ posti: 8, liberi: -2 })).toBe('pieno');
    expect(testoLiberi({ posti: null, liberi: null })).toBe('senza limite');
    expect(turnoPieno({ posti: 8, liberi: 0 })).toBe(true);
    expect(turnoPieno({ posti: null, liberi: null })).toBe(false);
    const t = { giornoSettimana: 1, inizio: '17:45:00', posti: 8, liberi: 2 };
    expect(etichettaTessera(t, 1)).toBe('lun 17:45, 1ª scelta, 2 liberi');
    expect(etichettaTessera(t, null)).toBe('lun 17:45, 2 liberi');
  });
});

describe('anteprima, avvisi e ricevuta', () => {
  it('il quadro in fondo al foglio', () => {
    expect(testoAnteprima({ postiPerINuovi: 15, posizione: 7, categoria: { nome: 'Alunni dell\'Istituto' } })).toBe('Posti per i nuovi: 15 · sarebbe 7ª (Alunni dell\'Istituto)');
    expect(testoAnteprima({ postiPerINuovi: null, posizione: 1, categoria: { nome: 'Ordine di arrivo' } })).toBe('Posti per i nuovi: senza limite · sarebbe 1ª (Ordine di arrivo)');
    expect(testoSeVerificato(7)).toBe('7ª se il gruppo viene verificato');
    expect(testoSeVerificato(7, 2)).toBe('7ª se i gruppi vengono verificati');
  });
  it('gli avvisi che impediscono di registrare e quello che no', () => {
    expect(avvisoNuova('GIA_RICHIESTA').blocca).toBe(true);
    expect(avvisoNuova('HA_RICONFERMA').blocca).toBe(true);
    expect(avvisoNuova('RACCOLTA_NON_APERTA', '2027-08-01').testo).toContain('dal 01/08');
    expect(avvisoNuova('PRECEDENZE_CHIUSE').blocca).toBe(false);
    for (const a of ['GIA_RICHIESTA', 'HA_RICONFERMA', 'RACCOLTA_NON_APERTA', 'PRECEDENZE_CHIUSE']) expect(avvisoNuova(a).testo).toContain(':\n');
  });
  it('quante richieste scendono', () => {
    expect(testoPeggiorano(3)).toBe('3 richieste scenderebbero di posizione');
    expect(testoPeggiorano(1)).toBe('1 richiesta scenderebbe di posizione');
  });
  it('l\'esito della ricevuta per email', () => {
    expect(testoEsitoRicevuta({ stato: 'INVIATA', destinatari: ['a@x.test', 'b@x.test'] })).toEqual({ testo: 'Ricevuta mandata a a@x.test, b@x.test.', tipo: 'ok' });
    expect(testoEsitoRicevuta({ stato: 'NON_INVIATA', destinatari: [] }).testo).toMatch(/Posta non configurata/);
    expect(testoEsitoRicevuta({ stato: 'NON_INVIATA', destinatari: [] }).tipo).toBe('avviso');
    expect(testoEsitoRicevuta({ stato: 'SENZA_EMAIL', destinatari: [] }).tipo).toBe('avviso');
    expect(testoEsitoRicevuta({ stato: 'ERRORE', destinatari: [] }).tipo).toBe('err');
  });
});

describe('date del foglio', () => {
  it('data e ora per il campo e «nel passato» oltre 10 minuti', () => {
    expect(perCampoDataOra(new Date('2027-06-18T14:02:00Z'))).toBe('2027-06-18T16:02');
    expect(perCampoDataOra(new Date('2027-01-05T08:05:00Z'))).toBe('2027-01-05T09:05');
    const adesso = new Date(2027, 5, 18, 16, 0);
    expect(nelPassato(new Date(2027, 5, 18, 15, 49), adesso)).toBe(true);
    expect(nelPassato(new Date(2027, 5, 18, 15, 50), adesso)).toBe(false); // esattamente 10 minuti: ancora «adesso»
    expect(nelPassato(new Date(2027, 5, 18, 16, 5), adesso)).toBe(false);
  });
});

describe('daCampoDataOra · l\'ora scritta è quella di Roma', () => {
  it('estate (UTC+2) e inverno (UTC+1)', () => {
    expect(daCampoDataOra('2027-06-18T16:02')?.toISOString()).toBe('2027-06-18T14:02:00.000Z');
    expect(daCampoDataOra('2027-01-05T09:05')?.toISOString()).toBe('2027-01-05T08:05:00.000Z');
  });
  it('andata e ritorno con perCampoDataOra, anche a ridosso del cambio dell\'ora', () => {
    for (const t of ['2027-03-28T01:30', '2027-03-28T12:00', '2027-10-31T01:30', '2027-10-31T12:00']) expect(perCampoDataOra(daCampoDataOra(t)!)).toBe(t);
  });
  it('testo non valido: null', () => {
    expect(daCampoDataOra('')).toBeNull();
    expect(daCampoDataOra('ieri')).toBeNull();
  });
});
