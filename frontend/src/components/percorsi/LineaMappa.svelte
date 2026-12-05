<script lang="ts">
  import type { Percorso } from '../../lib/percorsi';

  /**
   * La riga di pallini di un percorso nella mappa (decorativa: il nome del percorso sta nel pulsante che la contiene).
   * Un pallino per fermata del binario, col colore del corso (senza colore: cerchio vuoto, come in Corsi); un ramo è un
   * pallino piccolo sopra la fermata in cui arriva.
   */
  let { percorso, colori }: { percorso: Percorso; colori: Map<string, string | null> } = $props();

  /** Il colore dell'ultimo corso di ogni ramo che arriva in una fermata. */
  const ramiIn = (id: string) => percorso.rami.filter((r) => r.arrivaIn === id).map((r) => colori.get(r.corsi[r.corsi.length - 1]) ?? null);
</script>

<span class="linea" aria-hidden="true">
  {#each percorso.binario as id, k (id)}
    {#if k > 0}<i></i>{/if}
    <span class="f">
      <span class="pallino" style:background={colori.get(id) || undefined}></span>
      {#if ramiIn(id).length}
        <span class="rami">{#each ramiIn(id) as c, j (j)}<span class="pallino piccolo" style:background={c || undefined}></span>{/each}</span>
      {/if}
    </span>
  {/each}
</span>

<style>
  .linea { position: relative; display: flex; align-items: center; flex: 1; min-width: 0; }
  .linea i { display: block; height: 2px; background: var(--line-strong); flex: 1; min-width: 2px; }
  .f { position: relative; display: inline-flex; flex-shrink: 0; }
  .pallino { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; border: 1px solid var(--line-strong); background: var(--surface); box-sizing: border-box; }
  .pallino.piccolo { width: 8px; height: 8px; }
  /* il ramo sta sopra la sua fermata, con un filo che scende */
  .rami { position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%); display: flex; gap: var(--space-2); padding-bottom: var(--space-2); }
  .rami::after { content: ''; position: absolute; left: 50%; bottom: 0; width: 2px; height: var(--space-2); background: var(--line-strong); transform: translateX(-50%); }
  @media (max-width: 1023px) { .pallino { width: 10px; height: 10px; } }
</style>
