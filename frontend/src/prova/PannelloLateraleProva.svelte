<script lang="ts">
  /** Solo per i test: un `PannelloLaterale` con dentro un `ModuloFoglio` il cui salvataggio è una promessa in mano al test. */
  import ModuloFoglio from '../components/ModuloFoglio.svelte';
  import PannelloLaterale from '../components/PannelloLaterale.svelte';

  let { salva, chiudi }: { salva: () => Promise<unknown>; chiudi: () => void } = $props();
</script>

<PannelloLaterale titolo="Modifica il turno della settimana tipo" {chiudi}>
  <ModuloFoglio primario="Salva il turno" {chiudi} onsalva={salva}><p>Campi</p></ModuloFoglio>
</PannelloLaterale>
