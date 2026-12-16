import { api, type AvvisoStaff, type ElencoAvvisi, type RiepilogoAvvisi } from './api';
import { attesaProssima, segnaLettoInLocale, togliAvviso, unisciUrgenti } from './avvisi';

/**
 * Lo stato vivo degli avvisi dello staff (ADR 0039): il riepilogo, l'elenco della tendina e il fumetto degli urgenti.
 * Una sola interrogazione leggera (R18, R20): subito all'avvio, a ogni cambio di pagina, quando la finestra torna visibile
 * e poi ogni `aggiornaTraSecondi` indicati dal server; con la finestra nascosta non si chiede.
 */
class StatoAvvisi {
  riepilogo = $state<RiepilogoAvvisi | null>(null);
  /** L'elenco della tendina, caricato quando si apre. */
  elenco = $state<ElencoAvvisi | null>(null);
  /** Gli urgenti nuovi del fumetto al banco (al massimo 6). */
  fumetto = $state<AvvisoStaff[]>([]);
  /** La vista `#/avvisi` è aperta (sul telefono): la campanella lo dice con `aria-expanded`. */
  vistaAperta = $state(false);
  /** L'elenco è in uso (tendina o vista aperta): a ogni giro si rilegge anche quello. */
  elencoInUso = false;

  private dopo: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inCorso = false;
  private ancora = false;
  private attivo = false;
  private account: string | null = null;
  /** Cambia a ogni avvio e a ogni arresto: la risposta di una richiesta partita per un altro account si butta. */
  private generazione = 0;

  /**
   * Parte per l'account indicato. Con il cambio operatore (PIN) l'account cambia senza ricaricare la pagina: se è un altro,
   * si azzera tutto (riepilogo, urgenti già visti, elenco) e si riparte da capo, senza ripescare i passaggi degli altri.
   */
  avvia(accountId: string | null = null) {
    if (this.attivo && this.account === accountId) return;
    if (this.attivo) this.ferma();
    this.account = accountId;
    this.attivo = true;
    document.addEventListener('visibilitychange', this.alCambioVisibilita);
    void this.aggiorna();
  }

  /** Si ferma e si svuota: all'uscita, al blocco per inattività e al cambio di operatore. */
  ferma() {
    this.attivo = false;
    this.generazione++;
    this.inCorso = false;
    this.ancora = false;
    this.account = null;
    clearTimeout(this.timer);
    document.removeEventListener('visibilitychange', this.alCambioVisibilita);
    this.riepilogo = null;
    this.elenco = null;
    this.fumetto = [];
    this.dopo = null;
  }

  private alCambioVisibilita = () => {
    if (!document.hidden) void this.aggiorna();
  };

  /** Chiede il riepilogo (e l'elenco, se è in uso) e programma il prossimo giro. */
  async aggiorna() {
    if (!this.attivo) return;
    if (this.inCorso) {
      this.ancora = true;
      return;
    }
    if (document.hidden) return;
    this.inCorso = true;
    clearTimeout(this.timer);
    const gen = this.generazione;
    try {
      const r = await api.avvisiRiepilogo(this.dopo ?? undefined);
      if (gen !== this.generazione) return;
      if (this.attivo && r && typeof r === 'object' && Array.isArray(r.daFare)) {
        this.riepilogo = { ...r, nuoviUrgenti: r.nuoviUrgenti ?? [] };
        this.dopo = r.ora;
        if (r.nuoviUrgenti?.length) this.fumetto = unisciUrgenti(this.fumetto, r.nuoviUrgenti);
      }
      if (this.elencoInUso) await this.caricaElenco();
    } catch {
      /* si riprova al giro dopo */
    } finally {
      if (gen !== this.generazione) return;
      this.inCorso = false;
      if (this.attivo) {
        if (this.ancora) {
          this.ancora = false;
          void this.aggiorna();
        } else {
          const ms = attesaProssima(this.riepilogo, document.hidden);
          if (ms !== null) this.timer = setTimeout(() => void this.aggiorna(), ms);
        }
      }
    }
  }

  async caricaElenco() {
    try {
      const gen = this.generazione;
      const e = await api.avvisi();
      if (gen === this.generazione && e && Array.isArray(e.daLeggere)) this.elenco = { ...e, giaLetti: e.giaLetti ?? [] };
    } catch {
      /* resta l'elenco di prima */
    }
  }

  /** Segna letto subito a vista, poi lo dice al server; se non riesce si rilegge com'è davvero. */
  async segnaLetto(a: AvvisoStaff) {
    if (a.letto) return;
    const ora = new Date().toISOString();
    if (this.elenco) this.elenco = { ...this.elenco, ...segnaLettoInLocale(this.elenco, a.id, ora) };
    this.fumetto = togliAvviso(this.fumetto, a.id);
    if (this.riepilogo && this.riepilogo.daLeggere > 0) {
      this.riepilogo = {
        ...this.riepilogo,
        daLeggere: this.riepilogo.daLeggere - 1,
        urgentiDaLeggere: Math.max(0, this.riepilogo.urgentiDaLeggere - (a.categoria === 'URGENTE' ? 1 : 0)),
      };
    }
    try {
      await api.avvisoLetto(a.id);
    } catch {
      await this.aggiorna();
    }
  }

  async segnaTutti() {
    try {
      await api.avvisiLetti(this.riepilogo?.ora);
    } catch {
      /* si rilegge sotto */
    }
    this.fumetto = [];
    await this.aggiorna();
    await this.caricaElenco();
  }

  /** La «×» del fumetto: toglie solo il fumetto, l'avviso resta da leggere (R7). */
  chiudiFumetto(id: string) {
    this.fumetto = togliAvviso(this.fumetto, id);
  }
}

export const avvisiStato = new StatoAvvisi();
