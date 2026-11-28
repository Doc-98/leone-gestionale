<script lang="ts">
  import { scorriQui } from '../lib/scorri';
  let { senzaCampi = false }: { senzaCampi?: boolean } = $props();
</script>

{#if senzaCampi}
  <form use:scorriQui>
    <div class="seg"><button type="button" aria-pressed="false">Uno</button><button type="button" aria-pressed="true">Due</button></div>
    <button type="button" role="switch" aria-checked="false" aria-label="Interruttore"><span></span></button>
  </form>
{:else}
  <form use:scorriQui>
    <label><input type="checkbox" aria-label="Casella" /></label>
    <input aria-label="Primo" />
    <input aria-label="Secondo" />
  </form>
{/if}
