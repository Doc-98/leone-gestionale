<script lang="ts">
  import Icona from './Icona.svelte';
  import { toast } from '../lib/toast.svelte';

  /**
   * Pila di notifiche transitorie Corsia 2.0 (in basso al centro su desktop, sopra la barra di navigazione su telefono).
   * Non blocca il lavoro, si ferma al passaggio del mouse o col fuoco da tastiera, e supporta il pulsante «Annulla».
   */
</script>

{#if toast.elenco.length}
  <div class="pila-toast" role="region" aria-label="Notifiche">
    {#each toast.elenco as v (v.id)}
      <div
        class="toast-item {v.tono}"
        role="status"
        aria-live="polite"
        onpointerenter={() => toast.pausa(v.id)}
        onpointerleave={() => toast.riprendi(v.id)}
        onfocusin={() => toast.pausa(v.id)}
        onfocusout={() => toast.riprendi(v.id)}
      >
        <span class="toast-testo">{v.testo}</span>
        {#if v.annulla}
          <button type="button" class="toast-azione tap44" onclick={() => toast.eseguiAzione(v.id)}>{v.etichettaAzione}</button>
        {/if}
        <button type="button" class="toast-chiudi" aria-label="Chiudi la notifica" onclick={() => toast.chiudi(v.id)}>
          <Icona nome="chiudi" />
        </button>
      </div>
    {/each}
  </div>
{/if}

<style>
  .pila-toast {
    position: fixed;
    left: 50%;
    bottom: calc(env(safe-area-inset-bottom, 0px) + 76px);
    transform: translateX(-50%);
    z-index: 45;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-8);
    width: min(460px, calc(100vw - 2 * var(--space-16)));
    pointer-events: none;
  }
  @media (min-width: 1024px) {
    .pila-toast { bottom: var(--space-20); }
  }
  .toast-item {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: var(--space-10);
    width: fit-content;
    max-width: 100%;
    padding: var(--space-8) var(--space-8) var(--space-8) var(--space-16);
    border-radius: var(--radius-lg);
    background: var(--glass-hero, var(--hero));
    backdrop-filter: blur(10px);
    color: var(--on-ink);
    border: 1px solid var(--barra-bordo);
    box-shadow: var(--shadow-barra);
    font-size: var(--text-md);
    animation: toast-su var(--dur-mid) var(--ease-corsia);
  }
  .toast-item.ok { border-left: 4px solid var(--mint); }
  .toast-item.avviso { border-left: 4px solid var(--warn); }
  .toast-testo { flex: 1; min-width: 0; line-height: 1.35; }
  .toast-azione {
    height: 34px;
    padding: 0 var(--space-12);
    border: none;
    border-radius: var(--radius-sm);
    background: var(--chiaro-su-hero);
    color: var(--on-chiaro-su-hero);
    font-size: var(--text-sm);
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .toast-chiudi {
    position: relative;
    width: 34px;
    height: 34px;
    border: none;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--on-ink-soft);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
  }
  .toast-chiudi::after { content: ''; position: absolute; inset: -5px; }
  .toast-chiudi:hover { background: var(--on-ink-veil); color: var(--on-ink); }
  .toast-chiudi :global(.ic) { width: 16px; height: 16px; }

  @keyframes toast-su {
    from { opacity: 0; transform: translateY(10px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @media (prefers-reduced-motion: reduce) {
    .toast-item { animation: none; }
  }
</style>
