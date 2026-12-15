import { describe, expect, it } from 'vitest';
import { cercaImpostazioni, hrefVoce } from './impostazioni';

// Scatola nera dal brief docs/brief/dispositivi-registrati.md §5: la pagina «Dispositivi registrati»
// (#/dispositivi-registrati, permesso DISPOSITIVI) è indicizzata nella ricerca delle impostazioni.
const SEZIONE = 'dispositivi-registrati';

describe('ricerca delle impostazioni: dispositivi registrati', () => {
  it('trova la pagina per dispositivo, tablet, codice e revoca, con o senza maiuscole', () => {
    for (const q of ['dispositivi', 'Tablet', 'QR', 'REVOCA', 'dispositivo registrato']) {
      const trovate = cercaImpostazioni(q, [SEZIONE]);
      expect(trovate.length, q).toBeGreaterThan(0);
      expect(trovate.every((v) => v.sezione === SEZIONE), q).toBe(true);
    }
  });

  it('porta alla pagina e, per la regola di sicurezza, al riquadro', () => {
    const pagina = cercaImpostazioni('dispositivi registrati', [SEZIONE])[0];
    expect(hrefVoce(pagina).startsWith('#/dispositivi-registrati')).toBe(true);
    const regola = cercaImpostazioni('scheda completa', [SEZIONE])[0];
    expect(hrefVoce(regola)).toMatch(/^#\/dispositivi-registrati\/.+/);
  });

  it('è nascosta a chi non vede quella pagina (senza permesso DISPOSITIVI)', () => {
    const senza = ['societa', 'calendario', 'listino', 'prezzi', 'metodi', 'regole', 'promemoria', 'servizi', 'postazioni', 'account'];
    expect(cercaImpostazioni('dispositivi registrati', senza).filter((v) => v.sezione === SEZIONE)).toEqual([]);
    expect(cercaImpostazioni('tablet atrio', senza)).toEqual([]);
  });

  it('la parola cercata deve cominciare una parola della voce', () => {
    expect(cercaImpostazioni('ositivi', [SEZIONE])).toEqual([]);
  });
});
