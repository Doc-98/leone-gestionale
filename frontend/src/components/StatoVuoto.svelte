<script lang="ts">
  import Fumetto from './Fumetto.svelte';
  import Icona from './Icona.svelte';
  import { CARICO } from '../lib/testi';

  /**
   * Elenco vuoto e caricamento (design system, «Stato vuoto e caricamento»): una riga grigia dentro la card.
   * - vuoto: «Nessun prezzo.» e, solo se chi guarda può creare e non c'è già una riga «Aggiungi», a destra il pulsante;
   * - `caricamento`: la stessa riga con «Carico…» (letto dallo screen reader), senza «Aggiungi» e senza rotelle.
   * Il componente non mette margini: li dà il contenitore. `come` è l'elemento: `li` dentro un elenco, `tr` dentro una
   * tabella (disegna `<tr><td colspan={colonne}>`), altrimenti `div`.
   */
  let {
    testo = '',
    sotto,
    spiega,
    caricamento = false,
    aggiungi,
    come = 'div',
    colonne = 1,
  }: {
    /** Obbligatorio se non è il caricamento. */
    testo?: string;
    /** Una seconda riga corta, sotto il testo. */
    sotto?: string;
    /** La spiegazione lunga, nel fumetto «i» accanto al testo (niente paragrafi in pagina). */
    spiega?: { tema: string; testo: string };
    caricamento?: boolean;
    aggiungi?: { testo: string; onclick: () => void };
    come?: 'div' | 'li' | 'tr';
    colonne?: number;
  } = $props();
</script>

{#snippet riga()}
  {#if caricamento}
    <span class="testo" role="status">{CARICO}</span>
  {:else}
    {#if sotto}
      <span class="due"><span class="testo">{testo}</span><span class="sotto">{sotto}</span></span>
    {:else if spiega}
      <span class="con-spiega"><span class="testo">{testo}</span><Fumetto tema={spiega.tema}>{spiega.testo}</Fumetto></span>
    {:else}
      <span class="testo">{testo}</span>
    {/if}
    {#if aggiungi}
      <button type="button" class="btn btn-sm btn-quieto" onclick={aggiungi.onclick}><Icona nome="piu" />{aggiungi.testo}</button>
    {/if}
  {/if}
{/snippet}

{#if come === 'tr'}
  <tr class="stato-vuoto"><td colspan={colonne}><div class="riga">{@render riga()}</div></td></tr>
{:else if come === 'li'}
  <li class="stato-vuoto riga">{@render riga()}</li>
{:else}
  <div class="stato-vuoto riga">{@render riga()}</div>
{/if}

<style>
  .riga { display: flex; align-items: center; justify-content: space-between; gap: var(--space-12); min-height: 44px; }
  .stato-vuoto { background: var(--surface-sunken); color: var(--muted); font-size: var(--text-sm); }
  li.stato-vuoto, div.stato-vuoto { padding: var(--space-4) var(--space-14); }
  /* in tabella lo sfondo e il filo di separazione stanno sulla cella: la riga di una tabella non ha padding */
  td { padding: var(--space-4) var(--space-14); background: var(--surface-sunken); border-top: 1px solid var(--line-soft); }
  .testo { white-space: nowrap; }
  .due { display: flex; flex-direction: column; min-width: 0; padding: var(--space-4) 0; }
  .con-spiega { display: inline-flex; align-items: center; gap: var(--space-4); }
  .sotto { font-size: var(--text-xs); }
</style>
