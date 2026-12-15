<script lang="ts">
  import Azione from './Azione.svelte';
  import { onMount, setContext, type Snippet } from 'svelte';
  import { giraTab } from '../lib/fuoco';
  import { CHIAVE_FOGLIO, statoFoglioIniziale, type StatoFoglio } from '../lib/foglio';

  /**
   * Il foglio dei moduli: dal basso sul telefono, pannello a destra sul computer.
   * - `dalBasso`: il foglio sale dal basso, al centro, anche sul computer invece di aprirsi come pannello a destra
   *   (per i fogli corti, come quello del menu «⋯» sul telefono e sul tablet).
   * - `troncaTitolo`: il titolo sta su due righe al massimo e, se è più lungo, finisce nei puntini (il nome intero resta nell'etichetta e nel `title`).
   * - Fuoco: all'apertura passa al foglio (che si annuncia con il suo titolo, senza far comparire la tastiera del telefono) e non al
   *   primo campo; finché è aperto Tab e Maiusc+Tab girano dentro il foglio (`giraTab`: menu e fumetti in `<body>` restano liberi);
   *   alla chiusura torna a chi l'aveva, se c'è ancora; se non c'è più, al titolo della card da cui si era aperto.
   * - `bloccato`: mentre salva Esc, velo e «Chiudi» non fanno niente (altrimenti un errore dopo la chiusura andrebbe perso).
   * - `dopoTitolo`: un pezzo accanto al titolo (la pillola «spento» di un elemento spento).
   */
  let { titolo, chiudi, children, dalBasso = false, dopoTitolo, troncaTitolo = false, bloccato = false }: {
    bloccato?: boolean; titolo: string; chiudi: () => void; children: Snippet; dalBasso?: boolean; dopoTitolo?: Snippet; troncaTitolo?: boolean;
  } = $props();

  // un `ModuloFoglio` dentro il foglio dice qui che sta salvando
  const stato = $state<StatoFoglio>(statoFoglioIniziale());
  setContext(CHIAVE_FOGLIO, stato);
  const fermo = $derived(bloccato || stato.occupato);

  let foglio = $state<HTMLDivElement>();
  onMount(() => {
    const apriva = document.activeElement;
    // la card da cui si era aperto: se chi aveva il fuoco sparisce (una riga «Aggiungi…» che non serve più, un'icona che
    // non c'è più) il fuoco va al titolo della card, non a `body`
    const card = apriva instanceof HTMLElement ? apriva.closest('section') : null;
    foglio?.focus({ preventScroll: true });
    return () => {
      if (apriva instanceof HTMLElement && apriva !== document.body && document.contains(apriva)) {
        apriva.focus({ preventScroll: true });
        return;
      }
      const titolo = card && document.contains(card) ? card.querySelector<HTMLElement>('h2, h3') : null;
      if (titolo) {
        if (!titolo.hasAttribute('tabindex')) titolo.setAttribute('tabindex', '-1');
        titolo.focus({ preventScroll: true });
      }
    };
  });

  const chiudiSeLibero = () => { if (!fermo) chiudi(); };
  function tasto(e: KeyboardEvent) {
    if (e.key === 'Escape' && !e.defaultPrevented) chiudiSeLibero();
    // il fuoco si è perso sul body (un elemento è sparito): se questo è il foglio più in alto, Tab rientra dentro
    if (e.key === 'Tab' && foglio && (e.target === document.body || e.target === document.documentElement)) {
      const aperti = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (aperti[aperti.length - 1] === foglio) giraTab(foglio, e);
    }
  }
</script>

<svelte:window onkeydown={tasto} />

<div class="velo" class:dal-basso={dalBasso} role="presentation" onclick={chiudiSeLibero}></div>
<div class="foglio" class:dal-basso={dalBasso} role="dialog" aria-modal="true" aria-label={titolo} tabindex="-1" bind:this={foglio} onkeydown={(e) => foglio && giraTab(foglio, e)}>
  <header>
    <div class="tit"><h2 class:tronca={troncaTitolo} title={troncaTitolo ? titolo : undefined}>{titolo}</h2>{#if dopoTitolo}{@render dopoTitolo()}{/if}</div>
    <Azione cornice icona="chiudi" etichetta="Chiudi" onclick={chiudiSeLibero} />
  </header>
  <div class="corpo">{@render children()}</div>
</div>

<style>
  .velo { position: fixed; inset: 0; background: var(--velo-bg); backdrop-filter: blur(3px); z-index: 40; animation: velo-entra var(--dur-fast) var(--ease-corsia); }
  .foglio {
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 41; max-height: 88vh; overflow-y: auto;
    max-width: 640px; margin: 0 auto; background: var(--carta); border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    box-shadow: var(--shadow-float);
    padding: var(--space-16) var(--space-16) calc(env(safe-area-inset-bottom, 0px) + var(--space-20));
    animation: foglio-su var(--dur-mid) var(--ease-corsia);
  }
  .foglio:focus { outline: none; }
  /* Sul PC: pannello laterale a destra, la pagina resta visibile accanto */
  @media (min-width: 1024px) {
    .velo:not(.dal-basso) { background: var(--velo-bg-pc); }
    .foglio:not(.dal-basso) {
      left: auto; top: 0; width: 440px; max-width: none; max-height: none; margin: 0;
      border-radius: 0; border-left: 1px solid var(--line); padding: var(--space-20) var(--space-20) var(--space-20);
      box-shadow: var(--shadow-drawer);
      animation: foglio-dx var(--dur-mid) var(--ease-corsia);
    }
  }
  @keyframes velo-entra { from { opacity: 0; } to { opacity: 1; } }
  @keyframes foglio-su { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes foglio-dx { from { opacity: 0; transform: translateX(32px); } to { opacity: 1; transform: translateX(0); } }
  @media (prefers-reduced-motion: reduce) {
    .velo, .foglio, .foglio:not(.dal-basso) { animation: none; }
  }
  header { display: flex; justify-content: space-between; align-items: center; gap: var(--space-12); margin-bottom: var(--space-12); }
  .tit { display: flex; align-items: center; gap: var(--space-8); min-width: 0; }
  h2 { margin: 0; font-size: var(--text-xl); }
  /* il titolo lungo va su due righe al massimo, poi «…»: l'oggetto (il nome dell'abbonamento, del braccialetto) non deve sparire */
  h2.tronca { min-width: 0; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow-wrap: anywhere; }
  .corpo { display: flex; flex-direction: column; gap: var(--space-14); }
</style>
