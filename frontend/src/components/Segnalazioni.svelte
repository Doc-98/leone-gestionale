<script lang="ts">
  import Azione from './Azione.svelte';
  import Icona from './Icona.svelte';
  import { avvisiStato } from '../lib/avvisi.svelte';
  import { indirizzoAvviso } from '../lib/avvisi';
  import { oraDi } from '../lib/date';

  /**
   * Il fumetto oro al banco: ogni passaggio di una persona «sotto controllo» compare qui, finché non si chiude. Gli avvisi
   * arrivano dal riepilogo della campanella (`nuoviUrgenti`, una sola interrogazione): niente interrogazione propria.
   * La «×» toglie solo il fumetto, l'avviso resta nella campanella; «Apri la scheda» lo segna letto e apre la scheda.
   */
</script>

{#if avvisiStato.fumetto.length}
  <div class="pila" role="status" aria-live="polite">
    {#each avvisiStato.fumetto as a (a.id)}
      {@const href = indirizzoAvviso(a.collegamento)}
      <div class="avviso card">
        <div class="testa">
          <span class="lbl">Sotto controllo · {oraDi(a.creatoIl)}</span>
          <Azione icona="chiudi" etichetta="Chiudi il fumetto: l'avviso resta nella campanella" onclick={() => avvisiStato.chiudiFumetto(a.id)} />
        </div>
        <span class="nome">{a.titolo}</span>
        {#if a.testo}<div class="small">{a.testo}</div>{/if}
        <div class="piede">
          {#if href}<a class="btn btn-sm apri" {href} onclick={() => avvisiStato.segnaLetto(a)}><Icona nome="persona" />Apri la scheda</a>{/if}
          <span class="small resta">Resta anche nella campanella</span>
        </div>
      </div>
    {/each}
  </div>
{/if}

<style>
  .pila { position: fixed; right: var(--space-16); bottom: calc(env(safe-area-inset-bottom, 0px) + 80px); z-index: 30; display: flex; flex-direction: column;
    gap: var(--space-8); width: min(340px, calc(100vw - 32px)); }
  .avviso { padding: var(--space-10) var(--space-8) var(--space-12) var(--space-14); border: 2px solid var(--oro); background: var(--oro-bg); color: var(--oro-fg);
    box-shadow: 0 6px 20px rgba(16, 33, 43, 0.14); display: flex; flex-direction: column; gap: var(--space-4); }
  .testa { display: flex; justify-content: space-between; align-items: center; }
  .testa .lbl { color: inherit; white-space: nowrap; }
  .testa :global(.azione) { color: inherit; }
  .nome { font-weight: 700; font-size: var(--text-lg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .piede { display: flex; align-items: center; gap: var(--space-8); margin-top: var(--space-6); min-width: 0; }
  .apri { background: var(--oro); color: var(--on-oro); border: none; text-decoration: none; white-space: nowrap; flex-shrink: 0; }
  .resta { min-width: 0; }
  @media (min-width: 1024px) { .pila { bottom: var(--space-20); } }
</style>
