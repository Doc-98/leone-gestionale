<script lang="ts">
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import type { TurnoPosti, VoceAttesa } from '../../lib/api';
  import type { AzioniAttesa } from '../../lib/attesa';
  import { messaggioIn, type MessaggioPagina } from '../../lib/messaggio';

  /**
   * Il messaggio della pagina, se è per questa card (`dove`): errore o «fatto» con `MessaggioBlocco`; se il turno è
   * pieno, sotto il messaggio c'è «Iscrivi in soprannumero», nella card del turno dove si era provato a iscrivere.
   */
  let { messaggio, dove, soprannumero = null, azioni }: {
    messaggio: MessaggioPagina | null;
    dove: string;
    soprannumero?: { voce: VoceAttesa; turno: TurnoPosti } | null;
    azioni: AzioniAttesa;
  } = $props();

  const mio = $derived(messaggioIn(messaggio, dove));
</script>

{#if mio}
  <MessaggioBlocco testo={mio.testo} tipo={mio.tipo} chiave={mio} />
  {#if mio.tipo === 'err' && soprannumero}
    {@const s = soprannumero}
    <button type="button" class="btn btn-secondary sx" onclick={() => azioni.iscrivi(s.voce, s.turno, dove, true)}>Iscrivi in soprannumero</button>
  {/if}
{/if}

<style>
  .sx { align-self: flex-start; }
</style>
