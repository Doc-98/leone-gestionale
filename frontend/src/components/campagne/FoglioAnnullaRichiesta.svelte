<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, type RichiestaCampagna } from '../../lib/api';

  /**
   * «Annulla la richiesta…»: il motivo è facoltativo e libero (il server non ha un elenco di motivi per le richieste di
   * campagna), quindi non si usa `FoglioAnnulla`, che legge i motivi dell'ambito. Il posto tenuto torna libero.
   */
  let { richiesta, chiudi, fatto }: { richiesta: RichiestaCampagna; chiudi: () => void; fatto: (r: RichiestaCampagna) => void } = $props();

  let motivo = $state('');
  async function annulla() {
    fatto(await api.annullaRichiestaCampagna(richiesta.id, motivo.trim() || null));
  }
</script>

<Foglio titolo="Annullare la richiesta di {richiesta.nome} {richiesta.cognome}?" {chiudi} troncaTitolo>
  <ModuloFoglio primario="Annulla la richiesta" pericolo uscita="Torna indietro" {chiudi} onsalva={annulla}>
    <p class="muted small nomargin">Il posto che la proposta teneva torna libero.</p>
    <label class="field"><span class="lbl">Motivo <span class="muted small">facoltativo</span></span>
      <textarea class="inp" rows="3" maxlength="300" bind:value={motivo} aria-label="Motivo dell'annullamento"></textarea>
    </label>
  </ModuloFoglio>
</Foglio>

<style>.nomargin { margin: 0; }</style>
