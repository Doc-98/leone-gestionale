import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PannelloLaterale from './PannelloLaterale.svelte';
import PannelloLateraleProva from '../prova/PannelloLateraleProva.svelte';
import Conferma from './Conferma.svelte';

afterEach(cleanup);
const figli = createRawSnippet(() => ({ render: () => '<p>Corpo</p>' }));
const monta = (extra: Record<string, unknown> = {}, chiudi = vi.fn()) => {
  render(PannelloLaterale, { props: { titolo: 'Assegna il turno di mar 17/11', chiudi, children: figli, ...extra } });
  return chiudi;
};

describe('PannelloLaterale – si comporta come un foglio', () => {
  it('il titolo è un titolo e «Chiudi» è il pulsante-icona con cornice', () => {
    monta();
    expect(screen.getByRole('heading', { level: 2, name: 'Assegna il turno di mar 17/11' })).toBeInTheDocument();
    const x = screen.getByRole('button', { name: 'Chiudi' });
    expect(x).toHaveClass('azione', 'cornice');
    expect(document.querySelector('.x-btn')).toBeNull();
  });

  it('Esc e «Chiudi» chiudono quando non sta lavorando', async () => {
    const chiudi = monta();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(chiudi).toHaveBeenCalledTimes(1);
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(chiudi).toHaveBeenCalledTimes(2);
  });

  it('con `bloccato` (sta salvando) né Esc né «Chiudi» chiudono', async () => {
    const chiudi = monta({ bloccato: true });
    await fireEvent.keyDown(window, { key: 'Escape' });
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(chiudi).not.toHaveBeenCalled();
  });

  it('all\'apertura il fuoco va al titolo, non al primo campo; alla chiusura torna a chi l\'aveva', () => {
    const apre = document.createElement('button');
    document.body.appendChild(apre);
    apre.focus();
    const { unmount } = render(PannelloLaterale, { props: { titolo: 'Nuovo turno', chiudi: () => {}, children: figli } });
    expect(screen.getByRole('heading', { name: 'Nuovo turno' })).toHaveFocus();
    unmount();
    expect(apre).toHaveFocus();
    apre.remove();
  });

  it('se il fuoco è andato su un altro elemento (un altro turno) la chiusura non lo porta via', () => {
    const apre = document.createElement('button');
    const altro = document.createElement('button');
    document.body.append(apre, altro);
    apre.focus();
    const { unmount } = render(PannelloLaterale, { props: { titolo: 'Nuovo turno', chiudi: () => {}, children: figli } });
    altro.focus();
    unmount();
    expect(altro).toHaveFocus();
    apre.remove();
    altro.remove();
  });
});

describe('PannelloLaterale – con un modulo che lavora', () => {
  it('un ModuloFoglio che sta salvando blocca Esc e «Chiudi»; a salvataggio finito il modulo chiude', async () => {
    let finisci: () => void = () => {};
    const chiudi = vi.fn();
    render(PannelloLateraleProva, { props: { salva: () => new Promise<void>((r) => (finisci = r)), chiudi } });
    await fireEvent.click(screen.getByRole('button', { name: 'Salva il turno' }));
    await fireEvent.keyDown(window, { key: 'Escape' });
    await fireEvent.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(chiudi).not.toHaveBeenCalled();
    finisci();
    await vi.waitFor(() => expect(chiudi).toHaveBeenCalledTimes(1));
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(chiudi).toHaveBeenCalledTimes(2);
  });

  it('Esc su un pulsante armato lo disarma e non chiude il pannello; il secondo Esc chiude', async () => {
    const chiudi = vi.fn();
    const corpo = createRawSnippet(() => ({ render: () => '<div id="c"></div>' }));
    render(PannelloLaterale, { props: { titolo: 'Modifica il turno', chiudi, children: corpo } });
    const { unmount } = render(Conferma, { props: { domanda: 'Elimina?', onclick: vi.fn(), children: createRawSnippet(() => ({ render: () => '<span>Elimina il turno</span>' })) } });
    await fireEvent.click(screen.getByRole('button', { name: 'Elimina il turno' }));
    expect(screen.getByRole('button', { name: /^Elimina\?/ })).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(chiudi).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Elimina il turno' })).toBeInTheDocument();
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(chiudi).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('se il fuoco non c\'è più va a `ritorno` (il turno nella griglia)', () => {
    const apre = document.createElement('button');
    const blocco = document.createElement('button');
    document.body.append(apre, blocco);
    apre.focus();
    const { unmount } = render(PannelloLaterale, { props: { titolo: 'Nuovo turno', chiudi: () => {}, children: figli, ritorno: () => blocco } });
    apre.remove();
    unmount();
    expect(blocco).toHaveFocus();
    blocco.remove();
  });
});
