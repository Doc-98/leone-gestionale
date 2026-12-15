<script lang="ts">
  import Azione from '../components/Azione.svelte';
  import FoglioAnnulla from '../components/FoglioAnnulla.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MenuAltro from '../components/MenuAltro.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import Schede from '../components/Schede.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { tick, untrack } from 'svelte';
  import { api, messaggioErrore,
    type Abbonamento, type Annullato, type Braccialetto, type Certificato, type Conto, type Corso, type GruppoClienti, type MetodoPagamento, type RegoleBorsellino,
    type SchedaAccessi, type SchedaBorsellino, type SchedaCliente, type StatoCreditiBraccialetto,
  } from '../lib/api';
  import { ottieniCatalogo } from '../lib/cacheCataloghi';
  import { conseguenzaAnnullo, pillolaNonValido, rigaNonValido, storicoDi, titoloAnnullo, type Ambito } from '../lib/annullo';
  import { dataBreve, dataDi, dataOra, iso } from '../lib/date';
  import { euro } from '../lib/numeri';
  import { crediti as nCrediti, quanti } from '../lib/plurali';
  import { sessione } from '../lib/sessione.svelte';
  import { ricordaAperto } from '../lib/recenti';
  import ConsensiCliente from '../components/ConsensiCliente.svelte';
  import BorsellinoCliente from '../components/BorsellinoCliente.svelte';
  import ContoCliente from '../components/ContoCliente.svelte';
  import EsitoTornello from '../components/EsitoTornello.svelte';
  import FamigliaCliente from '../components/FamigliaCliente.svelte';
  import TurniCliente from '../components/TurniCliente.svelte';
  import CampagneCliente from '../components/cliente/CampagneCliente.svelte';
  import FoglioAbbonamento from '../components/cliente/FoglioAbbonamento.svelte';
  import FoglioAnagrafica from '../components/cliente/FoglioAnagrafica.svelte';
  import FoglioAssegnaBraccialetto from '../components/cliente/FoglioAssegnaBraccialetto.svelte';
  import FoglioBanBraccialetto from '../components/cliente/FoglioBanBraccialetto.svelte';
  import FoglioBanPersona from '../components/cliente/FoglioBanPersona.svelte';
  import FoglioCertificato from '../components/cliente/FoglioCertificato.svelte';
  import FoglioGoldenPass from '../components/cliente/FoglioGoldenPass.svelte';
  import FoglioNonValido from '../components/cliente/FoglioNonValido.svelte';
  import FoglioPermesso from '../components/cliente/FoglioPermesso.svelte';
  import FoglioRiconsegna from '../components/cliente/FoglioRiconsegna.svelte';
  import FoglioSospensione from '../components/cliente/FoglioSospensione.svelte';
  import FoglioTermina from '../components/cliente/FoglioTermina.svelte';
  import LettoreTelefonoPc from '../components/LettoreTelefonoPc.svelte';
  import { nfcDisponibile } from '../lib/nfc';
  import { adattaCifra } from '../lib/adattaCifra';
  import { conAvvisoAggiornamento, giorniTesto, abbonamentoNonFinito, daPagareConFigli, haDaPagare, nomeAbbonamento, notaCredito, notaDaPagare, STATO_BRACCIALETTO, statoAbbonamento, statoCertificato, statoQuota, statoTesseramento, tonoBraccialetto, tonoDaPagare, type Esito, type Salva } from '../lib/scheda';
  import { CARICO } from '../lib/testi';
  import type { VoceMenu } from '../lib/menu';
  import type { Scheda as SchedaTab } from '../lib/schede';

  /**
   * La scheda di un cliente per la segreteria. In alto il riassunto, sempre visibile: chi è, come andrebbe adesso al
   * tornello, quanto deve, credito e crediti, braccialetto, e le azioni di tutti i giorni (pagamento, abbonamento,
   * ricarica; le rare in «Altre azioni»). Sotto, cinque schede: corsi e abbonamenti, pagamenti e borsellino, accessi,
   * anagrafica e famiglia, documenti; ognuna segnala se c'è qualcosa da fare. Ogni apertura si registra.
   *
   * I moduli si aprono in un foglio (`Foglio`): dalla riga «Aggiungi…» in fondo alla card, dal riassunto o dalla matita
   * della riga. Il foglio mostra gli errori del salvataggio e resta aperto; se va a buon fine si chiude e il «fatto» sta
   * nella card da cui si era aperto.
   */
  let { personaId }: { personaId: string } = $props();
  const id = untrack(() => personaId);
  const oggi = iso(new Date());

  let cliente = $state<SchedaCliente | null>(null);
  let accessi = $state<SchedaAccessi | null>(null);
  let corsi = $state<Corso[]>([]);
  /** Solo la scheda che non si apre: tutto il resto scrive il messaggio nella card dove si è toccato (`esiti`). */
  let errore = $state('');
  type Card = 'anagrafica' | 'braccialetti' | 'ban' | 'permessi' | 'certificato' | 'tesseramento' | 'abbonamenti' | 'turni' | 'famiglia' | 'consensi';
  /** Il messaggio dell'ultima azione, nella card dove si è toccato: uno solo in tutta la pagina, un solo posto per tutti i componenti. */
  let esiti = $state<Partial<Record<Card, Esito>>>({});
  /** Chi ha il messaggio ora (una card, o «conto», «borsellino», «chip»): i componenti con un messaggio loro azzerano il proprio se non sono io. */
  let attivo = $state('');
  const messaggia = (dove: Card, testo: string, tipo: Esito['tipo'] = 'ok') => { attivo = dove; esiti = { [dove]: { tipo, testo } }; };
  /** Parte un'azione di `chi`: il messaggio di prima, ovunque sia, sparisce (in tutta la pagina ce n'è uno solo). */
  const partenza = (chi: string) => { attivo = chi; esiti = {}; };
  /** Cresce a ogni registrazione: il conto dei pagamenti si ricarica (un abbonamento venduto crea i suoi addebiti). */
  let versione = $state(0);

  const daiGolden = $derived(sessione.puo('GOLDEN_PASS'));

  /** Il foglio aperto, se c'è: uno solo alla volta. */
  type FoglioAperto =
    | { tipo: 'anagrafica' | 'assegna' | 'golden' | 'permesso' | 'certificato' | 'abbonamento' }
    | { tipo: 'banPersona'; ban: 'BAN' | 'SORVEGLIANZA' }
    | { tipo: 'banBraccialetto' | 'riconsegna'; braccialetto: Braccialetto }
    | { tipo: 'sospendi' | 'termina'; abbonamento: Abbonamento }
    | { tipo: 'nonValido'; certificato: Certificato }
    | { tipo: 'annulla'; cosa: 'certificati' | 'tesseramenti' | 'abbonamenti'; id: string; ambito: Ambito; titolo: string; dove: Card; fatto: string };
  let foglio = $state<FoglioAperto | null>(null);
  const chiudiFoglio = () => (foglio = null);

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
  ottieniCatalogo('corsi', () => api.corsi()).then((c) => (corsi = c.filter((x) => x.attivo))).catch(() => {});

  // ── Gruppi di clienti ─────────────────────────────────────────────────
  let gruppi = $state<GruppoClienti[]>([]);
  let nuovoGruppo = $state('');
  ottieniCatalogo('gruppi', () => api.gruppi()).then((g) => (gruppi = g)).catch(() => {});
  const gruppiLiberi = $derived(gruppi.filter((g) => g.attivo && !cliente?.gruppi.some((x) => x.gruppoId === g.id)));
  async function aggiungiGruppo() {
    const g = gruppi.find((x) => x.id === nuovoGruppo);
    if (!g) return;
    if (await esegui('anagrafica', () => api.aggiungiAlGruppo(id, g.id), `Aggiunto al gruppo «${g.nome}».`)) nuovoGruppo = '';
  }

  /** Dopo un'azione riuscita: ricarica la scheda e scrive il «fatto» nella card `dove` (se la scheda non si ricarica, lo stesso messaggio lo dice: avviso). */
  async function dopoAzione(dove: Card, fatto: string) {
    let aggiornato = true;
    try {
      await carica();
    } catch (e) {
      if (!(e instanceof ErroreAggiornamento)) throw e;
      aggiornato = false;
    }
    versione++;
    messaggia(dove, conAvvisoAggiornamento(fatto, aggiornato), aggiornato ? 'ok' : 'avviso');
  }
  /** Fa l'azione di una riga (revoca, annulla…) e scrive il messaggio nella card `dove`, anche l'errore (a due righe con l'attacco in grassetto). */
  async function esegui(dove: Card, azione: () => Promise<unknown>, fatto: string) {
    partenza(dove);
    try {
      await azione();
    } catch (e) {
      messaggia(dove, messaggioErrore(e), 'err');
      return false;
    }
    await dopoAzione(dove, fatto);
    return true;
  }
  /** Il salvataggio di un foglio: come `esegui`, ma l'errore risale al foglio, che lo mostra e resta aperto. */
  async function salvaIn<T>(dove: Card, azione: () => Promise<T>, fatto: string | ((esito: T) => string)): Promise<T> {
    partenza(dove);
    const esito = await azione();
    await dopoAzione(dove, typeof fatto === 'function' ? fatto(esito) : fatto);
    return esito;
  }
  const salvaPer = (dove: Card): Salva => (azione, fatto) => salvaIn(dove, azione, fatto);
  const salvaAnagrafica = salvaPer('anagrafica');
  const salvaBraccialetti = salvaPer('braccialetti');
  const salvaBan = salvaPer('ban');
  const salvaPermessi = salvaPer('permessi');
  const salvaCertificato = salvaPer('certificato');
  const salvaAbbonamenti = salvaPer('abbonamenti');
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
  const azzeraEsiti = partenza;
  /** L'`esegui` che i componenti figli chiamano: il messaggio resta nella loro card. */
  const eseguiIn = (dove: Card) => (azione: () => Promise<unknown>, fatto: string) => esegui(dove, azione, fatto);
  const eseguiTurni = eseguiIn('turni');
  const eseguiFamiglia = eseguiIn('famiglia');
  const eseguiConsensi = eseguiIn('consensi');
  const salvaTurni = salvaPer('turni');
  const salvaFamiglia = salvaPer('famiglia');
  const salvaConsensi = salvaPer('consensi');

  // ── Braccialetti ──────────────────────────────────────────────────────
  // regole del borsellino (cauzione, crediti alla riconsegna e allo smarrimento) e metodi per restituire i soldi
  let regole = $state<RegoleBorsellino | null>(null);
  let metodi = $state<MetodoPagamento[]>([]);
  ottieniCatalogo('regoleBorsellino', () => api.regoleBorsellino()).then((r) => (regole = r)).catch(() => {});
  ottieniCatalogo('metodiPagamento', () => api.metodiPagamento()).then((m) => (metodi = m.filter((x) => x.attivo && !x.borsellino && !x.daIncassare))).catch(() => {});
  /** Crediti sul braccialetto (ADR 0025): prima di rimborsarli alla riconsegna si leggono. */
  let chip = $state<StatoCreditiBraccialetto | null>(null);
  ottieniCatalogo('statoCreditiBraccialetto', () => api.statoCreditiBraccialetto()).then((c) => (chip = c)).catch(() => {});

  async function smarrito(b: Braccialetto) {
    let persi = 0;
    const ok = await esegui('braccialetti', async () => (persi = (await api.statoBraccialetto(b.id, 'SMARRITO')).creditiPersi), `${b.codice} segnato come smarrito: al tornello darà rosso.`);
    if (ok && persi > 0) messaggia('braccialetti', `${b.codice} segnato come smarrito: al tornello darà rosso. ${nCrediti(persi)} di phon e docce persi (regola della società).`);
  }
  const ultimoAttivo = (b: Braccialetto) => !accessi?.braccialetti.some((x) => x.id !== b.id && x.stato === 'ATTIVO');

  const indirizzo = $derived.by(() => {
    const a = cliente?.anagrafica;
    if (!a) return '';
    const luogo = [a.cap, a.citta].filter(Boolean).join(' ') + (a.provincia ? ` (${a.provincia})` : '');
    return [a.indirizzo, luogo.trim(), a.nazione && a.nazione !== 'Italia' ? a.nazione : ''].filter(Boolean).join(', ');
  });

  const TIPI_CERT = { NON_AGONISTICO: 'Non agonistico', AGONISTICO: 'Agonistico', PROVVISORIO: 'Provvisorio' } as const;
  const attivi = $derived(accessi?.blocchi.filter((b) => b.attivo) ?? []);
  const gp = $derived(accessi?.goldenPass.find((g) => g.attivo));
  const eta = (n: number | null) => (n == null ? '' : n === 1 ? '1 anno' : `${n} anni`);
  // le stagioni proposte per cui manca ancora il tesseramento
  const daTesserare = $derived(cliente?.stagioniTesseramento.filter((s) => !cliente!.tesseramenti.some((t) => t.stagione === s.stagione)) ?? []);

  /** Nucleo famiglia deduplicato per il pill-switcher in testata (tutori, assistiti, fratelli). */
  const nucleoFamiglia = $derived.by(() => {
    if (!cliente) return [];
    const f = cliente.famiglia;
    const visti = new Set<string>([cliente.persona.id]);
    const rel = (r: string | null | undefined, predef: string) => {
      if (r === 'MADRE') return 'Madre';
      if (r === 'PADRE') return 'Padre';
      if (r === 'NONNO') return 'Nonno/a';
      if (r === 'TUTORE') return 'Tutore';
      return predef;
    };
    const out: { id: string; nome: string; ruolo: string }[] = [];
    for (const t of f.tutori) {
      if (visti.has(t.personaId)) continue;
      visti.add(t.personaId);
      out.push({ id: t.personaId, nome: `${t.nome} ${t.cognome}`, ruolo: rel(t.relazione, 'Tutore') });
    }
    for (const a of f.assistiti) {
      if (visti.has(a.personaId)) continue;
      visti.add(a.personaId);
      out.push({ id: a.personaId, nome: `${a.nome} ${a.cognome}`, ruolo: 'Assistito' });
    }
    for (const fr of f.fratelli) {
      if (visti.has(fr.personaId)) continue;
      visti.add(fr.personaId);
      out.push({ id: fr.personaId, nome: `${fr.nome} ${fr.cognome}`, ruolo: 'Fratello/sorella' });
    }
    return out;
  });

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
  const daPagare = $derived(daPagareConFigli(conto).daPagare);
  const notaPagare = $derived(notaDaPagare(conto));
  const sb = $derived(borsellino?.saldo);
  const notaCred = $derived(notaCredito(conto?.totali.credito, sb?.inScadenza && sb.prossimaScadenza ? { importo: sb.inScadenza, data: sb.prossimaScadenza, saldo: sb.euro } : null));
  const qualcosaDaPagare = $derived(haDaPagare(conto));
  /**
   * «Registra un pagamento…» c'è se la persona può incassare e il conto è in arrivo o ha qualcosa da pagare. Un pagamento si registra
   * sempre su addebiti da scegliere (`NuovoPagamento.addebiti`; il foglio vuole almeno una voce): anche con «Acconti e pagamenti misti»
   * senza addebiti non c'è niente da registrare, quindi senza niente da pagare il pulsante non compare.
   */
  const mostraPagamento = $derived(puoPagare && (!conto || qualcosaDaPagare));
  const braccialetto = $derived(accessi?.braccialetti.find((b) => b.stato === 'ATTIVO') ?? accessi?.braccialetti.find((b) => b.stato === 'SMARRITO'));
  const tesseramentoValido = $derived(cliente?.tesseramenti.find((t) => t.valido));
  /** I colori dei riquadri (`lib/scheda.ts`): rosso se è scaduto qualcosa, ambra se c'è da pagare o manca il braccialetto a chi ne ha bisogno. */
  const tonoPagare = $derived(tonoDaPagare(conto));
  const tonoBracc = $derived(tonoBraccialetto(braccialetto?.stato, !!cliente?.abbonamenti.some((a) => abbonamentoNonFinito(a, oggi))));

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

  /**
   * Le voci del «⋯» di un braccialetto. Sulla riga resta l'azione di tutti i giorni (la riconsegna); qui le rare: «smarrito»,
   * il ban (apre un foglio, non distrugge: colore normale) e, per ultima, la disattivazione a due tocchi.
   */
  const vociBraccialetto = (b: Braccialetto): VoceMenu[] => [
    ...(b.stato === 'ATTIVO' ? [{ testo: 'Segna come smarrito', icona: 'smarrito', onclick: () => smarrito(b) } satisfies VoceMenu] : []),
    ...(b.stato === 'ATTIVO' && !b.bannato ? [{ testo: 'Banna il braccialetto…', icona: 'divieto', onclick: () => (foglio = { tipo: 'banBraccialetto', braccialetto: b }) } satisfies VoceMenu] : []),
    { testo: 'Disattiva il braccialetto', icona: 'spegni', elimina: 'Disattiva?', onclick: () => esegui('braccialetti', () => api.statoBraccialetto(b.id, 'DISATTIVATO'), `${b.codice} disattivato.`) },
  ];
  /** Le voci del «⋯» di un abbonamento: sulla riga «Sospendi…»; qui «Termina…» e, per ultimo, l'annullamento a due tocchi (registrato per errore). */
  const vociAbbonamento = (a: Abbonamento): VoceMenu[] => [
    ...(!a.al || a.al > oggi ? [{ testo: "Termina l'abbonamento…", icona: 'termina', onclick: () => (foglio = { tipo: 'termina', abbonamento: a }) } satisfies VoceMenu] : []),
    { testo: "Annulla l'abbonamento…", icona: 'annulla', rossa: true, onclick: () => annullaVoce('abbonamenti', a.id, 'ABBONAMENTO', titoloAnnullo('ABBONAMENTO', { descrizione: nomeAbbonamento(a) }), 'abbonamenti', 'Abbonamento annullato.') },
  ];
  /** Le voci del «⋯» di un certificato: «Annulla…» (registrato per errore) e, per ultima e rossa, «Segna non più valido…»; con lo stato già segnato, la voce che lo toglie (due tocchi color cloro: rimette com'era, non distrugge). */
  const vociCertificato = (c: Certificato): VoceMenu[] => [
    { testo: 'Annulla il certificato…', icona: 'annulla', onclick: () => annullaVoce('certificati', c.id, 'CERTIFICATO', titoloAnnullo('CERTIFICATO', { scadenza: c.scadenza }), 'certificato', 'Certificato annullato.') },
    ...(c.nonValidoDal
      ? [{ testo: 'Rimuovi lo stato «non più valido»', icona: 'annulla', elimina: 'Rimuovi?', tono: 'cloro', onclick: () => esegui('certificato', () => api.togliNonValido(c.id), 'Stato «non più valido» tolto.') } satisfies VoceMenu]
      : c.valido ? [{ testo: 'Segna non più valido…', icona: 'divieto', rossa: true, onclick: () => (foglio = { tipo: 'nonValido', certificato: c }) } satisfies VoceMenu] : []),
  ];
  /** Apre il foglio «Annulla…» di una registrazione della scheda (motivo facoltativo). */
  function annullaVoce(cosa: 'certificati' | 'tesseramenti' | 'abbonamenti', idVoce: string, ambito: Ambito, titolo: string, dove: Card, fatto: string) {
    foglio = { tipo: 'annulla', cosa, id: idVoce, ambito, titolo, dove, fatto };
  }
  /** Le registrazioni annullate di un tipo, dal più recente: sbiadite nella loro card, con la riga dello storico. */
  const annullatiDi = (tipo: Annullato['tipo']) => cliente?.annullati?.filter((x) => x.tipo === tipo) ?? [];

  // ── Altre azioni ──────────────────────────────────────────────────────
  function altra(s: Scheda, fai: () => void) {
    vai(s);
    fai();
  }
  /** Le voci del menu «⋯» della pagina (le stesse di sempre): la voce rossa che apre un modulo sta per ultima. */
  const vociAltre = $derived<VoceMenu[]>([
    { testo: "Modifica l'anagrafica", icona: 'matita', onclick: () => altra('anagrafica', () => (foglio = { tipo: 'anagrafica' })) },
    { testo: 'Aggiungi un certificato…', icona: 'piu', onclick: () => altra('documenti', () => (foglio = { tipo: 'certificato' })) },
    { testo: 'Aggiungi un permesso…', icona: 'firma', onclick: () => altra('documenti', () => (foglio = { tipo: 'permesso' })) },
    ...(daiGolden && !gp ? [{ testo: 'Dai il golden pass…', icona: 'golden', separatore: true, onclick: () => altra('accessi', () => (foglio = { tipo: 'golden' })) } satisfies VoceMenu] : []),
    { testo: 'Metti sotto controllo…', icona: 'occhio', separatore: !(daiGolden && !gp), onclick: () => altra('accessi', () => (foglio = { tipo: 'banPersona', ban: 'SORVEGLIANZA' })) },
    { testo: 'Banna la persona…', icona: 'divieto', rossa: true, onclick: () => altra('accessi', () => (foglio = { tipo: 'banPersona', ban: 'BAN' })) },
  ]);
</script>


{#snippet esito(dove: Card)}
  {#if esiti[dove]}<MessaggioBlocco testo={esiti[dove]!.testo} tipo={esiti[dove]!.tipo} chiave={esiti[dove]} righeNormali={esiti[dove]!.tipo === 'avviso' ? 1 : 0} />{/if}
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
    {#if nucleoFamiglia.length}
      <nav class="fam-switcher" aria-label="Nucleo famiglia">
        <span class="lbl fam-lbl">Famiglia</span>
        <span class="fam-pill attiva" aria-current="page">{p.nome} {p.cognome}</span>
        {#each nucleoFamiglia as m (m.id)}
          <a class="fam-pill" href={`#/clienti/${m.id}`}><span>{m.nome}</span><small>{m.ruolo}</small></a>
        {/each}
      </nav>
    {/if}
    <div class="riep riep-s">
      <div class="tile" class:t-ferma={tonoPagare === 'ferma'} class:t-warn={tonoPagare === 'warn'}>
        <span class="lbl" use:adattaCifra>Da pagare</span>
        <span class="v" use:adattaCifra>{conto ? euro(daPagare) : CARICO}</span>
        <span class="n" use:adattaCifra title={notaPagare.title}>{notaPagare.nota}</span>
      </div>
      <div class="tile">
        <span class="lbl" use:adattaCifra>Credito</span>
        <span class="v" use:adattaCifra>{borsellino ? euro(borsellino.saldo.euro) : CARICO}</span>
        <span class="n" use:adattaCifra title={notaCred.title}>{borsellino ? notaCred.nota : ''}</span>
      </div>
      <div class="tile">
        <span class="lbl" use:adattaCifra>Phon e docce</span>
        <span class="v" use:adattaCifra>{borsellino ? nCrediti(borsellino.saldo.crediti) : CARICO}</span>
        <span class="n" use:adattaCifra title={borsellino ? `= ${euro(borsellino.saldo.valoreCrediti)}` : undefined}>{!borsellino ? '' : chip?.sulBraccialetto ? 'Ultima lettura' : `= ${euro(borsellino.saldo.valoreCrediti)}`}</span>
      </div>
      <div class="tile" class:t-warn={tonoBracc === 'warn'}>
        <span class="lbl" use:adattaCifra>Braccialetto</span>
        <span class="v" use:adattaCifra>{accessi ? (braccialetto?.codice ?? 'Nessuno') : CARICO}</span>
        <span class="n" use:adattaCifra title={braccialetto ? `${STATO_BRACCIALETTO[braccialetto.stato].nome} dal ${dataBreve(dataDi(braccialetto.statoDal))}` : undefined}>{braccialetto ? STATO_BRACCIALETTO[braccialetto.stato].nome : 'Da assegnare'}</span>
      </div>
    </div>

    <div class="r-azioni" class:senza={!mostraPagamento}>
      {#if mostraPagamento}
        <!-- l'unico pulsante scuro della pagina, e solo quando c'è qualcosa da pagare; col conto in arrivo resta spento, senza niente da pagare non c'è -->
        <button class="btn pagamento {qualcosaDaPagare ? 'btn-primary' : 'btn-secondary'}" disabled={!conto} onclick={registraPagamento}><Icona nome="euro" />Registra un pagamento…</button>
      {/if}
      <button class="btn btn-secondary altra" onclick={() => { vai('corsi'); foglio = { tipo: 'abbonamento' }; }}><Icona nome="piu" />Nuovo abbonamento…</button>
      {#if puoRicaricare}<button class="btn btn-secondary altra" onclick={ricaricaCrediti}><Icona nome="macchine" />Ricarica i crediti…</button>{/if}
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
          <TurniCliente cliente={cl} {corsi} esegui={eseguiTurni} salva={salvaTurni} esito={esiti.turni} />
          <CampagneCliente personaId={id} />
        {:else if s === 'pagamenti'}
          <div class="largo-g"><ContoCliente bind:this={contoEl} personaId={id} {versione} inizio={azzeraEsiti} {attivo} cambiato={aggiornaDopoConti} /></div>
          <div class="largo-g"><BorsellinoCliente bind:this={borsEl} personaId={id} {versione} conRiassunto inizio={azzeraEsiti} {attivo} cambiato={() => { versione++; return aggiornaDopoConti(); }} /></div>
        {:else if s === 'accessi'}
          {@render sBraccialetti(cl, ac)}
          {@render sBan(cl, ac)}
          {@render sPassaggi(cl, ac)}
        {:else if s === 'anagrafica'}
          {@render sAnagrafica(cl, ac)}
          <FamigliaCliente cliente={cl} esegui={eseguiFamiglia} salva={salvaFamiglia} esito={esiti.famiglia} />
        {:else}
          {@render sCertificato(cl, ac)}
          {@render sTesseramento(cl, ac)}
          <ConsensiCliente cliente={cl} esegui={eseguiConsensi} salva={salvaConsensi} esito={esiti.consensi} />
          {@render sPermessi(cl, ac)}
        {/if}
      </div>
    {/snippet}
  </Schede>
  <!-- I moduli: un foglio alla volta -->
  {#if foglio}
    {#if foglio.tipo === 'anagrafica'}
      <FoglioAnagrafica cliente={cl} salva={salvaAnagrafica} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'assegna'}
      <FoglioAssegnaBraccialetto personaId={id} {regole} salva={salvaBraccialetti} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'banBraccialetto'}
      <FoglioBanBraccialetto braccialetto={foglio.braccialetto} salva={salvaBraccialetti} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'riconsegna'}
      <FoglioRiconsegna braccialetto={foglio.braccialetto} {regole} {metodi} {chip} ultimoAttivo={ultimoAttivo(foglio.braccialetto)} salva={salvaBraccialetti} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'banPersona'}
      <FoglioBanPersona personaId={id} tipo={foglio.ban} salva={salvaBan} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'golden'}
      <FoglioGoldenPass personaId={id} salva={salvaBan} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'permesso'}
      <FoglioPermesso personaId={id} salva={salvaPermessi} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'certificato'}
      <FoglioCertificato personaId={id} salva={salvaCertificato} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'abbonamento'}
      <FoglioAbbonamento cliente={cl} {corsi} salva={salvaAbbonamenti} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'sospendi'}
      <FoglioSospensione abbonamento={foglio.abbonamento} salva={salvaAbbonamenti} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'termina'}
      <FoglioTermina abbonamento={foglio.abbonamento} salva={salvaAbbonamenti} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'nonValido'}
      <FoglioNonValido certificato={foglio.certificato} salva={salvaCertificato} chiudi={chiudiFoglio} />
    {:else if foglio.tipo === 'annulla'}
      {@const f = foglio}
      <!-- motivo facoltativo; un 409 (ci sono pagamenti) resta dentro il foglio, su due righe -->
      <FoglioAnnulla ambito={f.ambito} titolo={f.titolo} conseguenza={conseguenzaAnnullo(f.ambito)} chiudi={chiudiFoglio}
                     onannulla={(corpo) => salvaIn(f.dove, () => api.annullaVoce(f.cosa, f.id, corpo), f.fatto)} />
    {/if}
  {/if}
{:else if errore}
  <section class="card blocco"><MessaggioBlocco testo={errore} /></section>
{:else}
  <section class="card blocco"><StatoVuoto caricamento /></section>
{/if}

{#snippet sAnagrafica(cliente: SchedaCliente, accessi: SchedaAccessi)}
    <!-- Anagrafica e contatti -->
    {@const a = cliente.anagrafica}
    <section class="card blocco">
      <div class="testa-card"><h3>Anagrafica e contatti</h3>
        <Azione icona="matita" etichetta="Modifica l'anagrafica" onclick={() => (foglio = { tipo: 'anagrafica' })} /></div>
      {@render esito('anagrafica')}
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
              <span class="muted small nowrap">dal {dataBreve(dataDi(b.statoDal))}</span>
            </div>
            {#if b.stato !== 'DISATTIVATO' && b.stato !== 'RESTITUITO'}
              <div class="azioni">
                {#if b.stato === 'ATTIVO'}
                  <button type="button" class="btn btn-secondary btn-sm" aria-label={`Riconsegna ${b.codice}`} onclick={() => (foglio = { tipo: 'riconsegna', braccialetto: b })}>Riconsegna…</button>
                {:else}
                  <Azione icona="ritrovato" tono="cloro" etichetta={`${b.codice} ritrovato: riattivalo`} onclick={() => esegui('braccialetti', () => api.statoBraccialetto(b.id, 'ATTIVO'), `${b.codice} ritrovato: di nuovo attivo.`)} />
                {/if}
                <MenuAltro voci={vociBraccialetto(b)} etichetta={`Braccialetto ${b.codice}`} pulsante={`Altre azioni per ${b.codice}`} />
              </div>
            {/if}
          </li>
        {:else}
          <StatoVuoto come="li" testo="Nessun braccialetto." />
        {/each}
      </ul>
      {#if regole?.creditiSmarrimento === 'PERSI' && accessi.braccialetti.some((b) => b.stato === 'ATTIVO')}
        <p class="small nomargin avvertenza">Se lo segni smarrito, i crediti di phon e docce si perdono, se non ha altri braccialetti attivi.</p>
      {/if}
      <button type="button" class="aggiungi-riga" onclick={() => (foglio = { tipo: 'assegna' })}><Icona nome="piu" /><span>Assegna un braccialetto…</span></button>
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
    </section>
{/snippet}

{#snippet sPermessi(cliente: SchedaCliente, accessi: SchedaAccessi)}
    <!-- Permessi firmati -->
    <section class="card blocco">
      <h3>Permessi firmati</h3>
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
      <button type="button" class="aggiungi-riga" onclick={() => (foglio = { tipo: 'permesso' })}><Icona nome="piu" /><span>Aggiungi un permesso…</span></button>
    </section>
{/snippet}

{#snippet sCertificato(cliente: SchedaCliente, accessi: SchedaAccessi)}
    <!-- Certificato medico -->
    <section class="card blocco">
      <h3>Certificato medico</h3>
      {@render esito('certificato')}
      <ul class="righe">
        {#each cliente.certificati as c, i (c.id)}
          {@const st = statoCertificato(c, oggi)}
          {@const sotto = c.nonValidoDal ? rigaNonValido(c) : ''}
          <li class="voce-g" class:spento={i > 0 && !c.nonValidoDal}>
            <span class="grow col">
              <span>{TIPI_CERT[c.tipo]} · scade il <strong>{dataBreve(c.scadenza)}</strong>{c.firmatoDa ? ` · firmato da ${c.firmatoDa}` : ''}</span>
              {#if sotto}<span class="small muted">{sotto}</span>{/if}
            </span>
            {#if i === 0 || c.nonValidoDal}<span class="stati"><span class="pill {st.tono}">{st.nome}</span></span>{/if}
            <span class="az-g"><MenuAltro voci={vociCertificato(c)} etichetta={`Certificato ${TIPI_CERT[c.tipo].toLowerCase()}`} pulsante={`Altre azioni per il certificato ${TIPI_CERT[c.tipo].toLowerCase()}`} /></span>
          </li>
        {:else}
          {#if !annullatiDi('CERTIFICATO').length}<StatoVuoto come="li" testo="Nessun certificato." />{/if}
        {/each}
        {#each annullatiDi('CERTIFICATO') as x (x.id)}
          {@render annullata(x, `${TIPI_CERT[x.dettaglio as keyof typeof TIPI_CERT] ?? x.dettaglio} · scade il ${x.al ? dataBreve(x.al) : ''}`)}
        {/each}
      </ul>
      <button type="button" class="aggiungi-riga" onclick={() => (foglio = { tipo: 'certificato' })}><Icona nome="piu" /><span>Aggiungi un certificato…</span></button>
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
          <li class="voce-g">
            <span class="grow col"><span><strong>{t.stagione}</strong> · {dataBreve(t.dal)} – {dataBreve(t.al)}{t.importo != null ? ` · ${euro(t.importo)}` : ''}</span></span>
            <span class="stati">{#if quota}<span class="pill {quota.tono}">{quota.nome}</span>{/if}<span class="pill {st.tono}">{st.nome}</span></span>
            <span class="az-g"><Azione icona="annulla" etichetta={`Annulla il tesseramento ${t.stagione} (registrato per errore)`} onclick={() => annullaVoce('tesseramenti', t.id, 'TESSERAMENTO', titoloAnnullo('TESSERAMENTO', { stagione: t.stagione }), 'tesseramento', 'Tesseramento annullato.')} /></span>
          </li>
        {:else}
          {#if !annullatiDi('TESSERAMENTO').length}<StatoVuoto come="li" testo="Nessun tesseramento." />{/if}
        {/each}
        {#each annullatiDi('TESSERAMENTO') as x (x.id)}
          {@render annullata(x, `${x.dettaglio}${x.dal && x.al ? ` · ${dataBreve(x.dal)} – ${dataBreve(x.al)}` : ''}`)}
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
      <h3>Abbonamenti</h3>
      {@render esito('abbonamenti')}
      <ul class="righe">
        {#each cliente.abbonamenti as a (a.id)}
          {@const st = statoAbbonamento(a, oggi)}
          <li class="abb">
            <strong class="abb-nome nome-2r">{a.tipo === 'CORSO' ? a.corso : `Carnet ${a.ingressi} ingressi`}</strong>
            <span class="abb-az">
              <button type="button" class="btn btn-secondary btn-sm" aria-label={`Sospendi l'abbonamento ${nomeAbbonamento(a)}`} onclick={() => (foglio = { tipo: 'sospendi', abbonamento: a })}>Sospendi…</button>
              <MenuAltro voci={vociAbbonamento(a)} etichetta={nomeAbbonamento(a)} pulsante={`Altre azioni per ${nomeAbbonamento(a)}`} />
            </span>
            <div class="abb-dett">
              <span>
                <span class="pill {st.tono}">{st.nome}</span>
                <span class="muted small">{#if a.tipo === 'CORSO'}{a.volteASettimana === 1 ? 'una volta' : `${a.volteASettimana} volte`} a settimana{:else}{a.corso ? `negli orari di ${a.corso}` : 'entrata libera'} · {quanti(a.residui ?? 0, 'rimasto', 'rimasti')}{a.ultimoIngresso ? `, ultimo il ${dataBreve(dataDi(a.ultimoIngresso))}` : ''}{/if}
                  · <span class="nowrap">dal {dataBreve(a.dal)}{a.al ? ` al ${dataBreve(a.alEffettivo ?? a.al)}` : ''}</span>{a.alEffettivo && a.al && a.alEffettivo !== a.al ? ` (allungato per le sospensioni)` : ''}{a.importo != null ? ' · ' : ''}{#if a.importo != null}<span class="nowrap">{euro(a.importo)}</span>{/if}</span></span>
              {#if a.motivoImporto}<span class="small muted riga-info">Proposto {euro(a.importoListino)} · {a.motivoImporto}</span>{/if}
              {#each a.sospensioni as s (s.id)}
                <span class="sosp small">Sospeso dal {dataBreve(s.dal)} al {dataBreve(s.al)}{s.motivo ? ` · ${s.motivo}` : ''}
                  · {s.credito > 0 ? `${euro(s.credito)} nel borsellino` : s.giorniAllungati > 0 ? `+${giorniTesto(s.giorniAllungati)}` : 'niente restituito'}
                  <Azione icona="annulla" etichetta="Annulla la sospensione" conferma="Annulla?" onclick={() => esegui('abbonamenti', () => api.annullaSospensione(s.id), 'Sospensione annullata.')} /></span>
              {/each}
            </div>
          </li>
        {:else}
          {#if !annullatiDi('ABBONAMENTO').length}<StatoVuoto come="li" testo="Nessun abbonamento." />{/if}
        {/each}
        {#each annullatiDi('ABBONAMENTO') as x (x.id)}
          {@render annullata(x, `${x.dettaglio === 'CARNET' ? (`${x.ingressi ? `Carnet ${x.ingressi} ingressi` : 'Carnet'}${x.corso ? ` · ${x.corso}` : ''}`) : (x.corso ?? 'Corso')}${x.dal ? ` · dal ${dataBreve(x.dal)}${x.al ? ` al ${dataBreve(x.al)}` : ''}` : ''}`)}
        {/each}
      </ul>
      <button type="button" class="aggiungi-riga" onclick={() => (foglio = { tipo: 'abbonamento' })}><Icona nome="piu" /><span>Aggiungi un abbonamento…</span></button>
    </section>
{/snippet}

{#snippet annullata(x: Annullato, testo: string)}
  <!-- una registrazione annullata (ADR 0031): sbiadita, pillola «Annullato» e sotto «annullato il 12/11 da Giulia Rossi · Persona sbagliata» -->
  <li class="voce-g spento">
    <span class="grow col">
      <span>{testo}</span>
      <span class="riga-annullo nome-2r">{storicoDi(x)}</span>
    </span>
    <span class="stati"><span class="pill">Annullato</span></span>
  </li>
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
  .fam-switcher {
    display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-6);
    padding: var(--space-8) var(--space-10); border-radius: var(--radius-md);
    background: var(--carta); border: 1px solid var(--line-soft);
  }
  .fam-lbl { margin-right: var(--space-4); }
  .fam-pill {
    display: inline-flex; align-items: center; gap: var(--space-6); min-height: 32px;
    padding: 0 var(--space-10); border-radius: var(--radius-pill);
    border: 1px solid var(--line); background: var(--surface); color: var(--ink);
    font-size: var(--text-sm); font-weight: 600; text-decoration: none;
  }
  .fam-pill small { font-size: var(--text-2xs); font-weight: 500; color: var(--muted); }
  .fam-pill:hover:not(.attiva) { border-color: var(--cloro); color: var(--cloro-ink); }
  .fam-pill.attiva { background: var(--cloro-soft); border-color: var(--cloro); color: var(--cloro-ink); }
  .r-esito { flex: 0 1 340px; min-width: 260px; }
  /* i riquadri sono quelli comuni (`.riep`, `.tile`): due per riga, quattro quando la card è larga abbastanza */
  .riassunto { container-type: inline-size; }
  .riep-s { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .riep-s .tile { padding-inline: var(--space-10); }
  @container (min-width: 560px) { .riep-s { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
  .r-azioni { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8); }
  /*
   * Le azioni del riassunto seguono la larghezza della card, non quella dello schermo: se i tre pulsanti e il «⋯» ci stanno in una riga
   * (computer), una riga sola. Altrimenti sempre la stessa disposizione: «Registra…» con il «⋯» accanto, sotto i due pulsanti
   * affiancati; se anche così non ci stanno, uno per riga. Senza «Registra…» il «⋯» sta accanto al primo pulsante.
   */
  .r-azioni > .pagamento, .r-azioni > .altra { min-width: 0; }
  @container (max-width: 759px) {
    .r-azioni > .pagamento { order: 0; flex: 0 0 calc(100% - 44px - var(--space-8)); }
    .r-azioni > :global(.mn-pulsante) { order: 1; flex: 0 0 44px; margin-left: auto; }
    .r-azioni > .grow { display: none; }
    .r-azioni > .altra { order: 2; flex: 1 1 calc(50% - var(--space-4)); }
    /* senza «Registra…»: i due pulsanti e il «⋯» in una riga, se ci stanno */
    .r-azioni.senza > .altra { flex: 1 1 0; }
    .r-azioni.senza > :global(.mn-pulsante) { order: 3; }
  }
  @container (max-width: 459px) {
    /* «Registra un pagamento…» sta in una riga, senza tagli: meno aria e senza icona, come gli altri due pulsanti */
    .r-azioni > .pagamento { padding-inline: var(--space-6); gap: 0; font-size: var(--text-sm); white-space: nowrap; }
    .r-azioni > .pagamento :global(.ic) { display: none; }
    .r-azioni > .altra { padding-inline: var(--space-6); gap: 0; font-size: var(--text-sm); }
    .r-azioni > .altra :global(.ic) { display: none; }
    /* senza «Registra…» il primo pulsante prende il suo posto: con il «⋯» accanto, il secondo sotto */
    .r-azioni.senza > .altra:first-of-type { order: 0; flex: 0 0 calc(100% - 44px - var(--space-8)); }
    .r-azioni.senza > .altra:nth-of-type(2) { flex: 1 1 100%; }
    .r-azioni.senza > :global(.mn-pulsante) { order: 1; }
  }
  @container (max-width: 289px) { .r-azioni:not(.senza) > .altra { flex-basis: 100%; } }
  @media (max-width: 600px) {
    .riassunto { padding: var(--space-14); }
    .r-esito { flex-basis: 100%; min-width: 0; }
  }
  .pannello { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr)); gap: var(--space-14); align-items: start; }
  .largo-g { grid-column: 1 / -1; }
  .testa-card { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); min-height: 40px; margin: calc(-1 * var(--space-6)) 0; }
  .blocco { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-14) var(--space-16); }
  h3 { margin: 0; font-size: var(--text-xl); }
  .righe { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .righe > li { padding: var(--space-8) 0; border-top: 1px solid var(--line-soft); }
  .righe > li:first-child { border-top: none; }
  /* braccialetto: a sinistra codice, stato e data (vanno a capo da soli), a destra l'azione di tutti i giorni e il «⋯» */
  .riga-b { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-6) var(--space-8); }
  .riga-testa { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; min-width: 0; flex: 1 1 200px; }
  .codice { font-size: var(--text-lg); }
  .spento { opacity: 0.6; }
  .azioni { display: flex; align-items: center; gap: var(--space-4); flex-shrink: 0; margin-left: auto; }
  .voce-l { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; }
  /* una riga con dato, stato e azione: da 480px in una riga (dato | pillole | azione); sotto, la pillola va su una riga sua sotto il dato e l'azione resta accanto al dato */
  .voce-g { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: var(--space-4) var(--space-10); }
  .voce-g > .col { grid-column: 1; grid-row: 1; }
  .voce-g > .stati { grid-column: 2; grid-row: 1; display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-6); }
  .voce-g > .stati :global(.pill) { flex-shrink: 0; }
  .voce-g > .az-g { grid-column: 3; grid-row: 1; display: flex; align-items: center; }
  @media (max-width: 479px) {
    .voce-g { grid-template-columns: minmax(0, 1fr) auto; }
    .voce-g > .az-g { grid-column: 2; grid-row: 1; }
    .voce-g > .stati { grid-column: 1 / -1; grid-row: 2; }
  }
  /* due righe nella riga: il dato e, sotto, chi/quando (stato segnato, annullo) */
  .col { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; }
  /* abbonamento: nome (due righe al massimo) con le azioni a destra; sotto stato, dettagli e sospensioni a tutta larghezza */
  .abb { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: var(--space-4) var(--space-8); }
  .abb-nome { min-width: 0; font-size: var(--text-md); }
  .abb-az { display: flex; align-items: center; gap: var(--space-4); }
  .abb-dett { grid-column: 1 / -1; min-width: 0; display: flex; flex-direction: column; gap: var(--space-2); }
  .ban { display: flex; align-items: center; justify-content: space-between; gap: var(--space-10); }
  .oro { display: flex; align-items: center; justify-content: space-between; gap: var(--space-10); padding: var(--space-8) var(--space-12);
    border-radius: var(--radius-md); background: var(--oro-bg); color: var(--oro-fg); border: 1px solid var(--oro); }
  .sosp { display: flex; align-items: center; gap: var(--space-8); color: var(--warn); margin-top: var(--space-2); }
  .dati { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-4) var(--space-14); margin: 0; }
  .dati dt { color: var(--muted); font-size: var(--text-sm); align-self: center; }
  .dati dd { margin: 0; overflow-wrap: anywhere; }
  .a-capo-t { white-space: pre-line; }
  .tess { display: flex; flex-direction: column; gap: var(--space-4); }
  .riga-info { display: block; margin-top: var(--space-2); }
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
  .nowrap { white-space: nowrap; }
  .avvertenza { color: var(--warn); }
  /* un gruppo: il nome, lo stato e le azioni sulla stessa riga; se non ci stanno, vanno sotto */
  /* un gruppo per riga: a sinistra il nome (e lo stato), a destra il cestino; sotto, la tendina a tutta larghezza */
  .gruppi { display: flex; flex-direction: column; align-items: stretch; gap: var(--space-6); }
  .gruppo { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); }
  .gruppo-info { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-6); min-width: 0; }
  .scegli-gruppo { width: 100%; max-width: 100%; text-overflow: ellipsis; min-height: 36px; height: 36px; padding: 0 calc(var(--space-20) + var(--space-8)) 0 var(--space-8); appearance: auto; font-size: var(--text-sm); }
  @media (max-width: 1023px) { .scegli-gruppo { min-height: 44px; height: 44px; } }
  select.inp { appearance: auto; }
  .sotto { display: flex; flex-direction: column; gap: var(--space-4); padding-top: var(--space-10); border-top: 1px solid var(--line); }
  .punto { width: var(--space-10); height: var(--space-10); border-radius: 50%; background: var(--ferma); flex-shrink: 0; }
  .punto.v { background: var(--passa); }
</style>
