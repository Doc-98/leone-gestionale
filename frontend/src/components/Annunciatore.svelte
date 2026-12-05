<script lang="ts">
  import { onMount } from 'svelte';
  import { ascoltaAnnunci, azzeraAnnunci, type Annunci } from '../lib/annuncia';

  /**
   * Le due regioni live dell'app (`lib/annuncia.ts`): sempre nel DOM e vuote all'avvio, visivamente nascoste. Si monta
   * una volta sola, in `App.svelte` (e nella Vetrina, che ha il suo ingresso): il testo entra dopo, così anche i lettori più schizzinosi lo annunciano.
   */
  let annunci = $state<Annunci>({ status: '', alert: '' });
  onMount(() => ascoltaAnnunci((a) => (annunci = a)));
</script>

<!-- Cambiando pagina un annuncio in attesa (o ancora nella regione) non vale più: si svuota e non si riempie dopo. -->
<svelte:window onhashchange={azzeraAnnunci} />

<div class="sr" role="status" aria-live="polite" aria-atomic="true" data-annunci="status">{annunci.status}</div>
<div class="sr" role="alert" aria-live="assertive" aria-atomic="true" data-annunci="alert">{annunci.alert}</div>
