/**
 * Il messaggio dopo un'azione, uno solo per pagina (design system, «Messaggio dopo un'azione»): la pagina tiene un
 * `MessaggioPagina` e ogni card chiede «è il mio?» con `messaggioIn`. Il più recente toglie il precedente perché è
 * un solo valore: chi agisce altrove lo sostituisce.
 */
export interface MessaggioPagina {
  /** La card dove si è agito (un nome scelto dalla pagina: «pagina», «gruppo:scaduti», «da-incassare»…) */
  dove: string;
  tipo: 'err' | 'ok' | 'avviso';
  testo: string;
}

/** Il messaggio, se è per la card `dove`; altrimenti `null`. */
export function messaggioIn(m: MessaggioPagina | null | undefined, dove: string): MessaggioPagina | null {
  return m && m.testo && m.dove === dove ? m : null;
}
