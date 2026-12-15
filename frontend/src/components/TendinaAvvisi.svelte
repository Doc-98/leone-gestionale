<script lang="ts">
  import { onDestroy } from 'svelte';
  import Icona from './Icona.svelte';
  import { avvisiStato } from '../lib/avvisi.svelte';
  import { indirizzoAvviso, rigaTre, titoloDaLeggere, vociDaFareVisibili, type AvvisoStaff, type TipoAvviso } from '../lib/avvisi';
  import type { NomeIcona } from '../lib/icone';
  import { quanti } from '../lib/plurali';
  import { CARICO } from '../lib/testi';

  /**
   * Il contenuto degli avvisi dello staff (ADR 0039, variante A), uguale nella tendina della campanella (computer) e nella vista
   * `#/avvisi` (telefono e tablet): la riga «Da fare» a riquadri, «Da leggere» e «Già letti». Aprirlo non segna niente (R7):
   * un avviso diventa letto al tocco sulla sua riga, che porta alla sua schermata.
   * - `chiudi`: dalla tendina, per chiuderla al tocco di una riga.
   */
  let { chiudi, vista = false }: { chiudi?: () => void; vista?: boolean } = $props();

  const ICONE_TIPO: Record<TipoAvviso, NomeIcona> = {
    RICHIESTA_DA_GESTIRE: 'richieste', RICHIESTA_PER_TE: 'richieste', RICHIESTA_DECISA: 'check', TURNO_SCOPERTO: 'persona-meno',
    PERSONA_SOTTO_CONTROLLO: 'occhio', CASSA_APERTA_DA_TROPPO: 'incassi',
  };

  avvisiStato.elencoInUso = true;
  void avvisiStato.caricaElenco();
  onDestroy(() => (avvisiStato.elencoInUso = false));

  const elenco = $derived(avvisiStato.elenco);
  const voci = $derived(vociDaFareVisibili(avvisiStato.riepilogo?.daFare ?? []));
  const ora = $derived((void elenco, new Date()));
  const totale = $derived(elenco ? elenco.daLeggere.length + elenco.altriDaLeggere : 0);
  const nome = (a: AvvisoStaff) => (a.testo ? `${a.titolo}, ${a.testo}` : a.titolo);

  function tocca(a: AvvisoStaff) {
    void avvisiStato.segnaLetto(a);
    chiudi?.();
  }
</script>

<div class="avvisi" class:vista>
  <div class="sez"><span class="lbl">Da fare</span></div>
  {#if voci.length}
    <div class="fare">
      {#each voci as v (v.codice)}
        <a class="tile t-warn" href={`#/${v.sezione}`} onclick={() => chiudi?.()}>
          <span class="lbl">{v.etichetta}</span><span class="v">{v.numero}</span>
          <span class="vai">{v.azione}<Icona nome="freccia" /></span>
        </a>
      {/each}
    </div>
  {:else}
    <div class="vuoto">Niente da gestire.</div>
  {/if}

  <div class="sez spazio"><span class="lbl">{titoloDaLeggere(totale)}</span></div>
  {#if !elenco}
    <div class="vuoto">{CARICO}</div>
  {:else if !elenco.daLeggere.length}
    <div class="vuoto">Nessun avviso.</div>
  {:else}
    <div class="lista" class:card={vista}>
      {#each elenco.daLeggere as a (a.id)}{@render riga(a)}{/each}
      {#if elenco.altriDaLeggere > 0}<div class="altri">e altri {quanti(elenco.altriDaLeggere, 'da leggere', 'da leggere')}</div>{/if}
    </div>
  {/if}

  {#if elenco?.giaLetti.length}
    <div class="sez spazio"><span class="lbl">Già letti</span></div>
    <div class="lista" class:card={vista}>
      {#each elenco.giaLetti as a (a.id)}{@render riga(a)}{/each}
    </div>
  {/if}
</div>

{#snippet riga(a: AvvisoStaff)}
  {@const href = indirizzoAvviso(a.collegamento)}
  {#snippet dentro()}
    <span class="q"><Icona nome={a.letto ? 'check' : ICONE_TIPO[a.tipo]} /></span>
    <span class="t"><b>{a.titolo}</b>{#if a.testo}<span class="r2">{a.testo}</span>{/if}<span class="r3">{rigaTre(a, ora)}</span></span>
    {#if !a.letto}<span class="pall" aria-hidden="true"></span>{/if}
    {#if href}<Icona nome="dx" class="chev" />{/if}
  {/snippet}
  {#if href}
    <a class="av" class:urg={a.categoria === 'URGENTE' && !a.letto} class:letto={a.letto} {href} aria-label={nome(a)} onclick={() => (a.letto ? chiudi?.() : tocca(a))}>{@render dentro()}</a>
  {:else}
    <button type="button" class="av" class:urg={a.categoria === 'URGENTE' && !a.letto} class:letto={a.letto} aria-label={nome(a)} onclick={() => tocca(a)}>{@render dentro()}</button>
  {/if}
{/snippet}

<style>
  .avvisi { display: flex; flex-direction: column; min-width: 0; padding-bottom: var(--space-12); }
  .avvisi.vista { gap: var(--space-8); padding-bottom: 0; }
  .sez { display: flex; align-items: center; gap: var(--space-8); padding: var(--space-12) var(--space-16) var(--space-6); }
  .sez.spazio { padding-top: var(--space-16); }
  .vista .sez { padding: 0; }
  .sez .lbl { white-space: nowrap; }
  .fare { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-8); padding: 0 var(--space-16) var(--space-4); }
  .vista .fare { padding: 0; }
  /* sul telefono un riquadro per riga: l'etichetta si legge intera */
  @media (max-width: 479px) { .fare { grid-template-columns: minmax(0, 1fr); } }
  a.tile { text-decoration: none; }
  .vai { display: flex; align-items: center; gap: var(--space-4); font-size: var(--text-xs); font-weight: 600; white-space: nowrap; overflow: hidden; }
  .vai :global(.ic) { width: 14px; height: 14px; }
  .vuoto { margin: 0 var(--space-16); padding: var(--space-10) var(--space-14); border-radius: var(--radius-md); background: var(--surface-sunken); color: var(--muted); font-size: var(--text-md); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .vista .vuoto { margin: 0; }
  .lista { display: flex; flex-direction: column; min-width: 0; }
  .lista.card { overflow: hidden; padding: 0; }
  .av { display: flex; align-items: flex-start; gap: var(--space-12); width: 100%; box-sizing: border-box; min-height: 44px; padding: var(--space-10) var(--space-12) var(--space-10) var(--space-16);
    border: none; border-top: 1px solid var(--line-soft); background: transparent; color: var(--ink); font: inherit; text-align: left; text-decoration: none; cursor: pointer; min-width: 0; }
  .lista .av:first-child { border-top: none; }
  .av:hover { background: var(--carta); }
  .av .q { width: 32px; height: 32px; border-radius: var(--radius-sm); background: var(--surface-sunken); color: var(--muted); display: grid; place-items: center; flex-shrink: 0; }
  .av .q :global(.ic) { width: 18px; height: 18px; }
  .av .t { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; flex: 1; }
  /* titolo e testo sono contenuto: vanno a capo (al massimo due righe) invece di perdere la parte utile nei puntini */
  .av .t b { font-weight: 600; font-size: var(--text-md); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .av .r2 { font-size: var(--text-sm); color: var(--muted); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .av .r3 { font-size: var(--text-xs); color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .av :global(.chev) { width: 18px; height: 18px; color: var(--chevron); align-self: center; }
  .av .pall { width: 8px; height: 8px; border-radius: 50%; background: var(--cloro); flex-shrink: 0; align-self: center; }
  .av:not(.letto) .q { background: var(--cloro-soft); color: var(--cloro); }
  .av.letto .t b { font-weight: 400; }
  .av.letto .q { background: transparent; border: 1px solid var(--line); }
  /* urgente: sotto controllo, sui colori oro (sorveglianza, come il golden pass) */
  .av.urg { background: var(--oro-bg); color: var(--oro-fg); border-top: 1px solid var(--oro); }
  .av.urg:hover { background: var(--oro-bg); }
  .av.urg + .av { border-top-color: var(--oro); }
  .av.urg .q { background: var(--oro); color: var(--on-oro); }
  .av.urg .r2, .av.urg .r3 { color: var(--oro-fg); }
  .av.urg .pall { background: var(--oro); }
  .altri { padding: var(--space-10) var(--space-16); border-top: 1px solid var(--line-soft); color: var(--muted); font-size: var(--text-sm); white-space: nowrap; }
</style>
