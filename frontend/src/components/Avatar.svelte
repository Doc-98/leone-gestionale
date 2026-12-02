<script lang="ts">
  /**
   * Le iniziali in un cerchio: l'unico avatar dell'app (barra di pagina 24, barra laterale 34, elenchi 30–44).
   * `misura` è il diametro in px; `grande` ingrandisce le iniziali (la barra laterale).
   */
  let { iniziali, misura = 24, grande = false }: { iniziali: string; misura?: number; grande?: boolean } = $props();
</script>

<span class="avatar" class:grande aria-hidden="true" style="--m: {misura}px">{iniziali}</span>

<style>
  .avatar { width: var(--m); height: var(--m); border-radius: 50%; background: var(--cloro-soft); color: var(--cloro-ink); display: inline-flex; align-items: center;
    justify-content: center; font-weight: 700; font-size: var(--text-2xs); flex-shrink: 0; }
  .avatar.grande { font-size: var(--text-sm); }
</style>
