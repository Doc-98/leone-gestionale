import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PerPersona from './PerPersona.svelte';
import type { PersonaStaff, Postazione, Turno } from '../../lib/api';

afterEach(cleanup);

const giorni = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'];
const personale: PersonaStaff[] = [{ id: 'l', nome: 'Luca Bianchi', sesso: 'M' }];
const postazioni: Postazione[] = [{ id: 'm1', nome: 'Spogliatoio M · Postazione 1', mansione: 'Assistente spogliatoio', impiantoId: 'i' }];
const turno = (id: string, postazioneId: string | null, persona: Turno['persona']): Turno => ({
  id, data: '2026-11-03', inizio: '16:00', fine: '19:00', ore: 3, impiantoId: 'i', postazioneId, mansione: 'Assistente spogliatoio',
  postazione: postazioneId ? 'Spogliatoio M · Postazione 1' : 'Spogliatoio M · Postazione 9', stato: 'PIANIFICATO', note: null, persona,
});

describe('PerPersona', () => {
  it('un turno senza postazione compare con il nome copiato, come gli altri', () => {
    render(PerPersona, { props: { giorni, turni: [turno('t1', null, { id: 'l', nome: 'Luca Bianchi' })], personale, postazioni, assegna: vi.fn() } as never });
    expect(screen.getByText('Maschile · 9')).toBeInTheDocument();
    expect(screen.getByText('Spogliatoio M · Postazione 9')).toBeInTheDocument();
  });

  it('un turno scoperto senza postazione non si può scegliere per assegnarlo', () => {
    render(PerPersona, { props: { giorni, turni: [turno('t1', 'm1', null), turno('t2', null, null)], personale, postazioni, assegna: vi.fn() } as never });
    expect(screen.getAllByRole('button', { name: /^Scoperto:/ })).toHaveLength(1);
    expect(screen.getByText(/postazione eliminata/, { selector: '.sr' })).toBeInTheDocument();
  });

  it('scegliendo un turno scoperto compare «Annulla la scelta» (btn-sm), che toglie la scelta; niente X né «Lascia stare»', async () => {
    render(PerPersona, { props: { giorni, turni: [turno('t1', 'm1', null)], personale, postazioni, assegna: vi.fn() } as never });
    await fireEvent.click(screen.getByRole('button', { name: /^Scoperto:/ }));
    const annulla = screen.getByRole('button', { name: 'Annulla la scelta' });
    expect(annulla).toHaveClass('btn', 'btn-sm');
    expect(screen.queryByRole('button', { name: 'Lascia stare' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Chiudi il messaggio' })).toBeNull();
    await fireEvent.click(annulla);
    expect(screen.queryByRole('button', { name: 'Annulla la scelta' })).toBeNull();
  });

  it('mostra il messaggio della pagina solo se è per la card «persona»', () => {
    const { unmount } = render(PerPersona, { props: { giorni, turni: [], personale, postazioni, assegna: vi.fn(), messaggio: { dove: 'persona', tipo: 'err', testo: 'Non si può: prova.\nPuoi riprovare: tra poco.' } } as never });
    expect(screen.getByTestId('messaggio')).toBeInTheDocument();
    unmount();
    render(PerPersona, { props: { giorni, turni: [], personale, postazioni, assegna: vi.fn(), messaggio: { dove: 'pianta', tipo: 'err', testo: 'Altro.' } } as never });
    expect(screen.queryByTestId('messaggio')).toBeNull();
  });

  it('raggruppa lo staff per mansione prevalente in ordine alfabetico con «Senza turni» in fondo e sezioni collassabili', async () => {
    const staffCinque: PersonaStaff[] = [
      { id: 'p1', nome: 'Alberto Prova', sesso: 'M' },
      { id: 'p2', nome: 'Benedetta Prova', sesso: 'F' },
      { id: 'p3', nome: 'Carlo Prova', sesso: 'M' },
      { id: 'p4', nome: 'Dora Prova', sesso: 'F' },
      { id: 'p5', nome: 'Ennio Prova', sesso: 'M' },
    ];
    const postTre: Postazione[] = [
      { id: 'x1', nome: 'Vasca grande', mansione: 'Bagnino', impiantoId: 'i1' },
      { id: 'x2', nome: 'Reception', mansione: 'Segreteria', impiantoId: 'i1' },
      { id: 'x3', nome: 'Corsia 1', mansione: 'Istruttore', impiantoId: 'i1' },
    ];
    const tMansione = (id: string, pId: string, nome: string, mansione: string, postId: string, postNome: string, g = 0): Turno => ({
      id, data: giorni[g], inizio: '09:00', fine: '11:00', ore: 2, impiantoId: 'i1', postazioneId: postId, mansione, postazione: postNome,
      stato: 'PIANIFICATO', note: null, persona: { id: pId, nome },
    });
    // p1: 2 bagnino + 1 segreteria -> Bagnino; p2: Segreteria; p5: Istruttore; p3 e p4: senza turni
    const turni = [
      tMansione('m1', 'p1', 'Alberto Prova', 'Bagnino', 'x1', 'Vasca grande', 0),
      tMansione('m2', 'p1', 'Alberto Prova', 'Bagnino', 'x1', 'Vasca grande', 1),
      tMansione('m3', 'p1', 'Alberto Prova', 'Segreteria', 'x2', 'Reception', 2),
      tMansione('m4', 'p2', 'Benedetta Prova', 'Segreteria', 'x2', 'Reception', 0),
      tMansione('m5', 'p5', 'Ennio Prova', 'Istruttore', 'x3', 'Corsia 1', 0),
    ];
    render(PerPersona, { props: { giorni, turni, personale: staffCinque, postazioni: postTre, assegna: vi.fn() } as never });

    const chip = screen.getByRole('button', { name: 'Per mansione' });
    const intestazioni = () => screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-expanded') && /Bagnino|Istruttore|Segreteria|Senza turni/.test(b.textContent ?? ''));

    expect(chip).toHaveAttribute('aria-pressed', 'false');
    expect(intestazioni()).toHaveLength(0);

    await fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');

    const nomi = intestazioni().map((b) => b.textContent!);
    const ordine = ['Bagnino', 'Istruttore', 'Segreteria', 'Senza turni questa settimana'].map((m) => nomi.findIndex((t) => t.includes(m)));
    expect(ordine.every((i) => i >= 0)).toBe(true);
    expect(ordine).toEqual([...ordine].sort((a, b) => a - b));
    expect(nomi.at(-1)).toContain('Senza turni questa settimana');

    const gruppoB = screen.getByRole('button', { name: /Bagnino/i });
    const gruppoS = screen.getByRole('button', { name: /Segreteria/i });
    const gruppoSenza = screen.getByRole('button', { name: /Senza turni questa settimana/i });
    expect(gruppoB.textContent).toMatch(/\b1\b/);
    expect(gruppoS.textContent).toMatch(/\b1\b/);
    expect(gruppoSenza.textContent).toMatch(/\b2\b/);
    expect(gruppoB).toHaveAttribute('aria-expanded', 'true');

    // comprimere Bagnino nasconde solo Alberto Prova lasciando espansi gli altri
    await fireEvent.click(gruppoB);
    expect(gruppoB).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Alberto Prova')).toBeNull();
    expect(screen.getByText('Benedetta Prova')).toBeInTheDocument();
    expect(screen.getByText('Carlo Prova')).toBeInTheDocument();
    expect(gruppoS).toHaveAttribute('aria-expanded', 'true');

    // riespandere e poi disattivare «Per mansione»
    await fireEvent.click(gruppoB);
    expect(gruppoB).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Alberto Prova')).toBeInTheDocument();

    await fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    expect(intestazioni()).toHaveLength(0);
  });
});
