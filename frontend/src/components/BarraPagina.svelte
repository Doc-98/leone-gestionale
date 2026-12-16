<script lang="ts">
  import type { Snippet } from 'svelte';
  import Avatar from './Avatar.svelte';
  import Azione from './Azione.svelte';
  import Campanella from './Campanella.svelte';
  import { ambiente } from '../lib/ambiente.svelte';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * La barra di pagina (ADR 0028), disegnata dalla pagina: il titolo e, di solito, `<Periodo>`, `<SceltaVista>` e le
   * azioni della pagina (cerca, file, «⋯»).
   * Computer: il titolo a sinistra; a destra periodo, vista e azioni su una riga.
   * Sotto i 1024 px: in alto la società a sinistra e l'account (avatar e nome, porta a «Il mio account») a destra; poi il titolo
   * con a destra le azioni della pagina o, se non ne ha, la vista; sotto il periodo (e la vista, se ci sono le azioni).
   * A sinistra dell'avatar c'è la campanella degli avvisi (porta a `#/avvisi`).
   * `sopra` è la riga piccola sopra il titolo; senza, sul telefono c'è il nome della società.
   * `indietro`: dalla pagina di una cosa (la scheda di un corso) si torna all'elenco con un pulsante-icona `indietro` a
   * sinistra del titolo («Torna ai corsi»); è un link (`href`) o un'azione (`onclick`). Il titolo è uno solo, quello della cosa.
   * `dopoTitolo`: un pezzo accanto al titolo (il fumetto «i» delle impostazioni).
   */
  let { titolo, sopra, periodo, vista, azioni, indietro, dopoTitolo }: {
    titolo: string; sopra?: string; periodo?: Snippet; vista?: Snippet; azioni?: Snippet; dopoTitolo?: Snippet;
    indietro?: { etichetta: string; href?: string; onclick?: () => void };
  } = $props();

  const riga = $derived(sopra ?? ambiente.societa);
  const utente = $derived(sessione.utente);
  const nomeCompleto = $derived(utente ? `${utente.nome} ${utente.cognome}`.trim() : '');
  const iniziali = $derived(utente ? ((utente.nome[0] ?? '') + (utente.cognome[0] ?? '')).toUpperCase() : '');
</script>

<header class="barra" class:larga={schermo.larga}>
  {#if schermo.larga}
    <div class="tit">
      {#if indietro}{@render tornaIndietro()}{/if}
      <div class="tit-testo">
        {#if sopra}<div class="lbl nowrap">{sopra}</div>{/if}
        <h1 class="page-title" title={titolo}>{titolo}</h1>
      </div>
      {#if dopoTitolo}{@render dopoTitolo()}{/if}
    </div>
    <div class="comandi">
      {#if periodo}{@render periodo()}{/if}
      {#if vista}{@render vista()}{/if}
      {#if azioni}<span class="gruppo-azioni">{@render azioni()}</span>{/if}
    </div>
  {:else}
    <div class="alto">
      <span class="lbl societa">{riga}</span>
      {#if utente}
        <span class="dx"><span class="camp"><Campanella /></span>
        <a class="chi tap44" href="#/mio-account" title={nomeCompleto} aria-label="Il mio account: {nomeCompleto}">
          <Avatar {iniziali} /><span class="nome">{nomeCompleto}</span>
        </a></span>
      {/if}
    </div>
    <div class="riga-titolo">
      <div class="tit tit-tel">
        {#if indietro}{@render tornaIndietro()}{/if}
        <h1 class="page-title" title={titolo}>{titolo}</h1>
        {#if dopoTitolo}{@render dopoTitolo()}{/if}
      </div>
      {#if azioni}<span class="gruppo-azioni">{@render azioni()}</span>
      {:else if vista}<span class="v">{@render vista()}</span>{/if}
    </div>
    {#if periodo || (azioni && vista)}
      <div class="seconda">
        {#if periodo}<span class="p">{@render periodo()}</span>{/if}
        {#if azioni && vista}<span class="v" class:solo={!periodo}>{@render vista()}</span>{/if}
      </div>
    {/if}
  {/if}
</header>

{#snippet tornaIndietro()}
  <Azione cornice icona="indietro" etichetta={indietro!.etichetta} href={indietro!.href} onclick={indietro!.onclick} />
{/snippet}

<style>
  .barra { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-8) var(--space-12); }
  .tit { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: var(--space-8); }
  .tit-testo { min-width: 0; }
  .tit-tel { flex: 1 1 0; }
  /* un titolo lungo (il nome di un corso) finisce nei puntini: il nome intero resta nel suggerimento */
  .tit :global(.page-title) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .barra :global(.page-title) { white-space: nowrap; }
  .comandi { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--space-8) var(--space-16); min-width: 0; }
  /* sotto i 1024 px la barra è a righe, una sotto l'altra */
  .barra:not(.larga) { flex-direction: column; align-items: stretch; flex-wrap: nowrap; gap: var(--space-4); }
  .alto { display: flex; align-items: center; justify-content: space-between; gap: var(--space-12); min-width: 0; min-height: 24px; margin-bottom: var(--space-8); } /* 4 + 8 = 12px: stacca il nome dal titolo e lascia all area da 44px dell avatar 10px liberi sotto */
  .societa { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dx { flex: 0 1 auto; max-width: 70%; min-width: 0; margin-left: auto; display: inline-flex; align-items: center; gap: var(--space-12); }
  /* la campanella è da 44 px a vista: i margini negativi tengono la riga alta come prima (l'area di tocco da 44 resta) */
  .camp { display: inline-flex; margin: calc(-1 * var(--space-10)) 0; flex-shrink: 0; }
  .chi { flex: 0 1 auto; max-width: 100%; min-width: 0; display: inline-flex; align-items: center; gap: var(--space-6); min-height: 24px; padding: 0 var(--space-4) 0 0;
    border: none; background: transparent; color: var(--muted); font: inherit; font-size: var(--text-xs); font-weight: 600; text-decoration: none; cursor: pointer; }
  .nome { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .riga-titolo { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-8) var(--space-12); min-width: 0; }
  .seconda { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-8); margin-top: var(--space-4); min-width: 0; }
  .p { min-width: 0; display: inline-flex; }
  .v { display: inline-flex; margin-left: auto; }
  /* la vista è sola nella seconda riga (nessun periodo): prende tutta la riga, e ciò che contiene resta a destra */
  .v.solo { flex: 1 1 auto; min-width: 0; justify-content: flex-end; }
</style>
