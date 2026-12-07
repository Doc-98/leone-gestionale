<script lang="ts">
  import Fumetto from '../Fumetto.svelte';
  import { turnoBreve } from '../../lib/campagne';
  import { etichettaTessera, testoLiberi, testoPreferenze, toccaTurno, turnoPieno } from '../../lib/graduatoria';
  import type { PostoCampagna } from '../../lib/api';

  /**
   * I turni preferiti di una richiesta nuova come tessere da toccare in ordine (mockup 3B): ogni tessera dice giorno e ora,
   * «1 libero» o «pieno», e il numero d'ordine (1ª, 2ª…) quando è scelta; ritoccare toglie. Sotto, la riga di sintesi
   * «1 lun 17:45 · 2 gio 17:45» e «Qualsiasi turno», che svuota la scelta e spegne le tessere. Un turno pieno si può
   * scegliere lo stesso (la famiglia lo preferisce e aspetta): ha il bordo tratteggiato.
   */
  let { turni, scelti = $bindable([]), qualsiasi = $bindable(false), caricamento = false }: {
    turni: PostoCampagna[]; scelti: string[]; qualsiasi: boolean; caricamento?: boolean;
  } = $props();

  const dei = $derived(scelti.map((id) => turni.find((t) => t.lezioneId === id)).filter((t): t is PostoCampagna => !!t));
  const tocca = (id: string) => (scelti = toccaTurno(scelti, id));
  function alternaQualsiasi() {
    qualsiasi = !qualsiasi;
    if (qualsiasi) scelti = [];
  }
</script>

<div class="field">
  <span class="lbl titolo">Turni preferiti · tocca in ordine
    <Fumetto tema="come scegliere i turni">Tocca i turni nell'ordine in cui la famiglia li preferisce: il primo è la 1ª scelta. Tocca ancora un turno per toglierlo. Un turno pieno si può scegliere: la richiesta aspetta che si liberi un posto.</Fumetto></span>
  {#if caricamento}<span class="muted small">Carico i turni…</span>
  {:else if !turni.length}<span class="muted small">Nessun turno del corso è valido nel periodo.</span>{/if}
  <div class="tessere" role="group" aria-label="Turni del corso">
    {#each turni as t (t.lezioneId)}
      {@const ordine = scelti.indexOf(t.lezioneId) + 1 || null}
      <button type="button" class="tessera" class:scelto={!!ordine} class:senza-segno={!!ordine} class:pieno={turnoPieno(t)} aria-pressed={!!ordine} disabled={qualsiasi}
        aria-label={etichettaTessera(t, ordine)} onclick={() => tocca(t.lezioneId)}>
        <span class="m ora">{turnoBreve(t)}</span>
        <span class="sotto-t"><span class="small posti" aria-hidden="true">{testoLiberi(t)}</span>{#if ordine}<span class="numero" aria-hidden="true">{ordine}</span>{/if}</span>
      </button>
    {/each}
  </div>
  <div class="sintesi">
    <span class="small sint">{testoPreferenze(dei, qualsiasi)}</span>
    <button type="button" class="btn btn-sm btn-secondary" aria-pressed={qualsiasi} onclick={alternaQualsiasi}>Qualsiasi turno</button>
  </div>
</div>

<style>
  .titolo { display: flex; align-items: center; gap: var(--space-4); white-space: nowrap; }
  .tessere { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: var(--space-6); }
  .tessera { position: relative; min-height: 64px; padding: var(--space-8) var(--space-10); border-radius: var(--radius-md); border: 1px solid var(--line-strong); background: var(--surface);
    color: var(--ink); font: inherit; text-align: left; display: flex; flex-direction: column; justify-content: center; cursor: pointer; min-width: 0; }
  .tessera:disabled { opacity: 0.5; cursor: default; }
  .tessera .ora { font-size: var(--text-md); white-space: nowrap; overflow: hidden; }
  .tessera .posti { color: var(--muted); white-space: nowrap; }
  .tessera.pieno { background: var(--surface-sunken); border-style: dashed; }
  .tessera.scelto { border-width: 2px; padding: calc(var(--space-8) - 1px) calc(var(--space-10) - 1px); }
  .tessera.scelto .posti { color: inherit; }
  .sotto-t { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); min-height: 22px; }
  .numero { flex: none; width: 22px; height: 22px; border-radius: 50%; background: var(--cloro); color: var(--on-cloro);
    display: grid; place-items: center; font-size: var(--text-xs); font-weight: 700; }
  .sintesi { display: flex; align-items: center; gap: var(--space-8); }
  .sint { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
</style>
