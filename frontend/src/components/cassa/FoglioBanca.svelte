<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { iso } from '../../lib/date';
  import { euro } from '../../lib/numeri';

  /**
   * «Portati in banca…» nel foglio: il giorno del versamento e il numero della distinta. Il totale segue la cassaforte
   * (sta nel pulsante). Se `onversa` fallisce l'errore sta nel foglio; se riesce il foglio si chiude
   * da sé e il «fatto» lo scrive la card della cassaforte.
   */
  let { totale, chiudi, onversa }: {
    /** Il totale in cassaforte adesso (segue la pagina): sta nel pulsante */
    totale: number;
    chiudi: () => void;
    onversa: (v: { data: string; distinta: string }) => Promise<unknown>;
  } = $props();

  const oggi = iso(new Date());
  let data = $state(oggi);
  let distinta = $state('');
</script>

<Foglio titolo="Porta i contanti in banca" {chiudi}>
  <ModuloFoglio primario="Segna i contanti versati" importo={euro(totale)} lavoroTesto="Segno…" {chiudi} disabilitato={!data} onsalva={() => onversa({ data, distinta: distinta.trim() })}>
    <label class="field"><span class="lbl">Giorno del versamento</span><input class="inp" type="date" bind:value={data} max={oggi} required /></label>
    <label class="field"><span class="lbl">Numero della distinta <span class="facolt">facoltativo</span></span>
      <input class="inp" bind:value={distinta} maxlength="60" autocomplete="off" /></label>
  </ModuloFoglio>
</Foglio>

<style>
  .lbl { white-space: nowrap; }
  .facolt { font-size: var(--text-sm); color: var(--muted); font-weight: 500; text-transform: none; letter-spacing: 0; }
</style>
