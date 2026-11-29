<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api } from '../../lib/api';
  import type { Salva } from '../../lib/scheda';

  /** Il foglio del golden pass: il motivo (per esempio «tornellista»). Salta certificato, tesseramento, abbonamento e orario. */
  let { personaId, salva, chiudi }: { personaId: string; salva: Salva; chiudi: () => void } = $props();
  let motivo = $state('');
</script>

<Foglio titolo="Dai il golden pass" {chiudi}>
  <ModuloFoglio primario="Dai il golden pass" {chiudi} onsalva={() => salva(() => api.goldenPass(personaId, motivo, null), 'Golden pass attivato.')}>
    <div class="field">
      <span class="lbl titolo-c">Motivo <Fumetto tema="il motivo">Per esempio: tornellista.</Fumetto></span>
      <input class="inp" bind:value={motivo} aria-label="Motivo" />
    </div>
  </ModuloFoglio>
</Foglio>

<style>
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
</style>
