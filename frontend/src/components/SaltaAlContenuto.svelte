<script lang="ts">
  /**
   * «Salta al contenuto»: il primo elemento della pagina per chi usa la tastiera, visibile solo quando prende il fuoco.
   * Porta il fuoco sul contenuto (`<main id="contenuto" tabindex="-1">`) senza toccare l'indirizzo: il router di `App` legge
   * l'indirizzo per sapere la pagina, quindi un `#contenuto` vero la cambierebbe.
   */
  let { bersaglio = 'contenuto' }: { bersaglio?: string } = $props();

  function vai(e: MouseEvent) {
    e.preventDefault();
    document.getElementById(bersaglio)?.focus();
  }
</script>

<a class="salta" href={`#${bersaglio}`} onclick={vai}>Salta al contenuto</a>

<style>
  /* fuori dalla vista finché non ha il fuoco; poi in alto a sinistra sopra tutto */
  .salta:not(:focus) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .salta:focus {
    position: fixed; top: var(--space-8); left: var(--space-8); z-index: 60; display: inline-flex; align-items: center; min-height: 44px; padding: 0 var(--space-16);
    border-radius: var(--radius-md); border: 2px solid var(--cloro); background: var(--surface); color: var(--cloro-ink); font-weight: 700; text-decoration: none; box-shadow: var(--shadow-barra);
  }
</style>
