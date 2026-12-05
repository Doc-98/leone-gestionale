import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import MessaggioBlocco from './MessaggioBlocco.svelte';

afterEach(cleanup);

describe('MessaggioBlocco', () => {
  it('un errore ha due righe e l\'attacco in grassetto fino ai primi «:»', () => {
    render(MessaggioBlocco, { props: { testo: 'Il turno è al completo: 8 iscritti su 8.\nPer iscriverlo lo stesso: usa il soprannumero.' } });
    const msg = screen.getByTestId('messaggio');
    const righe = msg.querySelectorAll('.riga-b');
    expect(righe).toHaveLength(2);
    expect(righe[0].querySelector('b')).toHaveTextContent('Il turno è al completo:');
    expect(righe[0]).toHaveTextContent('8 iscritti su 8.');
    expect(righe[1].querySelector('b')).toHaveTextContent('Per iscriverlo lo stesso:');
  });

  it('una riga senza «:» resta tutta normale', () => {
    render(MessaggioBlocco, { props: { testo: 'Operazione non riuscita.' } });
    expect(screen.getByTestId('messaggio').querySelector('b')).toBeNull();
  });

  it('un «fatto» è una riga sola, in un riquadro di stato, senza grassetto', () => {
    render(MessaggioBlocco, { props: { testo: 'Abbonamento registrato: valido da oggi.', tipo: 'ok' } });
    const msg = screen.getByTestId('messaggio');
    expect(msg).toHaveTextContent('Abbonamento registrato: valido da oggi.');
    expect(msg.querySelector('b')).toBeNull();
  });

  it('un avviso ha due righe come l\'errore, ma è un messaggio di stato (l\'azione è riuscita), non un allarme', () => {
    render(MessaggioBlocco, { props: { testo: 'La ricevuta non è partita: manca la posta.\nStampala o riprova: dalla ricevuta.', tipo: 'avviso' } });
    const msg = screen.getByTestId('messaggio');
    expect(msg.querySelectorAll('.riga-b')).toHaveLength(2);
    expect(msg).not.toHaveAttribute('role'); // lo legge l'Annunciatore, non il riquadro
  });

  it('le prime righe possono restare senza grassetto (il «fatto» che precede l\'avviso)', () => {
    render(MessaggioBlocco, { props: { testo: 'Ricarica di 5 €: 25 crediti.\nNon riesco ad aggiornare la scheda: ricarica la pagina.', tipo: 'avviso', righeNormali: 1 } });
    const righe = screen.getByTestId('messaggio').querySelectorAll('.riga-b');
    expect(righe[0].querySelector('b')).toBeNull();
    expect(righe[0]).toHaveTextContent('Ricarica di 5 €: 25 crediti.');
    expect(righe[1].querySelector('b')).toHaveTextContent('Non riesco ad aggiornare la scheda:');
  });

  it('senza testo non disegna niente', () => {
    const { container } = render(MessaggioBlocco, { props: { testo: '' } });
    expect(container.querySelector('p')).toBeNull();
  });
});
