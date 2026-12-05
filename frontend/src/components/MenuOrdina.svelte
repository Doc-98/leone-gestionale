<script lang="ts" generics="R">
  import MenuAltro from './MenuAltro.svelte';
  import type { Ordine } from '../lib/ordine.svelte';
  import type { VoceMenu } from '../lib/menu';
  import { schermo } from '../lib/schermo.svelte';

  /**
   * Il menu «Ordina per» della barra di pagina (ADR 0034): con le righe a scheda (sotto i 768 px) non ci sono intestazioni
   * da toccare, e l'ordine si sceglie da qui. Un pulsante-icona `ordina` nella `BarraPagina`, accanto agli altri; si vede
   * solo con le schede (con la tabella si ordina dalle intestazioni).
   * - Se le colonne sono meno di due, o l'elenco è vuoto (`quante` = 0), non c'è niente da ordinare e il menu non si vede.
   * - Una voce per colonna ordinabile; quella scelta ha la spunta e dice il verso a parole («Persona · dalla A alla Z»).
   * - Toccare un'altra colonna la sceglie dal suo verso iniziale; toccare quella scelta inverte il verso.
   * - Il menu è `MenuAltro` (foglio dal basso sul telefono e sul tablet, stessa tastiera): le voci sono `menuitemradio`.
   */
  let { ordine, quante }: { ordine: Ordine<R>; quante?: number } = $props();

  const voci = $derived<VoceMenu[]>(ordine.colonne.map((c) => {
    const scelta = c.id === ordine.colonna;
    return {
      testo: scelta ? `${c.titolo} · ${ordine.versoInParole(c.id, ordine.verso)}` : c.titolo,
      icona: scelta ? 'check' : undefined,
      scelta,
      onclick: () => ordine.tocca(c.id),
    };
  }));
</script>

{#if !schermo.media && ordine.colonne.length >= 2 && quante !== 0}
  <MenuAltro {voci} icona="ordina" etichetta="Ordina per" pulsante={`Ordina per: ${ordine.inParole}`} />
{/if}
