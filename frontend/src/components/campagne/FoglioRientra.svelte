<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, type CanaleCampagna, type RichiestaCampagna } from '../../lib/api';

  /**
   * «Rientra tra le richieste nuove…» (ADR 0026, 6a): la famiglia non ha risposto alla riconferma e vuole comunque un posto.
   * Nasce una richiesta nuova (stessa persona, corso e preferenze; arrivata adesso; codice nuovo) e la riconferma si chiude.
   * Qui solo canale (come ha chiesto) e nota; poi si va alla graduatoria con la nuova aperta.
   */
  let { richiesta, chiudi, fatto }: { richiesta: RichiestaCampagna; chiudi: () => void; fatto: (nuova: RichiestaCampagna) => void } = $props();

  let canale = $state<CanaleCampagna>('SPORTELLO');
  let nota = $state('');
  async function rientra() {
    fatto(await api.rientraNuova(richiesta.id, { canale, nota: nota.trim() || null }));
  }
</script>

<Foglio titolo="Rientra tra le richieste nuove" {chiudi}>
  <ModuloFoglio primario="Fai rientrare tra le nuove" {chiudi} onsalva={rientra} disabilitato={nota.length > 300}>
    <p class="muted small nomargin riga-i">{richiesta.nome} {richiesta.cognome} · {richiesta.corso}
      <Fumetto tema="il rientro tra le nuove">La riconferma si chiude e nasce una richiesta nuova: stessa persona, corso e turni preferiti, con un codice nuovo. In graduatoria conta come arrivata adesso.</Fumetto></p>
    <label class="field"><span class="lbl">Come ha chiesto</span>
      <select class="inp" bind:value={canale} aria-label="Canale">
        <option value="SPORTELLO">Sportello</option>
        <option value="TELEFONO">Telefono</option>
        <option value="EMAIL">Email</option>
        <option value="MODULO">Modulo</option>
      </select>
    </label>
    <label class="field"><span class="lbl">Nota <span class="muted small">facoltativa</span></span>
      <textarea class="inp nota" rows="3" maxlength="300" bind:value={nota} aria-label="Nota"></textarea>
      <span class="muted small conta">{nota.length}/300</span>
    </label>
  </ModuloFoglio>
</Foglio>

<style>
  .nomargin { margin: 0; }
  .riga-i { display: flex; align-items: center; gap: var(--space-4); }
  .nota { min-height: 72px; resize: vertical; font: inherit; }
  .conta { text-align: right; white-space: nowrap; }
</style>
