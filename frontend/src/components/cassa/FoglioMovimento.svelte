<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import type { TipoMovimentoCassa } from '../../lib/api';
  import type { MOVIMENTI } from '../../lib/cassa';
  import { numeroDa } from '../../lib/numeri';

  /**
   * «Registra un movimento» (soldi tolti o messi a mano nel cassetto) nel foglio, come ogni modulo con più di un campo:
   * il tipo (segmentato fino a tre), l'importo e una nota. Se `onregistra` fallisce l'errore sta nel foglio, sopra i
   * pulsanti, con i campi già scritti; se riesce il foglio si chiude da sé e il «fatto» lo scrive la card della cassa.
   */
  let { tipi, chiudi, onregistra }: {
    tipi: typeof MOVIMENTI;
    chiudi: () => void;
    onregistra: (tipo: TipoMovimentoCassa, importo: number, descrizione: string) => Promise<unknown>;
  } = $props();

  let tipo = $state<TipoMovimentoCassa>('VERSAMENTO');
  let importo = $state('');
  let descrizione = $state('');
  const idCampo = $props.id();
  const scelto = $derived(tipi.find((t) => t.id === tipo) ?? tipi[0]);
  const valido = $derived((numeroDa(importo) ?? 0) > 0);
</script>

<Foglio titolo="Registra un movimento" {chiudi}>
  <ModuloFoglio primario="Registra il movimento" lavoroTesto="Registro…" {chiudi} disabilitato={!valido} onsalva={() => onregistra(tipo, numeroDa(importo)!, descrizione.trim())}>
    <div class="field">
      <span class="lbl" id="{idCampo}-tipo">Che movimento</span>
      <span class="seg" style:grid-template-columns={`repeat(${tipi.length}, minmax(0, 1fr))`} role="group" aria-labelledby="{idCampo}-tipo">
        {#each tipi as t (t.id)}<button type="button" aria-pressed={tipo === t.id} onclick={() => (tipo = t.id)}>{t.nome}</button>{/each}
      </span>
      <span class="muted small">{scelto.spiega}</span>
    </div>
    <label class="field"><span class="lbl">Importo</span>
      <input class="inp m" inputmode="decimal" bind:value={importo} placeholder="0,00" autocomplete="off" /></label>
    <label class="field"><span class="lbl">{tipo === 'SPESA' ? 'Per cosa' : 'Nota'}{#if tipo !== 'SPESA'}&nbsp;<span class="facolt">facoltativa</span>{/if}</span>
      <input class="inp" bind:value={descrizione} maxlength="200" autocomplete="off" placeholder={tipo === 'SPESA' ? 'Es. cancelleria' : ''} /></label>
  </ModuloFoglio>
</Foglio>

<style>
  .lbl { white-space: nowrap; }
  .facolt { font-size: var(--text-sm); color: var(--muted); font-weight: 500; text-transform: none; letter-spacing: 0; }
</style>
