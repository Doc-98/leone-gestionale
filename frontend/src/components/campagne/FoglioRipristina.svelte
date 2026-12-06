<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, type RichiestaCampagna } from '../../lib/api';
  import { aggiungiGiorni, iso } from '../../lib/date';

  /** «Ripristina…»: una proposta scaduta torna in attesa di risposta, con una nuova scadenza. */
  let { richiesta, giorni, chiudi, fatto }: { richiesta: RichiestaCampagna; giorni: number; chiudi: () => void; fatto: (r: RichiestaCampagna) => void } = $props();

  const oggi = iso(new Date());
  let scadeIl = $state(untrack(() => aggiungiGiorni(oggi, giorni)));
  async function ripristina() {
    fatto(await api.ripristina(richiesta.id, scadeIl));
  }
</script>

<Foglio titolo="Ripristina la proposta" {chiudi}>
  <ModuloFoglio primario="Ripristina" {chiudi} onsalva={ripristina} disabilitato={!scadeIl || scadeIl < oggi}>
    <p class="muted small nomargin">La proposta di {richiesta.nome} {richiesta.cognome} torna in attesa di risposta.</p>
    <label class="field"><span class="lbl">Risponde entro il</span>
      <input class="inp m" type="date" bind:value={scadeIl} min={oggi} aria-label="Nuova scadenza" />
    </label>
  </ModuloFoglio>
</Foglio>

<style>.nomargin { margin: 0; }</style>
