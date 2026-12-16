import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PerPersona from './PerPersona.svelte';
import type { PersonaStaff, Postazione, Turno } from '../../lib/api';

/** Brief «Audit UI/UX Ondata 3» §1.4 e §2: chip «Per mansione», gruppi collassabili. Persone inventate. */
const giorni = ['2100-03-01', '2100-03-02', '2100-03-03', '2100-03-04', '2100-03-05', '2100-03-06', '2100-03-07'];
const persone: PersonaStaff[] = [
  { id: 'p1', nome: 'Alberto Prova', sesso: 'M' },
  { id: 'p2', nome: 'Benedetta Prova', sesso: 'F' },
  { id: 'p3', nome: 'Carlo Prova', sesso: 'M' },
  { id: 'p4', nome: 'Dora Prova', sesso: 'F' },
  { id: 'p5', nome: 'Ennio Prova', sesso: 'M' },
];
const postazioni: Postazione[] = [
  { id: 'x1', nome: 'Vasca grande', mansione: 'Bagnino', impiantoId: 'i1' },
  { id: 'x2', nome: 'Reception', mansione: 'Segreteria', impiantoId: 'i1' },
  { id: 'x3', nome: 'Corsia 1', mansione: 'Istruttore', impiantoId: 'i1' },
];
let n = 0;
const turno = (personaId: string | null, mansione: string, postazione: string, postazioneId: string, giorno = 0): Turno => ({
  id: `t${++n}`, data: giorni[giorno], inizio: '09:00', fine: '11:00', ore: 2, impiantoId: 'i1', postazioneId, mansione, postazione,
  stato: 'PIANIFICATO', note: null, persona: personaId ? { id: personaId, nome: persone.find((p) => p.id === personaId)!.nome } : null,
});
const bagnino = (p: string, g = 0) => turno(p, 'Bagnino', 'Vasca grande', 'x1', g);
const segreteria = (p: string, g = 0) => turno(p, 'Segreteria', 'Reception', 'x2', g);
const istruttore = (p: string, g = 0) => turno(p, 'Istruttore', 'Corsia 1', 'x3', g);

function monta(turni: Turno[], personale = persone) {
  return render(PerPersona, { props: { giorni, turni, personale, postazioni, assegna: vi.fn(async () => true as const) } });
}
const chip = () => screen.getByRole('button', { name: 'Per mansione' });
const intestazioni = () => screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-expanded') && /Bagnino|Istruttore|Segreteria|Senza turni/.test(b.textContent ?? ''));
const intest = (nome: RegExp | string) => intestazioni().find((b) => (typeof nome === 'string' ? b.textContent!.includes(nome) : nome.test(b.textContent!)))!;
const compare = (nome: string) => screen.queryByText(nome, { exact: false }) !== null;

afterEach(() => { cleanup(); localStorage.clear(); });

describe('PerPersona – «Per mansione»', () => {
  it('il chip esiste, è spento di default (aria-pressed false) e non ci sono intestazioni di gruppo', () => {
    monta([bagnino('p1'), segreteria('p2')]);
    expect(chip()).toHaveAttribute('aria-pressed', 'false');
    expect(intestazioni()).toHaveLength(0);
  });

  it('cliccando il chip diventa aria-pressed true e compaiono i gruppi; un secondo clic li toglie', async () => {
    monta([bagnino('p1'), segreteria('p2')]);
    await fireEvent.click(chip());
    expect(chip()).toHaveAttribute('aria-pressed', 'true');
    expect(intestazioni().length).toBeGreaterThan(0);
    await fireEvent.click(chip());
    expect(chip()).toHaveAttribute('aria-pressed', 'false');
    expect(intestazioni()).toHaveLength(0);
  });

  it('i gruppi sono in ordine alfabetico e «Senza turni questa settimana» è sempre ultimo', async () => {
    // p3 e p4 senza turni; mansioni Segreteria (p2), Bagnino (p1), Istruttore (p5)
    monta([segreteria('p2'), bagnino('p1'), istruttore('p5')]);
    await fireEvent.click(chip());
    const nomi = intestazioni().map((b) => b.textContent!);
    const ordine = ['Bagnino', 'Istruttore', 'Segreteria', 'Senza turni questa settimana'].map((m) => nomi.findIndex((t) => t.includes(m)));
    expect(ordine.every((i) => i >= 0)).toBe(true);
    expect(ordine).toEqual([...ordine].sort((a, b) => a - b));
    expect(nomi.at(-1)).toContain('Senza turni questa settimana');
  });

  it('il conteggio nell\'intestazione è il numero di persone del gruppo', async () => {
    // Bagnino: p1, p2 ; Segreteria: p3 ; senza turni: p4, p5
    monta([bagnino('p1'), bagnino('p2'), segreteria('p3')]);
    await fireEvent.click(chip());
    expect(intest('Bagnino').textContent).toMatch(/\b2\b/);
    expect(intest('Segreteria').textContent).toMatch(/\b1\b/);
    expect(intest('Senza turni').textContent).toMatch(/\b2\b/);
  });

  it('chi ha più turni in una mansione finisce in quella prevalente', async () => {
    // p1: 3 turni da bagnino e 1 di segreteria -> Bagnino. p2 solo segreteria, così il gruppo Segreteria esiste.
    monta([bagnino('p1', 0), bagnino('p1', 1), bagnino('p1', 2), segreteria('p1', 3), segreteria('p2', 0)]);
    await fireEvent.click(chip());
    const gruppoB = intest('Bagnino');
    const gruppoS = intest('Segreteria');
    expect(gruppoB.textContent).toMatch(/\b1\b/);
    expect(gruppoS.textContent).toMatch(/\b1\b/);
    // comprimendo Bagnino sparisce p1 ma non p2
    await fireEvent.click(gruppoB);
    expect(compare('Alberto Prova')).toBe(false);
    expect(compare('Benedetta Prova')).toBe(true);
  });

  it('chi non ha turni va in «Senza turni questa settimana»', async () => {
    monta([bagnino('p1')]);
    await fireEvent.click(chip());
    const senza = intest('Senza turni');
    expect(senza.textContent).toMatch(/\b4\b/);
    await fireEvent.click(senza);
    expect(compare('Benedetta Prova')).toBe(false);
    expect(compare('Dora Prova')).toBe(false);
    expect(compare('Alberto Prova')).toBe(true);
  });

  it('aria-expanded parte true; un clic comprime (false) e solo le righe di quel gruppo spariscono', async () => {
    monta([bagnino('p1'), segreteria('p2'), istruttore('p3')]);
    await fireEvent.click(chip());
    const b = intest('Bagnino');
    expect(b).toHaveAttribute('aria-expanded', 'true');
    expect(compare('Alberto Prova')).toBe(true);
    await fireEvent.click(b);
    expect(intest('Bagnino')).toHaveAttribute('aria-expanded', 'false');
    expect(compare('Alberto Prova')).toBe(false);
    // gli altri gruppi restano visibili ed espansi
    expect(compare('Benedetta Prova')).toBe(true);
    expect(compare('Carlo Prova')).toBe(true);
    expect(compare('Dora Prova')).toBe(true);
    expect(intest('Segreteria')).toHaveAttribute('aria-expanded', 'true');
    // e si riespande
    await fireEvent.click(intest('Bagnino'));
    expect(intest('Bagnino')).toHaveAttribute('aria-expanded', 'true');
    expect(compare('Alberto Prova')).toBe(true);
  });
});
