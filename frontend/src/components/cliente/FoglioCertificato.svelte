<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api } from '../../lib/api';
  import { iso } from '../../lib/date';
  import { impila } from '../../lib/impila';
  import type { Salva } from '../../lib/scheda';

  /** Il foglio di un certificato medico: il tipo, quando è stato rilasciato e quando scade (il provvisorio vale poco e ha chi l'ha firmato). */
  let { personaId, salva, chiudi }: { personaId: string; salva: Salva; chiudi: () => void } = $props();
  const oggi = iso(new Date());
  const tra = (giorni: number) => iso(new Date(Date.now() + giorni * 86400000));
  let tipo = $state<'NON_AGONISTICO' | 'AGONISTICO' | 'PROVVISORIO'>('NON_AGONISTICO');
  let rilasciatoIl = $state(oggi);
  let scadenza = $state('');
  let firmatoDa = $state('');
</script>

<Foglio titolo="Aggiungi un certificato" {chiudi}>
  <ModuloFoglio primario="Registra il certificato" {chiudi} disabilitato={!scadenza}
                onsalva={() => salva(() => api.nuovoCertificato(personaId, { tipo, rilasciatoIl: rilasciatoIl || null, scadenza, firmatoDa: tipo === 'PROVVISORIO' ? firmatoDa : null }), 'Certificato registrato.')}>
    <div class="field">
      <span class="lbl">Tipo</span>
      <div class="seg" style:--n={3} use:impila role="group" aria-label="Tipo">
        <button type="button" aria-pressed={tipo === 'NON_AGONISTICO'} onclick={() => (tipo = 'NON_AGONISTICO')}>Non agonistico</button>
        <button type="button" aria-pressed={tipo === 'AGONISTICO'} onclick={() => (tipo = 'AGONISTICO')}>Agonistico</button>
        <button type="button" aria-pressed={tipo === 'PROVVISORIO'} onclick={() => { tipo = 'PROVVISORIO'; scadenza = tra(14); }}>Provvisorio</button>
      </div>
    </div>
    {#if tipo === 'PROVVISORIO'}
      <div class="field">
        <span class="lbl titolo-c">Firmato da
          <Fumetto tema="il certificato provvisorio">È la dichiarazione firmata dall'interessato o da un genitore, in attesa del certificato: al tornello vale pochi giorni (vedi le regole) e passa con un avviso.</Fumetto></span>
        <input class="inp" bind:value={firmatoDa} aria-label="Firmato da" />
      </div>
    {/if}
    <div class="due date">
      <label class="field"><span class="lbl">Rilasciato il</span><input class="inp" type="date" bind:value={rilasciatoIl} max={oggi} /></label>
      <label class="field"><span class="lbl">Scade il</span><input class="inp" type="date" bind:value={scadenza} /></label>
    </div>
  </ModuloFoglio>
</Foglio>

<style>
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
</style>
