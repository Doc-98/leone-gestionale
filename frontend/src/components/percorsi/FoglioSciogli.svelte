<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { quanti } from '../../lib/plurali';
  import type { Collegamento } from '../../lib/percorsi';

  /** «Sciogli il percorso»: il foglio è la conferma, e dice cosa succede ai corsi. */
  let { titolo, totale, cambi, onsalva, chiudi }: {
    titolo: string;
    totale: number;
    cambi: Collegamento[];
    onsalva: (cambi: Collegamento[]) => Promise<unknown>;
    chiudi: () => void;
  } = $props();
</script>

<Foglio titolo="Sciogli il percorso" {chiudi}>
  <ModuloFoglio primario="Sciogli il percorso" lavoroTesto="Sciolgo…" pericolo {chiudi} onsalva={() => onsalva(cambi)}>
    <p class="nomargin"><b>{titolo}</b></p>
    <p class="nomargin">I {quanti(totale, 'corso', 'corsi')} tornano senza percorso. I corsi restano com'erano, con i loro turni.</p>
  </ModuloFoglio>
</Foglio>
