<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import VenditaListino from '../VenditaListino.svelte';
  import AbbonamentoAMano from './AbbonamentoAMano.svelte';
  import type { Corso, SchedaCliente } from '../../lib/api';
  import type { Salva } from '../../lib/scheda';

  /**
   * Il foglio «Aggiungi un abbonamento»: di base dal listino (l'offerta e la frequenza, il prezzo lo propone il gestionale);
   * «Registra a mano, senza listino» cambia il contenuto dello stesso foglio (resta uno solo, con il suo fuoco e il suo ritorno).
   */
  let { cliente, corsi, salva, chiudi }: { cliente: SchedaCliente; corsi: Corso[]; salva: Salva; chiudi: () => void } = $props();
  let aMano = $state(false);
</script>

<Foglio titolo={aMano ? 'Aggiungi un abbonamento a mano' : 'Aggiungi un abbonamento'} {chiudi}>
  {#if aMano}
    <AbbonamentoAMano {cliente} {corsi} {salva} {chiudi} />
  {:else}
    <VenditaListino {cliente} {corsi} {salva} {chiudi} aMano={() => (aMano = true)} />
  {/if}
</Foglio>
