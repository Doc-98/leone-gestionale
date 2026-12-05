<script lang="ts">
  import { annunciando } from '../lib/annuncia';
  import { conAvvisoAggiornamento } from '../lib/scheda';
  import Fumetto from './Fumetto.svelte';
  import Icona from './Icona.svelte';
  import Conferma from './Conferma.svelte';
  import ErroreCampo from './ErroreCampo.svelte';
  import Foglio from './Foglio.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import StatoVuoto from './StatoVuoto.svelte';
  import { untrack } from 'svelte';
  import {
    api, ErroreApi, messaggioErrore,
    type EsitoLetturaChip, type MemoriaChip, type MetodoPagamento, type RegoleBorsellino, type RicaricaPreparata, type SaldoChip, type StatoCreditiBraccialetto,
  } from '../lib/api';
  import { lettoreChip, lettoreSimulato } from '../lib/chip.svelte';
  import { dataBreve, dataDi, dataOra } from '../lib/date';
  import { euro, numeroDa, perCampo } from '../lib/numeri';
  import { crediti as nCrediti } from '../lib/plurali';
  import { scorriQui } from '../lib/scorri';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Phon e docce con i crediti scritti sul braccialetto (ADR 0025): le macchine non sono collegate, quindi il gestionale
   * sa solo l'ultimo saldo visto. Qui si legge il braccialetto (dal lettore o dal display della macchina) e si ricarica
   * in due tempi: si scrive il saldo nuovo, si rilegge e solo allora si registra il pagamento.
   */
  let {
    personaId, stato, regole, metodi, pagantiPossibili, euroDisponibili, cambiato, inizio, attivo,
  }: {
    /** Chiamata all'inizio di ogni azione, con il nome di chi agisce: la pagina madre azzera il messaggio delle altre card, così in tutta la pagina ce n'è uno solo. */
    inizio?: () => void;
    /** Chi ha il messaggio in questo momento (la pagina madre): se non sono io, il mio sparisce. */
    attivo?: string;
    personaId: string;
    stato: StatoCreditiBraccialetto;
    regole: RegoleBorsellino;
    metodi: MetodoPagamento[];
    pagantiPossibili: { personaId: string; nome: string; relazione: string | null }[];
    euroDisponibili: number;
    cambiato: () => void | Promise<boolean | void>;
  } = $props();
  const id = untrack(() => personaId);

  let saldi = $state<SaldoChip[]>([]);
  let errore = $state('');
  let messaggio = $state('');
  let lavoro = $state(false);
  $effect(() => {
    if (attivo && attivo !== 'chip') untrack(() => { messaggio = ''; if (saldi.length) errore = ''; });
  });
  const puoRicaricare = $derived(sessione.puo('BORSELLINO'));
  const scelta = $derived(lettoreChip(stato));
  const lettore = $derived(scelta.lettore);
  const attivi = $derived(saldi.filter((s) => s.attivo));

  async function carica() {
    try {
      saldi = await api.saldiChip(id);
    } catch (e) {
      // un ricaricamento non aggiunge errori (lo dice chi ha agito); solo il primo caricamento
      if (!saldi.length) errore = messaggioErrore(e);
      return false;
    }
    return true;
  }
  carica();

  /** Cosa sta facendo l'operatore su un braccialetto. */
  type Passo =
    | { tipo: 'display'; b: SaldoChip; crediti: string }
    | { tipo: 'ricarica'; b: SaldoChip; letto: EsitoLetturaChip | null; importo: string; metodoId: string; paganteId: string }
    | { tipo: 'scrittura'; b: SaldoChip; preparata: RicaricaPreparata; importo: number; metodoId: string; paganteId: string; problema: string };
  let passo = $state<Passo | null>(null);
  /** La ricarica (i due passi, leggere e scrivere) sta in un foglio; gli errori compaiono lì dentro, gli altri nella card. */
  const nelFoglio = $derived(passo?.tipo === 'ricarica' || passo?.tipo === 'scrittura');
  /** Chiudere il foglio (Esc, «Chiudi», «Annulla») lascia com'è: se la ricarica era già scritta resta in sospeso e la card lo dice. */
  function chiudiRicarica() {
    const inSospeso = passo?.tipo === 'scrittura';
    passo = null;
    errore = '';
    if (inSospeso) carica();
  }
  const metodoPredefinito = () => metodi.find((m) => !m.borsellino)?.id ?? '';
  /** L'importo scritto nel campo (con la virgola o col punto), 0 se è vuoto o non si capisce. */
  const importoN = (s: string) => numeroDa(s) ?? 0;
  const comprati = (imp: string) => (importoN(imp) > 0 ? Math.floor(Math.round(importoN(imp) * 100) / Math.round(regole.valoreCredito * 100)) : 0);
  const multiplo = (imp: string) => Math.round(importoN(imp) * 100) % Math.round(regole.valoreCredito * 100) === 0;

  /** Gli errori del lettore sono Error semplici, quelli del server ErroreApi. */
  const testo = (e: unknown) => (e instanceof ErroreApi || !(e instanceof Error) ? messaggioErrore(e) : e.message);

  /** Falso se l'azione è riuscita ma la scheda non si è ricaricata. */
  let aggiornato = $state(true);

  async function fai(f: () => Promise<void>) {
    lavoro = true;
    aggiornato = true;
    inizio?.();
    errore = '';
    messaggio = '';
    try {
      await f();
    } catch (e) {
      errore = testo(e);
    } finally {
      lavoro = false;
    }
  }

  const leggiMemoria = async (): Promise<MemoriaChip> => lettore!.leggi(stato.accesso!);

  function dopoLettura(b: SaldoChip, e: EsitoLetturaChip) {
    if (e.inSospeso) return `Sul braccialetto ${nCrediti(e.crediti)}. C'è una ricarica in sospeso da registrare o annullare.`;
    return `Sul braccialetto ${b.codice}: ${nCrediti(e.crediti)}${e.consumati ? ` (${e.consumati} consumati alle macchine dall'ultima volta)` : ''}.`;
  }

  /** Legge dal lettore e aggiorna l'ultimo saldo visto (e i consumi nel registro). */
  const leggi = (b: SaldoChip) => fai(async () => {
    if (lettore?.tipo === 'simulato' && !lettoreSimulato.appoggiato) lettoreSimulato.appoggia(b.codice);
    const e = await api.leggiChip(b.braccialettoId, { memoria: await leggiMemoria() });
    const mio = await carica();
    aggiornato = (await cambiato()) !== false && mio;
    messaggio = dopoLettura(b, e);
  });

  const salvaDisplay = () => fai(async () => {
    const p = passo as Extract<Passo, { tipo: 'display' }>;
    const e = await api.leggiChip(p.b.braccialettoId, { crediti: Number(p.crediti) });
    passo = null;
    const mio = await carica();
    aggiornato = (await cambiato()) !== false && mio;
    messaggio = dopoLettura(p.b, e);
  });

  function apriRicarica(b: SaldoChip) {
    inizio?.();
    messaggio = '';
    errore = '';
    if (lettore?.tipo === 'simulato') lettoreSimulato.appoggia(b.codice);
    passo = { tipo: 'ricarica', b, letto: null, importo: perCampo(Math.max(regole.ricaricaMinima, 5)), metodoId: metodoPredefinito(), paganteId: id };
  }

  const leggiPerRicarica = () => fai(async () => {
    const p = passo as Extract<Passo, { tipo: 'ricarica' }>;
    p.letto = await api.leggiChip(p.b.braccialettoId, { memoria: await leggiMemoria() });
    const mio = await carica();
    aggiornato = (await cambiato()) !== false && mio;
  });

  /** Primo tempo (il server prepara i blocchi), poi scrittura, rilettura e conferma. */
  const ricarica = () => fai(async () => {
    const p = passo as Extract<Passo, { tipo: 'ricarica' }>;
    const memoria = await leggiMemoria();
    const preparata = await api.preparaRicaricaChip(p.b.braccialettoId, memoria, importoN(p.importo));
    passo = { tipo: 'scrittura', b: p.b, preparata, importo: importoN(p.importo), metodoId: p.metodoId, paganteId: p.paganteId, problema: '' };
    // si rilegge `passo` (il proxy reattivo) subito, prima degli `await`: se il foglio si chiude non c'è più
    await scriviEConferma(passo as Extract<Passo, { tipo: 'scrittura' }>);
  });

  async function scriviEConferma(p: Extract<Passo, { tipo: 'scrittura' }>) {
    try {
      await lettore!.scrivi(p.b.codice, p.preparata.scrivi, stato.accesso!);
    } catch (e) {
      p.problema = `La scrittura non è riuscita: ${String(e instanceof Error ? e.message : e).replace(/\.$/, '')}.\nRiappoggia il braccialetto: poi riprova, o annulla la ricarica.`;
      return;
    }
    await conferma(p);
  }

  async function conferma(p: Extract<Passo, { tipo: 'scrittura' }>) {
    try {
      const riletta = await leggiMemoria();
      await api.confermaRicaricaChip(p.preparata.operazione, { memoria: riletta, paganteId: p.paganteId, metodi: [{ metodoId: p.metodoId, importo: p.importo }] });
    } catch (e) {
      p.problema = `${testo(e)}\nLa ricarica resta in sospeso: registrala o annullala.`;
      await carica();
      return;
    }
    passo = null;
    const mio = await carica();
    aggiornato = (await cambiato()) !== false && mio;
    messaggio = `Ricarica di ${euro(p.importo)} scritta sul braccialetto: ${nCrediti(p.preparata.creditiDopo)} (+${p.preparata.comprati}).`;
  }

  /** Una ricarica rimasta in sospeso (ad esempio dopo aver ricaricato la pagina): si riprende da qui. */
  function riprendi(b: SaldoChip) {
    const s = b.inSospeso!;
    if (lettore?.tipo === 'simulato') lettoreSimulato.appoggia(b.codice);
    passo = { tipo: 'scrittura', b, importo: s.importo, metodoId: metodoPredefinito(), paganteId: id, problema: '',
      preparata: { operazione: s.operazione, creditiPrima: s.creditiPrima, creditiDopo: s.creditiDopo, comprati: s.creditiDopo - s.creditiPrima, scrivi: {} } };
  }

  const annulla = (operazione: string) => fai(async () => {
    let riletta: MemoriaChip | null = null;
    try {
      riletta = lettore ? await leggiMemoria() : null;
    } catch {
      riletta = null;
    }
    await api.annullaRicaricaChip(operazione, riletta);
    passo = null;
    await carica();
    messaggio = 'Ricarica annullata: niente è stato pagato.';
  });

  /** Dal pulsante «Ricarica» della scheda: la ricarica del primo braccialetto attivo. */
  export function ricaricaPrimo() {
    if (attivi[0] && scelta.lettore && !attivi[0].inSospeso) apriRicarica(attivi[0]);
    else errore = attivi[0] ? (scelta.lettore ? 'Ricarica in sospeso: non è ancora stata registrata.\nRegistrala o annullala: poi puoi ricaricare di nuovo.' : scelta.perche)
      : 'Manca il braccialetto: per ricaricare serve uno attivo.\nAssegnane uno: dalla scheda «Accessi».';
  }

  const fonte = (s: SaldoChip) => (s.fonte === 'SCRITTURA' ? 'scritto alla ricarica' : s.fonte === 'A_MANO' ? 'dal display della macchina' : 'letto sul braccialetto');
</script>

<div class="chip-b">
  <div class="testa-c">
    <span class="lbl grow">Crediti sui braccialetti</span>
    {#if lettore?.tipo === 'simulato'}
      <label class="small sim">Lettore simulato, appoggiato:
        <select class="inp mini" value={lettoreSimulato.appoggiato ?? ''} onchange={(e) => lettoreSimulato.appoggia(e.currentTarget.value || null)}>
          <option value="">nessuno</option>
          {#each saldi as s (s.braccialettoId)}<option value={s.codice}>{s.codice}</option>{/each}
        </select></label>
    {/if}
  </div>
  <p class="muted small nomargin corta"><span class="t-c">Qui c'è l'ultimo saldo visto</span>
    <Fumetto tema="i crediti sul braccialetto">Le macchine non sono collegate: scalano i crediti sul braccialetto senza dirlo al gestionale. I crediti veri possono essere di meno.</Fumetto></p>
  {#if !lettore}<p class="muted small nomargin corta"><span class="t-c">Lettore non disponibile</span><Fumetto tema="il lettore">{scelta.perche}</Fumetto></p>{/if}
  {#if messaggio}<MessaggioBlocco testo={conAvvisoAggiornamento(messaggio, aggiornato)} tipo={aggiornato ? 'ok' : 'avviso'} righeNormali={1} />{/if}
  {#if errore && !nelFoglio}<MessaggioBlocco testo={errore} />{/if}

  <ul class="righe">
    {#each saldi.filter((s) => s.attivo || s.inSospeso) as s (s.braccialettoId)}
      <li>
        <span class="m cod">{s.codice}</span>
        <span class="grow small">{#if s.crediti == null}<span class="muted">mai letto</span>
          {:else}<strong>{nCrediti(s.crediti)}</strong> <span class="muted">· {fonte(s)} · {dataOra(s.aggiornatoIl!)}</span>{/if}</span>
        {#if !passo && s.attivo}
          <span class="gruppo-pulsanti">
            {#if lettore}<button type="button" class="btn btn-secondary btn-sm" disabled={lavoro} onclick={() => leggi(s)}><Icona nome="nfc" />Leggi i crediti</button>{/if}
            <button type="button" class="btn btn-secondary btn-sm" onclick={() => (passo = { tipo: 'display', b: s, crediti: '' })}>Inserisci dal display…</button>
            {#if puoRicaricare}<button type="button" class="btn btn-secondary btn-sm" disabled={!lettore || !!s.inSospeso} title={lettore ? '' : scelta.perche} onclick={() => apriRicarica(s)}>Ricarica i crediti…</button>{/if}
          </span>
        {/if}
      </li>
      {#if s.inSospeso && passo?.b.braccialettoId !== s.braccialettoId}
        <li class="sospesa" data-testid="messaggio" use:annunciando={{ testo: `Ricarica di ${euro(s.inSospeso.importo)} in sospeso: forse è già sul braccialetto, ma non è pagata.`, tipo: 'avviso' }}>
          <Icona nome="avviso" />
          <span class="grow small">Ricarica di {euro(s.inSospeso.importo)} in sospeso dal {dataBreve(dataDi(s.inSospeso.creataIl))}: forse è già sul braccialetto ({nCrediti(s.inSospeso.creditiDopo)}), ma non è pagata.</span>
          {#if puoRicaricare}
            {#if lettore}<button type="button" class="btn btn-secondary btn-sm" onclick={() => riprendi(s)}>Rileggi e registra…</button>{/if}
            <Conferma class="btn btn-danger btn-sm" domanda="Annulla?" etichetta="Annulla la ricarica in sospeso" disabled={lavoro} onclick={() => annulla(s.inSospeso!.operazione)}>Annulla la ricarica</Conferma>
          {/if}
        </li>
      {/if}
    {:else}
      <StatoVuoto come="li" testo="Nessun braccialetto attivo." />
    {/each}
  </ul>

  {#if passo?.tipo === 'display'}
    {@const p = passo}
    <form class="modulo" use:scorriQui onsubmit={(e) => { e.preventDefault(); salvaDisplay(); }}>
      <div class="field"><span class="lbl titolo-c">Crediti sul display <Fumetto tema="il display">Avvicinando il braccialetto, la centralina dei phon e i lettori delle docce mostrano i crediti rimasti.</Fumetto></span>
        <input class="inp m corto" type="number" min="0" step="1" bind:value={p.crediti} required aria-label={`Crediti che mostra la macchina per ${p.b.codice}`} /></div>
      <div class="row a-capo"><button type="button" class="btn btn-secondary" onclick={() => (passo = null)}>Annulla</button>
        <button class="btn btn-primary grow" disabled={lavoro || p.crediti === '' || Number(p.crediti) < 0}>Salva il saldo</button></div>
    </form>
  {/if}

  {#if passo?.tipo === 'ricarica' || passo?.tipo === 'scrittura'}
    {@const p = passo}
    <Foglio titolo={`Ricarica i crediti ${p.b.codice}`} chiudi={chiudiRicarica} bloccato={lavoro} troncaTitolo>
      {#if p.tipo === 'ricarica'}
    <form class="corpo-f" onsubmit={(e) => { e.preventDefault(); ricarica(); }}>
      <div class="passo"><span class="num">1</span><span class="grow">
        {#if p.letto}Sul braccialetto <strong>{p.b.codice}</strong> ci sono <strong>{nCrediti(p.letto.crediti)}</strong>{p.letto.consumati ? ` (${p.letto.consumati} consumati alle macchine)` : ''}.
        {:else}Appoggia il braccialetto <strong>{p.b.codice}</strong> sul lettore e leggilo.{/if}</span>
        <button type="button" class="btn btn-secondary btn-sm" disabled={lavoro} onclick={leggiPerRicarica}><Icona nome="nfc" />{p.letto ? 'Rileggi i crediti' : 'Leggi i crediti'}</button></div>
      <div class="field">
        <span class="lbl titolo-c">Quanto <Fumetto tema="la ricarica">Un credito vale {euro(regole.valoreCredito)}; la ricarica minima è di {euro(regole.ricaricaMinima)}.</Fumetto></span>
        <div class="riga">
          <div class="chips">
            {#each [...new Set([Math.max(regole.ricaricaMinima, 5), 10, 20])] as v (v)}
              <button type="button" class="chip" aria-pressed={importoN(p.importo) === v} onclick={() => (p.importo = perCampo(v))}>{euro(v)}</button>
            {/each}
          </div>
          <input class="inp m importo" inputmode="decimal" bind:value={p.importo} aria-label="Importo della ricarica" aria-invalid={importoN(p.importo) > 0 && !multiplo(p.importo)} aria-describedby={importoN(p.importo) > 0 && !multiplo(p.importo) ? 'err-ricarica-chip' : undefined} />
          <span class="small">= <strong>{nCrediti(comprati(p.importo))}</strong>{p.letto ? `, sul braccialetto ${p.letto.crediti + comprati(p.importo)}` : ''}</span>
        </div>
        {#if importoN(p.importo) > 0 && !multiplo(p.importo)}<ErroreCampo id="err-ricarica-chip">Deve essere un multiplo di {euro(regole.valoreCredito)}.</ErroreCampo>{/if}
      </div>
      <div class="due">
        <label class="field"><span class="lbl">Come si paga</span>
          <select class="inp" bind:value={p.metodoId}>{#each metodi as m (m.id)}<option value={m.id}>{m.borsellino ? `Borsellino (credito: ${euro(euroDisponibili)})` : m.nome}</option>{/each}</select></label>
        <label class="field"><span class="lbl">Chi paga</span>
          <select class="inp" bind:value={p.paganteId}><option value={id}>Lui o lei</option>
            {#each pagantiPossibili as f (f.personaId)}<option value={f.personaId}>{f.nome}{f.relazione ? ` (${f.relazione.toLowerCase()})` : ''}</option>{/each}</select></label>
      </div>
      <span class="muted small corta"><span class="t-c">Tieni il braccialetto sul lettore</span>
        <Fumetto tema="la scrittura">Il pagamento si registra solo dopo aver scritto e riletto il braccialetto: tienilo sul lettore fino alla fine.</Fumetto></span>
      {#if errore}<MessaggioBlocco testo={errore} />{/if}
      <div class="row a-capo"><button type="button" class="btn btn-secondary" onclick={chiudiRicarica}>Annulla</button>
        <button class="btn btn-accent grow" aria-label={!lavoro && importoN(p.importo) > 0 ? `Ricarica i crediti · ${euro(importoN(p.importo))}` : undefined} disabled={lavoro || !p.letto || !(importoN(p.importo) >= regole.ricaricaMinima && multiplo(p.importo) && p.metodoId)}>
          {#if lavoro}Scrivo…{:else}Ricarica i crediti{#if importoN(p.importo) > 0}<span class="solo-largo"> · {euro(importoN(p.importo))}</span>{/if}{/if}</button></div>
      {#if !lavoro && importoN(p.importo) > 0}<span class="muted small solo-stretto">{euro(importoN(p.importo))}</span>{/if}
    </form>
      {:else}
    <div class="corpo-f">
      <div class="passo"><span class="num">2</span><span class="grow">Ricarica di <strong>{euro(p.importo)}</strong> sul braccialetto <strong>{p.b.codice}</strong>: da {p.preparata.creditiPrima} a {nCrediti(p.preparata.creditiDopo)}.</span></div>
      {#if p.problema}<MessaggioBlocco testo={p.problema} />{/if}
      {#if errore}<MessaggioBlocco testo={errore} />{/if}
      <label class="field"><span class="lbl">Come si paga</span>
        <select class="inp" bind:value={p.metodoId}>{#each metodi as m (m.id)}<option value={m.id}>{m.borsellino ? `Borsellino (credito: ${euro(euroDisponibili)})` : m.nome}</option>{/each}</select></label>
      <div class="row azioni-passo">
        <Conferma class="btn btn-secondary grow" domanda="Annulla?" disabled={lavoro} onclick={() => annulla(p.preparata.operazione)}>Annulla la ricarica</Conferma>
        {#if Object.keys(p.preparata.scrivi).length}
          <button type="button" class="btn btn-secondary grow" disabled={lavoro} onclick={() => fai(() => scriviEConferma(p))}>Riprova a scrivere</button>
        {/if}
        <button type="button" class="btn btn-accent grow" disabled={lavoro || !p.metodoId} onclick={() => fai(() => conferma(p))}>Rileggi e registra il pagamento</button>
      </div>
    </div>
      {/if}
    </Foglio>
  {/if}
</div>

<style>
  .chip-b { display: flex; flex-direction: column; gap: var(--space-8); padding: var(--space-12); border-radius: var(--radius-md); border: 1px solid var(--line); }
  .testa-c { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; }
  .sim { display: flex; align-items: center; gap: var(--space-6); color: var(--muted); }
  .inp.mini { width: auto; height: 32px; padding: 0 var(--space-8); font-size: var(--text-sm); appearance: auto; }
  .righe { list-style: none; margin: 0; padding: 0; }
  .righe li { display: flex; align-items: center; gap: var(--space-10); padding: var(--space-8) 0; border-top: 1px solid var(--line-soft); flex-wrap: wrap; }
  .righe li:first-child { border-top: none; }
  .cod { font-weight: 600; min-width: 88px; }
  .gruppo-pulsanti { display: flex; gap: var(--space-6); flex-wrap: wrap; }
  .sospesa { color: var(--warn); background: var(--warn-bg); border-radius: var(--radius-sm); padding: var(--space-8) var(--space-10) !important; }
  .sospesa :global(.ic) { width: 18px; height: 18px; flex-shrink: 0; }
  .modulo { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-12); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .corpo-f { display: flex; flex-direction: column; gap: var(--space-14); }
  .passo { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; }
  .num { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: var(--fill); color: var(--on-fill); font-size: var(--text-xs); font-weight: 700; flex-shrink: 0; }
  .riga { display: flex; gap: var(--space-8); align-items: center; flex-wrap: wrap; }
  .importo { width: 110px; }
  .corto { width: 120px; }
  select.inp { appearance: auto; }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-4); }
  .corta { display: flex; align-items: center; gap: var(--space-4); }
  .t-c { white-space: nowrap; }
  /* le etichette non vanno a capo: se non ci stanno affiancati, i pulsanti si impilano */
  .azioni-passo { flex-wrap: wrap; }
  .azioni-passo :global(.btn) { white-space: nowrap; flex: 1 1 auto; }
</style>
