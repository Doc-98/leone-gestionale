import type { OpzioneVista } from './viste';

/** Le viste delle Scadenze (barra di pagina): l'elenco per urgenza o il calendario delle prossime settimane. */
export const VISTE_SCADENZE: Omit<OpzioneVista, 'solo'>[] = [
  { id: 'elenco', nome: 'Elenco' },
  { id: 'calendario', nome: 'Calendario' },
];

/** «Entro quanti giorni»: tre scelte (un segmentato non ha più di tre voci). La partenza è 30. */
export const ENTRO_SCADENZE = [7, 30, 60] as const;
export const ENTRO_PARTENZA = 30;
