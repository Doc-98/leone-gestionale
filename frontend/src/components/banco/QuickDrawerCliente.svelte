<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import Icona from '../Icona.svelte';
  import EsitoTornelloView from '../EsitoTornello.svelte';
  import RiepilogoCliente from './RiepilogoCliente.svelte';
  import Scheletro from '../Scheletro.svelte';
  import { api, type EsitoTornello, type TurnoAlBanco } from '../../lib/api';

  /**
   * Quick-Drawer del cliente (da Tornello o dal Cockpit «Oggi in piscina»):
   * consente di ispezionare stato tornello, debito, certificato, braccialetto e corsi di oggi
   * senza lasciare la schermata di lavoro, con accesso immediato alla scheda completa.
   */
  let {
    personaId,
    nome,
    esito = null,
    turni = [],
    chiudi,
  }: {
    personaId: string;
    nome: string;
    esito?: EsitoTornello | null;
    turni?: TurnoAlBanco[];
    chiudi: () => void;
  } = $props();

  let esitoCaricato = $state<EsitoTornello | null>(null);
  let carico = $state(false);

  $effect(() => {
    const id = personaId;
    if (esito) {
      esitoCaricato = esito;
      carico = false;
      return;
    }
    esitoCaricato = null;
    carico = true;
    api.schedaAccessi(id)
      .then((a) => {
        if (id === personaId) esitoCaricato = a.adesso;
      })
      .catch(() => {})
      .finally(() => {
        if (id === personaId) carico = false;
      });
  });

  const esitoAttuale = $derived(esito ?? esitoCaricato);
</script>

<Foglio titolo={nome} {chiudi} troncaTitolo>
  {#if esitoAttuale}
    <EsitoTornelloView esito={esitoAttuale} simulato={!esito} schedaHref={`#/clienti/${personaId}`} />
  {:else if carico}
    <Scheletro variante="scheda" righe={2} />
  {/if}
  <RiepilogoCliente {personaId} {turni} />
  <div class="qd-azioni">
    <a class="btn btn-primary" href={`#/clienti/${personaId}`} onclick={chiudi}><Icona nome="freccia" />Apri scheda completa</a>
    <button type="button" class="btn btn-secondary" onclick={chiudi}>Chiudi</button>
  </div>
</Foglio>

<style>
  .qd-azioni { display: flex; flex-wrap: wrap; gap: var(--space-8); }
  .qd-azioni > .btn-primary { flex: 1 1 auto; }
</style>
