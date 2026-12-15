/**
 * Messaggi transitori (toast) con supporto opzionale per «Annulla» (Undo) non bloccante.
 * Si montano una volta sola in `App.svelte` tramite `<Toast />` e si invocano da qualsiasi vista:
 *   toast.mostra('Turno confermato', { annulla: () => ripristina() });
 */

export type TonoToast = 'neutro' | 'ok' | 'avviso';

export interface OpzioniToast {
  /** Azione di annullamento: se presente compare il pulsante «Annulla». */
  annulla?: () => void | Promise<void>;
  /** Etichetta del pulsante di azione (predefinita: «Annulla»). */
  etichettaAzione?: string;
  /** Quanto resta visibile prima di sparire da solo (ms; 0 = resta aperto finché non si chiude). */
  durataMs?: number;
  /** Tono visivo del bordo/accento. */
  tono?: TonoToast;
}

export interface VoceToast {
  id: number;
  testo: string;
  tono: TonoToast;
  etichettaAzione: string;
  annulla?: () => void | Promise<void>;
  durataMs: number;
}

const MASSIMO_VISIBILI = 3;
export const DURATA_PREDEFINITA_MS = 4500;

class GestoreToast {
  elenco = $state<VoceToast[]>([]);
  private prossimoId = 1;
  private timer = new Map<number, ReturnType<typeof setTimeout>>();

  mostra(testo: string, opzioni: OpzioniToast = {}): number {
    const id = this.prossimoId++;
    const durataMs = opzioni.durataMs ?? DURATA_PREDEFINITA_MS;
    const voce: VoceToast = {
      id,
      testo,
      tono: opzioni.tono ?? 'neutro',
      etichettaAzione: opzioni.etichettaAzione ?? 'Annulla',
      annulla: opzioni.annulla,
      durataMs,
    };
    const aggiornati = [...this.elenco, voce];
    while (aggiornati.length > MASSIMO_VISIBILI) {
      const rimosso = aggiornati.shift();
      if (rimosso) this.fermaTimer(rimosso.id);
    }
    this.elenco = aggiornati;
    if (durataMs > 0) this.avviaTimer(id, durataMs);
    return id;
  }

  chiudi(id: number) {
    this.fermaTimer(id);
    this.elenco = this.elenco.filter((v) => v.id !== id);
  }

  pausa(id: number) {
    this.fermaTimer(id);
  }

  riprendi(id: number) {
    const v = this.elenco.find((t) => t.id === id);
    if (v && v.durataMs > 0) this.avviaTimer(id, v.durataMs);
  }

  async eseguiAzione(id: number) {
    const v = this.elenco.find((t) => t.id === id);
    if (!v) return;
    this.chiudi(id);
    if (v.annulla) await v.annulla();
  }

  svuota() {
    for (const id of this.timer.keys()) this.fermaTimer(id);
    this.elenco = [];
  }

  private avviaTimer(id: number, ms: number) {
    this.fermaTimer(id);
    this.timer.set(
      id,
      setTimeout(() => this.chiudi(id), ms),
    );
  }

  private fermaTimer(id: number) {
    const t = this.timer.get(id);
    if (t !== undefined) {
      clearTimeout(t);
      this.timer.delete(id);
    }
  }
}

export const toast = new GestoreToast();
