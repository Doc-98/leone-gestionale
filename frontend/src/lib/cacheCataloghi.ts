/**
 * Cache in memoria a scadenza (TTL) per i cataloghi statici del gestionale
 * (corsi, gruppi, regole borsellino, metodi di pagamento, stato chip),
 * con deduplicazione delle richieste concorrenti in volo.
 */

export const TTL_CATALOGHI_MS = 5 * 60 * 1000;

interface VoceCache {
  valore: unknown;
  scadeIl: number;
}

const voci = new Map<string, VoceCache>();
const inCorso = new Map<string, Promise<unknown>>();

/**
 * Restituisce il catalogo per `chiave`: se è in cache e non scaduto evita la richiesta;
 * se una richiesta per la stessa chiave è già in volo, condivide la stessa Promise.
 * Gli errori non vengono mai salvati in cache.
 */
export function ottieniCatalogo<T>(
  chiave: string,
  carica: () => Promise<T>,
  ttlMs = TTL_CATALOGHI_MS,
): Promise<T> {
  const ora = Date.now();
  const presente = voci.get(chiave);
  if (presente && ora < presente.scadeIl) {
    return Promise.resolve(presente.valore as T);
  }

  const pendente = inCorso.get(chiave);
  if (pendente) {
    return pendente as Promise<T>;
  }

  let sorgente: Promise<T>;
  try {
    sorgente = Promise.resolve(carica());
  } catch (err) {
    return Promise.reject(err);
  }

  const promessa = sorgente.then(
    (valore) => {
      if (inCorso.get(chiave) === promessa) {
        inCorso.delete(chiave);
        voci.set(chiave, { valore, scadeIl: Date.now() + ttlMs });
      }
      return valore;
    },
    (err) => {
      if (inCorso.get(chiave) === promessa) {
        inCorso.delete(chiave);
      }
      throw err;
    },
  );

  inCorso.set(chiave, promessa);
  return promessa;
}

/** Invalida una singola chiave oppure l'intera cache dei cataloghi. */
export function invalidaCataloghi(chiave?: string): void {
  if (chiave !== undefined) {
    voci.delete(chiave);
    inCorso.delete(chiave);
    return;
  }
  voci.clear();
  inCorso.clear();
}
