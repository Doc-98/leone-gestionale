import { describe, expect, it } from 'vitest';
import {
  alternaVoce, bozzaValida, leggiScelta, PREDEFINITE, ruoloBarra, scriviScelta, stessaBarra, vociInBasso, VOCI_BARRA,
} from './barraBasso';

/** Tutte le voci che l'account vede: lo staff senza altri permessi, e via via di più. */
const STAFF = ['turni', 'richieste', 'ore', 'piano', 'tornello', 'mio-account'];
const TUTTE = [...STAFF, 'livelli', 'attesa', 'corsi', 'clienti', 'scadenze', 'incassi', 'macchine', 'pianifica', 'approva', 'modelli'];

describe('ruoloBarra', () => {
  it('i ruoli di sistema si riconoscono dal codice esatto', () => {
    expect(ruoloBarra(['SEGRETERIA'], false, [])).toBe('segreteria');
    expect(ruoloBarra(['COORDINATORE'], false, [])).toBe('coordinatore');
    expect(ruoloBarra(['STAFF'], false, [])).toBe('staff');
    expect(ruoloBarra(['ADMIN'], false, [])).toBe('admin');
    // il nome non conta: «Segreteria» scritto a mano non è il ruolo di sistema
    expect(ruoloBarra(['segreteria'], false, [])).toBe('staff');
  });

  it('«Staff» è staff anche con qualche permesso in più', () => {
    expect(ruoloBarra(['STAFF'], false, ['CLIENTI', 'IMPOSTAZIONI'])).toBe('staff');
  });

  it('un admin è admin, qualunque altro ruolo abbia', () => {
    expect(ruoloBarra(['STAFF'], true, [])).toBe('admin');
  });

  it('con più ruoli di sistema vince il più alto', () => {
    expect(ruoloBarra(['SEGRETERIA', 'COORDINATORE'], false, [])).toBe('coordinatore');
    expect(ruoloBarra(['STAFF', 'SEGRETERIA'], false, [])).toBe('segreteria');
  });

  it('un ruolo della società si decide dai permessi, nell\'ordine: account/ruoli, pianificazione/approvazioni, clienti/pagamenti', () => {
    expect(ruoloBarra(['ADMIN_SEDE'], false, ['ACCOUNT', 'CLIENTI'])).toBe('admin'); // «Admin di sede»
    expect(ruoloBarra(['RESPONSABILE'], false, ['RUOLI'])).toBe('admin');
    expect(ruoloBarra(['SALA'], false, ['APPROVAZIONI', 'CLIENTI'])).toBe('coordinatore');
    expect(ruoloBarra(['SALA'], false, ['PIANIFICAZIONE'])).toBe('coordinatore');
    expect(ruoloBarra(['CAPO_SEGRETERIA'], false, ['CLIENTI', 'PAGAMENTI'])).toBe('segreteria'); // «Capo segreteria»
    expect(ruoloBarra(['CASSIERE'], false, ['PAGAMENTI'])).toBe('segreteria');
    expect(ruoloBarra(['SALA'], false, ['TURNI'])).toBe('staff');
  });

  it('senza ruoli si è staff; il nome del ruolo non basta ("Capo segreteria" senza permessi è staff)', () => {
    expect(ruoloBarra([], false, [])).toBe('staff');
    expect(ruoloBarra(['CAPO_SEGRETERIA'], false, [])).toBe('staff');
  });

  it('uno staff che insegna in un corso con livelli ha le voci dell\'istruttore; gli altri profili no', () => {
    expect(ruoloBarra(['STAFF'], false, [], true)).toBe('istruttore');
    expect(ruoloBarra(['SALA'], false, ['TURNI'], true)).toBe('istruttore');
    expect(ruoloBarra(['SEGRETERIA'], false, [], true)).toBe('segreteria');
    expect(ruoloBarra(['STAFF'], true, [], true)).toBe('admin');
  });

  it('il permesso «Livelli» da solo non cambia la barra', () => {
    expect(ruoloBarra(['SALA'], false, ['LIVELLI'])).toBe('staff');
    expect(ruoloBarra(['STAFF'], false, ['LIVELLI'])).toBe('staff');
  });
});

describe('vociInBasso – predefinite per ruolo', () => {
  it('segreteria: Tornello · Clienti · Incassi · Piano', () => {
    expect(vociInBasso(TUTTE, 'segreteria', null)).toEqual(['tornello', 'clienti', 'incassi', 'piano']);
  });
  it('coordinatore: Pianificazione · Da gestire · Turni · Piano', () => {
    expect(vociInBasso(TUTTE, 'coordinatore', null)).toEqual(['pianifica', 'approva', 'turni', 'piano']);
  });
  it('staff: Turni · Richieste · Ore · Piano', () => {
    expect(vociInBasso(STAFF, 'staff', null)).toEqual(['turni', 'richieste', 'ore', 'piano']);
  });
  it('istruttore: Turni · I miei corsi · Piano · Richieste', () => {
    expect(vociInBasso(TUTTE, 'istruttore', null)).toEqual(['turni', 'livelli', 'piano', 'richieste']);
  });
  it('admin: Clienti · Incassi · Pianificazione · Da gestire', () => {
    expect(vociInBasso(TUTTE, 'admin', null)).toEqual(['clienti', 'incassi', 'pianifica', 'approva']);
  });
  it('le predefinite hanno sempre quattro voci diverse', () => {
    for (const v of Object.values(PREDEFINITE)) {
      expect(v).toHaveLength(VOCI_BARRA);
      expect(new Set(v).size).toBe(VOCI_BARRA);
    }
  });
});

describe('vociInBasso – filtro dei permessi', () => {
  it('le voci non permesse si saltano e si riempie con le successive permesse', () => {
    // una segreteria senza Clienti né Incassi: restano Tornello e Piano, poi le riserve nell'ordine
    const permesse = ['turni', 'richieste', 'ore', 'piano', 'tornello', 'mio-account'];
    expect(vociInBasso(permesse, 'segreteria', null)).toEqual(['tornello', 'piano', 'turni', 'richieste']);
  });

  it('un istruttore senza «I miei corsi» (ancora sconosciuto) ha comunque quattro voci', () => {
    expect(vociInBasso(STAFF, 'istruttore', null)).toEqual(['turni', 'piano', 'richieste', 'ore']);
  });

  it('non porta mai voci che l\'account non vede, nemmeno se salvate', () => {
    const r = vociInBasso(STAFF, 'staff', ['clienti', 'incassi', 'ore', 'turni']);
    expect(r).toEqual(['ore', 'turni', 'richieste', 'piano']);
    expect(r.every((id) => STAFF.includes(id))).toBe(true);
  });

  it('con meno di quattro voci permesse ne mostra quante ce ne sono', () => {
    expect(vociInBasso(['turni', 'mio-account'], 'staff', null)).toEqual(['turni', 'mio-account']);
  });
});

describe('vociInBasso – la scelta personale', () => {
  it('una scelta salvata di quattro voci vale così com\'è, nel suo ordine', () => {
    expect(vociInBasso(TUTTE, 'staff', ['mio-account', 'ore', 'turni', 'clienti'])).toEqual(['mio-account', 'ore', 'turni', 'clienti']);
  });
  it('senza scelta valgono le predefinite', () => {
    expect(vociInBasso(TUTTE, 'staff', null)).toEqual(['turni', 'richieste', 'ore', 'piano']);
  });
});

describe('alternaVoce e bozza', () => {
  const bozza = ['turni', 'richieste', 'ore', 'piano'];

  it('toglie una voce scelta', () => {
    expect(alternaVoce(bozza, 'ore', TUTTE)).toEqual(['turni', 'richieste', 'piano']);
  });
  it('aggiunge in fondo una voce non scelta, se c\'è posto: l\'ordine è quello della scelta', () => {
    expect(alternaVoce(['turni', 'piano', 'ore'], 'clienti', TUTTE)).toEqual(['turni', 'piano', 'ore', 'clienti']);
  });
  it('con quattro voci già scelte il tocco su un\'altra non fa niente', () => {
    expect(alternaVoce(bozza, 'clienti', TUTTE)).toEqual(bozza);
  });
  it('una voce non permessa non si aggiunge', () => {
    expect(alternaVoce(['turni'], 'incassi', STAFF)).toEqual(['turni']);
  });
  it('non cambia la lista che riceve', () => {
    const b = ['turni'];
    alternaVoce(b, 'piano', TUTTE);
    expect(b).toEqual(['turni']);
  });
  it('si salva solo con esattamente quattro voci permesse e diverse', () => {
    expect(bozzaValida(bozza, TUTTE)).toBe(true);
    expect(bozzaValida(['turni', 'ore', 'piano'], TUTTE)).toBe(false);
    expect(bozzaValida([...bozza, 'clienti'], TUTTE)).toBe(false);
    expect(bozzaValida(['turni', 'turni', 'ore', 'piano'], TUTTE)).toBe(false);
    expect(bozzaValida(['turni', 'ore', 'piano', 'incassi'], STAFF)).toBe(false);
  });
  it('stessaBarra conta anche l\'ordine', () => {
    expect(stessaBarra(bozza, [...bozza])).toBe(true);
    expect(stessaBarra(bozza, ['ore', 'turni', 'richieste', 'piano'])).toBe(false);
  });
});

describe('scelta salvata come testo', () => {
  it('va e viene', () => {
    expect(leggiScelta(scriviScelta(['turni', 'ore', 'piano', 'mio-account']))).toEqual(['turni', 'ore', 'piano', 'mio-account']);
  });
  it('vuoto, assente o rovinato è null; i doppioni si tolgono', () => {
    expect(leggiScelta('')).toBeNull();
    expect(leggiScelta(null)).toBeNull();
    expect(leggiScelta(' , ,')).toBeNull();
    expect(leggiScelta('turni,turni, ore ')).toEqual(['turni', 'ore']);
  });
});
