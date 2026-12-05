import { cleanup, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProvaAnnunci from '../prova/ProvaAnnunci.svelte';
import { annuncia, ATTESA_RIEMPIMENTO_MS, azzeraAnnunci, DURATA_ANNUNCIO_MS, regioneDi, testoAnnuncio } from './annuncia';

const regione = (nome: 'status' | 'alert') => document.querySelector<HTMLElement>(`[data-annunci="${nome}"]`)!;
const passa = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); };

beforeEach(() => { vi.useFakeTimers(); azzeraAnnunci(); });
afterEach(() => { cleanup(); azzeraAnnunci(); vi.useRealTimers(); });

describe('annunciatore (regioni live sempre presenti e vuote)', () => {
  it('due sole regioni, vuote all\'avvio: cortese per gli esiti, decisa per gli errori', () => {
    render(ProvaAnnunci);
    expect(document.querySelectorAll('[data-annunci]')).toHaveLength(2);
    expect(regione('status').getAttribute('role')).toBe('status');
    expect(regione('status').getAttribute('aria-live')).toBe('polite');
    expect(regione('alert').getAttribute('role')).toBe('alert');
    expect(regione('alert').getAttribute('aria-live')).toBe('assertive');
    expect(regione('status').textContent).toBe('');
    expect(regione('alert').textContent).toBe('');
  });

  it('un esito entra dopo, nella regione cortese; un errore in quella decisa', async () => {
    render(ProvaAnnunci);
    annuncia('Promemoria inviato.', 'ok');
    await passa(0);
    expect(regione('status').textContent).toBe('');
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('status').textContent).toBe('Promemoria inviato.');
    expect(regione('alert').textContent).toBe('');
    annuncia('Non salvato: riprova.', 'err');
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('alert').textContent).toBe('Non salvato: riprova.');
    expect(regione('status').textContent).toBe('Promemoria inviato.');
    expect(regioneDi('avviso')).toBe('status');
  });

  it('lo stesso testo ripetuto si riannuncia: prima svuota, poi riempie', async () => {
    render(ProvaAnnunci);
    annuncia('Non salvato.', 'err');
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('alert').textContent).toBe('Non salvato.');
    annuncia('Non salvato.', 'err');
    await passa(0);
    expect(regione('alert').textContent).toBe('');
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('alert').textContent).toBe('Non salvato.');
  });

  it('più righe diventano un solo testo; dopo un po\' la regione torna vuota', async () => {
    expect(testoAnnuncio('Avviso non partito: email assente\nPuoi telefonare: 02 0000')).toBe('Avviso non partito: email assente Puoi telefonare: 02 0000');
    render(ProvaAnnunci);
    annuncia('Fatto.', 'ok');
    await passa(ATTESA_RIEMPIMENTO_MS + DURATA_ANNUNCIO_MS);
    expect(regione('status').textContent).toBe('');
  });
});

describe('MessaggioBlocco (annuncia, non è una regione live)', () => {
  it('l\'errore visibile non ha role né aria-live, e il testo arriva nella regione decisa', async () => {
    const { container, rerender } = render(ProvaAnnunci, { props: { testo: '', tipo: 'err' } });
    expect(container.querySelector('.msg')).toBeNull();
    await rerender({ testo: 'Non salvato: il nome c\'è già.', tipo: 'err' });
    const p = document.querySelector('.msg')!;
    expect(p.getAttribute('role')).toBeNull();
    expect(p.getAttribute('aria-live')).toBeNull();
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('alert').textContent).toBe('Non salvato: il nome c\'è già.');
    expect(regione('status').textContent).toBe('');
  });

  it('un esito e un avviso vanno nella regione cortese', async () => {
    const { rerender } = render(ProvaAnnunci, { props: { testo: 'Pagamento registrato.', tipo: 'ok' } });
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('status').textContent).toBe('Pagamento registrato.');
    await rerender({ testo: 'Fatto.\nRicevuta non partita: telefona.', tipo: 'avviso' });
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('status').textContent).toBe('Fatto. Ricevuta non partita: telefona.');
    expect(regione('alert').textContent).toBe('');
    expect(document.querySelector('.msg')!.getAttribute('role')).toBeNull();
  });

  it('tolto e rimesso lo stesso testo, si riannuncia', async () => {
    const { rerender } = render(ProvaAnnunci, { props: { testo: 'Non salvato.', tipo: 'err' } });
    await passa(ATTESA_RIEMPIMENTO_MS);
    await rerender({ testo: '', tipo: 'err' });
    await rerender({ testo: 'Non salvato.', tipo: 'err' });
    await passa(0);
    expect(regione('alert').textContent).toBe('');
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('alert').textContent).toBe('Non salvato.');
  });
});

describe('stessa azione, stesso esito: nuovo oggetto messaggio, stessa stringa', () => {
  it('con un nuovo oggetto (`chiave`) e lo stesso testo si riannuncia', async () => {
    const primo = { testo: 'Promemoria inviato.' };
    const { rerender } = render(ProvaAnnunci, { props: { testo: primo.testo, tipo: 'ok', chiave: primo } });
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('status').textContent).toBe('Promemoria inviato.');
    await rerender({ testo: 'Promemoria inviato.', tipo: 'ok', chiave: { testo: 'Promemoria inviato.' } });
    await passa(0);
    expect(regione('status').textContent).toBe(''); // svuotata: sta per rileggersi
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('status').textContent).toBe('Promemoria inviato.');
  });

  it('l\'azione `annunciando` annuncia alla comparsa e a ogni cambio di testo, come errore', async () => {
    const { rerender } = render(ProvaAnnunci, { props: { azione: 'Importo non valido.' } });
    expect(document.querySelector('[data-testid="azione"]')!.getAttribute('role')).toBeNull();
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('alert').textContent).toBe('Importo non valido.');
    await rerender({ azione: 'Importo troppo alto.' });
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('alert').textContent).toBe('Importo troppo alto.');
    expect(regione('status').textContent).toBe('');
  });
});

describe('annunci dello stesso giro e cambio di pagina', () => {
  it('più annunci sulla stessa regione entro l\'attesa si uniscono, senza perderne; regioni diverse restano separate', async () => {
    render(ProvaAnnunci);
    annuncia('Non salvato: riprova.', 'err');
    annuncia('Il server è lento.', 'err');
    annuncia('Non salvato: riprova.', 'err'); // lo stesso testo non si ripete
    annuncia('Fatto.', 'ok');
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('alert').textContent).toBe('Non salvato: riprova. Il server è lento.');
    expect(regione('status').textContent).toBe('Fatto.');
  });

  it('un annuncio dopo il riempimento sostituisce il precedente e non viene svuotato dal timer del vecchio', async () => {
    render(ProvaAnnunci);
    annuncia('Primo.', 'ok');
    await passa(ATTESA_RIEMPIMENTO_MS + 5000);
    annuncia('Secondo.', 'ok');
    await passa(ATTESA_RIEMPIMENTO_MS);
    expect(regione('status').textContent).toBe('Secondo.');
    await passa(DURATA_ANNUNCIO_MS - 100);
    expect(regione('status').textContent).toBe('Secondo.');
  });

  it('al cambio di pagina (hash) le regioni si svuotano e i riempimenti in attesa si annullano', async () => {
    render(ProvaAnnunci);
    annuncia('Vecchia pagina.', 'ok');
    await passa(ATTESA_RIEMPIMENTO_MS);
    annuncia('Errore in attesa.', 'err');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await passa(0);
    expect(regione('status').textContent).toBe('');
    await passa(ATTESA_RIEMPIMENTO_MS * 2);
    expect(regione('alert').textContent).toBe('');
  });
});
