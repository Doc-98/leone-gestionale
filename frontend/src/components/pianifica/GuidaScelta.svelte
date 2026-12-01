<script lang="ts">
  import Icona from '../Icona.svelte';

  /**
   * La riga che dice cosa fare dopo aver scelto un turno o una persona (vista per persona, pianta), con «Annulla la
   * scelta» che toglie la scelta. Una sola forma per tutte e due.
   */
  let { testo, onannulla }: { testo: string; onannulla: () => void } = $props();
</script>

<div class="guida" role="status">
  <Icona nome="info" />
  <span class="t">{testo}</span>
  <button class="btn btn-secondary btn-sm" type="button" onclick={onannulla}>Annulla la scelta</button>
</div>

<style>
  .guida { align-self: flex-start; max-width: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8) var(--space-12); padding: var(--space-8) var(--space-8) var(--space-8) var(--space-14);
    border-radius: var(--radius-md); background: var(--cloro-soft); color: var(--cloro-ink); font-size: var(--text-sm); font-weight: 600; }
  .guida :global(.ic) { width: 18px; height: 18px; flex-shrink: 0; }
  .guida .t { flex: 1 1 240px; min-width: 0; }
</style>
