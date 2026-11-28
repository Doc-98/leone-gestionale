import { describe, expect, it } from 'vitest';
import { ErroreApi } from './api';
import { calcoloRimborso, conAvvisoAggiornamento, STATO_BRACCIALETTO, statoAbbonamento, statoCertificato, statoConsenso, statoQuota, statoTesseramento, testoRimborso } from './scheda';

const NB = ' ';
const oggi = '2026-11-10';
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
