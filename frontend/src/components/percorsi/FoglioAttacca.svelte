<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import { attaccaInCoda, type Collegamento, type CorsoPercorso, type Percorso } from '../../lib/percorsi';

  /** «Attacca un altro percorso in coda…»: l'ultimo corso di questo percorso porta al primo dell'altro. */
  let { percorso, altri, corsi, onsalva, chiudi }: {
    percorso: Percorso;
    altri: Percorso[];
    corsi: CorsoPercorso[];
    onsalva: (cambi: Collegamento[]) => Promise<unknown>;
    chiudi: () => void;
  } = $props();

  let scelto = $state(untrack(() => altri[0]?.id ?? ''));
  const altro = $derived(altri.find((p) => p.id === scelto) ?? null);
  const cambi = $derived(altro ? attaccaInCoda(corsi, percorso, altro) : []);
</script>

<Foglio titolo="Attacca un percorso" {chiudi}>
  <ModuloFoglio primario="Attacca il percorso" lavoroTesto="Attacco…" {chiudi} onsalva={() => onsalva(cambi)} disabilitato={!cambi.length} senzaPrimario={!altri.length}>
    {#if !altri.length}
      <StatoVuoto testo="Non ci sono altri percorsi." />
    {:else}
      <label class="field"><span class="lbl">Dopo «{percorso.titolo}» va</span>
        <select class="inp" bind:value={scelto}>{#each altri as p (p.id)}<option value={p.id}>{p.titolo}</option>{/each}</select>
      </label>
    {/if}
  </ModuloFoglio>
</Foglio>

<style>
  select.inp { appearance: auto; }
</style>
