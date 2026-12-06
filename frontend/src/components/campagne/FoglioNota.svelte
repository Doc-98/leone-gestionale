<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import RigaSwitch from '../RigaSwitch.svelte';
  import { api, type CanaleCampagna, type RichiestaCampagna } from '../../lib/api';
  import { iso } from '../../lib/date';

  /** «Aggiungi una nota…»: una riga nello storico della richiesta (una telefonata, una parola allo sportello). */
  let { richiesta, chiudi, fatto }: { richiesta: RichiestaCampagna; chiudi: () => void; fatto: () => void } = $props();

  const oggi = iso(new Date());
  let nota = $state('');
  let canale = $state<CanaleCampagna | ''>('');
  let giorno = $state(oggi);
  let perConto = $state(true);

  async function salva() {
    await api.notaRichiesta(richiesta.id, { nota: nota.trim(), canale: canale || null, giorno: canale ? giorno : null, perContoDellaFamiglia: canale ? perConto : null });
    fatto();
  }
</script>

<Foglio titolo="Aggiungi una nota" {chiudi}>
  <ModuloFoglio primario="Aggiungi la nota" {chiudi} onsalva={salva} disabilitato={!nota.trim() || (!!canale && (!giorno || giorno > oggi))}>
    <label class="field"><span class="lbl">Nota</span>
      <textarea class="inp" rows="4" maxlength="300" bind:value={nota} aria-label="Nota"></textarea>
      <span class="muted small">{nota.length}/300</span>
    </label>
    <div class="due">
      <label class="field"><span class="lbl">Come <span class="muted small">facoltativo</span></span>
        <select class="inp" bind:value={canale} aria-label="Canale">
          <option value="">Non indicato</option>
          <option value="TELEFONO">Telefono</option>
          <option value="SPORTELLO">Sportello</option>
          <option value="EMAIL">Email</option>
        </select>
      </label>
      {#if canale}
        <label class="field"><span class="lbl">Il</span><input class="inp m" type="date" bind:value={giorno} max={oggi} aria-label="Giorno" /></label>
      {/if}
    </div>
    {#if canale}
      <RigaSwitch etichetta="Per conto della famiglia" bind:acceso={perConto}>
        {#snippet spiega()}Acceso, lo storico dice che la famiglia ha comunicato questo a voce o allo sportello e la segreteria lo ha registrato per lei.{/snippet}
      </RigaSwitch>
    {/if}
  </ModuloFoglio>
</Foglio>
