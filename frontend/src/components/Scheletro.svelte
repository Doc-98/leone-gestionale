<script lang="ts">
  import { CARICO } from '../lib/testi';

  /**
   * Segnaposto di caricamento Corsia 2.0: mantiene la forma approssimativa del contenuto mentre arriva
   * la risposta dal server, riducendo i salti di impaginazione. Per gli screen reader espone un solo
   * `role="status"` con testo chiaro («Carico…» di norma), e rispetta `prefers-reduced-motion`.
   */
  let {
    variante = 'righe',
    righe = 4,
    etichetta = CARICO,
  }: {
    variante?: 'righe' | 'tile' | 'scheda';
    righe?: number;
    etichetta?: string;
  } = $props();

  const indici = $derived(Array.from({ length: Math.max(1, righe) }, (_, i) => i));
</script>

<div class="sch-wrap {variante}" role="status" aria-busy="true">
  <span class="sr">{etichetta}</span>
  {#if variante === 'tile'}
    <div class="riep" aria-hidden="true">
      {#each indici as i (i)}
        <div class="tile sch-tile">
          <span class="sch-bar cortissima"></span>
          <span class="sch-bar numero"></span>
          <span class="sch-bar corta"></span>
        </div>
      {/each}
    </div>
  {:else if variante === 'scheda'}
    <div class="card sch-scheda" aria-hidden="true">
      <div class="sch-testa">
        <span class="sch-cerchio"></span>
        <div class="sch-col">
          <span class="sch-bar titolo"></span>
          <span class="sch-bar corta"></span>
        </div>
      </div>
      {#each indici as i (i)}
        <span class="sch-bar" class:media={i % 2 === 1}></span>
      {/each}
    </div>
  {:else}
    <div class="card sch-righe" aria-hidden="true">
      {#each indici as i (i)}
        <div class="sch-riga">
          <span class="sch-cerchio pic"></span>
          <div class="sch-col">
            <span class="sch-bar" class:media={i % 2 === 1}></span>
            <span class="sch-bar corta"></span>
          </div>
          <span class="sch-bar pill"></span>
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .sch-wrap { display: block; }
  .sch-bar, .sch-cerchio {
    display: block;
    background: linear-gradient(90deg, var(--surface-sunken) 25%, var(--line-soft) 50%, var(--surface-sunken) 75%);
    background-size: 200% 100%;
    animation: sch-luce 1.4s ease-in-out infinite;
  }
  .sch-bar { height: 12px; width: 100%; border-radius: var(--radius-xs); }
  .sch-bar.titolo { height: 18px; width: 52%; }
  .sch-bar.numero { height: 26px; width: 45%; margin-block: var(--space-4); }
  .sch-bar.media { width: 78%; }
  .sch-bar.corta { width: 42%; height: 10px; }
  .sch-bar.cortissima { width: 32%; height: 10px; }
  .sch-bar.pill { width: 64px; height: 22px; border-radius: var(--radius-pill); flex-shrink: 0; }
  .sch-cerchio { width: 44px; height: 44px; border-radius: 50%; flex-shrink: 0; }
  .sch-cerchio.pic { width: 34px; height: 34px; }

  .sch-tile { gap: var(--space-6); }
  .sch-scheda { padding: var(--space-16); display: flex; flex-direction: column; gap: var(--space-12); }
  .sch-testa { display: flex; align-items: center; gap: var(--space-12); }
  .sch-righe { padding: 0; overflow: hidden; }
  .sch-riga { display: flex; align-items: center; gap: var(--space-12); padding: var(--space-12) var(--space-16); border-top: 1px solid var(--line-soft); }
  .sch-riga:first-child { border-top: none; }
  .sch-col { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--space-6); }

  @keyframes sch-luce {
    0% { background-position: 100% 0; }
    100% { background-position: -100% 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .sch-bar, .sch-cerchio { animation: none; background: var(--surface-sunken); }
  }
</style>
