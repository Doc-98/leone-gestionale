<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Foglio from './Foglio.svelte';
  import Icona from './Icona.svelte';
  import Numerino from './Numerino.svelte';
  import type { VoceNav } from '../lib/barraBasso';
  import { menuTastiera } from '../lib/fuoco';

  /**
   * Il menu «Altro» di telefono e tablet: un foglio dal basso (come il «⋯») con le voci che non stanno nella barra, poi
   * «Personalizza la barra» ed «Esci». Esc, il tocco fuori e «Chiudi» lo chiudono; il fuoco va alla prima voce, su e giù lo
   * spostano; alla chiusura il fuoco torna al pulsante «Altro» (lo fa `App`, che sa quale è).
   * - `badge`: il numerino su una voce (richieste da gestire, avvisi della cassa).
   */
  let { voci, corrente, badge, chiudi, personalizza, cambiaOperatore, esci }: {
    voci: VoceNav[];
    corrente: string;
    badge?: (id: string) => { n: number; testo: string; avviso?: boolean } | null;
    chiudi: () => void;
    personalizza: () => void;
    cambiaOperatore?: () => void;
    esci: () => void;
  } = $props();

  let menu = $state<HTMLElement>();
  // il foglio prende il fuoco quando si apre: la prima voce lo riprende subito dopo
  onMount(() => {
    tick().then(() => menu?.querySelector<HTMLElement>('[role="menuitem"]')?.focus());
  });
</script>

<Foglio titolo="Altro" {chiudi} dalBasso>
  <div class="voci" role="menu" aria-label="Altro" bind:this={menu} use:menuTastiera={{ chiudi }}>
    {#each voci as v (v.id)}
      {@const b = badge?.(v.id) ?? null}
      <a role="menuitem" href={`#/${v.id}`} class:on={corrente === v.id} aria-current={corrente === v.id ? 'page' : undefined} aria-label={b ? `${v.nome}, ${b.testo}` : undefined} onclick={chiudi}>
        <Icona nome={v.icona} /><span class="grow nome">{v.nome}</span>
        {#if b}<Numerino n={b.n} avviso={b.avviso} />{/if}
      </a>
    {/each}
    <div class="sep" role="separator"></div>
    <button type="button" role="menuitem" onclick={personalizza}><Icona nome="matita" /><span class="grow nome">Personalizza la barra</span></button>
    {#if cambiaOperatore}
      <button type="button" role="menuitem" onclick={cambiaOperatore}><Icona nome="scambio" /><span class="grow nome">Cambia operatore</span></button>
    {/if}
    <button type="button" role="menuitem" onclick={esci}><Icona nome="esci" /><span class="grow nome">Esci</span></button>
  </div>
</Foglio>

<style>
  .voci { display: flex; flex-direction: column; }
  .voci a, .voci button {
    display: flex; align-items: center; gap: var(--space-12); min-height: 48px; padding: 0 var(--space-10); border: none; border-radius: var(--radius-sm);
    background: none; color: var(--ink); font: inherit; font-size: var(--text-base); font-weight: 500; text-align: left; text-decoration: none; cursor: pointer;
  }
  .voci a:hover, .voci button:hover { background: var(--surface-sunken); }
  .voci :global(.ic) { width: 20px; height: 20px; color: var(--muted); flex-shrink: 0; }
  .voci a.on { background: var(--cloro-soft); color: var(--cloro-ink); }
  .voci a.on :global(.ic) { color: var(--cloro); }
  .nome { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sep { height: 1px; background: var(--line-soft); margin: var(--space-4) var(--space-6); }
</style>
