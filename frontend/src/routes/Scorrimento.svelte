<script lang="ts">
  import { tick } from 'svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import FoglioAttesa from '../components/campagne/FoglioAttesa.svelte';
  import CodaLaterale from '../components/campagne/scorrimento/CodaLaterale.svelte';
  import FoglioProposta from '../components/campagne/scorrimento/FoglioProposta.svelte';
  import PersonaCorrente from '../components/campagne/scorrimento/PersonaCorrente.svelte';
  import { api, messaggioErrore, type Campagna, type EsitoScorrimento, type RichiestaCampagna, type Scorrimento } from '../lib/api';
  import { indirizzoAssegnazione } from '../lib/assegnazione';
  import { indirizzoRiconferme } from '../lib/campagne';
  import type { MessaggioPagina } from '../lib/messaggio';
  import { leggiIndirizzoScorrimento, indirizzoScorrimento, testoEsitoAttesa, testoEsitoProposta, turniDopoProponi } from '../lib/scorrimentoCampagna';

  /**
   * «Posti liberati» (ADR 0026, fase 4; mockup «B · Una persona alla volta», `#/campagne/<id>/scorrimento?corso=&richiesta=`): i posti che si liberano (rinunce,
   * scadute, recessi) si riassegnano una persona alla volta, nell'ordine della graduatoria. Al centro chi va sistemato, con i turni che hanno posto e le sue scelte;
   * «Proponi» non salva niente: apre a destra la bozza del messaggio da rivedere e inviare. «Passa alla prossima» la manda in fondo alla coda senza toccare la
   * graduatoria; «Metti in lista d'attesa…» la toglie dalla coda. A lato chi viene dopo, le proposte che aspettano e i posti che nessuno ha scelto. La coda
   * cambia mentre si lavora: il contatore dice «N da proporre». Niente scorrimento automatico: decide la segreteria. Niente stampa né esportazione (ci sono nomi).
   */
  let indirizzo = $state(leggiIndirizzoScorrimento(location.hash));
  const id = $derived(indirizzo?.id ?? '');
  const corsoFiltro = $derived(indirizzo?.corso ?? '');
  const richiestaScelta = $derived(indirizzo?.richiesta ?? '');

  let campagna = $state<Campagna | null>(null);
  let dati = $state<Scorrimento | null>(null);
  let caricato = $state(false);
  /** Un solo messaggio per pagina: `pagina` (sopra) o `corrente` (nella card della persona). */
  let msg = $state<MessaggioPagina | null>(null);
  /** I turni della bozza aperta nel pannello: non si salva, chi esce dalla pagina la perde (nessun posto resta tenuto). */
  let bozza = $state<string[]>([]);
  let lavoro = $state(false);
  let foglioAttesa = $state<{ richiesta: RichiestaCampagna } | null>(null);

  const corrente = $derived(dati?.corrente ?? null);
  const modificabile = $derived(!!dati?.modificabile);

  let ultimaCampagna = 0;
  async function caricaCampagna() {
    const n = ++ultimaCampagna;
    if (!id) return;
    try {
      const c = await api.campagna(id);
      if (n === ultimaCampagna) campagna = c;
    } catch (e) {
      if (n === ultimaCampagna) msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare la campagna.') };
    }
  }
  let ultima = 0;
  async function carica() {
    const n = ++ultima;
    if (!id) return;
    try {
      const d = await api.scorrimento(id, { corso: corsoFiltro || null, richiesta: richiestaScelta || null });
      if (n !== ultima) return;
      dati = d;
      if (msg?.dove === 'pagina' && msg.tipo === 'err') msg = null;
    } catch (e) {
      if (n !== ultima) return;
      dati = null;
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare i posti liberati.') };
    } finally {
      if (n === ultima) caricato = true;
    }
  }
  $effect(() => {
    void id;
    void caricaCampagna();
  });
  $effect(() => {
    void id;
    void corsoFiltro;
    void richiestaScelta;
    void carica();
  });
  // un'altra persona al centro: la bozza di prima non vale più
  $effect(() => {
    void corrente?.richiestaId;
    bozza = [];
  });

  const vai = (h: string) => { location.hash = h; indirizzo = leggiIndirizzoScorrimento(h); };
  const cambiaCorso = (c: string) => vai(indirizzoScorrimento(id, { corso: c || null }));
  /** Dopo un'azione la coda è cambiata: si torna alla prima persona (senza `?richiesta=`) e si rilegge. */
  async function ricarica() {
    if (richiestaScelta) vai(indirizzoScorrimento(id, { corso: corsoFiltro || null }));
    await Promise.all([carica(), caricaCampagna()]);
    await tick();
    document.querySelector<HTMLElement>('[data-card="corrente"]')?.scrollIntoView?.({ block: 'nearest' });
  }

  // ── la bozza ──
  function proponi(lezioneId: string) {
    if (!corrente) return;
    msg = null;
    const r = turniDopoProponi(bozza, lezioneId, corrente.volte);
    if ('errore' in r) msg = { dove: 'corrente', tipo: 'err', testo: r.errore };
    else bozza = r.turni;
  }
  const aggiungi = (lezioneId: string) => proponi(lezioneId);
  const togli = (lezioneId: string) => { bozza = bozza.filter((t) => t !== lezioneId); };

  async function inviata(e: EsitoScorrimento) {
    const esito = testoEsitoProposta(e);
    bozza = [];
    await ricarica();
    msg = { dove: 'corrente', tipo: esito.tipo, testo: esito.testo };
  }

  async function passa() {
    if (!corrente || lavoro) return;
    const nome = `${corrente.nome} ${corrente.cognome}`;
    lavoro = true;
    msg = null;
    try {
      await api.saltaRichiesta(corrente.richiestaId);
      await ricarica();
      msg = { dove: 'corrente', tipo: 'ok', testo: `${nome} passa in fondo alla coda: la sua posizione in graduatoria non cambia.` };
    } catch (e) {
      msg = { dove: 'corrente', tipo: 'err', testo: messaggioErrore(e) };
      await carica();
    } finally {
      lavoro = false;
    }
  }

  async function apriAttesa() {
    if (!corrente) return;
    msg = null;
    try {
      foglioAttesa = { richiesta: await api.richiesta(corrente.richiestaId) };
    } catch (e) {
      msg = { dove: 'corrente', tipo: 'err', testo: messaggioErrore(e, 'Non riesco ad aprire la richiesta.') };
    }
  }
  async function inAttesa(r: RichiestaCampagna, finoAl: string) {
    foglioAttesa = null;
    await ricarica();
    msg = { dove: 'corrente', tipo: 'ok', testo: testoEsitoAttesa(`${r.nome} ${r.cognome}`, finoAl) };
  }

  const messaggioDi = (dove: string) => (msg && msg.dove === dove ? msg : null);
  const inCima = $derived(msg?.dove === 'pagina' ? msg : null);
  const nomeCampagna = $derived(campagna?.nome ?? '');
  const grigliaHref = (corsoId: string) => indirizzoAssegnazione(id, { corso: corsoId });
  const aspettanoHref = $derived(indirizzoRiconferme(id, { coda: 'aspettano', ...(corsoFiltro ? { corso: corsoFiltro } : {}) }));
</script>

{#snippet corsoBarra()}
  {#if dati && dati.corsi.length > 0}
    <label class="corso-sel"><span class="lbl">Corso</span>
      <select class="inp scelta-corso" value={corsoFiltro} onchange={(e) => cambiaCorso(e.currentTarget.value)} aria-label="Corso">
        <option value="">Tutti i corsi</option>
        {#each dati.corsi as c (c.corsoId)}<option value={c.corsoId}>{c.nome} ({c.inCoda})</option>{/each}
      </select>
    </label>
  {/if}
{/snippet}
{#snippet infoBarra()}
  <Fumetto tema="i posti liberati">I posti che si liberano si riassegnano una persona alla volta, nell'ordine della graduatoria, sempre a mano: «Proponi» apre la bozza del messaggio e non tiene nessun posto finché non la invii. Chi salti resta in coda, in fondo, e conserva la sua posizione. L'elenco non si stampa e non si esporta.</Fumetto>
{/snippet}

<section class="pagina">
  <BarraPagina titolo="Posti liberati" sopra={nomeCampagna} periodo={corsoBarra} dopoTitolo={infoBarra} indietro={{ etichetta: 'Torna alla campagna', href: `#/campagne/${id}` }} />

  {#if inCima}<MessaggioBlocco testo={inCima.testo} tipo={inCima.tipo} chiave={inCima} />{/if}

  {#if !caricato}
    <div class="card"><StatoVuoto caricamento /></div>
  {:else if !dati}
    <div class="card"><StatoVuoto testo="I posti liberati non sono disponibili." /></div>
  {:else}
    <div class="colonne-p">
      <div class="princ">
        {#if corrente}
          {#key corrente.richiestaId}
            <PersonaCorrente persona={corrente} totale={dati.totale} inBozza={bozza} {modificabile} {lavoro} messaggio={messaggioDi('corrente')}
              {proponi} {passa} attesa={apriAttesa} />
          {/key}
        {:else}
          <div class="card vuoto">
            {#if messaggioDi('corrente')}{@const m = messaggioDi('corrente')!}<div class="msg-v"><MessaggioBlocco testo={m.testo} tipo={m.tipo} chiave={m} /></div>{/if}
            <StatoVuoto testo={corsoFiltro ? 'Nessuno da proporre in questo corso.' : 'Nessuno da proporre.'} />
            <p class="muted small nota-v">Chi ha un turno con posto e non ha ancora una proposta compare qui, nell'ordine della graduatoria.</p>
          </div>
        {/if}
      </div>
      <aside class="lato-p" aria-label="La coda">
        <CodaLaterale scorrimento={dati} {aspettanoHref} {grigliaHref} />
      </aside>
    </div>
  {/if}
</section>

{#if corrente && bozza.length && modificabile}
  <FoglioProposta persona={corrente} campagna={nomeCampagna} scelti={bozza} chiudi={() => (bozza = [])} {aggiungi} {togli} fatto={inviata} />
{/if}
{#if foglioAttesa && campagna}
  <FoglioAttesa {campagna} richiesta={foglioAttesa.richiesta} chiudi={() => (foglioAttesa = null)} fatto={inAttesa} />
{/if}

<svelte:window onhashchange={() => (indirizzo = leggiIndirizzoScorrimento(location.hash) ?? indirizzo)} />

<style>
  /* l'elenco ha i nomi: in stampa la pagina non c'è */
  @media print { .pagina, :global(.velo), :global(.foglio) { display: none; } }
  .pagina { display: flex; flex-direction: column; gap: var(--space-16); }
  .corso-sel { display: inline-flex; align-items: center; gap: var(--space-8); }
  .corso-sel .lbl { white-space: nowrap; }
  .scelta-corso { height: 44px; width: 220px; max-width: 100%; appearance: auto; }
  .vuoto { overflow: hidden; display: flex; flex-direction: column; gap: var(--space-8); }
  .msg-v { padding: var(--space-16) var(--space-16) 0; }
  .nota-v { margin: 0; padding: 0 var(--space-16) var(--space-16); }
  /* a 320 px la coda laterale (base 300 px) non deve allargare la pagina di qualche pixel */
  .lato-p { min-width: 0; }
  @media (min-width: 900px) { .lato-p { width: 300px; } }
</style>
