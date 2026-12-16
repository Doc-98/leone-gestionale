<script lang="ts">
  import { onMount } from 'svelte';
  import Azione from '../components/Azione.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import ElencoModificabile from '../components/ElencoModificabile.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MenuAltro from '../components/MenuAltro.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import Scheletro from '../components/Scheletro.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import FoglioAggiungi from '../components/percorsi/FoglioAggiungi.svelte';
  import FoglioAttacca from '../components/percorsi/FoglioAttacca.svelte';
  import FoglioDueCorsi from '../components/percorsi/FoglioDueCorsi.svelte';
  import FoglioSciogli from '../components/percorsi/FoglioSciogli.svelte';
  import LineaMappa from '../components/percorsi/LineaMappa.svelte';
  import { api, messaggioErrore, type Corso, type Impianto } from '../lib/api';
  import { iso } from '../lib/date';
  import { turniAttivi } from '../lib/corsi';
  import { eta } from '../lib/piano';
  import { quanti } from '../lib/plurali';
  import {
    applica, corsiDelPercorso, costruisciPercorsi, assegnaChiavi, riassuntoMappa, riordina, rimuovi, sciogli, testoInGiro,
    type Collegamento, type Percorso,
  } from '../lib/percorsi';
  import { portaInVista } from '../lib/scorri';
  import { schermo } from '../lib/schermo.svelte';
  import type { VoceMenu } from '../lib/menu';

  /**
   * I percorsi dei corsi (ADR 0033): l'ordine in cui si passa da un corso al successivo, in una pagina sola.
   * In alto la mappa (una riga di pallini per percorso), sotto una card per percorso con il suo elenco modificabile, a lato
   * (sotto, sul telefono) i corsi senza percorso. Ogni mossa salva subito, tutta insieme (`PUT /api/corsi/percorsi`):
   * si vede prima della risposta e, se il server dice no, torna com'era e il motivo sta nel messaggio sotto la barra.
   * I giri sono impossibili per costruzione (`lib/percorsi.ts`); il server li controlla comunque.
   */
  let corsi = $state<Corso[]>([]);
  let gestiti = $state<string[]>([]);
  let impianti = $state<Impianto[]>([]);
  let impiantoId = $state('');
  let caricamento = $state(true);
  /** L'unico messaggio della pagina: un errore di caricamento o di salvataggio, e i corsi che girano in tondo. */
  let errore = $state('');
  const oggi = iso(new Date());

  type FoglioAperto =
    | { tipo: 'nuovo' }
    | { tipo: 'aggiungi'; percorsoId: string | null; corsoId: string | null }
    | { tipo: 'attacca'; percorsoId: string }
    | { tipo: 'sciogli'; percorsoId: string };
  let foglio = $state<FoglioAperto | null>(null);
  const chiudiFoglio = () => (foglio = null);

  const carica = async () => { corsi = await api.corsi(); };
  onMount(() => {
    Promise.all([api.corsi(), api.piano(oggi, oggi), api.impianti().catch((): Impianto[] => [])])
      .then(([c, p, i]) => {
        corsi = c;
        gestiti = p.impiantiGestiti;
        impianti = i;
        impiantoId = gestiti[0] ?? c[0]?.impiantoId ?? '';
      })
      .catch((e) => (errore = messaggioErrore(e)))
      .finally(() => (caricamento = false));
  });

  const modificabile = $derived(gestiti.includes(impiantoId));
  const costruiti = $derived(costruisciPercorsi(corsi, impiantoId));
  const percorsi = $derived(costruiti.percorsi);
  const per = $derived(new Map(corsi.map((c) => [c.id, c])));
  const colori = $derived(new Map(corsi.map((c) => [c.id, c.colore])));
  const nomeDi = (id: string) => per.get(id)?.nome ?? '';
  const senzaPercorso = $derived(costruiti.senzaPercorso.map((id) => per.get(id)!).filter(Boolean));
  const inGiro = $derived(costruiti.inGiro.map((id) => per.get(id)!).filter(Boolean));
  const blocco = $derived(errore || (inGiro.length ? testoInGiro(inGiro.map((c) => c.nome), modificabile) : ''));
  const nomeImpianto = (id: string) => impianti.find((i) => i.id === id)?.nome ?? 'Impianto';

  /** Una chiave che resta uguale quando si riordina (l'id del percorso cambia se cambia l'ultimo corso): il fuoco non si perde. */
  const noteChiavi = new Map<string, string>();
  const chiavi = $derived(assegnaChiavi(percorsi, noteChiavi));
  const chiave = (p: Percorso) => chiavi.get(p.id) ?? p.id;
  /** La riga della mappa su cui si è appena andati */
  let scelta = $state('');
  const dettaglio = (c: Corso) => [eta(c.etaDa, c.etaA), quanti(turniAttivi(c.lezioni, oggi).length, 'turno', 'turni')].filter(Boolean).join(' · ');

  // ── salvataggio: ottimistico, una chiamata alla volta ──
  let versione = 0;
  /** Sale quando una mossa fallisce: le mosse già in coda, calcolate sullo stato non salvato, si scartano. */
  let epoca = 0;
  let coda: Promise<unknown> = Promise.resolve();
  let ultimoErrore = '';
  class Scartata extends Error {
    constructor() { super(ultimoErrore || 'La mossa precedente non è stata salvata.\nCosa fare: riprova.'); }
  }

  /** Applica subito le coppie e le salva insieme. Se il server dice no, torna com'era, si ricarica dal server e si rilancia l'errore. */
  async function salva(collegamenti: Collegamento[]): Promise<void> {
    if (!collegamenti.length) return;
    const mia = ++versione;
    const miaEpoca = epoca;
    const prima = corsi;
    const impianto = impiantoId;
    corsi = applica(corsi, collegamenti);
    const chiamata = coda.catch(() => {}).then(async () => {
      if (epoca !== miaEpoca) throw new Scartata();
      try {
        return await api.salvaPercorsi({ impiantoId: impianto, collegamenti });
      } catch (e) {
        epoca++;
        ultimoErrore = messaggioErrore(e);
        corsi = prima;
        await carica().catch(() => {}); // lo stato vero: la mossa dopo non ricade nello stesso errore
        throw e;
      }
    });
    coda = chiamata;
    const risposta = await chiamata;
    // una risposta superata da una mossa più recente non si applica: quella arriverà con la sua
    if (mia === versione) corsi = applica(corsi, risposta.collegamenti);
  }

  /** Le mosse della pagina: l'errore va nel messaggio sotto la barra. */
  async function prova(collegamenti: Collegamento[]): Promise<void> {
    errore = '';
    try {
      await salva(collegamenti);
    } catch (e) {
      errore = e instanceof Scartata ? ultimoErrore : messaggioErrore(e);
    }
  }
  /** Le mosse dei fogli: l'errore resta nel foglio, che non si chiude. */
  const dalFoglio = async (collegamenti: Collegamento[]) => {
    errore = '';
    await salva(collegamenti);
  };

  async function sulOrdine(p: Percorso, ids: string[]) {
    errore = '';
    try {
      await salva(riordina(corsi, p, ids));
    } catch (e) {
      errore = e instanceof Scartata ? ultimoErrore : messaggioErrore(e);
      throw e; // l'elenco torna da sé all'ordine di prima
    }
  }
  const togli = (c: Corso) => prova(rimuovi(corsi, c.id));

  // ── la mappa porta alla card ──
  let radice = $state<HTMLElement>();
  function vai(p: Percorso) {
    scelta = chiave(p);
    const titolo = radice?.querySelector<HTMLElement>(`h2[data-percorso="${chiave(p)}"]`);
    const card = titolo?.closest('section');
    if (card) portaInVista(card);
    titolo?.focus({ preventScroll: true });
  }

  const vociMenu = (p: Percorso): VoceMenu[] => [
    { testo: 'Attacca un altro percorso in coda…', icona: 'freccia', disabled: percorsi.length < 2, onclick: () => (foglio = { tipo: 'attacca', percorsoId: p.id }) },
    { testo: 'Sciogli il percorso…', icona: 'scollega', rossa: true, onclick: () => (foglio = { tipo: 'sciogli', percorsoId: p.id }) },
  ];

  const nuovoPercorsoFoglio = () => (foglio = { tipo: 'nuovo' });
  const percorsoDelFoglio = $derived.by(() => {
    const f = foglio;
    const id = f && (f.tipo === 'aggiungi' || f.tipo === 'attacca' || f.tipo === 'sciogli') ? f.percorsoId : null;
    return id ? percorsi.find((p) => p.id === id) ?? null : null;
  });
</script>

{#snippet fumettoPagina()}
  <Fumetto tema="i percorsi">Un percorso è l'ordine in cui si passa da un corso al successivo. Si sposta un corso con la maniglia o con le frecce; il cestino lo toglie dal percorso e il corso resta in «Senza percorso». Un corso può arrivare nella fermata di un altro: è un ramo.</Fumetto>
{/snippet}

{#snippet azioniBarra()}
  {#if gestiti.length > 1}
    <label class="impianto"><span class="k">Impianto</span>
      <select bind:value={impiantoId}>{#each gestiti as id (id)}<option value={id}>{nomeImpianto(id)}</option>{/each}</select>
    </label>
  {/if}
  {#if modificabile}
    {#if schermo.larga}
      <button type="button" class="btn btn-primary" onclick={nuovoPercorsoFoglio}><Icona nome="piu" />Nuovo percorso…</button>
    {:else}
      <Azione cornice icona="piu" etichetta="Nuovo percorso…" onclick={nuovoPercorsoFoglio} />
    {/if}
  {/if}
{/snippet}

{#snippet rigaCorso(c: Corso)}
  <span class="fermata"><span class="pallino" style:background={c.colore || undefined}></span></span>
  <span class="nome"><b class:tenue={!c.attivo}>{c.nome}</b><span>{dettaglio(c)}</span></span>
  {#if !c.attivo}<span class="tag t-altro">Spento</span>{/if}
{/snippet}

<section class="page larga-c" bind:this={radice}>
  <BarraPagina titolo="Percorsi dei corsi" dopoTitolo={fumettoPagina} azioni={caricamento ? undefined : azioniBarra} />
  <MessaggioBlocco testo={blocco} />

  <section class="card isola" aria-label="Mappa dei percorsi">
    <div class="testa-c mappa-t">
      <h2 class="titolo-card">Mappa</h2>
      <Fumetto tema="la mappa">Una riga per percorso: un pallino per corso, nel colore del livello. Un pallino piccolo sopra una fermata è un corso che arriva anche lì. Toccando una riga si va al suo percorso.</Fumetto>
      <span class="grow"></span>
      {#if !caricamento}<span class="muted small riassunto">{riassuntoMappa(costruiti)}</span>{/if}
    </div>
    {#if caricamento}
      <Scheletro variante="righe" righe={4} />
    {:else if !percorsi.length}
      <StatoVuoto testo="Nessun percorso." sotto={modificabile ? 'Ne crei uno con «Nuovo percorso…».' : undefined} />
    {:else}
      <div class="mappa">
        {#each percorsi as p (chiave(p))}
          <button type="button" class="mappa-r" class:scelto={scelta === chiave(p)} aria-current={scelta === chiave(p) ? 'true' : undefined} aria-label={`Vai al percorso «${p.titolo}»`} onclick={() => vai(p)}>
            <span class="nome-m" title={p.titolo}>{p.titoloBreve}</span>
            <LineaMappa percorso={p} {colori} />
            <span class="muted small quanti">{quanti(p.totale, 'corso', 'corsi')}</span>
          </button>
        {/each}
      </div>
    {/if}
  </section>

  <div class="corpo">
    <div class="princ">
      {#each percorsi as p (chiave(p))}
        {#snippet righeRami(arrivaIn: string, liv: number)}
          {#each p.rami.filter((r) => r.arrivaIn === arrivaIn) as r (r.corsi.join('>'))}
            {#each [...r.corsi].reverse() as id, k (id)}
              {@const c = per.get(id)}
              {@const dopo = k === 0 ? arrivaIn : r.corsi[r.corsi.length - k]}
              {#if c}
                <div class="ramo" style:padding-left={`calc(${liv} * var(--space-20))`}>
                  <svg class="gomito" viewBox="0 0 28 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                    <path d={`${k === 0 && liv === 0 ? 'M14 -28V16' : 'M14 0V16'}q0 8 8 8h6${k < r.corsi.length - 1 ? 'M14 16V48' : ''}`} />
                  </svg>
                  <span class="pallino" style:background={c.colore || undefined}></span>
                  <span class="nome nome-ramo"><b class:tenue={!c.attivo}>{c.nome}</b><span>{`${k === 0 ? 'arriva anche in' : 'arriva in'} «${nomeDi(dopo)}»${dettaglio(c) ? ` · ${dettaglio(c)}` : ''}`}</span></span>
                  {#if !c.attivo}<span class="tag t-altro">Spento</span>{/if}
                  {#if modificabile}
                    <Azione icona="cestino" tono="danger" etichetta={`Rimuovi «${c.nome}» dal percorso`} conferma="Rimuovi?" onclick={() => togli(c)} />
                  {/if}
                </div>
                {@render righeRami(id, liv + 1)}
              {/if}
            {/each}
          {/each}
        {/snippet}
        {#snippet sotto(c: Corso)}
          {#if p.rami.some((r) => r.arrivaIn === c.id)}{@render righeRami(c.id, 0)}{/if}
        {/snippet}
        <section class="card isola" aria-label={p.titolo}>
          <div class="testa-c">
            <h2 class="titolo-card titolo-p" tabindex="-1" data-percorso={chiave(p)} title={p.titolo}>{p.titolo}</h2>
            <span class="tag t-altro">{quanti(p.totale, 'corso', 'corsi')}</span>
            <span class="grow"></span>
            {#if modificabile}<MenuAltro voci={vociMenu(p)} etichetta="Altre azioni del percorso" pulsante={`Altre azioni del percorso «${p.titolo}»`} />{/if}
          </div>
          <div class="binario" class:sola={!modificabile}>
            <ElencoModificabile
              elementi={p.binario.map((id) => per.get(id)!).filter(Boolean)}
              {modificabile}
              haInterruttore={() => false}
              soloCestino
              conferma="Rimuovi?"
              nome={(c) => c.nome}
              nomeElemento="corso"
              riga={rigaCorso}
              {sotto}
              etichettaElimina={(c) => `Rimuovi «${c.nome}» dal percorso`}
              onriordina={(ids) => sulOrdine(p, ids)}
              onelimina={togli}
              onaggiungi={() => (foglio = { tipo: 'aggiungi', percorsoId: p.id, corsoId: null })}
            />
          </div>
        </section>
      {/each}

      {#if inGiro.length}
        <section class="card isola" aria-label="Corsi che girano in tondo">
          <div class="testa-c"><h2 class="titolo-card">Corsi che girano in tondo</h2><span class="tag t-warn">{quanti(inGiro.length, 'corso', 'corsi')}</span></div>
          <ul class="semplice">
            {#each inGiro as c (c.id)}
              <li class="riga-s">
                <span class="pallino" style:background={c.colore || undefined}></span>
                <span class="nome"><b class:tenue={!c.attivo}>{c.nome}</b><span>{dettaglio(c)}</span></span>
                {#if modificabile}<Azione icona="cestino" tono="danger" etichetta={`Rimuovi «${c.nome}» dal percorso`} conferma="Rimuovi?" onclick={() => togli(c)} />{/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </div>

    <aside class="lato">
      <section class="card isola" aria-label="Senza percorso">
        <div class="testa-c">
          <h2 class="titolo-card">Senza percorso</h2>
          {#if !caricamento}<span class="tag t-altro">{quanti(senzaPercorso.length, 'corso', 'corsi')}</span>{/if}
          <Fumetto tema="i corsi senza percorso">I corsi che non portano a nessun altro e che nessuno porta. Si aggiungono a un percorso con il «+». I corsi spenti si possono aggiungere: restano spenti.</Fumetto>
        </div>
        {#if caricamento}
          <Scheletro variante="righe" righe={4} />
        {:else if !senzaPercorso.length}
          <StatoVuoto testo="Tutti i corsi sono in un percorso." />
        {:else}
          <ul class="semplice">
            {#each senzaPercorso as c (c.id)}
              <li class="riga-s">
                <span class="pallino" style:background={c.colore || undefined}></span>
                <span class="nome"><b class:tenue={!c.attivo}>{c.nome}</b><span>{dettaglio(c)}</span></span>
                {#if !c.attivo}<span class="tag t-altro">Spento</span>{/if}
                {#if modificabile}
                  <Azione icona="piu" tono="cloro" etichetta={`Aggiungi «${c.nome}» a un percorso…`} disabled={!percorsi.length}
                    onclick={() => (foglio = { tipo: 'aggiungi', percorsoId: null, corsoId: c.id })} />
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    </aside>
  </div>
</section>

{#if foglio && modificabile}
  {#if foglio.tipo === 'nuovo'}
    <FoglioDueCorsi {corsi} senzaPercorso={costruiti.senzaPercorso} onsalva={dalFoglio} chiudi={chiudiFoglio} />
  {:else if foglio.tipo === 'aggiungi'}
    <FoglioAggiungi
      titolo={foglio.corsoId ? 'Aggiungi a un percorso' : `Aggiungi un corso · ${percorsoDelFoglio?.titoloBreve ?? ''}`}
      {corsi} senzaPercorso={costruiti.senzaPercorso} {percorsi} corsoId={foglio.corsoId} percorsoId={foglio.percorsoId}
      onsalva={dalFoglio} chiudi={chiudiFoglio} />
  {:else if foglio.tipo === 'attacca' && percorsoDelFoglio}
    <FoglioAttacca percorso={percorsoDelFoglio} altri={percorsi.filter((p) => p.id !== percorsoDelFoglio.id)} {corsi} onsalva={dalFoglio} chiudi={chiudiFoglio} />
  {:else if foglio.tipo === 'sciogli' && percorsoDelFoglio}
    <FoglioSciogli titolo={percorsoDelFoglio.titolo} totale={percorsoDelFoglio.totale} cambi={sciogli(corsi, percorsoDelFoglio)} onsalva={dalFoglio} chiudi={chiudiFoglio} />
  {/if}
{/if}

<style>
  .larga-c { gap: var(--space-14); }
  .isola { overflow: hidden; }

  /* la fascia in cima a ogni card: titolo, tag, azioni */
  .testa-c { display: flex; align-items: center; gap: var(--space-10); min-height: 56px; padding: var(--space-10) var(--space-12) var(--space-10) var(--space-16); background: var(--surface-sunken); border-bottom: 1px solid var(--line); }
  .titolo-p { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .titolo-p:focus-visible { outline: 2px solid var(--cloro); outline-offset: 2px; border-radius: var(--radius-sm); }
  .testa-c .tag { flex-shrink: 0; }
  .riassunto { white-space: nowrap; }

  .impianto { display: inline-flex; align-items: center; gap: var(--space-8); height: 44px; padding: 0 var(--space-12) 0 var(--space-14); border: 1px solid var(--line-strong); border-radius: var(--radius-lg); background: var(--surface); font-size: var(--text-md); font-weight: 600; white-space: nowrap; }
  .impianto .k { color: var(--muted); font-weight: 500; }
  .impianto select { appearance: auto; border: none; background: transparent; color: var(--ink); font: inherit; min-height: 40px; }

  /* mappa */
  .mappa { padding: var(--space-6) 0 var(--space-4); }
  .mappa-r { display: flex; align-items: center; gap: var(--space-12); min-height: 44px; width: 100%; padding: var(--space-4) var(--space-16); border: none; border-top: 1px solid var(--line-soft); background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
  .mappa-r:first-child { border-top: none; }
  .mappa-r:hover, .mappa-r.scelto { background: var(--cloro-soft); }
  .nome-m { width: 260px; flex-shrink: 0; font-size: var(--text-md); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .quanti { width: 64px; text-align: right; white-space: nowrap; font-family: var(--font-mono); flex-shrink: 0; }

  /* due colonne da 1024 px; sotto, una sola, con i senza percorso dopo i percorsi */
  .corpo { display: flex; align-items: flex-start; gap: var(--space-16); }
  .princ { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--space-16); }
  .lato { width: 340px; flex-shrink: 0; }

  .pallino { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; border: 1px solid var(--line-strong); background: var(--surface); box-sizing: border-box; }
  .nome { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .nome b { font-size: var(--text-base); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nome > span { font-size: var(--text-xs); color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tenue { opacity: 0.7; }

  /* il binario: una linea che passa per le fermate, dal primo all'ultimo corso */
  .binario { --x-binario: 61px; padding: var(--space-6) var(--space-16) var(--space-10); }
  .binario.sola { --x-binario: 13px; }
  .binario :global(li[data-riga]) { position: relative; }
  .binario :global(li[data-riga])::before { content: ''; position: absolute; left: var(--x-binario); top: 0; bottom: 0; width: 2px; background: var(--line-strong); pointer-events: none; }
  .binario :global(li[data-riga]:first-child)::before { top: 28px; }
  .binario :global(li[data-riga]:last-child)::before,
  .binario :global(li[data-riga]:has(+ li.ultima))::before { bottom: auto; height: 28px; }
  .fermata { position: relative; z-index: 1; width: 28px; height: 14px; flex-shrink: 0; display: grid; place-items: center; }
  /* chi non ha rami sotto la riga non ha il pezzo «sotto la riga» (che aggiungerebbe solo spazio) */
  .binario :global(.sotto-riga:not(:has(.ramo))) { display: none; }

  .ramo { display: flex; align-items: center; gap: var(--space-4); min-height: 48px; }
  .ramo .gomito { width: 28px; height: 48px; flex-shrink: 0; color: var(--line-strong); overflow: visible; }
  .ramo .pallino { width: 10px; height: 10px; margin-right: var(--space-6); }
  .nome-ramo b { font-size: var(--text-md); }

  /* senza percorso e corsi in tondo: righe semplici, senza maniglia */
  .semplice { list-style: none; margin: 0; padding: var(--space-4) var(--space-16) var(--space-6); }
  .riga-s { display: flex; align-items: center; gap: var(--space-10); min-height: 56px; border-top: 1px solid var(--line-soft); }
  .riga-s:first-child { border-top: none; }

  @media (max-width: 1023px) {
    .corpo { flex-direction: column; align-items: stretch; }
    .lato { width: auto; }
    .nome-m { width: 92px; font-size: var(--text-sm); }
    .quanti { width: 56px; }
    .mappa-r { padding-inline: var(--space-12); gap: var(--space-8); }
    /* il riassunto della mappa va su una riga sua: non va a capo e non si taglia */
    .mappa-t { flex-wrap: wrap; }
    .mappa-t .riassunto { flex-basis: 100%; order: 9; }
  }
  @media (max-width: 360px) { .binario, .semplice { padding-inline: var(--space-8); } }
</style>
