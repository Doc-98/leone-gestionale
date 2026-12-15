import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CARICO } from '../lib/testi';
import StatoVuoto from './StatoVuoto.svelte';

afterEach(cleanup);

describe('StatoVuoto – vuoto e pulsante «Aggiungi»', () => {
  it('mostra il testo (.testo), nessun pulsante, nessun role="status" né progressbar', () => {
    render(StatoVuoto, { testo: 'Nessun prezzo.' });
    const t = screen.getByText('Nessun prezzo.');
    expect(t).toHaveClass('testo');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('con `aggiungi`: <button type="button" class="btn btn-sm btn-quieto"> separato dal testo, chiama onclick una volta', async () => {
    const onclick = vi.fn();
    render(StatoVuoto, { testo: 'Nessun prezzo.', aggiungi: { testo: 'Aggiungi un prezzo', onclick } });
    const b = screen.getByRole('button', { name: /Aggiungi un prezzo/ });
    expect(b.tagName).toBe('BUTTON');
    expect(b.getAttribute('type')).toBe('button');
    expect(b).toHaveClass('btn', 'btn-sm', 'btn-quieto');
    expect(b.textContent).not.toContain('Nessun prezzo.');
    expect(onclick).not.toHaveBeenCalled();
    await fireEvent.click(b);
    expect(onclick).toHaveBeenCalledTimes(1);
  });
});

describe('StatoVuoto – caricamento', () => {
  it('mostra «Carico…» in role="status" e nasconde testo e pulsante «Aggiungi»', () => {
    render(StatoVuoto, {
      testo: 'Nessun prezzo.',
      caricamento: true,
      aggiungi: { testo: 'Aggiungi un prezzo', onclick: () => {} },
    });
    expect(screen.getByText(CARICO)).toBeTruthy();
    expect(screen.getByRole('status').textContent?.trim()).toBe('Carico…');
    expect(screen.queryByText('Nessun prezzo.')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('`caricamento = false` esplicito si comporta come il vuoto', () => {
    render(StatoVuoto, { testo: 'Nessuno.', caricamento: false });
    expect(screen.getByText('Nessuno.')).toBeTruthy();
    expect(screen.queryByText(CARICO)).toBeNull();
  });
});

describe('StatoVuoto – elemento radice (`come`)', () => {
  it('predefinito: un <div>; come="li": un <li> (anche in caricamento con role="status")', () => {
    const { container } = render(StatoVuoto, { testo: 'Nessun X.' });
    expect(container.querySelector('div')?.textContent).toContain('Nessun X.');
    expect(container.querySelector('li')).toBeNull();
    expect(container.querySelector('tr')).toBeNull();

    cleanup();
    const ul = document.createElement('ul');
    document.body.appendChild(ul);
    render(StatoVuoto, { target: ul, props: { testo: 'Nessuno.', come: 'li' } });
    expect(ul.querySelector('li')?.textContent).toContain('Nessuno.');
    cleanup();
    const ul2 = document.createElement('ul');
    document.body.appendChild(ul2);
    render(StatoVuoto, { target: ul2, props: { testo: 'Nessuno.', come: 'li', caricamento: true } });
    expect(ul2.querySelector('li')).not.toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Carico…');
    ul2.remove();
  });

  it('come="tr": <tr><td colspan> (default 1), supporta caricamento e pulsante «Aggiungi» nella cella', async () => {
    const tab = document.createElement('table');
    const corpo = document.createElement('tbody');
    tab.appendChild(corpo);
    document.body.appendChild(tab);

    render(StatoVuoto, { target: corpo, props: { testo: 'Nessuna macchina.', come: 'tr' } });
    expect(corpo.querySelector('tr > td')?.getAttribute('colspan')).toBe('1');
    cleanup();

    render(StatoVuoto, { target: corpo, props: { testo: 'x', come: 'tr', colonne: 3, caricamento: true } });
    expect(corpo.querySelector('tr > td')?.getAttribute('colspan')).toBe('3');
    expect(corpo.querySelector('[role="status"]')?.textContent?.trim()).toBe('Carico…');
    cleanup();

    const onclick = vi.fn();
    render(StatoVuoto, { target: corpo, props: { testo: 'Nessun servizio.', come: 'tr', colonne: 5, aggiungi: { testo: 'Aggiungi un servizio', onclick } } });
    const td = corpo.querySelector('tr > td')!;
    expect(td).toHaveAttribute('colspan', '5');
    expect(td.textContent).toContain('Nessun servizio.');
    const b = td.querySelector('button') as HTMLButtonElement;
    expect(b).toHaveTextContent('Aggiungi un servizio');
    await fireEvent.click(b);
    expect(onclick).toHaveBeenCalledTimes(1);
    tab.remove();
  });
});
