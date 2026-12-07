<script lang="ts">
  import Icona from '../Icona.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import { api, messaggioErrore } from '../../lib/api';
  import { testoEsitoRicevuta } from '../../lib/graduatoria';

  /**
   * La ricevuta della domanda (ADR 0026, 6): il PDF lo fa il server. «Apri la ricevuta» lo apre in un'altra scheda; «Manda per email»
   * lo manda ai destinatari della persona e dice l'esito (INVIATA, posta non configurata, senza indirizzo in ambra).
   */
  let { richiestaId, codice }: { richiestaId: string; codice: string | null } = $props();

  let lavoro = $state(false);
  let esito = $state<{ testo: string; tipo: 'ok' | 'avviso' | 'err' } | null>(null);

  async function manda() {
    lavoro = true;
    esito = null;
    try {
      esito = testoEsitoRicevuta(await api.ricevutaDomandaEmail(richiestaId));
    } catch (e) {
      esito = { testo: messaggioErrore(e, 'Non riesco a mandare l\'email:\nRiprova tra poco o stampa la ricevuta.'), tipo: 'err' };
    } finally {
      lavoro = false;
    }
  }
  const nome = $derived(codice ? ` della domanda ${codice}` : '');
</script>

<div class="ricevuta">
  <div class="gruppo">
    <a class="btn btn-sm btn-secondary" href={api.urlPdfRicevutaDomanda(richiestaId)} target="_blank" rel="noopener" aria-label="Apri la ricevuta{nome}"><Icona nome="stampa" />Apri la ricevuta</a>
    <button type="button" class="btn btn-sm btn-secondary" disabled={lavoro} aria-label="Manda per email la ricevuta{nome}" onclick={manda}><Icona nome="testo" />{lavoro ? 'Mando…' : 'Manda per email'}</button>
  </div>
  {#if esito}<MessaggioBlocco testo={esito.testo} tipo={esito.tipo} chiave={esito} />{/if}
</div>

<style>
  .ricevuta { display: flex; flex-direction: column; gap: var(--space-8); }
  .gruppo { display: flex; flex-wrap: wrap; gap: var(--space-8); }
</style>
