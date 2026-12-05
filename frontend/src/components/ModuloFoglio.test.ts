import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErroreApi } from '../lib/api';
import ModuloFoglio from './ModuloFoglio.svelte';
import { annunciCorrenti, azzeraAnnunci } from '../lib/annuncia';

afterEach(cleanup);
const corpo = createRawSnippet(() => ({ render: () => '<label>Campo<input aria-label="Campo di prova" /></label>' }));

describe('ModuloFoglio', () => {
  it('un solo principale in fondo e l\'uscita «Annulla» accanto', () => {
    render(ModuloFoglio, { props: { primario: 'Salva', chiudi: vi.fn(), onsalva: vi.fn(), children: corpo } });
    expect(screen.getByRole('button', { name: 'Salva' })).toHaveClass('btn-accent');
    expect(screen.getByRole('button', { name: 'Annulla' })).toHaveClass('btn-secondary');
  });

  it('a buon fine chiude', async () => {
    const chiudi = vi.fn();
    render(ModuloFoglio, { props: { primario: 'Salva', chiudi, onsalva: vi.fn().mockResolvedValue(undefined), children: corpo } });
    await fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(chiudi).toHaveBeenCalledTimes(1));
  });

  it('se `onsalva` risolve `false` il foglio resta aperto, senza messaggio e con il principale di nuovo premibile', async () => {
    const chiudi = vi.fn();
    render(ModuloFoglio, { props: { primario: 'Salva', chiudi, onsalva: vi.fn().mockResolvedValue(false), children: corpo } });
    await fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salva' })).toBeEnabled());
    expect(chiudi).not.toHaveBeenCalled();
    expect(screen.queryByTestId('messaggio')).toBeNull();
  });

  it('mentre lavora (anche `inCorso` da fuori) «Annulla» è spento e non chiude', async () => {
    const chiudi = vi.fn();
    render(ModuloFoglio, { props: { primario: 'Salva', chiudi, onsalva: vi.fn(), inCorso: true, children: corpo } });
    const annulla = screen.getByRole('button', { name: 'Annulla' });
    expect(annulla).toBeDisabled();
    await userEvent.click(annulla);
    expect(chiudi).not.toHaveBeenCalled();
  });

  it('con un errore non chiude: lo mostra su due righe e tiene ciò che si era scritto', async () => {
    const chiudi = vi.fn();
    render(ModuloFoglio, { props: { primario: 'Salva', chiudi, onsalva: vi.fn().mockRejectedValue(new ErroreApi(409, 'Non si può salvare: dato non valido.\nControlla: i campi.')), children: corpo } });
    await fireEvent.input(screen.getByLabelText('Campo di prova'), { target: { value: 'ciao' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    const msg = await screen.findByTestId('messaggio');
    expect(msg.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(msg).not.toHaveAttribute('role');
    await vi.waitFor(() => expect(annunciCorrenti().alert).toBe('Non si può salvare: dato non valido. Controlla: i campi.')); // l'errore del foglio va nella regione decisa
    expect(annunciCorrenti().status).toBe('');
    expect(chiudi).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Campo di prova')).toHaveValue('ciao');
    expect(screen.getByRole('button', { name: 'Salva' })).toBeEnabled();
  });

  it('disabilitato non salva; pericolo è rosso; senzaPrimario non ha il principale', async () => {
    const onsalva = vi.fn();
    const { unmount } = render(ModuloFoglio, { props: { primario: 'Elimina', pericolo: true, disabilitato: true, chiudi: vi.fn(), onsalva, children: corpo } });
    const b = screen.getByRole('button', { name: 'Elimina' });
    expect(b).toBeDisabled();
    expect(b).toHaveClass('btn-danger');
    await fireEvent.click(b);
    expect(onsalva).not.toHaveBeenCalled();
    unmount();
    render(ModuloFoglio, { props: { primario: 'Salva', senzaPrimario: true, chiudi: vi.fn(), children: corpo } });
    expect(screen.queryByRole('button', { name: 'Salva' })).toBeNull();
  });

  it('pericolo: rosso pieno quando si può premere, bordato (spento) finché manca qualcosa', () => {
    const { unmount } = render(ModuloFoglio, { props: { primario: 'Annulla il pagamento', pericolo: true, chiudi: vi.fn(), onsalva: vi.fn(), children: corpo } });
    expect(screen.getByRole('button', { name: 'Annulla il pagamento' })).toHaveClass('pieno');
    unmount();
    render(ModuloFoglio, { props: { primario: 'Annulla il pagamento', pericolo: true, disabilitato: true, chiudi: vi.fn(), onsalva: vi.fn(), children: corpo } });
    expect(screen.getByRole('button', { name: 'Annulla il pagamento' })).not.toHaveClass('pieno');
  });

  it('l\'importo sta nel nome accessibile del principale', () => {
    render(ModuloFoglio, { props: { primario: 'Registra il pagamento', importo: '50,00 €', chiudi: vi.fn(), onsalva: vi.fn(), children: corpo } });
    expect(screen.getByRole('button', { name: 'Registra il pagamento · 50,00 €' })).toBeInTheDocument();
  });

  it('con una doppia pressione onsalva parte una volta sola; durante il lavoro il testo è «Salvo…» e non si può ripremere', async () => {
    let finisci: () => void = () => {};
    const onsalva = vi.fn(() => new Promise<void>((r) => { finisci = r; }));
    const chiudi = vi.fn();
    render(ModuloFoglio, { props: { primario: 'Salva', chiudi, onsalva, children: corpo } });
    const b = screen.getByRole('button', { name: 'Salva' });
    await fireEvent.click(b);
    await fireEvent.click(b);
    await fireEvent.submit(b.closest('form')!);
    expect(onsalva).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Salvo…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Annulla' })).toBeDisabled();
    finisci();
    await waitFor(() => expect(chiudi).toHaveBeenCalledTimes(1));
  });

  it('l\'importo stretto sta nella colonna del pulsante principale, non sotto i due pulsanti', () => {
    render(ModuloFoglio, { props: { primario: 'Registra il pagamento', importo: '58 €', chiudi: vi.fn(), onsalva: vi.fn(), children: corpo } });
    const riga = screen.getByRole('button', { name: 'Annulla' }).parentElement!;
    const princ = riga.querySelector('.princ')!;
    expect(princ.querySelector('.importo-sotto')).toHaveTextContent('58 €');
    expect(princ.contains(screen.getByRole('button', { name: /^Registra il pagamento/ }))).toBe(true);
  });
});
