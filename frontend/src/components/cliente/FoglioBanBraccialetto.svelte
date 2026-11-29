<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, type Braccialetto } from '../../lib/api';
  import type { Salva } from '../../lib/scheda';

  /** Il foglio del ban di un braccialetto: il motivo, e il pulsante rosso. Il braccialetto bannato dà rosso al tornello. */
  let { braccialetto, salva, chiudi }: { braccialetto: Braccialetto; salva: Salva; chiudi: () => void } = $props();
  let motivo = $state('');
</script>

<Foglio titolo={`Banna il braccialetto ${braccialetto.codice}`} {chiudi} troncaTitolo>
  <ModuloFoglio primario="Banna il braccialetto" pericolo {chiudi} disabilitato={!motivo.trim()}
                onsalva={() => salva(() => api.banna({ braccialettoId: braccialetto.id, motivo, al: null }), `Braccialetto ${braccialetto.codice} bannato.`)}>
    <label class="field"><span class="lbl">Motivo</span><input class="inp" bind:value={motivo} /></label>
  </ModuloFoglio>
</Foglio>
