<script lang="ts">
  import type { VoceContanti } from '../../lib/api';
  import { PILLOLA_ANNULLATA_DOPO, PILLOLA_ANNULLATO_DOPO, testoUscita } from '../../lib/cassa';
  import { oraDi } from '../../lib/date';
  import { euroColonna } from '../../lib/numeri';

  /**
   * I contanti di una sessione, una riga per movimento: ora, chi e cosa, importo (le uscite in rosso, con il meno). Un
   * pagamento annullato dopo la chiusura resta tra le entrate con la pillola grigia «annullato dopo la chiusura» (ADR 0031):
   * l'elenco combacia con i totali fotografati. La pillola va sotto il testo, a tutta riga, così non va mai a capo.
   */
  let { voci }: { voci: VoceContanti[] } = $props();
  const nome1 = (n: string | null | undefined) => (n ? n.split(' ')[0] : '');
</script>

<ul class="voci-cassa">
  {#each voci as v (v.id + v.tipo)}
    <li class:fuori={v.aCassaChiusa}>
      <span class="m ora">{oraDi(v.istante)}</span>
      <span class="testo">{v.chi ?? ''} <span class="muted">· {v.tipo === 'USCITA' ? testoUscita(v) : v.descrizione}{v.operatore ? ` · ${nome1(v.operatore)}` : ''}</span></span>
      <span class="m" class:rosso={v.tipo === 'USCITA'}>{v.tipo === 'USCITA' ? '−' : ''}{euroColonna(v.importo)}</span>
      {#if v.annullatoDopo}<span class="pill">{v.tipo === 'USCITA' ? PILLOLA_ANNULLATA_DOPO : PILLOLA_ANNULLATO_DOPO}</span>{/if}
    </li>
  {/each}
</ul>

<style>
  .voci-cassa { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; font-size: var(--text-sm); max-height: 260px; overflow-x: hidden; overflow-y: auto; }
  .voci-cassa li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: var(--space-4) var(--space-8); align-items: center; padding: var(--space-6) 0; border-top: 1px solid var(--line-soft); }
  .voci-cassa li.fuori { background: var(--warn-bg); }
  .ora { color: var(--muted); min-width: 40px; }
  .testo { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .rosso { color: var(--ferma); white-space: nowrap; }
  .pill { grid-column: 1 / -1; justify-self: start; }
</style>
