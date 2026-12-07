<script lang="ts">
  import { turnoBreve } from '../../lib/campagne';
  import { turnoPieno } from '../../lib/graduatoria';
  import type { TurnoBreve } from '../../lib/api';

  /**
   * I turni preferiti di una richiesta nuova come pillole numerate (mockup 3A): «1 lun 17:00», «2 ven 17:00». Un turno
   * pieno ha il bordo tratteggiato e lo dice a parole per lo screen reader. «Qualsiasi turno» è una pillola sola, senza numero.
   */
  let { turni, qualsiasi = false }: { turni: TurnoBreve[]; qualsiasi?: boolean } = $props();
</script>

<span class="prefs">
  {#if qualsiasi}
    <span class="pref">qualsiasi turno</span>
  {:else}
    {#each turni as t, i (t.lezioneId + i)}
      {@const pieno = turnoPieno(t)}
      <span class="pref" class:pieno><i aria-hidden="true">{i + 1}</i>{turnoBreve(t)}{#if pieno}<span class="sr"> (pieno)</span>{/if}</span>
    {:else}
      <span class="muted small">—</span>
    {/each}
  {/if}
</span>

<style>
  .prefs { display: inline-flex; flex-wrap: wrap; gap: var(--space-4); }
  .pref { display: inline-flex; align-items: center; gap: var(--space-6); height: 28px; padding: 0 var(--space-10); border-radius: var(--radius-pill); border: 1px solid var(--line-strong);
    font-size: var(--text-sm); font-weight: 600; white-space: nowrap; background: var(--surface); font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .pref i { font-style: normal; width: 20px; height: 20px; margin-left: calc(-1 * var(--space-6)); border-radius: 50%; background: var(--surface-sunken); color: var(--seg-fg);
    display: grid; place-items: center; font-size: var(--text-2xs); font-weight: 700; }
  .pref.pieno { border-style: dashed; color: var(--muted); }
</style>
