<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import { nuovoPercorso, type Collegamento, type CorsoPercorso } from '../../lib/percorsi';

  /** «Nuovo percorso…»: «Primo corso» e «Poi», tra i corsi senza percorso. */
  let { corsi, senzaPercorso, onsalva, chiudi }: {
    corsi: CorsoPercorso[];
    senzaPercorso: string[];
    onsalva: (cambi: Collegamento[]) => Promise<unknown>;
    chiudi: () => void;
  } = $props();

  const nomeDi = (id: string) => corsi.find((c) => c.id === id)?.nome ?? '';
  let primo = $state(untrack(() => senzaPercorso[0] ?? ''));
  let poi = $state(untrack(() => senzaPercorso[1] ?? ''));
  // il secondo non può essere il primo: se si sceglie lo stesso, passa al prossimo
  $effect(() => {
    if (poi === primo || !senzaPercorso.includes(poi)) poi = senzaPercorso.find((id) => id !== primo) ?? '';
  });
  const cambi = $derived(primo && poi ? nuovoPercorso(corsi, primo, poi) : []);
  const pochi = $derived(senzaPercorso.length < 2);
</script>

<Foglio titolo="Nuovo percorso" {chiudi}>
  <ModuloFoglio primario="Crea il percorso" lavoroTesto="Creo…" {chiudi} onsalva={() => onsalva(cambi)} disabilitato={!cambi.length} senzaPrimario={pochi}>
    {#if pochi}
      <StatoVuoto testo="Servono due corsi senza percorso." />
    {:else}
      <label class="field"><span class="lbl">Primo corso</span>
        <select class="inp" bind:value={primo}>{#each senzaPercorso as id (id)}<option value={id}>{nomeDi(id)}</option>{/each}</select>
      </label>
      <label class="field"><span class="lbl">Poi</span>
        <select class="inp" bind:value={poi}>{#each senzaPercorso.filter((id) => id !== primo) as id (id)}<option value={id}>{nomeDi(id)}</option>{/each}</select>
      </label>
    {/if}
  </ModuloFoglio>
</Foglio>

<style>
  select.inp { appearance: auto; }
</style>
