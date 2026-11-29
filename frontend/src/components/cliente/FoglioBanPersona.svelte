<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api } from '../../lib/api';
  import { iso } from '../../lib/date';
  import type { Salva } from '../../lib/scheda';

  /**
   * Il foglio del ban o della sorveglianza di una persona: il motivo e, facoltativa, la data di fine. Il ban è rosso (un'azione
   * che toglie); la sorveglianza fa entrare, ma a ogni passaggio avvisa la segreteria.
   */
  let { personaId, tipo, salva, chiudi }: { personaId: string; tipo: 'BAN' | 'SORVEGLIANZA'; salva: Salva; chiudi: () => void } = $props();
  const oggi = iso(new Date());
  let motivo = $state('');
  let al = $state('');
  const ban = $derived(tipo === 'BAN');
</script>

<Foglio titolo={ban ? 'Banna la persona' : 'Metti sotto controllo la persona'} {chiudi}>
  <ModuloFoglio primario={ban ? 'Banna la persona' : 'Metti sotto controllo'} pericolo={ban} {chiudi} disabilitato={!motivo.trim()}
                onsalva={() => salva(() => api.banna({ tipo, personaId, motivo, al: al || null }),
                  ban ? 'Persona bannata: tutti i suoi braccialetti danno rosso.' : 'Sotto controllo: a ogni passaggio la segreteria riceve un avviso.')}>
    <div class="field">
      <span class="lbl titolo-c">Motivo
        {#if !ban}<Fumetto tema="la sorveglianza">Entra normalmente, ma a ogni passaggio la segreteria riceve un avviso.</Fumetto>{/if}</span>
      <input class="inp" bind:value={motivo} aria-label="Motivo" />
    </div>
    <div class="field">
      <span class="lbl titolo-c">Fino al <Fumetto tema="la data di fine">Vuoto: finché non si revoca.</Fumetto></span>
      <input class="inp" type="date" bind:value={al} min={oggi} aria-label="Fino al" />
    </div>
  </ModuloFoglio>
</Foglio>

<style>
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
</style>
