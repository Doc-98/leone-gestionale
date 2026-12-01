<script lang="ts">
  import Icona from './Icona.svelte';
  import { onMount } from 'svelte';
  import { menuTastiera } from '../lib/fuoco';
  import type { CosaNuovo } from '../lib/pianoVasca';

  /**
   * Il menu di una casella libera del piano vasca (design system, «Casella libera»): due voci, «Nuovo turno…» e «Nuovo
   * evento…», che aprono il modulo già compilato con giorno, orario e corsia della casella. È uguale ovunque ci sia una casella
   * libera (la pianta del giorno, la settimana per corsia, il giorno intero): dentro il foglio non c'è un'altra scelta da ripetere.
   * Si posiziona dal contenitore (`position: relative` del chiamante); `titolo` dice dove («Corsia 2 · 17:00–17:45»). Frecce su e
   * giù tra le voci, Esc e Tab chiudono (`menuTastiera`). Si apre verso il basso; se sotto non c'è posto (il bordo dello schermo o la
   * barra in basso del telefono) si apre verso l'alto.
   */
  let { etichetta, titolo = '', scegli, chiudi }: {
    etichetta: string;
    titolo?: string;
    scegli: (cosa: CosaNuovo) => void;
    chiudi: () => void;
  } = $props();
  let nodo = $state<HTMLDivElement>();
  onMount(() => {
    if (!nodo) return;
    const barra = document.querySelector<HTMLElement>('nav.basso');
    const limite = barra && barra.offsetParent !== null ? barra.getBoundingClientRect().top : window.innerHeight;
    if (nodo.getBoundingClientRect().bottom > limite - 4) {
      nodo.style.top = 'auto';
      nodo.style.bottom = 'calc(100% + var(--space-4))';
    }
  });
</script>

<div class="menu-nuovo" role="menu" bind:this={nodo} aria-label={etichetta} use:menuTastiera={{ chiudi }}>
  {#if titolo}<span class="lbl nowrap">{titolo}</span>{/if}
  <button type="button" role="menuitem" onclick={() => scegli('turno')}><Icona nome="corsi" />Nuovo turno…</button>
  <button type="button" role="menuitem" onclick={() => scegli('evento')}><Icona nome="oggi" />Nuovo evento…</button>
</div>

<style>
  .menu-nuovo { position: absolute; z-index: 6; display: flex; flex-direction: column; min-width: 210px; max-width: calc(100vw - 2 * var(--space-20)); padding: var(--space-6);
    background: var(--surface); border: 1px solid var(--line-strong); border-radius: var(--radius-md); }
  .menu-nuovo .lbl { padding: var(--space-4) var(--space-8); overflow: hidden; text-overflow: ellipsis; }
  .menu-nuovo button { display: flex; align-items: center; gap: var(--space-8); min-height: 44px; padding: 0 var(--space-8); border: none; background: none; border-radius: var(--radius-sm);
    font: inherit; font-size: var(--text-md); color: var(--ink); cursor: pointer; text-align: left; white-space: nowrap; }
  .menu-nuovo button:hover { background: var(--carta); }
  .menu-nuovo button :global(.ic) { width: 18px; height: 18px; color: var(--cloro); }
</style>
