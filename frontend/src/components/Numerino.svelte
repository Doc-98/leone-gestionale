<script lang="ts">
  /**
   * Il numerino su una voce (richieste da gestire, avvisi della cassa): barra in basso, «Altro», barra laterale.
   * È solo da vedere (`aria-hidden`): il testo per lo screen reader lo porta la voce che lo contiene
   * («Da gestire, 3 richieste da gestire»). `avviso` lo colora come un avviso; `testo` sostituisce la cifra («99+»).
   */
  let { n, avviso = false, testo }: { n: number; avviso?: boolean; testo?: string } = $props();
</script>

<span class="numerino" class:avviso aria-hidden="true">{testo ?? n}</span>

<style>
  .numerino { flex-shrink: 0; min-width: 18px; height: 18px; box-sizing: border-box; border-radius: var(--radius-pill); background: var(--cloro); color: var(--on-cloro);
    font-size: var(--text-2xs); font-weight: 600; display: inline-flex; align-items: center; justify-content: center; padding: 0 var(--space-4); }
  .numerino.avviso { background: var(--warn-bg); color: var(--warn); }
</style>
