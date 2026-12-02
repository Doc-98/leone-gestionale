<script lang="ts">
  import Icona from './Icona.svelte';

  /**
   * «Mostra tutto / Solo gli ultimi» (design system, «Azioni»): il pulsante piccolo quieto con la freccia `giu` o `su` e
   * `aria-expanded`, sotto un elenco che mostra solo gli ultimi. `aperto` è lo stato; `tutto` è il testo da chiuso
   * («Mostra tutto», o con il conto: «Tutte le richieste (12)»), `solo` quello da aperto.
   */
  let { aperto = $bindable(false), tutto = 'Mostra tutto', solo = 'Solo gli ultimi' }: { aperto?: boolean; tutto?: string; solo?: string } = $props();
</script>

<button type="button" class="btn btn-quieto btn-sm sx" aria-expanded={aperto} onclick={() => (aperto = !aperto)}><Icona nome={aperto ? 'su' : 'giu'} />{aperto ? solo : tutto}</button>
