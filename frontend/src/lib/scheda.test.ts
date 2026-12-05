import { describe, expect, it } from 'vitest';
import { ErroreApi } from './api';
import { calcoloRimborso, conAvvisoAggiornamento, giorniTesto, giorniTra, haDaPagare, nomeAbbonamento, scelteRiconsegna, testoRestituzione, STATO_BRACCIALETTO, statoAbbonamento, statoCertificato, statoConsenso, statoQuota, statoTesseramento, testoRimborso, tonoBraccialetto, tonoDaPagare, daPagareConFigli, abbonamentoNonFinito, notaFigli, notaDaPagare, notaCredito } from './scheda';

const NB = ' ';
const oggi = '2026-11-10';
/** Un conto con i totali suoi e quelli dei familiari: `[daPagare, scaduto]` per ciascuno. */
type Legame = 'ASSISTITO' | 'TUTORE' | 'FRATELLO';
/** Un conto con i familiari: `[daPagare, scaduto]` e, se non si dice altro, sono figli (ASSISTITO). */
const conto = (daPagare: number, scaduto: number, famiglia: [number, number, Legame?][] = []) => ({
  totali: { daPagare, scaduto },
  famiglia: famiglia.map(([d, s, legame]) => ({ legame: legame ?? ('ASSISTITO' as Legame), totali: { daPagare: d, scaduto: s } })),
});
const abb = (extra: Record<string, unknown> = {}) => ({ sospesoOggi: false, dal: '2026-09-01', al: '2027-06-30', alEffettivo: null, tipo: 'CORSO' as const, residui: null, ...extra });

describe('statoAbbonamento', () => {
  it('valido è cloro e conta tra i corsi in corso', () => {
    expect(statoAbbonamento(abb(), oggi)).toEqual({ nome: 'Valido', tono: 'cloro', valido: true });
  });
  it('scaduto è rosso (ferma), anche se la fine è stata allungata e poi passata', () => {
    expect(statoAbbonamento(abb({ al: '2026-10-31' }), oggi).tono).toBe('ferma');
    expect(statoAbbonamento(abb({ al: '2026-10-31', alEffettivo: '2026-11-15' }), oggi).nome).toBe('Valido');
  });
  it('sospeso è warn e vince su tutto; non iniziato è neutro', () => {
    expect(statoAbbonamento(abb({ sospesoOggi: true, al: '2026-01-01' }), oggi)).toEqual({ nome: 'Sospeso', tono: 'warn', valido: false });
    expect(statoAbbonamento(abb({ dal: '2026-12-01' }), oggi)).toEqual({ nome: 'Non iniziato', tono: '', valido: false });
  });
  it('un carnet senza ingressi è esaurito (rosso)', () => {
    expect(statoAbbonamento(abb({ tipo: 'CARNET', al: null, residui: 0 }), oggi)).toEqual({ nome: 'Esaurito', tono: 'ferma', valido: false });
    expect(statoAbbonamento(abb({ tipo: 'CARNET', al: null, residui: 3 }), oggi).valido).toBe(true);
  });
});

describe('altri stati', () => {
  it('braccialetto: attivo cloro, smarrito warn, il resto neutro', () => {
    expect(STATO_BRACCIALETTO.ATTIVO.tono).toBe('cloro');
    expect(STATO_BRACCIALETTO.SMARRITO.tono).toBe('warn');
    expect(STATO_BRACCIALETTO.DISATTIVATO.tono).toBe('');
    expect(STATO_BRACCIALETTO.RESTITUITO.nome).toBe('Riconsegnato');
  });
  it('certificato e tesseramento scaduti sono rossi', () => {
    expect(statoCertificato({ valido: true })).toEqual({ nome: 'Valido', tono: 'cloro' });
    expect(statoCertificato({ valido: false }).tono).toBe('ferma');
    // segnato «non più valido» dal medico: rosso come «Scaduto», con la data
    expect(statoCertificato({ valido: false, nonValidoDal: '2026-12-03' }, '2026-12-10')).toEqual({ nome: 'Non più valido dal 03/12/2026', tono: 'ferma' });
    expect(statoCertificato({ valido: true, nonValidoDal: '2026-12-03' }, '2026-12-01').tono).toBe('warn');
    expect(statoTesseramento({ valido: false, dal: '2025-09-01' }, oggi)).toEqual({ nome: 'Scaduto', tono: 'ferma' });
    expect(statoTesseramento({ valido: false, dal: '2027-09-01' }, oggi)).toEqual({ nome: 'Non iniziato', tono: '' });
  });
  it('la quota: nessuna pillola senza importo, pagata cloro, da pagare warn', () => {
    expect(statoQuota({ importo: null, pagatoIl: null }, '')).toBeNull();
    expect(statoQuota({ importo: 0, pagatoIl: null }, '')).toBeNull();
    expect(statoQuota({ importo: 35, pagatoIl: '2026-10-01' }, '01/10/2026')).toEqual({ nome: 'Quota pagata il 01/10/2026', tono: 'cloro' });
    expect(statoQuota({ importo: 35, pagatoIl: null }, '')).toEqual({ nome: 'Quota da pagare', tono: 'warn' });
  });
  it('consenso: sì cloro, manca (solo se obbligatorio) warn, no neutro', () => {
    expect(statoConsenso(true, true).nome).toBe('Sì');
    expect(statoConsenso(false, true)).toEqual({ nome: 'Manca', tono: 'warn' });
    expect(statoConsenso(false, false)).toEqual({ nome: 'No', tono: '' });
  });
});

describe('rimborso del recesso', () => {
  it('una riga corta con la destinazione; il calcolo va a parte', () => {
    expect(testoRimborso({ importo: 50, modo: 'BORSELLINO' })).toBe(`Rimborso di 50${NB}€ nel borsellino`);
    expect(testoRimborso({ importo: 50, modo: 'DENARO' })).toBe(`Rimborso di 50${NB}€ in denaro`);
    expect(testoRimborso({ importo: 12.5, modo: 'A_SCELTA' })).toBe(`Rimborso di 12,50${NB}€`);
    expect(testoRimborso({ importo: 0, modo: 'BORSELLINO' })).toBe('Niente da rimborsare');
    expect(testoRimborso(undefined)).toBe('Niente da rimborsare');
    // il calcolo non è arrivato (errore di rete): non si dice «niente da rimborsare»
    expect(testoRimborso(null)).toBe('Rimborso non calcolato: riprova');
    expect(calcoloRimborso({ percentuale: 50, base: 100 })).toBe(`50 % di 100${NB}€ pagati`);
    expect(calcoloRimborso({ percentuale: 12.5, base: 100 })).toBe(`12,5 % di 100${NB}€ pagati`);
  });
});

describe('conAvvisoAggiornamento', () => {
  it('se la scheda si è aggiornata resta il «fatto»', () => {
    expect(conAvvisoAggiornamento('Ricarica di 5 €: 25 crediti.', true)).toBe('Ricarica di 5 €: 25 crediti.');
  });
  it('se no, sotto il «fatto» c\'è una riga di avviso: la ricarica è registrata, la pagina no', () => {
    expect(conAvvisoAggiornamento('Ricarica di 5 €: 25 crediti.', false)).toBe('Ricarica di 5 €: 25 crediti.\nNon riesco ad aggiornare la scheda: ricarica la pagina.');
  });
});

describe('testi dei fogli', () => {
  it('nomeAbbonamento: il corso o il carnet', () => {
    expect(nomeAbbonamento({ tipo: 'CORSO', corso: 'Nuoto base', ingressi: null })).toBe('Nuoto base');
    expect(nomeAbbonamento({ tipo: 'CARNET', corso: null, ingressi: 10 })).toBe('Carnet 10 ingressi');
  });
  it('giorniTesto e giorniTra (estremi compresi)', () => {
    expect(giorniTesto(1)).toBe('un giorno');
    expect(giorniTesto(14)).toBe('14 giorni');
    expect(giorniTra('2026-11-01', '2026-11-14')).toBe(14);
    expect(giorniTra('2026-11-01', '2026-11-01')).toBe(1);
  });
  it('testoRestituzione: senza regola si allunga, poi per modo', () => {
    const s = { dal: '2026-11-01', al: '2026-11-14' };
    expect(testoRestituzione(s, null).riga).toBe('La scadenza si allunga di 14 giorni.');
    const r = { modo: 'NESSUNA', giorniRestituiti: 0, importo: 0, perche: 'Senza certificato.' } as never;
    expect(testoRestituzione(s, r)).toEqual({ riga: 'Non si restituisce niente.', perche: 'Senza certificato.' });
    expect(testoRestituzione(s, { modo: 'ALLUNGA', giorniRestituiti: 7, importo: 0 } as never).riga).toContain("si allunga di altrettanto");
    expect(testoRestituzione(s, { modo: 'BORSELLINO', giorniRestituiti: 7, importo: 20 } as never).riga).toContain('nel borsellino');
    expect(testoRestituzione(s, { modo: 'A_SCELTA', giorniRestituiti: 1, importo: 5 } as never).riga).toBe('Si restituiscono un giorno: il cliente sceglie come.');
  });
  it('scelteRiconsegna: segue le regole; i crediti solo con l\'ultimo braccialetto; sul braccialetto vanno letti', () => {
    expect(scelteRiconsegna(null, true, false, 'm1')).toEqual({ cauzione: 'DENARO', crediti: true, modoCrediti: 'BORSELLINO', metodoId: 'm1', saldoChip: 'letto' });
    expect(scelteRiconsegna({ cauzioneRiconsegna: 'BORSELLINO', creditiRiconsegna: true } as never, false, true, '')).toMatchObject({ cauzione: 'BORSELLINO', crediti: false, modoCrediti: 'BORSELLINO', saldoChip: 'da_leggere' });
    expect(scelteRiconsegna({ cauzioneRiconsegna: 'A_SCELTA', creditiRiconsegna: false } as never, true, false, '').crediti).toBe(false);
  });
});

describe('colori dei riquadri del riassunto', () => {
  it('da pagare: scaduto rosso, da pagare ambra, niente neutro', () => {
    expect(tonoDaPagare(conto(80, 30))).toBe('ferma');
    expect(tonoDaPagare(conto(80, 0))).toBe('warn');
    expect(tonoDaPagare(conto(0, 0))).toBe('');
  });
  it('da pagare con i figli: solo debiti dei figli è ambra', () => {
    expect(tonoDaPagare(conto(0, 0, [[40, 0]]))).toBe('warn');
  });
  it('da pagare con i figli: debiti misti sommati, ambra se nulla è scaduto', () => {
    expect(tonoDaPagare(conto(20, 0, [[40, 0], [10, 0]]))).toBe('warn');
    expect(daPagareConFigli(conto(20, 0, [[40, 0], [10, 0]]))).toEqual({ daPagare: 70, scaduto: 0, deiFigli: 50 });
  });
  it('da pagare con i figli: lo scaduto di un figlio rende rosso', () => {
    expect(tonoDaPagare(conto(20, 0, [[40, 15]]))).toBe('ferma');
    expect(daPagareConFigli(conto(0, 0, [[40, 15]]))).toEqual({ daPagare: 40, scaduto: 15, deiFigli: 40 });
  });
  it('da pagare con i figli: senza debiti dei figli resta neutro', () => {
    expect(tonoDaPagare(conto(0, 0, [[0, 0]]))).toBe('');
    expect(daPagareConFigli(null)).toEqual({ daPagare: 0, scaduto: 0, deiFigli: 0 });
  });
  it('da pagare: tutori e fratelli non si sommano (neanche per il colore)', () => {
    const c = conto(20, 0, [[260, 0], [100, 50, 'TUTORE'], [30, 30, 'FRATELLO']]);
    expect(daPagareConFigli(c)).toEqual({ daPagare: 280, scaduto: 0, deiFigli: 260 });
    expect(tonoDaPagare(c)).toBe('warn');
    // il figlio di un genitore, visto dal figlio: il tutore ha debiti ma il suo «Da pagare» resta il suo
    expect(daPagareConFigli(conto(15, 0, [[500, 200, 'TUTORE']]))).toEqual({ daPagare: 15, scaduto: 0, deiFigli: 0 });
    expect(tonoDaPagare(conto(0, 0, [[500, 200, 'TUTORE'], [10, 10, 'FRATELLO']]))).toBe('');
  });
  it('da pagare: il conto non è arrivato, neutro', () => {
    expect(tonoDaPagare(null)).toBe('');
    expect(tonoDaPagare(undefined)).toBe('');
  });
  it('braccialetto smarrito è ambra, con o senza abbonamento', () => {
    expect(tonoBraccialetto('SMARRITO', false)).toBe('warn');
    expect(tonoBraccialetto('SMARRITO', true)).toBe('warn');
  });
  it('senza braccialetto è ambra solo con un abbonamento attivo', () => {
    expect(tonoBraccialetto(null, true)).toBe('warn');
    expect(tonoBraccialetto(undefined, true)).toBe('warn');
    expect(tonoBraccialetto(null, false)).toBe('');
  });
  it('braccialetto attivo è neutro, anche con un abbonamento', () => {
    expect(tonoBraccialetto('ATTIVO', true)).toBe('');
    expect(tonoBraccialetto('ATTIVO', false)).toBe('');
  });
});

describe('abbonamentoNonFinito (per il braccialetto)', () => {
  it('valido oggi conta', () => expect(abbonamentoNonFinito(abb(), oggi)).toBe(true));
  it('futuro (inizia dopo oggi) conta', () => expect(abbonamentoNonFinito(abb({ dal: '2026-12-01' }), oggi)).toBe(true));
  it('sospeso oggi non conta', () => expect(abbonamentoNonFinito(abb({ sospesoOggi: true }), oggi)).toBe(false));
  it('scaduto non conta, nemmeno se la fine allungata è passata', () => {
    expect(abbonamentoNonFinito(abb({ al: '2026-10-31' }), oggi)).toBe(false);
    expect(abbonamentoNonFinito(abb({ al: '2026-10-31', alEffettivo: '2026-11-05' }), oggi)).toBe(false);
  });
  it('carnet esaurito non conta, con ingressi residui sì', () => {
    expect(abbonamentoNonFinito(abb({ tipo: 'CARNET', al: null, residui: 0 }), oggi)).toBe(false);
    expect(abbonamentoNonFinito(abb({ tipo: 'CARNET', al: null, residui: 3 }), oggi)).toBe(true);
  });
});

describe('note dei riquadri (importi sempre con due decimali)', () => {
  it('notaFigli: «di cui 260,00 € dei figli»', () => expect(notaFigli(260)).toBe(`di cui 260,00${NB}€ dei figli`));
  it('da pagare: il conto non è arrivato, nota vuota', () => expect(notaDaPagare(null)).toEqual({ nota: '' }));
  it('da pagare: niente o solo il proprio, «In regola» o «Da registrare»', () => {
    expect(notaDaPagare(conto(0, 0))).toEqual({ nota: 'In regola' });
    expect(notaDaPagare(conto(80, 0))).toEqual({ nota: 'Da registrare' });
  });
  it('da pagare: i figli prendono il posto di «Da registrare»', () => {
    expect(notaDaPagare(conto(20, 0, [[260, 0]]))).toEqual({ nota: `di cui 260,00${NB}€ dei figli` });
    expect(notaDaPagare(conto(20, 0, [[260, 0, 'TUTORE']]))).toEqual({ nota: 'Da registrare' });
  });
  it('da pagare: con lo scaduto la nota è lo scaduto e quella dei figli va nel title', () => {
    expect(notaDaPagare(conto(80, 30))).toEqual({ nota: `30,00${NB}€ scaduti`, title: undefined });
    expect(notaDaPagare(conto(20, 30, [[260, 0]]))).toEqual({ nota: `30,00${NB}€ scaduti`, title: `di cui 260,00${NB}€ dei figli` });
  });
  it('credito: con credito nel conto «+ 20,00 € nel conto», senza «Nel borsellino»; la scadenza va nel title', () => {
    expect(notaCredito(20)).toEqual({ nota: `+ 20,00${NB}€ nel conto`, title: undefined });
    expect(notaCredito(12.5, { importo: 10, data: '2026-12-31' }).nota).toBe(`+ 12,50${NB}€ nel conto`);
    expect(notaCredito(12.5, { importo: 10, data: '2026-12-31' }).title).toContain('in scadenza');
    expect(notaCredito(0).nota).toBe('Nel borsellino');
    expect(notaCredito(undefined).nota).toBe('Nel borsellino');
    // senza credito nel conto resta l'avviso di scadenza del borsellino
    expect(notaCredito(0, { importo: 10, data: '2026-12-31', saldo: 30 }).nota).toBe(`10,00${NB}€ in scadenza`);
    expect(notaCredito(0, { importo: 30, data: '2026-12-31', saldo: 30 }).nota).toBe('In scadenza');
    expect(notaCredito(0, { importo: 10, data: '2026-12-31', saldo: 30 }).title).toBe(`10,00${NB}€ in scadenza il 31/12/2026`);
  });
});

describe('haDaPagare', () => {
  const addebito = (stato: string) => ({ stato }) as never;
  it('conto non arrivato o senza addebiti aperti: niente da pagare', () => {
    expect(haDaPagare(null)).toBe(false);
    expect(haDaPagare({ addebiti: [addebito('PAGATO'), addebito('ANNULLATO'), addebito('CREDITO')], famiglia: [] })).toBe(false);
  });
  it('un addebito da pagare o scaduto, suo o di un familiare', () => {
    expect(haDaPagare({ addebiti: [addebito('DA_PAGARE')], famiglia: [] })).toBe(true);
    expect(haDaPagare({ addebiti: [addebito('SCADUTO')], famiglia: [] })).toBe(true);
    expect(haDaPagare({ addebiti: [], famiglia: [{ legame: 'ASSISTITO', aperti: [addebito('DA_PAGARE')] } as never] })).toBe(true);
    expect(haDaPagare({ addebiti: [], famiglia: [{ legame: 'ASSISTITO', aperti: [] } as never] })).toBe(false);
  });
  it('stessa regola del riquadro: solo debiti dei figli, misti, scaduti dei figli', () => {
    const fam = (...stati: string[]) => ({ legame: 'ASSISTITO', aperti: stati.map(addebito) }) as never;
    expect(haDaPagare({ addebiti: [], famiglia: [fam('DA_PAGARE')] })).toBe(true);
    expect(haDaPagare({ addebiti: [addebito('PAGATO')], famiglia: [fam('DA_PAGARE'), fam()] })).toBe(true);
    expect(haDaPagare({ addebiti: [], famiglia: [fam('SCADUTO')] })).toBe(true);
  });
  it('tutori e fratelli non contano', () => {
    const altro = (legame: string) => ({ legame, aperti: [addebito('DA_PAGARE')] }) as never;
    expect(haDaPagare({ addebiti: [], famiglia: [altro('TUTORE'), altro('FRATELLO')] })).toBe(false);
  });
});
