import { quanti } from './plurali';
import type { OpzioneVista } from './viste';

/** Le viste delle Scadenze (barra di pagina): l'elenco per urgenza o il calendario delle prossime settimane. */
export const VISTE_SCADENZE: Omit<OpzioneVista, 'solo'>[] = [
  { id: 'elenco', nome: 'Elenco' },
  { id: 'calendario', nome: 'Calendario' },
];

/** «Entro quanti giorni»: tre scelte (un segmentato non ha più di tre voci). La partenza è 30. */
export const ENTRO_SCADENZE = [7, 30, 60] as const;
export const ENTRO_PARTENZA = 30;

/** Il conto della barra di selezione: «1 scadenza selezionata», «3 scadenze selezionate». */
export const scadenzeSelezionate = (n: number) => `${quanti(n, 'scadenza', 'scadenze')} ${n === 1 ? 'selezionata' : 'selezionate'}`;

/**
 * La nota accanto al conto: a quante si può mandare il promemoria (serve l'email, e per il certificato mai consegnato non c'è
 * un modello) e che le altre vanno chiamate. `possibili` sono le scelte con un promemoria possibile, non solo quelle con l'email.
 */
export function notaSelezione(scelte: number, possibili: number): string {
  if (possibili === 0) return scelte === 1 ? 'Nessun promemoria possibile: va chiamata' : 'Nessun promemoria possibile: vanno chiamate';
  if (possibili === scelte) return `${possibili} con l'email`;
  return `${possibili} con l'email · ${scelte - possibili === 1 ? "l'altra va chiamata" : 'le altre vanno chiamate'}`;
}

/** «1 scadenza», «12 scadenze». */
export const quanteScadenze = (n: number) => quanti(n, 'scadenza', 'scadenze');

/** «e un'altra», «e altre 3» (mai «e altre 1»). */
export const eAltre = (n: number) => (n === 1 ? "e un'altra" : `e altre ${n}`);

/** Le righe di un gruppo che si vedono subito; il resto si apre con «Mostra tutte». */
export const RIGHE_VISIBILI = 25;

/** Il pulsante che apre o chiude il resto di un gruppo: «Mostra tutte le 38» / «Solo le prime 25». */
export const apriGruppo = (aperto: boolean, totale: number) => (aperto ? `Solo le prime ${RIGHE_VISIBILI}` : `Mostra tutte le ${totale}`);

/** L'avviso della posta non configurata: due righe, l'attacco in grassetto (MessaggioBlocco, tipo `avviso`). */
export const AVVISO_POSTA = 'Posta non configurata: i promemoria si registrano ma non partono.\nDove vederli: nella scheda del cliente e in Promemoria email.';
