<script lang="ts">
  import Icona from '../Icona.svelte';

  /**
   * «Mostra anche chi è già in turno (3)» / «Nascondi chi è già in turno»: la stessa forma nel pannello del turno, nelle
   * richieste e nella pianta (design system, «Pulsante piccolo»: `btn-sm btn-quieto` con la freccia e `aria-expanded`).
   */
  let { aperto = $bindable(false), conto }: { aperto?: boolean; conto: number } = $props();
</script>

<button type="button" class="btn btn-sm btn-quieto sx" aria-expanded={aperto} onclick={() => (aperto = !aperto)}>
  <Icona nome={aperto ? 'su' : 'giu'} />{aperto ? 'Nascondi chi è già in turno' : `Mostra anche chi è già in turno (${conto})`}</button>
