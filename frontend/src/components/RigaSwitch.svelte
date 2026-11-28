<script lang="ts">
  import type { Snippet } from 'svelte';
  import Fumetto from './Fumetto.svelte';

  /**
   * Una scelta sì/no della scheda: l'interruttore a destra, il nome a sinistra su una riga sola (design system, «Sì o
   * no»). Tutta la riga è una `<label>`, l'area di tocco è di 44 px. La spiegazione, se serve, sta nel fumetto «i» accanto
   * al nome (fuori dalla label, così toccarlo non cambia la scelta).
   *   <RigaSwitch etichetta="Rimborsa i crediti" bind:acceso={x}>{#snippet spiega()}…{/snippet}</RigaSwitch>
   */
  let { etichetta, acceso = $bindable(false), onchange, disabled = false, spiega, nome }: {
    etichetta: string;
    acceso?: boolean;
    /** Con `onchange` la riga non cambia da sola: mostra `acceso` e dice cosa si vuole (per le azioni che partono subito). Senza, si usa `bind:acceso`. */
    onchange?: (acceso: boolean) => void;
    disabled?: boolean;
    /** Il nome per lo screen reader, se deve dire di più dell'etichetta («Anna riceve i promemoria»). */
    nome?: string;
    /** Il testo del fumetto «i». */
    spiega?: Snippet;
  } = $props();

  function alterna() {
    if (onchange) onchange(!acceso);
    else acceso = !acceso;
  }
</script>

<div class="riga-sw">
  <label class="riga-switch">
    <span class="nome">{etichetta}</span>
    <button type="button" class="switch tap44" role="switch" aria-checked={acceso} aria-label={nome ?? etichetta} {disabled} onclick={alterna}><span></span></button>
  </label>
  {#if spiega}<Fumetto tema={etichetta.toLowerCase()}>{@render spiega()}</Fumetto>{/if}
</div>

<style>
  .riga-sw { display: flex; align-items: center; gap: var(--space-8); }
  /* il nome sta su una riga; se nome e interruttore non ci stanno insieme, l'interruttore va sotto (a destra), mai il nome a capo */
  .riga-sw .riga-switch { flex: 1; min-width: 0; flex-wrap: wrap; row-gap: 0; font-weight: 500; }
  .nome { white-space: nowrap; }
  .riga-sw .switch { margin-left: auto; }
</style>
