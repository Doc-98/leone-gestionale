import { describe, expect, it } from 'vitest';
import type { PersonaStaff, Postazione } from './api';
import { ammessa, anteprima, candidati, gruppi, nomeCorto, nomeNuovaPostazione, nomiBrevi, orePerPersona, postazioneBreve, resterannoScoperti, riepilogoSettimanaTipo, senzaPostazione, turniNuovi, sottoSettimana, titoloTurno, tonoScoperti, testoPostazioneEliminata, type TurnoBreve } from './gestione';

const post = (id: string, nome: string, mansione = 'Assistente spogliatoio', soloSesso: 'M' | 'F' | null = null): Postazione =>
  ({ id, nome, mansione, impiantoId: 'i', soloSesso });
const M1 = post('m1', 'Spogliatoio M · postazione 1', undefined, 'M');
const M2 = post('m2', 'Spogliatoio M · postazione 2', undefined, 'M');
const F1 = post('f1', 'Spogliatoio F · postazione 1', undefined, 'F');
const A = post('a', 'Atrio · tornelli', 'Assistente atrio');
const BAR = post('b', 'Bar', 'Barista');

const luca: PersonaStaff = { id: 'l', nome: 'Luca Bianchi', sesso: 'M' };
const paolo: PersonaStaff = { id: 'p', nome: 'Paolo Galli', sesso: 'M' };
const giulia: PersonaStaff = { id: 'g', nome: 'Giulia Conti', sesso: 'F' };
const t = (id: string, giorno: string, inizio: string, fine: string, postazioneId: string, persona: PersonaStaff | null): TurnoBreve =>
  ({ id, giorno, inizio, fine, postazioneId, persona });

describe('gestione turni', () => {
  it('raggruppa le postazioni per area', () => {
    const g = gruppi([M1, M2, F1, A, BAR]);
    expect(g.map((x) => [x.nome, x.area, x.righe.map((r) => r.etichetta)])).toEqual([
      ['Spogliatoio M', 'm', ['Postazione 1', 'Postazione 2']],
      ['Spogliatoio F', 'f', ['Postazione 1']],
      ['Atrio', 'a', ['Tornelli']],
      ['Barista', 'x', ['Bar']],
    ]);
    expect(nomeNuovaPostazione(g[0])).toBe('Spogliatoio M · postazione 3');
  });

  it('nomi corti e postazioni riservate', () => {
    expect(nomeCorto('Giulia Conti')).toBe('Giulia C.');
    expect(nomeCorto('Wei')).toBe('Wei');
    expect(ammessa(F1, giulia)).toBe(true);
    expect(ammessa(F1, luca)).toBe(false);
    expect(ammessa(F1, { sesso: null })).toBe(false);
    expect(ammessa(A, luca)).toBe(true);
  });

  it('candidati: solo chi è ammesso, prima i liberi dal meno carico', () => {
    const turni = [
      t('1', 'lun', '16:00', '20:00', 'm1', null),
      t('2', 'lun', '15:00', '17:00', 'a', paolo),
      t('3', 'mar', '16:00', '19:00', 'm2', luca),
    ];
    const c = candidati(turni[0], M1, [giulia, paolo, luca], turni);
    expect(c.map((x) => x.persona.nome)).toEqual(['Luca Bianchi', 'Paolo Galli']);
    expect(c[0].occupato).toBeUndefined();
    expect(c[1].occupato?.id).toBe('2');
    expect(orePerPersona(turni).get('l')).toMatchObject({ ore: 3, turni: 1 });
  });
});

describe('anteprima della generazione', () => {
  it('toglie chiusure e turni già presenti', async () => {
    const { anteprima, aperto } = await import('./gestione');
    expect(aperto('16:00', '20:00', [{ inizio: '18:00', fine: '23:59' }])).toEqual(['16:00', '18:00']);
    expect(aperto('09:00', '13:00', [{ inizio: '00:00', fine: '10:00' }])).toEqual(['10:00', '13:00']);
    expect(aperto('09:00', '13:00', [{ inizio: '00:00', fine: '23:59' }])).toBeNull();
    // lun 7 e mar 8 giugno 2027
    const righe = [
      { postazioneId: 'm1', giornoSettimana: 1, inizio: '16:00:00', fine: '20:00:00', persona: null },
      { postazioneId: 'm1', giornoSettimana: 2, inizio: '16:00:00', fine: '20:00:00', persona: { id: 'l', nome: 'Luca' } },
      { postazioneId: 'm2', giornoSettimana: 2, inizio: '16:00:00', fine: '19:00:00', persona: { id: 'p', nome: 'Paolo' } },
    ];
    const a = anteprima(righe, ['2027-06-07', '2027-06-08', '2027-06-14', '2027-06-15'],
      [{ titolo: 'Chiuso', data: '2027-06-07', dataFine: null, inizio: '00:00:00', fine: '23:59:00' },
       { titolo: 'Ridotto', data: '2027-06-08', dataFine: null, inizio: '18:00:00', fine: '23:59:00' }],
      [{ postazioneId: 'm1', data: '2027-06-15', inizio: '16:00:00', fine: '20:00:00' }, { postazioneId: 'm2', data: '2027-06-15', inizio: '16:00:00', fine: '19:00:00' }]);
    expect(a.giorni.map((g) => [g.nuovi, g.stato])).toEqual([[0, 'chiuso'], [2, 'ridotto'], [1, ''], [0, 'gia']]);
    expect(a).toMatchObject({ nuovi: 3, ore: 8, scoperti: 1, chiusure: ['Chiuso', 'Ridotto'] });
  });
});

describe('postazioneBreve', () => {
  it('area e numero per le postazioni numerate', () => {
    expect(postazioneBreve('Spogliatoio piccoli · Postazione 5')).toBe('Piccoli · 5');
    expect(postazioneBreve('Spogliatoio M · postazione 4')).toBe('Maschile · 4');
    expect(postazioneBreve('Spogliatoio F · postazione 12')).toBe('Femminile · 12');
    expect(postazioneBreve('Spogliatoio maschile · Postazione 1')).toBe('Maschile · 1');
    expect(postazioneBreve('Tornelli · postazione 2')).toBe('Tornelli · 2');
  });
  it('altrimenti resta il testo dopo il punto, senza indovinare', () => {
    expect(postazioneBreve('Spogliatoio piccoli · Phon 2')).toBe('Phon 2');
    expect(postazioneBreve('Atrio · Cassa 1')).toBe('Cassa 1');
    expect(postazioneBreve('Atrio · ingresso')).toBe('Ingresso');
    expect(postazioneBreve('Spogliatoio M · Phon')).toBe('Phon');
  });
  it('mai da pezzi di parola, mai vuoto', () => {
    expect(postazioneBreve('Reception 3')).toBe('Reception 3');
    expect(postazioneBreve('Sala corso 2025')).toBe('Sala corso 2025');
    expect(postazioneBreve('Mansarda · Postazione 2')).toBe('Postazione 2');
    expect(postazioneBreve('Reception')).toBe('Reception');
    expect(postazioneBreve('Atrio · ')).toBe('Atrio · ');
    expect(postazioneBreve('')).toBe('');
  });
});

describe('nomiBrevi', () => {
  it('se due postazioni diverse hanno lo stesso breve, per quelle resta il nome intero', () => {
    const breve = nomiBrevi(['Spogliatoio M · Phon', 'Spogliatoio F · Phon', 'Spogliatoio piccoli · Postazione 2', 'Atrio · Cassa 1']);
    expect(breve('Spogliatoio M · Phon')).toBe('Spogliatoio M · Phon');
    expect(breve('Spogliatoio F · Phon')).toBe('Spogliatoio F · Phon');
    expect(breve('Spogliatoio piccoli · Postazione 2')).toBe('Piccoli · 2');
    expect(breve('Atrio · Cassa 1')).toBe('Cassa 1');
  });
  it('la stessa postazione ripetuta non è un doppione', () => {
    const breve = nomiBrevi(['Spogliatoio M · Phon', 'Spogliatoio M · Phon']);
    expect(breve('Spogliatoio M · Phon')).toBe('Phon');
  });
});

describe('turni di una postazione eliminata (ADR 0030)', () => {
  it('senzaPostazione: solo con postazioneId nullo', () => {
    expect(senzaPostazione({ postazioneId: null })).toBe(true);
    expect(senzaPostazione({ postazioneId: 'm1' })).toBe(false);
  });
  it('il testo dice il nome copiato e che il turno resta com\'era', () => {
    expect(testoPostazioneEliminata('Spogliatoio M · Postazione 3')).toBe("La postazione «Spogliatoio M · Postazione 3» è stata eliminata: il turno resta nello storico com'era.");
  });
  it('le ore per persona contano anche il turno senza postazione', () => {
    const m = orePerPersona([t('1', '2026-11-02', '16:00', '19:00', 'm1', luca), { ...t('2', '2026-11-03', '16:00', '18:00', 'm1', luca), postazioneId: null }]);
    expect(m.get('l')?.ore).toBe(5);
  });
  it('anteprima: un turno esistente senza postazione non blocca nessuna riga', () => {
    const righe = [{ postazioneId: 'm1', giornoSettimana: 1, inizio: '16:00', fine: '19:00', persona: null }];
    const a = anteprima(righe, ['2026-11-02'], [], [{ postazioneId: null, data: '2026-11-02', inizio: '16:00', fine: '19:00' }]);
    expect(a.nuovi).toBe(1);
  });
});

describe('la riga della settimana e il riquadro «Scoperti»', () => {
  it('sottoSettimana: sul telefono senza le ore, gli scoperti solo se ce ne sono', () => {
    expect(sottoSettimana(12, 38, 2, false)).toBe('12 turni · 38 h · 2 scoperti');
    expect(sottoSettimana(1, 3, 0, false)).toBe('1 turno · 3 h');
    expect(sottoSettimana(12, 38, 1, true)).toBe('12 turni · 1 scoperto');
  });
  it('tonoScoperti: neutro a zero e mentre carica, t-ferma sopra zero', () => {
    expect(tonoScoperti(0, false)).toBe('');
    expect(tonoScoperti(3, true)).toBe('');
    expect(tonoScoperti(3, false)).toBe('t-ferma');
  });
});

describe('titoloTurno', () => {
  it('ha verbo e oggetto: assegna se è scoperto, modifica se ha qualcuno, vedi se la postazione non c\'è più', () => {
    expect(titoloTurno(null)).toBe('Nuovo turno');
    expect(titoloTurno({ data: '2026-11-17', persona: null, postazioneId: 'm1' })).toBe('Assegna il turno di mar 17/11');
    expect(titoloTurno({ data: '2026-11-17', persona: { id: 'l', nome: 'Luca Bianchi' }, postazioneId: 'm1' })).toBe('Modifica il turno di mar 17/11');
    expect(titoloTurno({ data: '2026-11-17', persona: null, postazioneId: null })).toBe('Vedi il turno di mar 17/11');
  });
});

describe('Settimana tipo: riga corta e plurali', () => {
  it('«65 turni · 258,83 h a settimana · 2 senza nessuno»; stretta senza «a settimana»', () => {
    expect(riepilogoSettimanaTipo(65, 258.83, 2)).toBe('65 turni · 258,83 h a settimana · 2 senza nessuno');
    expect(riepilogoSettimanaTipo(65, 258.83, 2, true)).toBe('65 turni · 258,83 h · 2 senza nessuno');
    expect(riepilogoSettimanaTipo(1, 3, 0)).toBe('1 turno · 3 h a settimana · 0 senza nessuno');
  });
  it('turni nuovi e «resteranno scoperti» al singolare e al plurale', () => {
    expect(turniNuovi(1)).toBe('1 turno nuovo');
    expect(turniNuovi(9)).toBe('9 turni nuovi');
    expect(resterannoScoperti(1)).toBe('1 resterà scoperto');
    expect(resterannoScoperti(3)).toBe('3 resteranno scoperti');
  });
});
