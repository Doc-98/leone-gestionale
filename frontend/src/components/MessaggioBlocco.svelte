<script lang="ts">
  import { righeBlocco } from '../lib/blocco';
  import { portaInVista } from '../lib/scorri';
  import { annuncia } from '../lib/annuncia';

  /**
   * Il messaggio dopo un'azione, nella card dove si è toccato (design system, «Messaggi di blocco»): un solo posto per
   * tutti i componenti della scheda. Un errore ha due righe con l'attacco in grassetto fino ai primi «:» (`righeBlocco`);
   * un «fatto» è una riga sola, senza grassetto. Un `avviso` (l'azione è riuscita ma resta qualcosa da sapere, es. «ricevuta non partita») ha l'aspetto ambra dell'errore ma è un messaggio di stato, non un allarme. Niente testo, niente riquadro. Il riquadro non è una regione live (nascerebbe già pieno e alcuni lettori non lo leggerebbero): il testo lo annuncia `annuncia` (`lib/annuncia.ts`), l'esito come stato e l'errore come allarme, una volta sola.
   */
  let { testo, tipo = 'err', righeNormali = 0, chiave }: {
    testo: string; tipo?: 'err' | 'ok' | 'avviso';
    /** L'oggetto messaggio della pagina (`MessaggioPagina`): se la pagina ne mette uno nuovo con lo stesso testo (stessa azione, stesso esito) si riannuncia. */
    chiave?: unknown;
    /** Quante righe iniziali restano senza grassetto (il «fatto» che precede un avviso). */
    righeNormali?: number;
  } = $props();

  let nodo = $state<HTMLElement>();
  /** Un messaggio fuori vista (l'azione era più in alto o più in basso) viene portato in vista: chi ha toccato lo deve leggere. */
  $effect(() => {
    void testo;
    if (nodo) portaInVista(nodo, false);
  });
  /** Quando il testo cambia (o ricompare, dopo che la pagina lo aveva tolto) lo si annuncia nelle regioni sempre presenti. */
  $effect(() => {
    void chiave;
    if (testo) annuncia(testo, tipo);
  });
</script>

{#if testo}
  {#if tipo === 'ok'}
    <p class="msg ok nomargin" data-testid="messaggio" bind:this={nodo}>{testo}</p>
  {:else}
    <p class="msg err nomargin righe" data-testid="messaggio" bind:this={nodo}>
      {#each righeBlocco(testo) as r, k (k)}<span class="riga-b">{#if r.attacco}{#if k < righeNormali}{r.attacco}{:else}<b>{r.attacco}</b>{/if}{' '}{/if}{r.resto}</span>{/each}
    </p>
  {/if}
{/if}

<style>
  /* tra le righe un po' di spazio; ogni riga va a capo da sola */
  .righe { display: flex; flex-direction: column; gap: var(--space-4); }
  .righe b { font-weight: 700; color: inherit; }
</style>
