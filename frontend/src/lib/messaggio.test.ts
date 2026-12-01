import { describe, expect, it } from 'vitest';
import { conAvvisi, messaggioIn, type MessaggioPagina } from './messaggio';

describe('messaggioIn (un solo messaggio per pagina)', () => {
  const m: MessaggioPagina = { dove: 'gruppo:scaduti', tipo: 'ok', testo: 'Promemoria inviato a sara@esempio.test.' };

  it('è per la card dove si è agito, e per nessun\'altra', () => {
    expect(messaggioIn(m, 'gruppo:scaduti')).toBe(m);
    expect(messaggioIn(m, 'gruppo:oggi')).toBeNull();
    expect(messaggioIn(m, 'pagina')).toBeNull();
  });

  it('senza messaggio, o con il testo vuoto, non c\'è niente da disegnare', () => {
    expect(messaggioIn(null, 'pagina')).toBeNull();
    expect(messaggioIn(undefined, 'pagina')).toBeNull();
    expect(messaggioIn({ ...m, testo: '' }, 'gruppo:scaduti')).toBeNull();
  });
});

describe('conAvvisi (un «fatto» con gli avvisi del server)', () => {
  it('senza avvisi è un «fatto»', () => {
    expect(conAvvisi('piano', 'Evento aggiunto al piano.')).toEqual({ dove: 'piano', tipo: 'ok', testo: 'Evento aggiunto al piano.' });
  });

  it('con gli avvisi è un solo avviso: il «fatto» in testa, poi una riga per avviso', () => {
    const m = conAvvisi('piano', 'Evento aggiunto al piano.', ['Si sovrappone: Delfini.\nControlla: le corsie.']);
    expect(m.tipo).toBe('avviso');
    expect(m.testo.split('\n')).toEqual(['Evento aggiunto al piano.', 'Si sovrappone: Delfini.', 'Controlla: le corsie.']);
  });
});
