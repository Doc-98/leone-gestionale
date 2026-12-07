<script lang="ts">
  import Conferma from '../Conferma.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import { messaggioErrore } from '../../lib/api';
  import { testoPeggiorano } from '../../lib/graduatoria';
  import { sessione } from '../../lib/sessione.svelte';

  /**
   * Dopo la fotografia delle precedenze correggere una categoria o una data, o registrare una richiesta arrivata entro la
   * chiusura, può far scendere altre richieste (409 `POSIZIONI_PEGGIORANO`). Il foglio dice quante e chiede la conferma a
   * due tocchi; serve il permesso «Campagne» (il controllo vero è nel server). `conferma` rifà l'azione con `confermaPeggiorano`.
   */
  let { quante, azione, conferma }: { quante: number; azione: string; conferma: () => Promise<unknown> } = $props();

  let errore = $state('');
  async function vai() {
    errore = '';
    try {
      await conferma();
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }
</script>

<div class="peggiorano">
  <MessaggioBlocco testo={`${testoPeggiorano(quante)}:\n${sessione.puo('CAMPAGNE') ? 'Controlla il numero e conferma.' : 'Serve il permesso «Campagne» per confermare.'}`} tipo="avviso" chiave={quante} />
  {#if sessione.puo('CAMPAGNE')}
    <Conferma class="btn btn-secondary" domanda="{quante === 1 ? '1 scende' : `${quante} scendono`}: confermi?" onclick={vai}>{azione}</Conferma>
  {/if}
  {#if errore}<MessaggioBlocco testo={errore} chiave={errore} />{/if}
</div>

<style>
  .peggiorano { display: flex; flex-direction: column; gap: var(--space-8); }
</style>
