<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api } from '../../lib/api';
  import { iso } from '../../lib/date';
  import { impila } from '../../lib/impila';
  import type { Salva } from '../../lib/scheda';

  /** Il foglio di un permesso firmato: uscita autonoma o accompagnatore, chi ha firmato, quando e fino a quando vale. */
  let { personaId, salva, chiudi }: { personaId: string; salva: Salva; chiudi: () => void } = $props();
  const oggi = iso(new Date());
  let tipo = $state<'USCITA_AUTONOMA' | 'ACCOMPAGNATORE'>('USCITA_AUTONOMA');
  let firmataDa = $state('');
  let firmataIl = $state(oggi);
  let al = $state('');
</script>

<Foglio titolo="Aggiungi un permesso" {chiudi}>
  <ModuloFoglio primario="Registra il permesso" {chiudi} disabilitato={tipo === 'USCITA_AUTONOMA' && !firmataDa.trim()}
                onsalva={() => salva(() => api.autorizza(personaId, { tipo, firmataDa: firmataDa || null, firmataIl: firmataIl || null, dal: null, al: al || null, note: null }), 'Permesso registrato.')}>
    <div class="field">
      <span class="lbl titolo-c">Tipo di permesso
        <Fumetto tema="il permesso">{tipo === 'USCITA_AUTONOMA'
          ? "Il minorenne può uscire da solo passando il braccialetto sul lato d'uscita (se il controllo dell'uscita è acceso)."
          : 'Può ripassare il braccialetto subito, per far entrare chi accompagna (se il cooldown è acceso).'}</Fumetto></span>
      <div class="seg" style:--n={2} use:impila role="group" aria-label="Tipo di permesso">
        <button type="button" aria-pressed={tipo === 'USCITA_AUTONOMA'} onclick={() => (tipo = 'USCITA_AUTONOMA')}>Uscita autonoma</button>
        <button type="button" aria-pressed={tipo === 'ACCOMPAGNATORE'} onclick={() => (tipo = 'ACCOMPAGNATORE')}>Accompagnatore</button>
      </div>
    </div>
    <div class="field">
      <span class="lbl titolo-c">Firmato da <Fumetto tema="chi firma">{tipo === 'USCITA_AUTONOMA' ? "Un genitore: serve per l'uscita autonoma." : 'Facoltativo.'}</Fumetto></span>
      <input class="inp" bind:value={firmataDa} aria-label="Firmato da" />
    </div>
    <div class="due date">
      <label class="field"><span class="lbl">Firmato il</span><input class="inp" type="date" bind:value={firmataIl} max={oggi} /></label>
      <div class="field">
        <span class="lbl titolo-c">Fino al <Fumetto tema="la fine del permesso">Vuoto: finché non si revoca.</Fumetto></span>
        <input class="inp" type="date" bind:value={al} min={oggi} aria-label="Fino al" />
      </div>
    </div>
  </ModuloFoglio>
</Foglio>

<style>
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
</style>
