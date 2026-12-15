import { api, ErroreApi, type AbbinamentoLettore } from './api';
import {
  ascoltaLettoreNfc,
  avviaLettoreNfc,
  fermaLettoreNfc,
  lettoriNfc,
  nelProgramma,
  statoLettoreNfc,
  type OrdineByteNfc,
  type StatoLettoreNfc,
} from './dispositivi';
import { creaCatturaTastiera } from './lettoreScrivania';

const CHIAVE_ATTIVO = 'leone:nfc-scrivania-attivo';
const CHIAVE_ORDINE = 'leone:nfc-scrivania-ordine';
const CHIAVE_LETTORE = 'leone:nfc-scrivania-lettore';
const CHIAVE_TASTIERA = 'leone:nfc-tastiera-globale';

function leggiLocale(chiave: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(chiave) : null;
  } catch {
    return null;
  }
}

function salvaLocale(chiave: string, valore: string | null) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (valore === null) localStorage.removeItem(chiave);
    else localStorage.setItem(chiave, valore);
  } catch {
    /* nessuna memoria locale */
  }
}

/**
 * Canale unico dei lettori di braccialetti per questo PC (ADR 0017, ADR 0037):
 * - telefono Android abbinato via QR;
 * - lettore USB PC/SC nativo dentro il programma per Windows (Tauri);
 * - cattura tastiera globale opzionale per i lettori USB in emulazione tastiera.
 *
 * Tutti i codici letti vanno alla pagina che li sta ascoltando per ultima (`ascolta(...)`):
 * il tornello, la ricerca clienti oppure «Assegna un braccialetto» nella scheda del cliente.
 */
class LettoreTelefono {
  abbinamento = $state<AbbinamentoLettore | null>(null);
  /** quando il telefono si è fatto vivo l'ultima volta */
  telefonoVisto = $state<string | null>(null);
  ultimo = $state<{ codice: string; quando: number } | null>(null);
  errore = $state('');

  /** Stato del lettore PC/SC nel programma per Windows (null fuori da Tauri o prima dell'avvio). */
  scrivania = $state<StatoLettoreNfc | null>(null);
  scrivaniaUltimo = $state<{ codice: string; lettore: string; quando: number } | null>(null);
  scrivaniaErrore = $state('');
  ordineByte = $state<OrdineByteNfc>('standard');
  lettoreScelto = $state('');
  catturaTastiera = $state(false);

  private dopo = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private gestori: ((codice: string) => void)[] = [];
  private scrivaniaAvviata = false;
  private smettiEventiNfc: (() => void) | null = null;
  private smettiTastiera: (() => void) | null = null;

  constructor() {
    try {
      const salvato = sessionStorage.getItem('lettore-telefono');
      if (salvato) {
        const a = JSON.parse(salvato) as AbbinamentoLettore & { dopo?: number };
        this.abbinamento = a;
        this.dopo = a.dopo ?? 0;
        this.avvia();
      }
    } catch {
      /* niente memoria della scheda: si rifà l'abbinamento */
    }
    const ordineSalvato = leggiLocale(CHIAVE_ORDINE);
    if (ordineSalvato === 'invertito' || ordineSalvato === 'standard') this.ordineByte = ordineSalvato;
    this.lettoreScelto = leggiLocale(CHIAVE_LETTORE) ?? '';
    if (leggiLocale(CHIAVE_TASTIERA) === '1') {
      this.catturaTastiera = true;
      this.attaccaTastiera();
    }
  }

  /** Il telefono è collegato se si è fatto vivo nell'ultimo minuto (si presenta ogni 20 secondi). */
  get collegato(): boolean {
    return !!this.telefonoVisto && Date.now() - Date.parse(this.telefonoVisto) < 60_000;
  }

  /** Vero se l'ascolto PC/SC nel programma Windows è acceso. */
  get scrivaniaAttiva(): boolean {
    return !!this.scrivania?.attivo;
  }

  /** Vero se l'ascolto PC/SC è acceso e un lettore USB è presente. */
  get scrivaniaCollegata(): boolean {
    return !!this.scrivania?.attivo && !!this.scrivania?.lettore;
  }

  /** La pagina riceve i codici letti finché non chiama la funzione restituita. Vince l'ultima che si è messa in ascolto. */
  ascolta(gestore: (codice: string) => void): () => void {
    this.gestori.push(gestore);
    void this.inizializzaScrivania();
    return () => {
      this.gestori = this.gestori.filter((g) => g !== gestore);
    };
  }

  /** Inoltra un codice letto dal lettore da scrivania o dalla cattura tastiera al gestore attivo. */
  inoltra(codice: string, fonte: 'pcsc' | 'tastiera' = 'pcsc', lettore = '') {
    this.scrivaniaUltimo = {
      codice,
      lettore: lettore || (fonte === 'tastiera' ? 'Tastiera USB' : 'Lettore USB'),
      quando: Date.now(),
    };
    this.gestori.at(-1)?.(codice);
  }

  /** Inizializza l'ascolto degli eventi Tauri una sola volta e ripristina lo stato salvato sul PC. */
  async inizializzaScrivania() {
    if (this.scrivaniaAvviata) return;
    if (!nelProgramma()) return;
    this.scrivaniaAvviata = true;
    try {
      this.smettiEventiNfc = await ascoltaLettoreNfc(
        (ev) => this.inoltra(ev.codice, 'pcsc', ev.lettore),
        (stato) => this.applicaStatoScrivania(stato),
      );
      const corrente = await statoLettoreNfc();
      if (corrente) this.applicaStatoScrivania(corrente);
      if (leggiLocale(CHIAVE_ATTIVO) === '1' && !corrente?.attivo) {
        await this.attivaScrivania();
      }
    } catch (e) {
      this.scrivaniaErrore = e instanceof Error ? e.message : 'Lettore NFC non disponibile.';
    }
  }

  async aggiornaLettoriScrivania() {
    if (!nelProgramma()) return;
    this.scrivaniaErrore = '';
    try {
      const lista = await lettoriNfc();
      const stato = await statoLettoreNfc();
      if (stato) {
        this.applicaStatoScrivania({ ...stato, lettori: lista });
      } else {
        this.scrivania = {
          attivo: false,
          lettore: lista[0] ?? null,
          lettori: lista,
          ordineByte: this.ordineByte,
          ultimoCodice: null,
          errore: null,
        };
      }
    } catch (e) {
      this.scrivaniaErrore = e instanceof Error ? e.message : 'Non riesco a cercare i lettori NFC.';
    }
  }

  async attivaScrivania() {
    if (!nelProgramma()) return;
    this.scrivaniaErrore = '';
    await this.inizializzaScrivania();
    try {
      const stato = await avviaLettoreNfc(this.lettoreScelto || null, this.ordineByte);
      if (stato) this.applicaStatoScrivania(stato);
      salvaLocale(CHIAVE_ATTIVO, '1');
    } catch (e) {
      this.scrivaniaErrore = e instanceof Error ? e.message : 'Non riesco ad avviare il lettore NFC.';
    }
  }

  async fermaScrivania() {
    if (!nelProgramma()) return;
    this.scrivaniaErrore = '';
    try {
      const stato = await fermaLettoreNfc();
      if (stato) this.applicaStatoScrivania(stato);
      salvaLocale(CHIAVE_ATTIVO, '0');
    } catch (e) {
      this.scrivaniaErrore = e instanceof Error ? e.message : 'Non riesco a fermare il lettore NFC.';
    }
  }

  async impostaOrdineByte(ordine: OrdineByteNfc) {
    this.ordineByte = ordine;
    salvaLocale(CHIAVE_ORDINE, ordine);
    if (this.scrivaniaAttiva) {
      await this.attivaScrivania();
    }
  }

  async impostaLettoreScelto(nome: string) {
    this.lettoreScelto = nome;
    salvaLocale(CHIAVE_LETTORE, nome || null);
    if (this.scrivaniaAttiva) {
      await this.attivaScrivania();
    }
  }

  impostaCatturaTastiera(attiva: boolean) {
    this.catturaTastiera = attiva;
    salvaLocale(CHIAVE_TASTIERA, attiva ? '1' : '0');
    if (attiva) this.attaccaTastiera();
    else this.staccaTastiera();
  }

  /** Solo per i test: azzera lo stato del lettore da scrivania e stacca eventuali listener. */
  ripristinaScrivaniaPerTest() {
    this.staccaTastiera();
    this.smettiEventiNfc?.();
    this.smettiEventiNfc = null;
    this.scrivaniaAvviata = false;
    this.scrivania = null;
    this.scrivaniaUltimo = null;
    this.scrivaniaErrore = '';
    this.ordineByte = 'standard';
    this.lettoreScelto = '';
    this.catturaTastiera = false;
  }

  private applicaStatoScrivania(stato: StatoLettoreNfc) {
    this.scrivania = stato;
    this.scrivaniaErrore = stato.errore ?? '';
    if (!this.lettoreScelto && stato.lettore) this.lettoreScelto = stato.lettore;
  }

  private attaccaTastiera() {
    if (this.smettiTastiera) return;
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const cattura = creaCatturaTastiera((codice) => this.inoltra(codice, 'tastiera'));
    const gestore = (e: KeyboardEvent) => {
      if (cattura.gestisci(e)) e.preventDefault();
    };
    window.addEventListener('keydown', gestore);
    this.smettiTastiera = () => {
      window.removeEventListener('keydown', gestore);
      cattura.azzera();
    };
  }

  private staccaTastiera() {
    this.smettiTastiera?.();
    this.smettiTastiera = null;
  }

  async abbina() {
    this.errore = '';
    try {
      this.abbinamento = await api.abbinaLettore();
      this.dopo = 0;
      this.telefonoVisto = null;
      this.ultimo = null;
      this.salva();
      this.avvia();
    } catch (e) {
      this.errore = e instanceof ErroreApi ? e.message : 'Non riesco a preparare l\'abbinamento.';
    }
  }

  async scollega() {
    const a = this.abbinamento;
    this.ferma();
    if (a) await api.scollegaLettore(a.id).catch(() => {});
  }

  private ferma() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.abbinamento = null;
    this.telefonoVisto = null;
    try {
      sessionStorage.removeItem('lettore-telefono');
    } catch {
      /* nessuna memoria */
    }
  }

  private salva() {
    try {
      if (this.abbinamento) sessionStorage.setItem('lettore-telefono', JSON.stringify({ ...this.abbinamento, dopo: this.dopo }));
    } catch {
      /* nessuna memoria */
    }
  }

  private avvia() {
    if (this.timer) clearTimeout(this.timer);
    const giro = async () => {
      const a = this.abbinamento;
      if (!a) return;
      try {
        const r = await api.lettureLettore(a.id, this.dopo);
        if (this.abbinamento?.id !== a.id) return;
        this.telefonoVisto = r.telefonoVistoIl;
        this.errore = '';
        for (const l of r.letture) {
          this.dopo = Math.max(this.dopo, l.numero);
          this.ultimo = { codice: l.codice, quando: Date.now() };
          this.gestori.at(-1)?.(l.codice);
        }
        if (r.letture.length) this.salva();
      } catch (e) {
        if (e instanceof ErroreApi && e.status === 404) {
          this.ferma();
          this.errore = 'L\'abbinamento con il telefono è scaduto: rifallo.';
          return;
        }
        this.errore = 'Non riesco a sentire il server: riprovo.';
      }
      this.timer = setTimeout(giro, document.hidden ? 3000 : 700);
    };
    giro();
  }
}

export const lettoreTelefono = new LettoreTelefono();

/**
 * L'indirizzo da aprire sul telefono. Se il PC usa «localhost» (sviluppo, o il programma per Windows collegato a
 * localhost) il telefono non lo raggiungerebbe: si usa l'indirizzo del PC in rete, che Vite conosce.
 */
export function indirizzoPerTelefono(origine = location.origin, rete: string[] = __INDIRIZZI_RETE__): { url: string; localhost: boolean; sviluppo: boolean } {
  const u = new URL(origine);
  const locale = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (locale && rete.length) u.hostname = rete[0];
  return { url: u.origin, localhost: locale && !rete.length, sviluppo: locale };
}
