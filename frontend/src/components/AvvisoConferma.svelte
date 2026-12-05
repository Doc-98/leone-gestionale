<script lang="ts">
  import { annunciando } from '../lib/annuncia';
  import Icona from './Icona.svelte';
  import { righeBlocco } from '../lib/blocco';

  /**
   * La barra che chiede conferma quando due turni della stessa persona si accavallano (design system, «Gestione turni»):
   * il programma avvisa, chi coordina decide. Una sola scritta per tutta l'app: pannello del turno, per persona, pianta, richieste e foglio del movimento di cassa (versamento o spesa oltre gli attesi).
   * - «Lascia stare» è un'eccezione voluta alla regola delle uscite: qui non chiude un modulo, rinuncia a una proposta;
   * - il pulsante pieno è ambra, con il verbo dell'azione che si sta facendo («Assegna comunque», «Proponi comunque», «Registra comunque»).
   */
  let { testo, conferma, onconferma, onlascia, lavoro = false }: {
    testo: string;
    /** Il verbo dell'azione che si ripete forzando */
    conferma: 'Assegna comunque' | 'Proponi comunque' | 'Registra comunque';
    onconferma: () => unknown;
    onlascia: () => unknown;
    /** La richiesta è in corso: i due pulsanti sono spenti */
    lavoro?: boolean;
  } = $props();
</script>

<div class="avviso-conferma" data-testid="messaggio" use:annunciando={{ testo, tipo: 'err' }}>
  <span class="testo"><Icona nome="avviso" /><span class="righe">{#each righeBlocco(testo) as r, k (k)}<span class="riga-b">{#if r.attacco}<b>{r.attacco}</b>{' '}{/if}{r.resto}</span>{/each}</span></span>
  <span class="azioni">
    <button type="button" class="btn btn-secondary btn-sm" disabled={lavoro} onclick={onlascia}>Lascia stare</button>
    <button type="button" class="btn btn-sm pieno-warn" disabled={lavoro} onclick={onconferma}>{conferma}</button>
  </span>
</div>

<style>
  .avviso-conferma { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-8) var(--space-12); padding: var(--space-8) var(--space-8) var(--space-8) var(--space-14);
    border-radius: var(--radius-md); background: var(--warn-bg); color: var(--warn); font-size: var(--text-sm); font-weight: 600; }
  .testo { display: inline-flex; align-items: flex-start; gap: var(--space-8); flex: 1 1 240px; min-width: 0; }
  .testo :global(.ic) { width: 18px; height: 18px; flex-shrink: 0; }
  .righe { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; }
  .righe b { font-weight: 700; color: inherit; }
  .azioni { display: inline-flex; gap: var(--space-8); margin-left: auto; }
  .pieno-warn { background: var(--warn); border: 1px solid var(--warn); color: var(--on-warn); }
  .pieno-warn:active:not(:disabled) { filter: brightness(0.92); }
</style>
