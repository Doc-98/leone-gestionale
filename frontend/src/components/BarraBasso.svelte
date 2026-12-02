<script lang="ts">
  import Icona from './Icona.svelte';
  import Numerino from './Numerino.svelte';
  import type { VoceNav } from '../lib/barraBasso';

  /**
   * La barra in basso di telefono e tablet (design system, «Barra in basso»): le voci scelte, ciascuna con icona e nome,
   * più «Altro» in fondo. Quali voci lo decide `lib/barraBasso.ts`; qui si disegna soltanto.
   * - `badge`: il numerino su una voce (richieste da gestire, avvisi della cassa), con il testo per lo screen reader.
   * - `altroAttivo`: «Altro» è acceso se è aperto o se la pagina corrente sta nel suo menu.
   */
  let { voci, corrente, badge, altroAttivo = false, altroAperto = false, altroBadge = null, onaltro }: {
    voci: VoceNav[];
    corrente: string;
    badge?: (id: string) => { n: number; testo: string; avviso?: boolean } | null;
    altroAttivo?: boolean;
    altroAperto?: boolean;
    altroBadge?: { n: number; testo: string; avviso?: boolean } | null;
    onaltro: () => void;
  } = $props();

  let altro = $state<HTMLButtonElement>();
  /** Rimette il fuoco su «Altro» (alla chiusura dei fogli che si aprono da lì). */
  export function fuocoAltro() {
    altro?.focus({ preventScroll: true });
  }
</script>

<nav class="basso" aria-label="Sezioni" style="--n: {voci.length + 1}">
  {#each voci as v (v.id)}
    {@const b = badge?.(v.id) ?? null}
    <a href={`#/${v.id}`} class:on={corrente === v.id} aria-current={corrente === v.id ? 'page' : undefined} aria-label={b ? `${v.breve}, ${b.testo}` : undefined}>
      <span class="ico"><Icona nome={v.icona} />{#if b}<span class="sopra"><Numerino n={b.n} avviso={b.avviso} /></span>{/if}</span>
      <span class="nome">{v.breve}</span>
    </a>
  {/each}
  <button type="button" bind:this={altro} class:on={altroAperto || altroAttivo} aria-haspopup="dialog" aria-expanded={altroAperto} aria-label={altroBadge ? `Altro, ${altroBadge.testo}` : undefined} onclick={onaltro}>
    <span class="ico"><Icona nome="altro" />{#if altroBadge}<span class="sopra"><Numerino n={altroBadge.n} avviso={altroBadge.avviso} /></span>{/if}</span>
    <span class="nome">Altro</span>
  </button>
</nav>

<style>
  nav.basso {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 20;
    display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    padding-bottom: env(safe-area-inset-bottom, 0px);
    background: var(--surface); border-top: 1px solid var(--line);
  }
  a, button {
    position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-2);
    min-height: 60px; min-width: 0; padding: 0 var(--space-2); border: none; background: none; font: inherit; font-size: var(--text-2xs); font-weight: 600;
    color: var(--muted); text-decoration: none; text-align: center; cursor: pointer;
  }
  a.on, button.on { color: var(--cloro); box-shadow: inset 0 3px 0 var(--cloro); }
  .ico { position: relative; display: inline-flex; }
  .ico :global(.ic) { width: 22px; height: 22px; }
  .nome { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* il numerino sta sull'angolo dell'icona */
  .sopra { position: absolute; top: calc(-1 * var(--space-4)); left: calc(100% - var(--space-8)); display: inline-flex; }
</style>
