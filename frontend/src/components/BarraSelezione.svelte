<script lang="ts">
  import type { Snippet } from 'svelte';

  /**
   * La barra scura della selezione multipla (design system, «Selezione multipla»), sopra l'elenco: quante cose sono
   * scelte, le azioni (pulsanti `.b-chiaro`, bianchi su fondo `hero`) e «Deseleziona tutto» (`.b-vuoto`, col filo).
   * Compare solo con almeno una cosa scelta; chi la usa non mette le azioni fra i filtri.
   *   <BarraSelezione etichetta="Azioni sulle persone scelte" conto="3 selezionate" ondeseleziona={() => (scelti = new Set())}>
   *     <button type="button" class="b-chiaro" onclick={…}>Chiedi se sono interessati</button>
   *   </BarraSelezione>
   * - `conto`: il numero già scritto («1 selezionata», «3 selezionate»), perché il genere lo sa chi la usa.
   * - `nota`: una riga più piccola accanto al conto (facoltativa).
   * L'altezza è quella dei `.btn-sm` (36 px) con l'area di tocco da 44 px.
   */
  let { etichetta, conto, nota = '', ondeseleziona, children }: {
    etichetta: string; conto: string; nota?: string; ondeseleziona: () => void; children?: Snippet;
  } = $props();
</script>

<div class="selezione" role="region" aria-label={etichetta}>
  <strong aria-live="polite">{conto}</strong>
  {#if nota}<span class="nota">{nota}</span>{/if}
  <span class="grow"></span>
  {#if children}{@render children()}{/if}
  <button type="button" class="b-vuoto" onclick={ondeseleziona}>Deseleziona tutto</button>
</div>

<style>
  .selezione { display: flex; align-items: center; gap: var(--space-12); flex-wrap: wrap; padding: var(--space-10) var(--space-14); border-radius: var(--radius-md); background: var(--hero); color: var(--on-ink); }
  strong { white-space: nowrap; }
  .nota { font-size: var(--text-sm); opacity: 0.75; }
  .selezione :global(.b-chiaro), .b-vuoto { position: relative; height: 36px; padding: 0 var(--space-14); border-radius: var(--radius-md); font: inherit; font-size: var(--text-sm); font-weight: 700; cursor: pointer;
    display: inline-flex; align-items: center; gap: var(--space-6); white-space: nowrap; }
  .selezione :global(.b-chiaro) { border: none; background: var(--chiaro-su-hero); color: var(--on-chiaro-su-hero); }
  .selezione :global(.b-chiaro:disabled) { opacity: 0.6; cursor: default; }
  .b-vuoto { border: 1px solid color-mix(in srgb, var(--on-ink) 35%, transparent); background: transparent; color: var(--on-ink); font-weight: 600; }
  .selezione :global(.b-chiaro)::after, .b-vuoto::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 44px; transform: translateY(-50%); }
</style>
