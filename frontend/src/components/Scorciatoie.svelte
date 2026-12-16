<script lang="ts">
  import Foglio from './Foglio.svelte';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Mappa delle scorciatoie da tastiera (Ondata 3), apribile da ovunque con `?` o dalla Command Palette.
   */
  let { chiudi }: { chiudi: () => void } = $props();

  interface RigaScorciatoia {
    tasti: string[];
    descrizione: string;
  }

  const voci = $derived.by<RigaScorciatoia[]>(() => {
    const lista: RigaScorciatoia[] = [
      { tasti: ['Ctrl', 'K'], descrizione: 'Apri la ricerca rapida (clienti, azioni, sezioni, impostazioni)' },
    ];
    if (schermo.larga) {
      lista.push(
        { tasti: ['['], descrizione: 'Comprimi o espandi la barra laterale' },
        { tasti: ['Alt', '1–9'], descrizione: 'Passa subito a una sezione della barra laterale' },
      );
    }
    if (sessione.puo('CLIENTI', 'BRACCIALETTI')) {
      lista.push({ tasti: ['/'], descrizione: 'Porta il cursore nella ricerca clienti (nella pagina Clienti)' });
    }
    lista.push(
      { tasti: ['?'], descrizione: 'Mostra questo elenco di scorciatoie' },
      { tasti: ['Esc'], descrizione: 'Chiude fogli, menu e ricerca rapida' },
    );
    return lista;
  });
</script>

<Foglio titolo="Scorciatoie da tastiera" {chiudi} dalBasso>
  <ul class="scorc-lista">
    {#each voci as v (v.descrizione)}
      <li class="scorc-riga">
        <span class="scorc-desc">{v.descrizione}</span>
        <span class="scorc-tasti">
          {#each v.tasti as t, i (t)}
            {#if i > 0}<span class="muted">+</span>{/if}
            <kbd>{t}</kbd>
          {/each}
        </span>
      </li>
    {/each}
  </ul>
  <p class="muted small nomargin">Le scorciatoie a tasto singolo non intervengono mentre stai scrivendo in un campo di testo.</p>
</Foglio>

<style>
  .scorc-lista { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .scorc-riga {
    display: flex; align-items: center; justify-content: space-between; gap: var(--space-12);
    padding: var(--space-10) 0; border-top: 1px solid var(--line-soft);
  }
  .scorc-riga:first-child { border-top: none; }
  .scorc-desc { font-size: var(--text-md); color: var(--ink); }
  .scorc-tasti { display: inline-flex; align-items: center; gap: var(--space-4); flex-shrink: 0; }
  kbd {
    display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 var(--space-8);
    border-radius: var(--radius-xs); border: 1px solid var(--line-strong); border-bottom-width: 2px;
    background: var(--surface); font-family: var(--font-mono); font-size: var(--text-xs); color: var(--ink);
  }
</style>
