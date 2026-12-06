<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, type Campagna, type RichiestaCampagna } from '../../lib/api';

  /** «Cambia il corso…»: una riconferma ancora da proporre passa a un altro corso della campagna. */
  let { campagna, richiesta, chiudi, fatto }: { campagna: Campagna; richiesta: RichiestaCampagna; chiudi: () => void; fatto: (r: RichiestaCampagna) => void } = $props();

  let corsoId = $state(untrack(() => richiesta.corsoId));
  async function cambia() {
    fatto(await api.cambiaCorso(richiesta.id, corsoId));
  }
</script>

<Foglio titolo="Cambia il corso" {chiudi}>
  <ModuloFoglio primario="Cambia il corso" {chiudi} onsalva={cambia} disabilitato={corsoId === richiesta.corsoId}>
    <p class="muted small nomargin">{richiesta.nome} {richiesta.cognome} oggi è proposta in {richiesta.corso}.</p>
    <label class="field"><span class="lbl">Corso della campagna</span>
      <select class="inp" bind:value={corsoId} aria-label="Corso della campagna">
        {#each campagna.corsi as c (c.corsoId)}<option value={c.corsoId}>{c.nome}</option>{/each}
      </select>
    </label>
  </ModuloFoglio>
</Foglio>

<style>.nomargin { margin: 0; }</style>
