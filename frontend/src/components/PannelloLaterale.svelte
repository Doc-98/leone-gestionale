<script lang="ts">
  import Azione from './Azione.svelte';
  import { onMount, setContext, tick, type Snippet } from 'svelte';
  import { CHIAVE_FOGLIO, statoFoglioIniziale, type StatoFoglio } from '../lib/foglio';

  /**
   * Il pannello a destra accanto a una griglia (il turno nella Pianificazione e nella Settimana tipo): sta in pagina, non
   * sopra, ma si comporta come un `Foglio` (design system, «Gestione turni»):
   * - Esc e «Chiudi» lo chiudono, tranne mentre un modulo dentro sta salvando (`bloccato`, o il `ModuloFoglio` che avvisa
   *   dal contesto `CHIAVE_FOGLIO`): un errore arrivato dopo la chiusura andrebbe perso;
   * - all'apertura il fuoco va al titolo (che si annuncia), non al primo campo; alla chiusura torna a chi l'aveva e, se
   *   non c'è più, a `ritorno` (il turno nella griglia) o al titolo della colonna da cui il pannello era uscito;
   * - il titolo ha verbo e oggetto («Assegna il turno di mar 17/11») e «Chiudi» è il pulsante-icona con cornice.
   */
  let { titolo, chiudi, children, bloccato = false, ritorno }: {
    titolo: string; chiudi: () => void; children: Snippet; bloccato?: boolean;
    /** Dove va il fuoco se chi aveva aperto il pannello non c'è più (un pulsante di «Da sistemare»): di norma il blocco del turno nella griglia */
    ritorno?: () => HTMLElement | null | undefined;
  } = $props();

  // un `ModuloFoglio` (o il pannello stesso) dice qui che sta salvando
  const stato = $state<StatoFoglio>(statoFoglioIniziale());
  setContext(CHIAVE_FOGLIO, stato);
  const fermo = $derived(bloccato || stato.occupato);

  let nodo = $state<HTMLElement>();
  let intestazione = $state<HTMLHeadingElement>();
  onMount(() => {
    const apriva = document.activeElement;
    const colonna = nodo?.closest('aside') ?? null;
    intestazione?.focus({ preventScroll: true });
    return () => {
      // se il fuoco è andato altrove (si è toccato un altro turno) non si tocca; se è sparito con il pannello torna a chi l'aveva
      const attivo = document.activeElement;
      if (attivo && attivo !== document.body) return;
      if (apriva instanceof HTMLElement && apriva !== document.body && document.contains(apriva)) {
        apriva.focus({ preventScroll: true });
        return;
      }
      const dove = ritorno?.();
      if (dove) {
        dove.focus({ preventScroll: true });
        return;
      }
      void tick().then(() => {
        const t = colonna?.querySelector<HTMLElement>('h2, h3');
        if (!t || (document.activeElement && document.activeElement !== document.body)) return;
        if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
        t.focus({ preventScroll: true });
      });
    };
  });

  const chiudiSeLibero = () => { if (!fermo) chiudi(); };
  function tasto(e: KeyboardEvent) {
    if (e.key === 'Escape' && !e.defaultPrevented) chiudiSeLibero();
  }
</script>

<svelte:window onkeydown={tasto} />

<section class="card pann" aria-label={titolo} bind:this={nodo}>
  <header>
    <h2 tabindex="-1" bind:this={intestazione}>{titolo}</h2>
    <Azione cornice icona="chiudi" etichetta="Chiudi" onclick={chiudiSeLibero} />
  </header>
  {@render children()}
</section>

<style>
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-12); }
  /* il titolo lungo va su due righe al massimo, poi «…» (come nel foglio) */
  h2 { min-width: 0; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow-wrap: anywhere; padding-top: var(--space-10); }
  h2:focus { outline: none; }
</style>
