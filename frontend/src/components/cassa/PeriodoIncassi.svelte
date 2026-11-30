<script lang="ts">
  import { intervalloIncassi, PERIODI_INCASSI, periodoDi, type IdPeriodoIncassi } from '../../lib/periodoIncassi';

  /**
   * Il periodo degli incassi nella barra di pagina: una tendina di periodi pronti e «Scegli le date…», che mostra i due
   * campi data e tiene l'intervallo libero. `da` e `a` sono «aaaa-mm-gg».
   */
  let { da = $bindable(), a = $bindable(), oggi }: { da: string; a: string; oggi: string } = $props();

  let libero = $state(false);
  const scelto = $derived(periodoDi(da, a, oggi, libero));

  function scegli(id: IdPeriodoIncassi) {
    if (id === 'date') {
      libero = true; // l'intervallo di prima resta com'è: si cambia dai due campi
      return;
    }
    libero = false;
    const i = intervalloIncassi(id, oggi);
    if (i) {
      da = i.da;
      a = i.a;
    }
  }
</script>

<span class="periodo-inc">
  <select class="inp tendina" aria-label="Periodo" value={scelto} onchange={(e) => scegli(e.currentTarget.value as IdPeriodoIncassi)}>
    {#each PERIODI_INCASSI as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}
  </select>
  {#if scelto === 'date'}
    <label class="data-l"><span class="sr">Dal</span><input class="inp data" type="date" bind:value={da} max={oggi} aria-label="Dal" /></label>
    <label class="data-l"><span class="sr">al</span><input class="inp data" type="date" bind:value={a} min={da} max={oggi} aria-label="Al" /></label>
  {/if}
</span>

<style>
  .periodo-inc { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--space-8); min-width: 0; max-width: 100%; }
  .tendina { width: auto; max-width: 100%; height: 44px; appearance: auto; }
  .data { width: 160px; max-width: 100%; height: 44px; }
  .data-l { display: inline-flex; min-width: 0; }
</style>
