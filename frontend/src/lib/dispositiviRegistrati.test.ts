import { describe, expect, it } from 'vitest';
import {
  contaModificheSicurezza,
  etichettaCertificato,
  etichettaStatoDispositivo,
  filtraDispositivi,
  formattaCodiceAbbinamento,
  giornoBreve,
  leggiCodiceDaHash,
  normalizzaCodiceAbbinamento,
  orarioTurno,
  urlAbbinamento,
} from './dispositiviRegistrati';
import type { DispositivoRegistrato } from './api';

const base = (over: Partial<DispositivoRegistrato>): DispositivoRegistrato => ({
  id: '1',
  nome: 'Tablet atrio',
  postazione: 'Atrio ingresso',
  impiantoId: null,
  impiantoNome: null,
  stato: 'ATTIVO',
  codiceScadeIl: null,
  creatoIl: '2026-12-01T09:00:00Z',
  abbinatoIl: '2026-12-01T09:05:00Z',
  ultimoUsoIl: '2026-12-14T09:00:00Z',
  revocatoIl: null,
  motivoRevoca: null,
  eQuestoDispositivo: false,
  ...over,
});

describe('dispositiviRegistrati', () => {
  it('normalizza e formatta i codici di abbinamento', () => {
    expect(normalizzaCodiceAbbinamento('k7m4 - p9x2')).toBe('K7M4P9X2');
    expect(formattaCodiceAbbinamento('k7m4p9x2')).toBe('K7M4-P9X2');
    expect(formattaCodiceAbbinamento('k7m')).toBe('K7M');
  });

  it('costruisce e legge il link di abbinamento dall hash', () => {
    const url = urlAbbinamento('k7m4p9x2', 'https://demo.leone/');
    expect(url).toBe('https://demo.leone/#/registra-dispositivo?codice=K7M4-P9X2');
    expect(leggiCodiceDaHash('#/registra-dispositivo?codice=k7m4p9x2')).toBe('K7M4-P9X2');
    expect(leggiCodiceDaHash('#/mio-account?abbina=a2b3-c4d5')).toBe('A2B3-C4D5');
    expect(leggiCodiceDaHash('#/mio-account')).toBe('');
  });

  it('filtra dispositivi per stato e testo senza accenti né maiuscole', () => {
    const lista = [
      base({ id: '1', nome: 'Tablet atrio', stato: 'ATTIVO', impiantoNome: 'Piscina' }),
      base({ id: '2', nome: 'PC segreteria', postazione: 'Banco 1', stato: 'IN_ATTESA' }),
      base({ id: '3', nome: 'Tablet vecchio', stato: 'REVOCATO' }),
    ];
    expect(filtraDispositivi(lista, '', 'TUTTI')).toHaveLength(3);
    expect(filtraDispositivi(lista, '', 'ATTIVI').map((d) => d.id)).toEqual(['1', '2']);
    expect(filtraDispositivi(lista, '', 'REVOCATI').map((d) => d.id)).toEqual(['3']);
    expect(filtraDispositivi(lista, 'banco 1', 'TUTTI').map((d) => d.id)).toEqual(['2']);
    expect(filtraDispositivi(lista, 'piscina tablet', 'ATTIVI').map((d) => d.id)).toEqual(['1']);
  });

  it('restituisce le etichette italiane di stati, certificati e orari', () => {
    expect(etichettaStatoDispositivo('ATTIVO')).toBe('Attivo');
    expect(etichettaStatoDispositivo('IN_ATTESA')).toBe('In attesa');
    expect(etichettaStatoDispositivo('REVOCATO')).toBe('Revocato');
    expect(etichettaCertificato('NON_VALIDO')).toBe('Non più valido');
    expect(giornoBreve(2)).toBe('mar');
    expect(orarioTurno('17:00:00', '17:45:00')).toBe('17:00–17:45');
  });

  it('conta le modifiche alle impostazioni di sicurezza per BarraSalva', () => {
    const s = { richiediDispositivoSchedaCompleta: false, durataCodiceOre: 1, bloccoInattivitaMinuti: 10 };
    expect(contaModificheSicurezza(s, { ...s })).toBe(0);
    expect(contaModificheSicurezza(s, { richiediDispositivoSchedaCompleta: true, durataCodiceOre: 1, bloccoInattivitaMinuti: 10 })).toBe(1);
    expect(contaModificheSicurezza(s, { richiediDispositivoSchedaCompleta: true, durataCodiceOre: 4, bloccoInattivitaMinuti: 10 })).toBe(2);
    expect(contaModificheSicurezza(s, { richiediDispositivoSchedaCompleta: true, durataCodiceOre: 4, bloccoInattivitaMinuti: 0 })).toBe(3);
  });
});
