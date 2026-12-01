import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Pianta from './Pianta.svelte';
import fontePianta from './Pianta.svelte?raw';
import type { PersonaStaff, Postazione, Turno } from '../../lib/api';

afterEach(cleanup);

const giorni = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'];
const personale: PersonaStaff[] = [{ id: 'l', nome: 'Luca Bianchi', sesso: 'M' }, { id: 'g', nome: 'Giulia Conti', sesso: 'F' }];
const postazioni: Postazione[] = [{ id: 'm1', nome: 'Spogliatoio M · Postazione 1', mansione: 'Assistente spogliatoio', impiantoId: 'i' }];
const turno: Turno = {
  id: 't1', data: '2026-11-02', inizio: '16:00', fine: '19:00', ore: 3, impiantoId: 'i', postazioneId: 'm1', mansione: 'Assistente spogliatoio',
  postazione: 'Spogliatoio M · Postazione 1', stato: 'PIANIFICATO', note: null, persona: null,
};

describe('Pianta', () => {
  it('«Tutti / Uomini / Donne» è un segmentato che si impila', () => {
    render(Pianta, { props: { giorni, turni: [turno], personale, postazioni, assegna: vi.fn() } as never });
    const g = screen.getByRole('group', { name: 'Filtra' });
    expect(g).toHaveClass('seg');
    expect(g.style.getPropertyValue('--n')).toBe('3');
  });

  it('tocca un nome: «Annulla la scelta»; nessuna striscia con la X', async () => {
    render(Pianta, { props: { giorni, turni: [turno], personale, postazioni, assegna: vi.fn() } as never });
    await fireEvent.click(screen.getByRole('button', { name: /Luca Bianchi/ }));
    expect(screen.getByText('Ora tocca la postazione per Luca.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chiudi il messaggio' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Annulla la scelta' }));
    expect(screen.queryByText('Ora tocca la postazione per Luca.')).toBeNull();
  });

  it('dopo uno spostamento il messaggio è della pagina (segnala), nella card «pianta»', async () => {
    const segnala = vi.fn();
    render(Pianta, { props: { giorni, turni: [turno], personale, postazioni, assegna: vi.fn().mockResolvedValue(true), segnala } as never });
    await fireEvent.click(screen.getByRole('button', { name: /Luca Bianchi/ }));
    await fireEvent.click(screen.getByRole('button', { name: /^Metti Luca Bianchi su/ }));
    await vi.waitFor(() => expect(segnala).toHaveBeenCalledWith(expect.objectContaining({ dove: 'pianta', tipo: 'ok' })));
  });

  it('la conferma del server sta nella pianta; «Assegna comunque» scrive l\'esito e libera la persona in mano', async () => {
    const assegna = vi.fn().mockResolvedValueOnce({ avviso: 'Attenzione: Luca ha già un turno.\nPuoi confermare lo stesso: si accavallano.' }).mockResolvedValue(true);
    const segnala = vi.fn();
    render(Pianta, { props: { giorni, turni: [turno], personale, postazioni, assegna, segnala } as never });
    await fireEvent.click(screen.getByRole('button', { name: /Luca Bianchi/ }));
    await fireEvent.click(screen.getByRole('button', { name: /^Metti Luca Bianchi su/ }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Assegna comunque' }));
    await vi.waitFor(() => expect(segnala).toHaveBeenCalledWith(expect.objectContaining({ dove: 'pianta', tipo: 'ok' })));
    expect(assegna.mock.calls[1][2]).toBe(true);
    expect(screen.queryByText('Ora tocca la postazione per Luca.')).toBeNull();
  });

  it('cambiando settimana si toglie la conferma e la persona in mano', async () => {
    const assegna = vi.fn().mockResolvedValue({ avviso: 'Attenzione: Luca ha già un turno.\nPuoi confermare lo stesso: si accavallano.' });
    const { rerender } = render(Pianta, { props: { giorni, turni: [turno], personale, postazioni, assegna } as never });
    await fireEvent.click(screen.getByRole('button', { name: /Luca Bianchi/ }));
    await fireEvent.click(screen.getByRole('button', { name: /^Metti Luca Bianchi su/ }));
    await screen.findByRole('button', { name: 'Assegna comunque' });
    await rerender({ giorni: giorni.map((g) => g.replace('2026-11', '2026-12')) } as never);
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'Assegna comunque' })).toBeNull());
    expect(screen.queryByText('Ora tocca la postazione per Luca.')).toBeNull();
  });

  it('il nome in mano ha `.scelto` e il selettore del giorno è quello comune', async () => {
    render(Pianta, { props: { giorni, turni: [turno], personale, postazioni, assegna: vi.fn() } as never });
    const riga = screen.getByRole('button', { name: /Luca Bianchi/ });
    expect(riga).not.toHaveClass('scelto');
    await fireEvent.click(riga);
    expect(riga).toHaveClass('scelto');
    expect(riga).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('group', { name: 'Giorno' })).toHaveLength(1);
  });

  it('«Mostra anche chi è già in turno» ha aria-expanded; «Lascia scoperto» toglie la persona', async () => {
    const occupato: Turno = { ...turno, id: 't2', persona: { id: 'g', nome: 'Giulia Conti' } };
    const assegna = vi.fn().mockResolvedValue(true);
    render(Pianta, { props: { giorni, turni: [turno, occupato], personale, postazioni, assegna } as never });
    const b = screen.getByRole('button', { name: 'Mostra anche chi è già in turno (1)' });
    expect(b).toHaveClass('btn-sm', 'btn-quieto');
    expect(b).toHaveAttribute('aria-expanded', 'false');
    await fireEvent.click(b);
    expect(b).toHaveAttribute('aria-expanded', 'true');
    await fireEvent.click(screen.getByRole('button', { name: 'Lascia scoperto il turno di Giulia Conti' }));
    expect(assegna).toHaveBeenCalledWith(occupato, null, false);
    expect(document.querySelector('.mini-btn')).toBeNull();
  });
});

describe('Pianta – testi, avatar e ombra (blocco 7, lotto 3)', () => {
  it('l\'istruzione sotto l\'elenco è una riga corta con il fumetto; «Liberi» è un titolo in grassetto semplice', async () => {
    render(Pianta, { props: { giorni, turni: [turno], personale, postazioni, assegna: vi.fn() } as never });
    const riga = screen.getByText(/Trascina un nome su una postazione$/).closest('.riga-corta') as HTMLElement;
    expect(riga).not.toBeNull();
    expect(riga.textContent).not.toContain('Per spostare qualcuno');
    expect(screen.getByRole('button', { name: 'Spiega la pianta' })).toBeInTheDocument();
    const liberi = screen.getByRole('heading', { level: 3, name: 'Liberi' });
    expect(liberi).toHaveClass('titolo-card');
    expect(screen.queryByText(/dal meno carico/i, { selector: '.lbl' })).toBeNull();
  });

  it('gli avatar dello staff sono neutri: nessuna tinta per il sesso', () => {
    render(Pianta, { props: { giorni, turni: [turno], personale, postazioni, assegna: vi.fn() } as never });
    const av = [...document.querySelectorAll('.riga-s .av')];
    expect(av).toHaveLength(2);
    for (const a of av) expect(a.classList.contains('u') || a.classList.contains('d')).toBe(false);
    expect(fontePianta).not.toMatch(/area-[mf]-(bg|fg)/);
    expect(fontePianta).not.toMatch(/\.av\.[ud]\b/);
  });

  it('niente ombra scritta a mano e niente taglie da 10 o 11 px: ombra e taglie sono del design system', () => {
    expect(fontePianta).not.toMatch(/rgba\(/);
    expect(fontePianta).toMatch(/var\(--shadow-seg\)/);
    expect(fontePianta).not.toMatch(/font-size:\s*1[01](\.5)?px/);
  });
});
