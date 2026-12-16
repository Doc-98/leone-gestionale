<script lang="ts">
  import { onMount } from 'svelte';
  import Azione from '../components/Azione.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import TendinaAvvisi from '../components/TendinaAvvisi.svelte';
  import { avvisiStato } from '../lib/avvisi.svelte';

  /**
   * La vista `#/avvisi` (telefono e tablet): lo stesso contenuto della tendina della campanella, a tutto schermo.
   * Non è un archivio: mostra gli ultimi avvisi, come la tendina. «Torna indietro» riporta alla pagina di prima.
   */
  onMount(() => {
    avvisiStato.vistaAperta = true;
    return () => (avvisiStato.vistaAperta = false);
  });
  const indietro = () => {
    if (history.length > 1) history.back();
    else location.hash = '#/turni';
  };
</script>

<BarraPagina titolo="Avvisi" indietro={{ etichetta: 'Torna indietro', onclick: indietro }}>
  {#snippet azioni()}
    <Azione cornice icona="letti" etichetta="Segna tutti come letti" disabled={!avvisiStato.riepilogo || avvisiStato.riepilogo.daLeggere <= 0} onclick={() => avvisiStato.segnaTutti()} />
  {/snippet}
</BarraPagina>
<TendinaAvvisi vista />
