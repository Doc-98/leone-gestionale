<script lang="ts">
  import Azione from '../components/Azione.svelte';
  import ErroreCampo from '../components/ErroreCampo.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MenuAltro from '../components/MenuAltro.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import RigaSwitch from '../components/RigaSwitch.svelte';
  import Schede from '../components/Schede.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { onDestroy, tick, untrack } from 'svelte';
  import {
    api, ErroreApi, messaggioErrore,
    type Abbonamento, type Braccialetto, type Conto, type Corso, type GruppoClienti, type MetodoPagamento, type ModoRestituzione, type RegoleBorsellino,
    type Restituzione, type Rimborso, type SchedaAccessi, type SchedaBorsellino, type SchedaCliente, type Sesso, type StatoCreditiBraccialetto,
  } from '../lib/api';
  import { dataBreve, dataDi, dataOra, iso } from '../lib/date';
  import { impila } from '../lib/impila';
  import { euro, importoNonValido, numeroDa } from '../lib/numeri';
  import { crediti as nCrediti, quanti } from '../lib/plurali';
  import { lettoreChip, lettoreSimulato } from '../lib/chip.svelte';
  import { leggiConNfc, motivoNfcAssente, nfcDisponibile, normalizzaCodice } from '../lib/nfc';
  import { sessione } from '../lib/sessione.svelte';
  import { ricordaAperto } from '../lib/recenti';
  import ConsensiCliente from '../components/ConsensiCliente.svelte';
  import BorsellinoCliente from '../components/BorsellinoCliente.svelte';
  import ContoCliente from '../components/ContoCliente.svelte';
  import EsitoTornello from '../components/EsitoTornello.svelte';
  import FamigliaCliente from '../components/FamigliaCliente.svelte';
  import TurniCliente from '../components/TurniCliente.svelte';
  import VenditaListino from '../components/VenditaListino.svelte';
  import LettoreTelefonoPc from '../components/LettoreTelefonoPc.svelte';
  import { lettoreTelefono } from '../lib/lettore.svelte';
  import { adattaCifra } from '../lib/adattaCifra';
  import { calcoloRimborso, conAvvisoAggiornamento, STATO_BRACCIALETTO, statoAbbonamento, statoCertificato, statoQuota, statoTesseramento, testoRimborso, type Esito } from '../lib/scheda';
  import { scorriQui } from '../lib/scorri';
  import { CARICO } from '../lib/testi';
  import type { VoceMenu } from '../lib/menu';
  import type { Scheda as SchedaTab } from '../lib/schede';

  /**
   * La scheda di un cliente per la segreteria. In alto il riassunto, sempre visibile: chi è, come andrebbe adesso al
   * tornello, quanto deve, credito e crediti, braccialetto, e le azioni di tutti i giorni (pagamento, abbonamento,
   * ricarica; le rare in «Altre azioni»). Sotto, cinque schede: corsi e abbonamenti, pagamenti e borsellino, accessi,
   * anagrafica e famiglia, documenti; ognuna segnala se c'è qualcosa da fare. Ogni apertura si registra.
   */
  let { personaId }: { personaId: string } = $props();
  const id = untrack(() => personaId);
  const oggi = iso(new Date());

  let cliente = $state<SchedaCliente | null>(null);
  let accessi = $state<SchedaAccessi | null>(null);
  let corsi = $state<Corso[]>([]);
  /** Solo la scheda che non si apre: tutto il resto scrive il messaggio nella card dove si è toccato (`esiti`). */
  let errore = $state('');
  let conferma = $state('');
  type Card = 'anagrafica' | 'braccialetti' | 'ban' | 'permessi' | 'certificato' | 'tesseramento' | 'abbonamenti' | 'turni' | 'famiglia' | 'consensi';
  /** Il messaggio dell'ultima azione, nella card dove si è toccato: uno solo in tutta la pagina, un solo posto per tutti i componenti. */
  let esiti = $state<Partial<Record<Card, Esito>>>({});
  const messaggia = (dove: Card, testo: string, tipo: Esito['tipo'] = 'ok') => (esiti = { [dove]: { tipo, testo } });
  /** Cresce a ogni registrazione: il conto dei pagamenti si ricarica (un abbonamento venduto crea i suoi addebiti). */
  let versione = $state(0);

  const daiGolden = $derived(sessione.puo('GOLDEN_PASS'));

  /** Il ricaricamento dopo un'azione è fallito: l'azione c'è stata, ma la scheda mostrata non è aggiornata. */
  class ErroreAggiornamento extends Error {}
  const erroreAggiornamento = (e: unknown) => {
    const motivo = messaggioErrore(e, 'il server non risponde.').replace(/\s*\n\s*/g, ' ').replace(/\.$/, '');
    return new ErroreAggiornamento(`Non riesco ad aggiornare la scheda: ${motivo}.\nRicarica la pagina: l'ultima azione potrebbe essere già registrata.`);
  };
  /** Legge la scheda. Al primo caricamento un errore apre la schermata d'errore; dopo, si rilancia: chi ha chiamato lo mostra nella sua card. */
  async function carica() {
    try {
      [cliente, accessi] = await Promise.all([api.schedaCliente(id), api.schedaAccessi(id)]);
      const p = cliente.persona;
      ricordaAperto({ id: p.id, nome: p.nome, cognome: p.cognome, eta: p.eta });
    } catch (e) {
      if (cliente) {
        throw erroreAggiornamento(e);
      }
      errore = messaggioErrore(e, 'Non riesco ad aprire la scheda.');
    }
  }
  carica().catch(() => {});
  api.corsi().then((c) => (corsi = c.filter((x) => x.attivo))).catch(() => {});

  // ── Gruppi di clienti ─────────────────────────────────────────────────
  let gruppi = $state<GruppoClienti[]>([]);
  let nuovoGruppo = $state('');
  api.gruppi().then((g) => (gruppi = g)).catch(() => {});
  const gruppiLiberi = $derived(gruppi.filter((g) => g.attivo && !cliente?.gruppi.some((x) => x.gruppoId === g.id)));
  async function aggiungiGruppo() {
    const g = gruppi.find((x) => x.id === nuovoGruppo);
    if (!g) return;
    if (await esegui('anagrafica', () => api.aggiungiAlGruppo(id, g.id), `Aggiunto al gruppo «${g.nome}».`)) nuovoGruppo = '';
  }

  /** Fa l'azione, ricarica la scheda e scrive il messaggio nella card `dove` (anche l'errore, a due righe con l'attacco in grassetto). */
  async function esegui(dove: Card, azione: () => Promise<unknown>, fatto: string) {
    esiti = {};
    conferma = '';
    try {
      await azione();
    } catch (e) {
      messaggia(dove, messaggioErrore(e), 'err');
      return false;
    }
    // l'azione è riuscita: se la scheda non si ricarica, lo stesso messaggio lo dice (avviso), non un errore a parte
    let aggiornato = true;
    try {
      await carica();
    } catch (e) {
      if (!(e instanceof ErroreAggiornamento)) throw e;
      aggiornato = false;
    }
    versione++;
    messaggia(dove, conAvvisoAggiornamento(fatto, aggiornato), aggiornato ? 'ok' : 'avviso');
    return true;
  }
  /** Dopo un pagamento o una ricarica (card «Pagamenti e borsellino»): ricarica scheda e riassunto. Falso se non riesce: chi ha agito lo scrive nel suo messaggio. */
  async function aggiornaDopoConti(): Promise<boolean> {
    try {
      await carica();
      await caricaRiassunto();
      return true;
    } catch {
      return false;
    }
  }
  /** Chi sta per fare un'azione (pagamento, ricarica) azzera il messaggio di prima: in tutta la pagina ce n'è uno solo. */
  const azzeraEsiti = () => { esiti = {}; };
  /** L'`esegui` che i componenti figli chiamano: il messaggio resta nella loro card. */
  const eseguiIn = (dove: Card) => (azione: () => Promise<unknown>, fatto: string) => esegui(dove, azione, fatto);
  const eseguiTurni = eseguiIn('turni');
  const eseguiFamiglia = eseguiIn('famiglia');
  const eseguiConsensi = eseguiIn('consensi');
  const eseguiAbbonamenti = eseguiIn('abbonamenti');

  /** Le azioni pericolose chiedono un secondo clic. */
  function confermato(chiave: string) {
    if (conferma === chiave) return true;
    conferma = chiave;
    return false;
  }

  // ── Braccialetti ──────────────────────────────────────────────────────
  let nuovoCodice = $state('');
  let banBraccialetto = $state<{ id: string; motivo: string } | null>(null);
  let nfcAttivo = $state(false);
  let fermaNfc: AbortController | null = null;

  async function leggiNfc() {
    fermaNfc = new AbortController();
    try {
      await leggiConNfc((c) => {
        nuovoCodice = c;
        fermaNfc?.abort();
        nfcAttivo = false;
      }, fermaNfc.signal);
      nfcAttivo = true;
    } catch {
      messaggia('braccialetti', "L'NFC non parte: non riesco ad avviarlo.\nScrivi il codice: o usa il lettore.", 'err');
    }
  }
  onDestroy(() => fermaNfc?.abort());
  // con il telefono abbinato come lettore, il codice letto va nel campo «Assegna un braccialetto»
  onDestroy(lettoreTelefono.ascolta((c) => (nuovoCodice = c)));

  // regole del borsellino (cauzione, crediti alla riconsegna e allo smarrimento) e metodi per restituire i soldi
  let regole = $state<RegoleBorsellino | null>(null);
  let metodi = $state<MetodoPagamento[]>([]);
  api.regoleBorsellino().then((r) => (regole = r)).catch(() => {});
  api.metodiPagamento().then((m) => (metodi = m.filter((x) => x.attivo && !x.borsellino && !x.daIncassare))).catch(() => {});
  let conCauzione = $state(true);

  const assegna = async () => {
    const c = normalizzaCodice(nuovoCodice);
    const cauzione = !!regole && regole.cauzione > 0 && conCauzione;
    if (await esegui('braccialetti', () => api.assegnaBraccialetto(id, c, undefined, cauzione), `Braccialetto ${c} assegnato${cauzione ? `: cauzione di ${euro(regole!.cauzione)} tra i pagamenti` : ''}.`)) {
      nuovoCodice = '';
      conCauzione = true;
    }
  };

  async function smarrito(b: Braccialetto) {
    let persi = 0;
    const ok = await esegui('braccialetti', async () => (persi = (await api.statoBraccialetto(b.id, 'SMARRITO')).creditiPersi), `${b.codice} segnato come smarrito: al tornello darà rosso.`);
    if (ok && persi > 0) messaggia('braccialetti', `${b.codice} segnato come smarrito: al tornello darà rosso. ${nCrediti(persi)} di phon e docce persi (regola della società).`);
  }

  // ── Riconsegna ────────────────────────────────────────────────────────
  /** Crediti sul braccialetto (ADR 0025): prima di rimborsarli si leggono, dal lettore o dal display della macchina. */
  let chip = $state<StatoCreditiBraccialetto | null>(null);
  api.statoCreditiBraccialetto().then((c) => (chip = c)).catch(() => {});
  const lettoreRiconsegna = $derived(lettoreChip(chip).lettore);
  type Riconsegna = { id: string; cauzione: ModoRestituzione | 'TRATTIENI'; crediti: boolean; modoCrediti: ModoRestituzione; metodoId: string;
    /** sul braccialetto: letto (o scritto dal display), oppure si rimborsa l'ultimo saldo visto */
    saldoChip: 'da_leggere' | 'letto' | 'ultimo'; display: string; letti: number | null };
  let riconsegna = $state<Riconsegna | null>(null);
  const ultimoAttivo = (b: Braccialetto) => !accessi?.braccialetti.some((x) => x.id !== b.id && x.stato === 'ATTIVO');
  function apriRiconsegna(b: Braccialetto) {
    const regola = regole?.cauzioneRiconsegna ?? 'A_SCELTA';
    const modo: ModoRestituzione = regola === 'A_SCELTA' ? 'DENARO' : regola;
    riconsegna = { id: b.id, cauzione: modo, crediti: (regole?.creditiRiconsegna ?? true) && ultimoAttivo(b), modoCrediti: regola === 'A_SCELTA' ? 'BORSELLINO' : regola,
      metodoId: metodi[0]?.id ?? '', saldoChip: chip?.sulBraccialetto ? 'da_leggere' : 'letto', display: '', letti: null };
  }
  /** Legge i crediti del braccialetto da riconsegnare (dal lettore, o quelli scritti dal display): il registro si allinea. */
  async function leggiPerRiconsegna(b: Braccialetto, daDisplay: boolean) {
    const r = riconsegna!;
    esiti = {};
    try {
      if (lettoreRiconsegna?.tipo === 'simulato') lettoreSimulato.appoggia(b.codice);
      const e = daDisplay ? await api.leggiChip(b.id, { crediti: Number(r.display) })
        : await api.leggiChip(b.id, { memoria: await lettoreRiconsegna!.leggi(chip!.accesso!) });
      if (e.inSospeso) throw new Error('Ricarica in sospeso: su questo braccialetto ce n\'è una non registrata.\nRegistrala o annullala: dal borsellino, prima della riconsegna.');
      r.letti = e.crediti;
      r.saldoChip = 'letto';
    } catch (e) {
      messaggia('braccialetti', e instanceof ErroreApi || !(e instanceof Error) ? messaggioErrore(e) : e.message, 'err');
    }
  }
  /** Dopo la riconsegna il braccialetto si azzera, perché chi lo riceverà non trovi i crediti di un altro. */
  async function azzeraChip(b: Braccialetto): Promise<string> {
    if (!chip?.sulBraccialetto) return '';
    if (!lettoreRiconsegna) return ' Azzera i crediti sul braccialetto prima di darlo a qualcun altro.';
    try {
      if (lettoreRiconsegna.tipo === 'simulato') lettoreSimulato.appoggia(b.codice);
      const memoria = await lettoreRiconsegna.leggi(chip.accesso!);
      const a = await api.azzeraChip(b.id, memoria);
      await lettoreRiconsegna.scrivi(memoria.uid, a.scrivi, chip.accesso!);
      await api.leggiChip(b.id, { memoria: await lettoreRiconsegna.leggi(chip.accesso!) });
      return ' Braccialetto azzerato.';
    } catch (e) {
      return ` Non sono riuscito ad azzerarlo (${e instanceof Error ? e.message : e}): fallo prima di darlo a qualcun altro.`;
    }
  }
  async function confermaRiconsegna(b: Braccialetto) {
    const r = riconsegna!;
    let esito: Awaited<ReturnType<typeof api.riconsegnaBraccialetto>> | undefined;
    const ok = await esegui('braccialetti', async () => (esito = await api.riconsegnaBraccialetto(b.id, { cauzione: r.cauzione, crediti: r.crediti ? r.modoCrediti : null,
      metodoId: r.cauzione === 'DENARO' || (r.crediti && r.modoCrediti === 'DENARO') ? r.metodoId || null : null })), `${b.codice} riconsegnato.`);
    if (ok && esito) {
      const dove = (m: string | null) => (m === 'DENARO' ? 'in denaro' : 'nel borsellino');
      const parti = [esito.cauzione > 0 ? `cauzione di ${euro(esito.cauzione)} restituita ${dove(esito.modoCauzione)}` : esito.modoCauzione === 'TRATTIENI' ? 'cauzione trattenuta' : '',
        esito.crediti > 0 ? `${nCrediti(esito.crediti)} rimborsati ${dove(esito.modoCrediti)} (${euro(esito.valoreCrediti)})` : ''].filter(Boolean);
      const azzerato = await azzeraChip(b);
      messaggia('braccialetti', `${b.codice} riconsegnato${parti.length ? ': ' + parti.join(', ') : ''}.${azzerato}`);
      riconsegna = null;
    }
  }

  // ── Anagrafica e contatti ─────────────────────────────────────────────
  type Bozza = { nome: string; cognome: string; dataNascita: string; sesso: Sesso | ''; luogoNascita: string; codiceFiscale: string; indirizzo: string;
    cap: string; citta: string; provincia: string; nazione: string; note: string; email: string; telefono: string };
  let anag = $state<Bozza | null>(null);

  function modificaAnagrafica() {
    const a = cliente!.anagrafica;
    anag = { nome: a.nome, cognome: a.cognome, dataNascita: a.dataNascita ?? '', sesso: a.sesso ?? '', luogoNascita: a.luogoNascita ?? '', codiceFiscale: a.codiceFiscale ?? '',
      indirizzo: a.indirizzo ?? '', cap: a.cap ?? '', citta: a.citta ?? '', provincia: a.provincia ?? '', nazione: a.nazione ?? '', note: a.note ?? '',
      email: cliente!.contatti?.email ?? '', telefono: cliente!.contatti?.telefono ?? '' };
  }

  const vuoto = (v: string) => (v.trim() ? v.trim() : null);
  const salvaAnagrafica = async () => {
    const b = anag!;
    const ok = await esegui('anagrafica', async () => {
      await api.aggiornaAnagrafica(id, { nome: b.nome.trim(), cognome: b.cognome.trim(), dataNascita: b.dataNascita || null, sesso: b.sesso || null,
        luogoNascita: vuoto(b.luogoNascita), codiceFiscale: vuoto(b.codiceFiscale), indirizzo: vuoto(b.indirizzo), cap: vuoto(b.cap), citta: vuoto(b.citta),
        provincia: vuoto(b.provincia), nazione: vuoto(b.nazione), note: vuoto(b.note) });
      await api.contatti(id, { email: vuoto(b.email), telefono: vuoto(b.telefono) });
    }, 'Anagrafica salvata.');
    if (ok) anag = null;
  };

  const indirizzo = $derived.by(() => {
    const a = cliente?.anagrafica;
    if (!a) return '';
    const luogo = [a.cap, a.citta].filter(Boolean).join(' ') + (a.provincia ? ` (${a.provincia})` : '');
    return [a.indirizzo, luogo.trim(), a.nazione && a.nazione !== 'Italia' ? a.nazione : ''].filter(Boolean).join(', ');
  });

  // ── Ban e golden pass ─────────────────────────────────────────────────
  let banPersona = $state<{ tipo: 'BAN' | 'SORVEGLIANZA'; motivo: string; al: string } | null>(null);
  let permesso = $state<{ tipo: 'USCITA_AUTONOMA' | 'ACCOMPAGNATORE'; firmataDa: string; firmataIl: string; al: string; note: string } | null>(null);
  /** certificato: arrivato in tempo; scelta: come vuole riavere le settimane, se la regola lo lascia scegliere (ADR 0024) */
  let sospensione = $state<{ abbonamentoId: string; dal: string; al: string; motivo: string; certificato: boolean; scelta: 'ALLUNGA' | 'BORSELLINO' | '' } | null>(null);
  /** cosa restituisce la regola di sospensione per lo stop scritto (null = non si applica: si allungano tutti i giorni) */
  let restituzione = $state<Restituzione | null>(null);
  $effect(() => {
    const s = sospensione;
    if (!s || !s.dal || !s.al || s.al < s.dal) {
      restituzione = null;
      return;
    }
    const chiesta = `${s.abbonamentoId}|${s.dal}|${s.al}|${s.certificato}`;
    api.restituzione(s.abbonamentoId, s.dal, s.al, s.certificato)
      .then((r) => { if (sospensione && `${sospensione.abbonamentoId}|${sospensione.dal}|${sospensione.al}|${sospensione.certificato}` === chiesta) restituzione = r ?? null; })
      .catch(() => (restituzione = null));
  });
  const giorniTesto = (n: number) => (n === 1 ? 'un giorno' : `${n} giorni`);
  /** cosa succede sospendendo: una riga corta e, se serve, il perché (va nel fumetto «i») */
  function testoRestituzione(s: { dal: string; al: string }, r: Restituzione | null): { riga: string; perche?: string } {
    if (!r) return { riga: `La scadenza si allunga di ${giorniTesto(Math.round((Date.parse(s.al) - Date.parse(s.dal)) / 86400000) + 1)}.` };
    if (r.modo === 'NESSUNA') return { riga: 'Non si restituisce niente.', perche: r.perche ?? undefined };
    const g = giorniTesto(r.giorniRestituiti);
    if (r.modo === 'ALLUNGA') return { riga: `Si restituiscono ${g}: l'abbonamento si allunga di altrettanto.` };
    if (r.modo === 'BORSELLINO') return { riga: `Si restituiscono ${g}: ${euro(r.importo)} nel borsellino.` };
    return { riga: `Si restituiscono ${g}: il cliente sceglie come.` };
  }
  async function sospendi(a: Abbonamento) {
    const s = sospensione!;
    const r = restituzione;
    const scelta = r?.modo === 'A_SCELTA' ? s.scelta || null : null;
    const fatto = !r ? 'la scadenza si allunga di altrettanti giorni'
      : r.modo === 'NESSUNA' ? 'non si restituisce niente'
      : (r.modo === 'A_SCELTA' ? scelta : r.modo) === 'BORSELLINO' ? `${euro(r.importo)} nel borsellino`
      : `l'abbonamento si allunga di ${giorniTesto(r.giorniRestituiti)}`;
    const ok = await esegui('abbonamenti', () => api.sospendi(a.id, { dal: s.dal, al: s.al, motivo: s.motivo || null, certificato: s.certificato, restituzione: scelta }), `Abbonamento sospeso: ${fatto}.`);
    if (ok) sospensione = null;
  }
  let golden = $state<{ motivo: string } | null>(null);

  // ── Certificato ───────────────────────────────────────────────────────
  let certificato = $state<{ tipo: 'NON_AGONISTICO' | 'AGONISTICO' | 'PROVVISORIO'; rilasciatoIl: string; scadenza: string; firmatoDa: string } | null>(null);
  const tra = (giorni: number) => iso(new Date(Date.now() + giorni * 86400000));
  const TIPI_CERT = { NON_AGONISTICO: 'Non agonistico', AGONISTICO: 'Agonistico', PROVVISORIO: 'Provvisorio' } as const;

  // ── Abbonamenti ───────────────────────────────────────────────────────
  let abbonamento = $state<{ tipo: 'CORSO' | 'CARNET'; corsoId: string; volte: number; ingressi: number | string; aOrario: boolean; dal: string; al: string; importo: number | string | null } | null>(null);

  // vendita dal listino (di base) o a mano
  let vendita = $state(false);
  let rimborsi = $state<Record<string, Rimborso | null | undefined>>({});
  /** il recesso lascia scegliere al cliente dove va il rimborso: la sua scelta (ADR 0024) */
  let sceltaRimborso = $state<Record<string, boolean>>({});
  let modoRimborso = $state<'BORSELLINO' | 'DENARO'>('BORSELLINO');
  /** Con il recesso (di base sì): le rate non pagate non sono più dovute e il rimborso diventa un credito. */
  let recesso = $state(true);
  /** Al primo clic su «Termina oggi»: quanto si rimborserebbe secondo la regola di recesso della stagione. */
  async function terminaOggi(a: Abbonamento) {
    if (!confermato('fin' + a.id)) {
      recesso = true;
      try {
        const r = await api.recesso(a.id, oggi);
        rimborsi[a.id] = r;
        sceltaRimborso[a.id] = !!r && r.modo === 'A_SCELTA' && r.importo > 0;
        modoRimborso = 'BORSELLINO';
      } catch {
        rimborsi[a.id] = null; // il calcolo non è arrivato: «non so», diverso da «niente da rimborsare»
        sceltaRimborso[a.id] = false;
      }
      return;
    }
    const conRecesso = recesso;
    let esito: Awaited<ReturnType<typeof api.terminaAbbonamento>> | undefined;
    const scelta = conRecesso && sceltaRimborso[a.id] ? modoRimborso : null;
    await esegui('abbonamenti', async () => (esito = await api.terminaAbbonamento(a.id, oggi, conRecesso, scelta)), 'Abbonamento terminato oggi.');
    if (esito && conRecesso) {
      const r = esito.rimborso;
      const rimborso = r && r.importo > 0 ? (r.modo === 'DENARO' ? `${euro(r.importo)} da restituire in denaro` : `${euro(r.importo)} di credito nel borsellino`) : '';
      const parti = [esito.annullato > 0 ? `${euro(esito.annullato)} di rate non più dovute` : '', rimborso].filter(Boolean);
      if (parti.length) messaggia('abbonamenti', `Abbonamento terminato oggi con il recesso: ${parti.join(' e ')}.`);
    }
  }

  function nuovoAbbonamento() {
    abbonamento = { tipo: 'CORSO', corsoId: cliente?.turni[0]?.corsoId ?? '', volte: Math.max(1, Math.min(3, cliente?.turni.length ?? 1)), ingressi: 10, aOrario: false,
      dal: oggi, al: cliente?.stagioneProposta?.al ?? '', importo: null };
  }

  const numero = (v: number | string | null) => (v === null || v === '' ? null : Number(v));

  const salvaAbbonamento = async () => {
    const a = abbonamento!;
    const ok = await esegui('abbonamenti', () => api.nuovoAbbonamento(id, a.tipo === 'CORSO'
      ? { tipo: 'CORSO', corsoId: a.corsoId, volteASettimana: a.volte, dal: a.dal, al: a.al || null, importo: numeroDa(String(a.importo ?? '')) }
      : { tipo: 'CARNET', ingressi: numero(a.ingressi), corsoId: a.aOrario ? a.corsoId : null, dal: a.dal, al: a.al || null, importo: numeroDa(String(a.importo ?? '')) }), 'Abbonamento registrato.');
    if (ok) abbonamento = null;
  };

  const attivi = $derived(accessi?.blocchi.filter((b) => b.attivo) ?? []);
  const gp = $derived(accessi?.goldenPass.find((g) => g.attivo));
  const eta = (n: number | null) => (n == null ? '' : n === 1 ? '1 anno' : `${n} anni`);
  // le stagioni proposte per cui manca ancora il tesseramento
  const daTesserare = $derived(cliente?.stagioniTesseramento.filter((s) => !cliente!.tesseramenti.some((t) => t.stagione === s.stagione)) ?? []);

  // ── Riassunto ─────────────────────────────────────────────────────────
  let conto = $state<Conto | null>(null);
  let borsellino = $state<SchedaBorsellino | null>(null);
  /** Una sola lettura alla volta: chi la chiede mentre è in corso riceve la stessa risposta. */
  let riassuntoInCorso: Promise<void> | null = null;
  const caricaRiassunto = () => (riassuntoInCorso ??= leggiRiassunto().finally(() => (riassuntoInCorso = null)));
  /** I due riquadri del riassunto. Se un ricaricamento fallisce restano i numeri di prima e si rilancia l'errore. */
  async function leggiRiassunto() {
    const prova = <T,>(p: Promise<T>) => p.then((x) => ({ x, e: null as unknown }), (e: unknown) => ({ x: null as T | null, e }));
    const [c, b] = await Promise.all([prova(api.conto(id)), prova(api.borsellino(id))]);
    const avevaNumeri = !!conto || !!borsellino;
    if (c.x || !avevaNumeri) conto = c.x;
    if (b.x || !avevaNumeri) borsellino = b.x;
    if (avevaNumeri && (c.e || b.e)) throw erroreAggiornamento(c.e ?? b.e);
  }
  $effect(() => {
    void versione;
    // il ricaricamento della pagina non scrive errori: li dice chi ha agito, nel suo messaggio
    untrack(() => caricaRiassunto().catch(() => {}));
  });
  const puoPagare = $derived(sessione.puo('PAGAMENTI'));
  const puoRicaricare = $derived(sessione.puo('BORSELLINO'));
  const daPagare = $derived(conto?.totali.daPagare ?? 0);
  const qualcosaDaPagare = $derived(!!conto && (conto.addebiti.some((a) => a.stato === 'DA_PAGARE' || a.stato === 'SCADUTO') || conto.famiglia.some((f) => f.aperti.length > 0)));
  const braccialetto = $derived(accessi?.braccialetti.find((b) => b.stato === 'ATTIVO') ?? accessi?.braccialetti.find((b) => b.stato === 'SMARRITO'));
  const tesseramentoValido = $derived(cliente?.tesseramenti.find((t) => t.valido));

  // i pannelli di pagamento e ricarica stanno nella scheda «Pagamenti e borsellino»: ci si va e si aprono
  let contoEl = $state<{ avviaPagamento: () => void }>();
  let borsEl = $state<{ avviaRicarica: () => void }>();
  async function registraPagamento() {
    vai('pagamenti');
    await tick();
    contoEl?.avviaPagamento();
  }
  async function ricaricaCrediti() {
    vai('pagamenti');
    await tick();
    borsEl?.avviaRicarica();
  }

  // ── Schede ────────────────────────────────────────────────────────────
  type Scheda = 'corsi' | 'pagamenti' | 'accessi' | 'anagrafica' | 'documenti';
  const SCHEDE: { id: Scheda; nome: string }[] = [
    { id: 'corsi', nome: 'Corsi e abbonamenti' },
    { id: 'pagamenti', nome: 'Pagamenti e borsellino' },
    { id: 'accessi', nome: 'Accessi' },
    { id: 'anagrafica', nome: 'Anagrafica e famiglia' },
    { id: 'documenti', nome: 'Documenti' },
  ];
  // la scheda aperta resta la stessa passando da un cliente all'altro (solo in questa finestra)
  function schedaSalvata(): Scheda {
    try {
      const v = sessionStorage.getItem('scheda-cliente');
      if (SCHEDE.some((x) => x.id === v)) return v as Scheda;
    } catch { /* senza storage si parte dalla prima */ }
    return 'corsi';
  }
  let scheda = $state<Scheda>(schedaSalvata());
  const vai = (s: Scheda) => (scheda = s);
  $effect(() => {
    const s = scheda;
    try { sessionStorage.setItem('scheda-cliente', s); } catch { /* niente */ }
  });

  /** Il segno accanto al nome della scheda: quante cose ci sono, o cosa manca. */
  const segni = $derived.by(() => {
    const r: Partial<Record<Scheda, { testo: string; warn: boolean }>> = {};
    if (!cliente || !accessi) return r;
    const corsiAttivi = cliente.abbonamenti.filter((a) => statoAbbonamento(a, oggi).valido).length + cliente.turni.filter((t) => !t.al || t.al >= oggi).length;
    if (corsiAttivi) r.corsi = { testo: String(corsiAttivi), warn: false };
    if (daPagare > 0) r.pagamenti = { testo: 'da pagare', warn: true };
    const ban = attivi.filter((b) => b.tipo === 'BAN').length;
    if (ban) r.accessi = { testo: ban === 1 ? '1 ban' : `${ban} ban`, warn: true };
    else if (braccialetto?.stato === 'SMARRITO') r.accessi = { testo: 'smarrito', warn: true };
    if (cliente.persona.eta != null && cliente.persona.eta < 18 && !cliente.famiglia.tutori.length) r.anagrafica = { testo: 'manca un tutore', warn: true };
    const daFare = (cliente.certificati[0]?.valido ? 0 : 1) + daTesserare.length + (cliente.consensi.some((c) => c.tipo === 'TRATTAMENTO' && c.valido) ? 0 : 1);
    if (daFare) r.documenti = { testo: `${daFare} da fare`, warn: true };
    return r;
  });

  const schedeTab = $derived<SchedaTab<Scheda>[]>(SCHEDE.map((t) => ({ ...t, segno: segni[t.id] })));

  // ── Altre azioni ──────────────────────────────────────────────────────
  function altra(s: Scheda, fai: () => void) {
    vai(s);
    fai();
  }
  /** Le voci del menu «⋯» della pagina (le stesse di sempre): la voce rossa che apre un modulo sta per ultima. */
  const vociAltre = $derived<VoceMenu[]>([
    { testo: "Modifica l'anagrafica", icona: 'matita', onclick: () => altra('anagrafica', modificaAnagrafica) },
    { testo: 'Nuovo certificato…', icona: 'piu', onclick: () => altra('documenti', nuovoCertificato) },
    { testo: 'Nuovo permesso firmato…', icona: 'firma', onclick: () => altra('documenti', nuovoPermesso) },
    ...(daiGolden && !gp ? [{ testo: 'Dai il golden pass…', icona: 'golden', separatore: true, onclick: () => altra('accessi', () => (golden = { motivo: '' })) } satisfies VoceMenu] : []),
    { testo: 'Metti sotto controllo…', icona: 'occhio', separatore: !(daiGolden && !gp), onclick: () => altra('accessi', () => (banPersona = { tipo: 'SORVEGLIANZA', motivo: '', al: '' })) },
    { testo: 'Banna la persona…', icona: 'divieto', rossa: true, onclick: () => altra('accessi', () => (banPersona = { tipo: 'BAN', motivo: '', al: '' })) },
  ]);
  const nuovoPermesso = () => (permesso = { tipo: 'USCITA_AUTONOMA', firmataDa: '', firmataIl: oggi, al: '', note: '' });
  const nuovoCertificato = () => (certificato = { tipo: 'NON_AGONISTICO', rilasciatoIl: oggi, scadenza: '', firmatoDa: '' });
</script>

{#snippet esito(dove: Card)}
  {#if esiti[dove]}<MessaggioBlocco testo={esiti[dove]!.testo} tipo={esiti[dove]!.tipo} righeNormali={esiti[dove]!.tipo === 'avviso' ? 1 : 0} />{/if}
{/snippet}

{#if cliente && accessi}
  {@const p = cliente.persona}
  <!-- Riassunto: chi è, se entra, cosa deve, e le azioni di tutti i giorni -->
  <section class="card riassunto">
    <div class="r-testa">
      <div class="r-chi">
        <h2 class="d nome nome-2r">{p.nome} {p.cognome}</h2>
        <div class="muted">{eta(p.eta)}{p.dataNascita ? ` · nat${cliente.anagrafica.sesso === 'F' ? 'a' : 'o'} il ${dataBreve(p.dataNascita)}` : ''}{cliente.anagrafica.luogoNascita ? ` a ${cliente.anagrafica.luogoNascita}` : ''}</div>
        <div class="r-tag">
          {#if tesseramentoValido}<span class="pill cloro">Tesserato {tesseramentoValido.stagione}</span>{:else}<span class="pill warn">Non tesserato</span>{/if}
          {#if gp}<span class="pill oro">Golden pass</span>{/if}
          {#each cliente.gruppi as g (g.appartenenzaId)}<span class="tag t-altro">{g.nome}</span>{/each}
        </div>
      </div>
      <div class="r-esito">
        <EsitoTornello esito={accessi.adesso} simulato />
      </div>
    </div>
    <div class="kpis">
      <div class="kpi" class:warn={daPagare > 0}>
        <span class="lbl">Da pagare</span>
        <span class="val m" use:adattaCifra>{conto ? euro(daPagare) : CARICO}</span>
        <span class="kpi-nota" use:adattaCifra>{!conto ? '' : conto.totali.scaduto > 0 ? `${euro(conto.totali.scaduto)} scaduti` : daPagare > 0 ? 'Da registrare' : 'In regola'}</span>
      </div>
      <div class="kpi">
        <span class="lbl">Credito</span>
        <span class="val m" use:adattaCifra>{borsellino ? euro(borsellino.saldo.euro) : CARICO}</span>
        <span class="kpi-nota" use:adattaCifra title={borsellino?.saldo.inScadenza && borsellino.saldo.prossimaScadenza ? `${euro(borsellino.saldo.inScadenza)} entro il ${dataBreve(borsellino.saldo.prossimaScadenza)}` : undefined}>{borsellino?.saldo.inScadenza && borsellino.saldo.prossimaScadenza ? (borsellino.saldo.inScadenza >= borsellino.saldo.euro ? `Scade il ${dataBreve(borsellino.saldo.prossimaScadenza)}` : `${euro(borsellino.saldo.inScadenza)} entro ${dataBreve(borsellino.saldo.prossimaScadenza)}`) : 'Nel borsellino'}</span>
      </div>
      <div class="kpi">
        <span class="lbl">Phon e docce</span>
        <span class="val m" use:adattaCifra>{borsellino ? nCrediti(borsellino.saldo.crediti) : CARICO}</span>
        <span class="kpi-nota" use:adattaCifra>{borsellino ? `= ${euro(borsellino.saldo.valoreCrediti)}` : ''}</span>
      </div>
      <div class="kpi" class:warn={!braccialetto || braccialetto.stato !== 'ATTIVO'}>
        <span class="lbl">Braccialetto</span>
        <span class="val m" use:adattaCifra>{braccialetto?.codice ?? 'Nessuno'}</span>
        <span class="kpi-nota" use:adattaCifra>{braccialetto ? `${STATO_BRACCIALETTO[braccialetto.stato].nome} dal ${dataBreve(dataDi(braccialetto.statoDal))}` : 'Da assegnare'}</span>
      </div>
    </div>

    <div class="r-azioni">
      {#if puoPagare}
        <button class="btn btn-primary" disabled={!conto || !qualcosaDaPagare} title={conto && !qualcosaDaPagare ? 'Niente da pagare' : undefined} onclick={registraPagamento}><Icona nome="euro" />Registra un pagamento…</button>
      {/if}
      <button class="btn btn-secondary" onclick={() => { vai('corsi'); abbonamento = null; vendita = true; }}><Icona nome="piu" />Nuovo abbonamento…</button>
      {#if puoRicaricare}<button class="btn btn-secondary" onclick={ricaricaCrediti}><Icona nome="macchine" />Ricarica i crediti…</button>{/if}
      <span class="grow"></span>
      <MenuAltro voci={vociAltre} />
    </div>
  </section>

  <!-- Schede -->
  {@const cl = cliente}
  {@const ac = accessi}
  <Schede schede={schedeTab} bind:attiva={scheda} etichetta="Sezioni della scheda" id="cliente">
    {#snippet children(s)}
      <div class="pannello">
        {#if s === 'corsi'}
          {@render sAbbonamenti(cl, ac)}
          <TurniCliente cliente={cl} {corsi} esegui={eseguiTurni} esito={esiti.turni} />
        {:else if s === 'pagamenti'}
          <div class="largo-g"><ContoCliente bind:this={contoEl} personaId={id} {versione} inizio={azzeraEsiti} cambiato={aggiornaDopoConti} /></div>
          <div class="largo-g"><BorsellinoCliente bind:this={borsEl} personaId={id} {versione} inizio={azzeraEsiti} cambiato={() => { versione++; return aggiornaDopoConti(); }} /></div>
        {:else if s === 'accessi'}
          {@render sBraccialetti(cl, ac)}
          {@render sBan(cl, ac)}
          {@render sPassaggi(cl, ac)}
        {:else if s === 'anagrafica'}
          {@render sAnagrafica(cl, ac)}
          <FamigliaCliente cliente={cl} esegui={eseguiFamiglia} esito={esiti.famiglia} />
        {:else}
          {@render sCertificato(cl, ac)}
          {@render sTesseramento(cl, ac)}
          <ConsensiCliente cliente={cl} esegui={eseguiConsensi} esito={esiti.consensi} />
          {@render sPermessi(cl, ac)}
        {/if}
      </div>
    {/snippet}
  </Schede>
{:else if errore}
  <section class="card blocco"><MessaggioBlocco testo={errore} /></section>
{:else}
  <section class="card blocco"><StatoVuoto caricamento /></section>
{/if}

{#snippet sAnagrafica(cliente: SchedaCliente, accessi: SchedaAccessi)}
    <!-- Anagrafica e contatti -->
    <section class="card blocco">
      <div class="testa-card"><h3>Anagrafica e contatti</h3>
        {#if !anag}<Azione icona="matita" etichetta="Modifica l'anagrafica" onclick={modificaAnagrafica} />{/if}</div>
      {@render esito('anagrafica')}
      {#if anag}
        <form class="modulo" onsubmit={(e) => { e.preventDefault(); salvaAnagrafica(); }} use:scorriQui>
          <div class="due date">
            <label class="field"><span class="lbl">Nome</span><input class="inp" bind:value={anag.nome} /></label>
            <label class="field"><span class="lbl">Cognome</span><input class="inp" bind:value={anag.cognome} /></label>
          </div>
          <div class="due date">
            <label class="field"><span class="lbl">Data di nascita</span><input class="inp" type="date" bind:value={anag.dataNascita} max={oggi} /></label>
            <div class="field"><span class="lbl">Sesso</span>
              <div class="seg" style:--n={3} use:impila role="group" aria-label="Sesso">
                <button type="button" aria-pressed={anag.sesso === 'F'} onclick={() => (anag!.sesso = 'F')}>F</button>
                <button type="button" aria-pressed={anag.sesso === 'M'} onclick={() => (anag!.sesso = 'M')}>M</button>
                <button type="button" aria-pressed={anag.sesso === ''} onclick={() => (anag!.sesso = '')}>Non indicato</button>
              </div>
            </div>
          </div>
          <div class="due stretto">
            <label class="field"><span class="lbl">Luogo di nascita</span><input class="inp" bind:value={anag.luogoNascita} /></label>
            <label class="field"><span class="lbl">Codice fiscale</span><input class="inp m" bind:value={anag.codiceFiscale} maxlength="16" autocapitalize="characters" /></label>
          </div>
          <label class="field"><span class="lbl">Indirizzo</span><input class="inp" bind:value={anag.indirizzo} placeholder="Via e numero civico" /></label>
          <div class="tre">
            <label class="field"><span class="lbl">CAP</span><input class="inp m" bind:value={anag.cap} inputmode="numeric" maxlength="10" /></label>
            <label class="field"><span class="lbl">Città</span><input class="inp" bind:value={anag.citta} /></label>
            <label class="field"><span class="lbl">Provincia</span><input class="inp m" bind:value={anag.provincia} maxlength="2" autocapitalize="characters" /></label>
          </div>
          <label class="field"><span class="lbl">Nazione</span><input class="inp" bind:value={anag.nazione} placeholder="Italia" /></label>
          <div class="due stretto">
            <div class="field">
              <span class="lbl titolo-c">Email <Fumetto tema="l'email">Per i minori, meglio quella del tutore.</Fumetto></span>
              <input class="inp" type="email" bind:value={anag.email} aria-label="Email" />
            </div>
            <label class="field"><span class="lbl">Telefono</span><input class="inp" type="tel" bind:value={anag.telefono} /></label>
          </div>
          <div class="field">
            <span class="lbl titolo-c">Note <Fumetto tema="le note">Solo ciò che serve: niente documenti d'identità o dati sanitari (il certificato va nel suo riquadro).</Fumetto></span>
            <textarea class="inp note" rows="3" bind:value={anag.note} maxlength="1000" aria-label="Note"></textarea>
          </div>
          <div class="row a-capo">
            <button type="button" class="btn btn-secondary" onclick={() => (anag = null)}>Annulla</button>
            <button class="btn btn-primary grow" disabled={!anag.nome.trim() || !anag.cognome.trim()}>Salva l'anagrafica</button>
          </div>
        </form>
      {:else}
        {@const a = cliente.anagrafica}
        <dl class="dati">
          <dt>Codice fiscale</dt><dd>{#if a.codiceFiscale}<span class="m">{a.codiceFiscale}</span>{:else}<span class="muted">Non indicato</span>{/if}</dd>
          <dt>Indirizzo</dt><dd>{#if indirizzo}{indirizzo}{:else}<span class="muted">Non indicato</span>{/if}</dd>
          <dt>Email</dt><dd>{#if cliente.contatti?.email}{cliente.contatti.email}{:else}<span class="muted">Non indicata</span>{/if}</dd>
          <dt>Telefono</dt><dd>{#if cliente.contatti?.telefono}{cliente.contatti.telefono}{:else}<span class="muted">Non indicato</span>{/if}</dd>
          {#if a.note}<dt>Note</dt><dd class="a-capo-t">{a.note}</dd>{/if}
          <dt>Gruppi</dt>
          <dd class="gruppi">
            {#each cliente.gruppi as g (g.appartenenzaId)}
              <span class="gruppo">
                <span class="gruppo-info">
                  <span class="tag t-altro">{g.nome}</span>
                  {#if !g.verificata}
                    <span class="pill warn">Da verificare</span>
                    <Fumetto tema="la verifica del gruppo">La famiglia l'ha dichiarato. Verificato, dà i vantaggi del gruppo.</Fumetto>
                    <button class="btn btn-secondary btn-sm" aria-label={`Verifica il gruppo ${g.nome}`}
                            onclick={() => esegui('anagrafica', () => api.verificaAppartenenza(g.appartenenzaId), `«${g.nome}» verificato.`)}>Verifica</button>
                  {/if}
                </span>
                <Azione icona="cestino" tono="danger" etichetta={`Rimuovi dal gruppo ${g.nome}`} conferma="Rimuovi?"
                        onclick={() => esegui('anagrafica', () => api.togliDalGruppo(g.appartenenzaId), `Rimosso dal gruppo «${g.nome}».`)} />
              </span>
            {:else}
              <span class="muted">Nessun gruppo</span>
            {/each}
            {#if gruppiLiberi.length}
              <select class="inp scegli-gruppo" bind:value={nuovoGruppo} onchange={aggiungiGruppo} aria-label="Aggiungi a un gruppo">
                <option value="">Aggiungi a un gruppo…</option>
                {#each gruppiLiberi as g (g.id)}<option value={g.id}>{g.nome}</option>{/each}
              </select>
            {/if}
          </dd>
        </dl>
      {/if}
      {#if cliente.email.length}
        <div class="sotto">
          <span class="lbl">Email inviate</span>
          {#each cliente.email as e (e.id)}
            <div class="small"><span class="muted">{dataBreve(dataDi(e.creataIl))}</span> · {e.oggetto}
              {#if e.stato !== 'INVIATA'}<span class="muted"> · {e.stato === 'SENZA_EMAIL' ? 'senza indirizzo' : e.stato === 'NON_INVIATA' ? 'non partita (posta non configurata)' : 'errore'}</span>{/if}</div>
          {/each}
        </div>
      {/if}
    </section>
{/snippet}

{#snippet sBraccialetti(cliente: SchedaCliente, accessi: SchedaAccessi)}
    <!-- Braccialetti -->
    <section class="card blocco">
      <h3>Braccialetti</h3>
      {@render esito('braccialetti')}
      <ul class="righe">
        {#each accessi.braccialetti as b (b.id)}
          <li class="riga-b" class:spento={b.stato === 'DISATTIVATO' || b.stato === 'RESTITUITO'}>
            <div class="riga-testa">
              <span class="m codice">{b.codice}</span>
              {#if b.decimale}<span class="m muted small" title="Lo stesso codice in decimale, come nel gestionale attuale">{b.decimale}</span>{/if}
              <span class="pill {STATO_BRACCIALETTO[b.stato].tono}">{STATO_BRACCIALETTO[b.stato].nome}</span>
              {#if b.bannato}<span class="pill ferma">Bannato</span>{/if}
              <span class="muted small">dal {dataBreve(dataDi(b.statoDal))}</span>
            </div>
            {#if banBraccialetto?.id === b.id}
              <form class="modulo" onsubmit={(e) => { e.preventDefault(); esegui('braccialetti', () => api.banna({ braccialettoId: b.id, motivo: banBraccialetto!.motivo, al: null }), `Braccialetto ${b.codice} bannato.`).then((ok) => ok && (banBraccialetto = null)); }} use:scorriQui>
                <label class="field"><span class="lbl">Motivo</span><input class="inp" bind:value={banBraccialetto.motivo} /></label>
                <div class="row a-capo">
                  <button type="button" class="btn btn-secondary" onclick={() => (banBraccialetto = null)}>Annulla</button>
                  <button class="btn btn-danger grow" disabled={!banBraccialetto.motivo.trim()}>Banna il braccialetto</button>
                </div>
              </form>
            {:else if riconsegna?.id === b.id}
              {@const nCauz = (regole?.cauzioneRiconsegna !== 'BORSELLINO' ? 1 : 0) + (regole?.cauzioneRiconsegna !== 'DENARO' ? 1 : 0) + 1}
              <form class="riconsegna" onsubmit={(e) => { e.preventDefault(); confermaRiconsegna(b); }} use:scorriQui>
                <div class="field">
                  <span class="lbl titolo-c">La cauzione
                    <Fumetto tema="la cauzione">{regole?.cauzione ? `Sono ${euro(regole.cauzione)}, se pagata.` : 'Si restituisce, se è stata pagata.'}</Fumetto></span>
                  <div class="seg" style:--n={nCauz} use:impila role="group" aria-label="La cauzione">
                    {#if regole?.cauzioneRiconsegna !== 'BORSELLINO'}<button type="button" aria-pressed={riconsegna.cauzione === 'DENARO'} onclick={() => (riconsegna!.cauzione = 'DENARO')}>In denaro</button>{/if}
                    {#if regole?.cauzioneRiconsegna !== 'DENARO'}<button type="button" aria-pressed={riconsegna.cauzione === 'BORSELLINO'} onclick={() => (riconsegna!.cauzione = 'BORSELLINO')}>Nel borsellino</button>{/if}
                    <button type="button" aria-pressed={riconsegna.cauzione === 'TRATTIENI'} onclick={() => (riconsegna!.cauzione = 'TRATTIENI')}>Trattenuta</button>
                  </div>
                </div>
                {#if ultimoAttivo(b)}
                  <RigaSwitch etichetta="Rimborsa i crediti" bind:acceso={riconsegna.crediti}>
                    {#snippet spiega()}Rimborsa i crediti di phon e docce che restano.{/snippet}
                  </RigaSwitch>
                  {#if riconsegna.crediti && chip?.sulBraccialetto}
                    {@const r = riconsegna}
                    <div class="chip-ric">
                      {#if r.saldoChip === 'letto'}
                        <span class="small">Sul braccialetto: <strong>{nCrediti(r.letti ?? 0)}</strong>, si rimborsano questi.</span>
                      {:else}
                        <span class="small titolo-c">Leggi i crediti prima di rimborsarli.
                          <Fumetto tema="i crediti sul braccialetto">I crediti veri sono sul braccialetto: leggili con il lettore o scrivi quelli che mostra la macchina.</Fumetto></span>
                        {#if lettoreRiconsegna}<button type="button" class="btn btn-secondary btn-sm sx" onclick={() => leggiPerRiconsegna(b, false)}><Icona nome="nfc" />Leggi i crediti</button>{/if}
                        <div class="field">
                          <span class="lbl">Crediti sul display</span>
                          <div class="row a-capo">
                            <input class="inp m corto" type="number" min="0" step="1" bind:value={r.display} aria-label="Crediti sul display" />
                            <button type="button" class="btn btn-secondary btn-sm" disabled={r.display === '' || Number(r.display) < 0} onclick={() => leggiPerRiconsegna(b, true)}>Usa questi crediti</button>
                          </div>
                        </div>
                        <RigaSwitch etichetta="Non riesco a leggerlo" acceso={r.saldoChip === 'ultimo'} onchange={(v) => (r.saldoChip = v ? 'ultimo' : 'da_leggere')}>
                          {#snippet spiega()}Rimborsa l'ultimo saldo visto: potrebbe essere più alto del vero.{/snippet}
                        </RigaSwitch>
                      {/if}
                    </div>
                  {/if}
                  {#if riconsegna.crediti && regole?.cauzioneRiconsegna === 'A_SCELTA'}
                    <div class="field">
                      <span class="lbl">Dove vanno i crediti</span>
                      <div class="seg" style:--n={2} use:impila role="group" aria-label="Dove vanno i crediti">
                        <button type="button" aria-pressed={riconsegna.modoCrediti === 'BORSELLINO'} onclick={() => (riconsegna!.modoCrediti = 'BORSELLINO')}>Nel borsellino</button>
                        <button type="button" aria-pressed={riconsegna.modoCrediti === 'DENARO'} onclick={() => (riconsegna!.modoCrediti = 'DENARO')}>In denaro</button>
                      </div>
                    </div>
                  {/if}
                {:else}
                  <p class="muted small nomargin titolo-c">I crediti restano al cliente.
                    <Fumetto tema="i crediti">Ha altri braccialetti attivi: i crediti di phon e docce restano a lui.</Fumetto></p>
                {/if}
                {#if riconsegna.cauzione === 'DENARO' || (riconsegna.crediti && riconsegna.modoCrediti === 'DENARO')}
                  <label class="field"><span class="lbl">Soldi restituiti con</span>
                    <select class="inp" bind:value={riconsegna.metodoId}>{#each metodi as m (m.id)}<option value={m.id}>{m.nome}</option>{/each}</select>
                  </label>
                {/if}
                <div class="row a-capo">
                  <button type="button" class="btn btn-secondary" onclick={() => (riconsegna = null)}>Annulla</button>
                  <button class="btn btn-primary grow" disabled={riconsegna.crediti && riconsegna.saldoChip === 'da_leggere'}>Registra la riconsegna</button>
                </div>
              </form>
            {:else if b.stato !== 'DISATTIVATO' && b.stato !== 'RESTITUITO'}
              <div class="azioni">
                {#if b.stato === 'ATTIVO'}
                  <Azione icona="smarrito" etichetta={`Segna ${b.codice} come smarrito`} onclick={() => smarrito(b)} />
                  <Azione icona="riconsegna" etichetta={`Riconsegna ${b.codice}`} onclick={() => apriRiconsegna(b)} />
                  {#if !b.bannato}<Azione icona="divieto" etichetta={`Banna ${b.codice}`} onclick={() => (banBraccialetto = { id: b.id, motivo: '' })} />{/if}
                {:else}
                  <Azione icona="ritrovato" tono="cloro" etichetta={`${b.codice} ritrovato: riattivalo`} onclick={() => esegui('braccialetti', () => api.statoBraccialetto(b.id, 'ATTIVO'), `${b.codice} ritrovato: di nuovo attivo.`)} />
                {/if}
                <Azione icona="spegni" tono="danger" etichetta={`Disattiva ${b.codice}`} conferma="Disattiva?" onclick={() => esegui('braccialetti', () => api.statoBraccialetto(b.id, 'DISATTIVATO'), `${b.codice} disattivato.`)} />
              </div>
            {/if}
          </li>
        {:else}
          <StatoVuoto come="li" testo="Nessun braccialetto." />
        {/each}
      </ul>
      {#if regole?.creditiSmarrimento === 'PERSI'}
        <p class="small nomargin avvertenza">Se lo segni smarrito, i crediti di phon e docce si perdono: se non ha altri braccialetti attivi.</p>
      {/if}
      <form class="aggiungi" onsubmit={(e) => { e.preventDefault(); assegna(); }}>
        <span class="lbl titolo-c">Assegna un braccialetto
          <Fumetto tema="i braccialetti smarriti">Se uno è smarrito resta suo: se si ritrova basta segnarlo come ritrovato.</Fumetto></span>
        <input class="inp m" bind:value={nuovoCodice} placeholder="Codice o lettore" aria-label="Codice del nuovo braccialetto" autocomplete="off" />
        {#if regole && regole.cauzione > 0}
          <RigaSwitch etichetta="Addebita la cauzione" bind:acceso={conCauzione}>
            {#snippet spiega()}Sono {euro(regole!.cauzione)}: si restituiscono alla riconsegna.{/snippet}
          </RigaSwitch>
        {/if}
        <div class="row a-capo">
          {#if nfcDisponibile()}
            <button type="button" class="btn btn-secondary" onclick={leggiNfc} disabled={nfcAttivo}>{nfcAttivo ? 'Avvicina…' : 'Leggi con NFC'}</button>
          {/if}
          <button class="btn btn-primary grow" disabled={normalizzaCodice(nuovoCodice).length < 4}>Assegna il braccialetto</button>
        </div>
        {#if !nfcDisponibile() && /Android/i.test(navigator.userAgent)}<p class="muted small nomargin titolo-c">NFC non disponibile.
          <Fumetto tema="l'NFC">{motivoNfcAssente()}</Fumetto></p>{/if}
      </form>
      {#if !nfcDisponibile()}<LettoreTelefonoPc compatto />{/if}
    </section>
{/snippet}

{#snippet sBan(cliente: SchedaCliente, accessi: SchedaAccessi)}
    <!-- Ban e golden pass -->
    <section class="card blocco">
      <h3>Ban e golden pass</h3>
      {@render esito('ban')}
      {#if gp}
        <div class="oro">
          <span class="titolo-c"><strong>Golden pass</strong>&nbsp;dal {dataBreve(gp.dal)}{gp.al ? ` al ${dataBreve(gp.al)}` : ''}{gp.motivo ? ` · ${gp.motivo}` : ''}
            <Fumetto tema="il golden pass">Salta certificato, tesseramento, abbonamento e orario. Braccialetto smarrito e ban valgono lo stesso.</Fumetto></span>
          {#if daiGolden}<Azione icona="revoca" tono="danger" etichetta="Revoca il golden pass" conferma="Revoca?" onclick={() => esegui('ban', () => api.revocaGoldenPass(gp!.id), 'Golden pass revocato.')} />{/if}
        </div>
      {/if}
      <ul class="righe">
        {#each attivi as b (b.id)}
          <li class="ban">
            <span>
              {#if b.tipo === 'SORVEGLIANZA'}<span class="pill oro">Sotto controllo</span>{/if}
              <strong>{b.braccialettoId ? `Braccialetto ${b.codice}` : 'Persona'}</strong>{b.tipo === 'BAN' ? (b.braccialettoId ? ' bannato' : ' bannata') : ''}
              dal {dataBreve(b.dal)}{b.al ? ` al ${dataBreve(b.al)}` : ''}: {b.motivo}</span>
            <Azione icona="revoca" tono="danger" etichetta={b.tipo === 'BAN' ? 'Revoca il ban' : 'Revoca la sorveglianza'} conferma="Revoca?" onclick={() => esegui('ban', () => api.revocaBan(b.id), b.tipo === 'BAN' ? 'Ban revocato.' : 'Non è più sotto controllo.')} />
          </li>
        {:else}
          <StatoVuoto come="li" testo="Nessun ban, nessuna segnalazione." />
        {/each}
      </ul>
      {#if banPersona}
        <form class="modulo" onsubmit={(e) => { e.preventDefault(); esegui('ban', () => api.banna({ tipo: banPersona!.tipo, personaId: id, motivo: banPersona!.motivo, al: banPersona!.al || null }), banPersona!.tipo === 'BAN' ? 'Persona bannata: tutti i suoi braccialetti danno rosso.' : 'Sotto controllo: a ogni passaggio la segreteria riceve un avviso.').then((ok) => ok && (banPersona = null)); }} use:scorriQui>
          <div class="field">
            <span class="lbl titolo-c">Motivo
              {#if banPersona.tipo === 'SORVEGLIANZA'}<Fumetto tema="la sorveglianza">Entra normalmente, ma a ogni passaggio la segreteria riceve un avviso.</Fumetto>{/if}</span>
            <input class="inp" bind:value={banPersona.motivo} aria-label="Motivo" />
          </div>
          <div class="field">
            <span class="lbl titolo-c">Fino al <Fumetto tema="la data di fine">Vuoto: finché non si revoca.</Fumetto></span>
            <input class="inp" type="date" bind:value={banPersona.al} min={oggi} aria-label="Fino al" />
          </div>
          <div class="row a-capo">
            <button type="button" class="btn btn-secondary" onclick={() => (banPersona = null)}>Annulla</button>
            <button class="btn {banPersona.tipo === 'BAN' ? 'btn-danger' : 'btn-primary'} grow" disabled={!banPersona.motivo.trim()}>{banPersona.tipo === 'BAN' ? 'Banna la persona' : 'Metti sotto controllo'}</button>
          </div>
        </form>
      {:else if golden}
        <form class="modulo" onsubmit={(e) => { e.preventDefault(); esegui('ban', () => api.goldenPass(id, golden!.motivo, null), 'Golden pass attivato.').then((ok) => ok && (golden = null)); }} use:scorriQui>
          <div class="field">
            <span class="lbl titolo-c">Motivo <Fumetto tema="il motivo">Per esempio: tornellista.</Fumetto></span>
            <input class="inp" bind:value={golden.motivo} aria-label="Motivo" />
          </div>
          <div class="row a-capo">
            <button type="button" class="btn btn-secondary" onclick={() => (golden = null)}>Annulla</button>
            <button class="btn btn-primary grow">Dai il golden pass</button>
          </div>
        </form>
      {/if}
    </section>
{/snippet}

{#snippet sPermessi(cliente: SchedaCliente, accessi: SchedaAccessi)}
    <!-- Permessi firmati -->
    <section class="card blocco">
      <div class="testa-card"><h3>Permessi firmati</h3>
        {#if !permesso}<Azione icona="piu" tono="cloro" etichetta="Nuovo permesso firmato…" onclick={nuovoPermesso} />{/if}</div>
      {@render esito('permessi')}
      <ul class="righe">
        {#each accessi.autorizzazioni.filter((a) => a.attiva) as a (a.id)}
          <li class="ban">
            <span><strong>{a.tipo === 'USCITA_AUTONOMA' ? 'Uscita autonoma' : 'Accompagnatore'}</strong>
              {a.firmataDa ? ` · firmato da ${a.firmataDa}` : ''}{a.firmataIl ? ` il ${dataBreve(a.firmataIl)}` : ''}
              <span class="muted small"> · dal {dataBreve(a.dal)}{a.al ? ` al ${dataBreve(a.al)}` : ''}</span></span>
            <Azione icona="revoca" tono="danger" etichetta="Revoca il permesso" conferma="Revoca?" onclick={() => esegui('permessi', () => api.revocaAutorizzazione(a.id), 'Permesso revocato.')} />
          </li>
        {:else}
          <StatoVuoto come="li" testo="Nessun permesso." />
        {/each}
      </ul>
      {#if permesso}
        <form class="modulo" onsubmit={(e) => { e.preventDefault(); esegui('permessi', () => api.autorizza(id, { tipo: permesso!.tipo, firmataDa: permesso!.firmataDa || null, firmataIl: permesso!.firmataIl || null, dal: null, al: permesso!.al || null, note: permesso!.note || null }), 'Permesso registrato.').then((ok) => ok && (permesso = null)); }} use:scorriQui>
          <div class="field">
            <span class="lbl titolo-c">Tipo di permesso
              <Fumetto tema="il permesso">{permesso.tipo === 'USCITA_AUTONOMA'
                ? "Il minorenne può uscire da solo passando il braccialetto sul lato d'uscita (se il controllo dell'uscita è acceso)."
                : 'Può ripassare il braccialetto subito, per far entrare chi accompagna (se il cooldown è acceso).'}</Fumetto></span>
            <div class="seg" style:--n={2} use:impila role="group" aria-label="Tipo di permesso">
              <button type="button" aria-pressed={permesso.tipo === 'USCITA_AUTONOMA'} onclick={() => (permesso!.tipo = 'USCITA_AUTONOMA')}>Uscita autonoma</button>
              <button type="button" aria-pressed={permesso.tipo === 'ACCOMPAGNATORE'} onclick={() => (permesso!.tipo = 'ACCOMPAGNATORE')}>Accompagnatore</button>
            </div>
          </div>
          <div class="due date">
            <div class="field">
              <span class="lbl titolo-c">Firmato da <Fumetto tema="chi firma">{permesso.tipo === 'USCITA_AUTONOMA' ? 'Un genitore: serve per l\'uscita autonoma.' : 'Facoltativo.'}</Fumetto></span>
              <input class="inp" bind:value={permesso.firmataDa} aria-label="Firmato da" />
            </div>
            <label class="field"><span class="lbl">Firmato il</span><input class="inp" type="date" bind:value={permesso.firmataIl} max={oggi} /></label>
          </div>
          <div class="field">
            <span class="lbl titolo-c">Fino al <Fumetto tema="la fine del permesso">Vuoto: finché non si revoca.</Fumetto></span>
            <input class="inp" type="date" bind:value={permesso.al} min={oggi} aria-label="Fino al" />
          </div>
          <div class="row a-capo">
            <button type="button" class="btn btn-secondary" onclick={() => (permesso = null)}>Annulla</button>
            <button class="btn btn-primary grow" disabled={permesso.tipo === 'USCITA_AUTONOMA' && !permesso.firmataDa.trim()}>Registra il permesso</button>
          </div>
        </form>
      {/if}
    </section>
{/snippet}

{#snippet sCertificato(cliente: SchedaCliente, accessi: SchedaAccessi)}
    <!-- Certificato medico -->
    <section class="card blocco">
      <div class="testa-card"><h3>Certificato medico</h3>
        {#if !certificato}<Azione icona="piu" tono="cloro" etichetta="Nuovo certificato…" onclick={nuovoCertificato} />{/if}</div>
      {@render esito('certificato')}
      <ul class="righe">
        {#each cliente.certificati as c, i (c.id)}
          {@const st = statoCertificato(c)}
          <li class="voce-l" class:spento={i > 0}>
            <span class="grow">{TIPI_CERT[c.tipo]} · scade il <strong>{dataBreve(c.scadenza)}</strong>{c.firmatoDa ? ` · firmato da ${c.firmatoDa}` : ''}</span>
            {#if i === 0}<span class="pill {st.tono}">{st.nome}</span>{/if}
            <Azione icona="annulla" etichetta="Annulla il certificato (registrato per errore)" conferma="Annulla?" onclick={() => esegui('certificato', () => api.annullaVoce('certificati', c.id), 'Certificato annullato.')} />
          </li>
        {:else}
          <StatoVuoto come="li" testo="Nessun certificato." />
        {/each}
      </ul>
      {#if certificato}
        <form class="modulo" onsubmit={(e) => { e.preventDefault(); esegui('certificato', () => api.nuovoCertificato(id, { tipo: certificato!.tipo, rilasciatoIl: certificato!.rilasciatoIl || null, scadenza: certificato!.scadenza, firmatoDa: certificato!.tipo === 'PROVVISORIO' ? certificato!.firmatoDa : null }), 'Certificato registrato.').then((ok) => ok && (certificato = null)); }} use:scorriQui>
          <div class="field">
            <span class="lbl">Tipo</span>
            <div class="seg" style:--n={3} use:impila role="group" aria-label="Tipo">
              <button type="button" aria-pressed={certificato.tipo === 'NON_AGONISTICO'} onclick={() => (certificato!.tipo = 'NON_AGONISTICO')}>Non agonistico</button>
              <button type="button" aria-pressed={certificato.tipo === 'AGONISTICO'} onclick={() => (certificato!.tipo = 'AGONISTICO')}>Agonistico</button>
              <button type="button" aria-pressed={certificato.tipo === 'PROVVISORIO'} onclick={() => { certificato!.tipo = 'PROVVISORIO'; certificato!.scadenza = tra(14); }}>Provvisorio</button>
            </div>
          </div>
          {#if certificato.tipo === 'PROVVISORIO'}
            <div class="field">
              <span class="lbl titolo-c">Firmato da
                <Fumetto tema="il certificato provvisorio">È la dichiarazione firmata dall'interessato o da un genitore, in attesa del certificato: al tornello vale pochi giorni (vedi le regole) e passa con un avviso.</Fumetto></span>
              <input class="inp" bind:value={certificato.firmatoDa} aria-label="Firmato da" />
            </div>
          {/if}
          <div class="due date">
            <label class="field"><span class="lbl">Rilasciato il</span><input class="inp" type="date" bind:value={certificato.rilasciatoIl} max={oggi} /></label>
            <label class="field"><span class="lbl">Scade il</span><input class="inp" type="date" bind:value={certificato.scadenza} /></label>
          </div>
          <div class="row a-capo">
            <button type="button" class="btn btn-secondary" onclick={() => (certificato = null)}>Annulla</button>
            <button class="btn btn-primary grow" disabled={!certificato.scadenza}>Registra il certificato</button>
          </div>
        </form>
      {/if}
    </section>
{/snippet}

{#snippet sTesseramento(cliente: SchedaCliente, accessi: SchedaAccessi)}
    <!-- Tesseramento -->
    <section class="card blocco">
      <h3>Tesseramento</h3>
      {@render esito('tesseramento')}
      <ul class="righe">
        {#each cliente.tesseramenti as t (t.id)}
          {@const st = statoTesseramento(t, oggi)}
          {@const quota = statoQuota(t, t.pagatoIl ? dataBreve(t.pagatoIl) : '')}
          <li class="voce-l">
            <span class="grow"><strong>{t.stagione}</strong> · {dataBreve(t.dal)} – {dataBreve(t.al)}{t.importo != null ? ` · ${euro(t.importo)}` : ''}</span>
            {#if quota}<span class="pill {quota.tono}">{quota.nome}</span>{/if}
            <span class="pill {st.tono}">{st.nome}</span>
            <Azione icona="annulla" etichetta={`Annulla il tesseramento ${t.stagione} (registrato per errore)`} conferma="Annulla?" onclick={() => esegui('tesseramento', () => api.annullaVoce('tesseramenti', t.id), 'Tesseramento annullato.')} />
          </li>
        {:else}
          <StatoVuoto come="li" testo="Nessun tesseramento." />
        {/each}
      </ul>
      {#each daTesserare as s (s.stagione)}
        <div class="tess">
          <button class="btn btn-secondary btn-sm sx" aria-label={`Registra il tesseramento ${s.stagione}${s.importo != null ? ` · ${euro(s.importo)}` : ''}`}
                  onclick={() => esegui('tesseramento', () => api.nuovoTesseramento(id, { stagione: s.stagione }), `Tesseramento ${s.stagione} registrato.`)}>
            <Icona nome="piu" />Registra il tesseramento {s.stagione}{#if s.importo != null}<span class="solo-largo"> · {euro(s.importo)}</span>{/if}
          </button>
          {#if s.importo != null}<span class="muted small solo-stretto">{euro(s.importo)}</span>{/if}
          <p class="muted small nomargin titolo-c">Vale dal {dataBreve(s.dal)} al {dataBreve(s.al)}.
            {#if s.importo}<Fumetto tema="la quota del tesseramento">La quota va tra i pagamenti.</Fumetto>{/if}</p>
        </div>
      {/each}
      {#if !cliente.stagioniTesseramento.length}
        <p class="muted small nomargin titolo-c">Nessuna stagione in corso.
          <Fumetto tema="le stagioni">Le stagioni si impostano in «Dati, stagioni e gruppi».</Fumetto></p>
      {/if}
    </section>
{/snippet}

{#snippet sAbbonamenti(cliente: SchedaCliente, accessi: SchedaAccessi)}
    <!-- Abbonamenti -->
    <section class="card blocco">
      <div class="testa-card"><h3>Abbonamenti</h3>
        {#if !vendita && !abbonamento}<Azione icona="piu" tono="cloro" etichetta="Nuovo abbonamento…" onclick={() => (vendita = true)} />{/if}</div>
      {@render esito('abbonamenti')}
      <ul class="righe">
        {#each cliente.abbonamenti as a (a.id)}
          {@const st = statoAbbonamento(a, oggi)}
          <li class="voce-l">
            <div class="grow dettaglio">
              <span>
              {#if a.tipo === 'CORSO'}<strong>{a.corso}</strong> · {a.volteASettimana === 1 ? 'una volta' : `${a.volteASettimana} volte`} a settimana
              {:else}<strong>Carnet {a.ingressi} ingressi</strong> · {a.corso ? `negli orari di ${a.corso}` : 'entrata libera'} · {quanti(a.residui ?? 0, 'rimasto', 'rimasti')}{a.ultimoIngresso ? `, ultimo il ${dataBreve(dataDi(a.ultimoIngresso))}` : ''}{/if}
              <span class="muted small"> · dal {dataBreve(a.dal)}{a.al ? ` al ${dataBreve(a.alEffettivo ?? a.al)}` : ''}{a.alEffettivo && a.al && a.alEffettivo !== a.al ? ` (allungato per le sospensioni)` : ''}{a.importo != null ? ` · ${euro(a.importo)}` : ''}</span></span>
              {#if a.motivoImporto}<span class="small muted riga-info">Proposto {euro(a.importoListino)} · {a.motivoImporto}</span>{/if}
              {#if conferma === 'fin' + a.id}
                {@const rb = rimborsi[a.id]}
                <div class="termina">
                  <RigaSwitch etichetta="Recesso" bind:acceso={recesso}>
                    {#snippet spiega()}Le rate non ancora pagate non sono più dovute.{/snippet}
                  </RigaSwitch>
                  {#if recesso}
                    <p class="small nomargin titolo-c">{testoRimborso(rb)}
                      {#if rb && rb.importo > 0}<Fumetto tema="il rimborso">{calcoloRimborso(rb)}.</Fumetto>{/if}</p>
                    {#if sceltaRimborso[a.id]}
                      <div class="field">
                        <span class="lbl">Dove va il rimborso</span>
                        <div class="seg" style:--n={2} use:impila role="group" aria-label="Dove va il rimborso">
                          <button type="button" aria-pressed={modoRimborso === 'BORSELLINO'} onclick={() => (modoRimborso = 'BORSELLINO')}>Nel borsellino</button>
                          <button type="button" aria-pressed={modoRimborso === 'DENARO'} onclick={() => (modoRimborso = 'DENARO')}>In denaro</button>
                        </div>
                      </div>
                    {/if}
                  {/if}
                  <div class="row a-capo">
                    <button class="btn btn-secondary btn-sm" onclick={() => (conferma = '')}>Torna indietro</button>
                    <button class="btn btn-danger btn-sm grow" onclick={() => terminaOggi(a)}><Icona nome="termina" />Termina oggi</button>
                  </div>
                </div>
              {/if}
              {#each a.sospensioni as s (s.id)}
                <span class="sosp small">Sospeso dal {dataBreve(s.dal)} al {dataBreve(s.al)}{s.motivo ? ` · ${s.motivo}` : ''}
                  · {s.credito > 0 ? `${euro(s.credito)} nel borsellino` : s.giorniAllungati > 0 ? `+${giorniTesto(s.giorniAllungati)}` : 'niente restituito'}
                  <Azione icona="annulla" etichetta="Annulla la sospensione" conferma="Annulla?" onclick={() => esegui('abbonamenti', () => api.annullaSospensione(s.id), 'Sospensione annullata.')} /></span>
              {/each}
              {#if sospensione?.abbonamentoId === a.id}
                <form class="modulo sospendi" onsubmit={(e) => { e.preventDefault(); sospendi(a); }} use:scorriQui>
                  <div class="due date">
                    <label class="field"><span class="lbl">Dal</span><input class="inp" type="date" bind:value={sospensione.dal} /></label>
                    <label class="field"><span class="lbl">Fino al</span><input class="inp" type="date" bind:value={sospensione.al} min={sospensione.dal} /></label>
                  </div>
                  <label class="field"><span class="lbl">Motivo</span><input class="inp" bind:value={sospensione.motivo} placeholder="Per esempio: infortunio" /></label>
                  {#if restituzione}
                    <RigaSwitch etichetta={`Certificato entro ${restituzione.settimaneCertificato === 1 ? 'una settimana' : `${restituzione.settimaneCertificato} settimane`}`} bind:acceso={sospensione.certificato}>
                      {#snippet spiega()}Il certificato medico va consegnato entro quel termine dall'inizio dello stop: decide cosa si restituisce.{/snippet}
                    </RigaSwitch>
                  {/if}
                  {#if sospensione.dal && sospensione.al && sospensione.al >= sospensione.dal}
                    {@const t = testoRestituzione(sospensione, restituzione)}
                    <span class="small muted titolo-c" role="status">{t.riga}{#if t.perche}<Fumetto tema="la restituzione">{t.perche}</Fumetto>{/if}</span>
                  {/if}
                  {#if restituzione?.modo === 'A_SCELTA'}
                    <div class="field">
                      <span class="lbl">Come riavere le settimane</span>
                      <div class="seg" style:--n={2} use:impila role="group" aria-label="Come riavere le settimane">
                        <button type="button" aria-pressed={sospensione.scelta === 'ALLUNGA'} onclick={() => (sospensione!.scelta = 'ALLUNGA')}>Allunga di {giorniTesto(restituzione.giorniRestituiti)}</button>
                        <button type="button" aria-pressed={sospensione.scelta === 'BORSELLINO'} onclick={() => (sospensione!.scelta = 'BORSELLINO')}>{euro(restituzione.importo)} nel borsellino</button>
                      </div>
                    </div>
                  {/if}
                  <div class="row a-capo">
                    <button type="button" class="btn btn-secondary" onclick={() => (sospensione = null)}>Annulla</button>
                    <button class="btn btn-primary grow" disabled={!sospensione.dal || !sospensione.al || (restituzione?.modo === 'A_SCELTA' && !sospensione.scelta)}><Icona nome="pausa" />Sospendi l'abbonamento</button>
                  </div>
                </form>
              {/if}
            </div>
            <span class="pill {st.tono}">{st.nome}</span>
            <span class="gruppo-azioni">
              {#if !sospensione}<Azione icona="pausa" etichetta="Sospendi l'abbonamento" onclick={() => (sospensione = { abbonamentoId: a.id, dal: oggi, al: tra(13), motivo: '', certificato: false, scelta: '' })} />{/if}
              {#if (!a.al || a.al > oggi) && conferma !== 'fin' + a.id}
                <Azione icona="termina" etichetta="Termina oggi l'abbonamento" onclick={() => terminaOggi(a)} />
              {/if}
              <Azione icona="annulla" etichetta="Annulla l'abbonamento (registrato per errore)" conferma="Annulla?" onclick={() => esegui('abbonamenti', () => api.annullaVoce('abbonamenti', a.id), 'Abbonamento annullato.')} />
            </span>
          </li>
        {:else}
          <StatoVuoto come="li" testo="Nessun abbonamento." />
        {/each}
      </ul>
      {#if vendita}
        <VenditaListino {cliente} {corsi} esegui={eseguiAbbonamenti} chiudi={() => (vendita = false)} aMano={() => { vendita = false; nuovoAbbonamento(); }} />
      {:else if abbonamento}
        {@const importoErrato = importoNonValido(String(abbonamento.importo ?? ''))}
        <form class="modulo" onsubmit={(e) => { e.preventDefault(); salvaAbbonamento(); }} use:scorriQui>
          <div class="field">
            <span class="lbl">Tipo di abbonamento</span>
            <div class="seg" style:--n={2} use:impila role="group" aria-label="Tipo di abbonamento">
              <button type="button" aria-pressed={abbonamento.tipo === 'CORSO'} onclick={() => { abbonamento!.tipo = 'CORSO'; abbonamento!.al = cliente!.stagioneProposta?.al ?? ''; }}>Corso</button>
              <button type="button" aria-pressed={abbonamento.tipo === 'CARNET'} onclick={() => { abbonamento!.tipo = 'CARNET'; abbonamento!.al = ''; }}>Carnet</button>
            </div>
          </div>
          {#if abbonamento.tipo === 'CORSO'}
            <label class="field"><span class="lbl">Corso</span>
              <select class="inp" bind:value={abbonamento.corsoId}>
                <option value="" disabled>Scegli il corso</option>
                {#each corsi as c (c.id)}<option value={c.id}>{c.nome}</option>{/each}
              </select>
            </label>
            <div class="field">
              <span class="lbl">Volte a settimana</span>
              <div class="seg" style:--n={3} use:impila role="group" aria-label="Volte a settimana">
                {#each [1, 2, 3] as v (v)}<button type="button" aria-pressed={abbonamento.volte === v} onclick={() => (abbonamento!.volte = v)}>{v === 1 ? '1 volta' : `${v} volte`}</button>{/each}
              </div>
            </div>
          {:else}
            <label class="field"><span class="lbl">Ingressi</span><input class="inp" type="number" min="1" max="500" bind:value={abbonamento.ingressi} /></label>
            <div class="field">
              <span class="lbl titolo-c">Quando si entra
                <Fumetto tema="gli orari del carnet">Con gli orari di un corso, al tornello vale solo nella fascia dei turni di quel corso, come un abbonamento.</Fumetto></span>
              <div class="seg" style:--n={2} use:impila role="group" aria-label="Quando si entra">
                <button type="button" aria-pressed={!abbonamento.aOrario} onclick={() => (abbonamento!.aOrario = false)}>Entrata libera</button>
                <button type="button" aria-pressed={abbonamento.aOrario} onclick={() => (abbonamento!.aOrario = true)}>Negli orari di un corso</button>
              </div>
            </div>
            {#if abbonamento.aOrario}
              <label class="field"><span class="lbl">Corso</span>
                <select class="inp" bind:value={abbonamento.corsoId}>
                  <option value="" disabled>Scegli il corso</option>
                  {#each corsi as c (c.id)}<option value={c.id}>{c.nome}</option>{/each}
                </select>
              </label>
            {/if}
          {/if}
          <div class="due date">
            <label class="field"><span class="lbl">Dal</span><input class="inp" type="date" bind:value={abbonamento.dal} /></label>
            {#if abbonamento.tipo === 'CARNET'}
              <div class="field">
                <span class="lbl titolo-c">Fino al <Fumetto tema="la fine del carnet">Facoltativo: vuoto, il carnet non scade.</Fumetto></span>
                <input class="inp" type="date" bind:value={abbonamento.al} min={abbonamento.dal} aria-label="Fino al" />
              </div>
            {:else}
              <label class="field"><span class="lbl">Fino al</span><input class="inp" type="date" bind:value={abbonamento.al} min={abbonamento.dal} /></label>
            {/if}
          </div>
          <div class="field">
            <span class="lbl titolo-c">Importo (€) <Fumetto tema="l'importo">Facoltativo. Per esempio 35 o 35,50.</Fumetto></span>
            <input class="inp" inputmode="decimal" bind:value={abbonamento.importo} aria-label="Importo (€)" aria-invalid={importoErrato} aria-describedby={importoErrato ? 'err-importo-abb' : undefined} />
            {#if importoErrato}<ErroreCampo id="err-importo-abb">Scrivi l'importo in euro, per esempio 35 o 35,50.</ErroreCampo>{/if}
          </div>
          <div class="row a-capo">
            <button type="button" class="btn btn-secondary" onclick={() => (abbonamento = null)}>Annulla</button>
            <button class="btn btn-primary grow" disabled={importoErrato || (abbonamento.tipo === 'CORSO' || abbonamento.aOrario ? !abbonamento.corsoId : !numero(abbonamento.ingressi))}>{abbonamento.tipo === 'CARNET' ? 'Registra il carnet' : "Registra l'abbonamento"}</button>
          </div>
        </form>
      {/if}
    </section>
{/snippet}

{#snippet sPassaggi(cliente: SchedaCliente, accessi: SchedaAccessi)}
    <!-- Passaggi -->
    <section class="card blocco">
      <h3>Ultimi passaggi</h3>
      <ul class="righe">
        {#each accessi.passaggi as x (x.id)}
          <li class="voce-l">
            <span class="punto" class:v={x.verde}></span>
            <span class="m small nowrap">{dataOra(x.istante)}</span>
            <span class="grow small">{x.verso === 'USCITA' ? (x.verde ? 'Uscito' : 'Uscita negata: ') : ''}{x.verde ? (x.verso === 'USCITA' ? '' : x.goldenPass ? 'Golden pass' : x.carnetScalato ? 'Entrato · carnet scalato' : 'Entrato') : x.motivi.filter((m) => m.blocca).map((m) => m.messaggio).join(' · ')}{x.segnalato ? ' · segnalato alla segreteria' : ''}</span>
            <span class="m small muted">{x.codice}</span>
          </li>
        {:else}
          <StatoVuoto come="li" testo="Nessun passaggio." />
        {/each}
      </ul>
    </section>
{/snippet}

<style>
  .nome { margin: 0; font-size: var(--text-3xl); font-weight: 800; line-height: 1.1; }
  /* Riassunto */
  .riassunto { display: flex; flex-direction: column; gap: var(--space-16); padding: var(--space-16) var(--space-20) var(--space-20); }
  .r-testa { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--space-16); }
  .r-chi { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; flex: 1 1 260px; }
  .r-tag { display: flex; flex-wrap: wrap; gap: var(--space-6); margin-top: var(--space-4); }
  .r-esito { flex: 0 1 340px; min-width: 260px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--space-10); }
  .kpi { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-10) var(--space-14); border-radius: var(--radius-md); background: var(--carta); min-width: 0; }
  .kpi .val { font-size: var(--text-2xl); white-space: nowrap; overflow: hidden; }
  .kpi-nota { font-size: var(--text-xs); color: var(--muted); white-space: nowrap; overflow: hidden; }
  .kpi.warn { background: var(--warn-bg); }
  .kpi.warn .val, .kpi.warn .kpi-nota, .kpi.warn .lbl { color: var(--warn); }
  .r-azioni { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8); }
  @media (max-width: 600px) { .r-azioni > .btn { flex: 1 1 100%; } .r-esito { flex-basis: 100%; min-width: 0; } }
  .pannello { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr)); gap: var(--space-14); align-items: start; }
  .largo-g { grid-column: 1 / -1; }
  .testa-card { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); min-height: 40px; margin: calc(-1 * var(--space-6)) 0; }
  .blocco { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-14) var(--space-16); }
  h3 { margin: 0; font-size: var(--text-xl); }
  .righe { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .righe > li { padding: var(--space-8) 0; border-top: 1px solid var(--line-soft); }
  .righe > li:first-child { border-top: none; }
  .riga-b { display: flex; flex-direction: column; gap: var(--space-6); }
  .riga-testa { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .codice { font-size: var(--text-lg); }
  .spento { opacity: 0.6; }
  .azioni { display: flex; gap: var(--space-4); flex-wrap: wrap; }
  .aggiungi { display: flex; flex-direction: column; gap: var(--space-8); padding-top: var(--space-10); border-top: 1px solid var(--line); }
  .voce-l { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; }
  .dettaglio { min-width: 0; }
  .ban { display: flex; align-items: center; justify-content: space-between; gap: var(--space-10); }
  .oro { display: flex; align-items: center; justify-content: space-between; gap: var(--space-10); padding: var(--space-8) var(--space-12);
    border-radius: var(--radius-md); background: var(--oro-bg); color: var(--oro-fg); border: 1px solid var(--oro); }
  .sosp { display: flex; align-items: center; gap: var(--space-8); color: var(--warn); margin-top: var(--space-2); }
  .sospendi { margin-top: var(--space-6); }
  .dati { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-4) var(--space-14); margin: 0; }
  .dati dt { color: var(--muted); font-size: var(--text-sm); align-self: center; }
  .dati dd { margin: 0; overflow-wrap: anywhere; }
  .a-capo-t { white-space: pre-line; }
  .tess { display: flex; flex-direction: column; gap: var(--space-4); }
  .riga-info { display: block; margin-top: var(--space-2); }
  .chip-ric { display: flex; flex-direction: column; gap: var(--space-8); padding: var(--space-8) var(--space-10); border-radius: var(--radius-sm); border: 1px dashed var(--line-dashed); }
  .chip-ric .corto { width: 120px; height: 36px; }
  .riconsegna { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-10); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .termina { display: flex; flex-direction: column; gap: var(--space-8); margin-top: var(--space-6); padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
  .nowrap { white-space: nowrap; }
  .avvertenza { color: var(--warn); }
  /* un gruppo: il nome, lo stato e le azioni sulla stessa riga; se non ci stanno, vanno sotto */
  /* un gruppo per riga: a sinistra il nome (e lo stato), a destra il cestino; sotto, la tendina a tutta larghezza */
  .gruppi { display: flex; flex-direction: column; align-items: stretch; gap: var(--space-6); }
  .gruppo { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); }
  .gruppo-info { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-6); min-width: 0; }
  .scegli-gruppo { width: 100%; max-width: 100%; text-overflow: ellipsis; min-height: 36px; height: 36px; padding: 0 calc(var(--space-20) + var(--space-8)) 0 var(--space-8); appearance: auto; font-size: var(--text-sm); }
  .tre { display: grid; grid-template-columns: 110px minmax(0, 1fr) 110px; gap: var(--space-10); }
  @media (max-width: 479px) { .tre { grid-template-columns: 1fr; } }
  @media (max-width: 1023px) { .scegli-gruppo { min-height: 44px; height: 44px; } }
  @media (max-width: 560px) { .due.stretto { grid-template-columns: 1fr; } }
  .note { min-height: 70px; resize: vertical; font-family: var(--font-body); }
  .modulo { display: flex; flex-direction: column; gap: var(--space-10); }
  select.inp { appearance: auto; }
  .sotto { display: flex; flex-direction: column; gap: var(--space-4); padding-top: var(--space-10); border-top: 1px solid var(--line); }
  .punto { width: var(--space-10); height: var(--space-10); border-radius: 50%; background: var(--ferma); flex-shrink: 0; }
  .punto.v { background: var(--passa); }
</style>
