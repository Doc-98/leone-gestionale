<script lang="ts">
  import { giornoEsteso } from '../../lib/date';
  import { scoperto } from '../../lib/gestione';
  import { giornoBreve } from '../../lib/turni';

  /**
   * Il selettore del giorno della settimana: l'unico, sul telefono (Pianificazione) e nella pianta. Sette giorni in una
   * card; un pallino dice che c'è qualcosa da fare (rosso: turni scoperti, ambra: richieste aperte).
   */
  let { giorni, valore, scegli, scoperti, conRichieste, corto = false }: {
    giorni: string[];
    valore: string;
    scegli: (giorno: string) => void;
    /** Quanti turni scoperti ha il giorno */
    scoperti?: (giorno: string) => number;
    /** Il giorno ha una richiesta aperta */
    conRichieste?: (giorno: string) => boolean;
    /** Sul computer non occupa tutta la riga */
    corto?: boolean;
  } = $props();
</script>

<div class="card giorni" class:corto role="group" aria-label="Giorno">
  {#each giorni as g (g)}
    {@const s = scoperti?.(g) ?? 0}
    {@const r = conRichieste?.(g) ?? false}
    <button type="button" class="gg" aria-pressed={valore === g} onclick={() => scegli(g)}
      aria-label={`${giornoEsteso(g)}${s ? `, ${scoperto(s)}` : ''}${r ? ', richieste aperte' : ''}`}>
      <span class="l">{giornoBreve(g).l}</span><span class="n">{giornoBreve(g).n}</span>
      {#if s || r}<span class="w" class:rosso={!!s}></span>{/if}
    </button>
  {/each}
</div>

<style>
  .giorni { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 0; padding: var(--space-4); }
  .giorni.corto { max-width: 480px; }
  .gg { position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 7px 0 6px; border-radius: var(--radius-md); border: none; background: none; font: inherit;
    color: var(--ink); cursor: pointer; }
  .gg::after { content: ''; position: absolute; inset: -2px; } /* area di tocco da 44 px */
  .gg .n { font-family: var(--font-display); font-size: var(--text-lg); font-weight: 800; line-height: 1; }
  .gg .l { font-size: var(--text-xs); font-weight: 700; color: var(--muted); text-transform: uppercase; }
  .gg .w { position: absolute; top: -3px; right: -3px; width: 10px; height: 10px; border-radius: 50%; background: var(--warn); box-shadow: 0 0 0 2px var(--surface); }
  .gg .w.rosso { background: var(--ferma); }
  .gg[aria-pressed='true'] { background: var(--fill); color: var(--on-fill); }
  .gg[aria-pressed='true'] .l { color: var(--on-fill); }
</style>
