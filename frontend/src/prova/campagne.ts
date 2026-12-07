/**
 * Dati finti (persone e corsi inventati) e un `fetch` finto a rotte per i test delle campagne di iscrizione (ADR 0026).
 * Le rotte seguono il contratto del backend nuovo, che i test non possono chiamare.
 */
import { vi } from 'vitest';
import type { AnteprimaNuova, Campagna, CampagnaBreve, CategoriaRichiesta, ContatoriNuove, Graduatoria, Me, Permesso, RichiestaCampagna, RigaCorso, RigaGraduatoria, RigaRichiesta, TurnoBreve } from '../lib/api';
import { sessione } from '../lib/sessione.svelte';

export type Chiamata = { metodo: string; url: string; corpo: any };
export const json = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

type Gestore = (corpo: any, url: string) => Response | unknown;
/** Rotte: `'GET /api/campagne/c1'` esatta, oppure `/regex/` come testo `'POST /api/campagne/richieste/.+/risposta'` (con `.` e `+` regolari). */
export function installaFetch(rotte: Record<string, Gestore>): { chiamate: Chiamata[]; scrivi: (chiave: string, g: Gestore) => void } {
  const chiamate: Chiamata[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? 'GET';
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/auth/csrf') return json(204);
    chiamate.push({ metodo, url, corpo });
    const chiave = `${metodo} ${url}`;
    const g = rotte[chiave] ?? Object.entries(rotte).find(([k]) => new RegExp(`^${k}$`).test(chiave))?.[1];
    if (!g) return json(204);
    const r = g(corpo, url);
    return r instanceof Response ? r : json(200, r);
  });
  return { chiamate, scrivi: (chiave, g) => { rotte[chiave] = g; } };
}

export const utente = (permessi: Permesso[]): Me => ({
  accountId: 'a1', personaId: 'p1', email: 'prova@example.test', nome: 'Anna', cognome: 'Prova', ruoli: [], permessi, admin: false, deveCambiarePassword: false,
});
export function entra(...permessi: Permesso[]) {
  sessione.utente = utente(permessi);
  sessione.pronto = true;
}

export const contatori = (extra: Partial<Campagna['contatori']> = {}): Campagna['contatori'] => ({
  totale: 56, daProporre: 6, daChiamare: 2, proposte: 41, scadute: 3, accettate: 2, iscritte: 3, rinunciate: 1, annullate: 0, ...extra,
});
export const contatoriNuove = (extra: Partial<ContatoriNuove> = {}): ContatoriNuove => ({
  totale: 25, inGraduatoria: 18, proposte: 3, accettate: 1, iscritte: 2, scadute: 1, rinunciate: 0, ...extra,
});
export const corso = (id: string, nome: string, extra: Partial<RigaCorso> = {}): RigaCorso => ({
  corsoId: id, nome, colore: '#2e7d9a', iscrittiAlRiferimento: 20, confermati: 6, rinunce: 1, daProporre: 0, posti: 24, occupati: 22, liberi: 2, nuove: 12, postiPerINuovi: 15, ...extra,
});
export const campagnaBreve = (id: string, nome: string, extra: Partial<CampagnaBreve> = {}): CampagnaBreve => ({
  id, nome, impiantoId: 'i1', stagioneId: 's1', periodoId: null, periodoNome: null, dal: '2027-09-14', al: '2028-06-10', stato: 'APERTA',
  corsi: 2, apertaIl: '2027-06-01T08:00:00Z', chiusaIl: null, contatori: contatori(), contatoriNuove: contatoriNuove(),
  precedenzeFotografateIl: null, criteriBloccati: false, ...extra,
});
export const campagna = (extra: Partial<Campagna> = {}): Campagna => ({
  ...campagnaBreve('c1', 'Piscina · 1° periodo'), corsi: [corso('k1', 'Delfino Giallo', { daProporre: 4 }), corso('k2', 'Delfino Verde', { posti: null, liberi: null })],
  stagioneNome: '2027/28', dataRiferimento: '2027-06-01', durataRiconferma: 7, durataNuova: 3, durataScorrimento: 2, scadenzaAutomatica: true,
  rifiutoTurno: 'RESTA', fratelliStessoTurno: true, prefisso: 'ISC27', raccoltaDal: '2027-08-01', chiusuraPrecedenze: '2027-08-20',
  criteri: [{ tipo: 'FREQUENTAVA', gruppoId: null, gruppoNome: null }, { tipo: 'FRATELLO', gruppoId: null, gruppoNome: null }],
  prossimaScadenza: '2027-06-14', quantiAllaProssimaScadenza: 12,
  azioni: { modifica: true, elimina: false, apri: false, prepara: false, invia: true, nuovaRichiesta: true, criteri: true },
  ...extra,
} as Campagna);

export const turno = (extra: Partial<TurnoBreve> = {}): TurnoBreve => ({
  lezioneId: 'l1', giornoSettimana: 6, inizio: '10:00:00', fine: '10:45:00', posti: 8, occupati: 6, liberi: 2, stessoOrario: true, preferenza: 1, ...extra,
});
export const riga = (id: string, nome: string, cognome: string, extra: Partial<RigaRichiesta> = {}): RigaRichiesta => ({
  id, campagnaId: 'c1', campagna: 'Piscina · 1° periodo', campagnaStato: 'APERTA', tipo: 'RICONFERMA', stato: 'PROPOSTA', personaId: `p-${id}`, nome, cognome, eta: 9,
  daCorsoId: 'k1', daCorso: 'Delfino Giallo', corsoId: 'k2', corso: 'Delfino Verde', esito: 'PASSA', volte: 1, turno: turno(), scadeIl: '2027-06-14', scadutaDaGiorni: null,
  avvisataIl: null, avvisataCome: null, conEmail: true, gruppo: null, tardiva: false, ultimoEvento: null, codice: null, posizione: null, ...extra,
});
export const richiesta = (id: string, nome: string, cognome: string, extra: Partial<RichiestaCampagna> = {}): RichiestaCampagna => ({
  ...riga(id, nome, cognome),
  tutori: [{ personaId: 't1', nome: 'Marta', cognome, relazione: 'MADRE', comunicazioni: true, email: 'marta@example.test', telefono: '333 000 1111' }],
  preferenze: [], stessoTurno: true, proposta: { id: 'pr1', tipo: 'RICONFERMA', stato: 'APERTA', turni: [turno()], inviataIl: '2027-06-07T09:00:00Z', scadeIl: '2027-06-14', avvisataIl: null, avvisataCome: null },
  proposte: [], storico: [{ id: 'e1', tipo: 'INVIATA', registratoIl: '2027-06-07T09:00:00Z', registratoDa: null, giorno: null, canale: null, nota: null, perContoDellaFamiglia: false }],
  nota: null, iscrizioneId: null, abbonamentoId: null, motivoAnnullo: null,
  arrivataIl: '2027-06-07T09:00:00Z', canale: null, qualsiasiTurno: false, categoria: null, posizione: null, totaleInGraduatoria: null, seVerificato: null, stessoTurnoDi: null,
  gruppiDichiarati: [], turniEsclusi: [], daRichiestaId: null, versoRichiestaId: null, daRichiesta: null, versoRichiesta: null,
  azioni: { invia: false, avvisata: true, rispondi: true, iscrivi: false, ripristina: false, segnaScaduta: false, cambiaCorso: false, annulla: true, nota: true,
    proponi: false, modifica: false, categoria: false, rientraNuova: false, ricevuta: false },
  ...extra,
} as RichiestaCampagna);

// ── Fase 2: richieste nuove e graduatoria (persone inventate) ──
export const categoria = (indice: number, nome: string, extra: Partial<CategoriaRichiesta> = {}): CategoriaRichiesta => ({
  indice, tipo: indice === 1 ? 'FREQUENTAVA' : indice === 2 ? 'FRATELLO' : indice === 3 ? 'GRUPPO' : 'ARRIVO', nome, motivo: null, corretta: false, ...extra,
});
export const rigaGraduatoria = (id: string, nome: string, cognome: string, extra: Partial<RigaGraduatoria> = {}): RigaGraduatoria => ({
  richiestaId: id, posizione: 1, categoria: categoria(1, 'Frequentava prima'), codice: `ISC27-${id.toUpperCase().padEnd(6, 'X')}`, personaId: `p-${id}`, nome, cognome, eta: 8,
  arrivataIl: '2027-06-15T07:12:00Z', canale: 'SPORTELLO', volte: 1, preferenze: [turno({ giornoSettimana: 1, inizio: '17:45:00' })], qualsiasiTurno: false, stato: 'IN_GRADUATORIA',
  scadeIl: null, entroIPosti: true, daVerificare: [], ...extra,
});
export const graduatoria = (extra: Partial<Graduatoria> = {}): Graduatoria => ({
  campagnaId: 'c1', corsoId: 'k2', corso: 'Delfino Verde', chiusuraPrecedenze: '2027-08-20', precedenzeFotografateIl: null, definitiva: false, postiPerINuovi: 3, totale: 5,
  categorie: [{ indice: 1, tipo: 'FREQUENTAVA', nome: 'Frequentava prima', quante: 2 }, { indice: 2, tipo: 'FRATELLO', nome: 'Fratello o sorella', quante: 1 }, { indice: 4, tipo: 'ARRIVO', nome: 'Ordine di arrivo', quante: 2 }],
  righe: [
    rigaGraduatoria('n1', 'Marco', 'Prova', { posizione: 1 }),
    rigaGraduatoria('n2', 'Emma', 'Esempio', { posizione: 2, stato: 'PROPOSTA', scadeIl: '2027-07-05', preferenze: [turno({ lezioneId: 'l2', giornoSettimana: 2, inizio: '17:00:00', liberi: 0 }), turno({ lezioneId: 'l3', giornoSettimana: 3, inizio: '16:15:00' })] }),
    rigaGraduatoria('n3', 'Tommaso', 'Modello', { posizione: 3, categoria: categoria(2, 'Fratello o sorella'), entroIPosti: true }),
    rigaGraduatoria('n4', 'Alice', 'Saggio', { posizione: 4, categoria: categoria(4, 'Ordine di arrivo'), entroIPosti: false, preferenze: [], qualsiasiTurno: true, daVerificare: ['Istituto'] }),
    rigaGraduatoria('n5', 'Nina', 'Prova', { posizione: 5, categoria: categoria(4, 'Ordine di arrivo'), entroIPosti: false, stato: 'SCADUTA', scadeIl: '2027-06-20' }),
  ],
  fuori: [rigaGraduatoria('n6', 'Elia', 'Fittizio', { posizione: null, stato: 'RINUNCIATA', entroIPosti: false })],
  ...extra,
});
/** Una richiesta nuova completa (il pannello «Domanda» e le azioni). */
export const nuova = (id: string, nome: string, cognome: string, extra: Partial<RichiestaCampagna> = {}): RichiestaCampagna => richiesta(id, nome, cognome, {
  tipo: 'NUOVA', stato: 'IN_GRADUATORIA', daCorsoId: null, daCorso: null, esito: null, turno: null, scadeIl: null, codice: 'ISC27-H6DX5J', posizione: 4, totaleInGraduatoria: 5, corso: 'Delfino Verde', corsoId: 'k2',
  canale: 'SPORTELLO', arrivataIl: '2027-06-16T15:22:00Z', qualsiasiTurno: true, preferenze: [], proposta: null,
  categoria: categoria(2, 'Fratello o sorella', { motivo: 'Nora Saggio in Delfino Giallo' }),
  storico: [{ id: 'e1', tipo: 'RICHIESTA', registratoIl: '2027-06-16T15:22:00Z', registratoDa: { personaId: 'p1', nome: 'Anna Prova' }, giorno: '2027-06-16', canale: 'SPORTELLO', nota: null, perContoDellaFamiglia: true }],
  azioni: { invia: false, avvisata: false, rispondi: false, iscrivi: false, ripristina: false, segnaScaduta: false, cambiaCorso: false, annulla: true, nota: true,
    proponi: true, modifica: true, categoria: true, rientraNuova: false, ricevuta: true },
  ...extra,
});
export const anteprimaNuova = (extra: Partial<AnteprimaNuova> = {}): AnteprimaNuova => ({
  categoria: categoria(4, 'Ordine di arrivo'), posizione: 7, totale: 8, postiPerINuovi: 15, seVerificato: null, fratelli: [], gruppiDichiarabili: [], avvisi: [], ...extra,
});
