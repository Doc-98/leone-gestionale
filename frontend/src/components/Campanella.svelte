<script lang="ts">
  import { tick } from 'svelte';
  import Icona from './Icona.svelte';
  import Numerino from './Numerino.svelte';
  import TendinaAvvisi from './TendinaAvvisi.svelte';
  import { avvisiStato } from '../lib/avvisi.svelte';
  import { cifraCampanella, etichettaCampanella } from '../lib/avvisi';
  import { portaleEffimero } from '../lib/portale';
  import { schermo } from '../lib/schermo.svelte';

  /**
   * La campanella degli avvisi dello staff (ADR 0039, variante A). Sul computer sta accanto al marchio e apre la tendina
   * (Esc, il tocco fuori e un secondo tocco la chiudono; il fuoco torna alla campanella); sotto i 1024 px sta nella prima
   * riga di `BarraPagina` e porta alla vista `#/avvisi`. Il numerino dice quanti avvisi sono da leggere, in tono avviso se ce
   * n'è di urgenti.
   */
  const r = $derived(avvisiStato.riepilogo);
  const cifra = $derived(r ? cifraCampanella(r.daLeggere) : null);
  const etichetta = $derived(r ? etichettaCampanella(r.daLeggere, r.urgentiDaLeggere) : 'Avvisi');
  const urgenti = $derived((r?.urgentiDaLeggere ?? 0) > 0);

  const MARGINE = 16;
  const LARGHEZZA = 400;
  let aperta = $state(false);
  let bottone = $state<HTMLButtonElement>();
  let pannello = $state<HTMLElement>();
  let pos = $state({ x: MARGINE, y: MARGINE, h: 400, w: LARGHEZZA });

  function posiziona() {
    if (!bottone) return;
    const a = bottone.getBoundingClientRect();
    const d = document.documentElement;
    const vw = d.clientWidth || window.innerWidth;
    const vh = d.clientHeight || window.innerHeight;
    const w = Math.min(LARGHEZZA, vw - 2 * MARGINE);
    const x = Math.max(MARGINE, Math.min(a.x, vw - MARGINE - w));
    const y = a.y + a.height + 8;
    pos = { x, y, w, h: Math.max(160, vh - y - MARGINE) };
  }
  function chiudi(ritorna: boolean) {
    if (!aperta) return;
    aperta = false;
    if (ritorna) bottone?.focus();
  }

  /** Il fuoco esce dal pannello (Tab dall'ultima riga): la tendina si chiude, senza riprendere il fuoco. */
  function fuocoFuori(e: FocusEvent) {
    const verso = e.relatedTarget as Node | null;
    if (verso && !pannello?.contains(verso) && verso !== bottone) chiudi(false);
  }

  $effect(() => {
    if (!aperta) return;
    posiziona();
    tick().then(() => pannello?.focus({ preventScroll: true }));
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      chiudi(true);
    };
    const fuori = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && (bottone?.contains(t) || pannello?.contains(t))) return;
      chiudi(false);
    };
    const via = () => chiudi(false);
    window.addEventListener('keydown', esc, true);
    window.addEventListener('pointerdown', fuori, true);
    window.addEventListener('resize', posiziona);
    window.addEventListener('hashchange', via);
    return () => {
      window.removeEventListener('keydown', esc, true);
      window.removeEventListener('pointerdown', fuori, true);
      window.removeEventListener('resize', posiziona);
      window.removeEventListener('hashchange', via);
    };
  });
  // passando a un telefono con la tendina aperta, si chiude
  $effect(() => {
    if (!schermo.larga) aperta = false;
  });
</script>

{#snippet segno()}
  <Icona nome="campana" />
  {#if cifra}<span class="sopra"><Numerino n={r?.daLeggere ?? 0} testo={cifra} avviso={urgenti} /></span>{/if}
{/snippet}

{#if schermo.larga}
  <button bind:this={bottone} type="button" class="azione campana" aria-label={etichetta} title="Avvisi" aria-haspopup="dialog" aria-expanded={aperta}
    aria-controls={aperta ? 'tendina-avvisi' : undefined} onclick={() => (aperta ? chiudi(true) : (aperta = true))}>{@render segno()}</button>
  {#if aperta}
    <div bind:this={pannello} id="tendina-avvisi" class="tend" role="dialog" aria-modal="false" aria-label="Avvisi" tabindex="-1" use:portaleEffimero
      onfocusout={fuocoFuori}
      style:left="{pos.x}px" style:top="{pos.y}px" style:width="{pos.w}px" style:max-height="{pos.h}px">
      <div class="th-n">
        <h2 class="grow">Avvisi</h2>
        <button type="button" class="btn btn-sm btn-quieto" disabled={!r || r.daLeggere <= 0} onclick={() => avvisiStato.segnaTutti()}><Icona nome="letti" />Segna tutti come letti</button>
      </div>
      <div class="corpo"><TendinaAvvisi chiudi={() => chiudi(false)} /></div>
    </div>
  {/if}
{:else}
  <a class="azione campana" href="#/avvisi" aria-label={etichetta} title="Avvisi" aria-current={avvisiStato.vistaAperta ? 'page' : undefined} class:aperta={avvisiStato.vistaAperta}>{@render segno()}</a>
{/if}

<style>
  .campana { text-decoration: none; color: var(--muted); }
  /* su touch e sotto i 1024 px il pulsante è da 44 px a vista, come gli altri controlli della barra */
  @media (max-width: 1023px), (pointer: coarse) { .campana { width: 44px; height: 44px; } }
  .campana:hover { color: var(--ink); }
  .campana[aria-expanded='true'], .campana.aperta { background: var(--cloro-soft); color: var(--cloro-ink); }
  .campana[aria-expanded='true'] :global(.ic), .campana.aperta :global(.ic) { color: var(--cloro); }
  /* il numerino sta sull'angolo, con un filo del colore della superficie che lo stacca dalla campanella */
  .sopra { position: absolute; top: 0; right: -2px; display: inline-flex; border-radius: var(--radius-pill); box-shadow: 0 0 0 2px var(--surface); }
  .tend { position: fixed; z-index: 50; box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; background: var(--surface); border: 1px solid var(--line);
    border-radius: var(--radius); box-shadow: 0 6px 20px rgba(16, 33, 43, 0.14); outline: none; }
  .th-n { display: flex; align-items: center; gap: var(--space-8); padding: var(--space-12) var(--space-8) var(--space-10) var(--space-16); border-bottom: 1px solid var(--line); background: var(--surface-sunken); flex-shrink: 0; }
  .th-n h2 { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: var(--text-xl); white-space: nowrap; }
  .th-n .btn { white-space: nowrap; }
  .corpo { overflow-y: auto; min-height: 0; }
</style>
