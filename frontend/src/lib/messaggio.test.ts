import { describe, expect, it } from 'vitest';
import { messaggioIn, type MessaggioPagina } from './messaggio';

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
