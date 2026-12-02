/**
 * Come si dispone una pagina a griglia (Pianificazione, Settimana tipo) nelle tre misure:
 * - «lato»: da 1024 px, la griglia con il pannello del turno accanto;
 * - «foglio»: da 768 a 1023 px, la stessa griglia a tutta larghezza e il pannello che si apre come foglio;
 * - «lista»: sotto i 768 px, la lista del giorno del telefono.
 */
export type Disposizione = 'lato' | 'foglio' | 'lista';

export function disposizioneGriglia(media: boolean, larga: boolean): Disposizione {
  if (larga) return 'lato';
  return media ? 'foglio' : 'lista';
}
